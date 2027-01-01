import {RANK_LABEL_JS} from './rank-label.js';
import {ANSWER_WORDS} from '../helpers/answer.js';
import {CONTEXTUAL_RESPONSES_REQUIREMENT,hasFormResponse,contextualResponseRuntimeSteps} from '../helpers/contextual-response.js';
/**
 * The FORM convention's system workers (owner direction and decisions 2026-10-19; spec: the jsfe-flow-designer skill,
 * references/collect-input-pattern.md and references/manifests.md). This file is their SOURCE: the flows below are
 * written into system.flows.dev.json by id, and --check fails when the file differs. Never edit them in the JSON.
 *
 *   node forms/system-forms.mjs --write    # replace / append these flows in system.flows.dev.json
 *   node forms/system-forms.mjs --check    # exit 1 when system.flows.dev.json differs from this source
 *
 * Collection:  run-form (the reentrant loop, shared scope), collect-input (ask one input, read the answer against the
 *              form chain), collect-input-accept (validate + store, one reading at a time), disambiguate-input,
 *              form-done (hand the result to the parent, clear the form), the sub-forms collect-address and
 *              collect-credit-card, validate-card-number / validate-card-expiration.
 * Retrieval:   provide-data (gate → load → answer), load-source, answer-facts.
 *
 * State lives in cargo.forms[<form id>] = { values, attempts, replays, parent, result_input, specs }: cargo is the only
 * state that survives DISPATCH and reboot, so a caller who leaves a form resumes it. Results of finished forms:
 * cargo.formResults[<form id>].
 */
import {INPUT_PROPOSALS_REQUIREMENT,hasInputProposals,proposalRuntimeSteps} from './proposal-runtime.js';
import { resolveFormInputs, validateFormIncompleteOutcome, validateFormExhaustion } from '../helpers/form-state.js';

// ── step helpers ────────────────────────────────────────────────────────────────────────────────────────────────
const SET = (id, variable, value) => ({ id, type: 'SET', variable, value });
const SIDE = (id, value) => SET(id, 'assignment_side_effect', value);
const NOOP = (id) => SET(id, 'noop', 'true');
const SAY = (id, value, value_es) => ({ id, type: 'SAY', value, value_es });
const END = (id, extra = {}) => ({ id, type: 'END', ...extra });
const FLOW = (id, value, callType = 'call', parameters) => ({ id, type: 'FLOW', value, callType, ...(callType === 'replace' ? { initializeDefaults: true } : {}), ...(parameters ? { parameters } : {}) });
/** One conditional step: a CASE with one branch and a no-op default (the engine has no step-level guard). */
const WHEN = (id, condition, step) => ({ id, type: 'CASE', branches: { [`condition: ${condition}`]: step, default: NOOP(`${id}_skip`) } });
const vars = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { type: Array.isArray(v) ? 'array' : v === null || typeof v === 'object' ? 'object' : typeof v, value: v }]));
const incompleteAttrs=(form,reason)=>({outcome:`{{formIncompleteOutcome(cargo,${form},{outcome:'unresolved',reason:${reason}}).outcome}}`,reason:`{{formIncompleteOutcome(cargo,${form},{outcome:'unresolved',reason:${reason}}).reason}}`});
const recoveryAttrs=(form,reason,failure=false,mode='resume')=>{const call=`formConversationOutcome(cargo,${form},${reason},${failure},${JSON.stringify(mode)})`;return {outcome:`{{${call}.outcome}}`,reason:`{{${call}.reason}}`,recovery:{version:1,mode:`{{${call}.recovery.mode}}`,reason:`{{${call}.recovery.reason}}`,form:`{{${call}.recovery.form || ''}}`,flow:`{{${call}.recovery.flow || ''}}`}};};
const incompleteDispatch=(id,form,reason)=>({id,type:'DISPATCH',...recoveryAttrs(form,reason,true,'none')});
const yieldDispatch=(id,form,reason)=>({id,type:'DISPATCH',...recoveryAttrs(form,reason)});
const recoveryStamp=(id,form,reason,mode='resume')=>({...SET(id,'noop','true'),recovery:recoveryAttrs(form,reason,true,mode).recovery});
const optionalIncomplete=(id,condition,form,reason)=>WHEN(id,`(${condition}) && !!formIncompleteOutcome(cargo,${form},{outcome:'unresolved',reason:${reason}}).owner`,incompleteDispatch(id+'_dispatch',form,reason));


/** A SET value that yields this text: with {{ }} it is a template (as is); without, a JS string literal. */
export const textValue = (text) => (String(text).includes('{{') ? String(text) : JSON.stringify(String(text)));
// The field name a caller hears: the field's own, never the joined label that tells it from another form's (owner 2026-12-30).
const spokenJS=(hit,es=false)=>es?`(${hit}.own_label_es || ${hit}.label_es || ${hit}.label || ${hit}.name)`:`(${hit}.own_label || ${hit}.label || ${hit}.name)`;
// A question between two fields whose own names are the same keeps the joined labels: only the form tells them apart.
const spokenEachJS=(es=false)=>`readings.map(function (r) { var said = ${spokenJS('r',es)}; return readings.some(function (o) { return o !== r && ${spokenJS('o',es)} === said; }) ? ${es?'(r.label_es || r.label)':'r.label'} : said; })`;
// Keys for a numbered menu: 1..9 without 8, the language key (owner rule 2026-10-19).
const KEYS_JS = "(function (n) { var k = []; for (var i = 1; k.length < n && i <= 9; i++) { if (i !== 8) { k.push(String(i)); } } return k; })";
// Month names a card expiration may be said with (English, Spanish), longest first so 'sept' is not read as 'sep'.
const MONTH_NAMES = [['september',9],['septiembre',9],['setiembre',9],['february',2],['febrero',2],['november',11],['noviembre',11],
   ['december',12],['diciembre',12],['january',1],['octubre',10],['october',10],['august',8],['agosto',8],['enero',1],['marzo',3],
   ['march',3],['abril',4],['april',4],['junio',6],['julio',7],['mayo',5],['june',6],['july',7],['sept',9],['jan',1],['ene',1],
   ['feb',2],['mar',3],['apr',4],['abr',4],['may',5],['jun',6],['jul',7],['aug',8],['ago',8],['sep',9],['oct',10],['nov',11],
   ['dec',12],['dic',12]];
const MONTH_RE = MONTH_NAMES.map(([n]) => n).join('|');

// ── field presets (decision 2A): ONE library, read only by collect-input ─────────────────────────────────────────
// A form uses a preset by name ({ name, field }); keys it gives override the preset's (e.g. a tenant's account pattern).
export const FIELD_PRESETS = {
   // complete: a US/Canada number is whole at 10 keys starting 2-9, or 11 starting with 1, so the keypad submits it on its last key
   // (prod 2026-11-21: "2133698962" keyed at a new-cell question waited 4.5 s for an 11th key, and speech in that wait replaced it).
   phone: { label: 'phone number', label_es: 'número de teléfono', profile: { kind: 'phone' }, digits: { min: 10, max: 11, complete: [{ first: '23456789', lengths: [10] }, { first: '1', lengths: [11] }] },
      length_message: 'I heard {heard} digits; a phone number has 10.', length_message_es: 'Escuché {heard} dígitos; el número de teléfono tiene 10.',
      question: 'What is your phone number?', question_es: '¿Cuál es su número de teléfono?',
      retry: 'Please say or enter your 10-digit phone number.', retry_es: 'Por favor diga o ingrese su número de teléfono de 10 dígitos.',
      retry_text: 'Please type your 10-digit phone number.', retry_text_es: 'Por favor escriba su número de teléfono de 10 dígitos.' },
   email: { label: 'email address', label_es: 'correo electrónico', profile: { kind: 'email' },
      question: 'What is your email address?', question_es: '¿Cuál es su correo electrónico?',
      retry: 'Please say your email address, for example juan at gmail dot com.', retry_es: 'Por favor diga su correo electrónico, por ejemplo juan arroba gmail punto com.',
      retry_text: 'Please type your email address, for example juan@gmail.com.', retry_text_es: 'Por favor escriba su correo electrónico, por ejemplo juan@gmail.com.' },
   zip: { label: 'ZIP code', label_es: 'código postal', profile: { kind: 'digits', min: 5, max: 5, refuse_amount_shape: true }, digits: { min: 5, max: 5 },
      rank_parameters: [{ name: 'zip', description: 'The 5-digit ZIP code, as the caller said it.' }],
      length_message: 'I heard {heard} digits; a ZIP code has 5.', length_message_es: 'Escuché {heard} dígitos; el código postal tiene 5.',
      question: 'What is your ZIP code?', question_es: '¿Cuál es su código postal?',
      retry: 'Please say or enter your 5-digit ZIP code.', retry_es: 'Por favor diga o ingrese su código postal de 5 dígitos.',
      retry_text: 'Please type your 5-digit ZIP code.', retry_text_es: 'Por favor escriba su código postal de 5 dígitos.' },
   account_number: { label: 'account number', label_es: 'número de cuenta', profile: { kind: 'identifier', pattern: '^\\d{6,12}$' }, digits: { min: 6, max: 12 },
      length_message: 'I heard {heard} digits; the account number has {lengths}.', length_message_es: 'Escuché {heard} dígitos; el número de cuenta tiene {lengths}.',
      question: 'What is your account number?', question_es: '¿Cuál es su número de cuenta?',
      retry: 'Please say or enter your account number.', retry_es: 'Por favor diga o ingrese su número de cuenta.',
      retry_text: 'Please type your account number.', retry_text_es: 'Por favor escriba su número de cuenta.' },
   ssn_last4: { label: 'last four digits of your Social Security number', label_es: 'últimos cuatro dígitos de su Seguro Social',
      rank_parameters: [{ name: 'ssn_last4', description: 'The last four digits of the Social Security number, as the caller said them.' }],
      profile: { kind: 'digits', min: 4, max: 4 }, digits: { min: 4, max: 4 }, pii: true,
      length_message: 'I heard {heard} digits; I need only the last 4.', length_message_es: 'Escuché {heard} dígitos; solo necesito los últimos 4.',
      question: 'What are the last four digits of your Social Security number?', question_es: '¿Cuáles son los últimos cuatro dígitos de su Seguro Social?' },
   amount: { label: 'amount', label_es: 'monto', profile: { kind: 'amount', min: 0.01 }, amount: true,
      question: 'How much?', question_es: '¿Cuánto?' },
   street_address: { label: 'street address', label_es: 'dirección', argument_description: 'A street number and street name', profile: { kind: 'text' },
      question: 'What is your street address?', question_es: '¿Cuál es su dirección?' },
   city: { label: 'city', label_es: 'ciudad', argument_description: 'The name of a city', profile: { kind: 'text' }, question: 'What city?', question_es: '¿En qué ciudad?' },
   state: { label: 'state', label_es: 'estado', profile: { kind: 'pattern', regex: '^\\s*(?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia|Puerto Rico|AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|PR)\\s*$' },
      question: 'What state?', question_es: '¿En qué estado?' },
   card_number: { label: 'card number', label_es: 'número de tarjeta', accumulate: true, accumulate_first: '^[2-6]', profile: { kind: 'digits', min: 13, max: 19 }, digits: { min: 13, max: 19, complete:[{first:'4',lengths:[16]},{first:'25',lengths:[16]},{first:'3',lengths:[15]},{first:'6',lengths:[16]}] },
      rank_parameters: [{ name: 'card_number', description: 'The card number, every digit as the caller said it.' }],
      pii: true, validator: 'validate-card-number',
      length_message: 'I heard {heard} digits; a card number has 16, or 15 for American Express.', length_message_es: 'Escuché {heard} dígitos; el número de la tarjeta tiene 16, o 15 si es American Express.',
      question: 'Please say or enter your card number.', question_es: 'Por favor diga o ingrese el número de su tarjeta.',
      question_text: 'Please type your card number.', question_text_es: 'Por favor escriba el número de su tarjeta.',
      retry: 'Please say or enter the full card number.', retry_es: 'Por favor diga o ingrese el número completo de su tarjeta.',
      retry_text: 'Please type the full card number.', retry_text_es: 'Por favor escriba el número completo de su tarjeta.' },
   card_expiration: { label: 'expiration date', label_es: 'fecha de vencimiento',
      // MM0YY: a zero said between month and year ("020 28", prod 2026-10-25 14:10, was taken for the billing ZIP).
      // Up to two words between month and year ("el mes 06 año 31", prod 2026-10-28 21:54, was asked again); a month by name.
      // A spoken separator with the digits apart: "0 4 guion 3 1" (owner 2026-11-02; prod 2026-11-01 15:19 was asked again),
      // with STT's punctuation around it: "10, diagonal 31." (prod 2026-11-15 16:37 was asked again).
      // STT's comma or period between month and year: "Es mes 2, 2027." (owner 2026-11-25; prod 2026-11-24 20:05 got the ZIP hint).
      // Four single digits, month then year, with words around them: "0 6 3 0 30 se vence" (owner 2026-11-15; prod 2026-11-14): asked_regex.
      profile: { kind: 'pattern', regex: `\\b(0?[1-9]|1[0-2]|${MONTH_RE})\\.?(?:[\\s,.]*(?:/|-|del?|año|ano|year|of)(?=[\\s\\d])){0,2}[\\s,.]*(?:20)?(\\d{2})\\b|\\b0[1-9]0\\s+(?:20)?\\d{2}\\b|\\b(?:0\\s?[1-9]|1\\s?[0-2]|[1-9])[\\s,.]*(?:gui[oó]n|dash|hyphen|slash|barra|diagonal)[\\s,.]*(?:2\\s?0\\s?)?\\d\\s?\\d\\b`,
         // Read only at its own question, when nothing else read the answer: out of order, "1 2 3 6" is a security code (prod 2026-11-14 15:20).
         asked_regex: `\\b(?:0\\s[1-9]|1\\s[0-2])\\s\\d\\s\\d\\b` }, digits: { min: 3, max: 6 },
      validator: 'validate-card-expiration',
      // Out of order it fills only beside its word, as the security code and the ZIP do (owner 2026-11-17).
      confirm_out_of_order: { word: 'EXPIRATION', word_es: 'VENCIMIENTO', message: 'If {value} is the expiration date of the card, add the word {word}.', message_es: 'Si {value} es la fecha de vencimiento de la tarjeta, agregue la palabra {word}.' },
      question: 'What is the expiration date, month and year?', question_es: '¿Cuál es la fecha de vencimiento, mes y año?',
      retry: 'Please say or enter the expiration as four digits, month then year, like 0 9 2 8.', retry_es: 'Por favor diga o ingrese el vencimiento en cuatro dígitos, mes y año, por ejemplo 0 9 2 8.',
      retry_text: 'Please type the expiration as four digits, month then year, like 0928.', retry_text_es: 'Por favor escriba el vencimiento en cuatro dígitos, mes y año, por ejemplo 0928.' },
   card_cvv: { label: 'security code', label_es: 'código de seguridad', profile: { kind: 'digits', min: 3, max: 4 }, digits: { min: 3, max: 4 }, pii: true,
      rank_parameters: [{ name: 'security_code', description: "The card's 3- or 4-digit security code, as the caller said it." }],
      length_message: 'I heard {heard} digits; the security code has 3, or 4 on the front of an American Express card.', length_message_es: 'Escuché {heard} dígitos; el código de seguridad tiene 3, o 4 al frente de una American Express.',
      validator: 'validate-card-cvv',
      // A bare 3-4 digit number out of order may be a group of the card number (prod 2026-11-16: a lone 4-digit group at the card number
      // question was stored as the code and three Visa charges were declined), so it fills the code only beside the word (owner 2026-11-17).
      confirm_out_of_order: { word: 'SECURITY CODE', word_es: 'CÓDIGO DE SEGURIDAD', message: 'If {value} is the security code of the card, add the words {word}.', message_es: 'Si {value} es el código de seguridad de la tarjeta, agregue las palabras {word}.' },
      question: 'What is the security code on the back of the card?', question_es: '¿Cuál es el código de seguridad al reverso de la tarjeta?' },
   // A bare five-digit number out of order may be anything (prod 2026-11-11: it replaced an answered ZIP), so it fills the
   // billing ZIP only beside the word (owner 2026-11-11).
   card_zip: { label: 'billing ZIP code', label_es: 'código postal de facturación', profile: { kind: 'digits', min: 5, max: 5, refuse_amount_shape: true }, digits: { min: 5, max: 5 },
      rank_parameters: [{ name: 'zip', description: "The card's 5-digit billing ZIP code, as the caller said it." }],
      length_message: 'I heard {heard} digits; the billing ZIP code has 5.', length_message_es: 'Escuché {heard} dígitos; el código postal de facturación tiene 5.',
      confirm_out_of_order: { word: 'ZIP', word_es: 'CÓDIGO POSTAL', message: 'If {value} is the billing ZIP code of the card, add the word {word}.', message_es: 'Si {value} es el código postal de facturación de la tarjeta, agregue las palabras {word}.' },
      question: 'What is the billing ZIP code for the card?', question_es: '¿Cuál es el código postal de facturación de la tarjeta?' },
};


// ── a form flow (the shape every form follows; tenant forms are written the same way) ──────────────────────────────
/**
 * The form shell: declare inputs, run the loop, hand the result on. `after` = the form's own steps once complete.
 * `confirm` ({ question, question_es } — SAY-style templates that may read cargo.forms[<id>].values; build them in
 * `before_confirm` SET steps when they need computing): the confirmation, asked every time after the loop and
 * never an input. It is soft unless `confirm_soft` is false (confirmationFirmness: firm only for a payment): a soft
 * confirmation's YES is read as a soft input confirmation's and is offered to the reply ranker; a firm one's is neither. YES runs `after`; NO runs `declined`; a correction given there goes through the form's own matching
 * and the form runs again (so whatever the correction made missing is asked).
 */
/**
 * Context-aware acceptance (docs/copilot-reference.md §5) is standard for every form; its declarations are checked here,
 * at definition time: a confirmation is a firm or soft choice keyed yes and no; invites list input names (of this form
 * or an enclosing one, resolved at run time by scope).
 */
/** rank_parameters and a choice's parameters: [{ name, description, type?, reads?, said_only? }] (reads: the input the value answers;
 * said_only: an amount counts only when the caller's own words hold that number). */
export function validateRankParameters(id, name, what, list, choice=false) {
   if (list === undefined) return;
   if (!Array.isArray(list) || !list.length || list.some((p) => !p || typeof p !== 'object' || !/^[A-Za-z_$][\w$]*$/.test(String(p.name || '')) || typeof p.description !== 'string' || !p.description.trim() || (p.type !== undefined && !['string', 'number', 'integer', 'boolean'].includes(p.type)) || (p.reads !== undefined && (typeof p.reads !== 'string' || !p.reads)) || Object.keys(p).some((k) => !['name', 'description', 'type', 'reads', 'said_only'].includes(k) && !(choice && ['enumDescriptions','enumNone'].includes(k))) || (p.said_only !== undefined && typeof p.said_only !== 'boolean'))) throw new Error(`FORM ${id}: ${name} ${what} must list { name, description, type?, reads? }`);
   for(const p of list)if(p.enumDescriptions!==undefined||p.enumNone!==undefined){
      const meanings=p.enumDescriptions;
      if((p.type && p.type!=='string') || p.reads === name || p.said_only || typeof p.enumNone!=='string' || !p.enumNone.trim() ||
         !meanings || typeof meanings!=='object' || Array.isArray(meanings) || !Object.keys(meanings).length ||
         Object.entries(meanings).some(([k,v])=>!k.trim()||k==='none'||typeof v!=='string'||!v.trim()))
         throw new Error(`FORM ${id}: ${name} ${what} needs a described string choice with explicit absence`);
   }
}
function validateAcceptanceDeclarations(id, inputs) {
   // rank_parameters belong to the asked input: a group (any_of) is asked as one
   for (const input of inputs || []) { validateRankParameters(id, input.name, 'rank_parameters', input.rank_parameters); for (const member of input.any_of || []) validateRankParameters(id, member.name, 'rank_parameters', member.rank_parameters); }
   const fields = (inputs || []).flatMap((i) => i.any_of || [i]);
   for (const input of fields) {
      if (input.confirmation !== undefined) {
         const keys = (input.profile?.choices || []).map((choice) => choice.key);
         if (!['firm', 'soft'].includes(input.confirmation) || input.profile?.kind !== 'choice' || !keys.includes('yes') || !keys.includes('no')) throw new Error(`FORM ${id}: ${input.name} confirmation must be "firm" or "soft" on a choice keyed yes and no`);
      } else {
         // not a confirmation
      }
      for (const choice of input.profile?.choices || []) {
         validateRankParameters(id, input.name, `choice ${choice.key} parameters`, choice.parameters,true);
         for (const p of choice.parameters || []) if (p.enumNone && p.reads) {
            const target = fields.find(f => f.name === p.reads);
            if (!Object.keys(p.enumDescriptions).every(k => target?.profile?.choices?.some(c => c.key === k)))
               throw new Error(`FORM ${id}: ${input.name} argument ${p.name} must name choices of ${p.reads}`);
         }
      }
      if (input.invites !== undefined && (!Array.isArray(input.invites) || !input.invites.every((name) => typeof name === 'string' && name))) throw new Error(`FORM ${id}: ${input.name} invites must list input names`);
      else { /* no invites, or a list of names */ }
   }
}

/**
 * input.form_client: false (never on a form card) or how a form card draws it (docs/form-client.md). Every key is optional
 * except a control's own requirements:
 * - control 'date' {range_from?, min?, max?, timezone?}: a date's min and max are whole days from today in `timezone`
 *   (required with either); range_from names the start of a range, a date input of this form that is not itself an end.
 * - control 'number' {min?, max?}: bounds on the value.
 * - control 'place' {types, regions?, fills?}: suggests what the caller types from the host's place service: types
 *   'cities' or 'address', regions up to 15 ISO 3166-1 alpha-2 country codes; fills {input: part} names inputs of this
 *   form a pick fills with a part of the picked place (postal_code, locality, admin_area, country).
 * - control 'postal' {regions?, fills}: a postal code the host looks up as it is completed; the card shows the place it
 *   names, and fills {input: part} fills inputs of this form with its locality (and, for a combobox, the code's other
 *   localities as its options) or admin_area.
 * - control 'combobox': a choice that also takes other text (accept_other), drawn as a text box offering its choices.
 * - control 'options' {options_from}: a text box with ready replies the card offers beside it (buttons, or a list when there
 *   are many). options_from names the form data holding them, [{key, label, label_es?}]; a pick submits its key as the
 *   typed reply would be, so the profile reads it unchanged and no channel without a card is affected.
 * - autofill: the HTML autocomplete token the browser may fill the box from (a saved address, name, email or phone).
 * Checked at definition time; malformed fails.
 */
const FORM_CLIENT_KEYS = { date: ['control', 'range_from', 'min', 'max', 'timezone', 'autofill'], number: ['control', 'min', 'max', 'autofill'],
   place: ['control', 'types', 'regions', 'fills', 'autofill'], postal: ['control', 'regions', 'fills', 'autofill'], combobox: ['control', 'autofill'],
   options: ['control', 'options_from', 'autofill'], none: ['autofill'] };
const FORM_CLIENT_KINDS = ['pattern', 'text', 'digits', 'amount', 'identifier'];
const FORM_CONTROL_KINDS = { place: ['pattern', 'text'], postal: ['digits', 'pattern', 'text', 'identifier'], combobox: ['choice'], options: ['pattern', 'text'],
   none: ['pattern', 'text', 'digits', 'amount', 'identifier', 'email', 'phone', 'choice'] };
const FORM_PLACE_TYPES = ['cities', 'address'];
const FORM_FILL_PARTS = { place: ['postal_code', 'locality', 'admin_area', 'country'], postal: ['locality', 'admin_area'] };
// Positive whitelist: what a browser may fill from its own saved data. No payment card or one-time-code token: those are
// sensitive, and a sensitive input never takes a form_client control.
export const FORM_AUTOFILL_TOKENS = ['name', 'given-name', 'additional-name', 'family-name', 'honorific-prefix', 'honorific-suffix', 'nickname',
   'organization', 'organization-title', 'email', 'tel', 'tel-national', 'street-address', 'address-line1', 'address-line2', 'address-line3',
   'address-level1', 'address-level2', 'address-level3', 'postal-code', 'country', 'country-name', 'bday', 'sex', 'language', 'url'];
function validateFormClientControls(id, inputs) {
   const all = (inputs || []).flatMap((input) => input.any_of || [input]);
   const fail = (input, message) => { throw new Error(`FORM ${id}: ${input.name} form_client ${message}`); };
   for (const input of all) {
      for (const choice of input.profile?.choices || []) {
         const display = choice.form_client;
         if (display === undefined || display === false) continue;
         if (!display || !['label','label_es'].every(k => typeof display[k] === 'string' && display[k].trim()) ||
             Object.keys(display).some(k => k !== 'label' && k !== 'label_es')) {
            fail(input, 'choice ' + choice.key + ' needs false or {label, label_es}');
         }
      }
      const declared = input.form_client;
      if (declared === undefined || declared === false) continue;
      else if (!declared || typeof declared !== 'object' || Array.isArray(declared)) fail(input, 'must be false or {control?, autofill?, ...}');
      else if (declared.control !== undefined && (declared.control === 'none' || !Object.hasOwn(FORM_CLIENT_KEYS, declared.control))) fail(input, 'control must be "date", "number", "place", "postal", "combobox" or "options"');
      else { /* a control object, or autofill alone; checked below */ }
      const control = declared.control ?? 'none';
      const extra = Object.keys(declared).filter((key) => !FORM_CLIENT_KEYS[control].includes(key));
      if (extra.length) fail(input, control === 'none' ? `without a control declares only autofill, not ${extra.join(', ')}` : `${control} cannot declare ${extra.join(', ')}`);
      const kinds = FORM_CONTROL_KINDS[control] || FORM_CLIENT_KINDS;
      const kind = (input.profile || FIELD_PRESETS[input.field]?.profile)?.kind;
      if (!kinds.includes(kind)) fail(input, `${control === 'none' ? 'autofill' : control + ' control'} needs a profile of kind ${kinds.join(', ')}`);
      if (input.pii === true) fail(input, 'control cannot draw a sensitive input');
      if (declared.autofill !== undefined && !FORM_AUTOFILL_TOKENS.includes(declared.autofill)) fail(input, `autofill ${JSON.stringify(declared.autofill)} is not one of ${FORM_AUTOFILL_TOKENS.join(', ')}`);
      if (control === 'combobox' && (input.profile || {}).accept_other !== true) fail(input, 'combobox needs a choice that accepts other text (accept_other)');
      if (control === 'options' && (typeof declared.options_from !== 'string' || !/^[A-Za-z_]\w{0,63}$/.test(declared.options_from))) fail(input, 'options needs options_from: the name of the form data holding the replies');
      for (const key of ['min', 'max']) if (declared[key] !== undefined && !Number.isInteger(declared[key])) fail(input, `${key} must be a whole number`);
      if (Number.isInteger(declared.min) && Number.isInteger(declared.max) && declared.min > declared.max) fail(input, 'min is above max');
      if (control === 'date') {
         if ((declared.min !== undefined || declared.max !== undefined) && declared.timezone === undefined) fail(input, 'min and max are days from today: declare the timezone they count in');
         if (declared.timezone !== undefined) {
            try { new Intl.DateTimeFormat('en-CA', { timeZone: declared.timezone }); } catch { fail(input, `timezone ${JSON.stringify(declared.timezone)} is not an IANA time zone`); }
         } else { /* no bounds, no time zone */ }
         if (declared.range_from !== undefined) {
            const start = all.find((other) => other.name === declared.range_from);
            if (!start || start === input) fail(input, 'range_from must name another input of this form');
            else if (start.form_client?.control !== 'date' || start.form_client.range_from !== undefined) fail(input, `range_from ${start.name} must be a date control that is not itself a range end`);
            else { /* a valid range start */ }
         } else { /* a single date or a range start */ }
      } else if (control === 'place' || control === 'postal') {
         if (control === 'place' && !FORM_PLACE_TYPES.includes(declared.types)) fail(input, `types must be ${FORM_PLACE_TYPES.map((type) => `"${type}"`).join(' or ')}`);
         if (declared.regions !== undefined && (!Array.isArray(declared.regions) || !declared.regions.length || declared.regions.length > 15 ||
            !declared.regions.every((region) => typeof region === 'string' && /^[a-z]{2}$/i.test(region)))) fail(input, 'regions must be 1 to 15 two-letter country codes');
         else { /* any region, or a valid list */ }
         const fills = declared.fills;
         if (fills === undefined && control === 'postal') fail(input, 'postal needs fills: the inputs its place fills');
         else if (fills !== undefined) {
            if (!fills || typeof fills !== 'object' || Array.isArray(fills) || !Object.keys(fills).length || Object.keys(fills).length > 8) fail(input, 'fills must map 1 to 8 inputs to a part');
            for (const [name, part] of Object.entries(fills)) {
               const target = all.find((other) => other.name === name);
               if (!target || target === input) fail(input, `fills ${name} must name another input of this form`);
               else if (target.pii === true || target.form_client === false) fail(input, `fills ${name} must be an input a card can draw`);
               else if (!FORM_FILL_PARTS[control].includes(part)) fail(input, `fills ${name}: part must be ${FORM_FILL_PARTS[control].join(', ')}`);
               else { /* a valid fill */ }
            }
         } else { /* a place that fills nothing else */ }
      } else { /* a number, a combobox or autofill alone */ }
   }
}

/** How firm a form's confirmation is: firm ONLY when an action it authorizes is a payment (effect 'charge'); every other
 * confirmation is soft, a plain form's (no action) included (owner 2026-11-09). confirm.exact is separate: it binds the
 * action to the confirmed values, whatever the confirmation's firmness. */
export function confirmationFirmness(performs) {
   return Array.isArray(performs) && performs.some((action) => action?.effect === 'charge') ? 'firm' : 'soft';
}
export function formFlow({ id, name, version, description, inputs, after = [], extraVars = {}, parameters = [], confirm = null, confirm_soft = confirmationFirmness([]) === 'soft', before_confirm = [], declined = [], stop = '', close_on_stop = false, on_no = '', resume_on_parent_change = false, before = [], done = true, primary = false, scope = 'isolated', validator = '', confirmation_condition = 'true', prompt = undefined, prompt_es = undefined, incomplete_outcome = null, on_exhausted = null, must_complete = false, first_task = '', first_task_es = '', user_description = '', user_description_es = '', process = '', rank_answers = true, introduction = '', introduction_es = '', acknowledge = 'all' }) {
   validateFormExhaustion(on_exhausted);
   for (const [key, text] of Object.entries({ introduction, introduction_es })) if (typeof text !== 'string' || text.includes('{{')) throw new Error(`FORM ${id}: ${key} must be plain text`);
   if (introduction_es && !introduction) throw new Error(`FORM ${id}: introduction_es needs introduction`);
   if (acknowledge !== 'all' && acknowledge !== 'data') throw new Error(`FORM ${id}: acknowledge must be 'all' or 'data'`);
   if (typeof process !== 'string') throw new Error(`FORM ${id}: process must be plain text`);
   if (typeof rank_answers !== 'boolean') throw new Error(`FORM ${id}: rank_answers must be true or false`);
   if (on_no !== '' && (typeof on_no !== 'string' || !/^[\w-]+$/.test(on_no))) throw new Error(`FORM ${id}: on_no must be a flow id`);
   if (typeof must_complete !== 'boolean') throw new Error(`FORM ${id}: must_complete must be true or false`);
   validateAcceptanceDeclarations(id, inputs);
   validateFormClientControls(id, inputs);
   if (confirm && typeof confirm === 'object') validateRankParameters(id, 'confirm', 'rank_parameters', confirm.rank_parameters); else { /* no confirmation */ }
   // confirm.confirmation ('firm' | 'soft', the attribute inputs declare) is definite when declared; a template ('{{…}}')
   // is resolved at run time (an inferred value's descriptor); absent, confirm_soft (confirmationFirmness) decides.
   if (confirm && typeof confirm === 'object' && confirm.confirmation !== undefined && !['firm', 'soft'].includes(confirm.confirmation) && !String(confirm.confirmation).includes('{{')) throw new Error(`FORM ${id}: confirm.confirmation must be "firm" or "soft"`);
   else { /* declared, or derived below */ }
   const confirmFirmness = confirm && typeof confirm === 'object' && confirm.confirmation !== undefined ? confirm.confirmation : (confirm_soft === true ? 'soft' : 'firm');
   const incompleteFrom=incomplete_outcome && Object.hasOwn(incomplete_outcome,'from');
   if(incompleteFrom) {
      if(Object.keys(incomplete_outcome).length!==1||typeof incomplete_outcome.from!=='string'||!/^[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*$/.test(incomplete_outcome.from)||!parameters.some(p=>p.name===incomplete_outcome.from.split('.')[0]&&p.type==='object'))throw new Error('FORM incomplete_outcome.from must reference a declared object parameter');
   } else validateFormIncompleteOutcome(incomplete_outcome);
   const incompleteExpression=incompleteFrom?`formPath(currentContext, ${JSON.stringify(incomplete_outcome.from)})`:'form_incomplete_outcome';
   const confirmSteps = confirm ? [
      // FLOW parameters are paths only: the question is built here, as a SAY-style template, then passed by name
      SET(`${id}_confirm_q`, 'form_confirm_q', textValue(confirm.question)),
      SET(`${id}_confirm_q_es`, 'form_confirm_q_es', textValue(confirm.question_es || confirm.question)),
      SET(`${id}_confirm_firmness`, 'form_confirm_firmness', textValue(confirmFirmness)),
      FLOW(`${id}_confirm`, 'confirm-form', 'call', { form: '{{form_instance}}', confirmation: '{{form_confirm_firmness}}', question: '{{form_confirm_q}}', question_es: '{{form_confirm_q_es}}', phrases:'{{form_confirmation.phrases}}', words:'{{form_confirmation.words}}', clarifications:'{{form_confirmation.clarifications}}', no_keys:'{{form_confirmation.no_keys}}', interrupts:'{{form_confirmation.interrupts}}', invites:'{{form_confirmation.invites}}', named_fields:'{{form_confirmation.named_fields}}', reply_context:'{{form_confirmation.reply_context}}', rank_parameters:'{{form_confirmation.rank_parameters}}', action:'{{form_confirmation.action}}', action_es:'{{form_confirmation.action_es}}', exit_context: '{{exit_context}}', exit_context_es: '{{exit_context_es}}' }),
      // a change read at the confirmation can close this instance (an ancestor's input changed): the owner continues with it
      WHEN(`${id}_closed_at_confirm`, '!cargo.forms[form_instance]', END(`${id}_closed_at_confirm_end`)),
      { id: `${id}_confirmed`, type: 'CASE', branches: {
         [`condition: (cargo.formConfirm || {})[form_instance] === 'changed'`]: FLOW(`${id}_again`, id, 'replace', { parent_form: '{{parent_form}}', result_input: '{{result_input}}', form_instance: '{{form_instance}}' }),
         // NO: the declined flow takes the form's place, so the action below never runs
         [`condition: (cargo.formConfirm || {})[form_instance] === 'no'`]: declined.length ? FLOW(`${id}_declined`, `${id}-declined`, 'replace', { form_instance: '{{form_instance}}' }) : END(`${id}_declined_end`, { outcome: 'resolved', reason: 'declined' }),
         default: NOOP(`${id}_confirmed_yes`) } },
   ] : [];
   return {
      id, name, version, description, scope, metadata:{formProtocol:2, ...(process ? { process } : {})}, parameters: [...parameters, { name: 'form_instance', type: 'string', internal: true, description: 'Internal instance to resume' }], ...(primary ? { primary: true } : {}), ...(prompt ? { prompt, prompt_es } : {}),
      variables: vars({ form_on_exhausted:on_exhausted, form_on_no:on_no, form_must_complete:must_complete, form_incomplete_outcome:incompleteFrom?null:incomplete_outcome, form_instance: '', form_internal_resume: false, form_resume_owner:'', form_arguments:{}, form_exhaustion:null, form_values: {}, form_validation: '', initial_readings: [], inputs: resolveFormInputs(inputs, FIELD_PRESETS), parent_form: '', result_input: '', questions: [], provides: null, exit_context: '', exit_context_es: '', form_confirm_q: '', form_confirm_q_es: '', form_confirm_firmness: '', form_confirmation:confirm || {}, form_should_confirm:false, ...(process ? { form_process:process } : {}), ...(user_description ? { form_user_description:user_description } : {}), ...(user_description_es ? { form_user_description_es:user_description_es } : {}), ...extraVars }),
      steps: [
         ...contextualResponseRuntimeSteps(id,[],hasFormResponse(inputs)?[CONTEXTUAL_RESPONSES_REQUIREMENT]:[]),
         ...(hasFormResponse(inputs)?[{...SET(`${id}_response_reader_required`,'noop',"typeof validateFormResponse === 'function'"),requireTrue:true}]:[]),
         ...proposalRuntimeSteps(id,[],hasInputProposals(inputs)?[INPUT_PROPOSALS_REQUIREMENT]:[]),
         SET(`${id}_resume_kind`, 'form_internal_resume', '!!form_instance'),
         SET(`${id}_open`, 'form_instance', `openFormInstance(cargo, ${JSON.stringify(id)}, inputs, { parent: parent_form || null, input: result_input || '', context:!!parent_form && !result_input, resume_on_parent_change: ${resume_on_parent_change===true}, resume: form_instance || (!parent_form ? (cargo.formTasks || {})[${JSON.stringify(id)}] || '' : ''), providers: provides, questions: questions, incomplete_outcome: ${incompleteExpression}, on_exhausted: form_on_exhausted, on_no: form_on_no, must_complete: form_must_complete${first_task ? `, first_task: ${JSON.stringify(first_task)}` : ''}${first_task_es ? `, first_task_es: ${JSON.stringify(first_task_es)}` : ''}${user_description ? ', user_description: form_user_description' : ''}${user_description_es ? ', user_description_es: form_user_description_es' : ''}${process ? ', process: form_process' : ''}${rank_answers ? '' : ', rank_answers: false'}${acknowledge === 'data' ? ", acknowledge: 'data'" : ''} })`),
         SIDE(`${id}_task`, `(!parent_form ? (cargo.formTasks = cargo.formTasks || {}, cargo.formTasks[${JSON.stringify(id)}] = form_instance) : true, true)`),
         SIDE(`${id}_provider_reset`, '(delete cargo.forms[form_instance].providerRequests, delete cargo.forms[form_instance].activeGates, delete cargo.forms[form_instance].afterRunning, delete cargo.forms[form_instance].providerGateActive, true)'),
         SIDE(`${id}_pass_reset`, '(cargo.forms[form_instance].replays = 0, form_internal_resume ? true : (cargo.forms[form_instance].attempts = {},cargo.forms[form_instance].misses={},cargo.forms[form_instance].feedback={},delete cargo.forms[form_instance].replyRepeats), true)'),
         SET(`${id}_arguments`,'form_arguments',`rememberFormArguments(cargo.forms[form_instance], currentContext, ${JSON.stringify(parameters.filter(p=>!p.internal&&!/^internal\b/i.test(p.description || '')).map(p=>p.name))}, form_internal_resume)`),
         ...parameters.filter(p=>!p.internal&&!/^internal\b/i.test(p.description || '')).map(p=>SET(`${id}_restore_${p.name}`,p.name,`form_internal_resume ? form_arguments[${JSON.stringify(p.name)}] : currentContext[${JSON.stringify(p.name)}]`)),
         // The introduction is said once for an instance, before anything the form does; a card shows it itself (projectForm).
         ...(introduction ? [WHEN(`${id}_introduce`, '!cargo.forms[form_instance].introduction', SAY(`${id}_introduction`, introduction, introduction_es || introduction)),
            SIDE(`${id}_introduced`, `(cargo.forms[form_instance].introduction = ${JSON.stringify({ en: introduction, es: introduction_es || introduction })}, true)`)] : []),
         ...before,
         SET(`${id}_initial`, 'initial_readings', 'form_internal_resume ? [] : formInitialReadings(cargo.forms[form_instance], currentContext, cargo)'),
         WHEN(`${id}_accept_initial`, 'initial_readings.length > 0', FLOW(`${id}_initial_accept`, 'collect-input-accept', 'call', { hits: '{{initial_readings}}' })),
         FLOW(`${id}_run`, 'run-form', 'call', { rf_form: '{{form_instance}}', ...(resume_on_parent_change ? {rf_resume_parent:true} : {}), ...(stop ? { rf_stop: stop } : {}) }),
         ...(close_on_stop ? [WHEN(`${id}_close_stopped`, "rf_status === 'stopped'", SIDE(`${id}_stop_close`, '(closeFormInstance(cargo, form_instance, false), true)'))] : []),
         WHEN(`${id}_left`, "rf_status !== 'complete' || !cargo.forms[form_instance]", END(`${id}_left_end`)),
         ...(validator ? [
            SET(`${id}_values`, 'form_values', 'cargo.forms[form_instance].values'),
            SIDE(`${id}_validation_reset`, '(cargo.formCheck = null, true)'),
            FLOW(`${id}_validate`, validator, 'call', { form: '{{form_instance}}', values: '{{form_values}}' }),
            WHEN(`${id}_closed_at_validation`, '!cargo.forms[form_instance]', END(`${id}_closed_at_validation_end`)),
            SET(`${id}_validation`, 'form_validation', 'applyFormValidation(cargo, form_instance, cargo.formCheck)'),
            WHEN(`${id}_resolve_validation_exhausted`,"form_validation === 'failed'",SET(`${id}_validation_exhaustion`,'form_exhaustion',"exhaustFormInput(cargo,form_instance,((cargo.formCheck || {}).invalid || [])[0] ? cargo.formCheck.invalid[0].name : '')")),
            WHEN(`${id}_recover_validation_exhausted`,'form_exhaustion',FLOW(`${id}_validation_recovery`,'{{form_exhaustion.flow}}','reboot',{form:'{{form_exhaustion.form}}',failed_form:'{{form_exhaustion.failed_form}}',input:'{{form_exhaustion.input}}',failed_input:'{{form_exhaustion.failed_input}}',reason:'{{form_exhaustion.reason}}'})),
            optionalIncomplete(`${id}_optional_validation_failed`,"form_validation === 'failed'",'form_instance',"form_instance+'_incomplete'"),
            WHEN(`${id}_validation_failed_recovery`,"form_validation === 'failed'",recoveryStamp(`${id}_validation_stamp`,'form_instance',"'validation_exhausted'",'none')),
            WHEN(`${id}_validation_failed`, "form_validation === 'failed'", FLOW(`${id}_validation_give_up`, 'give-up', 'reboot', { context: '{{exit_context}}', context_es: '{{exit_context_es}}' })),
            // The form validator's message is kept like an input's rejection: said first by the form's next question, never
            // when the form does not ask again (owner 2026-11-14).
            WHEN(`${id}_validation_message`, "form_validation === 'retry' && cargo.formCheck.message", SIDE(`${id}_validation_keep`, "keepFormLine(cargo,form_instance,cargo.formCheck.message,cargo.formCheck.message_es)")),
            WHEN(`${id}_validation_retry`, "form_validation === 'retry'", FLOW(`${id}_validate_again`, id, 'replace', { parent_form: '{{parent_form}}', result_input: '{{result_input}}', form_instance: '{{form_instance}}' })),
         ] : []),
         ...before_confirm,
         ...(confirm ? [SET(`${id}_confirmation_applicable`,'form_should_confirm', `!!(${confirmation_condition}) && formInputApplies(form_confirmation, cargo.forms[form_instance].values, cargo, cargo.forms[form_instance])`)] : []),
         ...confirmSteps.map((step,index)=>WHEN(`${id}_confirmation_guard_${index}`, 'form_should_confirm === true', step)),
         ...after,
         ...(done ? [FLOW(`${id}_done`, 'form-done', 'call', { form: '{{form_instance}}' })] : []),
      ],
   };
}
/**
 * A form's NO branch as its own flow, `${id}-declined`: it replaces the form, says and does `steps`, then clears the
 * form's sensitive values (a card number, a security code). The rest is kept, so a caller who asks again resumes.
 */
export function declinedFlow(id, steps) {
   return { id: `${id}-declined`, name: `${id.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join('')}Declined`, version: '1.0.0', description: `Worker: what ${id} says and does when its confirmation is declined; its sensitive values are cleared.`,
      steps: [...steps, FLOW(`${id}_declined_forget`, 'form-done', 'call', { form: '{{form_instance}}', pii_only: 'true' })] };
}

// ── run-form: the reentrant loop (decision 1B) ───────────────────────────────────────────────────────────────────
const runForm = {
   id: 'run-form', name: 'RunForm', version: '1.0.0',
   description: "Worker (shared scope, called by a form flow): the FORM loop. Merges the form's activation parameters into cargo.forms[rf_form] once, then each pass finds the first missing input whose `when` holds, collects it (collect-input) or runs its sub-form, and replaces itself until nothing is missing. Sets rf_status: 'complete' | 'stopped' (a path in rf_stop was set) | 'unwound'. Reads the form's `inputs`, `parent_form`, `result_input`, `questions`, `provides`, `exit_context(_es)`.",
   parameters: [{name:'rf_resume_parent',type:'boolean',description:'Yield a context collector when its owning form accepts a change'}, { name: 'rf_form', type: 'string', description: 'The form id (the calling form flow id)' }, { name: 'rf_resume', type: 'string', description: "'true' on the loop's own replays" }, { name: 'rf_stop', type: 'string', description: 'A cargo path (or list) that ends the form when set' }],
   variables: vars({ rf_stop: '', rf_resume: '', rf_resume_parent:false, rf_parent_resume:null, rf_status: '', rf_next: '', rf_next_form: '', rf_questions: [], rf_provides: null, rf_max: 0, rf_pending: [], rf_deferred:[],rf_proposal:null,rf_proposal_readings:[],rf_clarify:null }),
   steps: [
      SIDE('rf_resume_policy', '(rf_resume_parent === true && cargo.forms[rf_form] && cargo.forms[rf_form].context_only ? (cargo.forms[rf_form].resume_on_parent_change=true) : true, true)'),
      SET('rf_ancestor_resume','rf_parent_resume','formParentResume(cargo,rf_form,rf_resume_parent,nextFormProposal)'),
      WHEN('rf_ancestor_close','rf_parent_resume && !rf_parent_resume.keep',SIDE('rf_ancestor_release','(closeFormInstance(cargo,rf_parent_resume.child,false),true)')),
      WHEN('rf_ancestor_reboot','rf_parent_resume',FLOW('rf_ancestor_owner','resume-form','reboot',{form:'{{rf_parent_resume.owner}}'})),
      SIDE('rf_pass_count', '(cargo.forms[rf_form] ? (cargo.forms[rf_form].replays = Number(cargo.forms[rf_form].replays || 0) + 1) : true, true)'),
      SET('rf_pass', 'rf_status', "formInstanceApplies(cargo, rf_form) ? '' : (closeFormInstance(cargo, rf_form, false), 'unwound')"),
      WHEN('rf_unwound', "rf_status === 'unwound'", END('rf_unwound_end')),
      SET('rf_cap', 'rf_max', 'formWorkLimit(cargo, rf_form)'),
      WHEN('rf_runaway', 'cargo.forms[rf_form].replays > rf_max', incompleteDispatch('rf_runaway_out','rf_form',"rf_form+'_incomplete'")),
      WHEN('rf_stopped_early', '[].concat(rf_stop || []).some(function(p) { return !!formPath({cargo:cargo}, p); })', SET('rf_stopped_status','rf_status',"'stopped'")),
      WHEN('rf_stop_before_pending',"rf_status === 'stopped'",END('rf_stopped_end')),
      SET('rf_deferred','rf_deferred',`(${takeReadyProviderRequests.toString()})(cargo,rf_form)`),
      WHEN('rf_deferred_answer','rf_deferred.length > 0',FLOW('rf_answer_deferred','provide-queued-data','call',{form:'{{rf_form}}',requests:'{{rf_deferred}}'})),
      SET('rf_pending','rf_pending','pendingFormReadings(cargo, rf_form)'),
      WHEN('rf_pending_accept','rf_pending.length > 0',FLOW('rf_pending_batch','collect-input-accept','call',{hits:'{{rf_pending}}'})),
      WHEN('rf_pending_repeat','rf_pending.length > 0',FLOW('rf_pending_again','run-form','replace',{rf_form:'{{rf_form}}',rf_resume:'true',rf_stop:'{{rf_stop}}'})),
      SET('rf_proposal_readings','rf_proposal_readings','formProposalReadings(cargo,rf_form)'),
      WHEN('rf_proposal_revalidate','rf_proposal_readings.length > 0',FLOW('rf_proposal_batch','collect-input-accept','call',{hits:'{{rf_proposal_readings}}'})),
      WHEN('rf_proposal_owner_closed','!cargo.forms[rf_form]',END('rf_proposal_closed_end')),
      SET('rf_proposal','rf_proposal','nextFormProposal(cargo,rf_form)'),
      WHEN('rf_proposal_ask','rf_proposal',FLOW('rf_proposal_confirm','confirm-input-proposal','call',{parent_form:'{{rf_form}}',input:'{{rf_proposal.input}}'})),
      WHEN('rf_proposal_repeat','rf_proposal || rf_proposal_readings.length > 0',FLOW('rf_proposal_again','run-form','replace',{rf_form:'{{rf_form}}',rf_resume:'true',rf_stop:'{{rf_stop}}',rf_resume_parent:'{{rf_resume_parent}}'})),
      SET('rf_find', 'rf_next', 'nextFormInput(cargo.forms[rf_form], cargo)'),
      WHEN('rf_blocked', "rf_next === '__blocked__'", incompleteDispatch('rf_blocked_end','rf_form',"'form_dependencies_blocked'")),
      SET('rf_find_form', 'rf_next_form', "rf_next ? ((cargo.forms[rf_form].specs || []).filter(function (i) { return i.name === rf_next; })[0] || {}).form || '' : ''"),
      SET('rf_done', 'rf_status', "(function () { var stops = [].concat(typeof rf_stop !== 'undefined' && rf_stop ? rf_stop : []); return stops.some(function (p) { return !!formPath({cargo:cargo},p); }) ? 'stopped' : (rf_next ? '' : 'complete'); })()"),
      WHEN('rf_complete', "rf_status === 'complete' || rf_status === 'stopped'", END('rf_complete_end')),
      // A conflict kept from the request is asked now, in place of the question of its input (deferFormClarification).
      SET('rf_clarify_take','rf_clarify','takeFormClarification(cargo, rf_form, rf_next)'),
      WHEN('rf_clarify_ask','rf_clarify',FLOW('rf_clarify_flow','disambiguate-input','call',{readings:'{{rf_clarify}}',hits:[],remaining:[]})),
      WHEN('rf_clarify_repeat','rf_clarify',FLOW('rf_clarify_again','run-form','replace',{ rf_form: '{{rf_form}}', rf_resume: 'true', rf_stop: '{{rf_stop}}',rf_resume_parent:'{{rf_resume_parent}}' })),
      SET('rf_questions', 'rf_questions', 'cargo.forms[rf_form].questions'),
      SET('rf_provides', 'rf_provides', 'cargo.forms[rf_form].providers'),
      { id: 'rf_collect', type: 'CASE', branches: {
         'condition: rf_next_form': FLOW('rf_subform', '{{rf_next_form}}', 'call', { parent_form: '{{rf_form}}', result_input: '{{rf_next}}' }),
         default: FLOW('rf_field', 'collect-input', 'call', { form: '{{rf_form}}', current: '{{rf_next}}', questions: '{{rf_questions}}', provides: '{{rf_provides}}', exit_context: '{{exit_context}}', exit_context_es: '{{exit_context_es}}' }) } },
      FLOW('rf_replay', 'run-form', 'replace', { rf_form: '{{rf_form}}', rf_resume: 'true', rf_stop: '{{rf_stop}}',rf_resume_parent:'{{rf_resume_parent}}' }),
   ],
};

// ── collect-input: ask the current input, read the answer against the form chain ────────────────────────────────────
const CHAIN_JS = 'formInputChain(cargo.forms, form, cargo)';
const collectInput = {
   id: 'collect-input', name: 'CollectInput', version: '1.0.0', scope: 'isolated',
   description: "Worker: ask the form's current input once and file the answer wherever it belongs in the form chain (matchInputs, decided by scope; a declared confirm_against pair is asked). One reading → collect-input-accept; ambiguous → disambiguate-input; a question about the form's data → provide-data; an answer with words that fits nothing → the reply ranker (read-form-choice); an answer without words → counted as a miss, asked again, and the fourth (max_misses) → DISPATCH. Params: form, current, questions, provides, exit_context(_es).",
   parameters: ['form', 'current', 'questions', 'provides', 'exit_context', 'exit_context_es'].map((n) => ({ name: n, type: ['questions'].includes(n) ? 'array' : n === 'provides' ? 'object' : 'string', description: n })),
   variables: vars({ ci_group_form:'', ci_clarify:null, ci_partial:'', ci_no_owner:'', ci_no_flow:'', ci_no_up:false, ci_reply_reader:'', ci_exhaustion:null, ci_d: {}, ci_pre: '', ci_val: '', ci_routed: '', ci_names: [], ci_chain: [], ci_spec: null, ci_choices: [], ci_q: '', ci_q_es: '', ci_missed: 0, ci_max: 3, ci_misses:0,ci_miss_limit:4,ci_must:false, ci_m: null, ci_qkey: '', ci_skip_gate:'', ci_said:false, ci_digits: null, ci_amount: false, ci_as_spoken:false, ci_reader:{}, ci_pii: false, ci_ctx: '', ci_ctx_es: '' }),
   steps: [
      SET('ci_find_spec', 'ci_spec', "(function () { var s = ((cargo.forms[form] || {}).specs || []).filter(function (s) { return s.name === current; })[0]; return s ? (Array.isArray(s.any_of) ? Object.assign({}, s, { profile: { kind: 'group' } }) : s) : null; })()"),
      SET('ci_current_names', 'ci_names', "Array.isArray(ci_spec && ci_spec.any_of) ? ci_spec.any_of.map(function (m) { return m.name; }) : [current]"),
      WHEN('ci_no_spec', '!ci_spec', END('ci_no_spec_end', recoveryAttrs('form',"'collect_input_spec'",true,'none'))),
      SET('ci_count_missed', 'ci_missed', "Number(((cargo.forms[form] || {}).attempts || {})[current] || 0)"),
      SET('ci_max_attempts', 'ci_max', 'Number(ci_spec.max_attempts || 3)'),
      SET('ci_context_misses','ci_misses','Number(((cargo.forms[form] || {}).misses || {})[current] || 0)'),
      SET('ci_context_limit','ci_miss_limit','Number(ci_spec.max_misses || 4)'),
      // must_complete (the field's, else the nearest form's): an unreadable answer is never handed away; it is asked again
      SET('ci_must_complete','ci_must','formMustComplete(cargo,form,current)'),
      WHEN('ci_context_yield','ci_misses >= ci_miss_limit && !ci_must',yieldDispatch('ci_misses_dispatch','form',"'input_misses_exhausted'")),
      SET('ci_context', 'ci_ctx', "typeof exit_context !== 'undefined' && exit_context ? exit_context : 'your request'"),
      SET('ci_context_es', 'ci_ctx_es', "typeof exit_context_es !== 'undefined' && exit_context_es ? exit_context_es : 'su solicitud'"),
      WHEN('ci_resolve_exhausted','ci_missed >= ci_max',SET('ci_exhausted_policy','ci_exhaustion','exhaustFormInput(cargo,form,current)')),
      WHEN('ci_declared_exhausted','ci_exhaustion',FLOW('ci_exhausted_recovery','{{ci_exhaustion.flow}}','reboot',{form:'{{ci_exhaustion.form}}',failed_form:'{{ci_exhaustion.failed_form}}',input:'{{ci_exhaustion.input}}',failed_input:'{{ci_exhaustion.failed_input}}',reason:'{{ci_exhaustion.reason}}'})),
      optionalIncomplete('ci_optional_exhausted','ci_missed >= ci_max','form',"form+'_incomplete'"),
      WHEN('ci_failure_recovery','ci_missed >= ci_max',recoveryStamp('ci_failure_stamp','form',"'validation_exhausted'")),
      WHEN('ci_give_up', 'ci_missed >= ci_max', FLOW('ci_give_up_flow', 'give-up', 'reboot', { context: '{{ci_ctx}}', context_es: '{{ci_ctx_es}}' })),
      FLOW('ci_prepare','prepare-input','call',{form:'{{form}}',input:'{{current}}'}),
      // `refresh`: a flow run before EVERY ask, which computes what the question shows into cargo.forms[form].data
      WHEN('ci_refresh', 'ci_spec.refresh', FLOW('ci_refresh_flow', '{{ci_spec.refresh}}', 'call', { form: '{{form}}', input: '{{current}}' })),
      SET('ci_refetch_spec','ci_spec',"(function(){var spec=cargo.forms[form].specs.filter(function(s){return s.name===current;})[0];return spec&&spec.any_of?Object.assign({},spec,{profile:{kind:'group'}}):spec;})()"),
      SET('ci_data', 'ci_d', '(cargo.forms[form] || {}).data || {}'),
      SET('ci_question','ci_q',"formInputPrompt(cargo,form,current,ci_spec,ci_d,'en')"),
      SET('ci_question_es','ci_q_es',"formInputPrompt(cargo,form,current,ci_spec,ci_d,'es')"),
      SIDE('ci_feedback_consumed','consumeFormFeedback(cargo,form,current)'),
      // A grouped input (any_of: a plan option, an amount...) offers the ranker every choice its members declare (prod 2026-10-28:
      // the pay offer offered none, so a caller's own words for a listed option were not understood).
      // Reviewed groups offer only members whose prerequisites hold, including availability set by prepare.
      SET('ci_own_choices', 'ci_choices', "ci_spec.choices_from && Array.isArray(ci_d[ci_spec.choices_from]) ? ci_d[ci_spec.choices_from] : (ci_spec.profile.kind === 'choice' && Array.isArray(ci_spec.profile.choices) ? ci_spec.profile.choices : (Array.isArray(ci_spec.any_of) ? ci_spec.any_of.reduce(function(all,m){if(ci_spec.rank_descriptions===true && !formInputApplies(m,cargo.forms[form].values,cargo,cargo.forms[form]))return all;return all.concat(m && m.profile && m.profile.kind === 'choice' && Array.isArray(m.profile.choices) ? m.profile.choices.filter(function(c,i,own){return !all.some(function(a){return String(a.key)===String(c.key);}) && own.findIndex(function(o){return String(o.key)===String(c.key);})===i;}) : []);},[]) : []))"),
      SET('ci_keypad', 'ci_digits', 'ci_spec.digits || null'),
      SET('ci_is_amount', 'ci_amount', "ci_spec.amount === 'marked' ? 'marked' : (ci_spec.amount === true || ci_spec.profile.kind === 'amount')"),
      // FORM profile readers own normalization and compound matching. Never discard other
      // fields through question-specific voice cleanup before they see the original answer.
      SET('ci_as_spoken','ci_as_spoken','ci_spec.as_spoken !== false'),
      SET('ci_is_pii', 'ci_pii', 'ci_spec.pii === true'),
      SET('ci_precheck', 'ci_pre', "ci_spec.answer_precheck || ''"),
      SET('ci_validator', 'ci_val', "ci_spec.answer_validator || ''"),
      SET('ci_reader_context','ci_reader','({form:form,current:current,names:ci_names,questions:provides && Array.isArray(questions)?questions:[]})'),
      FLOW('ci_ask', 'ask-choice', 'call', { question: '{{ci_q}}', question_es: '{{ci_q_es}}', choices: '{{ci_choices}}', accept_other: true, digits: '{{ci_digits}}', amount: '{{ci_amount}}', as_spoken:'{{ci_as_spoken}}', pii: '{{ci_pii}}', exit_context: '{{ci_ctx}}', exit_context_es: '{{ci_ctx_es}}', form_context: '{{ci_reader}}', answer_precheck: '{{ci_pre}}', answer_validator: '{{ci_val}}' }),
      SIDE('ci_answered','answerResetsFormReplays(cargo,form)'),
      // a key the input routes to a handler of its own (route_keys: [{ prefix, flow }]): that flow takes the answer
      SET('ci_route_to', 'ci_routed', "(ci_spec.route_keys || []).filter(function (r) { return String(cargo.choice || '').indexOf(r.prefix) === 0; }).map(function (r) { return r.flow; })[0] || ''"),
      WHEN('ci_route_key', 'ci_routed', FLOW('ci_route_key_flow', '{{ci_routed}}', 'call', { form: '{{form}}', input: '{{current}}' })),
      WHEN('ci_routed_end', 'ci_routed', END('ci_routed_done')),
      // `accumulate` (opt-in, digit inputs): a number said in groups across turns ("4347", "6971 2210"…) is kept and joined;
      // short of the input's minimum the next question is "Go on." Anything that is not digits drops the partial. A complete
      // first answer is not joined: the reader reads it as typed (a card in groups is one number; a card then its security
      // code is two, matchInputs numericSplit; owner 2026-11-20).
      SET('ci_partial_join', 'ci_partial', "(function () { var state = cargo.forms[form]; if (!ci_spec || ci_spec.accumulate !== true || !ci_spec.digits) return ''; var said = String(cargo.choiceText || '').trim(); var data = state.data = state.data || {}; var key = '__partial_' + current; var digits = numberAlone(said); if (!digits) { delete data[key]; return ''; } var joined = String(data[key] || '') + digits; var starts = ci_spec.accumulate_first ? new RegExp(ci_spec.accumulate_first) : null; if (!data[key] && starts && !starts.test(joined)) return ''; if (joined.length < Number(ci_spec.digits.min || 0)) { data[key] = joined; var fb = state.feedback || {}; fb[current] = 'partial'; state.feedback = fb; return 'hold'; } if (!data[key]) return ''; delete data[key]; cargo.choiceText = joined; cargo.choice = joined; return 'joined'; })()"),
      // An email at a known provider said without its ending ("Cecilia 41, at Yahoo."): it is kept and the caller is asked
      // only what comes after the provider; an ending alone on the next turn completes it, any other reply drops it
      // (owner 2026-11-18, prod 11-18 17:30). An unknown domain is never guessed: the address is asked again.
      SET('ci_email_join', 'ci_partial', "ci_partial ? ci_partial : (function () { var state = cargo.forms[form]; var email = !!ci_spec && (ci_spec.profile && ci_spec.profile.kind === 'email' || (ci_spec.any_of || []).some(function (i) { return i.profile && i.profile.kind === 'email'; })); if (!email) return ''; var data = state.data = state.data || {}; var key = '__email_' + current; var said = String(cargo.choiceText || '').trim(); var held = String(data[key] || ''); delete data[key]; var end = held ? emailEnding(said) : ''; if (end) { cargo.choiceText = held + end; cargo.choice = held + end; return 'joined'; } var part = emailWithoutEnding(said); if (!part) return ''; data[key] = part; var fb = state.feedback || {}; fb[current] = 'email_ending'; state.feedback = fb; return 'hold'; })()"),
      // A house number said alone at a street question (an input declared spoken_digits 'house_number'): it is kept and the
      // caller is asked only the street name; a name on the next turn (it starts with a letter) completes the line, any other
      // reply drops it and is read as usual (owner 2026-12-01; prod 2026-12-01 CAd21f1af, "15 1 5 0." at the street was read
      // as a ZIP code said out of order and replaced the accepted one). A form card's submission never reaches this.
      SET('ci_house_join', 'ci_partial', "ci_partial ? ci_partial : (function () { var state = cargo.forms[form]; if (!ci_spec || !ci_spec.profile || ci_spec.profile.spoken_digits !== 'house_number') return ''; var data = state.data = state.data || {}; var key = '__house_' + current; var said = String(cargo.choiceText || '').trim(); var held = String(data[key] || ''); delete data[key]; if (held) { if (!/^\\p{L}/u.test(said) || /^JSFE_FORM_/.test(said)) return ''; cargo.choiceText = held + ' ' + said; cargo.choice = held + ' ' + said; return 'joined'; } var digits = numberAlone(said); if (!/^[1-9]\\d{0,5}$/.test(digits)) return ''; data[key] = digits; var fb = state.feedback || {}; fb[current] = 'street_name'; state.feedback = fb; return 'hold'; })()"),
      WHEN('ci_partial_hold', "ci_partial === 'hold'", END('ci_partial_wait')),
      // A whole NO at a question that does not read it, in a form (or a sub-form of one) that declares `on_no`: that
      // form's worker answers it (a payment starts its selection again), instead of any field or the reply ranker; the
      // owning form then continues, a sub-form's owner included.
      SET('ci_no_owner', 'ci_no_owner', "formNoOwner(cargo, form, ci_spec, cargo.choiceText)"),
      SET('ci_no_flow', 'ci_no_flow', "ci_no_owner ? cargo.forms[ci_no_owner].on_no : ''"),
      SET('ci_no_up', 'ci_no_up', "!!ci_no_owner && ci_no_owner !== form"),   // before the call: a shared-scope worker may set `form`
      WHEN('ci_no_run', 'ci_no_flow', FLOW('ci_no_answer', '{{ci_no_flow}}', 'call', { form: '{{ci_no_owner}}' })),
      WHEN('ci_no_owner_resume', 'ci_no_flow && ci_no_up', FLOW('ci_no_resume_owner', 'resume-form', 'reboot', { form: '{{ci_no_owner}}' })),
      WHEN('ci_no_end', 'ci_no_flow', END('ci_no_done')),
      SET('ci_build_chain', 'ci_chain', `(${CHAIN_JS}).filter(function(i){return !(ci_spec.own_identifiers === true && i.form !== form && i.profile && i.profile.kind === 'identifier');})`),
      // Only designated inputs can edit the grouped offer. A recovery menu can edit its owner.
      SET('ci_group_owner','ci_group_form',"ci_d.replyGroups?.inputs?.includes(current) ? form : ci_d.replyToParent && cargo.forms[form].context_only && cargo.forms[cargo.forms[form].parent]?.data?.replyGroups ? cargo.forms[form].parent : ''"),
      SET('ci_match', 'ci_m', "readFormAnswer(cargo.choiceText, ci_chain, { form, ...(Array.isArray(ci_spec.any_of) ? {names:ci_names} : {name:current}), whole_reply:ci_spec.whole_reply===true, grouped:ci_group_form && cargo.forms[ci_group_form].data.replyGroups }, cargo.choice, provides && Array.isArray(questions) ? questions : [])"),
      SIDE('ci_acceptance_trace', "(cargo.formAcceptance = formAcceptanceTrace(cargo.formAcceptance, ci_m), true)"),
      // The labels and validators ride on each reading, so the presets stay in this one flow.
      // `answered`: this turn's reading of the question just asked, the only one a gate judges (formAnswerNeedsGate)
      SET('ci_enrich','ci_m','(function(m){return Object.assign({},m,{hits:m.hits.map(function(h){return h.current ? Object.assign({},h,{answered:true}) : h;})});})(enrichFormMatches(ci_m, ci_chain, form, ci_names, current))'),
      SET('ci_question_key', 'ci_qkey', "ci_m.questions.length ? ci_m.questions[0] : !ci_m.hits.length && !ci_m.ambiguous.length && Array.isArray(questions) && questions.length && provides ? pickChoice(cargo.choiceText, questions.map(function(question){return Object.assign({},question,{exact:true});}), false) : ''"),
      WHEN('ci_understood','ci_m.hits.length || ci_m.ambiguous.length || ci_m.questions.length || ci_qkey && ci_qkey.indexOf("__") !== 0',SIDE('ci_clear_misses','clearFormMisses(cargo,form,current)')),
      // Any answer no reader matched goes to the reply ranker, whatever it holds, as long as it is not empty (owner 2026-11-28:
      // a price said alone, "479.", was asked again unread because it had no letter).
      SET('ci_said_anything', 'ci_said', "String(cargo.choiceText || '').trim() !== ''"),
      // Independent field clauses are committed before a provider can suspend on its gate.
      WHEN('ci_question_ambiguity','ci_m.questions.length > 0 && ci_m.ambiguous.length > 0',FLOW('ci_question_clarify','disambiguate-input','call',{readings:'{{ci_m.ambiguous}}',hits:'{{ci_m.hits}}',remaining:'{{ci_m.remaining}}'})),
      WHEN('ci_question_fields','ci_m.questions.length > 0 && !ci_m.ambiguous.length && ci_m.hits.length > 0',FLOW('ci_question_accept_fields','collect-input-accept','call',{hits:'{{ci_m.hits}}'})),
      SET('ci_skip_gate','ci_skip_gate',"!provides || !provides.gate || [].concat(provides.gate.verified || []).every(function(p){return !!formPath({cargo:cargo},p);}) ? 'true' : ''"),
      WHEN('ci_explicit_question','ci_m.questions.length > 0',FLOW('ci_explicit_provide','provide-data','call',{form:'{{form}}',provides:'{{provides}}',asked:'{{ci_qkey}}',asked_keys:'{{ci_m.questions}}',no_menu:'true',no_gate:'{{ci_skip_gate}}'})),
      WHEN('ci_explicit_question_done','ci_m.questions.length > 0',END('ci_explicit_question_end')),
      SET('ci_reply_reader','ci_reply_reader',"'read-form-choice'"),
      // input.confirm_out_of_order: the number filled nothing; say how to mean it, then the question again. It counts as an attempt.
      SET('ci_clarify','ci_clarify',"!ci_m.hits.length && !ci_m.ambiguous.length && !ci_m.questions.length && Array.isArray(ci_m.clarify) && ci_m.clarify.length ? ci_m.clarify[0] : null"),
      WHEN('ci_clarify_attempt','ci_clarify',SIDE('ci_clarify_count',"(cargo.forms[form].attempts=cargo.forms[form].attempts || {},cargo.forms[form].attempts[current]=Number(cargo.forms[form].attempts[current] || 0)+1,true)")),
      WHEN('ci_clarify_say','ci_clarify',SAY('ci_clarify_line',"{{confirmOutOfOrderLine(ci_clarify,ci_clarify.value,'en',cargo.voice)}}","{{confirmOutOfOrderLine(ci_clarify,ci_clarify.value,'es',cargo.voice)}}")),
      WHEN('ci_clarify_end','ci_clarify',END('ci_clarify_done')),
      { id: 'ci_route', type: 'CASE', branches: {
         'condition: ci_m.ambiguous.length > 0': FLOW('ci_ambiguous', 'disambiguate-input', 'call', { readings: '{{ci_m.ambiguous}}', hits: '{{ci_m.hits}}', remaining:'{{ci_m.remaining}}' }),
         'condition: ci_m.hits.length > 0': FLOW('ci_accept', 'collect-input-accept', 'call', { hits: '{{ci_m.hits}}' }),
         "condition: ci_m.questions.length > 0": END('ci_question_handled'),
         "condition: ci_qkey && ci_qkey.indexOf('__') !== 0": FLOW('ci_question_asked', 'provide-data', 'call', { form:'{{form}}', provides: '{{provides}}', asked: '{{ci_qkey}}', no_menu: 'true',no_gate:'{{ci_skip_gate}}' }),
         "condition: ci_said && ci_group_form": FLOW('ci_grouped', 'read-confirm-reply', 'call', { form:'{{ci_group_form}}', collector:'{{form}}', input:'{{current}}', question:'{{ci_q}}', question_es:'{{ci_q_es}}', reply_context:'{{ci_spec.reply_context}}', partial:'{{ci_m.partial}}' }),
         "condition: ci_said": FLOW('ci_elsewhere', '{{ci_reply_reader}}', 'call', { form: '{{form}}', input: '{{current}}', question: '{{ci_q}}', question_es: '{{ci_q_es}}', choices: '{{ci_choices}}', firm: '{{ci_spec.confirmation}}' }),
         default: SIDE('ci_miss', "(missFormInput(cargo,form,current),true)") } },
   ],
};

// ── collect-input-accept: validate and store ONE reading, then the rest (self-replace) ────────────────────────────
const prepareInput={
   id:'prepare-input',name:'PrepareInput',version:'2.0.0',scope:'isolated',
   description:'Worker: run a field or group preparation once before prompting or validation, against committed prerequisites.',
   parameters:[{name:'form',type:'string'},{name:'input',type:'string'}],variables:vars({pi_spec:null}),
   steps:[SET('pi_find','pi_spec','formPreparation(cargo, form, input)'),
      WHEN('pi_run','pi_spec && pi_spec.flow',FLOW('pi_invoke','{{pi_spec.flow}}','call',{form:'{{form}}',input:'{{pi_spec.input}}'})),
      WHEN('pi_mark','pi_spec && pi_spec.flow',SIDE('pi_prepared','(cargo.forms[form].prepared[pi_spec.input] = true, true)'))],
};
const validateBatch = {
   id: 'validate-input-batch', name: 'ValidateInputBatch', version: '2.1.0', scope: 'isolated',
   description: 'Worker: validate dependency-ordered candidates; return accepted, rejected and pending readings before a single commit.',
   parameters: ['hits','accepted','rejected','pending','ignored'].map(name=>({name,type:'array'})),
   variables: vars({ accepted: [], rejected: [], pending:[], ignored:[], vb_h: null, vb_rest: [], vb_values: {}, vb_known: false, vb_picked: '', vb_asks: '', vb_contact: false, vb_args: [], vb_own: null, vb_elsewhere: '', vb_ready: false, vb_relevant:false, vb_outcome: '',vb_candidate:null,vb_response:null,vb_proposal_values:{},vb_proposal:null,vb_proposal_ok:true }),
   steps: [
      SET('vb_init_accepted','accepted','Array.isArray(accepted) ? accepted : []'),
      SET('vb_init_rejected','rejected','Array.isArray(rejected) ? rejected : []'),
      SET('vb_init_pending','pending','Array.isArray(pending) ? pending : []'),
      SET('vb_init_ignored','ignored','Array.isArray(ignored) ? ignored : []'),
      SET('vb_first','vb_h','hits.length ? hits[0] : null'),
      WHEN('vb_done','!vb_h',SIDE('vb_result','(cargo.inputBatch = { accepted: accepted, rejected: rejected, pending: pending, ignored: ignored }, true)')),
      WHEN('vb_end','!vb_h',END('vb_end_done')),
      SET('vb_rest','vb_rest','hits.slice(1)'),
      SET('vb_relevant','vb_relevant','formReadingRelevant(cargo, vb_h, accepted)'),
      SET('vb_ready','vb_ready','formReadingReady(cargo, vb_h, accepted, rejected)'),
      WHEN('vb_prepare','vb_ready === true',FLOW('vb_prepare_field','prepare-input','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}'})),
      SET('vb_values','vb_values','proposedFormValues(cargo, vb_h.form, accepted)'),
      SET('vb_known','vb_known',"!!(!vb_h.revalidate && !vb_h.validate_always && cargo.forms[vb_h.form] && !cargo.forms[vb_h.form].errors[vb_h.name] && cargo.forms[vb_h.form].accepted[vb_h.name] && formValuesEqual(vb_values[vb_h.name], vb_h.value))"),
      SET('vb_outcome','vb_outcome',"vb_known ? 'known' : (hasFormValue(vb_values[vb_h.name]) && !formValuesEqual(vb_values[vb_h.name],vb_h.value) ? 'changed' : (vb_h.current ? 'stored' : 'taken'))"),
      SIDE('vb_reset',"(cargo.inputCheck = vb_h.invalid ? (vb_h.lengthMiss ? { ok: false, message: vb_h.message, message_es: vb_h.message_es } : { ok: false }) : (vb_h.validator && !vb_known ? null : { ok: true, value: vb_h.value }), true)"),
      SET('vb_response','vb_response',"(function(){var state=cargo.forms[vb_h.form],spec=state && state.specs.flatMap(function(s){return s.any_of || [s];}).find(function(s){return s.name===vb_h.name;});return spec && spec.response || null;})()"),
      WHEN('vb_contextual_needed',"vb_ready === true && vb_h.current && vb_response && !vb_known && !vb_h.invalid && vb_h.origin !== 'activation' && !vb_h.fromPending",FLOW('vb_read_response','read-form-response','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}'})),
      // contact_answer: a phone or an email given in a sentence is judged and extracted first; the validator then reads the value alone
      SET('vb_contact','vb_contact',"vb_ready === true && vb_h.current && vb_h.answered === true && !vb_known && !vb_h.invalid && vb_h.open === true && (formInputSpec(cargo,vb_h.form,vb_h.name) || {}).contact_answer === true && !contactAlone(vb_h.value)"),
      WHEN('vb_contact_gate','vb_contact',FLOW('vb_contact_answer','gate-form-answer','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}',contact:'{{vb_h.value}}'})),
      WHEN('vb_contact_value','vb_contact',SET('vb_contact_read','vb_h',"Object.assign({},vb_h,{open:false},cargo.inputCheck && cargo.inputCheck.contact !== undefined ? {value:cargo.inputCheck.contact} : {})")),
      WHEN('vb_validator','vb_ready === true && vb_h.validator && !vb_known && !vb_h.invalid && !(cargo.inputCheck && cargo.inputCheck.ok === false)',FLOW('vb_validate','{{vb_h.validator}}','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}',value:'{{vb_h.value}}',values:'{{vb_values}}',reading:'{{vb_h}}'})),
      // The validator reads the answer as another input's ('to Miami' where the departure was asked). That is a guess from its words
      // ('to be honest'), so the reply ranker judges it against that input's question first (owner 2026-12-24), then it is read as that input's.
      SET('vb_elsewhere','vb_elsewhere',"vb_ready === true && cargo.inputCheck && cargo.inputCheck.belongs_to && formInputChain(cargo.forms,vb_h.form,cargo).some(function(i){return i.form===vb_h.form && i.name===cargo.inputCheck.belongs_to;}) ? cargo.inputCheck.belongs_to : ''"),
      WHEN('vb_belongs_gate','vb_elsewhere',FLOW('vb_belongs_judge','gate-form-answer','call',{form:'{{vb_h.form}}',input:'{{vb_elsewhere}}'})),
      WHEN('vb_belongs','cargo.inputCheck && cargo.inputCheck.belongs_to',SIDE('vb_belongs_read',"(function(){var c=cargo.inputCheck,chain=formInputChain(cargo.forms,vb_h.form,cargo),hits=enrichFormMatches(readArgument(String(c.value),vb_h.utterance || String(c.value),chain,{form:vb_h.form,name:c.belongs_to},String(c.value)),chain,vb_h.form,[c.belongs_to],vb_h.name).hits;cargo.inputCheck=hits.length ? {readings:hits} : {ok:false};return true;})()")),
      WHEN('vb_gate','vb_ready === true && !vb_known && !vb_h.invalid && !vb_elsewhere && formAnswerNeedsGate(cargo,vb_h,cargo.inputCheck)',FLOW('vb_gate_answer','gate-form-answer','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}'})),
      // The sentence held values (rank_parameters): this field's is validated alone in its place, the others follow as readings of their own.
      SET('vb_args','vb_args','cargo.inputCheck && cargo.inputCheck.readings || []'),
      WHEN('vb_args_rest','vb_args.length',SET('vb_args_others','vb_rest','vb_args.filter(function(h){return h.form!==vb_h.form || h.name!==vb_h.name;}).concat(vb_rest)')),
      WHEN('vb_args_own','vb_args.length',SET('vb_args_value','vb_own','vb_args.filter(function(h){return h.form===vb_h.form && h.name===vb_h.name;})[0] || null')),
      WHEN('vb_args_reading','vb_own',SET('vb_args_taken','vb_h','Object.assign({},vb_own,{answered:false})')),
      WHEN('vb_args_check','vb_args.length',SIDE('vb_args_reset','(cargo.inputCheck=!vb_own ? Object.assign({ok:false,quiet:true},cargo.inputCheck.added ? {answered_question:true} : {}) : vb_h.validator ? null : {ok:true,value:vb_h.value},true)')),
      WHEN('vb_args_validator','vb_own && vb_h.validator',FLOW('vb_args_validate','{{vb_h.validator}}','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}',value:'{{vb_h.value}}',values:'{{vb_values}}',reading:'{{vb_h}}'})),
      // A question about the question (on_question): 'answer' keeps it as what the caller said; a flow answers it, and the question follows.
      SET('vb_asks','vb_asks',"cargo.inputCheck && cargo.inputCheck.asks === true ? String((formInputSpec(cargo,vb_h.form,vb_h.name) || {}).on_question || '') : ''"),
      WHEN('vb_asks_keep',"vb_asks === 'answer'",SIDE('vb_asks_kept','(cargo.inputCheck={ok:true,value:vb_h.value},true)')),
      WHEN('vb_asks_flow',"vb_asks && vb_asks !== 'answer'",FLOW('vb_asks_answer','{{vb_asks}}','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}',reply:'{{vb_h.value}}'})),
      WHEN('vb_asks_done',"vb_asks && vb_asks !== 'answer'",SIDE('vb_asks_answered','(cargo.inputCheck={ok:false,quiet:true,answered_question:true},true)')),
      SET('vb_picked','vb_picked',"cargo.inputCheck && cargo.inputCheck.picked || ''"),
      WHEN('vb_picked_reading','vb_picked',SET('vb_picked_value','vb_h','Object.assign({},vb_h,{value:vb_picked,open:false})')),
      WHEN('vb_picked_check','vb_picked',SIDE('vb_picked_reset','(cargo.inputCheck=vb_h.validator ? null : {ok:true,value:vb_picked},true)')),
      WHEN('vb_picked_validator','vb_picked && vb_h.validator',FLOW('vb_picked_validate','{{vb_h.validator}}','call',{form:'{{vb_h.form}}',input:'{{vb_h.name}}',value:'{{vb_h.value}}',values:'{{vb_values}}',reading:'{{vb_h}}'})),
      WHEN('vb_refused','vb_h.refused === true || vb_h.incompleteMoney === true',SIDE('vb_withhold_refusal',"(cargo.inputCheck=Object.assign({},cargo.inputCheck || {},{ok:false}),true)")),
      SET('vb_candidate','vb_candidate',"Object.assign({},vb_h,{ok:!!(cargo.inputCheck && cargo.inputCheck.ok === true),value:cargo.inputCheck && cargo.inputCheck.value !== undefined && cargo.inputCheck.value !== null ? cargo.inputCheck.value : vb_h.value,message:cargo.inputCheck && cargo.inputCheck.message,message_es:cargo.inputCheck && cargo.inputCheck.message_es,quiet:!!(cargo.inputCheck && cargo.inputCheck.quiet),...(cargo.inputCheck && cargo.inputCheck.answered_question ? {answered_question:true} : {})})"),
      SET('vb_proposal_policy','vb_proposal','vb_candidate.declined !== true && vb_relevant === true && vb_ready === true && vb_candidate.ok && !vb_known ? formProposalPolicy(cargo,vb_candidate,cargo.inputCheck,accepted) : null'),
      SET('vb_proposal_values','vb_proposal_values','proposedFormValues(cargo,vb_h.form,accepted.concat([vb_candidate]))'),
      SIDE('vb_proposal_reset','(cargo.proposalCheck=undefined,true)'),
      WHEN('vb_proposal_prepare','vb_proposal && vb_proposal.prepare',FLOW('vb_proposal_formatter','{{vb_proposal.prepare}}','call',{form:'{{vb_candidate.form}}',input:'{{vb_candidate.name}}',value:'{{vb_candidate.value}}',values:'{{vb_proposal_values}}',reading:'{{vb_candidate}}'})),
      SET('vb_proposal_gate','vb_proposal_ok','vb_candidate.declined === true || vb_relevant !== true || vb_ready !== true || !vb_candidate.ok || vb_known ? true : stageFormProposal(cargo,vb_candidate,formProposalDescriptor(vb_proposal,vb_proposal && vb_proposal.prepare ? cargo.proposalCheck : undefined))'),

      {...SET('vb_proposal_gate_valid','noop',"typeof vb_proposal_ok === 'boolean'"),requireTrue:true},
      // SIDE('vb_take',"(vb_relevant !== true ? ignored.push(vb_h) : vb_ready !== true ? pending.push(Object.assign({}, vb_h, {outcome:'pending'})) : vb_candidate.ok === true ? (vb_proposal_ok === true ? accepted.push(Object.assign({}, vb_candidate, { outcome: vb_outcome })) : null) : rejected.push(Object.assign({}, vb_candidate, { outcome: 'rejected' })), true)"), // until 2026-12-18
      // A pending reading whose validator staged a proposal leaves the queue: the proposal holds it and is asked next (owner 2026-12-18;
      // prod 12-17 web 66c0b5c0: replayed every pass, it geocoded and validated the street 20 times, up to the rate limit).
      SIDE('vb_take',"(vb_relevant !== true ? ignored.push(vb_h) : vb_ready !== true ? pending.push(Object.assign({}, vb_h, {outcome:'pending'})) : vb_candidate.ok === true ? (vb_proposal_ok === true ? accepted.push(Object.assign({}, vb_candidate, { outcome: vb_outcome })) : vb_h.fromPending && cargo.forms[vb_h.form] && cargo.forms[vb_h.form].pending ? delete cargo.forms[vb_h.form].pending[vb_h.name] : null) : rejected.push(Object.assign({}, vb_candidate, { outcome: 'rejected' })), true)"),
      FLOW('vb_next','validate-input-batch','replace',{hits:'{{vb_rest}}',accepted:'{{accepted}}',rejected:'{{rejected}}',pending:'{{pending}}',ignored:'{{ignored}}'}),
   ],
};
const requestCancelled={
 id:'request-cancelled',name:'RequestCancelled',version:'1.0.0',scope:'isolated',description:'Retire an explicitly withdrawn owning request and acknowledge it; preserve unknown actions for reconciliation.',
 parameters:[{name:'form',type:'string'}],variables:vars({form:'',cancelled:null}),
 steps:[SET('cancel_request_owner','cancelled','cancelFormTask(cargo,form)'),
 {id:'cancel_request_notice',type:'SAY',value:"{{cancelled.recovery.mode === 'hold' ? 'The result of your earlier request is still unknown. Our team needs to check it before another attempt.' : 'Okay, I stopped this request. Is there anything else I can help you with?'}}",value_es:"{{cancelled.recovery.mode === 'hold' ? 'El resultado de su solicitud anterior sigue sin confirmarse. Nuestro equipo debe revisarlo antes de otro intento.' : 'De acuerdo, detuve esta solicitud. ¿Hay algo más en lo que le pueda ayudar?'}}",outcome:'{{cancelled.outcome}}',reason:'{{cancelled.reason}}',recovery:{version:1,mode:'{{cancelled.recovery.mode}}',reason:'{{cancelled.recovery.reason}}',form:"{{cancelled.recovery.form || ''}}",flow:"{{cancelled.recovery.flow || ''}}"}}]
};
// Open-ended answers use the same contextual intent/extraction path as other DISPATCH replies.
// An answer the field's reader could not read goes to the reply ranker, never straight to the host (owner 2026-10-26: a form
// gives up only for a real new intent). The ranker is offered the question's declared choices and the two escapes every
// question supports (owner 2026-10-28): a person, and on a call with a textable number, text. Every declared choice is
// offered, `exact` ones too (exact is how WORDS match a choice, not a confirmation); only the YES of a firm (hard)
// confirmation never is. A choice without a label is described by its key and its worded phrases (keys are digits).
// `answers` (picks none): asked again ("Sorry, I didn't catch that."), counted as an attempt so max_attempts still bounds
// it; `abort` ends every flow; `new_request` goes to intent detection. Under must_complete (owner 2026-11-02) the reply always
// reaches the ranker, which is offered every choice the chain's reader would accept. A clear withdrawal (`abort`) ends every
// flow, as anywhere; any other verdict that picks none of them, a new request included, stays: "I understand, first let's {first_task}." and the question again. It uses no
// attempt: only a value the field rejected does (its contract: an unreadable answer is never handed away).
// The answer holds a word (a run with a letter).
const HAS_WORD_JS="(String(cargo.choiceText || '').split(/\\s+/).some(function(w){return /[a-záéíóúüñ]/i.test(w);}))";
const rankedMiss=(id)=>SIDE(id,"(formMustComplete(cargo,form,input) ? (missFormInput(cargo,form,input),cargo.forms[form].feedback[input]='first') : (cargo.forms[form].attempts=cargo.forms[form].attempts || {},cargo.forms[form].attempts[input]=Number(cargo.forms[form].attempts[input] || 0)+1,cargo.forms[form].feedback=cargo.forms[form].feedback || {},cargo.forms[form].feedback[input]='miss'),true)");
// The ranker is offered only a person. Text is never offered: its label matched "continuar", "texto" and "enlace", and a
// call moved to text hangs up (prod 2026-10-28: 7 of 7 such picks were wrong). TEXTO and keypad 9 are read before it.
const ESCAPES_JS="[{key:'__agent',label:'speak with a person (a live agent)'}]";
const rankedChoices=(id,from)=>SET(id,'ranked',`(${from}).concat(${ESCAPES_JS})`);
// Only the question being asked opts in. Resolve corrections before their owner and description are projected away.
const meaningJS=owner=>`c.description && (${owner})?.rank_descriptions===true ? c.description : (${RANK_LABEL_JS})(c)`;
const fieldLabelJS=meaningJS('formInputSpec(cargo,form,input)');
// The choices of this form's OTHER inputs that the answer could also set (the word reader reads them all: 'LO VENCIDO' at
// the pay confirmation): the ranker is offered every choice the reader would accept (owner 2026-10-28). A confirmation
// input is answered only when asked, a current_only choice only at its own question (as the reader reads it), and a key
// already offered is not offered twice. Each carries its input, so a pick is read as that input's answer.
// An input whose `when` is undecided (when_open: its gate not yet answered) is not offered unless it declares `activate`: a
// pick of it could fill nothing, and the same question would repeat (prod 2026-12-06: refund types at the case menu; owner 2026-12-07).
const otherChoicesJS=(asked,taken,scope=`i.form===form && i.name!==${asked}`,label=`(${RANK_LABEL_JS})(c)`)=>`(function(){var seen=(${taken}).map(function(c){return String(c.key);}).concat(['yes','no']);return (chain || []).filter(function(i){return ${scope} && (i.when_open!==true || i.activation) && !i.confirmation && i.profile && i.profile.kind==='choice' && Array.isArray(i.profile.choices);}).reduce(function(all,i){return all.concat(i.profile.choices.filter(function(c){var k=String(c.key);if(c.current_only===true||seen.indexOf(k)>=0)return false;seen.push(k);return true;}).map(function(c){return Object.assign({key:String(c.key),label:${label},owner:{form:i.form,name:i.name}},Array.isArray(c.parameters) && c.parameters.length ? {parameters:c.parameters} : {});}));},[]);})()`;
// The exit of a reply class (owner 2027-01-01): `unknown` (another question of the class) RETURNs to the host, `unrelated` DISPATCHes, and
// what was not understood (`unclear`, `doubt`, `stalling`) asks again three times, then DISPATCHes. A catalog changes one with
// provides.exits: { unknown|unrelated|not_understood: { repeat: n, say, say_es, flow } }: REPEAT n times first (true: always), then the exit
// (`flow` runs instead of it). A grouped question declares its own as data.replyGroups.exits (unknown, unrelated). Each class has its own count; a caller who asks to wait uses none.
const CLASS_EXIT_JS = `(function (cls, exits, repeats, lang) {
   var group = cls === 'unknown' || cls === 'unrelated' ? cls : 'not_understood';
   var said = {
      unknown: ['I do not have that information. ', 'No tengo esa información. '], unrelated: ["First, let's finish this. ", 'Primero terminemos esto. '],
      stalling: ['Take your time. ', 'Tómese su tiempo. '], doubt: ['No problem. ', 'No hay problema. '], unclear: [sorryNotCaught('en', cargo), sorryNotCaught('es', cargo)] }[cls];
   var d = Object.assign({ repeat: group === 'not_understood' ? 3 : 0 }, (exits || {})[group]);
   var done = Number((repeats || {})[group] || 0), next = Object.assign({}, repeats);
   if (cls !== 'stalling') { next[group] = done + 1; } else { /* waiting is not a miss */ }
   return { again: cls === 'stalling' || d.repeat === true || done < Number(d.repeat), repeats: next, flow: d.flow || '', say: d.say ? d.say + ' ' : said[0], say_es: d.say_es || d.say ? (d.say_es || d.say) + ' ' : said[1] };
})`;
const escapeRoutes=(id)=>[WHEN(`${id}_agent`,"reply && reply.key === '__agent'",FLOW(`${id}_agent_flow`,'live-agent-requested','reboot'))];
const rankedDispatch=(id,reason,stay=false,parameters='',shape='')=>({...yieldDispatch(id,'form',`'${reason}'`),onResponse:'continue',responseContext:'Current question: {{asked}}',responseChoices:'ranked',responseVariable:'reply',responseConcernForm:'{{form}}',...(parameters?{responseParameters:parameters}:{}),...(stay?{responseStay:'stay'}:{}),...(shape?{responseShape:shape}:{})});
// CONCERN (owner 2026-11-11): the nearest form in the chain that declares user_description says what its process does
// (DISPATCH responseConcernForm: the engine renders it). The ranker is offered `concern` only then; a concern says the rendered
// description, how to cancel, and the question again, with no attempt.
const concernRoute=(id,input)=>[WHEN(id,'reply && reply.concern === true',SIDE(`${id}_line`,`(cargo.forms[form].concernText=String(reply.concern_text || ''),cargo.forms[form].feedback=cargo.forms[form].feedback || {},cargo.forms[form].feedback[${input}]='concern',true)`)),WHEN(`${id}_end`,'reply && reply.concern === true',END(`${id}_done`))];
// A provider menu's fact named inside a longer sentence (unless provides.menu.whole_phrases is false): the phrase does not decide, the ranker
// does. It is offered every choice the menu's reader accepts. The result is cargo.providerReply: { key, also? }, key '' when no
// choice was picked (the menu then hands the turn to the host, which holds the account in its user context).
const readProviderReply={
 id:'read-provider-reply',name:'ReadProviderReply',version:'1.0.0',scope:'isolated',description:'Rank a menu reply its phrases do not settle: a fact or action it picks, the other facts it also asks for, or a request for a person; a withdrawal or a new request leaves.',
 parameters:[{name:'question',type:'string'},{name:'question_es',type:'string'},{name:'choices',type:'array'},{name:'about',type:'string',description:'The class of questions answered here (provides.about): the reply is one exclusive class'},{name:'stay',type:'boolean',description:'An unrelated request stays'}],
 variables:vars({question:'',question_es:'',choices:[],asked:'',ranked:[],reply:null,about:'',stay:false,shape:''}),
 steps:[SET('provider_reply_asked','asked',"language === 'es' && question_es ? question_es : question"),
  rankedChoices('provider_reply_ranked',`(choices || []).map(function(c){return Object.assign({key:String(c.key),label:c.rank_description || (${RANK_LABEL_JS})(c)},c.parameters_of ? {parameters_of:c.parameters_of} : {},c.fact ? {fact:true} : {},c.route ? {route:c.route} : {});})`),
  SET('provider_reply_shape','shape',"about ? {classes:{about:String(about),acknowledged:true}} : ''"),
  {id:'provider_reply_dispatch',type:'DISPATCH',onResponse:'continue',responseContext:'Current question: {{asked}}',responseChoices:'ranked',responseShape:'shape',responseStay:'stay',responseVariable:'reply'},
  ...escapeRoutes('provider_reply_escape'),
  SIDE('provider_reply_take',"(cargo.providerReply=reply || {},true)")]
};
// Arguments in an unread answer (owner 2026-11-06): the asked input's `rank_parameters`, extracted when the ranker says the
// reply answers the question, and a choice's own `parameters`, extracted when it is picked. Each value is read by the form's
// own reader, as if the caller had said only that: `reads` names the input it answers, else it answers the asked question
// (so the question's rules decide a number's field). Two readings of one input that differ take nothing: asked again.
// Each reading carries origin 'rank_argument' and its parameter's name (argument), for the input's validator. An amount is
// read from the caller's words where they say it, else the model's value is taken (readArgument; owner 2026-12-17). A parameter
// declared said_only takes an amount only when the caller's words hold it (owner 2026-12-21: a named plan carries its own amount,
// which a value the model made up must not replace).
const RANK_ARGUMENTS_JS=`(function(){
 var own=(choices || []).concat(others || []).filter(function(c){return String(c.key)===String(reply && reply.key || '');})[0];
 var declared=reply && reply.key!==undefined ? (own && Array.isArray(own.parameters) ? own.parameters : []) : params;
 var values=reply && reply.key!==undefined ? (reply.arguments || {}) : (reply || {});
 var spec=((cargo.forms[form] || {}).specs || []).filter(function(i){return i.name===input;})[0] || {};
 var group=Array.isArray(spec.any_of) ? spec.any_of.map(function(i){return i.name;}) : null;
 var hits=[],ambiguous=[],unread=[];
 declared.forEach(function(p){
  if(p.enumNone && !p.reads)return; // Closed arguments qualify the pick unless explicitly bound to another field.
  var said=String(values[p.name]===undefined || values[p.name]===null ? '' : values[p.name]).trim();
  if(!said)return;
  var target=p.reads ? {form:form,name:p.reads} : group ? {form:form,names:group} : {form:form,name:input};
  var read=enrichFormMatches(readArgument(said, cargo.choiceText, chain, target, said), chain, form, target.names || [target.name], input);
  if(p.said_only)read=Object.assign({},read,{hits:read.hits.filter(function(h){return !h.absent;}),ambiguous:read.ambiguous.filter(function(h){return !h.absent;})});
  read.hits.forEach(function(h){h=Object.assign({},h,{origin:'rank_argument',argument:p.name});if(!hits.some(function(o){return o.form===h.form && o.name===h.name && String(o.value)===String(h.value);}))hits.push(h);});
  ambiguous=ambiguous.concat(read.ambiguous);unread=unread.concat(read.unread || []);
 });
 var conflict=hits.some(function(h){return hits.some(function(o){return o.form===h.form && o.name===h.name && String(o.value)!==String(h.value);});});
 // A value the model gave that the caller's words do not show yields to those words read two ways ('100 119 dólares'): the caller is asked
 // which (owner 2026-12-17, with taking such a value at all).
 var unsure=hits.some(function(h){return h.unsaid===true && ambiguous.concat(unread).some(function(a){return a.form===h.form && a.name===h.name;});});
 // return conflict ? {hits:[],ambiguous:[],conflict:true} : {hits:hits,ambiguous:hits.length ? [] : ambiguous,conflict:false}; // until 2026-12-17
 return conflict ? {hits:[],ambiguous:[],conflict:true} : unsure ? {hits:[],ambiguous:ambiguous,conflict:false} : {hits:hits,ambiguous:hits.length ? [] : ambiguous,conflict:false};
})()`;
// Owner 2026-12-22: an answer nothing confirmed is judged by the reply ranker before it is accepted or refused
// (formAnswerNeedsGate says when), as one exclusive choice given the process, the question and what it expects (formGate).
// `answers`: the validator's verdict stands; one of the field's own choices is that choice; a stray reply: the question again; a new
// request or a withdrawal leaves with saved form progress; a question about the question goes back to the form (on_question).
const ASKS_JS="(cargo.inputCheck={ok:false,quiet:true,asks:true},true)";
const GATE_STEP={process:'{{gate.process}}',question:'{{gate.question}}',expects:'{{gate.expects}}'};
const gateFormAnswer={
 id:'gate-form-answer',name:'GateFormAnswer',version:'1.1.0',scope:'isolated',description:'Judge an unconfirmed answer with the reply ranker before the form accepts or refuses it.',
 parameters:[{name:'form',type:'string'},{name:'input',type:'string'},{name:'contact',type:'string',description:'The reply, when a phone or an email must be extracted from it'}],
 variables:vars({gate:null,ranked:[],choices:[],reply:null,stay:false,contact:'',rank_params:[],params:[],others:[],chain:null,args:null,adds:[],added:[]}),
 steps:[SET('gate_facts','gate','formGate(cargo,form,input,language)'),
  SET('gate_stay','stay','formMustComplete(cargo,form,input)'),
  // the field's own choices are offered too: a reply that names one in other words is that choice
  SET('gate_choices','choices',"(function(){var own=formInputChain(cargo.forms,form,cargo).filter(function(i){return i.form===form && i.name===input;})[0];return own && own.profile && own.profile.narrative!==true && own.profile.choices || [];})()"),
  // An answered text input with accepts_more (default off) may be added to while another question is open (owner 2026-12-30:
  // "minor pet stains in the living room", said at the name question, reached the Guru as a new request and never the booking).
  SET('gate_adds','adds',"formInputChain(cargo.forms,form,cargo).filter(function(i){var v=cargo.forms[i.form] && cargo.forms[i.form].values;return i.accepts_more===true && !(i.form===form && i.name===input) && i.profile && i.profile.kind==='text' && v && typeof v[i.name]==='string' && !!v[i.name].trim();}).map(function(i){return {key:'add:'+i.name,label:'add: a further detail about the '+(i.label || i.name)+(i.question ? ', asked earlier as \"'+i.question+'\"' : ', asked earlier'),owner:{form:i.form,name:i.name}};})"),
  rankedChoices('gate_ranked',`choices.map(function(c){return {key:String(c.key),label:${fieldLabelJS}};}).concat(adds.map(function(c){return {key:c.key,label:c.label};}))`),
  // the input's own rank_parameters (owner 2026-12-24): a sentence that answers may hold this field's value and others'
  SET('gate_params','params',"contact ? [] : (formInputSpec(cargo,form,input) || {}).rank_parameters || []"),
  SET('gate_contact_params','rank_params',"contact ? contactArguments(cargo.voice) : params.map(function(p){return {name:p.name,type:p.type || 'string',description:p.description};})"),
  {...yieldDispatch('gate_dispatch','form',"'input_not_matched'"),onResponse:'continue',responseContext:'{{gate.question}}',responseGate:GATE_STEP,responseChoices:'ranked',responseParameters:'rank_params',responseVariable:'reply',responseStay:'stay'},
  ...escapeRoutes('gate_escape'),
  WHEN('gate_asks','reply && reply.asks === true',SIDE('gate_asks_back',ASKS_JS)),
  WHEN('gate_not_an_answer','!reply || !reply.asks && (!!reply.key || reply.irrelevant === true || reply.stayed === true)',SIDE('gate_refused',"(cargo.inputCheck={ok:false,quiet:true,picked:reply && choices.some(function(c){return String(c.key)===reply.key;}) ? reply.key : ''},true)")),
  SET('gate_added','added',"(function(){var c=adds.filter(function(a){return reply && a.key===reply.key;})[0],said=String(cargo.choiceText || '').trim();if(!c || !said)return [];return enrichFormMatches(readArgument(String(cargo.forms[c.owner.form].values[c.owner.name]).trim().replace(/[\\s.]+$/,'')+'. '+said,said,formInputChain(cargo.forms,form,cargo),c.owner,''),formInputChain(cargo.forms,form,cargo),form,[c.owner.name],c.owner.name).hits;})()"),
  WHEN('gate_added_take','added.length',SIDE('gate_added_read','(cargo.inputCheck={readings:added,added:true},true)')),
  WHEN('gate_contact',"contact && reply && !reply.asks && !reply.key && reply.irrelevant !== true && reply.stayed !== true",SIDE('gate_contact_read','(cargo.inputCheck={contact:contactAnswer(reply,contact)},true)')),
  // nothing found: the validator's verdict stands
  WHEN('gate_args_read','params.length && reply && !reply.asks && !reply.key && reply.irrelevant !== true && reply.stayed !== true',SET('gate_args_chain','chain','formInputChain(cargo.forms,form,cargo)')),
  WHEN('gate_args','chain',SET('gate_args_values','args',RANK_ARGUMENTS_JS)),
  WHEN('gate_args_found','args && args.hits.length',SIDE('gate_args_take','(cargo.inputCheck={readings:args.hits},true)'))]
};
// Every reply to an open question (`response`) is judged the same way. What the caller said is the value (the reader keeps it), so an
// answer needs no extraction; until 2026-12-22 a second model call extracted it and only its emptiness was read.
const readFormResponse={
 id:'read-form-response',name:'ReadFormResponse',version:'1.1.0',scope:'isolated',description:'Judge the reply to an open question: an answer continues as said, a stray reply is asked again, a question about the question returns to the form, a withdrawal or a new request leaves with saved form progress.',
 parameters:[{name:'form',type:'string'},{name:'input',type:'string'}],
 variables:vars({gate:null,ranked:[],reply:null}),
 steps:[{...SET('response_declared','noop',"!!validateFormResponse(cargo.forms[form].specs.flatMap(function(s){return s.any_of || [s];}).find(function(s){return s.name===input;}).response)"),requireTrue:true},
  SET('response_facts','gate','formGate(cargo,form,input,language)'),
  rankedChoices('response_ranked','[]'),
  {...yieldDispatch('response_dispatch','form',"'input_not_matched'"),onResponse:'continue',responseContext:'{{gate.question}}',responseGate:GATE_STEP,responseChoices:'ranked',responseVariable:'reply'},
  ...escapeRoutes('response_escape'),
  WHEN('response_asks','reply && reply.asks === true',SIDE('response_asks_back',ASKS_JS)),
  WHEN('response_missing','!reply || !reply.asks && (!!reply.key || reply.irrelevant === true)',SIDE('response_rejected','(cargo.inputCheck={ok:false,quiet:true},true)'))]
};
const readFormChoice={
 id:'read-form-choice',name:'ReadFormChoice',version:'1.6.1',scope:'isolated',description:'Rank an unreadable answer to a choice question and take the offered option it picks, or a request for a person or for text; otherwise ask again. A withdrawal or a new request leaves with saved form progress.',
 parameters:[{name:'form',type:'string'},{name:'input',type:'string'},{name:'question',type:'string'},{name:'question_es',type:'string'},{name:'choices',type:'array'},{name:'firm',type:'string'}],
 variables:vars({question:'',question_es:'',choices:[],firm:'',asked:'',ranked:[],reply:null,picked:'',chain:null,reading:null,others:[],owner:null,stay:false,params:[],rank_params:[],args:null,none_label:'',shape:'',said:'',said_hits:[]}),
 // An input's `reply_context` is a fact the ranker needs and the question does not say (never spoken), as confirm.reply_context is for
 // a confirmation (owner 2026-12-21: "pay it to the account, which is 62" was read as $62; nothing said that 62 is a sub account).
 steps:[SET('choice_asked','asked',"(language === 'es' && question_es ? question_es : question)+(function(){var spec=((cargo.forms[form] || {}).specs || []).reduce(function(all,i){return all.concat([i],i.any_of || []);},[]).filter(function(i){return i.name===input && i.reply_context;})[0];return spec ? ' '+spec.reply_context : '';})()"),
  SET('choice_params','params',"(function(){var spec=((cargo.forms[form] || {}).specs || []).filter(function(i){return i.name===input;})[0];return spec && Array.isArray(spec.rank_parameters) ? spec.rank_parameters : [];})()"),
  // rank_shape 'choice' (a list question): the ranker asks one native choice among the options (owner 2026-12-12).
  SET('choice_shape','shape',"(function(){var spec=((cargo.forms[form] || {}).specs || []).filter(function(i){return i.name===input;})[0];return spec && spec.rank_shape==='choice' ? 'choice' : '';})()"),
  SET('choice_rank_params','rank_params',"params.map(function(p){return {name:p.name,type:p.type || 'string',description:p.description};})"),
  SET('choice_chain','chain','formInputChain(cargo.forms, form, cargo)'),
  SET('choice_stay','stay','formMustComplete(cargo,form,input)'),
  // Reviewed corrections from this form share the same prices and eligibility as its grouped questions.
  SET('choice_others','others',`(${offerChoices})(formInputSpec(cargo,form,input)?.rank_descriptions===true && cargo.forms[form].data?.replyGroups,${otherChoicesJS('input','choices || []',"!(i.form===form && i.name===input)",meaningJS("i.form===form ? formInputSpec(cargo,form,input) : formInputSpec(cargo,i.form,i.group || i.name)"))},form,cargo.forms)`),
  rankedChoices('choice_ranked',`(choices || []).filter(function(c,i,all){return all.findIndex(function(o){return String(o.key)===String(c.key);})===i;}).map(function(c){return Object.assign({key:String(c.key),label:${fieldLabelJS}},Array.isArray(c.parameters) && c.parameters.length ? {parameters:c.parameters.map(function(p){return p.enumNone ? p : {name:p.name,type:p.type || 'string',description:p.description};})} : {},c.route === 'new_request' ? {route:'new_request'} : {});}).concat(others.map(function(c){return Object.assign({key:c.key,label:c.label},c.parameters ? {parameters:c.parameters.map(function(p){return p.enumNone ? p : {name:p.name,type:p.type || 'string',description:p.description};})} : {});}))`),
  // A declinable input (docs/copilot-reference.md: declinable) offers the ranker "there is none": its pick answers the
  // field with no value, as the reader's own NONE does.
  SET('choice_none_label','none_label',"(function(){var spec=((cargo.forms[form] || {}).specs || []).filter(function(i){return i.name===input;})[0];return spec && spec.declinable===true ? 'there is none: the caller has no '+String(spec.label || spec.name)+' (it does not apply to them)' : '';})()"),
  WHEN('choice_none_offer','none_label',SET('choice_none_offered','ranked',"ranked.concat([{key:'__none',label:none_label}])")),
  rankedDispatch('choice_dispatch','input_not_matched',true,'rank_params','shape'),
  ...escapeRoutes('choice_escape'),
  ...concernRoute('choice_concern','input'),
  SET('choice_picked','picked',"(function(){var k=String(reply && reply.key || '');if(k==='__none' && none_label)return 'none';var c=(choices || []).filter(function(c){return String(c.key)===k;})[0] || others.filter(function(c){return c.key===k;})[0];return c ? String(c.key) : '';})()"),
  // A question over any_of asks one name and its choices belong to a member ('selection' asks, 'option' holds PAST DUE): the pick is read as the member's answer.
  // A firm input confirmation's YES read by the ranker (owner 2026-12-21; until then never offered) confirms nothing: the line names
  // the input's declared confirm_action, the outcome is recorded, and the question is asked again (a try, without "sorry").
  WHEN('choice_soft_yes',"firm === 'firm' && picked === 'yes'",SAY('choice_soft_yes_line',"{{exactConfirmationLine(formInputSpec(cargo,form,input).confirm_action,'en')}}","{{exactConfirmationLine(formInputSpec(cargo,form,input).confirm_action_es || formInputSpec(cargo,form,input).confirm_action,'es')}}")),
  WHEN('choice_soft_yes_record',"firm === 'firm' && picked === 'yes'",SIDE('choice_soft_yes_outcome',"(recordConfirmOutcome(cargo,form,input,'soft_yes'),missFormInput(cargo,form,input),consumeFormFeedback(cargo,form,input),true)")),
  WHEN('choice_soft_yes_end',"firm === 'firm' && picked === 'yes'",END('choice_soft_yes_done')),
  SET('choice_owner','owner',"(others.filter(function(c){return c.key===picked && !(choices || []).some(function(own){return String(own.key)===picked;});})[0] || {}).owner || (function(){var asked=(chain || []).filter(function(i){return i.form===form && i.name===input;})[0];if(asked || !picked)return null;var spec=((cargo.forms[form] || {}).specs || []).filter(function(i){return i.name===input;})[0];var names=((spec || {}).any_of || []).map(function(i){return i.name;});var member=(chain || []).filter(function(i){return i.form===form && names.indexOf(i.name)>=0 && i.profile && (i.profile.choices || []).some(function(c){return String(c.key)===picked;});})[0];return member ? {form:member.form,name:member.name} : null;})()"),
  SET('choice_args','args',RANK_ARGUMENTS_JS),
  WHEN('choice_args_clear','!picked && args.hits.length',SIDE('choice_args_clear_misses','clearFormMisses(cargo,form,input)')),
  WHEN('choice_args_accept','!picked && args.hits.length',FLOW('choice_args_accept_flow','collect-input-accept','call',{hits:'{{args.hits}}'})),
  WHEN('choice_args_done','!picked && args.hits.length',END('choice_args_end')),
  WHEN('choice_args_ambiguous','!picked && args.ambiguous.length',FLOW('choice_args_clarify','disambiguate-input','call',{readings:'{{args.ambiguous}}',hits:[],remaining:[]})),
  WHEN('choice_args_ambiguous_done','!picked && args.ambiguous.length',END('choice_args_ambiguous_end')),
  // An answer with no word in it that the ranker did not pick keeps the miss it always cost (max_misses), never an attempt:
  // only the ranker's pick is new for it (owner 2026-11-28).
  WHEN('choice_none','!picked && '+HAS_WORD_JS,rankedMiss('choice_miss')),
  WHEN('choice_none_wordless','!picked && !'+HAS_WORD_JS,SIDE('choice_wordless_miss','(missFormInput(cargo,form,input),true)')),
  WHEN('choice_none_end','!picked',END('choice_none_done')),
  // the pick's arguments, for the input's validator
  // the caller's own words behind the pick, on the reading (`said`): a choice that stands for them ("another day") is read from them
  SET('choice_said','said',"String(cargo.choiceText || '')"),
  SIDE('choice_take',"(cargo.choice=picked,cargo.choiceText=picked,cargo.choiceArguments=reply && reply.arguments || null,true)"),
  // SET('choice_read','reading',"owner ? enrichFormMatches(readFormAnswer(picked, chain, owner, picked, []), chain, form, [owner.name], owner.name) : enrichFormMatches(readFormAnswer(picked, chain, { form: form, name: input }, picked, []), chain, form, [input], input)"), // until 2026-12-17
  // A pick that fills another input than the one asked is out of order, as the word reader marks it, so it is acknowledged
  // (owner 2026-11-02; prod 2026-12-17 CAea0ffd: "Ingresar tarjeta nueva." at the sub-account question was kept silently).
  SET('choice_read','reading',"(function(asked){var r=readFormAnswer(picked, chain, asked, picked, []);var spec=((cargo.forms[form] || {}).specs || []).filter(function(i){return i.name===input;})[0];var own=[input].concat(((spec || {}).any_of || []).map(function(i){return i.name;}));var moved=(r.hits || []).filter(function(h){return !(h.form===form && own.indexOf(h.name)>=0);}).map(function(h){return {form:h.form,name:h.name,rule:'out_of_order'};});return moved.length ? enrichFormMatches(Object.assign({},r,{decisions:(r.decisions || []).concat(moved)}), chain, form, own, input) : enrichFormMatches(r, chain, form, [asked.name], asked.name);})(owner || { form: form, name: input })"),
  // a picked choice's arguments are read after it, so the choice is applied first
  // an argument that answers the option's own exclusive group replaces it: the more specific answer ('other amount', $100)
  SET('choice_read_args','reading',"Object.assign({},reading,{hits:reading.hits.length ? (function(hits,args){var groupOf=function(h){var st=cargo.forms[h.form];var g=st && (st.specs || []).filter(function(s){return s.exclusive && Array.isArray(s.any_of) && s.any_of.some(function(i){return i.name===h.name;});})[0];return g ? h.form+'.'+g.name : '';};return hits.filter(function(h){var g=groupOf(h);return !(g && args.some(function(a){return groupOf(a)===g;}));}).concat(args);})(reading.hits,args.hits) : reading.hits})"),
  WHEN('choice_unread','!reading.hits.length',rankedMiss('choice_unread_miss')),
  WHEN('choice_unread_end','!reading.hits.length',END('choice_unread_done')),
  SIDE('choice_clear','clearFormMisses(cargo,form,input)'),
  SET('choice_hits','said_hits',"reading.hits.map(function(h){return String(h.value)===String(picked) ? Object.assign({},h,{said:said}) : h;})"),
  FLOW('choice_accept','collect-input-accept','call',{hits:'{{said_hits}}'})]
};
// A confirmation's unread answer goes to the reply ranker with the confirmation question (owner 2026-10-27), never
// straight to the host. A firm confirmation authorizes the form's action, so the ranker is offered NO, the form's other
// choices (a correction) and a person; until 2026-12-21 never YES; a soft one (no exact action) is offered YES too (owner 2026-11-08:
// prod 11:07 "Sí, para enviar." at a ticket's confirmation). A firm one is offered YES too, so a YES is read as one and not as
// another choice (owner 2026-12-21: "Sí, adelante con ese pago" read as the saved card); it confirms nothing ('soft_yes').
// Result: cargo.confirmRanked = 'yes' | 'no' | 'soft_yes' | 'changed' | 'none' | 'concern'
// (ConfirmForm reads it); `abort` ends every flow; `new_request` goes to intent detection.
// The form opts in for confirmations and designated inputs via data.replyGroups. Keys belong to the
// field that supplied them unless the form says otherwise. Keep the normal readers,
// validators, dependency order and the single confirmation revision.
// The offer may define more precise meanings than the ordinary field prompt.
// A null meaning removes an unavailable choice from this ranking only.
function offerChoices(config, choices, form, forms) {
   // Corrections inherited by a nested question use the prices and availability of their own form.
   const meaning = c => (!form || c.owner.form === form ? config : forms[c.owner.form]?.data?.replyGroups)?.meanings?.[c.key];
   return choices.filter(c=>meaning(c)!==null).map(c=>({...c,label:meaning(c) || c.label}));
}

function confirmationGroups(config, others, decline) {
   if (!config) return null;
   const fields = Object.keys(config.fields).map(field=>({field,label:config.fields[field],keys:[]}));
   for (const c of others) {
      const name = (config.move || {})[c.key] || c.owner.name;
      const group = fields.find(g=>g.field===name);
      if (!group) throw new Error('Unassigned confirmation field '+name);
      group.keys.push(c.key);
   }
   return {decline,groups:fields.filter(g=>g.keys.length),questions:config.questions || {},agreements:config.agreements || {},numericParameters:config.numericParameters || null};
}

function groupedReadings(cargo, form, chain, others, shape, reply, partial, collector, input, classExit) {
   const hits=[], ask=[];
   const state=cargo.forms[form], groups=reply.groups, args=reply.arguments || {};
   // Another way of agreeing the form declares (agreements: {key:{label,settles:[fields]}}): as a YES the ranker read, and the
   // fields it settles are not asked again when the reply named nothing readable for them (owner 2027-01-01).
   const agreed=Object.prototype.hasOwnProperty.call(shape.agreements || {},groups.agreement) ? shape.agreements[groups.agreement] : null;
   // A plain decline belongs to the menu that asked. A correction or a question still takes precedence over a NO.
   if(shape.decline && (groups.route==='abort' || (groups.agreement==='no' && groups.question==='keep' && shape.groups.every(g=>groups[g.field]==='keep')))){
      const menu=formInputChain(cargo.forms,collector,cargo);
      const members=formInputSpec(cargo,collector,input).any_of;
      const name=members?.find(m=>m.profile?.choices?.some(c=>c.key===shape.decline))?.name || input;
      const read=readFormAnswer(shape.decline,menu,{form:collector,name},shape.decline,[]);
      return {hits:enrichFormMatches(read,menu,collector,[name],input).hits,clarify:[],outcome:'changed'};
   }
   const add=(hit)=>{
      if(!hits.some(h=>h.form===hit.form && h.name===hit.name && h.value===hit.value)) hits.push(hit);
   };
   // A numeric choice cannot also supply an argument unless the number was said twice.
   const used=shape.groups.map(g=>groups[g.field]).filter(k=>/^\d+$/.test(k));
   // A numeric choice before an argument ("70, 50 dollars") is already spoken for.
   // Otherwise the digit reader can join them as 7050. Keep decimal separators intact.
   const argumentText=used.length ? cargo.choiceText.replace(/(?<![\d.,])\d+(?=,?\s+\d)/g,n=>used.includes(n)?' ':n) : cargo.choiceText;
   for (const field of shape.groups) {
      const key=groups[field.field];
      // A partial choice cannot authorize a correction. If a second correction
      // would discard it, clarify before offering the revised transaction.
      if(key==='keep' && (partial || []).includes(field.field) && shape.groups.some(g=>groups[g.field]!=='keep')) ask.push(field.field);
      if(key==='keep') continue;
      if(key==='unclear'){ if(!agreed?.settles?.includes(field.field)) ask.push(field.field); continue; }
      const pick=others.find(c=>c.key===key);
      if(!pick) throw new Error('Grouped reply missing a declared choice');
      const owner=pick.owner;
      const own=enrichFormMatches(readFormAnswer(key,chain,owner,key,[]),chain,form,[owner.name],owner.name);
      const extra=[];
      for (const p of pick.parameters || []) {
         const value=String(args[p.name] ?? '').trim();
         if(!value) continue;
         if(used.some(k=>Number(k)===Number(value)) && findNumbers(cargo.choiceText).filter(n=>Number(n.value)===Number(value)).length<2) continue;
         const read=readArgument(value,argumentText,chain,{form,name:p.reads || p.name},'');
         for (const h of enrichFormMatches(read,chain,form).hits) {
            if((p.said_only && h.absent) || h.form!==form || h.name!==(p.reads || p.name)) continue;
            extra.push({...h,origin:'rank_argument',argument:p.name});
         }
      }
      // As for a single ranked correction, a stated argument wins over an
      // inferred choice from the same exclusive input.
      const spec=state.specs.find(s=>s.exclusive && s.any_of?.some(i=>i.name===owner.name));
      if(!extra.some(a=>spec && spec.any_of.some(i=>i.name===a.name))) {
         for(const h of own.hits) add(h);
      }
      for(const h of extra) add(h);
      if(!own.hits.length && !extra.length) ask.push(field.field);
   }
   // Acknowledge an out-of-order value when also collecting another field.
   // A correction on its own is read back immediately.
   for(const h of hits) {
      const asked=hits.length===1 && collector===form && input && state.specs.find(s=>s.name===input);
      // A single edit to a different field leaves this question open. Acknowledge it like the ordinary reader.
      if(asked && asked.name!==h.name && !asked.any_of?.some(i=>i.name===h.name))
         Object.assign(h,{current:false,asked:input,out_of_order:true});
      else if(hits.length===1 || h.origin!=='rank_argument') h.silent=true;
   }
   const question=groups.question;
   let answer=(state.data.replyGroups.questions || {})[question];
   // A question no fact answers stays here as often as the form says (replyGroups.exits.unknown), in the form's own `ask` words when
   // it has them; then it is the host's.
   const exits=state.data.replyGroups.exits;
   if(question==='ask' && exits?.unknown){
      const exit=classExit('unknown',exits,state.replyRepeats);
      if(exit.again){ state.replyRepeats=exit.repeats; answer=answer || {en:exit.say,es:exit.say_es}; }
      else answer=null;
   }
   else if(answer) state.replyRepeats={};   // an accepted reading resets them in acceptFormReadings
   const clarify=ask.map(name=>state.specs.find(s=>s.name===name || (s.any_of||[]).some(i=>i.name===name)).name);
   return {hits,clarify,answer:answer || null,provides:answer?.fact ? state.providers : null,handoff:question==='ask' && !answer,   // a form that answers `ask` itself keeps the turn
      outcome:hits.length || clarify.length || question!=='keep' ? 'changed' : groups.agreement==='no' ? 'no' : groups.agreement==='yes' || agreed ? 'soft_yes' : 'none'};
}

const readConfirmReply={
 id:'read-confirm-reply',name:'ReadConfirmReply',version:'1.6.0',scope:'isolated',description:'Rank an unreadable answer to a confirmation: it declines (NO), picks another of the form\'s choices (a correction, read as that input\'s answer), says a named field read back is wrong (confirm.named_fields: that input is asked again), asks for a person, or is asked again; a withdrawal or a new request leaves with saved form progress. A soft confirmation is also offered YES, which confirms; a firm one never is.',
 parameters:[{name:'form',type:'string'},{name:'collector',type:'string',description:'The form collecting an input instead of a confirmation'},{name:'input',type:'string',description:'The input being collected'},{name:'confirmation',type:'string'},{name:'question',type:'string'},{name:'question_es',type:'string'},{name:'named_fields',type:'boolean'},{name:'reply_context',type:'string'},{name:'rank_parameters',type:'array'},{name:'invites',type:'array'},{name:'partial',type:'array',description:'Fields recognized in an incomplete reply that may need clarification.'}],
 variables:vars({collector:'',input:'',decline:null,partial:[],confirmation:'',question:'',question_es:'',asked:'',ranked:[],reply:null,chain:null,others:[],fields:[],field:null,picked:null,reading:null,named_fields:false,prompt:null,field_arguments:[],corrections:[],reply_context:'',stay:false,rank_parameters:[],invites:[],rank_params:[],edits:[],edit:null,edit_hits:[],args:null,groupShape:null,batch:null,askField:'',unrelated:null}),
 steps:[// confirm.reply_context: what the form says a reply may contain, for the ranker and the extraction (never spoken)
  // A decline belongs to the question that offers it, including a member of an any_of input.
  SET('confirm_decline','decline',"(function(){if(!collector)return null;const spec=formInputSpec(cargo,collector,input),data=cargo.forms[collector].data,key=(collector===form?data.replyGroups?.decline:data.replyToParent)?.[input];return key && (spec.any_of || [spec]).flatMap(s=>s.profile?.choices || []).find(c=>c.key===key) || null;})()"),
  SET('confirm_asked','asked',"(language === 'es' && question_es ? question_es : question)+(reply_context ? ' '+reply_context : '')+(decline ? ' NO means '+decline.label+'. Declining or postponing the transaction answers NO. A change to this transaction is still a correction.' : collector ? ' This asks for a field. A refusal to proceed with the transaction is a withdrawal (abort).' : '')"),
  SET('confirm_unrelated','unrelated',`(function(){var s=cargo.forms[form],x=s && s.data && s.data.replyGroups && s.data.replyGroups.exits;var e=x && !formMustComplete(cargo,collector || form,input || '__confirm') ? (${CLASS_EXIT_JS})('unrelated',x,s.replyRepeats) : null;return e && e.again ? e : null;})()`),
  SET('confirm_stay','stay',"!!unrelated || formMustComplete(cargo,collector || form,input || '__confirm')"),
  SET('confirm_chain','chain','formInputChain(cargo.forms, form, cargo)'),
  // a proposal's confirmation belongs to its parent's input: a correction names another of that input's choices
  SET('confirm_prompt','prompt',"cargo.forms[form] && cargo.forms[form].proposalPrompt ? {form:cargo.forms[form].parent,name:cargo.forms[form].proposalPrompt.input} : null"),
  SET('confirm_others','others',`(${offerChoices})(cargo.forms[form].data?.replyGroups,${otherChoicesJS("''",'[]',"(prompt ? i.form===prompt.form && i.name===prompt.name : i.form===form)",meaningJS("formInputSpec(cargo,i.form,i.name)"))})`),
  // confirm.named_fields: a field read back may be corrected in the caller's own words ('es Long Beach' at an address
  // read back with the ZIP code's city): each named input of this form that holds a value is offered, and a pick asks
  // that input again, so the caller's value replaces the one read back
  SET('confirm_fields','fields',"named_fields === true || named_fields === 'true' ? (chain || []).filter(function(i){var v=cargo.forms[form] && cargo.forms[form].values;return i.form===form && !i.confirmation && Array.isArray(i.names) && i.names.length && v && (v[i.name]!==undefined && v[i.name]!==null && v[i.name]!=='' || i.declinable===true && Object.prototype.hasOwnProperty.call(v,i.name) && v[i.name]===null);}).map(function(i){var l=String(i.label || i.names[0]),none=cargo.forms[form].values[i.name]===null;return {key:'field:'+i.name,label:none ? 'gives a '+l+' (the read back has none)' : 'says the '+l+' read back is wrong, or gives a different '+l,owner:{form:i.form,name:i.name}};}) : []"),
  // A correction may name several fields ('it is Long Beach, apartment 4'): any field's pick extracts every named field's new value.
  SET('confirm_field_arguments','field_arguments',"fields.map(function(c){var i=(chain || []).filter(function(i){return i.form===c.owner.form && i.name===c.owner.name;})[0];var l=String(i.label || i.names[0]);return {name:c.owner.name,type:'string',description:'The correct '+(i.argument_description || l)+' the caller gives now. Leave it empty when they give none.'};})"),
  // An input with confirm_edit (a text input; owner 2026-11-18, prod 11-18 CA57c8d5: an unauthorized-purchase case read back
  // with only its date, and the amount and a second charge said after it were 'not caught' three times): its read-back may be
  // added to or replaced in the caller's own words. ADD appends the reply, REPLACE puts it in place; the form is confirmed again.
  SET('confirm_edits','edits',"(chain || []).filter(function(i){var v=cargo.forms[form] && cargo.forms[form].values;return i.form===form && i.confirm_edit===true && i.profile && i.profile.kind==='text' && v && typeof v[i.name]==='string' && !!v[i.name].trim();}).reduce(function(all,i){var l=String(i.label || i.name);return all.concat([{key:'add:'+i.name,label:'add: gives more details for the '+l+' read back, keeping what it says',owner:{form:i.form,name:i.name},mode:'add'},{key:'replace:'+i.name,label:'replace: says the '+l+' read back is wrong and gives a different one instead',owner:{form:i.form,name:i.name},mode:'replace'}]);},[])"),
  rankedChoices('confirm_ranked_choices',"[{key:'yes',label:'yes: agrees to what the question asks to confirm'}].concat([{key:'no',label:'no: declines or refuses what the question asks to confirm'}]).concat(others.map(function(c){return Object.assign({key:c.key,label:c.label},c.parameters ? {parameters:c.parameters.map(function(p){return p.enumNone ? p : {name:p.name,type:p.type || 'string',description:p.description};})} : {});})).concat(fields.map(function(c){return {key:c.key,label:c.label,parameters:field_arguments};})).concat(edits.map(function(c){return {key:c.key,label:c.label};}))"),
  // confirm.rank_parameters: values extracted when the ranker says the reply answers (owner 2026-11-06), read as RANK_ARGUMENTS_JS says
  SET('confirm_rank_params','rank_params',"(Array.isArray(rank_parameters) ? rank_parameters : []).map(function(p){return {name:p.name,type:p.type || 'string',description:p.description};})"),
  SET('confirm_groups','groupShape',`(${confirmationGroups})(cargo.forms[form].data && cargo.forms[form].data.replyGroups,others,decline?.key)`),
  rankedDispatch('confirm_dispatch','confirmation_not_matched',true,'rank_params','groupShape'),
  ...escapeRoutes('confirm_escape'),
  // An unrelated request stays as often as the form says (replyGroups.exits.unrelated): its line, and the question again.
  WHEN('confirm_unrelated_line','unrelated && reply && reply.stayed',SAY('confirm_unrelated_say','{{unrelated.say}}','{{unrelated.say_es}}')),
  WHEN('confirm_unrelated_record','unrelated && reply && reply.stayed',SIDE('confirm_unrelated_count',"(cargo.forms[form].replyRepeats=unrelated.repeats,collector || (cargo.confirmRanked='changed'),true)")),
  WHEN('confirm_unrelated_end','unrelated && reply && reply.stayed',END('confirm_unrelated_done')),
  WHEN('confirm_group_read','reply && reply.groups',SET('confirm_group_batch','batch',`(${groupedReadings})(cargo,form,chain,others,groupShape,reply,partial,collector,input,${CLASS_EXIT_JS})`)),
  WHEN('confirm_group_accept','batch && batch.hits.length',FLOW('confirm_group_apply','collect-input-accept','call',{hits:'{{batch.hits}}'})),
  // A field answer cannot authorize or decline the transaction. Its owner resumes after validation.
  WHEN('confirm_group_missed',"collector && (!batch || batch.outcome!=='changed')",SIDE('confirm_group_miss','(missFormInput(cargo,collector,input),true)')),
  WHEN('confirm_group_progress',"collector && batch && batch.outcome==='changed'",SIDE('confirm_group_clear_miss','clearFormMisses(cargo,collector,input)')),
  WHEN('confirm_group_record','batch && !collector',SIDE('confirm_group_outcome',"(cargo.confirmRanked=batch.outcome,true)")),
  WHEN('confirm_group_clear','batch && batch.clarify.length',SIDE('confirm_group_reset',"(resetFormInputs(cargo,form,batch.clarify),true)")),
  WHEN('confirm_group_fact','batch && batch.answer && batch.answer.fact',FLOW('confirm_group_provide','provide-data','call',{form:'{{form}}',provides:'{{batch.provides}}',asked:'{{batch.answer.fact}}',no_menu:'true'})),
  WHEN('confirm_group_answer','batch && batch.answer && !batch.answer.fact',SAY('confirm_group_line','{{batch.answer.en}}','{{batch.answer.es}}')),
  WHEN('confirm_group_unknown','batch && batch.handoff',{id:'confirm_group_host',type:'RETURN',value:"''",...recoveryAttrs('form',"'confirmation_question'")}),
  WHEN('confirm_group_clarify','batch && batch.clarify.length',SET('confirm_group_field','askField','batch.clarify[0]')),
  WHEN('confirm_group_ask','askField && (collector!==form || askField!==input)',FLOW('confirm_group_collect','collect-input','call',{form:'{{form}}',current:'{{askField}}'})),
  WHEN('confirm_group_done','batch || collector',END('confirm_group_end')),
  WHEN('confirm_concern','reply && reply.concern === true',SIDE('confirm_concern_line',"(cargo.forms[form].concernText=String(reply.concern_text || ''),cargo.forms[form].feedback=cargo.forms[form].feedback || {},cargo.forms[form].feedback['__confirm']='concern',cargo.confirmRanked='concern',true)")),
  WHEN('confirm_concern_end','reply && reply.concern === true',END('confirm_concern_done')),
  // a correction picked by the ranker is read as its input's answer: the form changes and is confirmed again, never confirmed
  SET('confirm_picked','picked',"others.filter(function(c){return reply && c.key===reply.key;})[0] || null"),
  SET('confirm_read','reading',"picked ? enrichFormMatches(readFormAnswer(picked.key, chain, picked.owner, picked.key, []), chain, form, [picked.owner.name], picked.owner.name) : null"),
  SET('confirm_args','args',`(function(){
   var declared=reply && reply.key!==undefined ? (picked && Array.isArray(picked.parameters) ? picked.parameters : []) : (Array.isArray(rank_parameters) ? rank_parameters : []);
   var values=reply && reply.key!==undefined ? (reply.arguments || {}) : (reply || {});
   var hits=[];
   declared.forEach(function(p){
    if(p.enumNone && !p.reads)return;
    var said=String(values[p.name]===undefined || values[p.name]===null ? '' : values[p.name]).trim();
    if(!said)return;
    var target=p.reads ? {form:form,name:p.reads} : {form:form,name:'',invites:Array.isArray(invites) ? invites : []};
    enrichFormMatches(readArgument(said, cargo.choiceText, chain, target, p.enumNone ? said : ''), chain, form).hits.filter(function(h){return !(p.said_only && h.absent);}).forEach(function(h){h=Object.assign({},h,{origin:'rank_argument',argument:p.name});if(!hits.some(function(o){return o.form===h.form && o.name===h.name && String(o.value)===String(h.value);}))hits.push(h);});
   });
   return hits.some(function(h){return hits.some(function(o){return o.form===h.form && o.name===h.name && String(o.value)!==String(h.value);});}) ? {hits:[]} : {hits:hits};
  })()`),
  // a picked correction's arguments are read after it, so the choice is applied first; one answering its exclusive group replaces it
  SET('confirm_read_args','reading',"reading && reading.hits.length ? Object.assign({},reading,{hits:(function(hits,args){var groupOf=function(h){var st=cargo.forms[h.form];var g=st && (st.specs || []).filter(function(s){return s.exclusive && Array.isArray(s.any_of) && s.any_of.some(function(i){return i.name===h.name;});})[0];return g ? h.form+'.'+g.name : '';};return hits.filter(function(h){var g=groupOf(h);return !(g && args.some(function(a){return groupOf(a)===g;}));}).concat(args);})(reading.hits,args.hits)}) : reading"),
  WHEN('confirm_change','reading && reading.hits.length',FLOW('confirm_change_accept','collect-input-accept','call',{hits:'{{reading.hits}}'})),
  SET('confirm_field','field',"fields.filter(function(c){return reply && c.key===reply.key;})[0] || null"),
  SET('confirm_corrections','corrections',"field && reply.arguments ? fields.reduce(function(all,c){var said=String(reply.arguments[c.owner.name] || '').trim();return said ? all.concat(enrichFormMatches(readArgument(said, cargo.choiceText, chain, c.owner, said), chain, form, [c.owner.name], c.owner.name).hits) : all;},[]) : []"),
  WHEN('confirm_correct','corrections.length',FLOW('confirm_correct_accept','collect-input-accept','call',{hits:'{{corrections}}'})),
  WHEN('confirm_field_reset','field && !corrections.length',SIDE('confirm_field_ask','(resetFormInputs(cargo, field.owner.form, [field.owner.name]), true)')),

  SET('confirm_edit','edit',"edits.filter(function(c){return reply && c.key===reply.key;})[0] || null"),
  SET('confirm_edit_hits','edit_hits',"(function(){if(!edit)return [];var said=String(cargo.choiceText || '').trim();if(!said)return [];var old=String((cargo.forms[edit.owner.form].values || {})[edit.owner.name] || '').trim();var value=edit.mode==='add' ? old.replace(/[\\s.]+$/,'')+'. '+said : said.replace(/^(?:no|nope)\\s*[,.!]\\s*/i,'');return enrichFormMatches(readArgument(value, cargo.choiceText, chain, edit.owner, ''), chain, form, [edit.owner.name], edit.owner.name).hits;})()"),
  WHEN('confirm_edit_accept','edit_hits.length',FLOW('confirm_edit_accept_flow','collect-input-accept','call',{hits:'{{edit_hits}}'})),
  WHEN('confirm_args_accept','!picked && args.hits.length',FLOW('confirm_args_accept_flow','collect-input-accept','call',{hits:'{{args.hits}}'})),
  SIDE('confirm_ranked',"(cargo.confirmRanked=reading && reading.hits.length || field || args.hits.length || edit_hits.length ? 'changed' : reply && reply.key==='yes' && confirmation!=='soft' ? 'soft_yes' : reply && (reply.key==='yes' || reply.key==='no') ? reply.key : 'none',true)")]
};
const collectContextualAnswer=formFlow({id:'collect-contextual-answer',name:'CollectContextualAnswer',description:'Collect one open-ended answer using contextual DISPATCH and preserve the caller wording.',process:'{{process_context}}',
 parameters:[...['question','question_es','description','context','context_es'].map(name=>({name,type:'string'})),{name:'choices',type:'array'},{name:'digits',type:'object'}],
 extraVars:{question:'',question_es:'',description:'',context:'your request',context_es:'su solicitud',choices:[],digits:null},
 inputs:[{name:'answer',profile:{kind:'text',narrative:true},response:{description:'The answer to the current question, in the caller’s words.'},question_from:'question'}],
 before:[{...SET('response_policy_required','noop',"typeof description==='string' && !!description.trim()"),requireTrue:true},
 SIDE('response_declaration',"(function(){var state=cargo.forms[form_instance];state.data={question:question,question_es:question_es,process_context:context};state.specs[0].response={description:description};state.specs[0].profile=choices.length ? {kind:'choice',choices:choices,accept_other:true,narrative:true} : {kind:'text',narrative:true};state.specs[0].digits=digits;return true;})()"),SET('response_context','exit_context','context'),SET('response_context_es','exit_context_es','context_es')],
 after:[SIDE('response_return',"(cargo.choice=cargo.forms[form_instance].values.answer,true)")]});
const accept = {
   id: 'collect-input-accept', name: 'CollectInputAccept', version: '2.0.0', scope: 'isolated',
   description: 'Worker: validate all readings, commit accepted changes once with transitive invalidation, then acknowledge and run declared callbacks.',
   parameters: [{name:'hits',type:'array'}],
   variables: vars({ca_ordered:[],ca_results:[],ca_partition:null,ca_defer:false}),
   steps: [
      SET('ca_expand','hits','expandFormActivations(cargo, hits)'),
      SET('ca_partition','ca_partition','exclusiveFormReadings(cargo, hits)'),
      // Values the request carried (nothing asked yet) that conflict are asked when the form asks their input (owner 2026-11-17,
      // deferFormClarification); the rest of the batch is accepted now. A reply can also name alternatives before their prerequisites are available.
      SET('ca_defer_check','ca_defer',"ca_partition.ambiguous.length > 1 && ca_partition.ambiguous.every(function (h) { return h.origin === 'activation' || (h.origin === 'rank_argument' && !formReadingReady(cargo,h)); })"),
      WHEN('ca_defer_store','ca_defer',SIDE('ca_defer_keep','deferFormClarification(cargo, ca_partition.ambiguous)')),
      WHEN('ca_defer_rest','ca_defer && ca_partition.hits.length > 0',FLOW('ca_defer_accept','collect-input-accept','call',{hits:'{{ca_partition.hits}}'})),
      WHEN('ca_defer_return','ca_defer',END('ca_deferred_end')),
      WHEN('ca_ambiguous','ca_partition.ambiguous.length > 0',FLOW('ca_clarify','disambiguate-input','call',{readings:'{{ca_partition.ambiguous}}',hits:'{{ca_partition.hits}}'})),
      WHEN('ca_ambiguity_return','ca_partition.ambiguous.length > 0',END('ca_clarified_end')),
      // the partition's readings: a stated amount it kept over the options the same request was read as (exclusiveFormReadings)
      SET('ca_order','ca_ordered','orderFormReadings(cargo, ca_partition.hits)'),
      FLOW('ca_validate','validate-input-batch','call',{hits:'{{ca_ordered}}'}),
      SIDE('ca_settle','(cargo.inputBatch = settleFormActivations(cargo.inputBatch, cargo), true)'),
      {...SIDE('ca_proposal_validation','(settleFormProposalValidation(cargo,cargo.inputBatch),true)'),requireTrue:true},
      SIDE('ca_rejections','rejectFormReadings(cargo, cargo.inputBatch.rejected)'),
      {...SIDE('ca_proposal_commit','commitFormProposals(cargo,cargo.inputBatch.accepted)'),requireTrue:true},
      SIDE('ca_commit','acceptFormReadings(cargo, cargo.inputBatch.accepted, cargo.inputBatch.pending)'),
      SIDE('ca_pending','queueFormReadings(cargo, cargo.inputBatch.pending)'),
      SET('ca_results','ca_results','cargo.inputBatch.accepted.concat(cargo.inputBatch.rejected, cargo.inputBatch.pending)'),
      FLOW('ca_after','input-accepted-effects','call',{readings:'{{ca_results}}'}),
   ],
};
const acceptedEffects = {
   id:'input-accepted-effects',name:'InputAcceptedEffects',version:'2.1.0',scope:'isolated',
   description:'Worker: acknowledge accepted or rejected candidates and run their callbacks after the batch commit.',
   parameters:[{name:'readings',type:'array'}],
   variables:vars({ca_h:null,ca_rest:[],ca_ack:'',ca_ack_es:''}),
   steps:[
      SET('ie_first','ca_h','readings.length ? readings[0] : null'),
      WHEN('ie_none','!ca_h',END('ie_end')),
      SET('ie_rest','ca_rest','readings.slice(1)'),
      WHEN('ie_reject',"ca_h.outcome === 'rejected' && !ca_h.answered_question",SIDE('ie_attempt',"(cargo.forms[ca_h.form].attempts[ca_h.asked || ca_h.name] = Number(cargo.forms[ca_h.form].attempts[ca_h.asked || ca_h.name] || 0) + 1, cargo.forms[ca_h.form].feedback=cargo.forms[ca_h.form].feedback || {}, cargo.forms[ca_h.form].feedback[ca_h.asked || ca_h.name]='invalid', true)")),
      SET('ie_say_en','ca_ack',`ca_h.outcome === 'rejected' && ca_h.quiet ? '' : ca_h.outcome === 'rejected' ? (ca_h.message || ('That ' + ${spokenJS('ca_h')} + " doesn't look right.")) : ca_h.silent === true || ca_h.fromPending || !formAcknowledges(cargo, ca_h) ? '' : ca_h.outcome === 'known' && !ca_h.current ? ('Thank you, I already have your ' + ${spokenJS('ca_h')} + '.') : ca_h.outcome === 'changed' && ca_h.origin !== 'activation' ? ('Okay, I noted your ' + ${spokenJS('ca_h')} + '.') : (ca_h.outcome === 'taken' || ca_h.outcome === 'pending') && ca_h.origin !== 'activation' ? ('Got it, your ' + ${spokenJS('ca_h')} + '.') : ''`),
      // The Spanish rejection names the label without an article or adjective ("No pude usar eso como ciudad o código postal."): labels are
      // feminine and masculine, and some carry their own article; 'Ese ' + label + ' no parece correcto' was wrong for every feminine one
      // (owner 2026-11-07; prod "Ese ciudad o código postal…").
      SET('ie_say_es','ca_ack_es',`ca_h.outcome === 'rejected' && ca_h.quiet ? '' : ca_h.outcome === 'rejected' ? (ca_h.message_es || ca_h.message || ('No pude usar eso como ' + ${spokenJS('ca_h',true)} + '.')) : ca_h.silent === true || ca_h.fromPending || !formAcknowledges(cargo, ca_h) ? '' : ca_h.outcome === 'known' && !ca_h.current ? ('Gracias, ya tengo su ' + ${spokenJS('ca_h',true)} + '.') : ca_h.outcome === 'changed' && ca_h.origin !== 'activation' ? ('Listo, anoté su ' + ${spokenJS('ca_h',true)} + '.') : (ca_h.outcome === 'taken' || ca_h.outcome === 'pending') && ca_h.origin !== 'activation' ? ('Entendido, su ' + ${spokenJS('ca_h',true)} + '.') : ''`),
      // A rejection is not said now: the form keeps it and its next question says it first (formInputPrompt), so it reaches the
      // caller only if the form asks again this turn. A form that gives up, yields or exits drops it (owner 2026-11-14).
      WHEN('ie_reject_line',"ca_h.outcome === 'rejected'",SIDE('ie_reject_keep',"keepFormLine(cargo,ca_h.form,ca_ack,ca_ack_es)")),
      WHEN('ie_say',"ca_ack && ca_h.outcome !== 'rejected'",SAY('ie_ack','{{ca_ack}}','{{ca_ack_es}}')),
      // While a field's callback runs, a reply cannot fill the form's callback fields, so a question in it cannot run them again (formInputChain).
      SET('ie_after_mark','noop',"(ca_h.after && ca_h.outcome !== 'known' && ca_h.outcome !== 'rejected' && ca_h.outcome !== 'pending' && cargo.forms[ca_h.form] ? (cargo.forms[ca_h.form].afterRunning = true) : true, true)"),
      WHEN('ie_callback',"ca_h.after && ca_h.outcome !== 'known' && ca_h.outcome !== 'rejected' && ca_h.outcome !== 'pending'",FLOW('ie_after','{{ca_h.after}}','call',{form:'{{ca_h.form}}',input:'{{ca_h.name}}',value:'{{ca_h.value}}'})),
      SET('ie_after_clear','noop',"(cargo.forms[ca_h.form] ? delete cargo.forms[ca_h.form].afterRunning : true, true)"),
      WHEN('ie_more','ca_rest.length > 0',FLOW('ie_next','input-accepted-effects','replace',{readings:'{{ca_rest}}'})),
   ],
};

// ── disambiguate-input: two or more readings claim the same words — ask, never rank ─────────────────────────────────
const disambiguate = {
   id: 'disambiguate-input', name: 'DisambiguateInput', version: '1.0.0', scope: 'isolated',
   description: "Worker: the answer fits two or more inputs at the same scope (or a declared confirm_against pair). Stores the unambiguous readings, asks which input the rest was for (keys 1..n, never 8), stores the pick. No pick: nothing stored, not a miss. Params: readings, hits.",
   parameters: [{ name: 'readings', type: 'array', description: 'The ambiguous readings' }, { name: 'hits', type: 'array', description: 'Readings to store as they are' }, {name:'remaining',type:'array'}],
   variables: vars({ di_must:false,di_form:'',di_input:'',di_prompt:'',di_prompt_es:'',di_words:0,di_misses:0, di_keys: [], di_choices: [], di_q: '', di_q_es: '', di_pick: null, di_value: '', di_differ:false, di_say:[], di_say_es:[], di_shown:[], di_named:[], di_shown_es:[], di_group:'', di_same:[], remaining:[], di_next:[], di_rest:[] }),
   steps: [
      WHEN('di_store_clear', 'Array.isArray(hits) && hits.length > 0', FLOW('di_store_hits', 'collect-input-accept', 'call', { hits: '{{hits}}' })),
      // An amount and a named plan are judged and asked on the plan's money as it is now: the group's `prepare` prices the plans, after the
      // readings above are stored (a sub account said with them), and an amount that is the plan's money is the plan, never a question
      // (owner 2026-12-27; prod 12-26: '$116 on the sub account', 'los 10 dolores del monto vencido').
      SET('di_money_owner','di_form','readings[0].form'),
      SET('di_money_group','di_group','moneyPlanGroup(cargo, readings)'),
      WHEN('di_money_stale','di_group && Array.isArray(hits) && hits.length > 0',SIDE('di_money_reprice','(delete cargo.forms[di_form].prepared[di_group], true)')),
      WHEN('di_money_prepare','di_group',FLOW('di_money_price','prepare-input','call',{form:'{{di_form}}',input:'{{di_group}}'})),
      WHEN('di_money_current','di_group',SET('di_money_readings','readings','currentFormReadings(cargo, readings)')),
      SET('di_money_same','di_same','[sameMoneyReading(cargo, readings)].filter(Boolean)'),
      WHEN('di_same_store','di_same.length > 0',FLOW('di_same_accept','collect-input-accept','call',{hits:'{{di_same}}'})),
      SET('di_same_first','di_next','di_same.length && Array.isArray(remaining) && remaining.length ? remaining[0] : []'),
      SET('di_same_rest','di_rest','di_next.length ? remaining.slice(1) : []'),
      WHEN('di_same_next','di_next.length > 0',FLOW('di_same_remaining','disambiguate-input','replace',{readings:'{{di_next}}',hits:[],remaining:'{{di_rest}}'})),
      WHEN('di_same_done','di_same.length > 0',END('di_same_end')),
      SET('di_number', 'di_keys', `${KEYS_JS}(readings.length)`),
      // Readings that carry DIFFERENT values (an amount and an option the request was read as) name each value, and only a whole
      // key or label picks one: any other reply goes to the reply ranker, whose options carry the values (owner 2026-12-12; prod
      // 12-11 ced4b3b0 "Is 300 your amount or your payment option?", then "My option want to pay $300 monthly" took the option).
      // one thing said read two ways ("6 5 4 6" as an amount and a card) is one value: what was said is compared, digits alone when both have them
      SET('di_values_differ','di_differ',"!readings.every(function (r) { return r.option === true; }) && readings.some(function (r) { var a = String(r.raw || r.value), b = String(readings[0].raw || readings[0].value), da = a.replace(/\\D/g, ''), db = b.replace(/\\D/g, ''); return da && db ? da !== db : a.trim().toLowerCase() !== b.trim().toLowerCase(); })"),
      SET('di_show','di_shown',"readings.map(function (r) { if (r.pii) { return ''; } else if (r.profile && r.profile.kind === 'choice') { var c = (r.profile.choices || []).filter(function (x) { return x.key === String(r.value); })[0] || {}; return String(c.label || ''); } else { return String(r.raw || r.value); } })"),
      // The question names a choice in its customer words (form_client), never in the ranker's label (owner 2026-12-27); the ranker keeps its own (di_shown).
      SET('di_name','di_named',"readings.map(function (r, i) { if (!r.pii && r.profile && r.profile.kind === 'choice') { var c = (r.profile.choices || []).filter(function (x) { return x.key === String(r.value); })[0] || {}; return String((c.form_client || {}).label || c.label || ''); } else { return di_shown[i]; } })"),
      SET('di_show_es','di_shown_es',"readings.map(function (r, i) { if (r.pii) { return ''; } else if (r.profile && r.profile.kind === 'choice') { var c = (r.profile.choices || []).filter(function (x) { return x.key === String(r.value); })[0] || {}; return String((c.form_client || {}).label_es || c.label_es || c.label || ''); } else { return di_shown[i]; } })"),
      SET('di_say','di_say',spokenEachJS()),
      SET('di_say_es','di_say_es',spokenEachJS(true)),
      SET('di_build', 'di_choices', "readings.map(function (r, i) { var own = String(r.label + ' ' + r.label_es).toLowerCase().split(/\\s+/).filter(function (w) { return w.length > 3 && !readings.some(function (o, j) { return j !== i && String(o.label + ' ' + o.label_es).toLowerCase().split(/\\s+/).indexOf(w) > -1; }); }); var heard = di_say[i] === r.label ? [] : [di_say[i], di_say_es[i]]; var params = r.option === true || r.pii ? {} : { parameters: [{ name: r.name, type: 'string', description: 'The ' + r.label + ' (' + r.label_es + ') the reply states for itself, exactly as said, when it states one' }] }; var meaning = di_differ ? r.label + (di_shown[i] ? ' ' + di_shown[i] : '') : 'The caller means the ' + r.label + (r.label_es && r.label_es !== r.label ? ' (' + r.label_es + ')' : ''); return Object.assign(di_differ ? { key: 'r' + i, label: meaning, phrases: [di_keys[i], r.label, r.label_es].concat(heard), exact: true } : { key: 'r' + i, phrases: [di_keys[i], r.label, r.label_es].concat(heard).concat(own), exact: true }, {description: meaning}, params); })"),
      // Every choice here is EXACT: only a whole key, label or label word picks (owner 2026-12-17: tight lexical parser, else the
      // reply goes on; prod 12-16 17:11 CA130fbb "Monto de la cuenta, 50 50 215 dólares." at "¿50 es su monto o su subcuenta?" was
      // picked by "monto" inside the sentence and the $215 it named was dropped). Until 2026-12-17 the same-value choices matched anywhere.
      SET('di_said', 'di_value', "readings[0].pii ? '' : String(readings[0].value)"),
      // Options of ONE input (a phrase two choices share) are asked by name: "Do you mean A or B?". The value is a choice key, never words to say.
      SET('di_question', 'di_q', "(di_differ ? 'Do you mean ' + readings.map(function (r, i) { return 'your ' + di_say[i] + (di_named[i] ? ' (' + di_named[i] + ')' : ''); }).join(' or ') : readings.every(function (r) { return r.option === true; }) ? 'Do you mean ' + readings.map(function (r, i) { return di_say[i]; }).join(' or ') : (di_value ? 'Is ' + di_value + ' your ' : 'Is that your ') + readings.map(function (r, i) { return di_say[i]; }).join(' or your ')) + '? ' + readings.map(function (r, i) { return (cargo.voice ? 'Press ' + di_keys[i] + ' or say ' : (i ? String(cargo.verb || 'type') : String(cargo.verb || 'type').charAt(0).toUpperCase() + String(cargo.verb || 'type').slice(1)) + ' ') + di_say[i].toUpperCase(); }).join(', ') + '.'"),
      SET('di_question_es', 'di_q_es', "(di_differ ? '¿Se refiere a ' + readings.map(function (r, i) { return 'su ' + di_say_es[i] + (di_shown_es[i] ? ' (' + di_shown_es[i] + ')' : ''); }).join(' o a ') : readings.every(function (r) { return r.option === true; }) ? '¿Se refiere a ' + readings.map(function (r, i) { return di_say_es[i]; }).join(' o a ') : (di_value ? '¿' + di_value + ' es su ' : '¿Eso es su ') + readings.map(function (r, i) { return di_say_es[i]; }).join(' o su ')) + '? ' + readings.map(function (r, i) { return (cargo.voice ? 'Presione ' + di_keys[i] + ' o diga ' : (i ? String(cargo.verb_es || 'escriba') : String(cargo.verb_es || 'escriba').charAt(0).toUpperCase() + String(cargo.verb_es || 'escriba').slice(1)) + ' ') + di_say_es[i].toUpperCase(); }).join(', ') + '.'"),
      SET('di_owner','di_form','readings[0].form'),
      SET('di_must_complete','di_must','readings.some(function(r){return formMustComplete(cargo,r.form,r.name);})'),
      SET('di_counter','di_input',"'__ambiguity:'+readings.map(function(r){return r.form+':'+r.name;}).sort().join('|')"),
      SET('di_prompt','di_prompt',"formInputPrompt(cargo,di_form,di_input,{question:di_q,question_es:di_q_es},{},'en')"),
      SET('di_prompt_es','di_prompt_es',"formInputPrompt(cargo,di_form,di_input,{question:di_q,question_es:di_q_es},{},'es')"),
      SIDE('di_feedback_consumed','consumeFormFeedback(cargo,di_form,di_input)'),
      // different values: an unmatched reply is the reply ranker's (accept_other would hand it back unread)
      // Tight lexical, else the reply ranker over every choice, each with its own input to extract (owner 2026-12-17): a reply that
      // answers with a value ("Monto, 215 dólares.") is read with that value. Until 2026-12-17 one value read two ways had no ranker:
      // WHEN('di_ask_plain','!di_differ',FLOW('di_ask', 'ask-choice', 'call', { question: '{{di_prompt}}', question_es: '{{di_prompt_es}}', choices: '{{di_choices}}', accept_other: true, digits: { min: 1, max: 1 } })),
      SIDE('di_args_clear','(cargo.rankedArguments = null, true)'),
      FLOW('di_ask_values', 'ask-choice', 'call', { question: '{{di_prompt}}', question_es: '{{di_prompt_es}}', choices: '{{di_choices}}', digits: { min: 1, max: 1 }, rank: 'insist', rank_descriptions: true }),
      SIDE('di_answered','answerResetsFormReplays(cargo,di_form)'),
      SET('di_picked', 'di_pick', "/^r\\d+$/.test(String(cargo.choice || '')) ? [readings[Number(String(cargo.choice).slice(1))]] : null"),
      // The ranker's argument for the picked input is read by the form's own reader (readArgument, which grounds an amount in the
      // caller's words; owner 2026-12-17: amounts are the one value checked, and they are confirmed). None leaves the pick as it was.
      SET('di_argument', 'di_pick', "di_pick && cargo.rankedArguments ? (function (r) { var said = String(cargo.rankedArguments[r.name] === undefined || cargo.rankedArguments[r.name] === null ? '' : cargo.rankedArguments[r.name]).trim(); if (!said) { return di_pick; } else { var chain = formInputChain(cargo.forms, r.form, cargo), target = { form: r.form, name: r.name }, hit = enrichFormMatches(readArgument(said, cargo.choiceText, chain, target, said), chain, r.form, [r.name], r.name).hits.filter(function (h) { return h.form === r.form && h.name === r.name; })[0]; return hit ? [Object.assign({}, hit, { origin: 'rank_argument', argument: r.name })] : di_pick; } })(di_pick[0]) : di_pick"),
      SIDE('di_args_done','(cargo.rankedArguments = null, true)'),
      WHEN('di_understood','di_pick',SIDE('di_clear_misses','clearFormMisses(cargo,di_form,di_input)')),
      SET('di_word_count','di_words',"String(cargo.choiceText || '').split(/\\s+/).filter(function(w){return /[a-záéíóúüñ]/i.test(w);}).length"),
      WHEN('di_context','!di_pick && di_words >= 3 && !di_must',yieldDispatch('di_context_yield','di_form',"'ambiguity_not_resolved'")),
      WHEN('di_miss','!di_pick',SET('di_miss_count','di_misses','missFormInput(cargo,di_form,di_input)')),
      // The ranked ask has already asked again once (rank 'insist': its second miss returns no pick), so no pick means two misses:
      // the question is left at once unless the form must be completed (owner 2026-12-17; before, this worker asked again on top of it).
      // WHEN('di_exhausted','!di_pick && di_misses >= 2 && !di_must',yieldDispatch('di_misses_yield','di_form',"'ambiguity_misses_exhausted'")), // until 2026-12-17
      WHEN('di_exhausted','!di_pick && !di_must',yieldDispatch('di_misses_yield','di_form',"'ambiguity_misses_exhausted'")),
      WHEN('di_retry','!di_pick',FLOW('di_retry_question','disambiguate-input','replace',{readings:'{{readings}}',hits:[],remaining:'{{remaining}}'})),
      // The answer settles what the words are, so an input it rules out keeps nothing from them: a value it already holds that is this
      // same one is released before the pick is stored (owner 2026-12-21: a number held as the amount, then answered "sub account",
      // stayed the amount and was offered again). An input holding another value keeps it.
      WHEN('di_release','di_pick',SIDE('di_release_ruled_out',"(readings.forEach(function (r) { var f = cargo.forms[r.form], h = f && f.values ? f.values[r.name] : null; if ((r.form !== di_pick[0].form || r.name !== di_pick[0].name) && h !== undefined && h !== null && h !== '' && typeof h !== 'object' && (String(h) === String(r.value) || Number(h) === Number(r.value))) { resetFormInputs(cargo, r.form, [r.name]); } else { /* the pick, an open input, or another value */ } }), true)")),
      WHEN('di_store_pick', 'di_pick', FLOW('di_store_pick_flow', 'collect-input-accept', 'call', { hits: '{{di_pick}}' })),
      SET('di_remaining_first','di_next','Array.isArray(remaining) && remaining.length ? remaining[0] : []'),
      SET('di_remaining_rest','di_rest','Array.isArray(remaining) ? remaining.slice(1) : []'),
      WHEN('di_remaining','di_next.length > 0',FLOW('di_next_group','disambiguate-input','replace',{readings:'{{di_next}}',remaining:'{{di_rest}}'})),
   ],
};

// ── confirm-form: the exact confirmation of a finished form; a correction is matched against the form chain ───────
const confirmForm = {
   id: 'confirm-form', name: 'ConfirmForm', version: '1.1.0', scope: 'isolated',
   description: "Worker: ask a form's confirmation (YES / NO, keys 1 and 2; firm only when an action it authorizes is a payment; otherwise soft: YES is read as a soft confirmation's and offered to the reply ranker). A correction instead ('no, make it $40') is read against the form chain and stored, and the result is 'changed' so the form runs again; an answer with words it cannot read goes to the reply ranker (read-confirm-reply); an unclear one is asked again, and after four the give-up worker takes over. Result: cargo.formConfirm[form] = 'yes' | 'no' | 'changed'. Params: form, question(_es), exit_context(_es).",
   parameters: ['form', 'confirmation', 'question', 'question_es', 'exit_context', 'exit_context_es','phrases','words','interrupts','no_keys','clarifications','invites','rank_parameters'].map((n) => ({ name: n, type: ['phrases','words','interrupts','no_keys','clarifications','invites','rank_parameters'].includes(n)?'array':'string', description: n })).concat([{ name: 'action', type: 'string', description: "The declared name of what a firm confirmation authorizes (a performer action's label), for 'Exact confirmation is required for <action>.'" }, { name: 'action_es', type: 'string', description: 'action, in Spanish' }]).concat([{ name: 'named_fields', type: 'boolean', description: "true: an answer that names one of the form's inputs (its names) without a value re-asks only that input" }]),
   variables: vars({ confirmation: '', action: '', action_es: '', cf_clarify:null, named_fields: false, reply_context: '', rank_parameters: [], cf_must: false, cf_presets: FIELD_PRESETS, cf_chain: [], cf_m: null, cf_current:null, cf_result: '',cf_prompt:'',cf_prompt_es:'', cf_words: 0, cf_tries: 0, phrases:null, words:[], clarifications:[], no_keys:['2'], interrupts:[], invites:[], cf_choices:[], cf_event:'', cf_amount:false, cf_questions:[],cf_provides:null,cf_skip_gate:'' }),
   steps: [
      SIDE('cf_reset', "(cargo.formConfirm = cargo.formConfirm || {}, cargo.formConfirm[form] = '', cargo.confirmRanked = '', true)"),
      // YES matches only as the whole answer, firm or soft (as an input confirmation's): soft widens the words and offers the
      // ranker YES; the flow's own YES phrases inside a longer sentence ("quiero cancelar el club, no la cuenta") never confirm.
      SET('cf_choices','cf_choices',`[{key:'yes',phrases:['1'].concat(Array.isArray(phrases)?phrases:Array.isArray(words)?words:[]).concat(confirmation==='soft'?${JSON.stringify(ANSWER_WORDS.yes)}:[]),exact:true},{key:'no',phrases:(Array.isArray(no_keys)?no_keys:['2']).concat(${JSON.stringify(ANSWER_WORDS.no)}),exact:true}].concat((Array.isArray(interrupts)?interrupts:[]).map(function(event){return {key:'event:'+event.key,phrases:event.phrases ?? event.words,exact:event.exact!==false};}))`),
      SET('cf_initial_chain','cf_chain',CHAIN_JS),
      SET('cf_amount_context','cf_amount',"cf_chain.some(function(input){return input.profile && input.profile.kind==='amount';})"),
      SET('cf_prompt','cf_prompt',"formInputPrompt(cargo,form,'__confirm',{question:question,question_es:question_es},{},'en')"),
      SET('cf_prompt_es','cf_prompt_es',"formInputPrompt(cargo,form,'__confirm',{question:question,question_es:question_es},{},'es')"),
      SIDE('cf_feedback_consumed',"consumeFormFeedback(cargo,form,'__confirm')"),
      FLOW('cf_ask', 'ask-choice', 'call', { form_context:{form:'{{form}}',current:'__confirm'}, amount:'{{cf_amount}}', question: '{{cf_prompt}}', question_es: '{{cf_prompt_es}}', choices: '{{cf_choices}}', accept_other: true, reask_long: true, digits: { min: 1, max: 1 }, exit_context: '{{exit_context}}', exit_context_es: '{{exit_context_es}}' }),
      SIDE('cf_answered','answerResetsFormReplays(cargo,form)'),
      SET('cf_event','cf_event',"(Array.isArray(interrupts)?interrupts:[]).filter(function(event){return cargo.choice==='event:'+event.key;}).map(function(event){return event.flow;})[0] || ''"),
      WHEN('cf_interrupt','cf_event',FLOW('cf_event_flow','{{cf_event}}','reboot',{form:'{{form}}',event:'{{cargo.choice}}',text:'{{cargo.choiceText}}'})),
      SET('cf_build_chain', 'cf_chain', CHAIN_JS),
      // a correction wins over a NO said with it ('no, make it $40'); a YES is never a correction
      SET('cf_question_catalog','cf_questions','cargo.forms[form].questions || []'),
      SET('cf_provider_catalog','cf_provides','cargo.forms[form].providers'),
      SET('cf_gate_policy','cf_skip_gate',"!cf_provides || !cf_provides.gate || [].concat(cf_provides.gate.verified || []).every(function(p){return !!formPath({cargo:cargo},p);}) ? 'true' : ''"),
      SET('cf_current','cf_current',"cargo.forms[form].proposalPrompt ? {form:cargo.forms[form].parent,name:cargo.forms[form].proposalPrompt.input} : {form:form,name:'',invites:Array.isArray(invites)?invites:[],whole_reply:named_fields === true || named_fields === 'true',grouped:cargo.forms[form].data?.replyGroups || null}"),
      SET('cf_match', 'cf_m', "cargo.choice === 'yes' || cargo.choice === 'no' && pickChoice(cargo.choiceText, [{key:'no',phrases:Array.isArray(no_keys)?no_keys:['2'],exact:true}], false) === 'no' ? { hits: [], ambiguous: [], questions:[] } : readFormAnswer(cargo.choiceText, cf_chain, cf_current, '',cf_questions)"),
      SIDE('cf_acceptance_trace', "(cargo.formAcceptance = formAcceptanceTrace(cargo.formAcceptance, cf_m), true)"),
      SET('cf_enrich','cf_m',"(function(m){m.partial=m.partial||[];m.hits=m.hits.map(function(h){return Object.assign({},h,{silent:true});});return m;})(enrichFormMatches(cf_m, cf_chain, form))"),
      SET('cf_count_words', 'cf_words', "String(cargo.choiceText || '').split(/\\s+/).filter(function (w) { return /[a-záéíóúüñ]/i.test(w); }).length"),
      WHEN('cf_question_fields','cf_m.questions.length > 0 && cf_m.hits.length > 0',FLOW('cf_question_accept','collect-input-accept','call',{hits:'{{cf_m.hits}}'})),
      WHEN('cf_question_provide','cf_m.questions.length > 0',FLOW('cf_question_answer','provide-data','call',{form:'{{form}}',provides:'{{cf_provides}}',asked_keys:'{{cf_m.questions}}',no_menu:'true',no_gate:'{{cf_skip_gate}}'})),
      SET('cf_must_complete','cf_must',"formMustComplete(cargo,form,'__confirm')"),
      // input.confirm_out_of_order: a number that filled nothing; say how to mean it, then the question again. A try, without "sorry".
      SET('cf_clarify','cf_clarify',"cargo.choice !== 'yes' && !cf_m.questions.length && !cf_m.ambiguous.length && !cf_m.hits.length && Array.isArray(cf_m.clarify) && cf_m.clarify.length ? cf_m.clarify[0] : null"),
      WHEN('cf_clarify_say','cf_clarify',SAY('cf_clarify_line',"{{confirmOutOfOrderLine(cf_clarify,cf_clarify.value,'en',cargo.voice)}}","{{confirmOutOfOrderLine(cf_clarify,cf_clarify.value,'es',cargo.voice)}}")),
      { id: 'cf_route', type: 'CASE', branches: {
         'condition: cf_clarify': SET('cf_clarified','cf_result',"'unclear'"),
         'condition: cf_m.questions.length > 0': SET('cf_question_repeat','cf_result',"'changed'"),
         "condition: cargo.choice === 'yes'": SET('cf_answered', 'cf_result', "'yes'"),
         'condition: cf_m.ambiguous.length > 0': FLOW('cf_ambiguous', 'disambiguate-input', 'call', { readings: '{{cf_m.ambiguous}}', hits: '{{cf_m.hits}}', remaining:'{{cf_m.remaining}}' }),
         'condition: cf_m.hits.length > 0': FLOW('cf_accept', 'collect-input-accept', 'call', { hits: '{{cf_m.hits}}' }),
         "condition: cargo.choice === 'no'": SET('cf_declined', 'cf_result', "'no'"),
         "condition: Array.isArray(clarifications) && pickChoice(String(cargo.choiceText || '').replace(/[?¿]/g,''),[{key:'clarify',phrases:clarifications,exact:true}],false)==='clarify'": SET('cf_clarification','cf_result',"'clarification'"),
         'condition: cf_words > 0': FLOW('cf_elsewhere', 'read-confirm-reply', 'call', { form: '{{form}}', confirmation: '{{confirmation}}', question: '{{cf_prompt}}', question_es: '{{cf_prompt_es}}', named_fields: '{{named_fields}}', reply_context: '{{reply_context}}', rank_parameters: '{{rank_parameters}}', invites: '{{invites}}', partial: '{{cf_m.partial}}' }),
         default: SET('cf_unclear', 'cf_result', "'unclear'") } },
      // the ranker's reading of an unread answer: a decline is the NO; an answer that declines nothing is asked again
      // A firm confirmation's YES read by the ranker (owner 2026-12-21) is not the exact confirmation: it is said so, with the
      // declared name of what it authorizes, and the question is asked again (a try, without "sorry"). The outcome is recorded.
      WHEN('cf_soft_yes',"!cf_result && cargo.confirmRanked === 'soft_yes'",SAY('cf_soft_yes_line',"{{exactConfirmationLine(action,'en')}}","{{exactConfirmationLine(action_es || action,'es')}}")),
      SET('cf_ranked', 'cf_result', "cf_result ? cf_result : cargo.confirmRanked === 'yes' ? 'yes' : cargo.confirmRanked === 'no' ? 'no' : cargo.confirmRanked === 'none' || cargo.confirmRanked === 'soft_yes' ? 'unclear' : cargo.confirmRanked === 'concern' ? 'concern' : ''"),
      SET('cf_changed', 'cf_result', "cf_result ? cf_result : 'changed'"),
      // an unclear answer is asked again (the form runs again and reaches this question); the fourth miss gives up (owner 2026-11-12: two lost a payment)
      // a concern is answered and asked again: no attempt, and the misses so far stand
      SET('cf_tries_count', 'cf_tries', "cf_result === 'unclear' ? missFormInput(cargo,form,'__confirm') : cf_result === 'concern' ? 0 : (clearFormMisses(cargo,form,'__confirm'),0)"),
      WHEN('cf_first','cf_must && cf_result === \'unclear\' && cf_words > 0',SIDE('cf_first_line',"(cargo.forms[form].feedback['__confirm']='first',true)")),
      // out of attempts: the give-up worker (a person), never a silent DISPATCH that ends the request unanswered
      optionalIncomplete('cf_optional_exhausted','cf_tries >= 4 && !cf_must','form',"'confirmation_misses_exhausted'"),
      WHEN('cf_misses_stamp','cf_tries >= 4 && !cf_must',recoveryStamp('cf_failure_stamp','form',"'confirmation_misses_exhausted'")),
      WHEN('cf_misses_exhausted','cf_tries >= 4 && !cf_must',FLOW('cf_give_up','give-up','reboot',{ context: '{{exit_context}}', context_es: '{{exit_context_es}}' })),
      WHEN('cf_soft_yes_no_sorry',"cargo.confirmRanked === 'soft_yes'",SIDE('cf_soft_yes_feedback',"consumeFormFeedback(cargo,form,'__confirm')")),
      WHEN('cf_clarified_no_sorry','cf_clarify',SIDE('cf_clarified_feedback',"consumeFormFeedback(cargo,form,'__confirm')")),
      WHEN('cf_bind_revision', "cf_result === 'yes'", SIDE('cf_bind', 'confirmFormRevision(cargo, form)')),
      SIDE('cf_store', "(cargo.formConfirm[form] = cf_result === 'unclear' || cf_result === 'clarification' || cf_result === 'concern' ? 'changed' : cf_result, true)"),
      // What was said, for the flow (before_confirm may word the next question by it): 'yes' | 'no' | 'soft_yes' | 'changed'.
      SIDE('cf_outcome', "recordConfirmOutcome(cargo, form, '__confirm', cargo.confirmRanked === 'soft_yes' && cf_result === 'unclear' ? 'soft_yes' : cargo.formConfirm[form])"),
   ],
};

// ── proposed input: owned confirmation before canonical acceptance or callbacks ────────────────────────────
const confirmInputProposal=formFlow({id:'confirm-input-proposal',name:'ConfirmInputProposal',version:'1.0.0',description:'Confirm an owned validated input candidate; retain it on yield and authorize only normal input acceptance.',
   parameters:[{name:'input',type:'string',description:'Owning input awaiting proposal confirmation'}],extraVars:{input:'',proposal:null,proposal_readings:[]},inputs:[],
   before:[
      SET('proposal_refresh_readings','proposal_readings','formProposalReadings(cargo,parent_form,input,false)'),
      WHEN('proposal_refresh','proposal_readings.length > 0',FLOW('proposal_refresh_batch','collect-input-accept','call',{hits:'{{proposal_readings}}'})),
      SET('proposal_current','proposal','cargo.forms[parent_form] && cargo.forms[parent_form].inputProposals && cargo.forms[parent_form].inputProposals[input] || null'),
      WHEN('proposal_missing',"!proposal || !['pending','confirmed'].includes(proposal.status) || proposal.committed || retireStaleFormProposal(cargo,parent_form,input)",FLOW('proposal_missing_close','form-done','replace',{form:'{{form_instance}}'})),
      {...SIDE('proposal_bind','(bindFormProposal(cargo,parent_form,input,form_instance),true)'),requireTrue:true},
      SET('proposal_confirmation','form_confirmation','Object.assign({},proposal.descriptor)'),
   ],
   confirm:{question:'{{proposal.descriptor.question}}',question_es:'{{proposal.descriptor.question_es || proposal.descriptor.question}}',confirmation:"{{proposal.descriptor.confirmation || 'soft'}}"},
   after:[{...SIDE('proposal_confirmed',"decideFormProposal(cargo,parent_form,input,form_instance,'confirmed')"),requireTrue:true}],
   declined:[NOOP('proposal_declined_marker')],
});
const proposalDeclined={id:'confirm-input-proposal-declined',name:'ConfirmInputProposalDeclined',version:'1.0.0',scope:'isolated',description:'Reject an owned input proposal without accepting its candidate or handing incomplete data to its parent.',parameters:[{name:'form_instance',type:'string'}],variables:vars({owner:'',input:'',proposal:null}),steps:[
   SET('proposal_decline_owner','owner','cargo.forms[form_instance].parent'),
   SET('proposal_decline_input','input','cargo.forms[form_instance].proposalPrompt.input'),
   SET('proposal_decline_record','proposal','cargo.forms[owner].inputProposals[input]'),
   {...SIDE('proposal_decline_decision',"decideFormProposal(cargo,owner,input,form_instance,'declined')"),requireTrue:true},
   SIDE('proposal_decline_close','(closeFormInstance(cargo,form_instance,false),true)'),
   WHEN('proposal_decline_callback','proposal.descriptor.on_declined',FLOW('proposal_decline_invoke','{{proposal.descriptor.on_declined}}','call',{form:'{{owner}}',input:'{{input}}',value:'{{proposal.value}}',reading:'{{proposal.reading}}'})),
]};

// ── form-done: the result goes to the parent (or cargo.formResults); the form is cleared ─────────────────────────────
const formDone = {
   id: 'form-done', name: 'FormDone', version: '1.0.0', scope: 'isolated',
   description: "Worker: a finished form hands its values to its parent's result input (a sub-form) and to cargo.formResults[form], without pii values unless keep_pii, then clears cargo.forms[form]. With pii_only, only the form's pii values are cleared. Params: form, keep_pii, pii_only.",
   parameters: [{ name: 'form', type: 'string', description: 'The form id' }, { name: 'keep_pii', type: 'boolean', description: 'Keep pii values in the result (the next step uses them)' }, { name: 'pii_only', type: 'string', description: "'true': only clear the form's pii values (a declined confirmation); the form stays" }],
   steps: [
      SIDE('fd_pii_only', "(function (F) { var f = cargo.forms && cargo.forms[F]; if (f && typeof pii_only !== 'undefined' && pii_only === 'true') { (f.specs || []).forEach(function (i) { if (i.pii) { delete f.values[i.name]; } else { /* kept for a return */ } }); } else { /* the whole hand-on below */ } return true; })(form)"),
      WHEN('fd_only_pii', "typeof pii_only !== 'undefined' && pii_only === 'true'", END('fd_only_pii_end')),
      SIDE('fd_hand_on', '(closeFormInstance(cargo, form), true)'),
   ],
};

// ── validators (contract: { input, value } → cargo.inputCheck = { ok, value, message, message_es }) ────────────────
const validators = [
   // A number starting with 2, 4, 5 or 6 has 16 digits (owner 2026-12-23, 12-24): one keyed too long passes Luhn one time in ten and
   // fails at the gateway. American Express (3) has 15.
   { id: 'validate-card-number', name: 'ValidateCardNumber', version: '1.0.0', scope: 'isolated',
      description: 'Validator: a card number passes the Luhn check (validateCardNumber), and one starting with 2, 4, 5 or 6 has 16 digits; normalizes to its digits. Params: form, input, value, values, reading (it reads value).',
      parameters: [{ name: 'input', type: 'string', description: 'input name' }, { name: 'value', type: 'string', description: 'the reading' }],
      steps: [SIDE('vcn_check', "(cargo.inputCheck = /^[2456]/.test(String(value).replace(/\\D/g, '')) && String(value).replace(/\\D/g, '').length !== 16 ? { ok: false, message: 'I heard ' + String(value).replace(/\\D/g, '').length + ' digits; a card number has 16, or 15 for American Express.', message_es: 'Escuché ' + String(value).replace(/\\D/g, '').length + ' dígitos; el número de la tarjeta tiene 16, o 15 si es American Express.' } : validateCardNumber(value) ? { ok: true, value: String(value).replace(/\\D/g, '') } : { ok: false, message: \"That card number doesn't look right.\", message_es: 'Ese número de tarjeta no parece correcto.' }, true)")] },
   { id: 'validate-card-expiration', name: 'ValidateCardExpiration', version: '1.0.0', scope: 'isolated',
      description: 'Validator: month (a number or its English or Spanish name) and year, a real month, not expired (validateExpiration). Normalizes to MMYY. Params: form, input, value, values, reading (it reads value).',
      parameters: [{ name: 'input', type: 'string', description: 'input name' }, { name: 'value', type: 'string', description: 'the reading' }, { name: 'reading', type: 'object', description: 'the reading, with the answer as said (raw)' }],
      // A month named in the answer must be the month read (owner 2026-11-25; prod 2026-11-24 14:55: "Noviembre Año 230" was read as 02/30 from its digits).
      steps: [SIDE('vce_check', "(function (v, said) { var names = " + JSON.stringify(MONTH_NAMES.map(([n]) => n)) + "; var nums = " + JSON.stringify(MONTH_NAMES.map(([, k]) => k)) + "; var re = new RegExp('\\\\b(' + names.join('|') + ')\\\\b', 'i'); var w = re.exec(String(v)); if (w) { v = String(v).replace(w[0], ' ' + nums[names.indexOf(w[1].toLowerCase())] + ' '); } var m = /^(0?[1-9]|1[0-2])\\D*(?:20)?(\\d{2})$/.exec(String(v).replace(/\\s+/g, '').replace(/de/gi, '')) || /^(\\d{2})(\\d{2})$/.exec(String(v).replace(/\\D/g, '')) || /^(0[1-9])0(\\d{2})$/.exec(String(v).replace(/\\D/g, '')); var mm = m ? ('0' + m[1]).slice(-2) : ''; var yy = m ? m[2] : ''; var named = re.exec(String(said)); var agrees = !named || ('0' + nums[names.indexOf(named[1].toLowerCase())]).slice(-2) === mm; cargo.inputCheck = m && agrees && validateExpiration(mm, yy) ? { ok: true, value: mm + yy } : { ok: false, message: \"That expiration date doesn't look right.\", message_es: 'Esa fecha de vencimiento no parece correcta.' }; return true; })(value, reading && (reading.raw || reading.utterance) || '')")] },
   { id: 'validate-us-phone', name: 'ValidateUsPhone', version: '1.0.0', scope: 'isolated',
      description: 'Validator: a US or Canada phone number, 10 digits or 11 starting with 1 (validatePhone); normalizes to its 10 digits. The phone reader alone also takes an 11-13 digit international number. Params: form, input, value, values, reading (it reads value).',
      parameters: [{ name: 'input', type: 'string', description: 'input name' }, { name: 'value', type: 'string', description: 'the reading' }],
      steps: [SIDE('vup_check', "(function (d) { cargo.inputCheck = validatePhone(d) ? { ok: true, value: d.slice(-10) } : { ok: false, message: 'I heard ' + d.length + ' digits; a phone number has 10.', message_es: 'Escuché ' + d.length + ' dígitos; el número de teléfono tiene 10.' }; return true; })(String(value).replace(/\\D/g, ''))")] },
   // The card as a whole (owner 2026-11-17): a security code stored before the card number was known passed as 3 or 4 digits; the
   // completed card is checked again so a Visa never carries 4 (prod 2026-11-16: three charges declined). The code is asked again.
   { id: 'validate-credit-card', name: 'ValidateCreditCard', version: '1.0.0', scope: 'isolated',
      description: 'Form validator: the security code has the length of the card brand, 4 digits for American Express (34, 37) and 3 for every other brand. Params: form, values.',
      parameters: [{ name: 'form', type: 'string', description: 'form instance' }, { name: 'values', type: 'object', description: "the form's values" }],
      steps: [SIDE('vcf_check', "(function (v) { var pan = String(v && v.card_number || '').replace(/\\D/g, ''); var cvv = String(v && v.card_cvv || '').replace(/\\D/g, ''); var want = /^3[47]/.test(pan) ? 4 : 3; cargo.formCheck = !pan || !cvv || cvv.length === want ? { ok: true } : want === 4 ? { ok: false, invalid: [{ name: 'card_cvv' }], message: \"That security code doesn't look right. It is the 4 digits on the front of the card.\", message_es: 'Ese código de seguridad no parece correcto. Son los 4 dígitos al frente de la tarjeta.' } : { ok: false, invalid: [{ name: 'card_cvv' }], message: \"That security code doesn't look right. It is the 3 digits on the back of the card.\", message_es: 'Ese código de seguridad no parece correcto. Son los 3 dígitos al reverso de la tarjeta.' }; return true; })(values)")] },
   { id: 'validate-card-cvv', name: 'ValidateCardCvv', version: '1.0.0', scope: 'isolated',
      description: 'Validator: the security code has the length of its card brand, 4 digits for American Express (34, 37) and 3 for every other brand; with no card number yet, 3 or 4. Params: form, input, value, values, reading (it reads value and values.card_number).',
      parameters: [{ name: 'input', type: 'string', description: 'input name' }, { name: 'value', type: 'string', description: 'the reading' }, { name: 'values', type: 'object', description: "the form's values, for the card number" }],
      steps: [SIDE('vcc_check', "(function (v, n) { var d = String(v).replace(/\\D/g, ''); var pan = String(n || '').replace(/\\D/g, ''); var want = pan ? (/^3[47]/.test(pan) ? 4 : 3) : 0; var ok = want ? d.length === want : d.length === 3 || d.length === 4; cargo.inputCheck = ok ? { ok: true, value: d } : want === 4 ? { ok: false, message: \"That security code doesn't look right. It is the 4 digits on the front of the card.\", message_es: 'Ese código de seguridad no parece correcto. Son los 4 dígitos al frente de la tarjeta.' } : { ok: false, message: \"That security code doesn't look right. It is the 3 digits on the back of the card.\", message_es: 'Ese código de seguridad no parece correcto. Son los 3 dígitos al reverso de la tarjeta.' }; return true; })(value, typeof values !== 'undefined' && values ? values.card_number : '')")] },
];

// ── sub-forms ──────────────────────────────────────────────────────────────────────────────────
const subForms = [
   formFlow({ id: 'collect-address', name: 'CollectAddress', version: '1.0.0', process: 'Taking an address',
      description: "Sub-form: street address, city, state, ZIP, in any order. Result: the parent's result input (or cargo.formResults['collect-address']).",
      inputs: [{ name: 'street_address', field: 'street_address' }, { name: 'city', field: 'city', confirm_against:['state'] }, { name: 'state', field: 'state' }, { name: 'zip', field: 'zip' }],
      extraVars: { exit_context: 'your address', exit_context_es: 'su dirección' } }),
   formFlow({ id: 'collect-credit-card', name: 'CollectCreditCard', version: '1.0.0', first_task: 'enter your new card details', first_task_es: 'ingresar los datos de su tarjeta nueva',
      description: "Sub-form: card number, expiration, security code, billing ZIP, in any order. Result (with keep_pii for the charge step): the parent's result input.",
      inputs: [{ name: 'card_number', field: 'card_number' }, { name: 'card_expiration', field: 'card_expiration' }, { name: 'card_cvv', field: 'card_cvv' }, { name: 'card_zip', field: 'card_zip' }],
      validator: 'validate-credit-card',
      extraVars: { exit_context: 'your payment', exit_context_es: 'su pago' } }),
];
// collect-credit-card hands the card on WITH its pii (the charge needs it); the parent clears it after use.
subForms[1].steps[subForms[1].steps.length - 1].parameters.keep_pii = true;

// ── retrieval: provide-data, load-source, answer-facts (manifests.md §8) ───────────────────────────────────────────
const PATH_JS = "(function (p) { var o = { cargo: cargo }; String(p || '').split('.').forEach(function (k) { o = o === undefined || o === null ? undefined : o[k]; }); return o; })";
// Sentence templates (provider catalogs): {field} is a value of the fact (or {value} for a single one) formatted by the
// fact's `format` (one name, or one per field); {name} is the caller's name; {count} / {items} for a list. [optional part]
// is said only when every {placeholder} in it has a value; [first|second] says the first alternative whose placeholders
// all have values (the last one is the fallback). Formats: money, money_nonzero (a zero amount counts as no value), date,
// date_no_year, last4, digits (one by one on a call), text. A `say` may be an object keyed by the value's `state` field
// ({ all: …, some: …, none: … }) when the sentence itself changes with the data.
// Facts said together, each sentence once (2026-12-18: two facts whose templates open with the same sentence said it twice). Each fact's template stands alone, so a later fact's
// sentence already said by an earlier one is dropped; a fact with no repeat is kept exactly as rendered. Only a sentence of
// four words or more counts: a list's "1." or a short "Yes." is never a repeat.
const ONCE_JS = "function once(texts) { var said = {}; return texts.map(function (t) { var parts = String(t).replace(/([.!?])\\s+/g, '$1\\u0001').split('\\u0001'); var dropped = false; var keep = parts.filter(function (p) { var k = p.trim().toLowerCase(); if (!k) { return false; } else if (k.split(/\\s+/).length < 4) { return true; } else if (said[k]) { dropped = true; return false; } else { said[k] = true; return true; } }); return dropped ? keep.join(' ') : t; }).filter(function (t) { return String(t).trim() !== ''; }).join(' '); }";
const RENDER_JS = "function fmt1(v, f, lang) { if (v === undefined || v === null || v === '') { return ''; } else if (f === 'money') { return amountToSpeech(v, lang, !!cargo.voice); } else if (f === 'money_nonzero') { return Number(v) === 0 ? '' : amountToSpeech(v, lang, !!cargo.voice); } else if (f === 'date') { return dateToWords(v, lang, true); } else if (f === 'date_no_year') { return dateToWords(v, lang, false); } else if (f === 'last4') { return last4(v, !!cargo.voice); } else if (f === 'digits') { return cargo.voice ? String(v).split('').join(', ') : String(v); } else { return String(v); } } function fill(t, obj, fmts, lang, extra) { var one = function (seg) { var gone = false; var out = String(seg).replace(/\\{(\\w+)\\}/g, function (m, k) { var v = Object.prototype.hasOwnProperty.call(extra, k) ? String(extra[k] || '') : fmt1(obj !== null && typeof obj === 'object' ? obj[k] : (k === 'value' ? obj : undefined), fmts && typeof fmts === 'object' ? fmts[k] : fmts, lang); if (v === '') { gone = true; } else { /* filled */ } return v; }); return { out: out, gone: gone }; }; var t2 = String(t).replace(/\\[([^\\]]*)\\]/g, function (m, seg) { var alts = seg.split('|'); for (var i = 0; i < alts.length; i++) { var r = one(alts[i]); if (!r.gone || i === alts.length - 1) { return r.gone && alts.length === 1 ? '' : r.out; } else { /* try the next alternative */ } } return ''; }); return one(t2).out.replace(/[ \\t]+([.,;:])/g, '$1').replace(/[ \\t]{2,}/g, ' ').trim(); } function empty(v) { return v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0) || (v !== null && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).every(function (k) { return v[k] === undefined || v[k] === null || v[k] === ''; })); } function render(f, src, lang, name) { var es = lang === 'es'; var o = src; String(f.path).split('.').forEach(function (k) { o = o === undefined || o === null ? undefined : o[k]; }); var label = es ? (f.label_es || f.label) : f.label; var extra = { name: name, label: label }; if (empty(o)) { var miss = es ? (f.missing_es || f.missing) : f.missing; return miss ? fill(miss, {}, null, lang, extra) : (es ? 'No veo ' + label + ' en su ' + (provides.subject_es || provides.subject || 'cuenta') + '.' : (\"I don't see a \" + label + ' on your ' + (provides.subject || 'account') + '.')); } else if (f.format && typeof f.format === 'object' && f.format.type === 'list' && Array.isArray(o)) { var it = es ? (f.format.item_es || f.format.item) : f.format.item; extra.count = String(o.length); extra.items = o.map(function (x) { return fill(it, x, f.format.fields, lang, { name: name }); }).join(es ? (f.format.join_es || f.format.join || '; ') : (f.format.join || '; ')); var lt = o.length === 1 ? (es ? (f.say_one_es || f.say_one || f.say_es || f.say) : (f.say_one || f.say)) : (es ? (f.say_es || f.say) : f.say); return fill(lt || '{items}', o, null, lang, extra); } else { var t = es ? (f.say_es || f.say) : f.say; if (t && typeof t === 'object') { t = t[o && o.state] || t.default || ''; } else { /* one sentence */ } return fill(t || (es ? 'Su {label} es {value}.' : 'Your {label} is {value}.'), o, f.format, lang, extra); } }";
const NAME_JS = "(function (p) { var o = { cargo: cargo }; String(p || 'cargo.displayName').split('.').forEach(function (k) { o = o === undefined || o === null ? undefined : o[k]; }); var n = String(o || '').trim(); return n && n === n.toUpperCase() ? n.toLowerCase().replace(/(^|[\\s'-])([a-záéíóúñ])/g, function (m, a, c) { return a + c.toUpperCase(); }) : n; })(provides.name_path)";
/** Schedule deferred catalogs once authorized or once the existing task gate ends; each still enforces its own gate. */
export function takeReadyProviderRequests(cargo,form) {
   const current=cargo.forms && cargo.forms[form];
   const owner=current && cargo.forms[current.task];
   if(!owner || !owner.providerRequests || owner.providerGateActive)return [];
   const read=path=>String(path || '').split('.').reduce((value,key)=>value==null?undefined:value[key],{cargo});
   const ready=[],waiting=[];
   const gateActive=Object.keys(owner.activeGates || {}).length > 0;
   for(const request of owner.providerRequests){
      const paths=[].concat(request.provides.gate && request.provides.gate.verified || []);
      (!gateActive || paths.length && paths.every(path=>!!read(path))?ready:waiting).push(request);
   }
   if(waiting.length)owner.providerRequests=waiting;else delete owner.providerRequests;
   return ready;
}
/** Register private questions on their owning task while one provider gate is suspended. */
export function beginProviderRequest(cargo,form,provides,keys,gateParams) {
   const current=cargo.forms && cargo.forms[form];
   const owner=current && cargo.forms[current.task];
   if(!owner)return {owner:'',queued:false};
   const waiting=!!owner.providerRequests || Object.keys(owner.activeGates || {}).length > 0;
   const queue=owner.providerRequests || (owner.providerRequests=[]);
   if(!waiting)owner.providerGateActive=true;
   const catalog=JSON.stringify(provides);
   let request=queue.find(entry=>entry.catalog===catalog);
   if(!request){request={catalog,provides,keys:[],gate_params:gateParams};queue.push(request);}
   for(const key of keys)if(!request.keys.includes(key))request.keys.push(key);
   return {owner:owner.id,queued:waiting};
}
/** Consume once after the active gate returns; every deferred catalog still enforces its own gate. */
export function finishProviderRequest(cargo,owner,provides,keys) {
   const state=cargo.forms && cargo.forms[owner];
   const queue=state && state.providerRequests || [];
   if(state){delete state.providerRequests;delete state.providerGateActive;}
   const catalog=JSON.stringify(provides);
   const own=queue.find(entry=>entry.catalog===catalog);
   return {keys:own?own.keys:keys,remaining:queue.filter(entry=>entry.catalog!==catalog)};
}
const provideData = {
   id: 'provide-data', name: 'ProvideData', version: '1.1.0', scope: 'isolated',
   description: "Worker: answer a question about a provider catalog. Resolves `asked` (a fact or set key; empty = ask which), passes the catalog's gate for non-public facts (gate.flow, called with gate_params; then every path in gate.verified must be truthy), loads the source (load-source), says the facts (answer-facts). Params: provides, asked.",
   parameters: [{name:'form',type:'string',description:'Originating FORM instance for task-owned deferred questions'}, { name: 'provides', type: 'object', description: 'The provider catalog' }, { name: 'asked', type: 'string', description: 'Fact or set key' }, { name: 'reply', type: 'string', description: 'The words that started the provider, this turn: tells a question back from its own menu from a later one' }, {name:'asked_keys',type:'array',description:'Independent requested facts or sets'}, { name: 'no_menu', type: 'string', description: "'true': answer only (a question asked inside a form)" }, { name: 'gate_params', type: 'object', description: 'Identifiers the caller already gave, passed to the gate flow as gate_params' }, { name: 'no_gate', type: 'string', description: "'true': the caller is inside a task on the verified account; the gate flow is not run (the verified paths are still checked)" }],
   variables: vars({reply:'',pd_unanswered:false,form:'',pd_request:null,pd_deferred:null,pd_ready:[],asked_keys:[], no_gate: '', pd_close: false, pd_who: '', no_menu: '', gate_params: null, pd_keys: [], pd_menu: [], pd_mkeys: [], pd_q: '', pd_q_es: '', pd_gated: false, pd_ok: false }),
   steps: [
      WHEN('pd_no_catalog', "!provides || typeof provides !== 'object' || !Array.isArray(provides.facts)", END('pd_no_catalog_end', { outcome: 'unresolved', reason: 'provide_data_catalog',recovery:{version:1,mode:'none',reason:'provide_data_catalog'} })),
      SET('pd_resolve', 'pd_keys', "(function () { var requested=Array.isArray(asked_keys)&&asked_keys.length?asked_keys:[typeof asked!=='undefined'?String(asked||''):''];return requested.reduce(function(keys,a){var set=(provides.sets||[]).filter(function(x){return x.key===a;})[0];var facts=set?set.facts:provides.facts.some(function(f){return f.key===a;})?[a]:[];return keys.concat(facts.filter(function(key){return keys.indexOf(key)<0;}));},[]); })()"),
      // Back from its own menu with nothing it can answer: the ranker found no fact, or intent detection named a catch-all (unanswered.asked).
      SET('pd_unanswered_check', 'pd_unanswered', "(function () { var u = provides.menu && provides.menu.unanswered, m = cargo.providerAsked; delete cargo.providerAsked; var same = function (x) { return String(x == null ? '' : x).replace(/\\\\/g, '').trim(); }; return !!u && !!m && m.subject === String(provides.subject || '') && typeof reply !== 'undefined' && same(m.input) === same(reply) && (m.ranked === true || (u.asked || []).indexOf(typeof asked !== 'undefined' ? String(asked || '') : '') > -1); })()"),
      WHEN('pd_unanswered_go', 'pd_unanswered', FLOW('pd_unanswered_flow', 'provider-unanswered', 'replace', { provides: '{{provides}}' })),
      // Nothing specific asked: offer the sets and facts as a menu (keys 1..n, never 8; at most 7 options shown).
      SET('pd_menu_items', 'pd_menu', "(provides.sets || []).concat(provides.facts).slice(0, 7)"),
      SET('pd_menu_keys', 'pd_mkeys', `${KEYS_JS}(pd_menu.length)`),
      SET('pd_menu_q', 'pd_q', "'What would you like to know? ' + pd_menu.map(function (m, i) { return (cargo.voice ? 'Press ' + pd_mkeys[i] + ' or say ' : 'Say ') + String(m.label || m.key).toUpperCase(); }).join(', ') + '.'"),
      SET('pd_menu_q_es', 'pd_q_es', "'¿Qué le gustaría saber? ' + pd_menu.map(function (m, i) { return (cargo.voice ? 'Presione ' + pd_mkeys[i] + ' o diga ' : 'Diga ') + String(m.label_es || m.label || m.key).toUpperCase(); }).join(', ') + '.'"),
      WHEN('pd_ask_which', '!pd_keys.length', FLOW('pd_ask', 'ask-choice', 'call', { question: '{{pd_q}}', question_es: '{{pd_q_es}}', choices: '{{pd_menu_choices}}', digits: { min: 1, max: 1 }, rank: 'open' })),
      SET('pd_from_menu', 'pd_keys', "pd_keys.length ? pd_keys : (function (k) { var s = (provides.sets || []).filter(function (x) { return x.key === k; })[0]; return s ? s.facts.slice() : provides.facts.some(function (f) { return f.key === k; }) ? [k] : []; })(String(cargo.choice || ''))"),
      WHEN('pd_nothing', '!pd_keys.length', END('pd_nothing_end')),
      SET('pd_needs_gate', 'pd_gated', "!!provides.gate && pd_keys.some(function (k) { var f = provides.facts.filter(function (x) { return x.key === k; })[0]; return !f || f.public !== true; })"),
      // Suspend one private request per owning task. Further questions merge into its queue rather than nesting gates.
      SET('pd_request','pd_request',`pd_gated && no_gate !== 'true' ? (${beginProviderRequest.toString()})(cargo,form,provides,pd_keys,gate_params) : {owner:'',queued:false}`),
      WHEN('pd_queued','pd_request.queued',END('pd_deferred_end')),
      WHEN('pd_gate', "pd_gated && no_gate !== 'true'", FLOW('pd_gate_flow', '{{provides.gate.flow}}', 'call', { gate_params: '{{gate_params}}',parent_form:'{{pd_request.owner}}' })),
      SET('pd_deferred','pd_deferred',`(${finishProviderRequest.toString()})(cargo,pd_request.owner,provides,pd_keys)`),
      SET('pd_merged_keys','pd_keys','pd_deferred.keys'),
      SET('pd_gate_check', 'pd_ok', `!pd_gated || [].concat(provides.gate.verified).every(function (p) { return !!${PATH_JS}(p); })`),
      WHEN('pd_not_verified', '!pd_ok', END('pd_not_verified_end', { outcome: 'unresolved', reason: 'provide_data_not_verified',recovery:{version:1,mode:'none',reason:'provide_data_not_verified'} })),
      WHEN('pd_load', 'provides.source && provides.source.flow', FLOW('pd_load_flow', 'load-source', 'call', { source: '{{provides.source}}' })),
      // the asked facts answered: this flow achieved its objective (flows read it as $outcome; a later step may replace it)
      { ...FLOW('pd_answer', 'answer-facts', 'call', { provides: '{{provides}}', keys: '{{pd_keys}}' }), outcome: "{{pd_keys.length > 0 ? 'resolved' : ''}}", reason: 'fact_answered' },
      // an answered question starts the form's reply counts again, as an accepted answer does
      SIDE('pd_counts', '(form && cargo.forms && cargo.forms[form] ? delete cargo.forms[form].replyRepeats : true, true)'),
      WHEN('pd_deferred_more','pd_deferred.remaining.length > 0',FLOW('pd_answer_deferred','provide-queued-data','call',{form:'{{form}}',requests:'{{pd_deferred.remaining}}'})),
      SET('pd_ready','pd_ready',`(${takeReadyProviderRequests.toString()})(cargo,form)`),
      WHEN('pd_ready_more','pd_ready.length > 0',FLOW('pd_answer_ready','provide-queued-data','call',{form:'{{form}}',requests:'{{pd_ready}}'})),
      // a fact may close the exchange (`close: true`): 'Is there anything else…?' instead of the menu
      SET('pd_closing', 'pd_close', "no_menu !== 'true' && pd_keys.length > 0 && pd_keys.every(function (k) { var f = provides.facts.filter(function (x) { return x.key === k; })[0]; return !!f && f.close === true; })"),
      SET('pd_name', 'pd_who', NAME_JS),
      WHEN('pd_close_say', 'pd_close', { id: 'pd_anything_else', type: 'SAY', value: "{{anythingElse('en', pd_who)}}", value_es: "{{anythingElse('es', pd_who)}}" }),
      WHEN('pd_menu_after', "provides.menu && no_menu !== 'true' && !pd_close", FLOW('pd_menu_flow', 'provider-menu', 'call', { provides: '{{provides}}' })),
   ],
};
const provideQueuedData={
   id:'provide-queued-data',name:'ProvideQueuedData',version:'1.0.0',scope:'isolated',
   description:'Worker: answer the deduplicated private questions deferred during one owning task gate, checking each catalog before retrieval.',
   parameters:[{name:'form',type:'string'},{name:'requests',type:'array'}],
   variables:vars({requests:[],pqd_first:null,pqd_rest:[],pqd_verified:''}),
   steps:[SET('pqd_first','pqd_first','requests[0] || null'),WHEN('pqd_done','!pqd_first',END('pqd_end')),
      SET('pqd_rest','pqd_rest','requests.slice(1)'),
      SET('pqd_verified','pqd_verified',"!pqd_first.provides.gate || [].concat(pqd_first.provides.gate.verified || []).every(function(p){return !!formPath({cargo:cargo},p);}) ? 'true' : ''"),
      FLOW('pqd_answer','provide-data','call',{form:'{{form}}',provides:'{{pqd_first.provides}}',asked_keys:'{{pqd_first.keys}}',gate_params:'{{pqd_first.gate_params}}',no_menu:'true',no_gate:'{{pqd_verified}}'}),
      WHEN('pqd_more','pqd_rest.length > 0',FLOW('pqd_next','provide-queued-data','replace',{form:'{{form}}',requests:'{{pqd_rest}}'}))]
};
// the menu's choices, built where the expression can see pd_menu (FLOW parameters are paths only)
provideData.variables.pd_menu_choices = { type: 'array', value: [] };
provideData.steps.splice(provideData.steps.findIndex((s) => s.id === 'pd_menu_q'), 0,
   // SET('pd_menu_build', 'pd_menu_choices', "pd_menu.map(function (m, i) { return { key: m.key, phrases: [pd_mkeys[i], m.label || m.key, m.label_es || ''].filter(Boolean) }; })")); // until 2026-12-17
   // Exact (owner 2026-12-17: every matcher tight lexical, else the reply ranker, which this ask has, rank 'open'): a label word
   // inside a sentence no longer picks a fact; the ranker reads the sentence.
   SET('pd_menu_build', 'pd_menu_choices', "pd_menu.map(function (m, i) { return { key: m.key, phrases: [pd_mkeys[i], m.label || m.key, m.label_es || ''].filter(Boolean), exact: true }; })"));

// provider-menu: what next, after an answer — the catalog's actions, another fact, or done (owner MENU-1016 shape)

// The menu's own question came back to its provider and no fact answers it (owner 2026-11-02, prod-shaped "por qué subió mi saldo",
// which re-read the summary): say so, offer the action the catalog names (provides.menu.unanswered), and otherwise return to the menu.
const providerUnanswered = {
   id: 'provider-unanswered', name: 'ProviderUnanswered', version: '1.0.0', scope: 'isolated',
   description: "Worker: a question the provider has no fact for, sent back to it from its own menu: says provides.menu.unanswered.question(_es), followed by yesNoKeys (1 YES, 2 NO on a call; do not word the keys in the question), and offers that menu's choice unanswered.choice. YES runs it, NO returns to the menu, anything else is DISPATCHed. Param: provides.",
   parameters: [{ name: 'provides', type: 'object', description: 'The provider catalog' }],
   variables: vars({ pu_choice: null, pu_yes: false, pu_no: false, pu_flow: '', pu_q: '', pu_q_es: '' }),
   steps: [
      SET('pu_find', 'pu_choice', "(provides.menu.choices || []).filter(function (c) { return c.key === provides.menu.unanswered.choice; })[0] || null"),
      // the offer is a yes/no question: it names 1 for YES and 2 for NO on a call (owner 2026-11-14), built here because a FLOW
      // call's parameters interpolate values, not expressions
      SET('pu_question', 'pu_q', "String(provides.menu.unanswered.question || '') + ' ' + yesNoKeys('en', cargo)"),
      SET('pu_question_es', 'pu_q_es', "String(provides.menu.unanswered.question_es || provides.menu.unanswered.question || '') + ' ' + yesNoKeys('es', cargo)"),
      FLOW('pu_ask', 'ask-choice', 'call', { question: '{{pu_q}}', question_es: '{{pu_q_es}}', choices: [{ key: 'yes', phrases: ['1'] }, { key: 'no', phrases: ['2', 'no', 'no thanks', 'no thank you', 'not now', 'no gracias', 'ahora no'] }], accept_other: true, digits: { min: 1, max: 1 } }),
      SET('pu_read_yes', 'pu_yes', "String(cargo.choice) === 'yes' || isAnswer(cargo.choiceText, 'yes')"),
      SET('pu_read_no', 'pu_no', "!pu_yes && String(cargo.choice) === 'no'"),
      SET('pu_take', 'pu_flow', "pu_yes && pu_choice ? (function (c) { if (c.set) { Object.keys(c.set).forEach(function (k) { cargo[k] = c.set[k]; }); } else { /* nothing to set */ } return c.flow; })(pu_choice) : ''"),
      { id: 'pu_route', type: 'CASE', branches: {
         'condition: pu_flow': FLOW('pu_act', '{{pu_flow}}', 'replace'),
         'condition: pu_no': FLOW('pu_menu', 'provider-menu', 'replace', { provides: '{{provides}}' }),
         default: { id: 'pu_elsewhere', type: 'DISPATCH' } } },
   ],
};

const providerMeaning = choice => `provides.menu.rank_descriptions === true ? { rank_description: ${choice}.description } : {}`;
const providerMenu = {
   id: 'provider-menu', name: 'ProviderMenu', version: '1.2.0', scope: 'isolated',
   description: "Worker: after a provider answered, offer its menu (provides.menu: question(_voice)(_es) with {verb} / {name}; choices [{ key, phrases, flow, exact, set }]; done { phrases, say(_es) }). A fact or set named by its words is answered and the menu comes back (only when the phrase is the whole reply, unless menu.whole_phrases is false; a phrase inside a sentence goes to the reply ranker, whose no-pick is the host's); an action runs its flow (replace) after setting its `set` cargo fields; done says goodbye. Other phrases: DISPATCH. No phrases: asked once more, then 'anything else?'. Params: provides, retry.",
   parameters: [{ name: 'provides', type: 'object', description: 'The provider catalog' }, { name: 'retry', type: 'string', description: "'1' on the re-ask" }, { name: 'repeats', type: 'object', description: 'How often each class of reply was already answered by asking again' }, { name: 'lead', type: 'string', description: 'Said before the question asked again' }, { name: 'lead_es', type: 'string' }],
   variables: vars({ retry: '', repeats: {}, lead: '', lead_es: '', pm_stay: false, pm_class: '', pm_exit: null, pm_q: '', pm_q_es: '', pm_context: null, pm_choices: [], pm_key: '', pm_keys: [], pm_contained:false, pm_also: [], pm_args: {}, pm_close:false, pm_flow: '', pm_bye: '', pm_bye_es: '', pm_who: '', pm_sorry: '', pm_sorry_es: '' }),
   steps: [
      SET('pm_name', 'pm_who', NAME_JS),
      SET('pm_question', 'pm_q', `(function () { ${RENDER_JS} var m = provides.menu; var t = cargo.voice && m.question_voice ? m.question_voice : m.question; return (lead || (retry === '1' ? sorryNotCaught('en', cargo) : '')) + fill(t, {}, null, 'en', { name: pm_who, verb: cargo.verb || (cargo.voice ? 'say' : 'type') }); })()`),
      SET('pm_question_es', 'pm_q_es', `(function () { ${RENDER_JS} var m = provides.menu; var t = cargo.voice && (m.question_voice_es || m.question_voice) ? (m.question_voice_es || m.question_voice) : (m.question_es || m.question); return (lead_es || lead || (retry === '1' ? sorryNotCaught('es', cargo) : '')) + fill(t, {}, null, 'es', { name: pm_who, verb: cargo.verb_es || (cargo.voice ? 'diga' : 'escriba') }); })()`),
      SET('pm_build', 'pm_choices', `provides.facts.concat(provides.sets || []).filter(function (f) { return Array.isArray(f.phrases ?? f.words) && (f.phrases ?? f.words).length; }).map(function (f) { return Object.assign({ key: 'fact:' + f.key, phrases: f.phrases ?? f.words, fact: true }, f.description ? { label: provides.menu.rank_descriptions === true && f.label || f.description } : {}, ${providerMeaning('f')}); }).concat((provides.menu.choices || []).map(function (c) { return Object.assign({ key: 'act:' + c.key, phrases: c.phrases ?? c.words, exact: c.exact === true }, c.fact === true ? { fact: true } : {}, c.route ? { route: c.route } : {}, c.label ? { label: c.label } : {}, ${providerMeaning('c')}, c.read_arguments === true ? { parameters_of: c.flow } : {}); })).concat(provides.menu.done ? [Object.assign({ key: 'done', phrases: provides.menu.done.phrases ?? provides.menu.done.words, exact: true }, provides.menu.done.label ? { label: provides.menu.done.label } : {}, ${providerMeaning('provides.menu.done')})] : [])`),
      FLOW('pm_ask', 'ask-choice', 'call', { question: '{{pm_q}}', question_es: '{{pm_q_es}}', choices: '{{pm_choices}}', accept_other: true, digits: { min: 1, max: 1 }, exit_context: '{{provides.subject}}', exit_context_es: '{{provides.subject_es}}' }),
      // A declared terminal phrase (for example "no thanks") may also fit a shorter action
      // after courtesy stripping ("no"). Resolve only that overlap; fact ownership and the
      // existing reserved done fallback retain their normal behavior.
      SET('pm_take', 'pm_key', "(function(){var key=String(cargo.choice || '');if(key.indexOf('fact:')===0)return pickProviderQuestion(cargo.choiceText,pm_choices.filter(function(c){return c.key.indexOf('fact:')===0;}));if(key.indexOf('act:')===0 && provides.menu.done && pickChoice(cargo.choiceText,[{key:'terminal:done',phrases:provides.menu.done.phrases ?? provides.menu.done.words,exact:true}],true)==='terminal:done')return 'done';return key;})()"),
      // A fact phrase picks only as the whole reply, inside a sentence the ranker decides: the default since 2026-12-17 (owner: every
      // matcher tight lexical, else the reply ranker); a menu declaring whole_phrases: false keeps the phrase anywhere. Until 2026-12-17
      // only whole_phrases: true did: "provides.menu.whole_phrases === true && …"
      // A reply with words that no phrase picked goes to the ranker too (owner 2026-12-17: tight lexical, else the reply ranker with
      // every option); until 2026-12-17 it went straight to the host's intent detection.
      SET('pm_contained_check', 'pm_contained', "provides.menu.whole_phrases !== false && (pm_key === 'other' && /[a-záéíóúüñ]/i.test(String(cargo.choiceText || '')) || pm_key.indexOf('fact:') === 0 && pickChoice(cargo.choiceText, pm_choices.filter(function (c) { return c.key === pm_key; }).map(function (c) { return { key: c.key, phrases: c.phrases, exact: true }; }), false) !== pm_key)"),
      // Who asked: provide-data knows the reply came back from this menu (same words, this turn), and whether the ranker read a menu
      // phrase in it (a reply with no phrase the ranker read is not that: intent detection's fact is answered).
      SIDE('pm_mark_reply', "(provides.menu.unanswered ? cargo.providerAsked = { subject: String(provides.subject || ''), input: String(cargo.choiceText || ''), ranked: pm_contained && pm_key !== 'other' } : null, true)"),
      // A provider can speak the offer inside the answer. Only the ranker needs the question again.
      SET('pm_rank_context','pm_context',`(function(){var from=provides.menu.rank_question_from;var read=${PATH_JS};return {en:from && read(provides.source.result+'.'+from) || pm_q,es:from && read(provides.source.result+'.'+from+'_es') || pm_q_es};})()`),
      SET('pm_may_stay', 'pm_stay', `!!provides.about && (${CLASS_EXIT_JS})('unrelated', provides.exits, repeats, language).again`),
      WHEN('pm_rank', 'pm_contained', FLOW('pm_read_reply', 'read-provider-reply', 'call', { question: '{{pm_context.en}}', question_es: '{{pm_context.es}}', choices: '{{pm_choices}}', about: '{{provides.about}}', stay: '{{pm_stay}}' })),
      // The class of a reply that picked nothing, and the exit this catalog declares for it (provides.exits).
      SET('pm_ranked_class', 'pm_class', "pm_contained && provides.about ? String((cargo.providerReply || {}).class || ((cargo.providerReply || {}).stayed ? 'unrelated' : '')) : ''"),
      SET('pm_ranked_exit', 'pm_exit', `pm_class && pm_class !== 'acknowledged' ? (${CLASS_EXIT_JS})(pm_class, provides.exits, repeats, language) : null`),
      SET('pm_ranked_also', 'pm_also', "pm_contained ? ((cargo.providerReply || {}).also || []) : []"),
      SET('pm_ranked_key', 'pm_key', "pm_contained ? String((cargo.providerReply || {}).key || '') : pm_key"),
      // read_arguments: what the reply says for the flow the pick starts ("pay the past due", "pay 100 on the loan"), marked as extracted from the
      // caller's words and passed with them, as intent detection's are (owner 2026-12-27; prod 12-26: 'Pagar lo vencido' at the account menu opened the payment without them).
      SET('pm_ranked_args', 'pm_args', "(function (a) { return a ? Object.assign({}, a, { __extracted_arguments: Object.keys(a), userInput: String(cargo.choiceText || '') }) : {}; })(pm_contained ? (cargo.providerReply || {}).arguments : null)"),
      SIDE('pm_ranked_clear', '(delete cargo.providerReply,true)'),
      // Every fact the reply asks for, in one answer.
      SET('pm_fact_keys', 'pm_keys', "pm_key.indexOf('fact:') === 0 ? [pm_key].concat(pm_also.filter(function (a) { return String(a).indexOf('fact:') === 0; })).reduce(function (keys, full) { var k = String(full).slice(5); var s = (provides.sets || []).filter(function (x) { return x.key === k; })[0]; (s ? s.facts : [k]).forEach(function (fact) { if (keys.indexOf(fact) < 0) keys.push(fact); }); return keys; }, []) : []"),
      SET('pm_closing', 'pm_close', "pm_keys.length > 0 && pm_keys.every(function (key) { var fact = provides.facts.find(function (f) { return f.key === key; }); return !!fact && fact.close === true; })"),
      SET('pm_action_flow', 'pm_flow', "pm_key.indexOf('act:') === 0 ? (function (c) { if (c && c.set) { Object.keys(c.set).forEach(function (k) { cargo[k] = c.set[k]; }); } else { /* nothing to set */ } return c ? c.flow : ''; })((provides.menu.choices || []).filter(function (x) { return 'act:' + x.key === pm_key; })[0]) : ''"),
      SET('pm_goodbye', 'pm_bye', `(function () { ${RENDER_JS} var d = provides.menu.done || {}; return fill(d.say || 'Glad I could help. Have a great day[, {name}]!', {}, null, 'en', { name: pm_who }); })()`),
      SET('pm_goodbye_es', 'pm_bye_es', `(function () { ${RENDER_JS} var d = provides.menu.done || {}; return fill(d.say_es || d.say || 'Me alegra haber ayudado. ¡Que tenga un buen día[, {name}]!', {}, null, 'es', { name: pm_who }); })()`),
      SET('pm_sorry_en', 'pm_sorry', "\"Sorry, I didn't catch that. \" + anythingElse('en', pm_who)"),
      SET('pm_sorry_es_text', 'pm_sorry_es', "'Disculpe, no le entendí. ' + anythingElse('es', pm_who)"),
      { id: 'pm_route', type: 'CASE', branches: {
         'condition: pm_keys.length > 0': { ...FLOW('pm_answer', 'answer-facts', 'call', { provides: '{{provides}}', keys: '{{pm_keys}}' }), outcome: 'resolved', reason: 'fact_answered' },
         'condition: pm_flow': FLOW('pm_act', '{{pm_flow}}', 'replace', '{{pm_args}}'),
         "condition: pm_key === 'done'": { id: 'pm_done', type: 'SAY', value: '{{pm_bye}}', value_es: '{{pm_bye_es}}', outcome: 'resolved' },
         'condition: pm_exit && pm_exit.again': FLOW('pm_repeat', 'provider-menu', 'replace', { provides: '{{provides}}', repeats: '{{pm_exit.repeats}}', lead: '{{pm_exit.say}}', lead_es: '{{pm_exit.say_es}}' }),
         'condition: pm_exit && pm_exit.flow': FLOW('pm_exit_flow', '{{pm_exit.flow}}', 'replace'),
         // "Okay", "yes" after an answer picks and asks nothing: it was understood (prod 2027-01-01: "Está bien" was told "no le entendí").
         "condition: pm_class === 'acknowledged'": { id: 'pm_acknowledged', type: 'SAY', value: "{{anythingElse('en', pm_who)}}", value_es: "{{anythingElse('es', pm_who)}}", outcome: 'resolved', reason: 'acknowledged' },
         "condition: pm_class === 'unknown'": { id: 'pm_unknown', type: 'RETURN', value: "''", outcome: 'resolved', reason: 'question_for_host' },
         "condition: /[a-záéíóúüñ]/i.test(String(cargo.choiceText || ''))": { id: 'pm_elsewhere', type: 'DISPATCH' },
         "condition: retry !== '1'": FLOW('pm_reask', 'provider-menu', 'replace', { provides: '{{provides}}', retry: '1' }),
         default: { id: 'pm_give_back', type: 'SAY', value: '{{pm_sorry}}', value_es: '{{pm_sorry_es}}' } } },
      WHEN('pm_close_say', 'pm_close', {id:'pm_anything_else',type:'SAY',value:"{{anythingElse('en', pm_who)}}",value_es:"{{anythingElse('es', pm_who)}}"}),
      WHEN('pm_again', 'pm_keys.length > 0 && !pm_close', FLOW('pm_menu_again', 'provider-menu', 'replace', { provides: '{{provides}}' })),
   ],
};

const loadSource = {
   id: 'load-source', name: 'LoadSource', version: '1.0.0', scope: 'isolated',
   description: "Worker: load a provider's data when missing or stale (refresh: per_session | per_turn | max_age_ms) through the tenant's loader flow (source.flow), which writes source.result. Still missing after the loader: give-up (a service the caller needs failed). Param: source.",
   parameters: [{ name: 'source', type: 'object', description: '{ flow, result, refresh, max_age_ms }' }],
   variables: vars({ ls_stale: false, ls_have: false }),
   steps: [
      SET('ls_is_stale', 'ls_stale', 'sourceNeedsLoad(cargo, source)'),
      WHEN('ls_begin', 'ls_stale', SIDE('ls_clear_old', 'beginSourceRefresh(cargo, source)')),
      WHEN('ls_load', 'ls_stale', FLOW('ls_loader', '{{source.flow}}', 'call')),
      SET('ls_loaded', 'ls_have', 'ls_stale ? completeSourceRefresh(cargo, source) : true'),
      WHEN('ls_failed', '!ls_have', {...FLOW('ls_give_up', 'give-up', 'reboot', { context: 'your request', context_es: 'su solicitud' }),recovery:{version:1,mode:'none',reason:'source_unavailable'}}),
   ],
};

const answerFacts = {
   id: 'answer-facts', name: 'AnswerFacts', version: '1.0.0', scope: 'isolated',
   description: "Worker: say the facts `keys` of a provider catalog in one message, each from its path in the source result through its sentence template (say / say_es: {field} formatted by `format`, {name}, [optional part], [first|second]; a list: format { type: 'list', item, join }, {count}, {items}), per language and channel. A missing value says `missing` (never invented). A fact with its own `flow` is answered by that flow. Params: provides, keys.",
   parameters: [{ name: 'provides', type: 'object', description: 'The provider catalog' }, { name: 'keys', type: 'array', description: 'Fact keys to say' }],
   variables: vars({ af_inline: [], af_flows: [], af_text: '', af_text_es: '', af_first: null, af_rest: [], af_who: '' }),
   steps: [
      SET('af_split_inline', 'af_inline', "provides.facts.filter(function (f) { return keys.indexOf(f.key) > -1 && !f.flow; })"),
      SET('af_split_flows', 'af_flows', "provides.facts.filter(function (f) { return keys.indexOf(f.key) > -1 && !!f.flow; })"),
      SET('af_name', 'af_who', NAME_JS),
      SET('af_say_en', 'af_text', `(function () { ${RENDER_JS} ${ONCE_JS} var src = ${PATH_JS}((provides.source || {}).result) || {}; return once(af_inline.map(function (f) { return render(f, src, 'en', af_who); })); })()`),
      SET('af_say_es', 'af_text_es', `(function () { ${RENDER_JS} ${ONCE_JS} var src = ${PATH_JS}((provides.source || {}).result) || {}; return once(af_inline.map(function (f) { return render(f, src, 'es', af_who); })); })()`),
      WHEN('af_say', 'af_text', SAY('af_say_text', '{{af_text}}', '{{af_text_es}}')),
      SET('af_take_first', 'af_first', 'af_flows.length ? af_flows[0] : null'),
      SET('af_take_rest', 'af_rest', 'af_flows.slice(1).map(function (f) { return f.key; })'),
      WHEN('af_own_flow', 'af_first', FLOW('af_own_flow_call', '{{af_first.flow}}', 'call')),
      WHEN('af_more', 'af_rest.length > 0', FLOW('af_more_call', 'answer-facts', 'replace', { provides: '{{provides}}', keys: '{{af_rest}}' })),
   ],
};
const performAction = {
   id:'perform-action',name:'PerformAction',version:'1.0.0',scope:'isolated',
   description:'Worker: enforce form, gate and confirmation invariants; invoke a declared action once per prepared request and retain its explicit outcome.',
   parameters:[{name:'form',type:'string'},{name:'action',type:'object'},{name:'request',type:'object'},{name:'defer_receipt',type:'boolean'}],
   variables:vars({defer_receipt:false,pa_record:null,pa_run:false,pa_execute:false,pa_consult:false,pa_result:null,pa_claim:null,pa_completion:null}),
   steps:[
      WHEN('pa_gate','action.gate && action.gate.flow',FLOW('pa_gate_call','{{action.gate.flow}}','call',{gate_params:'{{request.gate_params}}'})),
      SET('pa_prepare','pa_record','prepareFormAction(cargo, form, action, request)'),
      SET('pa_begin','pa_run','beginFormAction(cargo, form, action, pa_record)'),
      SET('pa_consult','pa_consult',"pa_run === true || ['attempted','unknown'].indexOf(pa_record.status) >= 0"),
      WHEN('pa_claim_needed','pa_consult === true',{id:'pa_claim_tool',type:'CALL-TOOL',tool:'jsfe:action-claim',variable:'pa_claim',args:{record:'{{pa_record}}',action:'{{action}}'},onFail:SET('pa_claim_failed','pa_claim',"({status:'hold',outcome:{status:'unknown',reason:'journal_claim_failed'}})")}),
      WHEN('pa_receipt','pa_claim && pa_claim.receipt && pa_claim.receipt.key',SIDE('pa_durable_key','(cargo.forms[form].actions[action.action].durableKey = pa_claim.receipt.key, true)')),
      SET('pa_execute','pa_execute',"pa_run === true && pa_claim && pa_claim.status === 'execute'"),
      WHEN('pa_reset','pa_execute === true',SIDE('pa_clear_result','(cargo.actionOutcome = null, true)')),
      WHEN('pa_invoke','pa_execute === true',FLOW('pa_execute_flow','{{action.flow}}','call',{request:'{{pa_record.request}}',key:'{{pa_record.key}}'})),
      WHEN('pa_complete_needed','pa_execute === true',{id:'pa_complete_tool',type:'CALL-TOOL',tool:'jsfe:action-complete',variable:'pa_completion',args:{record:'{{pa_record}}',action:'{{action}}',outcome:'{{cargo.actionOutcome}}'},onFail:SET('pa_complete_failed','pa_completion',"({status:'unknown',outcome:{status:'unknown',reason:'journal_completion_failed'}})")}),
      SET('pa_finish','pa_result',"pa_run === true || pa_claim && pa_claim.status === 'replay' ? finishFormAction(cargo, form, action, pa_execute === true ? pa_completion && pa_completion.outcome : pa_claim && pa_claim.outcome) : (pa_record.result || { status: pa_record.status === 'attempted' || pa_record.status === 'unknown' ? 'unknown' : 'unconfirmed' })"),
      SIDE('pa_receipt_result', '(cargo.actionReceipt = (pa_execute === true ? pa_completion : pa_claim) && (pa_execute === true ? pa_completion : pa_claim).receipt || null, true)'),
      {id:'pa_applied',type:'SET',variable:'noop',requireTrue:true,value:'defer_receipt === true || consumeActionReceipt(cargo, cargo.actionReceipt)'},
      SIDE('pa_return','(cargo.actionResult = pa_result, true)'),
   ],
};
const sendTextAction={
   id:'send-text-action',name:'SendTextAction',version:'1.0.0',scope:'isolated',
   description:'Worker: send the explicitly prepared text through the platform transport; sent or unknown result, with no automatic resend.',
   parameters:[{name:'request',type:'object'},{name:'key',type:'string'}],
   steps:[
      WHEN('sta_invalid', '!readPhone(request.to)', SIDE('sta_rejected', "(cargo.actionOutcome = {status:'failed',reason:'invalid_destination'}, true)")),
      WHEN('sta_stop', '!readPhone(request.to)', END('sta_invalid_end')),
      SIDE('sta_destination',"(cargo.textTo = readPhone(request.to), cargo.textTo4 = last4(cargo.textTo, !!cargo.voice), true)"),
      FLOW('sta_send','send-text','call',{message:'{{request.message}}'}),
      SIDE('sta_outcome',"(cargo.actionOutcome = {status:cargo.textSent ? 'sent' : 'unknown'}, true)"),
   ],
};

const resumeForm={id:'resume-form',name:'ResumeForm',version:'1.0.0',scope:'isolated',description:'Resume an owned form instance with its validated progress and saved arguments.',
   parameters:[{name:'form',type:'string'}],variables:vars({target:'',parent:'',slot:''}),steps:[
      SET('resume_definition','target','cargo.forms[form].definition'),SET('resume_parent','parent',"cargo.forms[form].parent || ''"),SET('resume_slot','slot',"cargo.forms[form].result_input || ''"),
      FLOW('resume_owned_form','{{target}}','replace',{form_instance:'{{form}}',parent_form:'{{parent}}',result_input:'{{slot}}'})
   ]};
const LIBRARY_FLOWS = [providerUnanswered, readProviderReply, gateFormAnswer, readFormChoice, readConfirmReply, confirmInputProposal,proposalDeclined,resumeForm,performAction, sendTextAction, prepareInput, runForm, collectInput, validateBatch, requestCancelled, readFormResponse, collectContextualAnswer, accept, acceptedEffects, disambiguate, confirmForm, formDone, providerMenu, ...validators, ...subForms, provideData, provideQueuedData, loadSource, answerFacts];
const LIBRARY_CONTRACTS={
   'confirm-input-proposal':{role:'collector',requires:[INPUT_PROPOSALS_REQUIREMENT]},'confirm-input-proposal-declined':{role:'worker',requires:[INPUT_PROPOSALS_REQUIREMENT]},
   'resume-form':{role:'worker'},
   'perform-action':{role:'worker',tools:['jsfe:action-claim','jsfe:action-complete'],result:{path:'cargo.actionResult',type:'object'}},
   'send-text-action':{role:'worker',result:{path:'cargo.actionOutcome',type:'object'}},
   'prepare-input':{role:'worker'},'run-form':{role:'worker'},'collect-input':{role:'worker'},
   'request-cancelled':{role:'worker'},
   'read-form-response':{role:'worker',requires:[CONTEXTUAL_RESPONSES_REQUIREMENT]},
   'gate-form-answer':{role:'worker',requires:[CONTEXTUAL_RESPONSES_REQUIREMENT]},'read-form-choice':{role:'worker',requires:[CONTEXTUAL_RESPONSES_REQUIREMENT]},'read-provider-reply':{role:'worker',requires:[CONTEXTUAL_RESPONSES_REQUIREMENT]},'read-confirm-reply':{role:'worker',requires:[CONTEXTUAL_RESPONSES_REQUIREMENT]},
   'collect-contextual-answer':{role:'collector',requires:[CONTEXTUAL_RESPONSES_REQUIREMENT]},
   'validate-input-batch':{role:'worker',result:{path:'cargo.inputBatch',type:'object'}},
   'collect-input-accept':{role:'worker'},'input-accepted-effects':{role:'worker'},
   'disambiguate-input':{role:'worker'},'confirm-form':{role:'worker'},'form-done':{role:'worker'},
   'provider-menu':{role:'worker'},'provider-unanswered':{role:'worker'},'provide-data':{role:'worker'},'provide-queued-data':{role:'worker'},
   'load-source':{role:'worker'},'answer-facts':{role:'worker'},
   'validate-card-number':{role:'worker',result:{path:'cargo.inputCheck',type:'object'}},
   'validate-card-expiration':{role:'worker',result:{path:'cargo.inputCheck',type:'object'}},
   'validate-card-cvv':{role:'worker',result:{path:'cargo.inputCheck',type:'object'}},
   'validate-credit-card':{role:'worker',result:{path:'cargo.formCheck',type:'object'}},
   'validate-us-phone':{role:'worker',result:{path:'cargo.inputCheck',type:'object'}},
   'collect-address':{role:'collector'},'collect-credit-card':{role:'collector'}
};
export const FLOWS=LIBRARY_FLOWS.map(flow=>{
   if(flow.variables?.contract)return flow;
   const declaration=LIBRARY_CONTRACTS[flow.id];
   if(!declaration)throw new Error('Shared worker needs an explicit contract: '+flow.id);
   if((declaration.role==='collector')!==(flow.metadata?.formProtocol===2))throw new Error('Shared collector contract mismatch: '+flow.id);
   return {...flow,steps:contextualResponseRuntimeSteps(flow.id,proposalRuntimeSteps(flow.id,flow.steps,declaration.requires),declaration.requires),variables:{...flow.variables,contract:{type:'object',value:{version:1,summary:flow.description,
      parametersFrom:'parameters',...declaration,...(declaration.role==='collector'?{form:{inputs:'inputs'}}:{})}}}};
});
