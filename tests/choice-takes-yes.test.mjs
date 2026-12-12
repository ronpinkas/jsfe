// choice.takes_yes: at an offer worded as help ("I can help with your payment, say PAY or LINK"), a whole-answer YES picks
// the choice that takes it, only while that question is asked (owner 2026-12-12; prod CA190adb86 "Yes." / "Sí." refused).
import assert from 'node:assert/strict';
import {resolveFormInputs,openFormInstance,formInputChain} from '../dist/helpers/form-state.js';
import {matchInputs} from '../dist/helpers/match-inputs.js';
let checks=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const route=(takes)=>({name:'route',profile:{kind:'choice',whole_phrases:true,choices:[{key:'pay',phrases:['pay','pagar'],exact:true,current_only:true,...(takes?{takes_yes:true}:{})},{key:'link',phrases:['link','enlace'],exact:true,current_only:true}]}});
const pick=(text,{takes=true,current='route'}={})=>{const cargo={};const id=openFormInstance(cargo,'payment',resolveFormInputs([route(takes),{name:'note',profile:{kind:'choice',choices:[{key:'a',phrases:['alpha']}]}}]));const chain=formInputChain(cargo.forms,id,cargo);return matchInputs(text,chain,{form:id,name:current}).hits.filter(h=>h.name==='route').map(h=>h.value);};
for(const yes of ['Yes.','Sí.','Si','Yeah','Yes please','Sí, por favor','Sí, está bien','Ok.','Okay','Claro','Bueno']) eq(pick(yes),['pay'],`"${yes}" picks the choice that takes a YES`);
eq(pick('Yes, send me the link'),[],'a YES with other words is not a whole YES: never PAY (the reply ranker reads it, as before)');
eq(pick('No.'),[],'NO picks nothing');
eq(pick('Not yet'),[],'a negated answer is no YES');
eq(pick('Yes.',{takes:false}),[],'without takes_yes a YES picks nothing (unchanged)');
eq(pick('Yes.',{current:'note'}),[],'only while its question is asked');
eq(pick('PAY'),['pay'],'the choice\'s own phrase still picks it');
eq(pick('LINK'),['link'],'the other choice still picks itself');
console.log(`choice-takes-yes: ${checks} checks PASS`);
