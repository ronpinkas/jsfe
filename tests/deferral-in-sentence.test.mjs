/** "Tomorrow" or "later" inside a sentence is not a whole NO at a question that takes whole replies: the reply ranker reads it. */
import assert from 'node:assert/strict';
import {matchInputs} from '../dist/helpers/index.js';
import {isDeferralInSentence} from '../dist/helpers/answer.js';
const choices=[{key:'pay',phrases:['pay','pagar'],exact:true},{key:'link',phrases:['link'],exact:true},{key:'done',phrases:['no','never mind'],exact:true}];
const read=(said,whole=true)=>matchInputs(said,[{form:'f',name:'route',profile:{kind:'choice',whole_phrases:whole,choices}}],{form:'f',name:'route'},'').hits.map(h=>h.value);
for(const said of ['When will it post if I pay tomorrow?','¿Cuándo se refleja si pago mañana?','Is there a fee if I pay later?','¿Me cobran recargo si pago después?','what if I pay next week?','I will pay tomorrow','no está, llame mañana'])
   assert.deepEqual(read(said),[],said);
for(const said of ['tomorrow','mañana','not now','ahora no','no, tomorrow','no, gracias, mañana','not now, tomorrow','maybe later','más tarde, gracias','later please','no','never mind'])
   assert.deepEqual(read(said),said==='más tarde, gracias'?[]:['done'],said);
assert.deepEqual(read('When will it post if I pay tomorrow?',false),['done'],'a question that does not take whole replies reads as before');
assert.equal(isDeferralInSentence('tomorrow'),false);assert.equal(isDeferralInSentence('I can pay it tomorrow'),true);assert.equal(isDeferralInSentence('pay'),false);
console.log('deferral in a sentence: all checks passed');
