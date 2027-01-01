/**
 * The reply ranker: what the caller's latest message does with the question a flow asked — the instructions and the
 * decoders, zero runtime imports. jsfe asks it at a contextual DISPATCH (`onResponse: "continue"`), passing the request
 * below to aiCallback as its 4th argument (task 'rank_reply'). The host is the executor: System One (Jev) answers, a
 * text model covers it (the host's aiCallbackRank), and the CANONICAL reply is a JSON string: { "option": "<name>" }.
 *
 *   answers      the reply answers the question (the default: an open question's reply that clears no option is its answer)
 *   abort        the caller withdraws the request and asks for nothing else
 *   new_request  the caller clearly asks for something else: a different service, product or action, or an unrelated question
 *   irrelevant   the reply means nothing here (a stray word, an unfinished sentence): the question
 *                is asked again and no flow moves. A reason question does not offer it.
 *   concern      the caller doubts the current process is what they need (offered only when a form declares
 *                user_description, passed as `concern`): the form says what it does and how to cancel, then asks again
 *   asks         the reply is about the question itself (why it is asked, which one is meant); offered at a field's own
 *                question (DISPATCH responseGate) and returned to the flow, which answers it or asks again
 *   unknown, acknowledged, stalling, doubt, unclear   a classes question's own verdicts (buildReplyClasses), returned to the flow
 *   choice:<key> the reply picks one of the question's declared choices (only when the step declares them); `answers`
 *                is then a reply that picks none of them
 *
 * Both executors' instructions come from the same criteria. A host that does not know this task answers the `llm`
 * instructions with its text model, which is a complete answer.
 */

export const REPLY_OPTIONS = ['answers', 'abort', 'new_request', 'irrelevant'] as const;
/** The fixed options, or `choice:<key>` for a declared choice. */
export type ReplyOption = typeof REPLY_OPTIONS[number] | 'concern' | 'none' | 'asks' | 'unknown' | 'acknowledged' | 'stalling' | 'doubt' | 'unclear' | `choice:${string}`;
/** A rules question's result when its message fits no rule, or no rule clears its cut: the host answers (owner 2026-12-16). */
export const NONE_OPTION = 'none' as const;
/** Offered when the question names what its process does (DISPATCH responseConcern, from a form's user_description). */
export const CONCERN_OPTION = 'concern' as const;
/** A choice the question offers: its key and the words that describe it to the ranker. */
// route 'new_request': a pick of this choice is a new request, routed by intent detection (an exit the flow declares).
// parameters: a pick of this choice also extracts these from the reply (intent stage 2), read as { key, arguments }.
export interface ReplyChoiceParameter { name: string; type: string; description: string; enum?: string[]; enumDescriptions?: Record<string,string>; enumNone?: string }
// after_answers: in a rules question, this choice's rule follows the `answers` rule (a fact about what was shown wins over it).
// fact: what this choice stands for is a fact the flow can answer (a classes question groups them, buildReplyClasses).
// parameters_of: a flow (id or name): a pick reads the reply for that flow's own parameters, as intent detection does when it starts it.
export interface ReplyChoice { key: string; label: string; route?: 'new_request'; parameters?: ReplyChoiceParameter[]; parameters_of?: string; after_answers?: boolean; fact?: boolean }
export const CHOICE_PREFIX = 'choice:';
/** An open question's reply that clears no option is its answer (owner decision 2026-10-26). */
export const REPLY_DEFAULT: ReplyOption = 'answers';
/** A noul at or above this is a yes. */
export const REPLY_YES_THRESHOLD = 0.5;
/**
 * The cut an option must clear, by what a wrong pick costs: an option not listed here takes REPLY_YES_THRESHOLD. Set
 * from labelled prod replies (owner 2026-10-28), never guessed.
 */
export const REPLY_CUTS: Partial<Record<ReplyOption, number>> = {
  // a NO cancels what the caller was confirming. Measured 2026-10-28: replies that are not a NO ("imposible", "no es un")
  // rated 0.51-0.63, real NOs ("No me interesa", "No de verdad", "mejor no") 0.67-0.95
  'choice:no': 0.65,
  // a new request leaves the question unanswered. Unclear replies at a question ("la curazán" at a confirmation, "Es que
  // mi tarjeta se cambió" at the pay menu) rated 0.47-0.58 and vary ±0.04 between calls; they are asked again
  new_request: 0.6,
  // Measured 2026-11-01 on 444 prod replies: a real request never rated 0.5; a name given at a contact question rated 0.64.
  irrelevant: 0.7,
  // a concern costs one explanation and the question again. Not yet cut from labelled prod replies (owner 2026-11-11: Jev
  // decides by score, also over a cleared choice); the live purpose test (prod CA6a93680b…) is its first measurement.
  concern: 0.6,
};
/**
 * The cut another declared choice must clear to be reported beside the pick (`also`): a reply may ask for two of a menu's
 * facts ("my due date and the amount"). Measured 2026-11-02 on 136 prod replies at the account menu: 0.6 kept those and
 * dropped the neighbours a single question rates 0.50-0.59.
 */
export const REPLY_ALSO_CUT = 0.6;

export interface ReplyTurn { role: 'user' | 'assistant'; content: string }
export interface ReplyRankRequest {
  task: 'rank_reply';
  input: string;
  conversation: ReplyTurn[];
  /** the flow's question and what answers it (the step's responseContext, interpolated) */
  question: string;
  options: ReplyOption[];
  /** the question's declared choices, when it offers any */
  choices?: ReplyChoice[];
  /** the question asks why the caller does not want this (a cancellation's reason): the step's responseReasonFor */
  reasonFor?: string;
  /** what the process does (the step's responseConcern): offers `concern` */
  concern?: string;
  /** 'rules': instructions in order, one selection; `none` when nothing fits (buildReplyRankRules) */
  mode?: 'rules' | 'gate' | 'groups' | 'classes';
  groups?: ReplyGroup[];
  llm: { system: string; user: string; schema: Record<string, unknown> };
  systemOne: { state: Record<string, unknown>; questions: Record<string, unknown>; index: { id: string; option: ReplyOption; value?: string }[] };
}

// ── the criteria: written once, rendered for both executors ─────────────────────────────────────────
const CRITERIA: Record<typeof REPLY_OPTIONS[number], { true: string; false: string }> = {
  answers: {
    true: 'The latest message responds to the current question, in any words: the requested information, a correction of it, or that the caller does not know, does not have or cannot give it (datos incorrectos, no lo sé, no lo tengo, no puedo dar el dato), including asking how to provide it.',
    false: 'It withdraws the request, or asks for a different service or an unrelated question.',
  },
  abort: {
    true: 'The latest message withdraws the current request (never mind, forget it, cancel it, I no longer want it) and asks for nothing else.',
    false: 'It responds to the current question, or asks for something else.',
  },
  new_request: {
    true: 'The latest message clearly asks for a different service, product or action, by name or in words, or asks a question unrelated to the current question. A stray word, an unfinished sentence, a remark or speech addressed to someone else does not qualify.',
    false: 'It responds to the current question, only withdraws the request, or does not clearly say what the caller wants.',
  },
  irrelevant: {
    // Not speech meant for someone else (owner 2026-11-21): on a phone line the host's preprocessor hears every turn first and
    // answers it, so it never reaches a flow; a typed message is always meant for the assistant.
    true: 'The latest message means nothing here: a stray word or name, or an unfinished sentence. It names no service, action, product, amount or person to speak to.',
    false: 'It responds to the current question in any words (yes, no, thanks, a name, a number, a question about it), withdraws the request, or names something the caller wants.',
  },
};
const TASK = 'A workflow asked the caller a question. Decide what the caller\'s latest message does with it.';
// A question that asks WHY the caller does not want something (a cancellation's reason): not using, needing or wanting
// it IS the answer, so the generic withdrawal ("I no longer want it") must not read it as one (owner 2026-10-31; prod
// 2026-10-30: "No, la uso", "No necesito más" and "No, no la necesito" at the Club reason ended the request as withdrawn).
const reasonTask = (x: string) => `A workflow is filing the caller's request about something the caller does not want (${x}), and asked for the reason. Decide what the caller's latest message does with that question.`;
// A reason question offers no `abort` (owner 2026-10-31): a reason is never a withdrawal, so the ranker never has to tell
// "I don't need it" from "I'll keep it". A caller who changes their mind declines the request's confirmation, which the
// flow asking for the reason must have (a tenant's cancellation flow reads the request back before filing it).
const REASON_OPTIONS = ['answers', 'new_request'] as const;
const reasonCriteria = (x: string): Record<typeof REASON_OPTIONS[number], { true: string; false: string }> => ({
  answers: {
    true: `The latest message responds to why the caller does not want ${x}, in any words: that they do not use, need or want it (even when it starts with "no": no la uso, ya no la necesito, I no longer need it, I don't use it), its cost, a problem or complaint, a change in their situation, that they have no reason or prefer not to say, or that they changed their mind.`,
    false: `It asks for a different service or an unrelated question.`,
  },
  new_request: {
    true: `The latest message asks for a different service or action, or asks a question unrelated to the reason for not wanting ${x}.`,
    false: `It responds to the question about the reason.`,
  },
});
// With declared choices, `answers` is the reply that responds without picking any of them.
const ANSWERS_WITHOUT_CHOICE = {
  true: 'The latest message responds to the current question but picks none of the offered options.',
  false: 'It picks one of the offered options, withdraws the request, or asks for something else.',
};
const choiceCriteria = (c: ReplyChoice) => ({
  true: `The latest message picks the option "${c.label}", in any words, or says it already chose it.`,
  false: 'It picks another option or none of them, withdraws the request, or asks for something else.',
});
// The caller doubts the current process is what they need (owner 2026-11-11; prod CA6a93680b…: "It's not a new address.
// I'm just changing the delivery address." at the read-back of the new delivery address).
const concernCriteria = (concern: string) => ({
  true: `The caller expresses doubt that the current process is what they need (the process: ${concern}): they say it is not what they want or meant, or correct how it describes their request, instead of answering the current question.`,
  false: 'It answers the current question in any words (yes, no, a value, a correction of a value), picks an option, withdraws the request, or asks for a different service.',
});
const criteriaOf = (option: ReplyOption, choices: ReplyChoice[], reasonFor = '', concern = '') => {
  if (option === CONCERN_OPTION) {
    return concernCriteria(concern);
  } else if (option.startsWith(CHOICE_PREFIX)) {
    return choiceCriteria(choices.find(c => CHOICE_PREFIX + c.key === option)!);
  } else if (option === 'answers' && choices.length) {
    return ANSWERS_WITHOUT_CHOICE;
  } else if (reasonFor) {
    return reasonCriteria(reasonFor)[option as typeof REASON_OPTIONS[number]];
  } else {
    return CRITERIA[option as typeof REPLY_OPTIONS[number]];
  }
};

/**
 * The request with today's date in both executors' instructions, whichever builder made it (owner 2026-12-28). Without it a
 * reply naming a day ("Friday morning") cannot be told from an offer that says "tomorrow". `today` is the host's, in the
 * tenant's time zone ("Wednesday, December 9, 2026"); empty changes nothing.
 * System One reads it beside the question. Measured on 231 distinct live requests: as a line of its own before the question, or
 * as a state field, "Friday morning" was still taken as tomorrow; after the question it moved an unrelated menu answer.
 * A gate has no instructions, only facts: there it is one more fact.
 */
const QUESTION_HEADING = /^(The current question|The question the caller heard):$/m;
export function withTodaysDate(request: ReplyRankRequest, today = ''): ReplyRankRequest {
  const day = String(today || '').trim();
  if (!day) {
    return request;
  } else {
    const told = request.systemOne.state.assistant_instructions;
    const state = typeof told === 'string'
      ? { ...request.systemOne.state, assistant_instructions: told.replace(QUESTION_HEADING, (_m, heading) => `${heading} (today is ${day}):`) }
      : { todays_date: day, ...request.systemOne.state };
    return { ...request, llm: { ...request.llm, system: `Today is ${day}.\n\n${request.llm.system}` }, systemOne: { ...request.systemOne, state } };
  }
}

const conversationText = (conversation: ReplyTurn[], input: string) =>
  `${conversation.length ? `<conversation>\n${conversation.map(t => `${t.role}: ${t.content}`).join('\n')}\n</conversation>\n` : ''}<latest-message>\n${input}\n</latest-message>`;

/**
 * The reply ranker's instructions for both executors. `reasonFor` (what the caller does not want, e.g. "your Acme
 * Club membership") ranks the reply as an answer to "why don't you want it?": only `answers` or `new_request`, no
 * choices.
 */
export function buildReplyRank(input: string, conversation: ReplyTurn[], question: string, choices: ReplyChoice[] = [], { reasonFor = '', concern = '', shape = 'noul' }: { reasonFor?: string; concern?: string; shape?: 'noul' | 'choice' } = {}): ReplyRankRequest {
  reasonFor = String(reasonFor || '').trim();
  // A reason question is about the caller's own reason, never the process: it offers no concern.
  concern = reasonFor ? '' : String(concern || '').trim();
  if (reasonFor && choices.length) throw new Error('rank_reply: a reason question (reasonFor) declares no choices');
  const task = reasonFor ? reasonTask(reasonFor) : TASK;
  const options: ReplyOption[] = [...choices.map(c => `${CHOICE_PREFIX}${c.key}` as ReplyOption), ...(reasonFor ? REASON_OPTIONS : REPLY_OPTIONS), ...(concern ? [CONCERN_OPTION] : [])];
  const schema = {
    type: 'object', additionalProperties: false, required: ['option'],
    properties: { option: { type: 'string', enum: options } },
  };
  const system = [
    task,
    '',
    '<current-question>',
    question,
    '</current-question>',
    '',
    ...options.map(o => `- ${o}: ${criteriaOf(o, choices, reasonFor, concern).true}`),
    `When none clearly applies: ${REPLY_DEFAULT}.`,
    '',
    '<json-schema>',
    JSON.stringify(schema),
    '</json-schema>',
    '',
    'Respond ONLY with valid JSON matching the schema. No other text.',
  ].join('\n');
  const questions: Record<string, unknown> = {};
  const index: { id: string; option: ReplyOption; value?: string }[] = [];
  // With declared choices, `answers` ("picks none of them") is not a question System One answers: it competes with the
  // choices it excludes. It is what is left when no option clears its cut (owner 2026-10-28). A text model still has it.
  // An escape (`__agent`) is not the question's own choice: a question that offers only escapes is an open question,
  // where `answers` is the reply (prod 2026-10-28: a city named at "check nearby stores" went to intent detection).
  const ownChoices = choices.some(c => !c.key.startsWith('__'));
  const offered = options.filter(o => !(o === 'answers' && ownChoices));
  if (shape === 'choice' && ownChoices) {
    // A list question (shape 'choice', owner 2026-12-12): ONE native choice weighs every option against the others, so a
    // reply naming one listed item ("the PS5", "la consola") picks it where a yes/no per option sees only its own label.
    // `none` (the reply does none of them) is the choice's own "none of the above"; it maps to no option, so nothing clears.
    const criteria: Record<string, string> = {};
    offered.forEach((o, i) => { criteria[`o${i}`] = criteriaOf(o, choices, reasonFor, concern).true; index.push({ id: 'pick', option: o, value: `o${i}` }); });
    criteria.none = 'The latest message does none of the other options: it picks none of them and asks for nothing they describe.';
    questions.pick = { type: 'choice', criteria, instructions: 'What does the latest message do with the current question? Weigh every option against the others.' };
  } else {
    offered.forEach((o, i) => {
      const id = `r${i}`;
      questions[id] = { type: 'noul', criteria: criteriaOf(o, choices, reasonFor, concern), instructions: { option: o, question: `Does the latest message do what \`${o}\` describes?` } };
      index.push({ id, option: o });
    });
  }
  return {
    task: 'rank_reply', input, conversation, question, options, ...(choices.length ? { choices } : {}), ...(reasonFor ? { reasonFor } : {}), ...(concern ? { concern } : {}),
    llm: { system, user: conversationText(conversation, input), schema },
    systemOne: {
      state: {
        assistant_instructions: `${task}\n\nThe current question:\n${question}`,
        conversation: conversation.map(t => ({ role: t.role, content: t.content })),
        latest_message: input,
      },
      questions,
      index,
    },
  };
}

/**
 * A rules question (DISPATCH responseRules, owner 2026-12-16): the ranker gets the question the caller heard and one rule
 * per option, written as instructions in a fixed order, and answers with ONE selection. `answers` is a rule of its own (the
 * step's sentence for what answering this question means), so a reply that fits no rule is `none`, never an answer by
 * default; the host answers `none`. Order: abort, the question's choices, answers, the choices marked after_answers,
 * new_request, irrelevant, none.
 */
export interface ReplyRules { heard: string; answers: string; none?: string; new_request?: string }
export const RULES_TASK = 'The caller was asked the question below. Select what the caller\'s latest message does with it, by the rules below, in order: the first rule that applies decides.';
const RULE_TEXT = {
  abort: 'If the latest message withdraws the request (never mind, forget it, cancel it, I no longer want it) and asks for nothing else, select abort.',
  new_request: 'If the latest message clearly asks for something this question is not about (a different service or action, a person to speak to, an unrelated question), select new_request.',
  irrelevant: 'If the latest message is a stray word or name, or an unfinished sentence, and asks for nothing, select irrelevant.',
};
const noneRule = (extra: string) => extra ? `If the latest message is ${extra}, or no rule above applies, select none.` : 'If no rule above applies, select none.';
const choiceRule = (c: ReplyChoice) => `If the latest message ${c.label}, select ${c.key}.`;
export function buildReplyRankRules(input: string, conversation: ReplyTurn[], rules: ReplyRules, choices: ReplyChoice[] = []): ReplyRankRequest {
  const heard = String(rules.heard || '').trim(), answers = String(rules.answers || '').trim(), none = String(rules.none || '').trim(), newRequest = String(rules.new_request || '').trim();
  if (!heard || !answers) throw new Error('rank_reply: a rules question needs the question heard and its answers rule');
  const ordered: [ReplyOption, string, string][] = [
    ['abort', 'abort', RULE_TEXT.abort],
    ...choices.filter(c => !c.after_answers).map(c => [`${CHOICE_PREFIX}${c.key}` as ReplyOption, c.key, choiceRule(c)] as [ReplyOption, string, string]),
    ['answers', 'answers', `If the latest message ${answers}, select answers.`],
    ...choices.filter(c => c.after_answers).map(c => [`${CHOICE_PREFIX}${c.key}` as ReplyOption, c.key, choiceRule(c)] as [ReplyOption, string, string]),
    ['new_request', 'new_request', newRequest ? `If the latest message ${newRequest}, select new_request.` : RULE_TEXT.new_request],
    ['irrelevant', 'irrelevant', RULE_TEXT.irrelevant],
    [NONE_OPTION, 'none', noneRule(none)],
  ];
  const options = ordered.map(o => o[0]);
  const named = ordered.map(o => o[1]);
  const schema = { type: 'object', additionalProperties: false, required: ['option'], properties: { option: { type: 'string', enum: named } } };
  const task = `${RULES_TASK}\n\nThe question the caller heard:\n${heard}`;
  const system = [task, '', ...ordered.map(o => o[2]), '', '<json-schema>', JSON.stringify(schema), '</json-schema>', '', 'Respond ONLY with valid JSON matching the schema. No other text.'].join('\n');
  const criteria: Record<string, string> = {};
  const index: { id: string; option: ReplyOption; value?: string }[] = [];
  ordered.forEach((o, i) => { criteria[`o${i}`] = o[2]; index.push({ id: 'pick', option: o[0], value: `o${i}` }); });
  return {
    task: 'rank_reply', mode: 'rules', input, conversation, question: heard, options, ...(choices.length ? { choices } : {}),
    llm: { system, user: conversationText(conversation, input), schema },
    systemOne: {
      state: { assistant_instructions: task, conversation: conversation.map(t => ({ role: t.role, content: t.content })), latest_message: input },
      questions: { pick: { type: 'choice', criteria, instructions: 'Which rule applies first to the latest message?' } },
      index,
    },
  };
}

/**
 * A field's own question (DISPATCH responseGate, owner 2026-12-22): what the reply does with it, as ONE choice among options that
 * exclude each other, judged with the least that tells them apart: the process, the question and what it expects. The best option
 * wins; nothing is an answer by default. Measured 2026-12-22 on 274 labelled prod replies: off-topic stopped 114 of 114 runs
 * (one yes/no per option: 63), answers kept 95%.
 */
export interface ReplyGate { process?: string; question: string; expects: string }
const GATE_TASK = "What does the latest message do with the current question?";
const GATE_CRITERIA: [ReplyOption, string][] = [
  ['answers', 'The latest message answers the question: it gives what the question expects, or says the caller does not know it, does not have it or will not give it.'],
  ['asks', 'The latest message is about the question itself: why it is asked, what it means or which one is meant. It gives no answer yet.'],
  ['new_request', 'The latest message starts something else: a different service, action or topic the caller wants now, instead of answering.'],
  ['abort', 'The latest message only withdraws the current request and asks for nothing else.'],
  ['irrelevant', 'The latest message is a stray word, an unfinished sentence or noise, and does not say what the caller means.'],
];
const gateChoice = (c: ReplyChoice) => c.key === '__agent' ? 'The latest message asks to speak with a person now, instead of answering.' : `The latest message answers the question with "${c.label}", in any words.`;
export function buildReplyGate(input: string, gate: ReplyGate, choices: ReplyChoice[] = []): ReplyRankRequest {
  const process = String(gate.process || '').trim(), question = String(gate.question || '').trim(), expects = String(gate.expects || '').trim();
  if (!question || !expects) throw new Error('rank_reply: a gate needs the question and what it expects');
  const ordered: [ReplyOption, string][] = [...choices.map(c => [`${CHOICE_PREFIX}${c.key}` as ReplyOption, gateChoice(c)] as [ReplyOption, string]), ...GATE_CRITERIA];
  const options = ordered.map(o => o[0]);
  const facts = { ...(process ? { process } : {}), current_question: question, expects };
  const schema = { type: 'object', additionalProperties: false, required: ['option'], properties: { option: { type: 'string', enum: options } } };
  const system = [GATE_TASK, '', ...Object.entries(facts).map(([k, v]) => `<${k}>${v}</${k}>`), '', ...ordered.map(([o, text]) => `- ${o}: ${text}`), '', '<json-schema>', JSON.stringify(schema), '</json-schema>', '', 'Respond ONLY with valid JSON matching the schema. No other text.'].join('\n');
  const criteria: Record<string, string> = {};
  const index: { id: string; option: ReplyOption; value?: string }[] = [];
  ordered.forEach(([option, text], i) => { criteria[`o${i}`] = text; index.push({ id: 'pick', option, value: `o${i}` }); });
  return {
    task: 'rank_reply', mode: 'gate', input, conversation: [], question, options, ...(choices.length ? { choices } : {}),
    llm: { system, user: conversationText([], input), schema },
    systemOne: { state: { ...facts, latest_message: input }, questions: { pick: { type: 'choice', criteria, instructions: GATE_TASK } }, index },
  };
}

/**
 * A classes question (owner design 2027-01-01): a question that answers questions names its class (`about`, "the charges listed on
 * their statement") and the facts it can answer (the choices marked `fact`). A reply is ONE of: a question one of those facts answers,
 * any other question about the class (`unknown`), something unrelated (new_request), an acknowledgement that asks nothing (`acknowledged`),
 * not understood (`stalling`, `doubt`, `unclear`),
 * a choice, or a withdrawal. What we cannot answer is never listed: it is every other question of the class.
 * Which facts is asked separately, one yes/no each, so a reply may ask for two. Measured 2027-01-01 on four live menus, 117
 * messages in English and Spanish, 3 runs each: 342 of 351 in the right class, against about 253 for one yes/no per option.
 */
// acknowledged: offered only when the flow that asks has an exit for it, so a flow set older than this engine is never given it.
export interface ReplyClasses { about: string; acknowledged?: boolean }
export const UNDERSTOOD_NOTHING: ReplyOption[] = ['stalling', 'doubt', 'unclear'];
const KNOWN = 'known';
/** The best fact is the one asked for at or above this: the class is already decided, so this only tells the facts apart. */
export const REPLY_FACT_CUT = 0.3;
const CLASSES_TASK = 'What does the latest message do with the current question? Weigh every option against the others.';
export function buildReplyClasses(input: string, conversation: ReplyTurn[], question: string, classes: ReplyClasses, choices: ReplyChoice[] = []): ReplyRankRequest {
  const about = String(classes?.about || '').trim();
  if (!about) throw new Error('rank_reply: a classes question names what it is about');
  const facts = choices.filter(c => c.fact), others = choices.filter(c => !c.fact);
  const choice = (c: ReplyChoice) => `${CHOICE_PREFIX}${c.key}` as ReplyOption;
  const ordered: [ReplyOption | typeof KNOWN, string][] = [
    ...(facts.length ? [[KNOWN, `The latest message asks about ${about}, and one of these answers it:\n${facts.map(f => '- ' + f.label).join('\n')}`] as [typeof KNOWN, string]] : []),
    ...others.map(c => [choice(c), `The latest message picks the option "${c.label}", in any words.`] as [ReplyOption, string]),
    ['unknown', `The latest message asks any other question whose subject is ${about}, one that none of the options above answers.`],
    ['new_request', 'The latest message asks a question with any other subject, or asks to have something done or changed that no option above offers.'],
    ['abort', 'The latest message only withdraws the current request (never mind, forget it) and asks for nothing else.'],
    ...(classes.acknowledged === true ? [['acknowledged', 'The latest message only acknowledges what was said (okay, yes, I see), without thanking, and asks for nothing.'] as [ReplyOption, string]] : []),
    ['stalling', 'The latest message asks the assistant to wait, or is the caller thinking aloud.'],
    ['doubt', 'The latest message says the caller is not sure or does not know what to answer, and asks for nothing.'],
    ['unclear', 'The latest message is a stray word, an unfinished sentence or noise, and does not say what the caller means.'],
  ];
  const criteria: Record<string, string> = {};
  const index: { id: string; option: ReplyOption; value?: string }[] = [];
  const questions: Record<string, unknown> = { pick: { type: 'choice', criteria, instructions: CLASSES_TASK } };
  ordered.forEach(([option, text], i) => { criteria[`o${i}`] = text; index.push({ id: 'pick', option: option as ReplyOption, value: `o${i}` }); });
  facts.forEach((f, i) => {
    questions[`f${i}`] = { type: 'noul', criteria: { true: `The latest message asks for: ${f.label}`, false: 'It does not ask for that.' }, instructions: 'Does the latest message ask for this fact?' };
    index.push({ id: `f${i}`, option: choice(f) });
  });
  // A text model names the fact itself: one selection among every option.
  const named: [ReplyOption, string][] = [...facts.map(f => [choice(f), `The latest message asks for: ${f.label}`] as [ReplyOption, string]), ...ordered.filter(o => o[0] !== KNOWN) as [ReplyOption, string][]];
  const options = named.map(o => o[0]);
  const schema = { type: 'object', additionalProperties: false, required: ['option'], properties: { option: { type: 'string', enum: options } } };
  const system = [TASK, '', '<current-question>', question, '</current-question>', '', CLASSES_TASK, ...named.map(([o, text]) => `- ${o}: ${text}`), '', '<json-schema>', JSON.stringify(schema), '</json-schema>', '', 'Respond ONLY with valid JSON matching the schema. No other text.'].join('\n');
  return {
    task: 'rank_reply', mode: 'classes', input, conversation, question, options, ...(choices.length ? { choices } : {}),
    llm: { system, user: conversationText(conversation, input), schema },
    systemOne: {
      state: { assistant_instructions: `${TASK}\n\nThe current question:\n${question}`, conversation: conversation.map(t => ({ role: t.role, content: t.content })), latest_message: input },
      questions, index,
    },
  };
}

// Multiple corrections to a single offer. Routing is exclusive, a question can accompany any corrections.
// Each executor gets the same closed sets. A partial answer is an executor failure, never consent.
export interface ReplyGroup { field: string; label: string; keys: string[] }
type GroupValues = Record<string,string>;
export function buildGroupedReply(input: string, conversation: ReplyTurn[], question: string, choices: ReplyChoice[], fields: ReplyGroup[], questionsOffered:Record<string,{label:string}>={}, agreements:Record<string,{label:string}>={}): ReplyRankRequest {
  const base = buildReplyRank(input,conversation,question,choices);
  const questions: Record<string,{type:'choice';criteria:GroupValues;instructions:string}> = {};
  const add = (name:string, instructions:string, criteria:GroupValues) => {
    if (!/^[a-z][a-z0-9_]*$/i.test(name) || name in questions) throw new Error('Invalid reply group: '+name);
    questions[name] = {type:'choice',criteria,instructions};
  };
  add('route','What does the caller want to do with this offer?',{
    answers:'Respond to this offer. Includes naming a field or value, even if unavailable, a correction, a refusal or a question about it.',
    abort:'Withdraws the request, including changing their mind about going ahead. Excludes a pause or a correction to one detail.',
    agent:'Ask for a live person or representative.',
    new_request:'Start a different, unrelated request.',
    irrelevant:'Gibberish or background noise only.'
  });
  add('agreement','Did the caller agree or decline?',{yes:'Says yes or agrees.',
    // Other ways of agreeing the form declares (data.replyGroups.agreements): they confirm nothing by themselves.
    ...Object.fromEntries(Object.entries(agreements).map(([id,a])=>{ if (['yes','no','keep'].includes(id)) throw new Error('Invalid agreement: '+id); return [id,a.label]; })),
    no:'Says no or declines.',keep:'Neither stated.'});
  add('question','Does the caller want information about this transaction?',{
    keep:'No information requested. Includes naming an option or asking to change a value, even when phrased as a question about increasing or decreasing it.',
    ask:'Asks for a fact or explanation outside the listed topics.',
    ...Object.fromEntries(Object.entries(questionsOffered).map(([id,s])=>[id,s.label]))
  });
  const available = new Map(choices.filter(c=>!['yes','no','__agent'].includes(c.key)).map(c=>[c.key,c.label]));
  for (const {field,label,keys} of fields) {
    const criteria:GroupValues = {keep:'No change requested, including agreement or refusal alone.',unclear:'Explicit change to this field requested, but unclear or unavailable.'};
    for (const key of keys) {
      if (!available.has(key) || key in criteria) throw new Error('Invalid grouped choice: '+key);
      criteria[key] = available.get(key)!;
      available.delete(key);
    }
    add(field,label+' Choose keep unless the latest reply explicitly selects a value for this field.',criteria);
  }
  if (!fields.length || available.size) throw new Error('Incomplete reply groups');
  const task = 'Interpret only the latest reply. Choose one value independently per field. Do not copy details from the offer into changes. A single number refers to one field only.';
  const properties = Object.fromEntries(Object.entries(questions).map(([id,q])=>[id,{type:'string',enum:Object.keys(q.criteria)}]));
  const schema = {type:'object',required:Object.keys(properties),additionalProperties:false,properties};
  const instructions = task+'\n\nThe current question:\n'+question;
  return {...base,mode:'groups',groups:fields,
    systemOne:{...base.systemOne,questions,index:[],state:{...base.systemOne.state,assistant_instructions:instructions}},
    llm:{user:base.llm.user,schema,system:instructions+'\n'+JSON.stringify(questions)+'\nReturn only JSON matching '+JSON.stringify(schema)}};
}

export function groupedResult(request: ReplyRankRequest, values: unknown): {option:ReplyOption;groups:GroupValues} {
  const entries = Object.entries(request.systemOne.questions);
  if (!values || typeof values !== 'object' || Array.isArray(values) || Object.keys(values).length !== entries.length) throw new Error('Incomplete grouped reply');
  const groups = values as GroupValues;
  for (const [id,q] of entries) {
    if (typeof groups[id] !== 'string' || !Object.hasOwn((q as {criteria:GroupValues}).criteria,groups[id])) throw new Error('Invalid reply group '+id);
  }
  return {option:groups.route==='agent'?'choice:__agent':groups.route as ReplyOption,groups};
}

/** A text model's answer as the canonical reply; throws when it names no offered option. */
export function decodeReplyRankLlm(text: string, request: ReplyRankRequest): { option: ReplyOption; groups?: GroupValues } {
  const parsed = parseJsonObject(text);
  if (request.mode === 'groups') return groupedResult(request,parsed);
  const said = String(parsed.option ?? '').trim().toLowerCase();
  const option = request.options.find(o => o === said) ?? (request.mode === 'rules' ? request.options.find(o => o === `${CHOICE_PREFIX}${said}`) : undefined);
  if (!option) throw new Error(`rank_reply: "${said.slice(0, 40)}" is not an offered option`);
  return { option };
}

/**
 * System One's answers as the canonical reply: the highest-rated option that clears its own cut (REPLY_CUTS, else the
 * threshold), a cleared choice before `answers` and `new_request`; when none does, the default (`answers`: asked again at a choice question, the answer at an open one), with
 * every option's probability (for logs). Throws if any question is unanswered.
 */
export function decodeReplyRankSystemOne(
  answers: Record<string, { noul?: unknown; probabilities?: Record<string, unknown> } | undefined> | undefined,
  request: ReplyRankRequest,
  { threshold = REPLY_YES_THRESHOLD, cuts = REPLY_CUTS }: { threshold?: number; cuts?: Partial<Record<ReplyOption, number>> } = {}
): { option: ReplyOption; also?: string[]; groups?: GroupValues; scores: Record<string, number>; fallback: boolean } {
  const scores: Record<string, number> = {};
  if (request.mode === 'groups') {
    const values: GroupValues = {};
    for (const [id,q] of Object.entries(request.systemOne.questions)) {
      let best = 0;
      for (const key of Object.keys((q as {criteria:GroupValues}).criteria)) {
        const p = answers?.[id]?.probabilities?.[key];
        if (typeof p !== 'number' || !(p >= 0 && p <= 1)) throw new Error('Missing group score: '+id);
        scores[id+'.'+key] = p;
        if (p > best) { best = p; values[id] = key; }
        else if (p === best) delete values[id];
      }
    }
    return {...groupedResult(request,values),scores,fallback:false};
  }
  if (request.mode === 'classes') {
    // The classes exclude each other and cover every reply: the best one is the verdict, with no cut. The facts it names follow.
    for (const q of request.systemOne.index) {
      const p = q.value !== undefined ? answers?.[q.id]?.probabilities?.[q.value] : answers?.[q.id]?.noul;
      if (typeof p !== 'number' || !(p >= 0 && p <= 1)) throw new Error(`System One: question ${q.id} unanswered`);
      scores[q.option] = p;
    }
    const classes = request.systemOne.index.filter(q => q.value !== undefined).map(q => q.option as string);
    const best = classes.reduce((a, b) => (scores[b] > scores[a] ? b : a));
    if (!(scores[best] > 0)) throw new Error('System One: no class has any weight');
    if (best !== KNOWN) return { option: best as ReplyOption, scores, fallback: false };
    const facts = request.systemOne.index.filter(q => q.value === undefined).map(q => q.option).sort((a, b) => scores[b] - scores[a]);
    // a question of the class that no single fact clearly takes is one we cannot answer
    if (scores[facts[0]] < REPLY_FACT_CUT) return { option: 'unknown', scores, fallback: false };
    const routed = (o: ReplyOption) => request.choices?.find(c => CHOICE_PREFIX + c.key === o)?.route;
    const also = routed(facts[0]) ? [] : facts.slice(1).filter(o => scores[o] >= REPLY_ALSO_CUT && !routed(o)).map(o => o.slice(CHOICE_PREFIX.length));
    return { option: facts[0], ...(also.length ? { also } : {}), scores, fallback: false };
  }
  if (request.mode === 'rules' || request.mode === 'gate') {
    // One selection: the highest-rated option, if it clears its own cut; otherwise none (the host answers).
    for (const q of request.systemOne.index) {
      const p = answers?.[q.id]?.probabilities?.[q.value!];
      if (typeof p !== 'number' || !(p >= 0 && p <= 1)) throw new Error(`System One: question ${q.id} unanswered`);
      scores[q.option] = p;
    }
    const best = request.options.reduce((a, b) => (scores[b] > scores[a] ? b : a));
    // A gate's options exclude each other and cover every reply: the best one is the verdict, with no cut. A tie with `answers` is an
    // answer (the field's validator still applies); no weight on any option is no verdict, so the host's alternate decides.
    if (request.mode === 'gate') {
      if (!(scores[best] > 0)) throw new Error('System One: no option of the gate has any weight');
      return { option: scores.answers === scores[best] ? 'answers' : best, scores, fallback: false };
    }
    else { /* a rules question: its cut decides */ }
    return scores[best] >= (cuts[best] ?? threshold) ? { option: best, scores, fallback: false } : { option: NONE_OPTION, scores, fallback: true };
  } else {
    // the independent questions below
  }
  for (const q of request.systemOne.index) {
    // a list question's one choice: each option's probability is its score (the same cuts apply)
    const noul = Number(q.value !== undefined ? answers?.[q.id]?.probabilities?.[q.value] : answers?.[q.id]?.noul);
    if (!Number.isFinite(noul)) throw new Error(`System One: question ${q.id} unanswered`);
    scores[q.option] = noul;
  }
  const cleared = request.systemOne.index.map(q => q.option).filter(o => scores[o] >= (cuts[o] ?? threshold)).sort((a, b) => scores[b] - scores[a]);
  // A cleared choice is taken over `answers` and `new_request` (owner 2026-10-28: a request that names an offered option
  // is that option, "Representative." is the agent); only `abort` keeps its rank.
  // A refusal that names another offered choice is that choice (owner 2026-11-12; prod CAc00caf: "no era membresía… es
  // monitor" at the Club cancellation scored no .94, mcm .57, and the correction was lost): a cleared choice other than
  // NO, YES and an escape (`__agent`) is taken over the NO.
  const firstChoice = cleared.find(o => o.startsWith(CHOICE_PREFIX));
  const named = firstChoice === `${CHOICE_PREFIX}no` ? cleared.find(o => o.startsWith(CHOICE_PREFIX) && ![`${CHOICE_PREFIX}no`, `${CHOICE_PREFIX}yes`].includes(o) && !o.startsWith(`${CHOICE_PREFIX}__`)) : undefined;
  const choice = named ?? firstChoice;
  // `irrelevant` rated above every cleared choice wins (owner 2026-11-15): it asks the question again and moves nothing,
  // so it is the safer verdict when a false pick could transfer the call. A reply a question's reader takes (an agent
  // request such as "Operator.") never reaches the ranker.
  const yieldsToChoice = (named !== undefined && cleared[0] === `${CHOICE_PREFIX}no`) || cleared[0] === 'answers' || cleared[0] === 'new_request';
  // A clear ask outranks noise (owner 2026-11-02, prod "¿Quién habla?" irrelevant .85, new_request .72): with both cleared the reply is a request.
  const best = choice && yieldsToChoice ? choice : cleared[0] === 'irrelevant' && !choice && cleared.includes('new_request') ? 'new_request' : cleared[0];
  // Noise below its own cut can still veto a weaker pick. Keep the existing precedence for a clear new request.
  if (firstChoice && best === choice && scores.irrelevant > scores[firstChoice]) {
    return { option: cleared.includes('new_request') ? 'new_request' : 'irrelevant', scores, fallback: false };
  }
  if (best) {
    // A question's own choices that also cleared REPLY_ALSO_CUT, by score. An escape (`__agent`) is never a second pick.
    const also = best.startsWith(CHOICE_PREFIX) ? cleared.filter(o => o !== best && o.startsWith(CHOICE_PREFIX) && !o.startsWith(`${CHOICE_PREFIX}__`) && scores[o] >= REPLY_ALSO_CUT).map(o => o.slice(CHOICE_PREFIX.length)) : [];
    return { option: best, ...(also.length ? { also } : {}), scores, fallback: false };
  } else {
    return { option: REPLY_DEFAULT, scores, fallback: true };
  }
}

/** Is this jsfe's reply-rank request (a host's aiCallback receives it as the 4th argument)? */
export function isReplyRankRequest(request: unknown): request is ReplyRankRequest {
  const r = request as ReplyRankRequest | null | undefined;
  return !!r && r.task === 'rank_reply' && Array.isArray(r.options) && !!r.systemOne && !!r.llm;
}

function parseJsonObject(text: string): Record<string, unknown> {
  const t = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse((t.match(/\{[\s\S]*\}/) || [t])[0]);
  } catch {
    throw new Error(`not JSON: ${t.slice(0, 60)}`);
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not a JSON object');
  return parsed as Record<string, unknown>;
}
