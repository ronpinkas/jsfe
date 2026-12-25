/** At the order follow-up, a problem with an order, received or not yet (ordered by mistake, missing, wrong or damaged item, or a
 * package shown as delivered that never came) is its own choice, `problem` (owner 2026-12-22; prod 12-22: "Missing item." went to the Guru, which
 * could do nothing). A tenant names its handler (cargo.shopifyOptions.problem_flow), started with the order, the reply and the
 * item it names; without one the caller gets the configured support contact. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const flow=flows.find(f=>f.id==='shopify-ql-order-reply-check'),choices=flow.variables.order_other.value;
const problem=choices.find(c=>c.key==='problem'),other=choices.find(c=>c.key==='other');
assert.ok(problem);assert.equal(problem.route,undefined,'it stays in the flow');assert.match(problem.label,/received, not yet or cancelled: they ordered the wrong item/);
assert.deepEqual(problem.parameters.map(p=>p.name),['item']);
// "Report a problem with it", the follow-up's own words, names no item: it was extracted as the order, so what is wrong was never asked (owner 2026-12-24).
// Live on both extractors (gpt-oss-120b), 28 phrases x 5: 271 of 280 right with this wording, 92 of 132 with the one before.
assert.match(problem.parameters[0].description,/only says there is a problem \('report a problem with it', 'un problema con el pedido'.*names nothing, and neither does the order itself, an order number or 'it': then it is empty\.$/);
assert.doesNotMatch(other.label,/missing items|wrong address|never arrived/,'`other` no longer names a problem');
console.log('PASS a problem with an order is the `problem` choice, and `other` no longer names it');
const steps=xs=>xs.flatMap(s=>[s,...steps(Object.values(s.branches || {}))]),flat=steps(flow.steps),step=id=>flat.find(s=>s.id===id);
const branches=Object.keys(step('order_reply_problem').branches),picks=(cargo,response,ask=false)=>branches.findIndex(b=>b==='default' || new Function('cargo','response','complaint','return ('+b.replace('condition: ','')+')')(cargo,response,{ask,order:'S1'}));
assert.equal(picks({shopifyOptions:{problem_flow:'x'}},{key:'problem'}),0,'the handler');
assert.equal(picks({},{key:'problem'}),1,'no handler: support contact');
for(const options of [{problem_flow:'x'},undefined])assert.equal(picks({shopifyOptions:options},{key:'problem'},true),2,'another order, or several, said: asked which first');
for(const response of [null,{key:'late'},{key:'other'},{ask:'track'}])assert.equal(picks({shopifyOptions:{problem_flow:'x'}},response),2,'anything else passes');
assert.deepEqual(step('order_reply_problem_handler').parameters,{order:'{{complaint.order}}',said:'{{value}}',item:'{{problem_item}}'});
assert.equal(step('order_reply_problem_handler').value,'{{cargo.shopifyOptions.problem_flow}}');assert.equal(step('order_reply_problem_support').value,'contact-support');
const support=JSON.parse(readFileSync(new URL('../flows/system.flows.json',import.meta.url))).find(f=>f.id==='contact-support').steps,said=(es,opening)=>new Function('cargo','contact_info','contact_info_es','opening_prompt','opening_prompt_es','return '+support.find(s=>s.id==='set_support_message'+es).value)({support_context:'order S1',support_context_es:'pedido S1'},'please call 555-0100','llame al 555-0100',opening,opening);
const p=step('order_reply_problem_support').parameters;
assert.match(said('',p.opening_prompt),/^I'm sorry about the problem with your order\. For assistance with your order S1, please call 555-0100\./);assert.match(said('_es',p.opening_prompt_es),/^Lamento el problema con su pedido\. Para asistencia con tu pedido S1, llame al 555-0100\./);
assert.match(said('',''),/^Sorry I couldn't help! /,'every other caller is unchanged');
console.log('PASS the tenant handler takes it with the order, the words and the item; without one, the support contact');
// Which order a complaint is about (owner 2026-12-24): the one said, else the one being discussed; another or several is asked, and the complaint kept for the order picked
const shown=[{orderNumber:'S1'},{orderNumber:'S2'},{orderNumber:'S3'}],about=(args,listShown=false,key='problem')=>{const response={key,arguments:args},cargo={orderFocus:'S2',orderListShown:listShown},a=new Function('response','shown','cargo','return '+step('order_reply_about').value)(response,shown,cargo);
 return new Function('response','about','cargo','return '+step('order_reply_complaint').value)(response,a,cargo);};
for(const key of ['problem','late']){
 assert.deepEqual(about({},false,key),{ask:false,order:'S2'});assert.deepEqual(about({which:'current'},false,key),{ask:false,order:'S2'});assert.deepEqual(about({which:'another',order_number:'s1'},false,key),{ask:false,order:'S1'});
 for(const args of [{which:'several'},{which:'several',order_number:'S1'},{which:'another'},{order_position:'1'}])assert.equal(about(args,false,key).ask,true,JSON.stringify(args));
 assert.deepEqual(about({order_position:'3'},true,key),{ask:false,order:'S3'},'a place in the list shown');assert.deepEqual(about({},true,key),{ask:false,order:''},'at the list, none said: no order is claimed');
}
const dk=steps(flows.find(f=>f.id==='shopify-ql-order-desk').steps),dkStep=id=>dk.find(s=>s.id===id);
const cargo={orderAsk:'report',orderFocus:'S3',orderReport:{kind:'problem',said:'both broken',item:''}},take=()=>new Function('cargo','return '+dkStep('dk_report').value)(cargo);
const kept=take();assert.deepEqual(kept,{context:'order S3',context_es:'pedido S3',kind:'problem',said:'both broken',item:''});assert.equal(take(),null,'handed over once');
const file=Object.keys(dkStep('dk_report_file').branches),goes=(options,report)=>file.findIndex(b=>b==='default' || new Function('cargo','report','return ('+b.replace('condition: ','')+')')({shopifyOptions:options},report));
assert.equal(goes({late_flow:'x',problem_flow:'y'},{kind:'late'}),0);assert.equal(goes({problem_flow:'y'},kept),1);assert.equal(goes({},kept),2,'no handler: support contact');assert.equal(goes({problem_flow:'y'},null),3);
console.log('PASS a complaint is about the order said; another or several is asked, and kept for the order picked');
const code=flows.find(f=>f.id==='shopify-ql-order-desk').steps.flatMap(s=>steps([s])).find(s=>s.id==='dk_follow_up_offers').value;
const offers=(status,ask,cancelled=false)=>new Function('cargo','return '+code)({orderFocus:'S1',orderAsk:ask,orderDetails:{S1:{order:{orderNumber:'S1',fulfillmentStatus:status,cancelled}}}});
assert.match(offers('FULFILLED','track').en,/ You can ask when it arrives or what is in it, or report a problem with it\.$/);
assert.match(offers('FULFILLED','track').es,/ Puede preguntar cuándo llega o qué tiene, o reportar un problema con él\.$/);
assert.equal(offers('UNFULFILLED','details').en,' You can report a problem with it.','not shipped yet: the wrong item may have been ordered (owner 2026-12-22)');
assert.equal(offers('UNFULFILLED','details').es,' Puede reportar un problema con él.');assert.equal(offers('UNFULFILLED','details',true).en,' You can report a problem with it.','a cancelled order too');
console.log('PASS it is offered for every order, not shipped yet or cancelled too');
