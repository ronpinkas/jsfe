/** provides.menu (whole phrases unless whole_phrases: false): a fact's phrase answers only as the whole reply. A phrase inside a sentence goes to the reply
 * ranker, offered what the menu's reader accepts; a pick is taken with the facts it also clears; no pick is the host's, without
 * intent detection; a new request goes to intent detection. The stub scores through the real decoder and only what was offered. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {decodeReplyRankSystemOne} from '../dist/host/reply-rank.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const S=(id,value)=>({id,type:'SET',variable:'noop',value});
const W=(id,steps)=>({id,name:id,description:'Fixture '+id,version:'1',scope:'isolated',steps});
const pay=W('pay-flow',[S('paid','(cargo.paid=true,true)'),{id:'pay_said',type:'SAY',value:'PAYING',value_es:'PAGANDO'}]);
const load=W('load-fact',[S('loaded','(cargo.info={balance:17,duedate:"the 6th",limit:900},true)')]);
const agent=W('live-agent-requested',[S('agent_ran','(cargo.agent=true,true)')]);
const other={id:'other',name:'Other',primary:true,description:'A different service',version:'1',steps:[S('other_ran','(cargo.other=true,true)'),{id:'other_said',type:'SAY',value:'OTHER',value_es:'OTRO'}]};
const catalog=(whole=true,unanswered=false)=>({subject:'account',source:{flow:'load-fact',result:'cargo.info',refresh:'per_turn'},
 facts:[{key:'balance',description:'the balance owed',phrases:['balance','my balance'],path:'balance',say:'BALANCE {value}',say_es:'SALDO {value}',public:true},
  {key:'duedate',description:'when the next payment is due',phrases:['due date'],path:'duedate',say:'DUE {value}',say_es:'VENCE {value}',public:true},
  {key:'limit',phrases:['credit limit'],path:'limit',say:'LIMIT {value}',say_es:'LIMITE {value}',public:true},
  {key:'summary',description:'never offered: no phrases',path:'balance',say:'SUMMARY',say_es:'RESUMEN',public:true}],
 menu:{...(whole===true?{whole_phrases:true}:whole==='default'?{}:{whole_phrases:false}),...(unanswered?{unanswered:{asked:['other'],choice:'pay',question:'Sorry, I cannot answer that. Pay now?',question_es:'Lo siento. ¿Pagar ahora?'}}:{}),question:'What next? Say PAY.',question_es:'¿Qué sigue? Diga PAGAR.',
  choices:[{key:'pay',exact:true,label:'make a payment now',phrases:['1','pay'],flow:'pay-flow'}],done:{phrases:['done'],say:'BYE',say_es:'ADIOS'}}});
async function run(reply,scores,{whole=true,detect='None',language='en'}={}){
 const calls=[];let offered=null,labels=null;
 const ai=async(system,user,schema,r)=>{calls.push(r.task);
  if(r.task==='rank_reply'){offered=r.options;labels=Object.fromEntries((r.choices||[]).map(c=>[c.key,c.label]));
   const answers=Object.fromEntries(r.systemOne.index.map(q=>[q.id,{noul:scores[q.option]??0.01}]));const d=decodeReplyRankSystemOne(answers,r);
   return JSON.stringify({option:d.option,...(d.also?{also:d.also}:{}),...(d.fallback?{fallback:true}:{})});}
  if(r.task==='detect_flow')return JSON.stringify({flowName:detect,parameters:{}});
  return JSON.stringify({flowName:detect,parameters:{}});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,pay,load,agent,other]),[],STANDARD_FUNCTIONS,{},false,language);engine.disableCommands();
 let session=engine.initSession('menu',crypto.randomUUID(),language);session.cargo.info={balance:17,duedate:'the 6th',limit:900};session.cargo.verb='type';session.cargo.verb_es='escriba';
 session=await engine.updateActivity({role:'user',content:'begin',start:{flow:'provider-menu',arguments:{provides:catalog(whole)}}},session);
 session=structuredClone(await engine.updateActivity({role:'user',content:reply},structuredClone(session)));
 return {calls,offered,labels,session,response:session.response||''};
}
await test('a phrase that is the whole reply answers without the ranker',async()=>{
 for(const said of ['balance','my balance','Balance.','balance please']){const t=await run(said,{});assert.deepEqual(t.calls,[],said);assert.match(t.response,/BALANCE/,said);}
});
await test('a phrase inside a sentence goes to the ranker, offered every choice the reader accepts, never a phrase-less fact',async()=>{
 const t=await run('why did my balance go up',{'choice:fact:balance':0.9});
 assert.deepEqual(t.calls,['rank_reply']);
 assert.deepEqual(t.offered.filter(o=>o.startsWith('choice:')),['choice:fact:balance','choice:fact:duedate','choice:fact:limit','choice:act:pay','choice:done','choice:__agent']);
 assert.equal(t.labels['fact:balance'],'the balance owed','a fact reads as its description');
 assert.equal(t.labels['act:pay'],'make a payment now','an action reads as its label');
 assert.match(t.labels['fact:limit'],/credit limit/,'no description: its key and phrases');
 assert.match(t.response,/BALANCE/);
});
await test('every fact the reply clears at the also cut is answered, in one reply, and the menu comes back',async()=>{
 const t=await run('what is my balance and when is the due date',{'choice:fact:balance':0.8,'choice:fact:duedate':0.75,'choice:fact:limit':0.55});
 assert.match(t.response,/BALANCE/);assert.match(t.response,/DUE/);assert.doesNotMatch(t.response,/LIMIT/,'below the also cut');assert.match(t.response,/What next/);
});
await test('an action the sentence asks for runs; a fact it also clears is not said',async()=>{
 const t=await run('I want to pay my balance',{'choice:act:pay':0.95,'choice:fact:balance':0.9});
 assert.equal(t.session.cargo.paid,true);assert.doesNotMatch(t.response,/BALANCE/);
});
await test('a person is taken',async()=>{
 const t=await run('talk to someone about my balance',{'choice:__agent':0.9});assert.equal(t.session.cargo.agent,true);
});
await test('no pick is the host\'s: no intent detection, no fact, every flow ended',async()=>{
 for(const scores of [{},{irrelevant:0.9}]){const t=await run('my balance is wrong I think',scores,{detect:'Other'});
  assert.deepEqual(t.calls,['rank_reply'],'no detection');assert.equal(t.session.cargo.other,undefined);assert.doesNotMatch(t.response,/BALANCE/);assert.equal(t.session.flowStacks.flat().length,0,'the flows ended');}
});
await test('a new request goes to intent detection',async()=>{
 const t=await run('raise my credit limit',{new_request:0.9},{detect:'Other'});
 assert.ok(t.calls.includes('detect_flow')||t.calls.length>1,JSON.stringify(t.calls));assert.equal(t.session.cargo.other,true);assert.match(t.response,/OTHER/);
});
// Owner 2026-12-17: a reply with words no phrase picked goes to the ranker too (until 2026-12-17 straight to intent detection).
await test('a reply with no phrase goes to the ranker; its new request is routed by intent detection',async()=>{
 const t=await run('cancel everything',{new_request:0.9},{detect:'Other'});assert.ok(t.calls.includes('rank_reply'),JSON.stringify(t.calls));assert.equal(t.session.cargo.other,true);
});
await test('whole_phrases: false: a reply with no phrase is a plain DISPATCH to intent detection, without the ranker',async()=>{
 const t=await run('cancel everything',{},{detect:'Other',whole:false});assert.ok(!t.calls.includes('rank_reply'));assert.equal(t.session.cargo.other,true);
});
// Owner 2026-12-17: whole phrases are the default; whole_phrases: false keeps a phrase anywhere (until 2026-12-17 that was the default).
await test('whole_phrases: false: a phrase inside a sentence still answers, without the ranker',async()=>{
 const t=await run('why did my balance go up',{},{whole:false});assert.deepEqual(t.calls,[]);assert.match(t.response,/BALANCE/);
});
await test('no attribute: a phrase inside a sentence goes to the ranker (the default since 2026-12-17)',async()=>{
 const t=await run('why did my balance go up',{'choice:fact:balance':0.9},{whole:'default'});assert.ok(t.calls.includes('rank_reply'),JSON.stringify(t.calls));assert.match(t.response,/BALANCE/);
});
await test('Spanish asks the Spanish question',async()=>{
 const t=await run('por qué my balance subió',{'choice:fact:balance':0.9},{language:'es'});assert.match(t.response,/SALDO/);
});
await test('decoder: an escape and a fixed option are never in also, a non-choice pick has none',async()=>{
 const req={systemOne:{index:[{id:'a',option:'choice:x'},{id:'b',option:'choice:y'},{id:'c',option:'choice:__agent'},{id:'d',option:'new_request'}]}};
 const noul=(a,b,c,d)=>({a:{noul:a},b:{noul:b},c:{noul:c},d:{noul:d}});
 assert.deepEqual(decodeReplyRankSystemOne(noul(.9,.7,.8,.9),req).also,['y']);
 assert.equal(decodeReplyRankSystemOne(noul(.9,.59,.1,.1),req).also,undefined);
 assert.equal(decodeReplyRankSystemOne(noul(.1,.1,.9,.1),req).option,'choice:__agent');
 assert.equal(decodeReplyRankSystemOne(noul(.1,.1,.1,.9),req).also,undefined);
});
// A declared provider that owns the menu, so intent detection can send a reply back to it.
const {defineProvider}=await import('../dist/forms/index.js');
async function back(reply,scores,asked,next){
 const provider=defineProvider({id:'info',name:'Info',primary:true,description:'Account questions',version:'1.0.0',contract:{summary:'account facts'},provides:{...catalog(true,true),sets:[{key:'other',facts:['balance']}]}});
 const ai=async(s,u,x,r)=>{if(r.task==='rank_reply'){const answers=Object.fromEntries(r.systemOne.index.map(q=>[q.id,{noul:scores[q.option]??0.01}]));const d=decodeReplyRankSystemOne(answers,r);return JSON.stringify({option:d.option});}return JSON.stringify({flowName:'Info',parameters:{asked}});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,pay,load,agent,other,provider]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let session=engine.initSession('menu',crypto.randomUUID(),'en');session.cargo.info={balance:17,duedate:'the 6th',limit:900};session.cargo.verb='type';
 session=await engine.updateActivity({role:'user',content:'begin',start:{flow:'provider-menu',arguments:{provides:catalog(true,true)}}},session);
 session=structuredClone(await engine.updateActivity({role:'user',content:reply},structuredClone(session)));const first=session.response||'';let second='';
 if(next){session=structuredClone(await engine.updateActivity({role:'user',content:next},structuredClone(session)));second=session.response||'';}
 return {first,second,session};
}
await test('a question the ranker sent back to its own provider: sorry and the offer, not the facts again',async()=>{const t=await back('why did my balance go up',{new_request:.9},'balance');assert.match(t.first,/cannot answer that/);assert.match(t.first,/Pay now\? (?:Type YES, or type NO|Press 1 or say YES, or press 2 or say NO)\./,'the offer names its keys (owner 2026-11-14)');assert.doesNotMatch(t.first,/BALANCE/);});
await test('yes runs the offered action',async()=>{const t=await back('why did my balance go up',{new_request:.9},'balance','yes please');assert.equal(t.session.cargo.paid,true);});
await test('no returns to the menu',async()=>{const t=await back('why did my balance go up',{new_request:.9},'balance','no');assert.match(t.second,/What next/);assert.equal(t.session.cargo.paid,undefined);});
await test('no phrase, read by the ranker as a new request: a catch-all from intent detection is unanswered, a named fact is answered',async()=>{
 const a=await back('tell me more',{new_request:.9},'other');assert.match(a.first,/cannot answer that/);
 const b=await back('when do I owe it',{new_request:.9},'duedate');assert.match(b.first,/DUE/);assert.doesNotMatch(b.first,/cannot answer/);
});
await test('the mark lasts one question: answered, it is gone',async()=>{const t=await back('why did my balance go up',{new_request:.9},'balance','no');assert.equal(t.session.cargo.providerAsked,undefined);});
// Owner 2026-12-27 (prod 12-26: "Pagar lo vencido" and "pagar 116 dólares" at the account menu opened the payment without them): an
// action with read_arguments passes its flow what the reply says, read for that flow's own parameters.
const amounts=W('amount-flow',[S('kept','(cargo.got={amount:amount,plan:plan,extracted:typeof __extracted_arguments!=="undefined"?__extracted_arguments:null,said:userInput},true)'),{id:'amount_said',type:'SAY',value:'PAYING',value_es:'PAGANDO'}]);
amounts.parameters=[{name:'amount',type:'string',description:'the amount to pay'},{name:'plan',type:'string',enum:['due','past_due'],description:'the plan named'},{name:'resume',type:'boolean',internal:true,description:'internal'}];
amounts.variables={amount:{type:'string',value:''},plan:{type:'string',value:''}};
async function act(reply,{given={},read=true,rank={'choice:act:pay':0.95,'choice:fact:balance':0.9},fail=false}={}){
 const c=catalog();c.menu.choices=[{...c.menu.choices[0],flow:'amount-flow',...(read===null?{}:{read_arguments:read})}];const calls=[];let asked=null;
 const ai=async(s,u,x,r)=>{calls.push(r.stage===2||r.task==='extract_parameters'?'extract':r.task);
  if(r.task==='rank_reply'){const d=decodeReplyRankSystemOne(Object.fromEntries(r.systemOne.index.map(q=>[q.id,{noul:rank[q.option]??0.01}])),r);return JSON.stringify({option:d.option,...(d.also?{also:d.also}:{})});}
  asked=x;if(fail)throw new Error('no model');return JSON.stringify({parameters:given});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,pay,load,agent,other,amounts]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let session=engine.initSession('menu',crypto.randomUUID(),'en');session.cargo.info={balance:17,duedate:'the 6th',limit:900};session.cargo.verb='type';
 session=await engine.updateActivity({role:'user',content:'begin',start:{flow:'provider-menu',arguments:{provides:c}}},session);
 session=structuredClone(await engine.updateActivity({role:'user',content:reply},structuredClone(session)));
 return {calls,asked:String(asked||''),got:session.cargo.got,response:session.response||'',session};
}
await test('read_arguments: the flow the pick starts gets what the reply says, for its own parameters, marked as extracted',async()=>{
 const t=await act('pay 100 of the past due balance',{given:{amount:'100',plan:'past_due'}});
 assert.deepEqual(t.calls,['rank_reply','extract']);assert.match(t.asked,/amount/);assert.match(t.asked,/past_due/);assert.doesNotMatch(t.asked,/resume/,'an internal parameter is never asked');
 assert.deepEqual(t.got,{amount:'100',plan:'past_due',extracted:['amount','plan'],said:'pay 100 of the past due balance'});assert.match(t.response,/PAYING/);
});
await test('read_arguments: nulls and a value outside the enum are left out',async()=>{const t=await act('pay some of my balance',{given:{amount:null,plan:'weekly'}});assert.deepEqual(t.got,{amount:'',plan:'',extracted:[],said:'pay some of my balance'});});
await test('read_arguments: extraction fails, the flow starts without arguments',async()=>{const t=await act('pay 100 of my balance',{fail:true});assert.deepEqual(t.got,{amount:'',plan:'',extracted:[],said:'pay 100 of my balance'});assert.match(t.response,/PAYING/);});
await test('read_arguments: the exact phrase or key starts the flow with no model asked',async()=>{for(const said of ['pay','1']){const t=await act(said);assert.deepEqual(t.calls,[],said);assert.equal(t.got.extracted,null,said);assert.equal(t.got.amount,'',said);}});
await test('without read_arguments (or false) an action runs as before: nothing is extracted',async()=>{for(const read of [null,false]){const t=await act('pay 100 of the past due balance',{given:{amount:'100'},read});assert.deepEqual(t.calls,['rank_reply']);assert.equal(t.got.extracted,null);assert.equal(t.got.amount,'');}});
await test('read_arguments: a fact picked instead extracts nothing',async()=>{const t=await act('what is my balance now',{rank:{'choice:fact:balance':0.9}});assert.deepEqual(t.calls,['rank_reply']);assert.match(t.response,/BALANCE/);});
console.log(`provider-menu-ranked: ${checks} tests`);
