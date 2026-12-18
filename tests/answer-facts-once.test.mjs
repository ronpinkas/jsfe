/** Facts said together say each sentence once (2026-12-18: two facts whose templates open with the same sentence said it twice). */
import assert from 'node:assert/strict';
import {FLOWS} from '../dist/forms/index.js';

for (const id of ['af_say_en', 'af_say_es']) {
   const step = FLOWS.flatMap((f) => f.steps || []).find((s) => s.id === id);
   assert.ok(step && /once\(af_inline/.test(step.value), `${id} joins its facts through once()`);
}
const step = FLOWS.flatMap((f) => f.steps || []).find((s) => s.id === 'af_say_es');
const source = /^\(function \(\) \{ ([\s\S]*?) var src = /.exec(step.value)[1];
const once = new Function('amountToSpeech', 'cargo', `${source}; return once;`)((v) => String(v), {});

const due = 'Su próximo pago de Cien Dólares vence el 1 de marzo.';
assert.equal(once([due, `${due} Para que llegue a tiempo, páguelo a más tardar ese día.`]), `${due} Para que llegue a tiempo, páguelo a más tardar ese día.`, 'the timing fact does not repeat the due-date sentence');
assert.equal(once(['Your balance is $10.00.', 'Your monthly payment is $5.00.']), 'Your balance is $10.00. Your monthly payment is $5.00.', 'facts with no repeat are joined as before');
assert.equal(once(['Found 2.\n1. A\nhttps://a', 'Found 2.\n1. B']), 'Found 2.\n1. A\nhttps://a Found 2.\n1. B', 'short sentences and list numbers are never dropped; a fact with no repeat keeps its line breaks');
assert.equal(once([due, due]), due, 'a fact entirely repeated says nothing more');
assert.equal(once(['Your credit limit is $3,000.00 today.', 'Your credit limit is $3,000.00 today. Available: $1,000.']), 'Your credit limit is $3,000.00 today. Available: $1,000.', 'a decimal inside a sentence is not a sentence end');
console.log('answer facts once: ok');
