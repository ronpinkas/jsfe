/** An order number that is under another email or phone is not found for this customer, so the shared question (another contact,
 * a tracking number, a store purchase) is asked (owner 2026-12-23; prod 12-23 05:39 S1459270 ended with "I wasn't able to help").
 * A failed service is still a failed service. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const steps=xs=>xs.flatMap(s=>[s,...steps(Object.values(s.branches || {}))]);
const all=flows.flatMap(f=>steps(f.steps)).filter(s=>s.id==='detail_not_found');
assert.equal(all.length,1);
const missing=(result)=>new Function('result',`return (${all[0].value});`)(result);
assert.equal(missing({success:false,identifierMismatch:true,error:'Order contact does not match the verified identifier.'}),true);
assert.equal(missing({success:false,notFound:true}),true);
for(const r of [null,{success:false,error:'HTTP 503'},{success:true,order:null},{success:true,order:{}}])assert.equal(missing(r),false,JSON.stringify(r));
console.log('PASS an order under another contact gets the not-found question; an outage does not');
