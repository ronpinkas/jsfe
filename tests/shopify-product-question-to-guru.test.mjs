/** At the product follow-up, a question about a shown product that the listing cannot answer (what it does, its size, whether it is
 * authentic) is its own choice, `other`, and the turn is the host's (owner 2026-12-30), as at the order follow-up. Without the
 * choice the ranker took it as a fact about the listing, and the same name, price and stock were said again. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const flow=flows.find(f=>f.id==='shopify-ql-product-dialog-validate');
const steps=xs=>xs.flatMap(s=>[s,...steps(Object.values(s.branches || {}))]);
const choices=flow.variables.pd_choices.value,other=choices.find(c=>c.key==='other'),flat=steps(flow.steps);
assert.ok(other,'the choice is declared');assert.equal(other.route,undefined,'it returns to the host, it is not a new request');assert.equal(other.after_answers,undefined,'its rule is read before `answers`');
assert.match(other.label,/never a request for another product, color or size/);assert.match(other.label,/never about returns, delivery or paying/);
const ask=flat.find(s=>s.id==='product_dialog_context');
assert.equal(ask.responseChoices,'pd_choices');assert.match(ask.responseRules.answers,/also to buy it/,'buying a shown product still picks it');
const ids=flow.steps.map(s=>s.id),i=ids.indexOf('product_dialog_unanswerable');
assert.ok(i>ids.indexOf('product_dialog_classify')&&i<ids.indexOf('product_dialog_valid'),'read right after the ranker, before the reply is validated');
const [when]=Object.keys(flow.steps[i].branches),out=flow.steps[i].branches[when];
assert.deepEqual([out.type,out.value,out.outcome,out.reason],['RETURN',"''",'resolved','product_question_unanswerable']);
const taken=response=>new Function('response','return '+when.replace('condition:',''))(response);
assert.equal(taken({key:'other'}),true);for(const r of [null,{asked:'price'},{key:'search'},{key:'done'}])assert.equal(taken(r),false,JSON.stringify(r));
console.log('PASS a product question the listing cannot answer goes to the host');
