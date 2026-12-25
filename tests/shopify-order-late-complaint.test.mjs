/** At the order follow-up, a complaint that the order is late is its own choice, `late`, which leaves as a new request so
 * intent detection routes it to the tenant's ticket flow (owner 2026-12-18; until then `other` took it and the Guru answered,
 * owner 2026-12-06). `other` never claims a request for a person or to open a case (owner 2026-12-18; prod 12-18: a late
 * complaint asking for a human and a case was picked as `other`). A tenant may name its own late handler
 * (cargo.shopifyOptions.late_flow, owner 2026-12-19): a `late` pick then starts it, with the order and the reply, and no
 * longer routes as a new request (prod 12-19: intent detection sent the complaint back to order tracking). */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const flow=flows.find(f=>f.id==='shopify-ql-order-reply-check');
const choices=flow.variables.order_other.value;
const late=choices.find(c=>c.key==='late'),other=choices.find(c=>c.key==='other');
assert.ok(late,'a late choice is declared');assert.equal(late.route,'new_request','a late pick leaves as a new request');
assert.match(late.label,/late/);assert.match(late.label,/not shipped or arrived/);
console.log('PASS a late-order complaint is the `late` choice, routed as a new request');
assert.doesNotMatch(other.label,/late|has not shipped|it has been a week/,'other no longer names a late complaint');
assert.match(other.label,/never a request to speak to a person/);assert.match(other.label,/open a case, ticket or complaint/);
assert.equal(other.route,undefined,'other still returns to the Guru');
console.log('PASS `other` names neither a late complaint nor a request for a person or a case');
const steps=xs=>xs.flatMap(s=>[s,...steps(Object.values(s.branches || {}))]);
assert.ok(steps(flow.steps).some(s=>s.type==='DISPATCH' && s.responseChoices==='order_other'),'the follow-up DISPATCH offers these choices');
assert.equal(flows.filter(f=>f.variables?.order_other).length,1,'one declaration of the order choices');
console.log('PASS the follow-up DISPATCH offers them, declared once');
const flat=steps(flow.steps),ids=flat.map(s=>s.id);
const choiceStep=flat.find(s=>s.id==='order_reply_late_choice'),handler=flat.find(s=>s.id==='order_reply_late_handler');
assert.ok(ids.indexOf('order_reply_late_choice')<ids.indexOf('order_reply_dispatch'),'the choices are set before the DISPATCH');
const set=(cargo)=>new Function('cargo','order_other','return ('+choiceStep.value+');')(cargo,structuredClone(choices));
assert.equal(set({}).find(c=>c.key==='late').route,'new_request','no handler: late routes as a new request');
assert.equal(set({shopifyOptions:{pickup_flow:'x'}}).find(c=>c.key==='late').route,'new_request','other options: unchanged');
const withHandler=set({shopifyOptions:{late_flow:'tenant-late'}});
assert.equal(withHandler.find(c=>c.key==='late').route,undefined,'a handler: late stays in the flow');
assert.deepEqual(withHandler.filter(c=>!['late','problem'].includes(c.key)),choices.filter(c=>!['late','problem'].includes(c.key)),'every other choice unchanged');
// Both complaints also read which order they are about (owner 2026-12-24): one about other orders was filed under the one being discussed.
for(const key of ['late','problem'])assert.deepEqual(withHandler.find(c=>c.key===key).parameters.map(p=>p.name).slice(-3),['order_number','order_position','which'],key);
assert.equal(set({}).find(c=>c.key==='late').parameters,undefined,'no handler: a late complaint is routed, nothing is read from it');
assert.equal(handler.callType,'reboot');assert.equal(handler.value,'{{cargo.shopifyOptions.late_flow}}');
assert.deepEqual(handler.parameters,{order:'{{complaint.order}}',said:'{{value}}'});
const lateCase=flat.find(s=>s.id==='order_reply_late');
assert.deepEqual(Object.keys(lateCase.branches),["condition: !!cargo.orderOffer && (offer_reply === 'file' || !!response && response.key === 'late' && !complaint.ask && complaint.order === cargo.orderFocus)","condition: !!response && response.key === 'late' && !complaint.ask && !!(cargo.shopifyOptions && cargo.shopifyOptions.late_flow)",'default']);
console.log('PASS a tenant late handler takes a late pick, with the order and the reply; without one nothing changes');

// The desk raises a late order itself (owner 2026-12-22): only for a tenant with a late handler and a late_check, once per order.
const helpers=await import('../dist/helpers/index.js');
const desk=steps(flows.find(f=>f.id==='shopify-ql-order-desk').steps);
const offerStep=desk.find(s=>s.id==='dk_late_offer'),old12=new Date(Date.now()-12*864e5).toISOString();
const offer=(order,{options={late_flow:'x',late_check:{days:1,cutoff:'17:00',timezone:'America/Los_Angeles'}},ask='details',tracks,offered}={})=>{
 const cargo={shopifyOptions:options,orderFocus:'S1',orderAsk:ask,orderOffered:offered,orderDetails:{S1:{order:{orderNumber:'S1',createdAt:old12,fulfillmentStatus:'UNFULFILLED',...order}}},orderShipmentTracking:{S1:tracks || {}}};
 new Function('cargo','businessDaysPassed','todayIn','yesNoKeys',`return (${offerStep.value});`)(cargo,helpers.businessDaysPassed,helpers.todayIn,helpers.yesNoKeys);return cargo.orderOffer;};
assert.equal(offer({}).kind,'unshipped');
assert.equal(offer({},{options:{late_flow:'x'}}),null,'no late_check: nothing is raised');
assert.equal(offer({},{options:{late_check:{days:1}}}),null,'no late handler: nothing is raised');
assert.equal(offer({},{offered:{S1:'unshipped'}}),null,'raised once per order');
assert.equal(offer({createdAt:new Date().toISOString()}),null,'placed today');
for(const o of [{cancelled:true},{financialStatus:'REFUNDED'},{fulfillmentStatus:'SCHEDULED'},{fulfillmentOrders:[{deliveryMethod:'PICK_UP'}]}])assert.equal(offer(o),null,JSON.stringify(o));
const pack=(...n)=>({fulfillmentStatus:'FULFILLED',fulfillments:n.map(number=>({estimatedDelivery:'2026-01-05T00:00:00Z',tracking:[{number}]}))});
assert.equal(offer(pack('A'),{ask:'delivery'}).kind,'overdue');
assert.equal(offer(pack('A')),null,'the carrier was not asked: nothing is claimed');
assert.equal(offer(pack('A'),{ask:'track',tracks:{A:{success:true,status:'DE'}}}),null,'delivered');
assert.match(offer(pack('A','B'),{ask:'delivery',tracks:{A:{success:true,status:'DE'}}}).question,/^A package was due January 5/,'one package of two is late');
assert.equal(desk.find(s=>s.id==='dk_selection_scope').value.includes('cargo.orderOffer=null'),true,'the order list withdraws the offer');
console.log('PASS the desk raises a late order itself, only where it is true and the tenant can take it');
