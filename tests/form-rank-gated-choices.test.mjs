/** A choice input whose `when` is undecided is not offered to the reply ranker at another question (owner 2026-12-07; prod
 * 2026-12-06 CAb4258a: the refund types were offered at the ServiceCase topic menu, "purchase" won, filled nothing, and the
 * menu repeated). Once its gate holds it is offered as before; the word reader still reads it in the same answer as its gate. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(...a){if(process.env.DBG)console.log('ERR',...a);}};
let checks=0;
const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const inputs=(exact=true)=>[
 {name:'topic',label:'topic',question:'Say CARD, REFUND, or GENERAL.',profile:{kind:'choice',choices:[{key:'card',phrases:['card'],exact},{key:'refund',phrases:['refund'],exact},{key:'general',phrases:['general'],exact}]}},
 {name:'refund_of',label:'refund type',when:{topic:'refund'},reset_on:['topic'],question:'Is the refund for a PURCHASE or a FEE?',profile:{kind:'choice',choices:[{key:'purchase',label:'the refund is for a purchase: money back for something bought',phrases:['purchase'],exact},{key:'fee',phrases:['fee'],exact}]}},
 {name:'detail',label:'details',question:'Tell me more.',profile:{kind:'text',narrative:true}}];
function fixture(pick,exact=true){
 const form=defineForm({id:'case',name:'Case',primary:true,description:'Case',contract:{summary:'Case'},inputs:inputs(exact),after:[{id:'done',type:'SET',variable:'noop',value:'(cargo.done=structuredClone(cargo.forms[form_instance].values),true)'}]});
 const offered=[];
 const ai=async(_s,_u,_schema,r)=>{if(r?.task==='rank_reply'){offered.push(r.options);const o=pick(r.options);assert.ok(r.options.includes(o),`unoffered ${o}`);return JSON.stringify({option:o});}
  if(r?.task==='extract_parameters')return JSON.stringify({parameters:{}});return JSON.stringify({flowName:'None'});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();engine.intentDetection='two-stage';
 let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=false;
 return {offered,get done(){return session.cargo.done;},get values(){return session.cargo.forms[session.cargo.formTasks.case]?.values||{};},async say(content,start){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start:{flow:'case',arguments:{}}}:{})},session)));return session.response||'';}};
}
await test('at the topic question the gated refund types are not offered',async()=>{
 const t=fixture(o=>o.includes('choice:purchase')?'choice:purchase':'choice:general');await t.say('start',true);
 await t.say('I need to return an item I bought');
 assert.ok(t.offered.length,'the ranker was asked');
 assert.ok(!t.offered[0].includes('choice:purchase')&&!t.offered[0].includes('choice:fee'),JSON.stringify(t.offered[0]));
 assert.ok(t.offered[0].includes('choice:card')&&t.offered[0].includes('choice:general'),'the question\'s own choices stay');
 assert.equal(t.values.topic,'general');assert.equal(t.values.refund_of,undefined);
});
await test('once REFUND is chosen its question offers PURCHASE and FEE',async()=>{
 const t=fixture(o=>o.includes('choice:purchase')?'choice:purchase':'answers');await t.say('start',true);
 const r=await t.say('refund');assert.equal(t.values.topic,'refund');assert.match(r,/PURCHASE or a FEE/);
 await t.say('money back for the thing I bought');
 assert.ok(t.offered.at(-1).includes('choice:purchase'));assert.equal(t.values.refund_of,'purchase');
});
await test('the word reader still fills both from one answer (no ranker call)',async()=>{
 const t=fixture(()=>'answers',false);await t.say('start',true);
 await t.say('refund for a purchase');
 assert.equal(t.offered.length,0);assert.equal(t.values.topic,'refund');assert.equal(t.values.refund_of,'purchase');
});
console.log(`form rank gated choices: all ${checks} checks passed`);
