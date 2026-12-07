/** A list position (a digit or an ordinal) picks an order only as the whole reply, courtesy and order/el/the/one aside; a
 * digit or ordinal inside a sentence is left to the reply ranker (owner 2026-12-06; prod web 12-06 08:56 "Decía que llegaba de
 * 3 a 5 días hábiles y no me ha llegado nada" was read as two picks: "Elija un solo pedido de la lista mostrada"). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const steps=flows.flatMap(f=>f.steps||[]);
const step=steps.find(s=>s.id==='order_reply_read');
const {findNumbers,assignNumbers,pickWholeChoice}=STANDARD_FUNCTIONS;
const orders=[{orderNumber:'S1453643'},{orderNumber:'S1453994'},{orderNumber:'S1453706'}];
const read=value=>new Function('value','cargo','findNumbers','assignNumbers','pickWholeChoice','return '+step.value)(value,{shopifyOrders:{orders},orderDetails:{}},findNumbers,assignNumbers,pickWholeChoice);
for (const s of ['Decía que llegaba de 3 a 5 días hábiles y no me ha llegado nada','3 a 5 días y nada','It said 2 to 3 days','Es la tercera vez que pregunto','I called the second time already']) {
   const r=read(s); assert.equal(r.index,-1,s); assert.equal(r.number,'',s); assert.equal(r.ambiguous,undefined,s); assert.equal(r.invalid,undefined,s);
}
console.log('PASS digits and ordinals inside a sentence are not a pick');
for (const [s,i] of [['3',2],['el 3',2],['pedido 2',1],['The second one',1],['el primero',0],['Tercero, por favor.',2],['number 1 please',0],['the first order',0]]) {
   const r=read(s); assert.equal(r.index,i,s); assert.equal(r.number,orders[i].orderNumber,s);
}
console.log('PASS a position as the whole reply picks as before');
assert.equal(read('5').invalid,true);
console.log('PASS a whole-reply position past the list is still refused');
const desk=steps.find(s=>s.id==='dk_read');
assert.ok(desk.value.includes(step.value.slice(step.value.indexOf('const ordinals='),step.value.indexOf('if(n>=1'))),'the desk reader reads positions the same way');
console.log('PASS the order desk reader has the same rule');
