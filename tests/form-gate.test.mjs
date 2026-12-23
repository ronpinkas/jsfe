// The default of every field (owner 2026-12-22): an answer nothing confirmed is judged by the reply ranker before it is accepted or
// refused; what a reader recognized or a validator confirmed never is. Synthetic values.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, defineForm, defineWorker, linkFormSchemas, validateFlowContracts, validateReplyGates, projectForm, parseFormSubmission, formSubmissionReaders} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {buildReplyGate,decodeReplyRankSystemOne} from '../dist/host/index.js';
import {resolveFormInputs} from '../dist/helpers/form-state.js';
const quiet={info(){},debug(){},warn(){},error(...a){throw new Error(a.map(String).join(' '));}};
// The validator confirms Alpha, keeps Beta without confirming it, and refuses the rest.
const check={id:'town-check',name:'TownCheck',version:'1',scope:'isolated',description:'synthetic',parameters:['form','input','value'].map(name=>({name,type:'string',description:name})),variables:{},
   steps:[{id:'tc',type:'SET',variable:'noop',value:"(cargo.inputCheck=/^alpha/i.test(value)?{ok:true,value:value}:/^beta/i.test(value)?{ok:true,value:value,unverified:true}:{ok:false,message:'That is not a town.'},true)"}]};
const why={id:'town-why',name:'TownWhy',version:'1',scope:'isolated',description:'synthetic',parameters:[{name:'form',type:'string',description:'form'}],variables:{},steps:[{id:'tw',type:'SAY',value:'It is where we visit you.'}]};
const run=async(town,verdict,extra={})=>{
   const form=defineForm({id:'visit',name:'Visit',version:'1',description:'A visit',contract:{summary:'Book a visit'},...extra,inputs:[
      {name:'town',label:'town',question:'Which town?',...town},{name:'zip',label:'zip',profile:{kind:'digits',min:5,max:5},question:'What ZIP code?'}]});
   let ranked=0,session,last;
   const ai=async(_s,_u,_m,request)=>{if(request?.task==='rank_reply'){ranked++;last=request;return JSON.stringify(verdict);}return JSON.stringify({flowName:'None',parameters:{}});};
   const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,check,why,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
   session=engine.initSession('synthetic',crypto.randomUUID(),'en');
   const say=async(content,start)=>{session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start}:{})},session)));return {text:session.response||'',ranked,town:Object.values(session.cargo?.forms||{}).find(f=>f.values?.town)?.values.town};};
   await say('start',{flow:'visit',arguments:{}});
   say.last=()=>last;return say;
};
const text={profile:{kind:'text'}},open={profile:{kind:'choice',choices:[],accept_other:true},validator:'town-check'};
const ANSWERS={option:'answers'},NEW={option:'new_request'},STRAY={option:'irrelevant'},ABORT={option:'abort'};
let n=0;const t=async(name,f)=>{try{await f();n++;}catch(e){console.error('FAILED '+name);throw e;}};

await t('a field whose own flow ranks it is not judged twice',async()=>{const r=await (await run({...text,checked_by:'town-ranker'},NEW))('pay my bill');assert.equal(r.ranked,0);assert.equal(r.town,'pay my bill');});
await t('free text with no validator: an answer is accepted',async()=>{const r=await (await run(text,ANSWERS))('Springfield');assert.equal(r.ranked,1);assert.equal(r.town,'Springfield');assert.match(r.text,/ZIP/);});
await t('a new request is not stored',async()=>{const r=await (await run(text,NEW))('pay my bill');assert.equal(r.ranked,1);assert.equal(r.town,undefined);assert.doesNotMatch(r.text,/ZIP|town/);});
await t('a withdrawal is not stored',async()=>{const r=await (await run(text,ABORT))('never mind');assert.equal(r.town,undefined);assert.doesNotMatch(r.text,/ZIP/);});
await t('a stray reply asks the question again',async()=>{const r=await (await run(text,STRAY))('uh the');assert.equal(r.town,undefined);assert.match(r.text,/Which town/);});
await t('a person asked for goes to the agent flow, not the field',async()=>{const say=await run(text,{option:'choice:__agent'});const r=await say('someone real').catch(e=>({town:undefined,text:String(e)}));assert.equal(r.town,undefined);assert.doesNotMatch(r.text,/ZIP/);});
await t('a confirmed value is never ranked',async()=>{const r=await (await run(open,NEW))('Alpha');assert.equal(r.ranked,0);assert.equal(r.town,'Alpha');});
await t('a kept but unconfirmed value is ranked',async()=>{const a=await (await run(open,ANSWERS))('Beta');assert.equal(a.ranked,1);assert.equal(a.town,'Beta');const b=await (await run(open,NEW))('Beta');assert.equal(b.town,undefined);});
await t('a refused answer keeps its line when it is an answer, leaves when it is not',async()=>{const a=await (await run(open,ANSWERS))('Gamma');assert.equal(a.ranked,1);assert.match(a.text,/not a town/);const b=await (await run(open,NEW))('pay my bill');assert.doesNotMatch(b.text,/not a town/);});
await t('must_complete: a new request does not fill the field',async()=>{const r=await (await run({...text,must_complete:true},NEW))('pay my bill');assert.equal(r.ranked,1);assert.equal(r.town,undefined);assert.match(r.text,/Which town/);});
await t('declaration',async()=>{for(const bad of [{profile:{kind:'text'},checked_by:true},{form:'x',checked_by:'y'},{profile:{kind:'text'},response:{},checked_by:'y'}])assert.throws(()=>resolveFormInputs([{name:'a',...bad}]),/checked_by|response/);});
await t('registry: checked_by names a loaded flow that asks the ranker',async()=>{
   const form=by=>defineForm({id:'visit',name:'Visit',version:'1',description:'d',contract:{summary:'s'},inputs:[{name:'town',label:'town',question:'Which town?',profile:{kind:'text'},checked_by:by}]});
   const flow=(id,steps)=>defineWorker({id,name:id.replace(/-/g,''),version:'1',description:'d',contract:{role:'worker',summary:'s'},variables:{x:{type:'array',value:[],description:'x'},y:{type:'object',value:null,description:'y'}},steps});
   const ranks=flow('ranks',[{id:'r',type:'DISPATCH',onResponse:'continue',responseContext:'Which town?',responseChoices:'x',responseVariable:'y'}]),silent=flow('silent',[{id:'s',type:'SET',variable:'noop',value:'true'}]);
   const ok=by=>validateFlowContracts([ranks,silent,form(by)],[],{requireAll:false,externalFlows:FLOWS.map(f=>f.id)});
   assert.throws(()=>ok('nobody'),/unknown checked_by flow nobody/);assert.throws(()=>ok('silent'),/silent never asks the reply ranker/);assert.doesNotThrow(()=>ok('ranks'));
});
await t('a choice named in other words is that choice; a reply without a letter is not ranked',async()=>{
   const pick={profile:{kind:'choice',accept_other:true,choices:[{key:'Alpha Hills',phrases:['alpha hills']},{key:'Beta',phrases:['beta']}]},validator:'town-check'};
   const a=await (await run(pick,{option:'choice:Alpha Hills'}))('the one up on the hill');assert.equal(a.ranked,1);assert.equal(a.town,'Alpha Hills');
   const b=await (await run({profile:pick.profile},NEW))('12345678');assert.equal(b.ranked,0);assert.equal(b.town,'12345678');});
await t('the ranker gets the process, the question and what it expects, and nothing else',async()=>{
   const say=await run({...text,argument_description:'The name of a town'},ANSWERS,{process:'Booking a visit'});await say('Springfield');const r=say.last();
   assert.equal(r.mode,'gate');assert.deepEqual(r.systemOne.state,{process:'Booking a visit',current_question:'Which town?',expects:'The name of a town',latest_message:'Springfield'});
   assert.deepEqual(r.options,['choice:__agent','answers','asks','new_request','abort','irrelevant']);assert.equal(r.systemOne.questions.pick.type,'choice','one exclusive choice');});
await t("the process may name one of the form's values, and an outer form's process is the one stated",async()=>{
   const say=await run({...text,argument_description:'The name of a town'},ANSWERS,{process:'Booking {{what}}',before:[{id:'w',type:'SET',variable:'noop',value:"(cargo.forms[form_instance].data={what:'a repair'},true)"}]});await say('Springfield');
   assert.equal(say.last().systemOne.state.process,'Booking a repair');
   const {formGate}=STANDARD_FUNCTIONS,specs=[{name:'street',label:'street',question:'Which street?'}];
   assert.equal(formGate({forms:{a:{process:'Filing a claim',specs:[]},b:{parent:'a',process:'Taking an address',specs}}},'b','street').process,'Filing a claim');});
await t('a question about the question: the declared flow answers and the question follows, not counted as a miss',async()=>{
   const say=await run({...text,on_question:'town-why'},{option:'asks'});for(let i=0;i<6;i++){const r=await say('why do you need it?');assert.equal(r.town,undefined);assert.match(r.text,/where we visit you[\s\S]*Which town\?/);}});
await t('with no handler the question is asked again',async()=>{const r=await (await run(text,{option:'asks'}))('why?');assert.equal(r.town,undefined);assert.match(r.text,/Which town/);});
await t("on_question 'answer': the reply is the value",async()=>{const r=await (await run({...text,on_question:'answer'},{option:'asks'}))('What is this charge for?');assert.equal(r.town,'What is this charge for?');});
await t('the same handler serves an open question (response)',async()=>{const r=await (await run({profile:{kind:'text',narrative:true},response:{description:'A town'},on_question:'town-why'},{option:'asks'}))('which town?');assert.equal(r.town,undefined);assert.match(r.text,/where we visit you[\s\S]*Which town\?/);});
await t('the best option wins with no cut, and nothing is an answer by default',async()=>{
   const q=buildReplyGate('x',{question:'Which town?',expects:'A town'},[{key:'__agent',label:'speak with a person'}]),p=Object.fromEntries(q.systemOne.index.map((e,i)=>[e.value,e.option==='irrelevant'?0.3:0.14]));
   assert.equal(decodeReplyRankSystemOne({pick:{type:'choice',probabilities:p}},q).option,'irrelevant');assert.throws(()=>decodeReplyRankSystemOne({},q));
   assert.throws(()=>buildReplyGate('x',{question:'Which town?',expects:''}),/what it expects/);});
await t('a malformed or weightless verdict is no verdict (the alternate decides); a tie with answers is an answer',async()=>{
   const q=buildReplyGate('x',{question:'Which town?',expects:'A town'},[{key:'__agent',label:'speak with a person'}]),of=f=>({pick:{type:'choice',probabilities:Object.fromEntries(q.systemOne.index.map(e=>[e.value,f(e.option)]))}});
   for(const bad of [()=>null,()=>0,()=>'0.2',()=>-0.1,()=>1.1,()=>NaN,o=>o==='answers'?null:0.2])assert.throws(()=>decodeReplyRankSystemOne(of(bad),q),/System One/);
   assert.equal(decodeReplyRankSystemOne(of(()=>0.2),q).option,'answers');});
await t('revise is dispatch or absent',async()=>{for(const revise of ['disptach',true,42])assert.throws(()=>resolveFormInputs([{name:'a',profile:{kind:'text'},revise}]),/revise/);
   assert.doesNotThrow(()=>resolveFormInputs([{name:'a',profile:{kind:'text'},revise:'dispatch'}]));});
await t('the system and Shopify sets say their process and what each judged question expects',async()=>{const {readFileSync}=await import('node:fs');
   for(const set of ['system','shopify'])assert.ok(validateReplyGates(JSON.parse(readFileSync(new URL(`../flows/${set}.flows.json`,import.meta.url),'utf8'))));});
await t('declarations: on_question, and a flow set says process and expects',async()=>{
   for(const bad of [{on_question:7},{on_question:'answer',validator:'v'},{on_question:'w',checked_by:'y'}])assert.throws(()=>resolveFormInputs([{name:'a',profile:{kind:'text'},...bad}]),/on_question|checked_by/);
   const form=(input,extra)=>defineForm({id:'visit',name:'Visit',version:'1',description:'d',contract:{summary:'s'},inputs:[{name:'town',label:'town',question:'Which town?',profile:{kind:'text'},...input}],...extra});
   assert.throws(()=>validateFlowContracts([form({on_question:'nobody'})],[],{requireAll:false,externalFlows:FLOWS.map(f=>f.id)}),/unknown on_question flow nobody/);
   assert.throws(()=>validateReplyGates([form({},{process:'Booking a visit'})]),/town needs argument_description/);assert.throws(()=>validateReplyGates([form({argument_description:'A town'})]),/needs process/);
   assert.ok(validateReplyGates([...FLOWS,form({argument_description:'A town'},{process:'Booking a visit'})]));});
await t('a form opts out (rank_answers: false), its sub-forms included; the default judges every form',async()=>{
   const r=await (await run(text,NEW,{rank_answers:false}))('pay my bill');assert.equal(r.ranked,0);assert.equal(r.town,'pay my bill');
   const {formAnswerNeedsGate}=await import('../dist/helpers/form-state.js'),specs=[{name:'street',profile:{kind:'text'}}],reading={form:'b',name:'street',value:'Main',open:true,answered:true};
   const needs=outer=>formAnswerNeedsGate({forms:{a:{id:'a',specs:[],...outer},b:{id:'b',parent:'a',specs}}},reading,{ok:true});
   assert.equal(needs({}),true);assert.equal(needs({rank_answers:false}),false);
   assert.throws(()=>defineForm({id:'visit',name:'Visit',version:'1',description:'d',rank_answers:'no',inputs:[{name:'zip',field:'zip'}]}),/rank_answers/);});
await t('a card submission is never judged: a text field, an open question and a validated field',async()=>{
   for(const field of [text,{profile:{kind:'text',narrative:true},response:{description:'A town'}},{profile:{kind:'text'},validator:'town-check'}]){
      let calls=0;const form=defineForm({id:'visit',name:'Visit',version:'1',description:'d',contract:{summary:'s'},inputs:[{name:'town',label:'town',question:'Which town?',...field},{name:'zip',label:'zip',profile:{kind:'digits',min:5,max:5},question:'What ZIP code?'}]});
      const engine=new WorkflowEngine(quiet,async()=>{calls++;return JSON.stringify(NEW);},linkFormSchemas([...FLOWS,check,form]),[],{...STANDARD_FUNCTIONS},{},false,'en');engine.disableCommands();
      let s=engine.initSession('synthetic',crypto.randomUUID(),'en');s=await engine.updateActivity({role:'user',content:'start',start:{flow:'visit',arguments:{}}},s);
      const view=projectForm(s),value=field.validator?'Beta, I need a new card':'I need a new card',sent=parseFormSubmission('JSFE_FORM_V1:'+JSON.stringify({form:view.form,values:{town:value}}),view);
      Object.assign(engine.APPROVED_FUNCTIONS,formSubmissionReaders(sent,()=>engine.getSessionContext()));
      s=await engine.updateActivity({role:'user',content:sent.prompt},s);assert.equal(calls,0);assert.equal(Object.values(s.cargo.forms)[0].values.town,value);assert.match(s.response,/ZIP/);
   }});
await t('both models down: the answer is taken as it was before the gate, never an error',async()=>{
   const down=async(input,said)=>{let calls=0;const form=defineForm({id:'visit',name:'Visit',version:'1',description:'A visit',contract:{summary:'Book a visit'},inputs:[{name:'town',label:'town',question:'Which town?',...input},{name:'zip',label:'zip',profile:{kind:'digits',min:5,max:5},question:'What ZIP code?'}]});
      const engine=new WorkflowEngine({...quiet,error(){}},async()=>{calls++;throw new Error('synthetic outage');},linkFormSchemas([...FLOWS,check,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
      let s=engine.initSession('synthetic',crypto.randomUUID(),'en');s=await engine.updateActivity({role:'user',content:'start',start:{flow:'visit',arguments:{}}},s);s=await engine.updateActivity({role:'user',content:said},s);
      return {calls,text:s.response||'',town:Object.values(s.cargo.forms)[0]?.values.town};};
   const a=await down(text,'Springfield');assert.equal(a.calls,1);assert.equal(a.town,'Springfield');assert.match(a.text,/ZIP/);
   const b=await down({profile:{kind:'text',narrative:true},response:{description:'A town'}},'Springfield, by the river');assert.equal(b.town,'Springfield, by the river');
   const c=await down(open,'Gamma');assert.equal(c.town,undefined);assert.match(c.text,/not a town/,"the validator's refusal still stands");});
console.log(`form gate: ${n} passed`);
