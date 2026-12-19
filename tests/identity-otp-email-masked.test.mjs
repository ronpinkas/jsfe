/** The code question and "where did it go" mask the email when the code went to email only, as they mask the cell: the
 * caller is not verified yet (owner 2026-12-18; prod 12-18: a caller who gave only an account number heard the account's
 * full email). Checked on the functions and on the generated system set. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {otpPrompt,otpWhere} from '../dist/forms/identity-flows.js';
import {maskEmail} from '../dist/helpers/contact.js';
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
const text={voice:false,verb:'type',verb_es:'escriba',otp_email:'john.doe@example.com'},voice={...text,voice:true,verb:'say',verb_es:'diga'};
const want=[
   [text,false,'you received at your email jo***@example.com.','I sent it to your email jo***@example.com. Check your email.'],
   [text,true,'que recibió en su correo jo***@example.com.','Se lo envié a su correo jo***@example.com. Revise su correo.'],
   [voice,false,'you received at your email starting with j, o, at example.com.','I sent it to your email starting with j, o, at example.com. Check your email.'],
   [voice,true,'que recibió en su correo que empieza con j, o, arroba example.com.','Se lo envié a su correo que empieza con j, o, arroba example.com. Revise su correo.']];
const set=JSON.parse(readFileSync(new URL('../flows/system.flows.json',import.meta.url)));
const steps=xs=>xs.flatMap(s=>[s,...steps(Object.values(s.branches || {})),...(s.onFail?steps([s.onFail]):[])]);
const all=set.flatMap(f=>steps(f.steps || []));
const run=(id,cargo)=>new Function('cargo','maskEmail','return '+all.find(s=>s.id===id).value)(cargo,maskEmail);
for(const [cargo,es,prompt,where] of want){
   const label=(cargo.voice?'voice ':'text ')+(es?'es':'en');
   ok(otpPrompt(cargo,es).includes(prompt),label+' prompt: '+otpPrompt(cargo,es));ok(!otpPrompt(cargo,es).includes('john.doe'),label+' prompt never has the full email');
   ok(otpWhere(cargo,es)===where,label+' where: '+otpWhere(cargo,es));
   ok(run(es?'otp_question_es':'otp_question',cargo).includes(prompt),label+' generated prompt');
   ok(run(es?'otp_where_es':'otp_where',cargo)===where,label+' generated where');
}
console.log('PASS the email-only code question and where-it-went are masked (en/es, voice/text, functions and system set)');
// The cell path is unchanged.
const cell={...text,otp_cell_number:'8185551234'};
ok(otpPrompt(cell).includes('the 6-digit verification code you received at cell ending with 1234.'),'text cell');
ok(otpPrompt({...cell,voice:true,verb:'say'}).includes('you received at cell ending with 1, 2, 3, 4.'),'voice cell');
ok(otpPrompt(cell,true).includes('que recibió en celular que termina con 1234.'),'text cell es');
ok(otpWhere(cell)==='I sent it by text message to the cell ending with 1234. Check your text messages.','cell where');
console.log(`PASS the cell path is unchanged (${checks} checks)`);
