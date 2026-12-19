/**
 * A contextual DISPATCH may name the reply it judges (`responseInput`, owner 2026-12-19). Prod 2026-12-19 11:38 PT, WhatsApp
 * (Curacao, the Shopify order follow-up): the follow-up's check kept the caller's "Hello when is the delivery date" as its
 * value, called the identity gate, and on return its DISPATCH ranked the turn's own input, the verification code "434256"
 * the gate had just consumed: "Which order do you mean?". With `responseInput` the flow supplies the reply: the ranker,
 * argument extraction and a new request's intent detection read it. Absent, the turn's own input is judged, as before. No network.
 */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const gate={id:'Gate',name:'Gate',description:'Verify',version:'1.0.0',variables:{code:{type:'string',value:''}},steps:[
 {id:'code_ask',type:'SAY-GET',variable:'code',value:'Type the code.'}]};
const follow=(supplied)=>({id:'Follow',name:'Follow',description:'Order follow-up',primary:true,version:'1.0.0',variables:{reply:{type:'string',value:''},response:{type:'object',value:{}}},steps:[
 {id:'ask',type:'SAY-GET',variable:'reply',value:'Anything else about the order?'},
 {id:'verify',type:'FLOW',value:'Gate',callType:'call'},
 {id:'read',type:'DISPATCH',onResponse:'continue',responseContext:'Anything else about the order?',...(supplied?{responseInput:'{{reply}}'}:{}),
  responseParameters:[{name:'ask',type:'string',description:'What the caller asks about the order'}],responseVariable:'response'},
 {id:'end',type:'SAY',value:'[asked {{response.ask}}]'}]});
const track={id:'Track',name:'Track',description:'Track an order',primary:true,version:'1.0.0',steps:[{id:'t',type:'SAY',value:'[track]'}]};
function setup(rank,supplied){
 const calls=[];
 const callback=async(system,user,schema,request)=>{
  calls.push(structuredClone(request));
  if(request?.task==='rank_reply')return JSON.stringify({option:rank});
  if(request?.stage===1)return JSON.stringify({flowName:'Track'});
  return JSON.stringify({parameters:{ask:'delivery'}});
 };
 const engine=new WorkflowEngine(quiet,callback,[follow(supplied),gate,track],[],{...STANDARD_FUNCTIONS},{},false,'en');
 engine.disableCommands();engine.intentDetection='two-stage';
 let session=engine.initSession('test',crypto.randomUUID(),'en');
 const say=async(content,start)=>{session=await engine.updateActivity({role:'user',content,...(start?{start:{flow:start}}:{})},JSON.parse(JSON.stringify(session)));return session.response;};
 return {calls,say,engine};
}
let checks=0;async function test(name,fn){await fn();checks++;console.log('PASS '+name);}
const REPLY='Hello when is the delivery date',CODE='434256';

await test('the supplied reply is ranked and its arguments extracted, not the gate\'s code',async()=>{
 const t=setup('answers',true);
 await t.say('start','Follow');
 assert.match(await t.say(REPLY),/Type the code/);
 t.calls.length=0;
 assert.match(await t.say(CODE),/\[asked delivery\]/);
 assert.equal(t.calls.find(c=>c?.task==='rank_reply').input,REPLY,'the ranker reads the supplied reply');
 assert.equal(t.calls.find(c=>c?.stage===2).input,REPLY,'extraction reads the supplied reply');
});

await test('a new request is detected from the supplied reply',async()=>{
 const t=setup('new_request',true);
 await t.say('start','Follow');
 await t.say(REPLY);
 t.calls.length=0;
 assert.match(await t.say(CODE),/\[track\]/);
 assert.equal(t.calls.find(c=>c?.stage===1).input,REPLY,'intent detection reads the supplied reply');
 assert.deepEqual(t.calls.find(c=>c?.stage===1).conversation,[{role:'assistant',content:'Anything else about the order?'}],'with the question it answered, not the gate\'s code question');
});

await test('without responseInput a new request reads the last flow exchange, as before',async()=>{
 const t=setup('new_request',false);
 await t.say('start','Follow');
 await t.say(REPLY);
 t.calls.length=0;
 await t.say(CODE);
 const stage1=t.calls.find(c=>c?.stage===1);
 assert.equal(stage1.input,CODE);
 assert.ok(stage1.conversation.some(e=>e.role==='assistant'&&/Type the code/.test(e.content)),JSON.stringify(stage1.conversation));
});

await test('without responseInput the turn\'s own input is judged, as before',async()=>{
 const t=setup('answers',false);
 await t.say('start','Follow');
 await t.say(REPLY);
 t.calls.length=0;
 await t.say(CODE);
 assert.equal(t.calls.find(c=>c?.task==='rank_reply').input,CODE);
});

await test('responseInput is a contextual attribute: a non-empty string, only with onResponse continue',async()=>{
 const v=(steps)=>new WorkflowEngine(quiet,async()=>'{}',[{id:'V',name:'V',description:'v',primary:true,version:'1.0.0',variables:{reply:{type:'string',value:''}},steps},gate,track],[],{...STANDARD_FUNCTIONS},{},false,'en').validateFlow('V').errors;
 assert.deepEqual(v([{id:'d',type:'DISPATCH',onResponse:'continue',responseContext:'Q?',responseInput:'{{reply}}'}]),[]);
 assert.ok(v([{id:'d',type:'DISPATCH',responseInput:'{{reply}}'}]).some(e=>/responseInput requires onResponse/.test(e)));
 assert.ok(v([{id:'d',type:'DISPATCH',onResponse:'continue',responseContext:'Q?',responseInput:''}]).some(e=>/responseInput must be a non-empty string/.test(e)));
});
console.log(`dispatch responseInput: all ${checks} checks passed`);
