/** At the order follow-up, a complaint that the order is late is its own choice, `late`, which leaves as a new request so
 * intent detection routes it to the tenant's ticket flow (owner 2026-12-18; until then `other` took it and the Guru answered,
 * owner 2026-12-06). `other` never claims a request for a person or to open a case (owner 2026-12-18; prod 12-18: a late
 * complaint asking for a human and a case was picked as `other`). */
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
