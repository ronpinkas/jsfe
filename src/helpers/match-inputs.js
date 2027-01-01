/**
 * Which of a FORM's inputs an answer fills (APPROVED_FUNCTIONS matchInputs), for the system collect-input worker
 * (owner direction 2026-10-19, the FORM convention in the jsfe-flow-designer skill). A caller may answer out of order,
 * fill several inputs at once, or say something that fits two inputs; this reads the answer against every candidate
 * input's declared shape and says which, never guessing between two: an answer whose words fit two inputs is
 * returned as ambiguous, and the flow asks.
 *
 * Tenant-agnostic shape reading only (the same class as pickChoice / readIdentifier). Conversation behaviour stays in
 * the flows. Part of jsfe/helpers; imports only siblings.
 */
import { matchesChoice, answerCore } from './matches-choice.js';
import { pickChoice, amountInAnswer, isAmountAnswer, isReaderFiller, isDeferralInSentence, isAnswer, ANSWER_WORDS, CONFIRM_WORDS } from './answer.js';
import { readEmail, readPhone, readInternationalPhone, readIdentifier, emailSpans } from './contact.js';
import { readSpokenMoney, wordsMaySay, isNumberWord, plainWord } from './spoken-money.js';
import {readMoneyAmount,isPartialMoneyAnswer} from './money.js';
import { pickProviderQuestion } from './form-sources.js';
import { spokenDigitsText, wholeSpokenNumber, numberAlone } from './spoken-digits.js';
import { DIGIT_RUN, findNumbers, assignNumbers, NUMBER_KINDS, presetValid } from './numbers.js';
import { expirationDigits, validateExpiration } from './card-checks.js';

/**
 * This turn's acceptance decisions for the host to log, appended per match: fields filled out of order, in a compound
 * answer or as an invited input, and every refused reading, by form, field and rule. Field names and rules only, never
 * values: the answers include card numbers and codes. The host clears it at the start of a turn.
 */
export function formAcceptanceTrace(previous, matches) {
   const filled = (matches?.decisions || []).map((d) => ({ form: String(d.form).replace(/:\d+$/, ''), name: d.name, rule: d.rule }));
   const refused = (matches?.refused || []).map((r) => ({ form: String(r.form).replace(/:\d+$/, ''), name: r.name, rule: r.rule }));
   if (!filled.length && !refused.length) {
      return previous ?? null;
   } else {
      return { filled: [...(previous?.filled || []), ...filled], refused: [...(previous?.refused || []), ...refused] };
   }
}

/** The answer as said: a string (jsfe stores user input as given). */
function asText(answer) {
   return String(answer ?? '');
}

// DIGIT_RUN, the run of digits as said, lives with the number finder (numbers.js), so the rule is written once.
function digitRuns(raw) {
   return (raw.match(DIGIT_RUN) || []).map((r) => r.replace(/\D/g, ''));
}
// A pause speech-to-text writes between spoken groups (DIGIT_RUN joins across it).
const PAUSE = /,\s?|\.\s/;
// A choice reads its keys without the comma join: "1, 2" names two keys, not 12.
const CHOICE_RUN = /\d(?:[\s.-]?\d)*/g;

const DECIMAL_AMOUNT = /(?:[$€£]\s?)?\d+[.,]\d{2}(?!\d)/g;   // a written decimal amount, with its currency mark
const AMOUNT_SHAPED = /(?<!\d[\s.,-]?)\d{3}\s+\d{2}(?![\s.,-]?\d)/g;   // "119 19": dollars and cents as said (profile.refuse_amount_shape)
/** Where the answer says amount n: a written decimal by itself ("51 72.45" is not one spoken run), else its number spans. */
function amountSpans(raw, n) {
   const decimals = [...raw.matchAll(DECIMAL_AMOUNT)].filter((m) => Number(m[0].replace(/[^\d.,]/g, '').replace(',', '.')) === n).map((m) => [m.index, m.index + m[0].length]);
   return decimals.length ? decimals : numberSpans(raw, n, true);
}
/** The answer with its amount's own digits blanked (same length, so spans still index the original). */
function amountMasked(raw) {
   const spans = amountSpans(raw, amountInAnswer(raw));
   return spans.reduce((text, [a, b]) => text.slice(0, a) + ' '.repeat(b - a) + text.slice(b), raw);
}

/** Source intervals let different readers recognize the same evidence without agreeing on its type. */
function numberSpans(raw, value, amount = false) {
   // A field's number is located as its reader found it: DIGIT_RUN joins "31, 0 31". An unlocated number escaped every span rule.
   const runs = [...raw.matchAll(amount ? /\d(?:[\s.,-]?\d)*/g : DIGIT_RUN)];
   if (!amount) {
      const wanted = String(value).replace(/\D/g, '');
      return runs.filter(m => { const d = m[0].replace(/\D/g, ''); return d === wanted || d === '1' + wanted; })
         .map(m => [m.index, m.index + m[0].length]);
   }
   const spans = [];
   for (let i = 0; i < runs.length; i++) {
      for (let j = i; j < runs.length; j++) {
         const a = runs[i].index, b = runs[j].index + runs[j][0].length;
         // Include adjacent currency words for cents and dollars-and-cents readings.
         const tail = (raw.slice(b).match(/^\s*(?:cents?|centavos?|dollars?|d[oó]lares?|pesos?|bucks?)\b/i) || [''])[0];
         if (amountInAnswer(raw.slice(a, b) + tail) === Number(value)) { spans.push([a, b + tail.length]); break; }
      }
   }
   return spans.filter(([a,b]) => !spans.some(([c,d]) => c >= a && d <= b && (c > a || d < b)));
}
function choiceSpans(raw, words) {
   const tokens = [...raw.matchAll(/[\p{L}\p{N}*#]+/gu)];
   const spans = [];
   for (const word of words) {
      const n = (String(word).match(/[\p{L}\p{N}*#]+/gu) || []).length;
      for (let i = 0; n && i + n <= tokens.length; i++) {
         const a = tokens[i].index, b = tokens[i+n-1].index + tokens[i+n-1][0].length;
         if (matchesChoice(raw.slice(a,b), [word])) spans.push([a,b]);
      }
   }
   return spans;
}
/** Remove independently spent evidence while leaving the original narrative value intact. */
function unclaimedSpans(raw, readings) {
   let spans = [[0, raw.length]];
   for (const [start, end] of readings.flatMap(reading => reading.spans || [])) {
      spans = spans.flatMap(([a, b]) => end <= a || start >= b ? [[a, b]] : [[a, Math.max(a, start)], [Math.min(b, end), b]].filter(([a, b]) => b > a));
   }
   return spans;
}

/** A field's own words, which an answer may say around its value: its name, names, labels, template words and confirm word. */
function inputWords(field) {
   const said = [String(field.name || '').replace(/_/g, ' '), ...(field.names || []), field.label, field.label_es, ...(field.profile?.template_words || []), field.confirm_out_of_order?.word, field.confirm_out_of_order?.word_es].filter(Boolean);
   return said.flatMap((s) => String(s).split(/\s+/));
}

/**
 * One input's reading of the answer: { value, evidence } or null. `evidence` is what the answer spent on it (digits
 * or words), so two inputs that claim the same part of the answer are told apart from a compound answer.
 */
export function readInputProfile(profile, answer, isCurrent = true) {
   const raw = asText(answer);
   // A field may declare a narrower signature for out-of-order reading: the payment card takes a bare
   // last four when asked, but out of order only a card word or "ending in 4242".
   if (!isCurrent && profile && profile.out_of_order && typeof profile.out_of_order === 'object') {
      const { out_of_order, ...asked } = profile;
      return readInputProfile({ ...asked, ...out_of_order }, answer, isCurrent);
   } else {
      // asked, or no out-of-order signature
   }
   const kind = profile && profile.kind;
   if (kind === 'choice') {
      // An amount's own digits are the amount's: a number beside it ("51:72.45", sub account 51 and $72.45) is still a choice.
      const free=isAmountAnswer(raw)?amountMasked(raw):raw;
      // A declared number of three or more digits said in pieces is that number ("6, 5, 4, 6"); "1, 2" stays two keys.
      const whole=wholeSpokenNumber(free),pieces=whole!==free&&whole.length>=3?whole:'';
      const runs=[...(free.match(CHOICE_RUN) || []).map((r) => r.replace(/\D/g, '')),...(pieces?[pieces]:[])],joined=pieces?` ${pieces} `:free.replace(CHOICE_RUN,run=>' '+run.replace(/\D/g,'')+' ');
      const choices = (Array.isArray(profile.choices) ? profile.choices : []).filter(c=>isCurrent||c.current_only!==true).map(c=>({...c,
         numericWords:(c.phrases ?? c.words ?? []).filter(word=>/^\d{2,}$/.test(String(word).trim())),
         phrases:(c.phrases??c.words??[]).concat(isCurrent ? c.keys || [] : []).filter(word=>!(free!==raw&&/^\d+$/.test(String(word).trim())&&!runs.includes(String(word).trim()))&&(isCurrent||profile.numeric_values===true||!/^[\d*#]$/.test(String(word).trim())))}));
      // Semantic numeric values may arrive in ASR groups ("95 52"), unlike menu keys.
      // Keep choice policy in pickChoice and source evidence in the original utterance.
      const numericSpans=c=>{
         const words=c.numericWords.filter(word=>runs.includes(String(word).trim()));
         if(!words.length||pickChoice(joined,[{...c,phrases:words}],false)!==c.key)return [];
         return words.flatMap(word=>numberSpans(free,String(word).trim()).filter(([a,b])=>free.slice(a,b).replace(/\D/g,'')===String(word).trim()));
      };
      // An `exact` choice of a whole_phrases field that declares template_words is its phrase inside that template too
      // ("Quiero pagar el monto vencido"; owner 2026-12-21): the phrase, connecting words, courtesy and the template words are the
      // whole answer. A question, a number, or any other word (a negation, "ya pagué") leaves it to the reply ranker. A key or a
      // YES word stays the whole answer alone.
      const templated = c => {
         if (c.exact !== true || profile.whole_phrases !== true || !(profile.template_words || []).length || /[?¿\d]/.test(raw)) return false; else { /* read the phrase */ }
         return (c.phrases ?? []).filter(w => /\p{L}/u.test(w) && !isAnswer(w,'yes') && matchesChoice(raw,[w])).some(w => choiceSpans(raw,[w]).some(([a,b]) => isReaderFiller(raw.slice(0,a)+' '+raw.slice(b), profile.template_words)));
      };
      const base = pickChoice(raw, choices, false);
      const negative = c => ['no','decline','done','cancel'].includes(c.key) || c.negative === true;
      const picked = choices.find(c => c.key === base);
      const pool = picked && negative(picked) ? [picked] : choices.filter(c => !negative(c));
      let readings = pool.filter(c => pickChoice(raw, [c], false) === c.key || numericSpans(c).length || templated(c)).map(c => {
         const words = (c.phrases ?? c.words ?? []).filter(w => matchesChoice(raw,[w]));
         const spans = [...choiceSpans(raw,words),...numericSpans(c)].filter((span,index,all)=>all.findIndex(other=>other[0]===span[0]&&other[1]===span[1])===index);
         return { value:c.key, ...(spans.length?{}:{unlocated:true}), ...(isCurrent && (c.keys || []).length && !isAmountAnswer(raw) && pickChoice(raw,[{key:c.key,phrases:c.keys,exact:true}],false)===c.key ? {keypad:true} : {}), spans:spans.length?spans:[[0,raw.length]], option_label:c.label || (c.phrases ?? c.words ?? []).find(w=>!/^\d+$/.test(w)) || c.key, option_label_es:c.label_es || c.label || (c.phrases ?? c.words ?? []).find(w=>!/^\d+$/.test(w)) || c.key };
      });
      // A more specific declared phrase can cover a shorter phrase of the same field's other option.
      readings = readings.filter(r => !readings.some(other => other !== r && r.spans.every(([a,b]) => other.spans.some(([c,d]) => c <= a && d >= b && (c<a || d>b)))));
      if (readings.length > 1) return { alternatives:readings };
      if (readings.length === 1) { const { option_label,option_label_es,...one } = readings[0]; return one; }
      // other_needs_letter: a name, so a number that is no offered choice is not an answer ("15" at a city list).
      if(profile.other_needs_letter===true&&!/\p{L}/u.test(raw))return null;
      // other_needs_digit: a number (an account number), so a word that is no offered choice is not an answer: the reply
      // ranker reads it against the choices ("Omitr" at OMITIR; owner 2026-11-18).
      if(profile.other_needs_digit===true&&!/\d/.test(raw))return null;
      return isCurrent&&profile.accept_other===true&&raw.trim()?{value:raw.trim(),open:true,...(profile.narrative===true?{fallback:true}:{}),spans:[[0,raw.length]]}:null;
   } else if (kind === 'amount') {
      const money=profile.money;
      if(isPartialMoneyAnswer(raw))return {value:raw,incompleteMoney:true,spans:[[0,raw.length]],evidence:['partial-money']};
      const read=money?text=>readMoneyAmount(text,money):amountInAnswer;
      // A number said in pieces is the same number; the rules decide as for that number.
      const whole = wholeSpokenNumber(raw);
      const spelled = whole !== raw;
      const text = spelled ? whole : raw.replace(/^\s*\d(?:(?:\s+|,\s*|-|\.\s+)\d)+(?=\s*(?:dollars?|d[oó]lar(?:es)?|bucks?)\b)/i, (digits) => digits.replace(/\D/g, ''));
      const n = (profile.marked === 'out_of_order' ? !isCurrent : profile.marked) ? (isAmountAnswer(text) ? read(text) : NaN) : read(text);
      const inRange = !isNaN(n) && (profile.min === undefined || n >= Number(profile.min)) && (profile.max === undefined || n <= Number(profile.max));
      if (inRange) {
         // the digits it was read from: the runs that start with its whole-dollar part ("82.50" said as "82 50" → 8250)
         const runs = digitRuns(raw).filter((d) => d.indexOf(String(Math.trunc(n))) === 0);
         return { value: String(n), spans: [...(spelled ? [[raw.search(/\d/), raw.search(/\d[^\d]*$/) + 1]] : amountSpans(raw, n)),...(money?.cardinals?readSpokenMoney(raw).filter(reading=>reading.value===n).map(reading=>[reading.start,reading.end]):[])], evidence: runs.length ? runs.map((d) => `d:${d}`) : ['amount'] };
      } else {
         return null;
      }
   } else if (kind === 'email') {
      const e = readEmail(raw, {literal:profile.literal===true});
      if (e) {
         return { value: e, spans: emailSpans(raw, e), evidence: [`e:${e}`] };
      } else {
         return null;
      }
   } else if (kind === 'phone') {
      const p = readPhone(raw) || readInternationalPhone(raw);
      if (p) {
         return { value: p, spans: numberSpans(raw, p), evidence: [`d:${String(p).replace(/\D/g, '')}`] };
      } else {
         return null;
      }
   } else if (kind === 'identifier') {
      const id = readIdentifier(raw, profile.pattern || '');
      if (id && id.kind === 'account') {
         return { value: id.value, spans: numberSpans(raw, id.value), evidence: [`d:${id.value}`] };
      } else {
         return null;
      }
   } else if (kind === 'digits') {
      const min = Number(profile.min || 1);
      const max = Number(profile.max || min);
      // Out of order a decimal amount ("72.45", "287,15") is never this field's digits.
      let source = isCurrent ? raw : raw.replace(DECIMAL_AMOUNT, (m) => ' '.repeat(m.length));
      // profile.refuse_amount_shape: out of order, three digits then two ("119 19") read as dollars and cents as readily as
      // one number, so they are not this field's digits (owner 2026-11-11: prod "119 19." at a save-card question replaced the
      // billing ZIP with 11919 and the charge failed AVS). At its own question the field was asked for: it reads.
      if (profile.refuse_amount_shape === true && !isCurrent) { source = source.replace(AMOUNT_SHAPED, (m) => ' '.repeat(m.length)); } else { /* every run reads */ }
      let fits = [...new Set(digitRuns(source).filter((d) => d.length >= min && d.length <= max))];
      // At its own question, an answer of digits and separators alone is one number when its length fits ("4111, 1111,
      // 1111, 1111": a card read in groups of four).
      const whole = numberAlone(source);
      if (!fits.length && isCurrent && whole && whole.length >= min && whole.length <= max) { fits = [whole]; } else { /* read by runs */ }
      if (fits.length === 1) {
         return { value: fits[0], spans: numberSpans(raw, fits[0]), evidence: [`d:${fits[0]}`] };
      } else {
         return null;   // none, or two different numbers of that length: not this input's answer by shape alone
      }
   } else if (kind === 'pattern') {
      // The pattern reads the answer without punctuation at its edges, as speech-to-text adds it ("3 noches.", "¿3 noches?");
      // profile.raw_answer: true reads the answer as given (free text whose value is the caller's whole sentence).
      // spoken_digits: the pattern reads a number said in pieces as one number ("5 0 9 Lazy Lane", "apt 2 0 4").
      const core = profile.raw_answer === true ? { text: raw, start: 0 } : answerCore(raw);
      const spoken = (text) => (profile.spoken_digits ? spokenDigitsText(text, profile.spoken_digits) : { text, at: (i) => i });
      const inner = spoken(core.text);
      const said = { text: inner.text, at: (i) => core.start + inner.at(i) };
      let m = null;
      try {
         m = new RegExp(profile.regex, profile.flags || 'i').exec(said.text);
      } catch {
         m = null;   // an invalid pattern in a spec reads nothing
      }
      if (m) {
         const v = m[profile.group || 0] || m[0];
         const start = m.index + m[0].indexOf(v);
         return { value: v, spans: [[said.at(start), said.at(start + v.length - 1) + 1]], evidence: [`p:${String(v).toLowerCase()}`] };
      } else if (isCurrent && profile.spoken_digits === 'house_number' && /^\d{1,6}\s+\p{L}/u.test(said.text)) {
         // At its own question a house number then a word is this street line, with or without a street type ("15150
         // Magnolia"), never a ZIP code said out of order (owner 2026-12-01; prod 2026-12-01 CAd21f1af). Out of order the
         // pattern alone reads a street.
         return { value: said.text.trim(), open: true, spans: [[core.start, core.start + core.text.length]], evidence: ['house_number_line'] };
      } else {
         // accept_other keeps the answer as given, as before
         return isCurrent&&profile.accept_other===true&&raw.trim()?{value:spoken(raw).text.trim(),open:true,fallback:true,spans:[[0,raw.length]]}:null;
      }
   } else if (kind === 'text') {
      const t = raw.trim();
      if (isCurrent && t) {
         return { value: t, open: true, fallback: true, spans: [[0,raw.length]], evidence: ['text'] };
      } else {
         return null;   // free text fills only the input that was asked, or every answer would fit it
      }
   } else {
      return null;   // an unknown kind (e.g. 'date' before its reader exists) reads nothing
   }
}

/**
 * candidates: [{ form, name, profile, value?, confirm_against? }] — the inputs of the form chain that apply now (`when`
 * holds): the current form's first, then its parent's, and so on up. `value` is what is already stored for it.
 * current: { form, name } of the input that was asked, or { form, names } when the asked input is one of several
 * (an any_of group: phone, email or account number); every member counts as the current input. choiceKey: the key
 * ask-choice picked from the current input's own choices, if any.
 *
 * Readings that claim DIFFERENT parts of the answer are all taken (a compound answer fills several inputs). Readings
 * that claim the SAME part are settled by scope (owner decision 2026-10-19, A):
 *   1. the current input takes it;
 *   2. else the one input of the current form that fits takes it, and parent forms are not considered;
 *   3. else the same test one form up, and so on;
 *   4. two inputs at the nearest form that fits are ambiguous: asked, never ranked.
 * Exception: a number that fits two inputs out of order is asked about wherever they are (owner 2026-11-02).
 * Exception: an input that declares `confirm_against: [names]` is asked about together with those inputs whenever both
 * fit the same words, wherever scope would have put it ('62' at the payment offer: $62 or sub-account 62, prod
 * 2026-10-19 07:38).
 *
 * Returns { hits, ambiguous }:
 *   hits      — what the answer fills, each { form, name, value, known } (`known`: equals the stored value);
 *   ambiguous — the readings to ask about (the first such group), or empty.
 */
/** Explicit information questions are a separate answer kind, so their topic is not accepted as a field value.
 * A question clause is consumed as a question; independently separated clauses remain available for collection. */
// confirm_out_of_order's word, in either language, said in the answer.
export function saysConfirmWord(answer, spec) {
   return [spec?.word, spec?.word_es].some((word) => word && matchesChoice(String(answer ?? ''), [String(word).toLowerCase()]));
}

// confirm_out_of_order's line: {value} the number (digit by digit on a call, unless spec.say_digits is false: an amount is
// said as a number), {word} its word.
export function confirmOutOfOrderLine(spec, value, language, voice) {
   const es = language === 'es';
   const line = String((es && spec?.message_es) || spec?.message || '');
   const word = String((es && spec?.word_es) || spec?.word || '');
   const said = spec?.say_digits === false ? String(value ?? '').replace(/\.0+$/, '') : String(value ?? '').split('').join(voice ? ' ' : '');
   const own = line.replace('{value}', said).replace('{word}', word);
   // The same number may name several fields ("1234": an expiration or a security code): each one's line is said (owner 2026-11-17).
   return [own, ...(Array.isArray(spec?.also) ? spec.also.map((other) => confirmOutOfOrderLine({ ...other, also: undefined }, other.value, language, voice)) : [])].filter(Boolean).join(' ');
}

// A declinable input's "there is none" (docs/copilot-reference.md: declinable): the whole answer says the caller has no
// value for the field asked, in English or Spanish. An answer with a digit is never one ("no, 4B" names a unit), and
// neither is a longer sentence: those reach the field's reader, then the reply ranker, which is offered "none".
const NO_VALUE = new RegExp('^(?:' + [
   'no', 'nope', 'none', 'nothing', 'n/?a', 'not applicable', 'does ?n[o\u2019\']?t apply', 'not any', 'there is none', 'there are none', 'i have none',
   "there (?:is|are|'s|is not|isn't|are not|aren't) (?:no|not? (?:one|any))(?: \\p{L}+){0,3}",
   "(?:i|we) (?:do not|don't|dont|do ?n\u2019t) have(?: (?:one|any|it))?(?: (?:a|an|any|the))?(?: \\p{L}+){0,3}",
   "no (?:\\p{L}+)(?: \\p{L}+)?",
   'ningun[oa]?', 'nada', 'no aplica', 'sin (?:\\p{L}+)(?: \\p{L}+)?', 'no (?:tengo|hay|tiene|tenemos)(?: (?:ninguno|ninguna|uno|una))?(?: \\p{L}+){0,3}',
].join('|') + ')$', 'iu');
export function saysNoValue(answer) {
   const text = String(answer ?? '').trim().toLowerCase().replace(/[.!¡¿?,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
   return !!text && !/\d/.test(text) && NO_VALUE.test(text);
}

/**
 * Where the caller said amount n (owner 2026-11-18: an amount's digits come only from the caller's own words; a model may
 * choose WHICH number is the amount, never supply one). The span of the caller's answer that says n as a whole number: every
 * digit run it touches lies entirely inside it (DIGIT_RUN joins "43, 4, 97" into one number, so "43" is a piece of it), with
 * the money word beside it. A model that added cents the caller did not say ("1.00" for "1", "157.95" for "157") is
 * grounded on the number said, and the field's own rules decide it. Null when the answer does not say it: the model's
 * value is not taken. Prod 2026-11-17 CA3a7c: "43, 4, 97. ¿Ya?" (code digits) was proposed as $43.
 */
export function groundAmount(utterance, value) {
   const raw = asText(utterance), n = Number(String(value ?? '').replace(/[^\d.]/g, ''));
   if (!raw.trim() || !Number.isFinite(n)) return null; else { /* something to ground */ }
   const decimalRuns = [...raw.matchAll(DECIMAL_AMOUNT)].map((m) => [m.index, m.index + m[0].length]);
   const undecimal = decimalRuns.reduce((text, [a, b]) => text.slice(0, a) + ' '.repeat(b - a) + text.slice(b), raw);
   const runs = [...undecimal.matchAll(DIGIT_RUN)].map((m) => [m.index, m.index + m[0].replace(/[\s.,]+$/, '').length]).concat(decimalRuns);
   const whole = ([s, e]) => runs.every(([a, b]) => !(s < b && a < e) || (s <= a && e >= b));
   const spansOf = (x) => [...amountSpans(raw, x), ...readSpokenMoney(raw).filter((r) => r.value === x).map((r) => [r.start, r.end])].filter(whole);
   const spans = spansOf(n).length ? spansOf(n) : n !== Math.trunc(n) || /\.0+$/.test(String(value)) ? spansOf(Math.trunc(n)) : [];
   if (!spans.length) return null; else { /* said whole */ }
   const [a, b] = spans[0];
   const tail = (raw.slice(b).match(/^\s*(?:(?:cents?|centavos?|dollars?|d[oó]lares?|d[oó]lar|pesos?|bucks?)\b|\$)/i) || [''])[0];
   const head = (raw.slice(0, a).match(/[$]\s*$/) || [''])[0];
   return { text: raw.slice(a - head.length, b + tail.length), start: a - head.length, end: b + tail.length };
}
/** Whether the caller's answer holds amount n: said as groundAmount reads it, a complete number in digits or words (findNumbers), or
 * number words said loosely ("dos quince", "one fifty seven"). Whole dollars are enough ("157" for 157.95). A lone "one"/"uno" with no
 * money word is not $1 ("one payment"). */
function amountPresent(utterance, value) {
   const n = Number(String(value ?? '').replace(/[^\d.]/g, '')), raw = asText(utterance);
   if (!Number.isFinite(n) || n <= 0) return false; else { /* a number to look for */ }
   if (groundAmount(raw, value)) return true; else { /* not as money or a whole number in digits */ }
   const forms = [String(Math.trunc(n)), String(Math.round(n * 100))].filter((x) => Number(x) > 1);
   if (findNumbers(raw).some((number) => forms.includes(String(Number(number.value))))) return true; else { /* loosely said words */ }
   const runs = [[]];
   for (const [token] of raw.matchAll(/\p{L}+|\d+|[^\s\p{L}\d-]/gu)) { const word = plainWord(token); if (isNumberWord(word) || word === 'cientos') runs.at(-1).push(word); else runs.push([]); }
   return runs.some((run) => run.length > 0 && forms.some((digits) => wordsMaySay(run, digits)));
}
/**
 * A model's argument read as the caller's answer (the reply ranker's extracted parameters, a picked correction's fields):
 * a value for an AMOUNT input is read from where the caller said it (groundAmount), so its money word and its whole number
 * are the caller's; not found there, the model's value is taken (owner 2026-12-17: never refused; the payment confirms it).
 * Any other input is read from the value, as before. `utterance` is the
 * caller's whole answer, kept on every reading for the field's validator.
 */
export function readArgument(said, utterance, candidates, current, choiceKey = '') {
   const read = readFormAnswer(said, candidates, current, choiceKey, []);
   const kindOf = (h) => ((candidates || []).find((c) => c.form === h.form && c.name === h.name)?.profile || {}).kind;
   if (!String(utterance ?? '').trim()) return read; else { /* the caller's words are known */ }
   const unread = [];
   const ground = (h) => {
      if (kindOf(h) !== 'amount') return [{ ...h, utterance: asText(utterance) }]; else { /* an amount: the caller's words decide */ }
      const g = groundAmount(utterance, h.value);
      // if (!g) return []; else { /* said */ } // until 2026-12-17
      // Not found in the caller's words: the model's value is taken (owner 2026-12-17: grounding refused correct amounts, e.g.
      // "Monto, doscientos quince." with 215 extracted; the payment confirms every amount). Found: read from those words, as before.
      // (unsaid: it yields to another argument found in the caller's words that read as no single value: `unread`.)
      // absent: no such number in the caller's words at all; a parameter declared said_only does not take it (owner 2026-12-21).
      if (!g) return [{ ...h, utterance: asText(utterance), unsaid: true, ...(amountPresent(utterance, h.value) ? {} : { absent: true }) }]; else { /* said: read from the caller's words */ }
      const again = readFormAnswer(g.text, candidates, { form: h.form, name: h.name }, choiceKey, []).hits.filter((x) => x.form === h.form && x.name === h.name);
      // Found in the caller's words, which read as no single value ('100 119 dólares'): recorded, so a value the words do not show yields.
      if (!again.length) unread.push({ form: h.form, name: h.name }); else { /* read */ }
      return again.map((x) => ({ ...x, raw: g.text, utterance: asText(utterance) }));
   };
   // const ungrounded = read.hits.filter((h) => kindOf(h) === 'amount' && !groundAmount(utterance, h.value)).map((h) => ({ form: h.form, name: h.name, value: h.value, rule: 'not_said' })); // until 2026-12-17
   const hits = read.hits.flatMap(ground), ambiguous = read.ambiguous.flatMap(ground);
   return { ...read, hits, ambiguous, unread };
}
export function readFormAnswer(answer,candidates,current,choiceKey,questions=[]) {
   const raw=asText(answer),parts=raw.split(/([?;\n]|\b(?:and|y)\b)/i),asked=[];
   let consumed=false;
   const remaining=parts.map(part=>{
      const text=part.trim();
      if(!/^[¿\s]*(?:how\b|what\b|when\b|where\b|which\b|why\b|who\b|cu[aá]nt[oa]s?\b|cu[aá]l(?:es)?\b|qu[eé](?=$|[^\p{L}\p{N}_])|cu[aá]ndo\b|d[oó]nde\b|c[oó]mo\b|(?:can|could) you (?:tell|show)\b|(?:i (?:want|would like) to know|tell me|show me|quiero saber|quisiera saber|me gustar[ií]a saber|d[ií]game|dime|mu[eé]strame)\b)/iu.test(text))return part;
      const key=pickProviderQuestion(text,questions);
      if(!key||key.startsWith('__'))return part;
      consumed=true;asked.push(key);return ' '.repeat(part.length);
   }).join('');
   // Delimiters left by a consumed question are not a free-text field answer.
   const fieldText=consumed && !/[a-záéíóúüñ0-9]/i.test(remaining.replace(/\b(?:and|y)\b/gi,''))?'':remaining;
   const matches=matchInputs(consumed?fieldText:raw,candidates,current,consumed?'':choiceKey);
   const provenance=h=>({...h,raw,utterance:raw});
   return {...matches,hits:matches.hits.map(provenance),ambiguous:matches.ambiguous.map(provenance),remaining:(matches.remaining||[]).map(group=>group.map(provenance)),questions:[...new Set(asked)]};
}
// The span of `value`'s digits in raw, starting at the first digit at or after `from` (separators between them allowed). → null
function digitsSpan(raw, value, from) {
   let i = from;
   while (i < raw.length && !/\d/.test(raw[i])) i++;
   const start = i;
   let got = '';
   while (i < raw.length && got.length < value.length) { if (/\d/.test(raw[i])) got += raw[i]; else { /* a separator inside the value */ } i++; }
   return got === value ? [start, i] : null;
}
// One numeric answer that fills several of the form's numeric inputs (owner 2026-11-20): at a digits question, an answer of
// digits and separators alone ("4111 1111 1111 1111 123" at the card number) is read with jsfe assignNumbers, each numeric
// input of the asked input's form a spec (a preset field by its kind: the card number with its check digit, the expiration a
// valid unexpired date; any other digits input by its length), multiple: true. Used only when exactly one reading gives the
// asked input a complete value beside at least one other input and consumes every digit; otherwise null and the answer reads
// as before (a card said in groups, a card spoken over two turns, a lone ZIP). → {name: {value, spans}} | null
function numericSplit(raw, list, own) {
   if (!own || own.profile.kind !== 'digits' || !numberAlone(raw)) return null;
   const numeric = list.filter((c) => c.form === own.form && !c.confirmation && (NUMBER_KINDS.includes(c.field) || c.profile.kind === 'digits'));
   if (numeric.length < 2) return null;
   const specs = numeric.map((c) => (NUMBER_KINDS.includes(c.field) ? { name: c.name, kind: c.field } : { name: c.name, kind: 'digits', min: Number(c.profile.min || 1), max: Number(c.profile.max || c.profile.min || 1) }));
   let read = null;
   try { read = assignNumbers(findNumbers(raw), specs, { multiple: true }); } catch { read = null; }
   const names = read ? Object.keys(read.values) : [];
   if (!read || read.ambiguous.length || read.unread.length || names.length < 2 || !names.includes(own.name)) return null;
   const out = {};
   let at = 0;
   for (let left = [...names]; left.length;) {
      const next = left.find((name) => digitsSpan(raw, read.values[name], at));
      if (!next) return null;
      const span = digitsSpan(raw, read.values[next], at);
      out[next] = { value: read.values[next], spans: [span] };
      at = span[1];
      left = left.filter((name) => name !== next);
   }
   return out;
}
// Rule 1, a valid value (owner 2026-11-23): out of order a number is read as a field only when it is a valid value of that field.
// The card expiration is month then year within the card window ("150" is 01/50 and "300" is 03/00: neither); a month said by
// name is judged by its year. Every other preset by its own check (the card number's check digit, a code's length), a digits
// field by its declared length, an amount when it is more than zero. Any other field: its reader already decided.
function validOutOfOrder(field, value) {
   const text = String(value ?? ''), digits = text.replace(/\D/g, '');
   if (field.field === 'card_expiration' && /\p{L}/u.test(text)) {
      return digits.length >= 2 && validateExpiration('12', digits.slice(-2));
   } else if (field.field === 'card_expiration') {
      return !!expirationDigits(text);
   } else if (NUMBER_KINDS.includes(field.field) && presetValid(field.field, digits) !== null) {
      return presetValid(field.field, digits);
   } else if (field.profile.kind === 'digits') {
      return digits.length >= Number(field.profile.min || 1) && digits.length <= Number(field.profile.max || field.profile.min || digits.length);
   } else if (field.profile.kind === 'amount') {
      return Number(text.replace(/[^\d.]/g, '')) > 0;
   } else {
      return true;
   }
}
export function matchInputs(answer, candidates, current, choiceKey) {
   const raw = asText(answer);
   const list = Array.isArray(candidates) ? candidates.filter((c) => c && c.name && c.profile) : [];
   const cur = current && typeof current === 'object' ? current : {};
   const isCur = (c) => (Array.isArray(cur.names) ? cur.names.indexOf(c.name) > -1 : c.name === cur.name) && (cur.form === undefined || c.form === cur.form);
   const narrativeCurrent=list.some(field=>isCur(field) && ['text','choice'].includes(field.profile.kind) && field.profile.narrative===true);
   const own = Array.isArray(cur.names) ? undefined : list.filter(isCur)[0];   // a group has no single own choice list
   // The asked input is declinable and the whole answer says there is none: answered, with no value (an explicit null).
   if (own && own.declinable === true && saysNoValue(raw)) return { hits: [{ form: own.form, name: own.name, value: null, declined: true, known: Object.prototype.hasOwnProperty.call(own, 'value') && own.value === null }], ambiguous: [] };
   // A form's scope level: 0 for the current input's form, then each further form in the order the chain lists them.
   const forms = [];
   if (own) {
      forms.push(own.scope || own.form);
   } else {
      // the current input is not among the candidates (it no longer applies): levels follow the list order
   }
   list.forEach((c) => { if (forms.indexOf(c.scope || c.form) === -1) { forms.push(c.scope || c.form); } else { /* already ranked */ } });
   const fieldOf = (reading) => list.find((c) => c.form === reading.form && c.name === reading.name) || { profile: {} };
   const spanText = (reading) => (reading.spans || []).map(([a, b]) => raw.slice(a, b)).join(' ');
   const refused = [];
   let readings = [];
   // An invited input is read as in order while it is asked (docs/copilot-reference.md §5): its asked signature, not
   // its narrower out-of-order one ("40" at "NEW CARD, LINK, or a different amount" is the amount).
   const invitedInput = new Set([...list.filter(isCur).flatMap((c) => Array.isArray(c.invites) ? c.invites : []), ...(Array.isArray(cur.invites) ? cur.invites : [])]);
   const split = numericSplit(raw, list, own);
   for (const c of list) {
      // Rule 2: a confirmation is answered only when asked, firm by CONFIRM_WORDS, soft by the wider YES vocabulary.
      const confirmation = ['firm', 'soft'].includes(c.confirmation) ? c.confirmation : '';
      if (confirmation && !isCur(c)) {
         const would = readInputProfile(c.profile, raw, false);
         if (would) refused.push({ form: c.form, name: c.name, rule: 'confirmation_out_of_order', spans: (would.alternatives || [would]).flatMap((x) => x.spans || []) });
         continue;
      } else {
         // asked, or not a confirmation
      }
      const vocabulary = confirmation ? { ...c.profile, choices: (c.profile.choices || []).map((x) => x.key === 'yes' ? { ...x, phrases: [...(x.phrases ?? x.words ?? []), ...(confirmation === 'firm' ? CONFIRM_WORDS : ANSWER_WORDS.yes)], exact: confirmation === 'firm' || x.exact === true } : x.key === 'no' ? { ...x, phrases: [...(x.phrases ?? x.words ?? []), ...ANSWER_WORDS.no] } : x) } : c.profile;
      const profile=narrativeCurrent && vocabulary.kind==='email' ? {...vocabulary,literal:true} : vocabulary;
      // A split answer's numeric inputs take its parts (or nothing); the rules below judge each part as they judge any reading.
      const splitInput = split && c.form === own.form && !c.confirmation && (NUMBER_KINDS.includes(c.field) || c.profile.kind === 'digits');
      let r = splitInput ? (split[c.name] ? { value: split[c.name].value, spans: split[c.name].spans, evidence: [`split:${c.field || c.profile.kind}`] } : null) : readInputProfile(profile, raw, isCur(c) || invitedInput.has(c.name) && c.confirmation === undefined);
      // A semantic choice supplied by ask-choice (e.g. spoken keypad keys) is a reading, not an early return.
      if (!r && c === own && choiceKey && c.profile.kind === 'choice' && (c.profile.choices || []).some(x => x.key === choiceKey)) {
         r = { ...(r || {}), value: choiceKey, spans: r?.spans?.length ? r.spans : [[0, raw.length]] };
      }
      // A choice that takes a YES (choice.takes_yes, an offer worded as help): a whole-answer YES of the soft vocabulary
      // picks it, only while its question is asked ("Sí" at "I can help with your payment, say PAY or LINK" is PAY).
      const yesChoice = !r && c === own && !confirmation && c.profile.kind === 'choice' ? (c.profile.choices || []).find((x) => x.takes_yes === true) : undefined;
      if (yesChoice && isAnswer(raw, 'yes')) {
         r = { value: yesChoice.key, spans: [[0, raw.length]], evidence: ['takes_yes'] };
      } else {
         // no choice takes a YES here, or the answer is not a whole YES
      }
      if (r) {
         for (const option of r.alternatives || [r]) {
            const known=c.value !== undefined && c.value !== null && String(c.value) === String(option.value);
            // A repeated choice may be the whole answer or only context in the requested field's answer.
            // Use the same whole-answer vocabulary as explicit choices, including courtesy and articles.
            const repeatedChoice=known && !isCur(c) && c.profile.kind==='choice';
            const isChoice=!isCur(c) && c.profile.kind==='choice';
            const wholeOptions=isChoice ? (c.profile.choices || []).filter(choice=>choice.key===option.value).map(choice=>({...choice,exact:true})) : [];
            const wholeChoice=isChoice && [raw,raw.replace(CHOICE_RUN,run=>run.replace(/\D/g,''))].some(text=>pickChoice(text,wholeOptions,false)===option.value);
            readings.push({ form:c.form, name:c.name, value:option.value, ...(option.refused===true?{refused:true}:{}), ...(option.open===true?{open:true}:{}), ...(option.incompleteMoney===true?{incompleteMoney:true}:{}), known, repeatedChoice, wholeChoice, choice:isChoice,  narrative:isCur(c) && ['text','choice'].includes(c.profile.kind) && c.profile.narrative===true, resetOn:Array.isArray(c.reset_on)?c.reset_on:[], spans:option.spans, keypad:option.keypad === true, fallback:option.fallback === true,
               ...(r.alternatives ? { option_label:option.option_label, option_label_es:option.option_label_es } : {}), group:c.group, exclusive:c.exclusive===true, level:forms.indexOf(c.scope || c.form), current:isCur(c), confirm:Array.isArray(c.confirm_against)?c.confirm_against:[] });
         }
      }
   }

   // Context-aware acceptance (docs/copilot-reference.md §5; owner 2026-10-25): the standard rules for every form.
   // The inputs the current question also asks for: its declared invites, or a read-back's (current names no input). An
   // invite names an input of the asking form or of a form enclosing it; the nearest such form wins by scope.
   const invitedNames = new Set([...list.filter(isCur).flatMap((c) => Array.isArray(c.invites) ? c.invites : []), ...(Array.isArray(cur.invites) ? cur.invites : [])]);
   const invited = (reading) => !reading.current && invitedNames.has(reading.name);
   // A declared confirm_against pair with the current question is relevant to it as well: the pair is asked about.
   const pairedWithCurrent = (reading) => list.some((c) => isCur(c) && c.form === reading.form && ((c.confirm_against || []).includes(reading.name) || (fieldOf(reading).confirm_against || []).includes(c.name)));
   const inOrder = (reading) => reading.current || invited(reading) || pairedWithCurrent(reading);
   // Rule 3, the whole number: every digit run a number read out of order touches lies entirely inside it,
   // so the last four of "88 91 7112" fill nothing. A written decimal is a run of its own ("51 72.45": 51, then 72.45).
   const decimalRuns = [...raw.matchAll(DECIMAL_AMOUNT)].map((m) => [m.index, m.index + m[0].length]);
   const undecimal = decimalRuns.reduce((text, [a, b]) => text.slice(0, a) + ' '.repeat(b - a) + text.slice(b), raw);
   const runs = [...undecimal.matchAll(DIGIT_RUN)].map((m) => [m.index, m.index + m[0].replace(/\s+$/, '').length]).concat(decimalRuns);
   const wholeRuns = (reading) => runs.every(([a, b]) => !(reading.spans || []).some(([s, e]) => s < b && a < e) || (reading.spans || []).some(([s, e]) => s <= a && e >= b));
   // Rule 4: a bare number has no money mark and no word in its evidence. Written cents are a money mark: "51:72.45" at
   // the sub account question is sub account 51 and the amount 72.45 (prod 2026-10-30).
   const writtenCents = (reading) => (reading.spans || []).every(([a, b]) => decimalRuns.some(([c, d]) => c <= a && b <= d));
   const bare = (reading) => !isAmountAnswer(raw) && (reading.spans || []).length > 0 && (reading.spans || []).every(([a, b]) => /\d/.test(raw.slice(a, b)) && !/\p{L}/u.test(raw.slice(a, b))) && !writtenCents(reading);
   // Rule 1 by shape: a bare number whose length is the current question's own keypad length (`digits`) answers that
   // question even when its reader rejects it (an expiration "1320" is month 13); its validation decides and the
   // question is asked again. It is never read out of order as another field (that "1320" is not a security code).
   // A choice is excluded (a digit it does not offer reaches the invited amount, rule 4), and so is an amount.
   const bareDigits = raw.replace(/\D/g, '');
   const shapeOf = own && own.digits && !['choice', 'amount', 'text'].includes(own.profile.kind) ? own.digits : null;
   if (shapeOf && bareDigits && numberAlone(raw, { slash: true }) && !isAmountAnswer(raw) && bareDigits.length >= Number(shapeOf.min || 1) && bareDigits.length <= Number(shapeOf.max || shapeOf.min || 1)
      && !readings.some((reading) => reading.current || invited(reading))) {
      readings.push({ form: own.form, name: own.name, value: bareDigits, ...(own.validator ? {} : { invalid: true }), known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], spans: [[0, raw.length]], keypad: false, fallback: false,
         group: own.group, exclusive: own.exclusive === true, level: forms.indexOf(own.scope || own.form), current: true, confirm: Array.isArray(own.confirm_against) ? own.confirm_against : [] });
   } else {
      // not a bare number of the current question's shape, or the current question read it
   }
   readings = readings.filter((reading) => {
      if (inOrder(reading)) {
         if (!reading.current) reading.rule = 'invited';   // the current input is the default: no rule recorded
         else { /* the current input */ }
         return true;
      } else if (bare(reading) && fieldOf(reading).ready === false) {
         // a bare number for a field whose prerequisites are not filled yet (the sub-account before the account is known)
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'prerequisite_unmet', spans: reading.spans });
         return false;
      } else if (bare(reading) && fieldOf(reading).profile.kind === 'amount' && !fieldOf(reading).confirm_out_of_order) {
         // An amount that declares confirm_out_of_order is named among the number's fields below (owner 2026-11-23: a number
         // is matched to every field it is valid for, and the caller is told how to mean each).
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'bare_amount_out_of_order', spans: reading.spans });
         return false;
      } else if (/\d/.test(spanText(reading)) && !wholeRuns(reading) && !(split && reading.form === own.form && split[reading.name]?.value === reading.value)) {
         // (a part of a numeric split is whole by construction: every digit of the answer is assigned to one of the parts)
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'fragment', spans: reading.spans });
         return false;
      } else {
         reading.rule = 'out_of_order';
         return true;
      }
   });
   // Rule 4 for a compound answer: a bare number beside other words ("New card 100") is the invited amount even when the
   // amount reader, which reads only a whole monetary answer, could not read it from the whole answer.
   for (const name of invitedNames) {
      const field = list.find((c) => c.name === name && c.profile.kind === 'amount' && !isCur(c));
      const other = field && !readings.some((reading) => reading.form === field.form && reading.name === name) ? readings.find((reading) => reading.rule === 'out_of_order' && bare(reading)) : null;
      const read = other ? readInputProfile(field.profile, spanText(other), true) : null;
      if (read && !read.alternatives && !read.incompleteMoney) {
         readings.push({ ...other, form: field.form, name: field.name, value: read.value, known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], keypad: false,
            group: field.group, exclusive: field.exclusive === true, level: forms.indexOf(field.scope || field.form), current: false, confirm: Array.isArray(field.confirm_against) ? field.confirm_against : [], rule: 'invited' });
      } else {
         // no invited amount, or it was read, or no bare number for it
      }
   }
   // Written cents beside another field's reading ("51:72.45" at the sub account question): the cents are the open amount,
   // read alone, since the amount reader reads only a whole monetary answer. Never alone: "I paid 120.00" is no answer.
   const centsField = list.filter((c) => c.profile.kind === 'amount' && !readings.some((reading) => reading.form === c.form && reading.name === c.name));
   const uncovered = decimalRuns.filter(([a, b]) => !readings.some((reading) => (reading.spans || []).some(([s, e]) => s < b && a < e)));
   if (centsField.length === 1 && uncovered.length === 1 && decimalRuns.length === 1 && readings.some((reading) => (reading.spans || []).length)) {
      const field = centsField[0], [a, b] = uncovered[0], read = readInputProfile(field.profile, raw.slice(a, b), isCur(field));
      if (read && !read.alternatives && !read.incompleteMoney) {
         readings.push({ form: field.form, name: field.name, value: read.value, known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], keypad: false, spans: [[a, b]], fallback: false,
            group: field.group, exclusive: field.exclusive === true, level: forms.indexOf(field.scope || field.form), current: isCur(field), confirm: Array.isArray(field.confirm_against) ? field.confirm_against : [], rule: isCur(field) ? undefined : 'out_of_order' });
      } else {
         // the cents are not an amount this field takes
      }
   } else {
      // no single open amount, no single uncovered written decimal, or nothing else read
   }
   // Rule 4: a single digit the current question offers as a key is that key (the keypad reading wins its group below);
   // one it does not offer reaches the invited amount, whose own validation decides ("3 dollars?").

   // Rule 3, a perfect match (owner 2026-11-02): a number read out of order accounts for every digit of the answer. "0 4 guion
   // 31, 0 31" at the expiration is not a ZIP 31031 and "31st. 9 3 1." not a code 931. Several numbers are a compound answer only
   // when each is read, and a free-text answer owns its own digits. An amount has rule 4, a choice its declared phrases.
   const readsDigits = (reading) => !['choice', 'amount', 'text'].includes(fieldOf(reading).profile.kind) && /\d/.test(spanText(reading) + String(reading.value));
   const outOfOrderDigits = readings.filter((reading) => reading.rule === 'out_of_order' && readsDigits(reading));
   const unread = unclaimedSpans(raw, readings.filter((reading) => reading.unlocated !== true)).map(([a, b]) => raw.slice(a, b)).join(' ');
   if (outOfOrderDigits.length && /\d/.test(unread)) {
      for (const reading of outOfOrderDigits) refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'not_whole_answer', spans: reading.spans });
      readings = readings.filter((reading) => !outOfOrderDigits.includes(reading));
   } else {
      // no number read out of order, or nothing of the answer's digits is left over
   }

   // input.confirm_out_of_order {word, word_es, message, message_es}: out of order a number fills this input only beside its
   // word ("account 5373850"). Alone it may be anything (a code said with an extra digit, owner 2026-11-02), so the caller is
   // told how to mean it and the current question is asked again.
   readings = readings.filter((reading) => {
      if (reading.rule !== 'out_of_order' || validOutOfOrder(fieldOf(reading), reading.value)) {
         return true;
      } else {
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'invalid_out_of_order', spans: reading.spans });
         return false;
      }
   });
   const clarify = [], hintReading = new Map();
   readings = readings.filter((reading) => {
      const field = fieldOf(reading);
      // An amount asks its word only of a bare number (owner 2026-11-18): "109 con 47", "$150" or "150 dollars" is the amount.
      if (reading.rule !== 'out_of_order' || !field.confirm_out_of_order || field.profile.kind === 'amount' && !bare(reading) || saysConfirmWord(raw, field.confirm_out_of_order)) {
         return true;
      } else {
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'confirm_out_of_order', spans: reading.spans });
         const taken = readings.some((other) => inOrder(other) && !other.fallback && (other.spans || []).some(([s, e]) => (reading.spans || []).some(([t, u]) => s < u && t < e)));
         if (!taken) { const hint = { form: reading.form, name: reading.name, value: reading.value, ...field.confirm_out_of_order }; hintReading.set(hint, reading); clarify.push(hint); } else { /* the digits are another field's answer */ }
         return false;
      }
   });

   // profile.whole_phrases (a choice, or a pattern that reads words): a phrase picks only when the answer is accounted
   // for: its phrases, the arguments read beside them (numbers, amounts, a card), courtesy or connecting words
   // (isReaderFiller) and the field's own profile.template_words. A template such as "pay 50 with my Visa card" stays;
   // any other word beside a phrase means the words do not decide: the reply ranker does. A reading from digits or a
   // keypad key is an argument, read as before.
   const wordChoice = (reading) => { const profile = fieldOf(reading).profile; return ['choice', 'pattern'].includes(profile.kind) && profile.whole_phrases === true && !reading.keypad && !/\d/.test(spanText(reading)); };
   const wholeAnswer = (reading) => {
      const choice = (fieldOf(reading).profile.choices || []).find((c) => c.key === reading.value);
      return !!choice && (reading.value === 'yes' && reading.unlocated === true || pickChoice(raw, [{ ...choice, exact: true }], false) === reading.value);
   };
   // A NO read only from "tomorrow" or "later" inside a sentence decides nothing (2027-01-01: "when will it post if I pay tomorrow?" ended the payment).
   const deferredInSentence = (reading) => {
      const choice = (fieldOf(reading).profile.choices || []).find((c) => c.key === reading.value);
      return !!choice && reading.value !== 'yes' && isDeferralInSentence(raw, fieldOf(reading).profile.template_words || [])
         && pickChoice(raw, [{ key: 'own', phrases: choice.phrases ?? choice.words, exact: true }], false) !== 'own';
   };
   const located = readings.filter((reading) => !reading.fallback && reading.unlocated !== true);
   const leftover = unclaimedSpans(raw, located).map(([a, b]) => raw.slice(a, b)).join(' ');
   readings = readings.filter((reading) => {
      if (!wordChoice(reading) || !deferredInSentence(reading) && (wholeAnswer(reading) || reading.unlocated !== true && isReaderFiller(leftover, fieldOf(reading).profile.template_words || []))) {
         return true;
      } else {
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'unaccounted_words', spans: reading.spans });
         return false;
      }
   });
   // The number asked is taken only when the answer is accounted for (owner 2026-11-20: a tight reader, else the reply ranker): the
   // number, courtesy and connecting words and the field's own words ("mi código es 129", "zip code 91306, gracias"). Several
   // parts read are a compound answer (a whole address at the ZIP question), as in rule 1. Any other word means the reader does not decide: the
   // ranker does, and extracts the field (the input's rank_parameters). Prod 11-18: a street address said at the
   // billing ZIP took the house number; payment amounts at the security code filled the CVV. profile.in_sentence: the number is
   // read wherever it is said (the one-time code, where a wrong number only fails the check).
   readings = readings.filter((reading) => {
      const field = fieldOf(reading);
      const compound = located.some((other) => other.form !== reading.form || other.name !== reading.name);
      if (!reading.current || field.profile.kind !== 'digits' || field.profile.in_sentence === true || reading.keypad || compound || isReaderFiller(leftover, inputWords(field))) {
         return true;
      } else {
         // the ranker reads the whole sentence: no "add the word" line for another number in it
         clarify.splice(0);
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'unaccounted_words', spans: reading.spans });
         return false;
      }
   });

   // Rule 1, a full match (owner 2026-11-02): one part of the answer read out of order, with nothing read for the question asked,
   // accounts for the whole answer: the reading, courtesy or connecting words, and the words of the field itself (its names, label,
   // template words, its confirmation word). Any other word means the matcher does not decide: the reply ranker does ("Si son 129"
   // at the card number). An input asked keeps its reading ("mi código es 129"), several parts read are a compound answer, a
   // confirmation asks no input (its fields are corrections, current.whole_reply declares when they must be whole), and an amount has rule 4.
   const fieldWords = (reading) => inputWords(fieldOf(reading));
   const unaccounted = unclaimedSpans(raw, readings.filter((reading) => !reading.fallback && reading.unlocated !== true)).map(([a, b]) => raw.slice(a, b)).join(' ');
   const spansMeet = (a, b) => (a.spans || []).some(([s, e]) => (b.spans || []).some(([t, u]) => s < u && t < e));
   const onePartAlone = !!cur.name && !readings.some(inOrder) && readings.every((reading) => spansMeet(reading, readings[0]));
   readings = readings.filter((reading) => {
      if (!onePartAlone || reading.rule !== 'out_of_order' || reading.unlocated === true || fieldOf(reading).profile.kind === 'amount' || isReaderFiller(unaccounted, fieldWords(reading))) {
         return true;
      } else {
         refused.push({ form: reading.form, name: reading.name, value: reading.value, rule: 'unaccounted_words', spans: reading.spans });
         return false;
      }
   });
   // Rule 1 judges an out-of-order hint too (owner 2026-11-26): the hint is said only when its reading, with what is still read,
   // would be the whole answer ("107", "107 por favor"). A number inside a sentence is no match, so it gives no hint and the
   // reply ranker reads the sentence (prod 2026-11-25 CA5b1d: "Voy a pagar el monto vencido de 107 dólares." was told to add
   // CÓDIGO DE SEGURIDAD). Judged after the filters above, which read the answer without the refused reading.
   for (let i = clarify.length - 1; i >= 0; i--) {
      const reading = hintReading.get(clarify[i]);
      const withIt = reading ? [...readings, reading] : readings;
      // Every question, whatever it asks (owner 2026-12-16): one input, several (prod 2026-11-29 CA188731 "900 dólares quiero
      // pagar." at the payment offer) or none, as a confirmation (prod 2026-12-15 CA6b59786d "Quería pagar más 150 dólares." at
      // the charge confirmation got the security code's line, so the reply ranker never read the amount).
      const alone = !withIt.some(inOrder) && withIt.every((other) => spansMeet(other, withIt[0]));
      const rest = unclaimedSpans(raw, withIt.filter((other) => !other.fallback && other.unlocated !== true)).map(([a, b]) => raw.slice(a, b)).join(' ');
      if (!reading || !alone || reading.unlocated === true || fieldOf(reading).profile.kind === 'amount' || isReaderFiller(rest, fieldWords(reading))) {
         // a whole answer (or no reading to judge): the hint stands
      } else {
         clarify.splice(i, 1);   // already refused as confirm_out_of_order above
      }
   }

   // The pieces of a pause join (owner 2026-11-15): the join can glue a number to the one after it ("Nuevecientos 44. 9 0 0 4 4." at
   // a ZIP is 4490044; its pieces are 44 and 90044). When nothing at all read or was refused for the answer's digits, a digits field
   // asked now takes the one piece of its length. Any other field's reading or refusal keeps its own handling.
   const ownDigits = own && own.profile.kind === 'digits' ? own.profile : null;
   const touched = (span) => [...readings, ...refused].some((reading) => (reading.spans || []).some(([s, e]) => s < span[1] && span[0] < e));
   const joinedRuns = ownDigits && !readings.length && !clarify.length && !isAmountAnswer(raw) ? [...undecimal.matchAll(DIGIT_RUN)].filter((m) => PAUSE.test(m[0])) : [];
   const pieces = joinedRuns.filter((m) => !touched([m.index, m.index + m[0].length])).flatMap((m) => {
      let at = m.index;
      return m[0].split(/(,\s?|\.\s)/).flatMap((part) => { const start = at; at += part.length; return PAUSE.test(part) || !/\d/.test(part) ? [] : [{ digits: part.replace(/\D/g, ''), span: [start, start + part.length] }]; });
   }).filter((piece) => piece.digits.length >= Number(ownDigits?.min || 1) && piece.digits.length <= Number(ownDigits?.max || ownDigits?.min || 1));
   if (pieces.length === 1) {
      readings.push({ form: own.form, name: own.name, value: pieces[0].digits, known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], spans: [pieces[0].span], keypad: false, fallback: false,
         group: own.group, exclusive: own.exclusive === true, level: forms.indexOf(own.scope || own.form), current: true, confirm: Array.isArray(own.confirm_against) ? own.confirm_against : [] });
   } else {
      // not a digits field, something read the answer, no pause join, or no single piece of its length
   }
   // A pattern field's asked_regex (owner 2026-11-15): a form read only at the field's own question, when nothing else read the answer,
   // stored as its digits ("0 6 3 0 30 se vence" at the expiration is 0630). Out of order it reads nothing, so another field keeps its digits.
   const askedRegex = own && own.profile.kind === 'pattern' && own.profile.asked_regex ? new RegExp(own.profile.asked_regex, 'gi') : null;
   // A number refused out of order (confirm_out_of_order) does not stop the current field's own reading: the current field is
   // preferred (owner 2026-11-17: "1 2 2 9, ya" at the expiration is the expiration, not a security code to name), and its clarify line is dropped.
   const askedHits = askedRegex && !readings.length ? [...undecimal.matchAll(askedRegex)] : [];
   if (askedHits.length === 1) {
      const hit = askedHits[0];
      clarify.length = 0;
      readings.push({ form: own.form, name: own.name, value: hit[0].replace(/\s+/g, ''), known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], spans: [[hit.index, hit.index + hit[0].length]], keypad: false, fallback: false,
         group: own.group, exclusive: own.exclusive === true, level: forms.indexOf(own.scope || own.form), current: true, confirm: Array.isArray(own.confirm_against) ? own.confirm_against : [] });
   } else {
      // no asked_regex, something already read the answer, or not exactly one match
   }
   // Out of order, the field's confirm_out_of_order word lets its asked_regex read too ("vencimiento 0 4 3 1" at the card number
   // question is the expiration, owner 2026-11-17); the number's other readings were refused for want of their own word.
   for (const c of list) {
      const regex = !isCur(c) && c.profile.kind === 'pattern' && c.profile.asked_regex && c.confirm_out_of_order && saysConfirmWord(raw, c.confirm_out_of_order) ? new RegExp(c.profile.asked_regex, 'gi') : null;
      const hits = regex && !readings.some((reading) => reading.form === c.form && reading.name === c.name) ? [...undecimal.matchAll(regex)] : [];
      if (hits.length === 1 && !readings.some((reading) => (reading.spans || []).some(([s, e]) => s < hits[0].index + hits[0][0].length && hits[0].index < e))) {
         readings.push({ form: c.form, name: c.name, value: hits[0][0].replace(/\s+/g, ''), known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], spans: [[hits[0].index, hits[0].index + hits[0][0].length]], keypad: false, fallback: false,
            group: c.group, exclusive: c.exclusive === true, level: forms.indexOf(c.scope || c.form), current: false, confirm: Array.isArray(c.confirm_against) ? c.confirm_against : [], rule: 'out_of_order' });
         clarify.length = 0;
      } else {
         // not a pattern field named by its word, already read, or not exactly one free match
      }
   }
   // Rule 1 by length (owner 2026-11-15): at its own question, a field that declares its length (`digits`) takes the one number
   // of three or more digits in the answer when that number has the wrong length, words around it ignored, and nothing else read
   // it or was refused for it (another field's number keeps its own handling: "5519936." at a 6-digit code is told how to mean the
   // account). The reading is rejected with a message that says how many digits were heard and how many the field takes, so the caller
   // learns what was wrong (prod 2026-11-14: "Sí, el número es 4 8 1 5 8 2 0 3" at the card number was asked again with no reason).
   // The length declaration is the opt-in, on a numeric field (digits, phone, identifier); every preset with a fixed length declares
   // one. A pattern field (a tracking number) reads only what its pattern matches, and its own validator decides the rest.
   // At a question with several fields (any_of) it is the one field that declares a length (owner 2026-12-25).
   const sized = (own ? [own] : list.filter(isCur)).filter((c) => c.digits && ['digits', 'phone', 'identifier'].includes(c.profile.kind));
   const lengthOwn = sized.length === 1 ? sized[0] : null, lengthOf = lengthOwn ? lengthOwn.digits : null;
   const longRuns = [...undecimal.matchAll(DIGIT_RUN)].map((m) => ({ digits: m[0].replace(/\D/g, ''), span: [m.index, m.index + m[0].replace(/[\s.,-]+$/, '').length] })).filter((run) => run.digits.length >= 3);
   const heard = longRuns.length === 1 ? longRuns[0] : null;
   if (lengthOf && heard && !isAmountAnswer(raw) && decimalRuns.length === 0 && (heard.digits.length < Number(lengthOf.min || 1) || heard.digits.length > Number(lengthOf.max || lengthOf.min || 1))
      && !clarify.length && ![...readings, ...refused].some((reading) => reading.current || invited(reading) || (reading.spans || []).some(([s, e]) => s < heard.span[1] && heard.span[0] < e))) {
      readings.push({ form: lengthOwn.form, name: lengthOwn.name, value: heard.digits, invalid: true, lengthMiss: { heard: heard.digits.length, min: Number(lengthOf.min || 1), max: Number(lengthOf.max || lengthOf.min || 1) },
         known: false, repeatedChoice: false, wholeChoice: false, choice: false, narrative: false, resetOn: [], spans: [heard.span], keypad: false, fallback: false,
         group: lengthOwn.group, exclusive: lengthOwn.exclusive === true, level: forms.indexOf(lengthOwn.scope || lengthOwn.form), current: true, confirm: Array.isArray(lengthOwn.confirm_against) ? lengthOwn.confirm_against : [] });
   } else {
      // no length declared, no single number of three or more digits, the right length (its reader decides), or another field read it
   }

   const paired = (a, b) => a.confirm.indexOf(b.name) > -1 || b.confirm.indexOf(a.name) > -1;
   // Narrative ownership protects ancestor choices and same-form choices that reset
   // the requested field. Other sibling choices remain independent compound data. A current choice can carry narrative context too (e.g. a channel plus a
   // complaint). Preserve whole declared choices and confirmation pairs, and leave all
   // independently shaped non-choice fields available for compound collection.
   const owners=readings.filter(reading=>reading.current && reading.narrative);
   readings=readings.filter(reading=>!reading.choice || !owners.some(owner=>(reading.level>owner.level || reading.form===owner.form && owner.resetOn.includes(reading.name)) && !reading.wholeChoice && !paired(owner,reading)));
   const fieldConflict = (a,b) => a.form === b.form && (a.name === b.name && a.value !== b.value || a.exclusive && b.exclusive && a.group && a.group===b.group && a.name!==b.name);
   const overlap = (a,b) => (a.spans || []).some(([s,e]) => (b.spans || []).some(([t,u]) => s < u && t < e));
   const competes = (a,b) => fieldConflict(a,b) || overlap(a,b);
   // Resolve fallback ownership before grouping: a losing whole-answer text span cannot join
   // independent structured evidence into an ambiguity. Known contextual choice mentions do
   // not displace current text; whole-answer repetitions and explicit pairs still compete.
   const fallbacks=readings.filter(reading=>reading.fallback);
   // An opted-in narrative may provide both rationale and separately shaped fields. Only
   // unclaimed prose is its evidence: a bare number/address still fills the structured slot alone.
   for (const fallback of fallbacks.filter(reading=>reading.narrative)) {
      const structured=readings.filter(reading=>!reading.fallback);
      const prose=unclaimedSpans(raw,structured);
      if (prose.some(([a,b])=>/\p{L}/u.test(raw.slice(a,b)))) {
         const independent=structured.filter(reading=>(!reading.choice || reading.level===fallback.level && !reading.wholeChoice && !fallback.resetOn.includes(reading.name)) && !fieldConflict(fallback,reading) && !paired(fallback,reading));
         if (independent.length) fallback.spans=unclaimedSpans(raw,independent);
      }
   }
   const contextualChoice=(fallback,reading)=>!paired(fallback,reading) && !reading.wholeChoice && (reading.repeatedChoice || fallback.narrative && reading.choice && (reading.level>fallback.level || reading.form===fallback.form && fallback.resetOn.includes(reading.name)));
   const stronger=new Map(fallbacks.map(fallback=>[fallback,readings.filter(reading=>!reading.fallback && competes(fallback,reading) && !contextualChoice(fallback,reading))]));
   const keptFallbacks=fallbacks.filter(fallback=>!stronger.get(fallback).length || stronger.get(fallback).some(reading=>paired(fallback,reading)));
   const pairedFallbacks=new Set(keptFallbacks.filter(fallback=>stronger.get(fallback).length));
   const effective=readings.filter(reading=>reading.fallback ? keptFallbacks.includes(reading) : !keptFallbacks.some(fallback=>competes(fallback,reading) && contextualChoice(fallback,reading)));
   // A fallback retained for a declared pair must not bridge unrelated source spans either.
   const conflicts = (a,b) => fieldConflict(a,b) || overlap(a,b) && !(pairedFallbacks.has(a) && !b.fallback && !paired(a,b) || pairedFallbacks.has(b) && !a.fallback && !paired(a,b));

   // Readings that spent the same effective evidence form a group (connected components).
   const parent = effective.map((_, i) => i);
   const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
   for (let i = 0; i < effective.length; i++) {
      for (let j = i + 1; j < effective.length; j++) {
         if (conflicts(effective[i], effective[j])) {
            parent[find(i)] = find(j);
         } else {
            // distinct parts of the answer
         }
      }
   }
   const groups = {};
   effective.forEach((r, i) => { (groups[find(i)] = groups[find(i)] || []).push(r); });
   const strip = ({ evidence, spans, keypad, fallback, repeatedChoice, wholeChoice, choice, narrative, resetOn, level, group, exclusive, current: c, confirm, ...r }) => r;
   const hits = [];
   const taken = [];
   let ambiguous = [];
   const remaining=[];
   for (const group of Object.values(groups)) {
      const members = group;
      let winners;
      if (members.length === 1) {
         winners = members;
      } else if (members.some((m) => m.current && m.keypad)) {
         // Explicit menu keys select their current field, including a current any_of group.
         winners = members.filter((m) => m.current && m.keypad);
      } else if (members.some((m) => m.current)) {
         winners = members.filter((m) => m.current);
      } else {
         // A number that fits two inputs out of order is asked about wherever they are (owner 2026-11-02); scope settles words.
         const nearest = Math.min(...members.map((m) => m.level));
         winners = members.every(readsDigits) ? members : members.filter((m) => m.level === nearest);
      }
      // a winner declared to be confirmed against another member is asked about together with it
      const confirmWith = winners.length === 1 ? members.filter((m) => m !== winners[0] && paired(m, winners[0])) : [];
      const asked = confirmWith.length ? winners.concat(confirmWith) : winners;
      if (asked.length === 1) {
         taken.push(asked[0]);
      } else if (ambiguous.length === 0) {
         ambiguous = asked.map(strip);
      } else {
         remaining.push(asked.map(strip));
      }
   }
   // Rule 5: one part of an answer never fills two fields. A reading that shares evidence with another taken reading is
   // refused with it, never kept by order.
   const clash = (a, b) => (a.spans || []).some(([s, e]) => (b.spans || []).some(([t, u]) => s < u && t < e));
   const kept = taken.filter((a) => !taken.some((b) => b !== a && clash(a, b)));
   for (const r of taken.filter((a) => !kept.includes(a))) refused.push({ form: r.form, name: r.name, value: r.value, rule: 'one_part_two_fields', spans: r.spans });
   // A refusal is recorded only when it stopped something: a reading whose part of the answer a structured in-order
   // reading (a key, the code, the amount asked) also claimed would have lost anyway ("2" at PAY or LINK is the key, not
   // an amount refused). A free-text fallback claims everything and does not count.
   const claimed = readings.filter((r) => inOrder(r) && !r.fallback).flatMap((r) => r.spans || []);
   const stopped = refused.filter((x) => !(x.spans || []).some(([s, e]) => claimed.some(([t, u]) => s < u && t < e))).map(({ spans, ...x }) => x);
   // Several fields from one answer: those filled out of order are a compound answer.
   if (kept.length > 1) kept.forEach((r) => { if (r.rule === 'out_of_order') r.rule = 'compound'; });
   hits.push(...kept.map(({ rule, ...r }) => strip(r)));
   // Validate complete lexical corrections in the same field order as ranked ones.
   if (cur.grouped && hits.length > 1) {
      const fields = Object.keys(cur.grouped.fields);
      const index = h => fields.indexOf(cur.grouped.move?.[h.name] || h.name);
      hits.sort((a, b) => index(a) - index(b));
   }
   // Why each field was filled other than as the current answer, kept beside the hits so their shape never changes.
   const decisions = kept.filter((r) => r.rule).map((r) => ({ form: r.form, name: r.name, rule: r.rule }));
   // current.whole_reply (a read-back whose fields a caller may correct): a reply with words the readings do not account for
   // ("It's Long Beach, apartment 4" read only as the apartment) is the reply ranker's, so none of it is lost.
   // Grouped offers also require every number to belong to a reading. isReaderFiller
   // normally allows unused numbers. Preserve declared wording such as "pay monthly".
   // The numeric span can end before its currency unit ("94.25 dollars", "1 dólar").
   if (cur.grouped) for (const r of kept) {
      if (fieldOf(r).profile.kind !== 'amount') continue;
      const money = groundAmount(raw, r.value);
      if (money) r.spans = [[money.start, money.end]];
   }
   const rest = (cur.whole_reply === true || cur.grouped) && hits.length
      ? unclaimedSpans(raw, kept).map(([a, b]) => raw.slice(a, b)).join(' ') : '';
   const template = cur.grouped && rest ? list.filter(c => kept.some(r => r.form === c.form &&
      (c.name === r.name || c.group && c.group === r.group)))
      .flatMap(c => c.profile.kind === 'identifier' ? inputWords(c) : c.profile.template_words || []) : [];
   if (rest && (!isReaderFiller(rest, template) || (cur.grouped && /\d/.test(rest)))) {
      const partial = cur.grouped ? kept.filter(r => r.choice && r.form === cur.form).map(r => cur.grouped.move?.[r.value] || r.name) : [];
      return { hits: [], ambiguous, ...(partial.length ? {partial} : {}), refused: [...stopped, ...hits.map((hit) => ({ form: hit.form, name: hit.name, value: hit.value, rule: 'unaccounted_words', spans: hit.spans }))], ...(decisions.length ? {decisions} : {}) };
   } else {
      if (clarify.length > 1) clarify[0] = { ...clarify[0], also: clarify.slice(1).filter((other, i, all) => other.name !== clarify[0].name && all.findIndex((x) => x.name === other.name) === i) };
      return { hits, ambiguous, ...(remaining.length ? {remaining} : {}), ...(stopped.length ? {refused: stopped} : {}), ...(decisions.length ? {decisions} : {}), ...(clarify.length ? {clarify} : {}) };
   }
}
