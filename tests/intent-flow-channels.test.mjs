/**
 * A primary that declares `channels` is offered to intent detection only on those channels (owner 2026-12-08): a call is
 * 'voice', every other channel 'text'; a primary without `channels` is offered everywhere, as before. A department transfer
 * flow declares ['voice'], so it is started on calls and never crowds a text channel's intents. No network.
 */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const transfer={id:'iag-transfer-miki',name:'TransferMiki',description:'When callers ask for Miki or for Administration.',primary:true,channels:['voice'],version:'1',steps:[{id:'t',type:'SAY',value:'[transfer miki]'}]};
const account={id:'Account',name:'Account',description:'Account information',primary:true,version:'1',steps:[{id:'a',type:'SAY',value:'[account]'}]};
const textOnly={id:'TextOnly',name:'TextOnly',description:'Something offered on text only',primary:true,channels:['text'],version:'1',steps:[{id:'x',type:'SAY',value:'[text only]'}]};
function setup(voice,pick){
 const offered=[];
 const callback=async(system,user,schema,request)=>{
  if(request?.stage===1){offered.push(JSON.stringify([system,user,request]));return JSON.stringify({flowName:pick});}
  return JSON.stringify({parameters:{}});
 };
 const engine=new WorkflowEngine(quiet,callback,[transfer,account,textOnly],[],{...STANDARD_FUNCTIONS},{},false,'en');engine.disableCommands();engine.intentDetection='two-stage';
 let session=engine.initSession('test',crypto.randomUUID(),'en');session.cargo={...(session.cargo||{}),voice};
 return {offered,async say(content){session=await engine.updateActivity({role:'user',content},JSON.parse(JSON.stringify(session)));return session.response;}};
}
let checks=0;async function test(name,fn){await fn();checks++;console.log('PASS '+name);}
await test('on a call the voice-only department is offered and starts',async()=>{
 const t=setup(true,'TransferMiki');
 assert.match(String(await t.say('I need to speak to Miki please.')),/\[transfer miki\]/);
 assert.ok(t.offered.some(o=>o.includes('TransferMiki'))&&t.offered.some(o=>o.includes('Account')),'both offered');
 assert.ok(!t.offered.some(o=>o.includes('TextOnly')),'a text-only primary is not offered on a call');
});
await test('on text the voice-only department is not offered; undeclared and text primaries are',async()=>{
 const t=setup(false,'Account');
 assert.match(String(await t.say('I need to speak to Miki please.')),/\[account\]/);
 assert.ok(t.offered.length>0&&!t.offered.some(o=>o.includes('TransferMiki')),'the department is not offered on text');
 assert.ok(t.offered.some(o=>o.includes('Account'))&&t.offered.some(o=>o.includes('TextOnly')),'the others are');
});
console.log(`intent-flow-channels: ${checks} checks passed`);
