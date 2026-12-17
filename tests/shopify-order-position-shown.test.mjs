/** A list position picks an order only at the question that displayed the list (owner 2026-12-16; prod web 2026-12-16 20:37:
 * at "¿Algo más sobre el pedido S1000001?", "El paquete 2 se entrega mañana 17" was read as list position 2 by the parameter
 * stage and answered about another order, S1000002). At the follow-up a selection is by order number or attribute only. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const steps=flows.flatMap(f=>f.steps||[]);
const byId=id=>steps.find(s=>s.id===id);
const {findNumbers,assignNumbers,pickWholeChoice}=STANDARD_FUNCTIONS;
const orders=[{orderNumber:'S1000001'},{orderNumber:'S1000002'},{orderNumber:'S1000003'}];
const run=(expr,vars)=>new Function(...Object.keys(vars),'return '+expr)(...Object.values(vars));
const read=(id,value,orderListShown)=>run(byId(id).value,{value,answer:value,reply_context:null,cargo:{shopifyOrders:{orders},orderDetails:{},orderListShown},findNumbers,assignNumbers,pickWholeChoice});
for (const id of ['order_reply_read','dk_read']) {
   for (const shown of [true,undefined]) assert.equal(read(id,'2',shown).number,'S1000002',`${id} list shown (${shown})`);
   const r=read(id,'2',false); assert.equal(r.index,-1,id); assert.equal(r.number,'',id); assert.equal(r.invalid,undefined,id);
   assert.equal(read(id,'S1000002',false).number,'S1000002',`${id} order number at the follow-up`);
}
console.log('PASS the lexical readers take a whole-reply position only when the list was displayed');
const interpret=byId('order_reply_interpret').value;
const pick=(response,orderListShown)=>run(interpret,{read:{ask:'',index:-1,number:'',done:false},response,shown:orders,cargo:{orderListShown,orderFocus:'S1000001',orderDetails:{S1000001:{success:true}}}});
assert.equal(pick({ask:'delivery',order_position:'2'},undefined).number,'S1000002');
const r=pick({ask:'delivery',order_position:'2'},false);
assert.equal(r.number,'',JSON.stringify(r)); assert.equal(r.ask,'delivery'); assert.equal(r.invalid,undefined);
assert.equal(pick({ask:'delivery',order_number:'S1000002'},false).number,'S1000002');
console.log('PASS the parameter stage selects by position only when the list was displayed; by number always');
const offers=byId('dk_follow_up_offers').value, scope=byId('dk_selection_scope').value;
const cargo={orderFocus:'S1000001',orderDetails:{},orderAsk:'delivery'};
run(scope,{cargo,selection:{key:''}}); assert.equal(cargo.orderListShown,true);
run(scope,{cargo,selection:{key:'S1000001'}}); assert.equal(cargo.orderListShown,false);
cargo.orderListShown=true; const o=run(offers,{cargo}); assert.equal(cargo.orderListShown,false); assert.equal(typeof o.en,'string');
console.log('PASS the list question marks the list shown; the follow-up marks it not shown');
