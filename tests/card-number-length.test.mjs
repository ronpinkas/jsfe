/** A card number starting with 2, 4, 5 or 6 has 16 digits (owner 2026-12-23 and 12-24; prod 12-23 07:28 a 19-digit Visa and 18:52
 * an 18-digit number starting with 2 passed Luhn and failed at the gateway). The keypad completes at 16, and a longer one said or
 * typed is refused with its length, in the validator and in ask-field. American Express (15) is unchanged. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FLOWS,FIELD_PRESETS} from '../src/forms/index.js';
import {validateCardNumber} from '../src/helpers/card-checks.js';
const step=FLOWS.find(f=>f.id==='validate-card-number').steps.find(s=>s.id==='vcn_check');
const check=(value)=>{const cargo={};new Function('cargo','value','validateCardNumber',`return (${step.value});`)(cargo,value,validateCardNumber);return cargo.inputCheck;};
const luhn=(head,length)=>{for(let d=0;d<10;d++){const n=head.padEnd(length-1,'0')+d;if(validateCardNumber(n))return n;}};
const long=luhn('4111111111111111',19);
assert.equal(validateCardNumber(long),true,'the 19-digit number passes Luhn: only its length is wrong');
const wrong=[long,luhn('6011111111111117',19),luhn('4222222222222',13),luhn('2223003122003222',18),luhn('5555555555554444',18),luhn('5555555555554',13)];
for(const n of wrong){const c=check(n);assert.equal(c.ok,false,n);assert.ok(c.message.includes(`I heard ${n.length} digits`));assert.ok(c.message_es.includes(`${n.length} dígitos`));}
for(const n of ['4111 1111 1111 1111','6011111111111117','378282246310005','5555555555554444','2223003122003222'])assert.deepEqual(check(n),{ok:true,value:n.replace(/\D/g,'')},n);
const read=JSON.parse(fs.readFileSync(new URL('../flows/system.flows.json',import.meta.url),'utf8')).flatMap(f=>f.steps||[]).find(s=>s.id==='af_read');
const asked=(n)=>new Function('cargo','kind','validateCardNumber','validateExpiration',`return (${read.value});`)({choice:'other',choiceText:n},'card',validateCardNumber,()=>true);
for(const n of wrong)assert.equal(asked(n),'',`ask-field refuses ${n}`);
for(const n of ['4111111111111111','6011111111111117','378282246310005','5555555555554444','2223003122003222'])assert.equal(asked(n),n,`ask-field takes ${n}`);
assert.match(check('4111111111111112').message,/doesn't look right/,'16 digits failing Luhn keep their message');
for(const first of ['4','25','6'])assert.deepEqual(FIELD_PRESETS.card_number.digits.complete.find(s=>s.first===first).lengths,[16]);
console.log('PASS a card starting with 2, 4, 5 or 6 is taken at 16 digits only');
