/** A bare order number inside a sentence ("Cuando llegan 1453994") is the order when it names exactly one listed order
 * (owner 2026-12-05; prod WhatsApp 12-04 14:12 dropped it and answered about another order). Any other bare number in a
 * sentence is still not an order. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const flows=JSON.parse(readFileSync(new URL('../flows/shopify.flows.json',import.meta.url)));
const step=flows.flatMap(f=>f.steps||[]).find(s=>s.id==='order_reply_read');
const {findNumbers,assignNumbers,pickWholeChoice}=STANDARD_FUNCTIONS;
const orders=[{orderNumber:'S1453643'},{orderNumber:'S1453994'}];
const read=value=>new Function('value','cargo','findNumbers','assignNumbers','pickWholeChoice','return '+step.value)(value,{shopifyOrders:{orders},orderDetails:{}},findNumbers,assignNumbers,pickWholeChoice);
assert.equal(read('Cuando llegan 1453994').number,'S1453994');
assert.equal(read('Cuando llegan 1453994').index,1);
console.log('PASS a listed order number without its S, inside a sentence, is that order');
assert.equal(read('I paid 250000 for it').number,'');
console.log('PASS a bare number in a sentence that names no listed order is not an order');
assert.equal(read('1453643').number,'S1453643');
console.log('PASS the whole answer as a number is read as before');
