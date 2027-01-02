# JSFE flows architecture guide

This guide is for developers new to JSFE. It explains the ideas behind the engine, the building blocks a flow set is
made of, what the caller sees and hears, and how a conversation can feel free and natural while the transactions in it
stay exact and safe. It introduces concepts; the [flow author reference](copilot-reference.md) is the precise
specification, and the [README](../README.md) is the API reference.

The examples use a fictional utility company. Every name and number in them is invented.

## 1. The problem: two kinds of software in one conversation

A caller who phones a utility might say any of these in one call:

- "How much do I owe?"
- "I want to pay 80 dollars with my card ending in 4242."
- "Wait, make it 60."
- "When is it due, by the way?"
- "Actually, can I talk to a person?"

Two very different kinds of software have to serve that call.

**A conversational AI** understands people. It copes with any wording, any language, answers out of order, changes of
mind and questions in the middle of a task. But it guesses, and a guess is never acceptable when money moves.

**A transactional script** is exact. It verifies the caller, collects every required field, reads the amount back,
asks for a clear YES and charges the card once. But a classic script is rigid: one question at a time, one expected
answer, and anything else is "Sorry, I didn't understand."

JSFE joins the two. **The flow owns the transaction; the AI helps only with understanding language.** A model either
picks from a short closed list or copies a value out of the caller's words, and the flow checks both. A model never runs
an action, never confirms a charge and never decides what the business does.

## 2. The big picture

```mermaid
flowchart LR
   U([Caller: voice, SMS, chat]) --> H[Host application]
   H -->|updateActivity| E[JSFE engine]
   E -->|aiCallback: closed questions| AI[(Models: classifier and LLM)]
   E -->|CALL-TOOL| T[(Business APIs)]
   E -->|reply text, session| H
   H -->|no flow serves the turn| G[Host AI answer: RAG, guru]
```

- **The host** is your application: it owns the channels (phone, text, web), credentials, storage, model
  configuration and turn order. It calls `engine.updateActivity(...)` once per caller message and saves the session the
  engine returns. It also tells the engine what only it can know ([what the host supplies](#what-the-host-supplies)).
- **The engine** runs flows. It decides whether the message belongs to a flow in progress, starts a new flow, or hands
  the turn back to the host.
- **Models** are reached only through the host's `aiCallback`. The engine builds every question it asks a model, and
  decodes every answer, so a host never interprets a model's output itself.
- **Tools** are the only way a flow touches the outside world (charge a card, send a text, open a ticket).
- **The host's own AI** answers whatever no flow serves: a general question, small talk, a product question answered
  from documents.

## 3. Building blocks

### Flow sets and tools

A flow set is a JSON array of flow definitions (`tenant.flows`) with a matching JSON array of tool definitions
(`tenant.tools`). A host usually composes several sets: the **system** set every tenant shares (identity checks, field
collectors, retries, handoffs), optional product sets (for example a store integration), and the **tenant** set with
that business's own flows. Flows reference each other by id, so a tenant set reuses shared workers instead of copying
them.

### Steps

A flow is made of steps. Most authors need only a handful:

| Step | What it does |
| --- | --- |
| `SAY` | Queue text for the caller. |
| `SAY-GET` | Say the queued text and wait for the caller's answer. |
| `SET` | Compute a value (a JavaScript expression) into a variable. |
| `CASE` / `SWITCH` | Branch on a condition or a value. |
| `FLOW` | Run another flow: `call` (and come back), `replace` or `reboot` ([how they differ](#how-flows-run-other-flows)). |
| `CALL-TOOL` | Call a registered tool, with an `onFail` route. |
| `END` | Finish this flow and return to the one that called it. |
| `RETURN` | Finish every flow and hand a reply (or the turn) to the host. |
| `DISPATCH` | Finish every flow and send this message to intent detection, as if it were the first message. |

### The four authoring concepts

Steps are the machine code. Authors mostly write **declarations**, and JSFE generates the steps.

| Concept | You declare | JSFE gives you |
| --- | --- | --- |
| **Form** | the inputs a task needs | collection in any order, validation, corrections, resume after a detour |
| **Provider** | the facts a flow can answer and where they come from | answers to exactly the fact asked, behind an identity gate |
| **Performer** | an action: its effect, gate, tool, confirmation and outcomes | a guarded, confirmed, single execution |
| **Worker** | a few explicit steps | a small reusable task (a calculation, a lookup, a handoff) |

**Forms: any order, one question at a time.** A form lists its inputs once. The engine loops: find the first missing
input, ask it, store whatever the answer contained, repeat. Because of that loop, a caller who says
everything at once, answers a later question early, corrects an earlier answer, or comes back after a detour needs no
special code:

```json
{
  "declarationVersion": 2, "id": "pay-bill", "primary": true,
  "description": "The caller wants to pay their bill now. Not: a question about a past payment.",
  "form": {
    "inputs": [
      { "name": "account", "field": "account_number" },
      { "name": "amount", "profile": { "kind": "amount", "min": 1, "money": { "currency": "USD", "cardinals": true, "intent": "payment" } },
        "question": "How much would you like to pay?", "question_es": "¿Cuánto desea pagar?" },
      { "name": "card", "form": "collect-credit-card" }
    ]
  }
}
```

Forms nest: a payment form contains a card form, which contains card-number, expiration and security-code fields. An
answer may fill an input of any active form in the chain, so "use the card ending in 4242" is understood while the
payment is still asking for the amount.

**Providers: answer what was asked.** A provider declares a catalog of facts (balance, due date, last payment), each
with its source path, its wording and the identity gate that protects it. JSFE derives the rest from that one catalog:
the `asked` parameter intent detection fills, the words that recognize each fact in the middle of another task, and the
menu offered after an answer. "When is it due?" gets the due date, not a summary of the whole account.

**Performers: actions with guard rails.** A performer is a form plus a declared action:

```json
{ "performs": [{
  "action": "bill_payment", "effect": "charge", "subject": "form.data.account",
  "gate": { "flow": "verify-caller", "verified": ["cargo.verified"] },
  "flow": "payment-execute", "confirm": { "exact": true },
  "outcomes": { "ok": "resolved", "failed": "unresolved", "unknown": "unresolved" }
}] }
```

From that, JSFE refuses to run the action without the gate, binds the confirmation to the exact request the caller
heard, invalidates it when any input changes, and never treats a timeout as success.

**An unknown result.** A timeout after the card may have been charged leaves the result unknown. The engine handles it
for every action: the action is claimed once, a result that is not one of the declared `outcomes` counts as unknown,
and an unknown charge or cancellation is held, never repeated (only a `send` may declare an explicit retry). Where the
payment API accepts an idempotency key, the flow passes one as a tool argument as well.

**Workers JSFE ships.** The system set has ready forms and workers for the common tasks: verify a caller, collect a card,
an address or a contact, [book an appointment](#appointments), [connect a department](#connecting-the-caller-to-a-department),
[send a copy](#sending-a-copy), hand over to a person. Call them by id instead of writing your own.

### Shared data and shared functions

A value several flows use (a catalog, a list of services, a set of phrases) is written once in the set's data entry and
referenced as `{"$data": "path.to.value"}`; expressions read it as `$data.name`. A function several flows use is
written once in the set's functions entry and called as `fn.name(...)`. One source means two flows can never drift
apart.

### Loading a set: compile once, share

When an engine is created, JSFE compiles the declarations into steps and validates them. A host that creates an engine
for every turn can do that work once: `prepareFlowSet(flows, tools)` returns a compiled, frozen set that any number of
engines share. Pass it in place of the flows, with an empty tools list, because a prepared set carries its own tools.
Nothing about a conversation lives in it: conversations stay in their sessions.

### Expressions run in a sandbox

Flow text is data, so the engine does not trust it as code. Every expression and every declared function runs in a small
separate JavaScript engine (QuickJS) inside the process. It sees the flow's variables, `cargo`, and the functions the host
approved, and nothing else: no network, no files, no host globals. An expression that runs away is stopped after a fixed
amount of work. A flow reaches the outside world only through `CALL-TOOL`.

### How flows run other flows

A running conversation is a stack of flows. The flow on top is the one executing; the frames below it wait for it to
finish. A `FLOW` step has three call types, and each treats the stack differently. `DISPATCH` is the fourth way to
move, and it is not a call at all.

| | Stack | When the new flow ends | Use it for |
| --- | --- | --- | --- |
| `call` (the default) | adds a frame | the calling flow continues at its next step | a sub-task with a result: look up, verify, ask |
| `replace` | swaps the top frame | control goes to whatever the replaced flow would have returned to | moving on, or trying the same flow again |
| `reboot` | clears the stack, then runs the flow | the conversation has no flow to return to | starting over from a dead end |
| `DISPATCH` step | clears the stack, then runs intent detection on the message | not applicable | a message that is not for this flow |

A failed answer that must be asked again needs no special support: the flow replaces itself and the frame is reused, so
it can repeat as often as its own limit allows.

**Restarting a flow from below it.** `replace` swaps only the top frame. If `verify-account` calls `ask-contact`, and
`ask-contact` replaces `verify-account` to start over, the original `verify-account` is still waiting underneath: one
more frame on every restart. For this, both sides opt in. The step sets `toParent: true` and the flow it restarts
declares `replaceTarget: true`. The `replace` then finds that waiting frame, drops everything above it and takes its
place, so the stack is the same height on every lap. With either side missing, or no such frame waiting, it is an
ordinary local `replace`, so a local restart of a marked flow is still available when it is what you want.

```js
const flow = { id: 'verify-account', replaceTarget: true, steps: [ /* … */ ] }
const step = { id: 'start_over', type: 'FLOW', value: 'verify-account', callType: 'replace', toParent: true }
```

**The trap: a direct call to something already running.** Forms are re-entrant: a form declares its inputs, and when one
is already filled it is skipped. So the safe way to reach another task, or to come back to this one, is `DISPATCH`. It
clears the stack, intent detection starts the right flow, and that flow resumes from its saved draft. Nothing piles up.

A direct `call` has none of that protection. It runs on top of whatever is open, so if the called flow can reach the
caller again, each lap adds frames until the engine refuses to go on (32 frames, with a warning naming the path past
24). The usual disguise is a callback: an input's `after` flow runs as a `call` after the input is accepted. Asking a
question in an `after` is fine. Starting a new request from one is not, and neither is a field being re-filled by the
reply to that question, so while an `after` runs, the fields of its form that carry an `after` cannot be filled from a
reply. A caller who changes the subject there leaves by `DISPATCH`.

So: `call` for a closed sub-task that finishes and comes back, `DISPATCH` for anything the caller asked for.

**The flow-trap check.** The validator reads the graph of who runs whom and reports each real trap once, as an error:

| Trap | What it is |
| --- | --- |
| `stack_growth` | a loop holding at least one `call`: every lap adds a frame |
| `spin` | a loop of `replace`s, or one closed by a `toParent` replace, with no question in reach: it never ends and never waits |

Not traps, so never reported: a flow replacing itself with a question in reach, `reboot` and `DISPATCH` (both clear the
stack), a `toParent` return to a `replaceTarget` flow with a question in reach, and a shared worker in the path (two
forms both using `run-form` are nesting, not a loop). A flow on a loop that a runtime limit ends declares it with
`loopBound: "3 mismatches, 2 resends"`; the check cannot read the guard, so a test must drive that loop to its limit.

Run it on compiled flows (`engine.flowsMenu`), because declared forms only become steps when compiled: on raw
declarations a question inside a form is invisible, and a good loop reads as a `spin`. It follows only fixed targets. A
target chosen at run time (`{{retry_flow}}`) and the loops inside a shared worker are not read, so those need journeys.
A host should refuse to deploy a set with a trap.

### Session state

The engine's session holds the flow stacks and `cargo`, the conversation's shared state. Form progress lives in
`cargo.forms`, so a task interrupted by a question, a detour or a different request resumes from where it was when the
caller comes back to it. The host stores the session between turns; the engine never stores anything itself.

### What the host supplies

A few facts belong to the host, and the engine behaves better when it has them:

| The host sets | What the engine does with it |
| --- | --- |
| `engine.toolTimeLeft` (a function returning milliseconds, or null) | no tool call runs past the host's own deadline; with no time left the tool is not called and its `onFail` runs |
| `engine.scheduledOutage` (`{windows, flows, tools}`) | while a window is open, the named flows do not start, the named tools are not called, and the caller hears the window's message |
| `engine.todaysDate` (a sentence such as "Wednesday, December 9, 2026") | the reply ranker knows what "tomorrow" in an offer means when the caller answers "Wednesday" |
| `engine.actionPersistence`, `engine.actionJournal` | where the record of a claimed action lives: a durable journal (the default) or the session alone |

A window's times carry their offset, so an outage starts and ends on its own.

### Deploying while conversations are in progress

A new flow set can go live while callers are in the middle of a flow. A flow's `version` decides what happens to them:

- **A minor or patch change** (`1.4.0` to `1.5.0`: new wording, a new fact, a fix) keeps the conversation going on the
  steps already saved in it.
- **A breaking change bumps the major** (`1.5.0` to `2.0.0`): an input, entry argument or shared name removed or
  renamed, or a value whose meaning changed. A conversation saved under the old major ends that task safely on its next
  turn, without running any action or reading the caller's message as an answer, and the caller is asked to state the
  request again.

`continuationBreaks(previousFlows, nextFlows)` compares a set with the deployed one and lists every removed name that
needs a major bump, so a forgotten bump fails the deploy instead of reaching a caller.

## 4. One turn, step by step

Every caller message travels the same path. The order is the design: **deterministic readers first, AI only where
language is genuinely ambiguous, and the host last.**

```mermaid
flowchart TD
   M[Caller message] --> A{Flow waiting for an answer?}
   A -->|yes| G{Whole answer *, EXIT, QUIT, SALIR, or keypad 9 on a call?}
   G -->|exit, not a declared choice| GX[End flows: global-exit answers]
   G -->|9, not a declared choice| GT[End flows: switch-to-text]
   G -->|no| R[Deterministic readers: keys, numbers, typed fields, exact phrases]
   R -->|read| V[Validate, store, ask next question]
   R -->|not read, or nothing confirmed it| K[Reply ranker: what does this reply do?]
   K -->|answers, or picks a choice| V
   K -->|abort| X[End flows: request cancelled]
   K -->|new_request| D[DISPATCH]
   K -->|asks for a fact the flow has| P[Answer it, then the question again]
   K -->|irrelevant, not understood| Q[Ask the question again; no flow moves]
   K -->|concern| C[Say what the process does and how to cancel; ask again]
   A -->|no| D
   D --> S1[Intent detection, stage 1: which primary flow, or None]
   S1 -->|a flow| S2[Stage 2: that flow's parameters]
   S2 --> F[Start the flow; its form validates every value]
   S1 -->|None| HA[Host answers with its own AI]
```

### Global keys: EXIT and keypad 9

Before any reader, a waiting question checks two whole answers that work everywhere:

- **The global exit.** `*`, EXIT, QUIT or SALIR (repeated, or with please / por favor / now / ahora; CANCEL is not one)
  ends every flow, outcome `user_aborted`, reason `exit_requested`. The engine then starts `global-exit`, which says the
  process was cancelled at the caller's request, or thanks a caller whose request was already resolved, and offers more
  help. A tenant gives the exit its own path with a flow that `wraps: "global-exit"`; a flow that declares its own exit
  destination (`cancel_flow`) keeps it. A set with neither gets the engine's generic cancel reply.
- **Keypad 9 switches a call to text,** when the caller's number can take texts and the set has `switch-to-text`. An
  amount question keeps a 9 as an amount.
- **A declared choice wins.** A question that offers its own choice for the word (its key or a phrase is `*`, EXIT, QUIT,
  SALIR, or 9) takes the answer, so a flow overrides a global key by declaring it.

The reply ranker's `abort` is not the global exit: a model's reading of a withdrawal ends the flows with the generic
cancel reply.

### Deterministic readers

When a flow is waiting for an answer, the engine first tries to read it without any model: a keypad key, a phone number,
an email, an amount, a card number, a whole-answer phrase of a choice. The rules are strict on purpose:

- **The current question first.** An answer is read against the question being asked, and the inputs that question
  explicitly invites ("type NEW CARD, LINK, or a different amount" invites an amount).
- **The whole answer must be accounted for.** A number answers a `digits` question only when nothing else of substance was
  said: courtesy, connecting words and the field's own name are fine ("my ZIP code is 90012, please"). An `exact` choice,
  and any choice input marked `whole_phrases`, is held to the same idea: a phrase inside a longer sentence does not pick it.
  Everything else goes to the reply ranker, which reads the sentence.
- **Out of order needs the whole signature.** A number fills another field only when the whole number is a valid value of
  it: a fragment of a longer number fills nothing. An input can ask for more with `confirm_out_of_order`: then its number
  counts only beside its word ("account 5373850"), and a caller who says it alone is told how to say it.
- **A confirmation is answered only when it is asked.** A stray "yes" never confirms anything that is not the current
  question.
- **One part of an answer never fills two fields.** Two fields of the same form that fit the same words are asked
  about, never guessed.
- **A number of the wrong length says so.** "I heard 9 digits; a phone number has 10" helps more than a repeat.

The engine records every out-of-order fill and every refused reading, so a host can log why a value was taken. The
[reference](copilot-reference.md#context-aware-acceptance) has the full rules.

### The reply ranker

When the readers cannot take an answer, the engine asks the **reply ranker** one question: what does this reply do with
the question the flow asked? The model picks from a closed list.

| Option | Meaning | What happens |
| --- | --- | --- |
| `answers` | the reply responds to the question but picks none of its choices | the values the question declared are extracted and read; with none, the question is asked again |
| `choice:<key>` | the reply picks one of the offered choices | that choice is the answer |
| `abort` | the caller withdraws the request | every flow ends; the caller hears that the request was cancelled |
| `new_request` | the caller clearly asks for something else | DISPATCH: the message goes to intent detection |
| `irrelevant` | the reply means nothing here: a stray word, an unfinished sentence | the question is asked again; no flow moves |
| `concern` | the caller doubts this process is what they need ("It's not a new address, I'm just changing the delivery address") | the caller hears what the process does, how to cancel, and the question again; no attempt is counted |

A request for a person is offered as a choice at every form question.

**How sure the model must be.** Each option has its own cut, set by what a wrong pick would cost. Most need 0.5. A NO needs
0.65, because it cancels what was being confirmed. `new_request` and `concern` need 0.6, and `irrelevant` 0.7. A choice that
clears its cut wins over `answers` and `new_request`. If the model finds the reply to be noise more than it finds it to be
that choice, the noise wins and the question is asked again. When nothing clears its cut, the verdict is `answers`: the
caller said something at a question, so the safest reading is that they tried to answer it.

**What `concern` needs.** It is offered only when a form in the chain declares `user_description`, one sentence saying what
the process does. The nearest form that declares one speaks.

**Questions the ranker is asked in other ways.** The table above is the ordinary question: one yes/no for each option.
Some replies need a different question:

| When | How the ranker is asked |
| --- | --- |
| the question shows a list and the reply names one item (`rank_shape: 'choice'`) | one choice among the items, plus "none of these", so each item is weighed against the others |
| a field's reader took words that nothing confirmed | [what the reply does with this field](#answers-nothing-confirmed) |
| a menu answers questions about a subject | [which class of reply this is](#reply-classes-a-menu-that-answers-questions) |
| one reply may change several things | [one decision per field](#several-decisions-in-one-reply) |
| a flow needs its own ordered rules | `responseRules` on a contextual DISPATCH; a reply that fits no rule goes to the host |

### Answers nothing confirmed

Some fields take the caller's words as they are: a city, a description, a street. Any sentence fits them, including "Why
do you need that?" So when the reader took words that no validator confirmed, the ranker judges the reply before the form
accepts or refuses it. It is told three things and no more: what the form does (`process`), the question, and what the
question expects (`argument_description`).

- **An answer:** the validator's verdict stands.
- **A stray word:** the question again.
- **Something else, or a withdrawal:** the flow is left, and the form's progress is saved.
- **A question about the question** ("Which order is it?"): the flow the input names in `on_question` answers it, and the
  question follows.

A value a reader recognized or a validator confirmed is never judged, and neither is a key press or a submitted card. If no
model answers, the reply is taken as an answer and the validator still reads it. A form opts out with
`rank_answers: false`.

Related declarations, each for one situation:

| Declaration | The situation |
| --- | --- |
| a validator returning `belongs_to: '<input>'` | "To Miami" at "Where are you flying from?": the words belong to another question, and the ranker checks that before they are stored there |
| `contact_answer: true` | a phone or an email given inside a sentence at a question that takes either: it is extracted before the validator reads it |
| `declinable: true` | "I don't have one" is a valid answer: the field is stored as answered, with no value (`null`) |
| `accepts_more: true` | while another question is open, the caller adds a detail to a text already given: it is appended, and the open question is asked again |

### Values inside a sentence

A caller rarely answers in the shape a reader expects: "I'm going to make a payment of 100 dollars", "I'd like to fly to
Cancún the week after Easter". An input can declare the values to look for in such a sentence. The ranker decides what the
reply does, the same stage that extracts a flow's parameters finds the values, and **the form's own readers decide what each
value is.** The model only finds the words; every reader rule and validator still applies.

| Declared on | Extracted when | Example |
| --- | --- | --- |
| an input: `rank_parameters` | the ranker says the reply answers the question | "from Denver to Miami" at "Where are you flying from?" fills both places |
| a choice: `parameters` | the ranker picks that choice | "different amount" carries the amount |
| a form's confirmation: `confirm.rank_parameters` | the ranker says the reply answers the confirmation | "No, make it 200 dollars" |
| a choice that starts a flow: `parameters_of: '<flow>'` | the ranker picks that choice | that flow's own parameters, declared once |

```js
{ name: 'selection', exclusive: true,
  rank_parameters: [
    { name: 'amount', reads: 'amount', description: 'The amount the caller definitely wants to pay now, …' },
    { name: 'amount_candidate', description: 'A number that may be the amount to pay now but could answer another option of this question, …' }],
  any_of: [
    { name: 'option', profile: { kind: 'choice', choices: [
      { key: 'amount', phrases: ['other amount', 'otro monto'], parameters: [{ name: 'amount', reads: 'amount', description: '…' }] } ] } },
    { name: 'amount', profile: { kind: 'amount', min: 0.01 } } ] }
```

- **`reads` decides which question a value answers.** With `reads: '<input>'` the value can only become that input.
  Without it, the value is read as if the caller had said only that at the question asked, so the question's own rules
  decide where it goes.
- **An amount is read from the caller's own words** wherever they hold it. When they do not show it, the model's value is
  taken, and the payment's confirmation reads it back before anything is charged. `said_only: true` takes an amount only
  when the caller said that number. Use it on a choice that carries its own amount, such as "past due", so a number the
  model made up never replaces the plan.
- **Two readings of one input that differ take nothing,** and the question is asked again. The same happens when nothing
  is found or the extraction fails.
- **A picked choice is applied first, then its values.** "Other amount" with $100 becomes the amount $100.

**Writing the descriptions.** The description is the whole instruction to the model, so it says what counts and what does
not: "The amount the caller definitely wants to pay now. Empty when no number is meant as the amount to pay now: an amount
already paid, owed or asked about is not one." Ask for the value as the caller said it, because the reader applies the
rules. Extraction reads the latest message and the assistant's last message only, so a ZIP code from an earlier question is
never taken for a phone number now. It costs one model call, only on replies that already went to the ranker.

### Several decisions in one reply

"Yes, but the blue one in large. Is delivery free?" agrees, changes two fields and asks a question. One verdict cannot hold
all that. A form that expects such replies declares **reply groups** (`data.replyGroups`), and the ranker then makes one
small decision for each part:

| Part | What the ranker decides |
| --- | --- |
| the route | the reply answers here, withdraws, asks for something else, asks for a person, or means nothing |
| each field (`fields`) | one of its choices, `keep` (no change) or `unclear` (a change that needs a question) |
| agreement | yes, no, neither, or another way of agreeing the form declares (`agreements`: "the cheapest one is fine") |
| a question | none, one of the topics the form can answer (`questions`), or another one |

Everything is applied together: the changes are validated, the question is answered, an unclear field is asked, and the
revised offer is read back. At a confirmation nothing more is needed; any other question joins by being listed in `inputs`.
Agreement read this way is still a model's reading, so a payment asks for the exact YES. `exits` says how many times a
question the form cannot answer, or an unrelated request, is answered by staying before it leaves. See
[independent decisions in one reply](copilot-reference.md#independent-decisions-in-one-reply).

### Reply classes: a menu that answers questions

After a provider answers, its menu waits for a next question: "Would you like your due date, your last payment, or to make
a payment?" The reply can be anything. A provider that names its subject (`provides.about: "the customer's utility
account"`) gets every worded reply sorted into exactly one class, and each class has its own exit:

| Class | Example | What happens |
| --- | --- | --- |
| known: a fact the catalog has | "And when is it due?" | the fact is answered (two asked together are both answered), then the menu again |
| an action or the finish of the menu | "I'll pay it now" | the action's flow starts, or the menu says goodbye |
| unknown: another question about this subject | "Why did my rate change?" | the host's own AI answers it |
| unrelated: anything else | "Do you sell solar panels?" | DISPATCH: intent detection reads it |
| acknowledged | "Okay", "I see" | "Is there anything else I can help you with?" |
| not understood: unclear, in doubt, or asking to wait | "Hmm, hold on" | the question again, up to three times; then DISPATCH. Asking to wait is never counted |

`provides.exits` changes an exit for `unknown`, `unrelated` or `not_understood`: `repeat` keeps the caller at the menu that
many times first (`true`: always), `say` is the line before the menu is asked again, and `flow` (only for `unknown`) runs a
flow of yours instead of handing the question to the host. Each class has its own count, and an answered question starts
the counts again.

Declare only what the menu can answer. What it cannot answer is what the unknown class is for.

Without `about`, a menu still reads a fact's phrase only as the whole reply and sends longer sentences to the ordinary
ranker. An action with `read_arguments: true` also passes its flow what the reply said, so "pay the past due" starts the
payment with that choice made.

### Who reads what: options and descriptions

Follow the same option from the opening message through corrections and confirmation. Each reader has a different job.

| Reader | Source |
| --- | --- |
| Intent detection | The primary flow's `description` defines when to start it. |
| Opening extraction | The parameter's rule and each choice's meaning: its `description`, else its `label`, else its key. `extract: false` leaves a choice out. |
| Deterministic reader | The current profile, keys, phrases and matching rules. A partial match can hide another instruction: use `whole_reply` where the whole reply must be accounted for. |
| Reply ranker | The offered choices: each choice's `description` at a question with `rank_descriptions: true`, else its `label`, else its key and phrases. Reply groups can override a meaning. |
| Form card | `form_client` supplies display names. Hiding a button leaves the choice available in conversation. |

Opening extraction judges each value on its own. When the values exclude each other and the caller may well have named
none of them, give the input `extract_none`, the meaning of "none of these": they are then weighed together, and "none" is
a real answer.

**What the ranker is offered at each kind of question:**

- **A form question with a `choice` profile:** its choices, the choices of the chain's other `choice` inputs the reader
  would accept, the built-in verdicts and a person.
- **A form question with any other profile** (`pattern`, `text`, `digits`, `amount`…): the same, without choices of its own.
- **A flow's contextual DISPATCH** (`onResponse: "continue"`): only the step's `responseChoices`, plus the built-in
  verdicts.
- **A provider menu:** every fact with phrases, every action, the finish choice and a person.

**The traps:**

1. **An option handled only by a word list or a regex is invisible to the ranker.** Said as the whole reply, the reader
   takes it. Inside a sentence the ranker cannot pick it, so the question is asked again. Declare the option as a choice.
2. **Test the assembled options.** Include inherited and generated options, retries, and corrections at confirmation.
3. **A choice description can affect two readers.** Opening extraction and the ranker may both read it, so test both when
   you change one.
4. **A fallback can repeat the question.** Check whether extraction supplied a usable value and whether validation
   accepted it.
5. **Stage 1 reads only descriptions, so a description is a routing rule.** One that reads as "any mention of X" starts its
   flow on a question about X. Write the trigger as an action or a report, and give the near misses a `Not:`.
6. **A reader that is too wide takes what the ranker should decide.** A reader widened to catch a phrase inside a sentence
   also catches it where it means something else. Widen the declared options instead.

**Diagnosing a wrong verdict.** Compare the actual request with the decoded result. Check the offered choices, their
meanings and any extracted values. Then trace the accepted value through validation and confirmation.

### DISPATCH

`DISPATCH` is the bridge back to free conversation. It ends the flows in progress and re-reads the message through
intent detection, in the same turn. If the message starts another flow, that flow starts; if not, the host answers it
with its own AI and the conversation context. Form progress is kept in `cargo.forms`, so when the caller returns to
the task ("OK, let's pay now"), the primary flow starts again and resumes from its saved draft instead of asking
everything again.

A flow can also ask a question whose answer is open ("Describe the problem") with a **contextual DISPATCH**
(`onResponse: "continue"`): the ranker decides whether the reply answers, withdraws, changes the subject or means nothing
here, and an answer's fields are extracted by the same parameter extraction intent detection uses.

**DISPATCH is not giving up.** Sending a caller to a person (the `give-up` worker) happens only after real attempts at
the answer ran out, or a service the flow needs failed. A caller who changed the subject is dispatched, never
transferred.

### Intent detection: two stages

With `engine.intentDetection = 'two-stage'` (the default is one single call):

1. **Which flow.** Only primary flows can start this way, and stage 1 reads only their `description`: what should
   start the flow and, in a `Not:` list, what belongs elsewhere. The answer is one flow or `None`.
2. **Which arguments.** For the chosen flow only, stage 2 extracts its parameters: closed values (an enum such as
   `asked: "balance"`, a boolean) and free text. A parameter the model cannot fill is left out, and the flow asks for
   it.

Each stage is one `aiCallback` call that carries instructions for both a classifier and an LLM, so a host can run
either, or race both. JSFE builds both sets of instructions and decodes both answers (`jsfe/host`), which keeps a
production host and a test harness on one implementation.

**Two values the request itself puts in conflict.** "Pay 1500, the full balance" gives an amount and a plan for one
question. The form keeps the conflict and asks about it only when it reaches that question, so a form that ends first, for
example because nothing is due, never asks. When the amount is the plan's own money, there is no conflict and nothing is
asked.

## 5. Why the transactions stay safe

The conversational freedom above never reaches the transaction directly. These are the guarantees, and where each one
lives:

| Guarantee | How |
| --- | --- |
| No private fact before identity is verified | a provider's `gate` and a performer's `gate` run the verification worker and check the verified paths |
| No value accepted unchecked | every value, whether read, extracted at activation or understood by the ranker, passes the same field validator |
| No charge without a clear YES | a form that charges confirms firmly: only confirmation words, the option's exact phrases or its key. The ranker may read a reply as a YES, but that YES confirms nothing: the caller hears "Exact confirmation is required for <action>." and the question again |
| The YES confirms what the caller heard | consent is bound to the request and the input revision; changing any input invalidates it |
| "Yes, but make it 60" is not consent | an answer with YES plus a correction or another request is not approval of the old request |
| No guessed success | an executor reports success, failure or unknown; unknown holds the action, it is never retried as if it failed |
| One effect, once | effects run only through `CALL-TOOL`; the session records the attempt (`lastTurnToolCalls`) and the host never rolls such a turn back |
| No escape from a half-finished effect | `must_complete` keeps a payment's card questions in place: the ranker reads a worded reply, a pick is taken, a clear withdrawal ends the flows, and any other verdict stays, saying the form's `first_task` and how to cancel |

The host keeps its side of the contract: one `updateActivity` at a time per conversation; a cancelled turn is awaited,
not abandoned; a turn that attempted a tool is never restored to its earlier session; and external effects carry an
idempotency key where the backend supports one. The README section
[Host Responsibilities](../README.md#host-responsibilities-tool-calls-cancellation-and-concurrency) explains each rule.

## 6. What the caller sees and hears

### Messages

- **`SAY` and `SAY-GET`** carry `value` and a per-language variant (`value_es`); the session's language picks one.
- **Changing language mid-flow.** The host sets the session's language and calls `restatePendingQuestion(session)`: the
  waiting question comes back in the new language. No step runs and no attempt is counted.
- **Introducing a form.** `introduction` is said once, before the form's first question: why the information is asked. On a
  form card it appears at the top. A `SAY` in `before` is only ever a message, because a card cannot draw it.
- **Voice and text differ.** A question may have written wording for text (`question_text`) and spoken wording for a
  call. On a call, offer keys ("press 1 or say YES"); in text, never say "press".
- **Spoken values.** Helpers read amounts, dates and last-four digits naturally on a call (`amountToSpeech`,
  `dateToWords`, `last4`).

### Questions and answers

- **Choices.** A choice has a key, phrases in each language and, on a call, keypad keys. A key matches only as the
  whole answer. Sensitive choices are `exact`.
- **Confirmations.** One attribute, `confirmation: "firm" | "soft"`, on all three confirmations: an input's, a form's
  `confirm`, and a proposal's policy. Declared, it is definite. Absent: firm only for a payment, soft otherwise (a
  proposal is soft). Firm: only the exact YES confirms. Soft: the wider YES vocabulary does, and so does a YES the reply
  ranker reads.
- **Corrections at a read-back.** "It's Long Beach, apartment 4" changes two fields and the form is read back again.
  `confirm.named_fields` lets the caller correct any named field in their own words, `confirm_edit` lets them add to or
  replace a text, and `confirm.reply_context` tells the ranker what a reply may contain.
- **Proposals.** When the flow infers a value ("Is this the card ending in 4242?"), a proposal asks the caller to
  approve that one value. It never authorizes the final action.
- **Questions in the middle of a task.** "When is it due?" asked while paying is answered from the provider's catalog,
  and the payment asks its question again.
- **Menus after an answer.** A provider may offer a short menu ("To make a payment, say PAY. For a payment link, say
  LINK."). Menu choices start their flows; "no thanks" ends politely.
- **Misses.** An answer no reader takes goes to the reply ranker. One that picks nothing is asked again and counts against
  `max_attempts` (default 3), as a validator's rejection does; then the declared recovery runs (`on_exhausted`), or the
  caller is offered other help. An answer with no words (a symbol, an unexpected key) has a separate count: the question is
  asked again three times and the fourth goes to DISPATCH (`max_misses`, default 4). At a form's confirmation, the fourth
  unclear answer ends with the offer of other help.

### Form cards

On the web, a form can also be drawn as a card the caller fills in. The card is a view of the same form:
`projectForm(session)` describes the fields it is collecting now, and a submitted card goes through the same readers and
validators as a typed answer. The caller may answer in the chat or on the card at any time.

A field's `form_client` says how to draw it: a stepper, a date, a box with suggestions, ready replies, or an address. A
`place` field suggests addresses as the caller types, and a `postal` field looks up a ZIP code; picking one fills the card's
other address fields. The suggestions come from a service the host provides. A question with a few labelled choices and no
card can be drawn as buttons (`projectChoices`).

**Submitting a card is not consent.** The form still reads the result back and asks for the YES in the conversation. See
[the form client](form-client.md).

### Appointments

The scheduling workers turn an ordinary form into a booking form. The tenant declares its own questions;
`attachScheduling` adds the ZIP code, the calendar, the preferred time and the slot, and `schedulingChangeForms` supplies the
reschedule and cancel forms. The caller may say "Thursday afternoon" or "the week after next", and is offered times that are
really open. One host tool, `iag:calendar`, reads and writes the calendar. If the chosen time was taken meanwhile, other
times are offered. A move keeps the old time until the new one is booked.

### Connecting the caller to a department

`transfer-to-line` offers to connect a call to one of the tenant's own departments. The flow names a **key**, such as
`billing`, never a phone number; the host holds the numbers and the hours, and dials. Outside the hours, or when the
conversation is not a call, the caller gets the number and hours instead. See [transfer departments](transfer-lines.md).

### Sending a copy

"Email me that" and "text me my statement" are served by one flow, `send-copy`. A flow registers a document it produced (or
declares one it can produce), and the caller may then ask for that document, a recent answer, the whole conversation, or a
link to continue on the web. Anything going to an address or number that is not the caller's own is read back and sent only
on a YES. See [sendables](sendables.md).

### Endings

When the flows end, the turn closes in one of four ways, and each treats the caller's last message differently:

| Ending | The caller's last message | What the caller gets |
|---|---|---|
| **Completion**: the flow runs its last step, or reaches `END` | used by the flow | what the flow said this turn. If it said nothing on the turn it started, the engine's "Processing …" placeholder; on a later turn, "Flow completed." (`flow_completed_generic`). A flow says its result before it ends. |
| **`DISPATCH`** | passed on to intent detection, as if no flow had been active | the reply of the flow it starts, or, if none, the host's own answer. Anything the ending flow queued is not said. |
| **`RETURN` with a value** | kept by the flow: intent detection never sees it | the step's value. Queued text is not said unless the step sets `keepSay: true`. |
| **`RETURN ''`**: the fake flow | handed to the host, without intent detection running again | the host's own answer |

`RETURN` with a value is the one ending that keeps the message from intent detection and still tells the caller
something.

`RETURN ''` exists for the **fake flow**: a primary flow that deliberately does nothing, so that a message resembling
another flow's trigger is matched by it and answered by the host, instead of wrongly starting the similar flow. Its
description claims the message ("Not:" lines in the similar flow point here), and its only step is `RETURN ''`. A
`DISPATCH` cannot do this job: intent detection has just chosen this flow, so the engine refuses to route the same message
again. For the same reason a `DISPATCH` belongs only after a question.

So: completion for a finished task; `DISPATCH`, after a question, for a message that is not the flow's to handle;
`RETURN` with a value for a message the flow must answer but not pass on; a fake flow with `RETURN ''` for a message
that must not start a similar flow.

A flow ends with an outcome (`resolved`, `unresolved`, `deflected`, or `pending` for a task that was paused), and may
give the host recovery guidance (`resume`, `restart`, `hold`, `none`). Hosts use these for reporting and for what to
say when the conversation returns.

## 7. A conversation, annotated

```text
Caller: Hi, I want to pay my bill.
```
Intent detection, stage 1, picks `PayBill`; stage 2 finds no amount. The form's first missing input is the account.

```text
Agent:  To make a payment, I first need to verify your account. Please say or enter your account number.
Caller: 4417 2209
Agent:  I found the account. Please enter the 6-digit code I just sent to your phone ending in 12.
Caller: 381 552
```
Deterministic readers: the account number and the code are typed fields. The identity gate is now satisfied.

```text
Agent:  Your amount due is $84.20. How much would you like to pay?
Caller: When is it due, actually?
Agent:  Your payment is due on November 5. How much would you like to pay?
```
The question is a provider fact asked mid-form: answered, and the form asks its question again.

```text
Caller: Let's do 60 with the card ending in 4242.
```
One answer fills two fields: the amount (the current question) and the card (an input of the nested card form).

```text
Agent:  I'll charge $60.00 to the card ending in 4242. Press 1 or say YES to pay, or press 2 or say NO.
Caller: Yeah, but make it 70.
```
Not consent: YES plus a correction. The amount changes, the confirmation is invalidated, and the read-back is asked
again for $70.00.

```text
Agent:  I'll charge $70.00 to the card ending in 4242. Press 1 or say YES to pay, or press 2 or say NO.
Caller: Yes.
Agent:  Your payment of $70.00 was successful. Is there anything else I can help you with?
Caller: Do you have energy-saving rebates?
```
An exact YES to the current confirmation runs the charge once, and the payment flow is finished. No flow is waiting for the
last question, so it goes to intent detection; no flow serves it, and the host's own AI answers it from the company's
documents.

## 8. Design rules worth keeping

1. **Declare, don't script.** Write the manifest (inputs, facts, actions) first; let JSFE generate the steps.
2. **Support what the question invites, DISPATCH the rest.** Never build a natural-language interpreter for one field.
3. **One source for everything.** Shared workers, shared data, shared functions: copies drift.
4. **Flow behavior lives in flows.** Offers, prompts and wording belong to flow steps, not to the host. If a flow cannot
   express something, it is a feature request for the engine.
5. **Side effects only through `CALL-TOOL`,** with an `onFail` route and a declared answer for an unknown result.
6. **Sensitive decisions are bound.** Any action that charges, cancels or cannot be reversed declares
   `confirm: {exact: true}`: it runs only on the exact values the caller confirmed. How the YES is read is separate: a
   charge is asked as a firm confirmation, everything else softly, unless the form declares `confirm.confirmation`.
7. **Declare every supported option at its question.** Test the actual model request and the deterministic path.
8. **Separate activation, option meaning and display.** A primary description routes requests. A choice description
   can guide extraction and ranking. Put customer-facing overrides in `form_client`.
9. **`call` for a closed sub-task, `DISPATCH` for what the caller asked for.** A loop that grows the stack is a design
   bug, and the validator refuses it.
10. **Test journeys, not just units.** Run the real engine on the real set: in order, out of order, all at once,
   corrected, a mid-form question, a change of subject, a decline, voice and text, every language.

## Where to read next

- [Flow author reference](copilot-reference.md): every field, step, profile and rule, precisely.
- [README](../README.md): engine API, `aiCallback`, intent detection, the reply ranker and host responsibilities.
- [Engine internals](engine-internals.md): how a turn runs inside the engine, for contributors.
- [Form client](form-client.md), [transfer departments](transfer-lines.md) and [sendables](sendables.md): the host's side
  of each.
- [System flows](flows/system/README.md): the shared workers, a page and a chart per flow.
