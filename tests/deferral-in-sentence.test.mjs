/** "Tomorrow" or "later" inside a sentence is not a whole NO at a question that takes whole replies: the reply ranker reads it. */
import assert from 'node:assert/strict';
import {matchInputs} from '../dist/helpers/index.js';
import {pickChoice} from '../dist/helpers/answer.js';
const choices=[{key:'pay',phrases:['pay','pagar'],exact:true},{key:'link',phrases:['link'],exact:true},{key:'done',phrases:['no','never mind'],exact:true}];
const read=(said,whole=true)=>matchInputs(said,[{form:'f',name:'route',profile:{kind:'choice',whole_phrases:whole,choices}}],{form:'f',name:'route'},'').hits.map(h=>h.value);
for(const said of ['When will it post if I pay tomorrow?','¿Cuándo se refleja si pago mañana?','Is there a fee if I pay later?','¿Me cobran recargo si pago después?','what if I pay next week?','I will pay tomorrow','no está, llame mañana','maybe later','más tarde, gracias'])
   assert.deepEqual(read(said),[],said);
for(const said of ['tomorrow','mañana','not now','ahora no','no, tomorrow','no, gracias, mañana','not now, tomorrow','later please','no','never mind'])
   assert.deepEqual(read(said),['done'],said);
assert.deepEqual(read('When will it post if I pay tomorrow?',false),['done'],'a question that does not take whole replies reads as before');
assert.equal(pickChoice('I can pay it tomorrow',choices,false),'done','without whole-reply matching, as before');
assert.equal(pickChoice('I can pay it tomorrow',choices,false,true),'');assert.equal(pickChoice('tomorrow, thanks',choices,false,true),'done');
const soft=[{key:'yes',phrases:[]},{key:'no',phrases:[]},{key:'not_available',phrases:['not here']}];
const passed=said=>matchInputs(said,[{form:'f',name:'party',profile:{kind:'choice',whole_phrases:true,choices:soft}}],{form:'f',name:'party'},pickChoice(said,soft,true)).hits.map(h=>h.value);
assert.deepEqual(passed('she is away, call back later'),[],'the pick of the question itself is held to the same rule');assert.deepEqual(passed('not now'),['no']);
console.log('deferral in a sentence: all checks passed');
