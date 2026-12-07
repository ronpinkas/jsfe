/** A follow-up naming the order under discussion is that order, even when it is not in the shown list, but only once it
 * passed its ownership check (its stored lookup succeeded) (owner 2026-12-06; prod web 12-06 12:20 'When is it supposed to
 * be shipped' about a typed order outside the list got 'Please choose one order from the list shown' twice). Any other
 * unlisted number is still refused. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const step=flows.flatMap(f=>f.steps||[]).find(s=>s.id==='order_reply_interpret');
const shown=[{orderNumber:'1000428020'},{orderNumber:'1000427899'}];
const read=(response,cargo)=>new Function('read','response','shown','cargo','return '+step.value)({ask:'',index:-1,number:''},response,shown,cargo);
const proven={orderFocus:'S1452595',orderDetails:{S1452595:{success:true,order:{orderNumber:'S1452595'}}}};
const r=read({ask:'delivery',order_number:'S1452595'},proven);
assert.equal(r.invalid,undefined); assert.equal(r.ask,'delivery'); assert.equal(r.number,''); assert.equal(r.index,-1);
console.log('PASS the order under discussion, proven and not listed, is that order');
assert.equal(read({ask:'delivery',order_number:'S1452595'},{orderFocus:'S1452595',orderDetails:{S1452595:{success:false,identifierMismatch:true}}}).invalid,true);
assert.equal(read({ask:'delivery',order_number:'S1452595'},{orderFocus:'S1452595',orderDetails:{}}).invalid,true);
console.log('PASS an order under discussion that did not pass its ownership check is still refused');
assert.equal(read({ask:'delivery',order_number:'S9999999'},proven).invalid,true);
console.log('PASS another unlisted order is still refused');
const listed=read({ask:'delivery',order_number:'1000427899'},proven);
assert.equal(listed.number,'1000427899'); assert.equal(listed.index,1);
console.log('PASS a listed order is read as before');
