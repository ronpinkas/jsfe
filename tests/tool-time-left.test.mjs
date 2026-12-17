/** engine.toolTimeLeft bounds every tool call by the time the host has left (owner 2026-12-17; prod CA5496bb: a 20.7 s ticket
 * after a cancellation ran the askStream Lambda into its 30 s wall, and the turn was never saved). Read at each call and retry:
 * a declared timeout longer than the time left is shortened to it; with none left the tool is not called and never retried.
 * Default null: the declared timeout, as before. */
import assert from 'node:assert/strict';
import http from 'node:http';
import {WorkflowEngine} from '../dist/index.js';
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const flow={id:'slow-task',name:'SlowTask',version:'1',description:'Slow',primary:true,steps:[
   {id:'call',type:'CALL-TOOL',tool:'slow',variable:'outcome',args:{},onFail:{id:'failed',type:'SET',variable:'outcome',value:"({status:'failed'})"}},
   {id:'say',type:'SAY',value:'{{outcome.status}}'}]};
const quiet={debug(){},info(){},warn(){},error(){}};
async function run(impl,fns,timeLeft){
   const e=new WorkflowEngine(quiet,async()=>'{"flowName":"None"}',[flow],[{id:'slow',name:'slow',description:'slow',parameters:{type:'object',properties:{}},implementation:impl}],fns,{},false,'en');
   e.disableCommands();if(timeLeft!==undefined)e.toolTimeLeft=timeLeft;
   const t0=Date.now();const s=await e.updateActivity({role:'user',content:'go',start:{flow:'slow-task'}},e.initSession('user','s'+Math.random(),'en'));
   return {response:s.response,ms:Date.now()-t0,calls:(s.lastTurnToolCalls||[]).length};
}
const local=(ms,count)=>({slow:()=>{count&&count.n++;return new Promise(r=>setTimeout(()=>r({status:'done'}),ms));}});
await test('a local tool is stopped at the time left, below its declared timeout',async()=>{
   const r=await run({type:'local',function:'slow',timeout:60000,retries:0},local(1500),()=>100);
   assert.match(r.response,/failed/);assert.ok(r.ms<1200,`stopped at the time left (${r.ms} ms)`);
});
await test('a tool inside the time left completes; the declared timeout still applies when shorter',async()=>{
   assert.match((await run({type:'local',function:'slow',timeout:60000,retries:0},local(50),()=>2000)).response,/done/);
   const r=await run({type:'local',function:'slow',timeout:100,retries:0},local(1500),()=>60000);assert.match(r.response,/failed/);assert.ok(r.ms<1200);
});
await test('no time left: the tool is not called and not retried; the call is still recorded',async()=>{
   const count={n:0};const r=await run({type:'local',function:'slow',timeout:5000,retries:2},local(10,count),()=>0);
   assert.match(r.response,/failed/);assert.equal(count.n,0,'never started');assert.equal(r.calls,1,'one recorded attempt, no retry');
});
await test('the time left is read again at each retry',async()=>{
   const count={n:0},lefts=[50,0];const r=await run({type:'local',function:'slow',timeout:5000,retries:3},local(1000,count),()=>lefts.shift() ?? 0);
   assert.match(r.response,/failed/);assert.equal(count.n,1,'the retry found no time and did not start');
});
await test('no clock (null, the default, a non-number or a throwing clock): the declared timeout',async()=>{
   for(const left of [undefined,()=>null,()=>NaN,()=>{throw new Error('clock');}]){assert.match((await run({type:'local',function:'slow',timeout:5000,retries:0},local(300),left)).response,/done/);}
});
await test('an HTTP tool: each attempt is bounded by the time left; none left ends it without a retry',async()=>{
   let hits=0;const server=http.createServer((q,res)=>{hits++;setTimeout(()=>{res.setHeader('content-type','application/json');res.end('{"status":"done"}');},1500);});
   await new Promise(r=>server.listen(0,r));const url=`http://127.0.0.1:${server.address().port}/x`;
   try{
      let r=await run({type:'http',url,method:'GET',timeout:60000,retries:0},{},()=>100);assert.match(r.response,/failed/);assert.ok(r.ms<1200,`aborted at the time left (${r.ms} ms)`);
      hits=0;r=await run({type:'http',url,method:'GET',timeout:60000,retries:2},{},()=>0);assert.match(r.response,/failed/);assert.equal(hits,0,'never requested');
      hits=0;r=await run({type:'http',url,method:'GET',timeout:60000,retries:0},{},()=>5000);assert.match(r.response,/done/);assert.equal(hits,1);
   }finally{server.closeAllConnections();server.close();}
});
console.log(`Tool time left: all checks passed (${checks})`);
