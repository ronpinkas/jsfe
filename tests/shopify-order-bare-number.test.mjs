/** An order number is read lexically only as the whole reply, order/number/#/el/the and courtesy aside (owner 2026-12-18:
 * no lexical reader of a value inside a sentence). A sentence that names an order, or any other number of four digits or
 * more, is read by nothing lexical: the reply ranker reads it with its argument extraction (order_number, ask). Prod 12-18:
 * a long message naming the order in focus and a ZIP code, asking why it had not shipped and for a human, was read as two
 * orders and answered "Please choose one order from the list shown." though no list had been shown. Until 2026-12-18 a
 * bare number in a sentence was the order when it named a listed one (owner 2026-12-05). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const steps=flows.flatMap(f=>f.steps||[]);
const step=steps.find(s=>s.id==='order_reply_read');
const {findNumbers,assignNumbers,pickWholeChoice}=STANDARD_FUNCTIONS;
const orders=[{orderNumber:'S1000001'},{orderNumber:'S1000002'}];
const read=value=>new Function('value','cargo','findNumbers','assignNumbers','pickWholeChoice','return '+step.value)(value,{shopifyOrders:{orders},orderDetails:{},orderFocus:'S1000001',orderListShown:false},findNumbers,assignNumbers,pickWholeChoice);
const nothing={ask:'',index:-1,number:'',done:false};
const zip="Hi, my order S1000001 is going to Springfield, CA 90001 and it still has not shipped. Why not? What is the firm delivery date and the carrier? Please escalate this to a human and create a case.";
assert.deepEqual(read(zip),nothing,'the order and a ZIP code in a sentence: nothing lexical, never ambiguous');
console.log('PASS an order and a ZIP code in a sentence go to the reply ranker, not "choose one order"');
for (const s of ['Cuando llegan 1000002','Where is order 1000001?','track 1000001','I paid 250000 for it','S1000001 S1000002']) assert.deepEqual(read(s),nothing,s);
console.log('PASS an order number inside a sentence (or two of them) is left to the reply ranker');
for (const [s,n] of [['1000001','S1000001'],['S1000002','S1000002'],['#1000002','S1000002'],['order 1000001 please','S1000001'],['Pedido número 1000002, gracias','S1000002'],['número de pedido 1000002','S1000002'],['uno cero cero cero cero cero dos','S1000002']]) assert.equal(read(s).number,n,s);
console.log('PASS an order number as the whole reply is read as before');
const desk=steps.find(s=>s.id==='dk_read');
assert.ok(desk.value.includes(step.value.slice(step.value.indexOf('const lone='),step.value.indexOf('if(said){'))),'the desk reader reads order numbers the same way');
console.log('PASS the order desk reader has the same rule');
// The refusal names a list only when one was shown.
const result=steps.find(s=>s.id==='order_reply_result');
const message=(shown,es)=>{const cargo={orderListShown:shown};new Function('cargo','read','value','subject','return '+result.value)(cargo,{invalid:true},'2','x');return es?cargo.inputCheck.message_es:cargo.inputCheck.message;};
assert.equal(message(true),'Please choose one order from the list shown.');assert.equal(message(true,true),'Elija un solo pedido de la lista mostrada.');
assert.equal(message(false),'Which order do you mean? Please tell me its order number.');assert.equal(message(false,true),'¿De qué pedido se trata? Por favor dígame su número de pedido.');
console.log('PASS "the list shown" is said only when a list was shown');
