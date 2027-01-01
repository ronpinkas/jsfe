/** provides.about (owner design 2027-01-01): a menu that answers questions reads a reply as ONE exclusive class: a question one of its
 * facts answers, any other question of the class, something unrelated, or not understood. Each class has its exit (provides.exits). */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,linkFormSchemas,validateFlowContracts,defineProvider,defineWorker} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {buildReplyClasses,decodeReplyRankSystemOne,decodeReplyRankLlm} from '../dist/host/reply-rank.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const S=(id,value)=>({id,type:'SET',variable:'noop',value});
const W=(id,steps)=>({id,name:id,description:'Fixture '+id,version:'1',scope:'isolated',steps});
const load=W('load-fact',[S('loaded','(cargo.info={balance:17,duedate:"the 6th"},true)')]);
const agent=W('live-agent-requested',[S('agent_ran','(cargo.agent=true,true)')]);
const offer=W('offer-copy',[{id:'offer_said',type:'SAY',value:'OFFER',value_es:'OFERTA'}]);
const other={id:'other',name:'Other',primary:true,description:'A different service',version:'1',steps:[S('other_ran','(cargo.other=true,true)'),{id:'other_said',type:'SAY',value:'OTHER',value_es:'OTRO'}]};
const catalog=exits=>({subject:'account',about:'their account',...(exits?{exits}:{}),source:{flow:'load-fact',result:'cargo.info',refresh:'per_turn'},
 facts:[{key:'balance',description:'the balance owed',phrases:['balance'],path:'balance',say:'BALANCE {value}',say_es:'SALDO {value}',public:true},
  {key:'duedate',description:'when the next payment is due',phrases:['due date'],path:'duedate',say:'DUE {value}',say_es:'VENCE {value}',public:true}],
 menu:{question:'What next?',question_es:'¿Qué más?',rank_descriptions:true,choices:[{key:'copy',exact:true,label:'send a copy',description:'asks for a copy',phrases:['1'],flow:'offer-copy'}],
  done:{description:'is finished',phrases:['done'],say:'BYE',say_es:'ADIOS'}}});
// The stub gives one class its weight, and each fact its own, through the real decoder.
const scored=(r,pick,facts={})=>{const out={pick:{probabilities:{}}};for(const q of r.systemOne.index){if(q.value!==undefined)out.pick.probabilities[q.value]=q.option===pick?0.9:0.01;else out[q.id]={noul:facts[q.option]??0.01};}return out;};
async function talk(turns,{exits,language='en',cargo={}}={}){
 const calls=[];let turn=null,last=null;
 const ai=async(system,user,schema,r)=>{calls.push(r.task);
  if(r.task==='rank_reply'){last=r;const d=decodeReplyRankSystemOne(scored(r,turn[1],turn[2]),r);return JSON.stringify({option:d.option,...(d.also?{also:d.also}:{})});}
  return JSON.stringify({flowName:'Other',parameters:{}});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,load,agent,other,offer]),[],STANDARD_FUNCTIONS,{},false,language);engine.disableCommands();
 let session=engine.initSession('classes',crypto.randomUUID(),language);Object.assign(session.cargo,{verb:'type',verb_es:'escriba',info:{balance:17,duedate:'the 6th'}},cargo);
 session=await engine.updateActivity({role:'user',content:'begin',start:{flow:'provider-menu',arguments:{provides:catalog(exits)}}},session);
 const said=[{text:session.response||''}].slice(1);for(turn of turns){calls.length=0;session=structuredClone(await engine.updateActivity({role:'user',content:turn[0]},structuredClone(session)));said.push({text:session.response||'',open:session.flowStacks.flat().length>0,calls:[...calls],outcome:session.lastFlowOutcome,last});}
 return {said,session};
}
await test('the request: one exclusive choice, the facts of the class under one option, and one yes/no per fact',async()=>{
 const r=buildReplyClasses('hi',[],'q',{about:'their account',acknowledged:true},[{key:'fact:balance',label:'the balance owed',fact:true},{key:'act:copy',label:'asks for a copy'}]);
 assert.equal(r.systemOne.questions.pick.type,'choice');assert.match(r.systemOne.questions.pick.criteria.o0,/the balance owed/);
 assert.deepEqual(Object.keys(r.systemOne.questions),['pick','f0']);
 assert.deepEqual(r.options,['choice:fact:balance','choice:act:copy','unknown','new_request','abort','acknowledged','stalling','doubt','unclear']);
 for(const o of r.options)assert.equal(decodeReplyRankLlm(JSON.stringify({option:o}),r).option,o,'a text model names it');
 assert.ok(!buildReplyClasses('hi',[],'q',{about:'their account'},[]).options.includes('acknowledged'),'a flow set with no exit for it is never given it');
 assert.throws(()=>buildReplyClasses('hi',[],'q',{about:' '},[]),/names what it is about/);
});
await test('a fact the menu knows is answered and the menu comes back; two asked together are both answered',async()=>{
 const t=await talk([['so how much is it','known',{'choice:fact:balance':0.9}],['how much and when','known',{'choice:fact:balance':0.9,'choice:fact:duedate':0.8}]]);
 assert.match(t.said[0].text,/BALANCE/);assert.doesNotMatch(t.said[0].text,/DUE/);assert.ok(t.said[0].open);
 assert.match(t.said[1].text,/BALANCE/);assert.match(t.said[1].text,/DUE/);
});
await test('a question of the class that no fact takes is one we cannot answer',async()=>{
 const t=await talk([['what is my rate','known',{'choice:fact:balance':0.1}]]);assert.equal(t.said[0].open,false);assert.doesNotMatch(t.said[0].text,/BALANCE/);
});
await test('any other question of the class returns to the host: no flow is started, nothing is said for it',async()=>{
 const t=await talk([['what is my interest rate','unknown']]);
 assert.deepEqual(t.said[0].calls,['rank_reply']);assert.equal(t.said[0].open,false);assert.equal(t.session.cargo.other,undefined);assert.equal(t.said[0].outcome?.reason,'question_for_host');
});
await test('something unrelated leaves through intent detection',async()=>{
 const t=await talk([['where is my order','new_request']]);assert.ok(t.said[0].calls.length>1);assert.equal(t.session.cargo.other,true);
});
await test('an acknowledgement is understood: the menu closes and asks for nothing twice',async()=>{
 for(const [words,language,line] of [['okay','en',/anything else/i],['está bien','es',/algo más/i]]){
  const t=await talk([['the blue','unclear'],[words,'acknowledged']],{language});
  assert.match(t.said[1].text,line);assert.doesNotMatch(t.said[1].text,/didn't catch|no le entend|What next|Qué más\?$/);assert.equal(t.said[1].open,false);assert.deepEqual(t.said[1].calls,['rank_reply']);
 }
});
await test('not understood asks again three times, then leaves',async()=>{
 const t=await talk([['the blue','unclear'],['from','unclear'],['ah so','unclear'],['the blue','unclear']]);
 for(const i of [0,1,2]){assert.match(t.said[i].text,/didn't catch that/,String(i));assert.ok(t.said[i].open);}
 assert.equal(t.said[3].open,false);
});
await test('each not-understood reply has its own words; waiting is never a miss',async()=>{
 const t=await talk([['let me see','stalling'],['hold on','stalling'],['one moment','stalling'],['wait please','stalling'],['I am not sure','doubt']]);
 for(const i of [0,1,2,3]){assert.match(t.said[i].text,/Take your time/,String(i));assert.ok(t.said[i].open);}
 assert.match(t.said[4].text,/No problem/);assert.ok(t.said[4].open);
});
await test('an answer resets the count',async()=>{
 const t=await talk([['the blue','unclear'],['from','unclear'],['ah so','unclear'],['how much','known',{'choice:fact:balance':0.9}],['the blue','unclear']]);assert.ok(t.said[4].open);
});
await test('REPEAT(1) on unknown: says so and asks again once, then returns to the host',async()=>{
 const t=await talk([['what is my rate','unknown'],['and my rate','unknown']],{exits:{unknown:{repeat:1,say:'I cannot see that.',say_es:'No lo veo.'}}});
 assert.match(t.said[0].text,/I cannot see that\./);assert.ok(t.said[0].open);assert.equal(t.said[1].open,false);
});
await test('REPEAT(1) on unrelated stays once, then leaves; always stays when repeat is true; a withdrawal still ends it',async()=>{
 let t=await talk([['where is my order','new_request'],['where is my order','new_request']],{exits:{unrelated:{repeat:1}}});
 assert.match(t.said[0].text,/let's finish this/);assert.ok(t.said[0].open);assert.equal(t.session.cargo.other,true);
 t=await talk([...Array(5)].map(()=>['where is my order','new_request']).concat([['never mind all that','abort']]),{exits:{unrelated:{repeat:true}}});
 for(let i=0;i<5;i++)assert.ok(t.said[i].open,String(i));assert.equal(t.said[5].open,false);assert.equal(t.session.cargo.other,undefined);
});
await test('a class may run a flow instead of its exit',async()=>{
 const t=await talk([['what is my rate','unknown']],{exits:{unknown:{flow:'offer-copy'}}});assert.match(t.said[0].text,/OFFER/);
});
await test('Spanish hears Spanish',async()=>{
 const t=await talk([['déjeme ver','stalling'],['mi tasa','unknown']],{language:'es',exits:{unknown:{repeat:1}}});
 assert.match(t.said[0].text,/Tómese su tiempo/);assert.match(t.said[1].text,/No tengo esa información/);
});
await test('a person is taken; the finish choice closes',async()=>{
 const t=await talk([['I need somebody','choice:__agent']]);assert.equal(t.session.cargo.agent,true);
 assert.match((await talk([['I am finished with this','choice:done']])).said[0].text,/BYE/);
});
await test('the registry refuses a class with no descriptions, an unknown class, a bad count and an unknown flow',async()=>{
 const worker=id=>defineWorker({id,name:id,description:id,contract:{role:'worker',summary:id},steps:[]});
 const check=provides=>()=>validateFlowContracts([defineProvider({id:'account',name:'Account',description:'account info',contract:{summary:'facts'},provides}),...['load-fact','offer-copy','provide-data'].map(worker)]);
 check(catalog({unknown:{repeat:1,flow:'offer-copy'},not_understood:{repeat:2},unrelated:{repeat:true}}))();
 const ok=catalog();
 for(const [bad,re] of [[{...ok,about:' '},/provides\.about/],[{...ok,menu:{...ok.menu,rank_descriptions:undefined}},/provides\.about/],[{...ok,exits:{odd:{}}},/unknown reply class/],[{...ok,exits:{unknown:{repeat:-1}}},/repeat is a count/],[{...ok,exits:{unknown:{flow:'nope'}}},/unknown worker/],[{...ok,about:undefined,exits:{unknown:{}}},/needs provides\.about/]])assert.throws(check(bad),re);
});
console.log(`\nreply classes: ${checks} checks passed`);
