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
assert.deepEqual(withHandler.filter(c=>c.key!=='late'),choices.filter(c=>c.key!=='late'),'every other choice unchanged');
assert.equal(handler.callType,'reboot');assert.equal(handler.value,'{{cargo.shopifyOptions.late_flow}}');
assert.deepEqual(handler.parameters,{order:'{{cargo.orderFocus}}',said:'{{value}}'});
const lateCase=flat.find(s=>s.id==='order_reply_late');
assert.deepEqual(Object.keys(lateCase.branches),["condition: !!response && response.key === 'late' && !!(cargo.shopifyOptions && cargo.shopifyOptions.late_flow)",'default']);
console.log('PASS a tenant late handler takes a late pick, with the order and the reply; without one nothing changes');
