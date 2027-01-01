/** At the order and product questions the facts we hold are listed once, exactly, in both the `answers` rule and the `other`
 * choice: a listed fact is answered, any other question of the same class is the host's (RETURN), anything else leaves
 * (new_request) (owner 2027-01-01). The unknown side never lists examples of what we cannot answer. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const steps=xs=>xs.flatMap(s=>[s,...steps(Object.values(s.branches || {}))]);
for(const [id,variable,out] of [['shopify-ql-order-reply-check','order_other','order_question_unanswerable'],['shopify-ql-product-dialog-validate','pd_choices','product_question_unanswerable']]){
  const flow=flows.find(f=>f.id===id),all=steps(flow.steps),rules=all.find(s=>s.responseRules).responseRules;
  const other=flow.variables[variable].value.find(c=>c.key==='other');
  const facts=/none of these facts: ([^;]+);/.exec(other.label)?.[1];
  assert.ok(facts,`${id}: the unknown choice is the complement of a list`);
  assert.match(other.label,/^asks any other question about/);assert.doesNotMatch(other.label,/such as what|such as a/);
  assert.ok(rules.answers.includes(facts),`${id}: both sides name the same facts`);
  assert.match(rules.answers,/Should NOT be selected for any other question/);
  assert.match(rules.new_request,/clearly asks? for something other than|clearly asks for something other than/);
  const exit=all.find(s=>s.reason===out);assert.deepEqual([exit.type,exit.value],['RETURN',"''"]);
}
console.log('PASS known facts, other questions of the class and unrelated requests are three outcomes');
