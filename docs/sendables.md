# Sendables

What a caller may ask to be sent ("send me that by text", "email me my statement"), offered to a generic sender
(the SendCopy flow) without that sender knowing what any item is. These functions are in `jsfe/helpers` and in
`STANDARD_FUNCTIONS`, so flows call them from expressions.

## registerSendable(cargo, entry)

The flow that produces a document registers it on the session (`cargo.sendables`); the same `key` replaces the
earlier entry. Exactly one of:

- `content`: the text to send, sent as is by text or email.
- `sender`: a flow id, run with `{medium, destination, args}` (`args`: the entry's own, as one object). Every sender flow
  takes those three inputs and answers "can't" for a medium it cannot do.

```
registerSendable(cargo, {key:'receipt-81909192173', label:'Payment receipt $107.56', label_es:'Recibo de pago $107.56',
                         content:'<receipt text>'})
registerSendable(cargo, {key:'statement', label:'Latest statement', label_es:'Último estado de cuenta',
                         sender:'send-statement', args:{account}})
```

`label` is what the ranker reads; `label_es` is optional. `media` (a list of distinct `text` / `email`, default both) is what the entry can be sent by. A `content` entry may
declare a `disclaimer` / `disclaimer_es`, said before it goes to a number or address that is not the caller's own. A malformed
entry throws where it is registered. Keys starting with `reply-`, `conversation` and `web-link` are reserved. A document a caller may ask for before seeing it (the statement) is registered
at session start. Returns `true`, so it can stand in a SET.

## Always sendable: a flow's `sendable` declaration

A document the caller may ask for before anything produced it (the statement) is declared on the flow that sends it:

```
{ id:'send-statement', …, sendable:{key:'statement', label:'Your latest statement', label_es:'Su último estado de cuenta', media:['email']} }
```

Each turn the engine brings `cargo.sendables` in line with the declarations (`{kind:'document', sender:<that flow>,
args:{}, declared:true}`), so it is offered from the first turn. A run-time registration with the same key wins (it
carries args). The declaring flow is the sender: it receives `{medium, destination, args}` (destination is only what the
caller gave; the sender collects the rest), sets `cargo.copyHandled = true` as it takes over, and tells the caller every
outcome. `media` (default text and email) is what it can send by: asked for text, an email-only sender is emailed, and
the caller is told. `sendable` takes only `key`, `label`, `label_es` and `media`; the reserved keys are the same.

## sendables(cargo)

The registered documents; once the assistant has replied, the whole conversation, `{key:'conversation', label:'The
whole conversation', label_es:'Toda nuestra conversación', kind:'conversation'}` (no content: SendCopy makes it with
`conversationCopy`); on a call, SMS, WhatsApp or email, a link to continue on the web, `{key:'web-link', kind:'web_link'}`
with its labels (no content: SendCopy asks the host tool `get-web-chat-link` for it); then the last six non-empty assistant turns of `cargo.chatTurns` (the host's
masked conversation: `[{n, role, text, source?}]`), as `{key:'reply-<n>', label:'Reply <n>: <first 120 characters>',
kind:'reply', content}`. Returns copies.

## conversationCopy(turns, language)

The copy a caller receives of the whole conversation: `You: …` / `Assistant: …` (`Usted` / `Asistente` in Spanish), one
paragraph per non-empty caller or assistant turn, in order. The turns are the ones before the current request.

## chatTranscript(turns, maxLength?)

`cargo.chatTurns` as `role: text` lines, one per turn, for a note such as a live-agent handoff. With `maxLength`, for a field
with a length limit, it keeps the latest whole turns that fit, after a line saying that earlier turns were left out.

## Picking from them at intent detection: `enum_from`

A flow parameter `{name:'item', description:'…', enum_from:'sendables'}` (two-stage detection only) is offered
`sendables(cargo)` when its flow is selected: stage 2's enum is their keys, and both executors read each key with its
label (`reply-4 = "Reply 4: Your next payment is due…"`), so one request picks the item and, beside it, any other
closed value (`medium: text | email`). A key not in the list is dropped; with nothing to send the parameter is left
out and the flow asks. `enum_from` replaces `enum` (never both) and names a jsfe source only.

## SendCopy: the system flow that sends them

`send-copy` (src/forms/send-copy-flow.js, built into the system set) is the primary that uses all of the above. Its
parameters are `item` (enum_from sendables), `medium` (text | email) and `destination` (a number or address the caller
gave), and two about a document the conversation does not hold: `unavailable` and `asked` (what it was, in the caller's words).
With no item it offers the latest one ("Should I send you my last answer: …?"); with no medium it uses the
destination's shape, else asks; an item with one medium (a line with no text sender, an email-only sender) uses it. The whole
conversation is `conversationCopy(cargo.chatTurns, language)`. Content that fits one text message (1,600 characters) may go by
text; longer content goes by email. Content
goes through the system workers (`text-destination` + `send-text`, `ask-email` + `send-email-message`) as is. A **sender
flow** is called with `{medium, destination, args}` before any destination is asked, sets `cargo.copyHandled = true` and
tells the caller every outcome; without that (no such flow), SendCopy says it could not send. There is no authentication gate in SendCopy: a sender flow gates its own document.

**A document this conversation does not hold.** A flow that declares `documentRequests: true` takes the request, called with
`{document, medium, destination}`. Without one, SendCopy says it cannot send it.

**The email on file.** Once the customer is verified (`cargo.otpVerified`), SendCopy offers `cargo.accountEmail`, which the
tenant's flows set from the verified account (and clear with it), else the address the verification code went to. Anything going
to a number or address that is not the caller's own (their phone, the verified cell, the email on file) is read back once and
sent only on a YES. An item with a warning (the web link, the whole conversation, a `disclaimer`) says why it asks.
