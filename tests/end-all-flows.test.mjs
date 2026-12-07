/** engine.endAllFlows(session, reason) (owner 2026-12-07): the host ends every flow outside a turn the way the global exit does
 * inside one: the top flow declares user_aborted with the reason, transactions finalize, stacks / queued messages / the
 * tentative flag clear, and the cargo stays (prod 12-06: a goodbye mid card entry dropped the call's session, so the rest of
 * the call was a TEXT session that said "type"). No network calls. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const form=defineForm({id:'pay',name:'Pay',primary:true,description:'Make a payment',contract:{summary:'Make a payment'},inputs:[{name:'zip',label:'ZIP code',profile:{kind:'digits',min:5,max:5},question:'How much?',question_es:'¿Cuánto?'}]});
const ai=async(system,user,schema,r)=>(r && r.task==='rank_reply')?JSON.stringify({option:'answers'}):null;
const engine=new WorkflowEngine({info(){},debug(){},warn(){},error(){}},ai,linkFormSchemas([...FLOWS,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
const fresh=()=>{const s=engine.initSession('synthetic',crypto.randomUUID(),'en');Object.assign(s.cargo,{voice:true,verb:'say',verb_es:'diga',otpVerified:true});return s;};
const say=async(session,content,start)=>{const next=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start:{flow:'pay',arguments:{}}}:{})},session)));return {session:next,reply:String(next.response||'')};};
const active=s=>(s.flowStacks||[]).flat().length;

await test('every flow ends: user_aborted with the reason, nothing queued, the cargo kept',async()=>{
 let s=fresh();({session:s}=await say(s,'start',true));assert.ok(active(s)>0,'a flow is waiting');
 engine.endAllFlows(s,'goodbye');
 assert.equal(active(s),0);
 assert.equal(s.lastFlowOutcome?.outcome,'user_aborted');assert.equal(s.lastFlowOutcome?.reason,'goodbye');
 assert.deepEqual(s.globalAccumulatedMessages,[]);assert.equal(s.hasTentativeFlowInit,false);
 assert.equal(s.cargo.voice,true);assert.equal(s.cargo.verb,'say');assert.equal(s.cargo.verb_es,'diga');assert.equal(s.cargo.otpVerified,true);
});
await test('the next request starts its flow and its first question is said',async()=>{
 let s=fresh();({session:s}=await say(s,'start',true));engine.endAllFlows(s,'goodbye');
 const next=await say(s,'start',true);
 assert.match(next.reply,/How much\?/);assert.ok(active(next.session)>0);
});
await test('a session with no flow: nothing ends, nothing is stamped',async()=>{
 const s=fresh();engine.endAllFlows(s,'goodbye');assert.equal(active(s),0);assert.equal(s.lastFlowOutcome,undefined);assert.equal(s.cargo.voice,true);
});
console.log(`end-all-flows: ${checks} checks passed`);
