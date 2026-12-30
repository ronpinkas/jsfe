/**
 * TransferToLine (owner 2026-11-29): offer a warm transfer to one of the tenant's approved departments, by its key.
 * Tenant-agnostic; built into the system set by AIDevelopment forms/system-forms.mjs.
 *
 * The departments are the tenant's own (user-admin → Channels → Transfer departments). The host stamps them on every
 * turn as cargo.transferLines = { <key>: { name, name_es, phone, hours, hours_es, available } }: `available` is true
 * only on a call, inside the department's schedule. A flow names a KEY, never a number: the host dials only the number
 * the tenant configured for that key.
 * - Available: the caller is asked (unless `confirmed`: they already asked to be connected); YES sets cargo.transferTo = key
 *   and ends every flow with the connecting line, and the host ends the call's session and dials the department. NO gives
 *   the number.
 * - Not available: on a call (closed) it can help but cannot be connected now, its hours and number; not a call, its number and hours.
 * - An unknown key says the team cannot be reached here.
 */
import {defineWorker} from './contracts.js';

const vars = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { type: Array.isArray(v) ? 'array' : v === null || typeof v === 'object' ? 'object' : typeof v, value: v }]));
const set = (id, variable, value) => ({ id, type: 'SET', variable, value });
const effect = (id, value) => set(id, 'assignment_side_effect', value);
const noop = (id) => set(id, 'noop', 'true');
const when = (id, condition, step) => ({ id, type: 'CASE', branches: { [`condition: ${condition}`]: step, default: noop(`${id}_skip`) } });
const say = (id, value, value_es) => ({ id, type: 'SAY', value, value_es });
const end = (id, extra = {}) => ({ id, type: 'END', ...extra });
const call = (id, value, parameters) => ({ id, type: 'FLOW', value, callType: 'call', ...(parameters ? { parameters } : {}) });

const ANYTHING_ELSE = "{{typeof no_closing !== 'undefined' && (no_closing === true || no_closing === 'true') ? '' : ' Is there anything else I can help you with?'}}";
const ANYTHING_ELSE_ES = "{{typeof no_closing !== 'undefined' && (no_closing === true || no_closing === 'true') ? '' : ' ¿Hay algo más en lo que le pueda ayudar?'}}";
const LEAD = "(typeof lead === 'string' && lead ? lead + ' ' : '')";
const LEAD_ES = "(typeof lead_es === 'string' && lead_es ? lead_es + ' ' : (typeof lead === 'string' && lead ? lead + ' ' : ''))";

const transferToLine = defineWorker({
   contract: { role: 'router', summary: "Offers a warm transfer to one of the tenant's departments by key; gives its number and hours when it cannot transfer" },
   id: 'transfer-to-line',
   name: 'TransferToLine',
   version: '1.2.0',
   scope: 'isolated',
   description: "Worker: offer to connect the caller with the tenant's department `line` (a key of cargo.transferLines). On a call inside its hours YES sets cargo.transferTo and ends the flows with the connecting line; otherwise, or on NO, its number and hours are given.",
   parameters: [
      { name: 'line', type: 'string', description: 'The department key (cargo.transferLines)', required: true },
      { name: 'lead', type: 'string', description: 'Optional sentence said before the offer (English)' },
      { name: 'lead_es', type: 'string', description: 'Optional sentence said before the offer (Spanish)' },
      { name: 'confirmed', type: 'boolean', description: 'true when the caller already asked to be connected: no question, the transfer starts' },
      { name: 'no_closing', type: 'boolean', internal: true, description: 'Internal: true when the calling flow continues the conversation itself, so no closing question is asked.' },
   ],
   variables: vars({ noop: false, tl: null, tl_name: '', tl_name_es: '', tl_reach: '', tl_reach_es: '', tl_closed: '', tl_closed_es: '', tl_q: '', tl_q_es: '' }),
   steps: [
      set('tl_line', 'tl', "(cargo.transferLines && typeof line === 'string' && cargo.transferLines[line]) || null"),
      when('tl_unknown', '!tl', say('tl_unknown_say', "{{" + LEAD + "}}Sorry, I can't connect you with that team from here." + ANYTHING_ELSE, "{{" + LEAD_ES + "}}Lo siento, no puedo comunicarle con ese equipo desde aquí." + ANYTHING_ELSE_ES)),
      when('tl_unknown_end', '!tl', end('tl_unknown_done', { outcome: 'unresolved', reason: 'no_transfer_line' })),
      set('tl_name', 'tl_name', "String(tl.name || '')"),
      set('tl_name_es', 'tl_name_es', "String(tl.name_es || tl.name || '')"),
      // how to reach it: the number, then its hours when it has any
      // said only when no transfer happens (closed, not a call, NO); on a call in words (phoneToSpeech)
      set('tl_reach', 'tl_reach', "'You can reach ' + tl_name + (tl.phone ? ' at ' + phoneToSpeech(tl.phone, 'en', !!cargo.voice) : '') + (tl.hours ? ', ' + tl.hours : '') + '.'"),
      set('tl_reach_es', 'tl_reach_es', "'Puede comunicarse con ' + tl_name_es + (tl.phone ? ' al ' + phoneToSpeech(tl.phone, 'es', !!cargo.voice) : '') + (tl.hours_es ? ', ' + tl.hours_es : '') + '.'"),

      // not available now (closed, or not a call): the number and hours
      // a call outside its hours (owner wording 2026-11-29): it can help, it cannot be connected now, its hours, its number
      set('tl_closed_line', 'tl_closed', "tl_name.charAt(0).toUpperCase() + tl_name.slice(1) + ' can help, but I am not able to connect you at this time.' + (tl.hours ? ' Their working hours are ' + tl.hours + (tl.phone ? ', and their direct phone number is ' + phoneToSpeech(tl.phone, 'en', true) : '') + '.' : (tl.phone ? ' Their direct phone number is ' + phoneToSpeech(tl.phone, 'en', true) + '.' : ''))"),
      set('tl_closed_line_es', 'tl_closed_es', "tl_name_es.charAt(0).toUpperCase() + tl_name_es.slice(1) + ' le puede ayudar, pero no puedo comunicarle en este momento.' + (tl.hours_es ? ' Su horario de atención es ' + tl.hours_es + (tl.phone ? ', y su número directo es ' + phoneToSpeech(tl.phone, 'es', true) : '') + '.' : (tl.phone ? ' Su número directo es ' + phoneToSpeech(tl.phone, 'es', true) + '.' : ''))"),
      when('tl_closed_call', "tl.available !== true && cargo.voice", say('tl_closed_call_say', "{{" + LEAD + " + tl_closed}}" + ANYTHING_ELSE, "{{" + LEAD_ES + " + tl_closed_es}}" + ANYTHING_ELSE_ES)),
      when('tl_closed_text', "tl.available !== true && !cargo.voice", say('tl_closed_text_say', "{{" + LEAD + " + tl_reach}}" + ANYTHING_ELSE, "{{" + LEAD_ES + " + tl_reach_es}}" + ANYTHING_ELSE_ES)),
      when('tl_closed_end', 'tl.available !== true', end('tl_closed_done', { outcome: 'resolved', reason: 'transfer_line_number' })),

      // already asked for by the caller: connected without a question
      when('tl_confirmed_mark', "confirmed === true || confirmed === 'true'", effect('tl_confirmed_mark_set', 'cargo.transferTo = line')),
      when('tl_confirmed', "confirmed === true || confirmed === 'true'", {
         id: 'tl_confirmed_connecting', type: 'RETURN',
         value: "language == 'es' ? 'Le comunico con ' + tl_name_es + '.' : 'Connecting you with ' + tl_name + '.'",
         outcome: 'resolved', reason: 'transferred', keepSay: true,
      }),

      // available: asked; the answer is the caller's consent to the transfer
      set('tl_q', 'tl_q', LEAD + " + 'Would you like me to connect you with ' + tl_name + ' now? ' + yesNoKeys('en', cargo)"),
      set('tl_q_es', 'tl_q_es', LEAD_ES + " + '¿Desea que le comunique ahora con ' + tl_name_es + '? ' + yesNoKeys('es', cargo)"),
      call('tl_ask', 'ask-choice', {
         question: '{{tl_q}}',
         question_es: '{{tl_q_es}}',
         choices: [
            { key: 'yes', description: 'Agrees to be connected to the offered team now.', phrases: ['1'] },
            { key: 'no', description: 'Declines the transfer now or prefers to contact the team independently.', phrases: ['2'] },
         ],
         digits: { min: 1, max: 1 },
         rank_descriptions: true,
         rank: 'insist',
      }),
      when('tl_yes_mark', "cargo.choice === 'yes'", effect('tl_yes_mark_set', 'cargo.transferTo = line')),
      when('tl_yes', "cargo.choice === 'yes'", {
         id: 'tl_connecting', type: 'RETURN',
         value: "language == 'es' ? 'Le comunico con ' + tl_name_es + '.' : 'Connecting you with ' + tl_name + '.'",
         outcome: 'resolved', reason: 'transferred', keepSay: true,
      }),
      say('tl_no_say', "Okay. {{tl_reach}}" + ANYTHING_ELSE, "De acuerdo. {{tl_reach_es}}" + ANYTHING_ELSE_ES),
      end('tl_no_done', { outcome: 'resolved', reason: 'transfer_declined' }),
   ],
});

export const FLOWS = [transferToLine];
