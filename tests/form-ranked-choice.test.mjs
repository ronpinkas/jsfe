/** A form answer its reader cannot read goes to the reply ranker, never straight to the host: the ranker is offered the
 * question's choices and the escapes (a person; text on a call with a textable number); a picked choice is taken, a
 * reply that picks none is asked again; abort ends every flow; a new request goes to intent detection. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas,validateReplyGates} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
function fixture({option='answers',key='1',fallback=false,choices=null,confirmation,rank_descriptions,inputs}={}){
 const form=defineForm({id:'pay',name:'Pay',primary:true,description:'Make a payment',contract:{summary:'Make a payment'},
  inputs:inputs||[{name:'sub',rank_descriptions,label:'sub account',profile:{kind:'choice',choices:choices||[{key:'1',phrases:['1','first account'],label:'First account'},{key:'2',phrases:['2','second account'],label:'Second account'}]},...(confirmation?{confirmation}:{}),question:'Which account? Press 1 for the first account, 2 for the second account.'}],
  after:[{id:'effect',type:'SET',variable:'noop',value:'(cargo.paid=cargo.forms[form_instance].values.sub,true)'}]});
 const other={id:'other',name:'Other',primary:true,description:'A different service',steps:[{id:'other-ran',type:'SET',variable:'noop',value:'(cargo.other=true,true)'}]};
 const agent={id:'live-agent-requested',name:'LiveAgentRequested',description:'A person',steps:[{id:'agent-ran',type:'SET',variable:'noop',value:'(cargo.agent=true,true)'}]};
 const calls=[],cfg={option,key,fallback};
 const ai=async(system,user,schema,r)=>{calls.push(r.task);
  if(r.task==='rank_reply'){cfg.offered=r.options;cfg.labels=Object.fromEntries((r.choices||[]).map(c=>[c.key,c.label]));const picked=cfg.option==='answers'&&cfg.key!==null?'choice:'+cfg.key:cfg.option;return JSON.stringify({option:picked,...(cfg.fallback?{fallback:true}:{})});}
  if(r.task==='extract_parameters'){cfg.args=r;return JSON.stringify({parameters:{detail:cfg.detail}});}
  if(r.task==='detect_flow')return JSON.stringify({flowName:'Other'});
  return JSON.stringify({parameters:cfg.key===null?{}:{key:cfg.key}});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,form,other,agent]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();engine.intentDetection='two-stage';
 let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=false;
 return {calls,cfg,get session(){return session;},async say(content,start){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start:{flow:'pay',arguments:{}}}:{})},session)));return session.response||'';}};
}
await test('an unmatched reply is distinct from a choice named other',async()=>{
 const choices=[{key:'1',phrases:['first']},{key:'other',phrases:['none of these','other']}];
 for(const [said,want,rank] of [['my original one','1',true],['none of these','other',false],['other','other',false]]){
  const t=fixture({choices});
  await t.say('start',true);await t.say(said);
  assert.equal(t.calls.includes('rank_reply'),rank,said);
  assert.equal(t.session.cargo.paid,want,said);
 }
});
await test('descriptions for ranking are opt-in and distinct from labels',async()=>{
 const choices=[{key:'1',phrases:['first'],label:'First',description:'the oldest account'}];
 for(const enabled of [false,true]){
  const t=fixture({choices,rank_descriptions:enabled});
  await t.say('start',true);await t.say('my original one');
  assert.equal(t.cfg.labels['1'],enabled?'the oldest account':'First');
  assert.equal(t.session.cargo.paid,'1');
 }
});
await test('reviewed groups offer only choices available for this question',async()=>{
 for(const available of [false,true]){
  const inputs=[{name:'destination',rank_descriptions:true,question:'Where should it go?',any_of:[
   {name:'address',profile:{kind:'choice',choices:[{key:'new',description:'another address',phrases:['new']}]}},
   {name:'saved',when:{'cargo.available':'true'},profile:{kind:'choice',choices:[{key:'old',description:'use the saved address',phrases:['old']}]}}
  ]}];
  const t=fixture({inputs,key:null});t.session.cargo.available=available;
  await t.say('start',true);await t.say('Can you help me with that?');
  assert.ok(t.cfg.offered.includes('choice:new'));
  assert.equal(t.cfg.offered.includes('choice:old'),available);
 }
});
await test('reviewed inputs require consistent static meanings',async()=>{
 const input={name:'color',rank_descriptions:true,profile:{kind:'choice',choices:[{key:'blue',label:'Blue'}]}};
 const validate=()=>validateReplyGates([{id:'color',form:{inputs:[input]}}]);
 assert.throws(()=>validateReplyGates([{id:'color',form:{inputs:[input],rank_answers:false}}]),/blue needs a description/);
 const grouped={name:'answer',rank_descriptions:true,any_of:[{name:'color',profile:input.profile}]};
 const validateGrouped=()=>validateReplyGates([{id:'color',form:{inputs:[grouped]}}]);
 assert.throws(validateGrouped,/blue needs a description/);
 assert.throws(validate,/blue needs a description/);
 input.profile.choices[0].description='the blue one';
 validate();validateGrouped();
 input.profile.choices.push({key:'blue',description:'a different choice'});
 assert.throws(validate,/conflicting descriptions/);
});
await test('a ranked answer takes the offered key it picks, in one call',async()=>{
 const t=fixture();assert.match(await t.say('start',true),/Which account/);await t.say('I went with the top one');
 assert.equal(t.session.cargo.paid,'1');assert.deepEqual(t.calls,['rank_reply']);
 assert.deepEqual(t.cfg.offered,['choice:1','choice:2','choice:__agent','answers','abort','new_request','irrelevant'],'no text escape without a call');
});
await test('a one-word answer is ranked too',async()=>{
 const t=fixture();await t.say('start',true);await t.say('top');assert.equal(t.session.cargo.paid,'1');assert.deepEqual(t.calls,['rank_reply']);
});
await test('a request for a person is taken at any question',async()=>{
 const t=fixture({key:'__agent'});await t.say('start',true);await t.say('can I talk to somebody');
 assert.equal(t.session.cargo.agent,true);assert.equal(t.session.cargo.paid,undefined);
});
await test('an exact choice is offered and taken; its label is its key and its worded phrases (prod 10-28: exact choices were dropped)',async()=>{
 const menu=[{key:'pay',phrases:['1','pay','pagar','pay here'],exact:true},{key:'card-77',phrases:['4242','ending in 4242'],label:'Visa ending in 4242',exact:true},{key:'link',phrases:['2','link','enlace'],exact:true}];
 let t=fixture({choices:menu,key:'pay'});await t.say('start',true);
 assert.match(await t.say('I would like to pay in advance before I travel'),/./);
 assert.deepEqual(t.cfg.offered.filter(o=>o.startsWith('choice:')),['choice:pay','choice:card-77','choice:link','choice:__agent']);
 assert.equal(t.session.cargo.paid,'pay');
 assert.deepEqual([t.cfg.labels.pay,t.cfg.labels['card-77'],t.cfg.labels.link],['pay (pagar, pay here)','Visa ending in 4242','link (enlace)']);
 t=fixture({choices:menu,key:'card-77'});await t.say('start',true);await t.say('use the visa I have on file');
 assert.equal(t.session.cargo.paid,'card-77','a choice whose key is not one of its phrases is taken');
});
// until 2026-12-21 the YES of a firm confirmation was never offered; since then it is and its pick confirms nothing (confirm-soft-yes).
await test('the YES of a firm confirmation is offered, a NO too',async()=>{
 const yn=[{key:'yes',phrases:['yes'],exact:true},{key:'no',phrases:['no'],exact:true}];
 let t=fixture({choices:yn,confirmation:'firm',key:'no'});await t.say('start',true);await t.say('nah not really');
 assert.deepEqual(t.cfg.offered.filter(o=>o.startsWith('choice:')),['choice:yes','choice:no','choice:__agent']);assert.equal(t.session.cargo.paid,'no');
 t=fixture({choices:[{key:'yes',phrases:['yes']},{key:'no',phrases:['no']}],confirmation:'soft',key:'yes'});await t.say('start',true);await t.say('I suppose that works for me');
 assert.deepEqual(t.cfg.offered.filter(o=>o.startsWith('choice:')),['choice:yes','choice:no','choice:__agent']);assert.equal(t.session.cargo.paid,'yes');
 t=fixture({choices:[{key:'yes',phrases:['yes']},{key:'no',phrases:['no']}],confirmation:'firm',key:'no'});await t.say('start',true);await t.say('I suppose that works for me');
 assert.deepEqual(t.cfg.offered.filter(o=>o.startsWith('choice:')),['choice:yes','choice:no','choice:__agent']);
});
await test('a ranked answer that picks nothing asks again, never the host',async()=>{
 const t=fixture({key:null});await t.say('start',true);const r=await t.say('I went with the top one');
 assert.match(r,/^Sorry, I didn't catch that\. Which account/);assert.equal(t.session.cargo.paid,undefined);assert.equal(t.session.lastTurnDispatch,undefined);
 t.cfg.key='2';await t.say('the bottom one I think');assert.equal(t.session.cargo.paid,'2','the next answer is taken');
});
await test('a key not offered is never taken',async()=>{
 const t=fixture({key:'7'});await t.say('start',true);await assert.rejects(t.say('I went with number seven'),/not an offered option/);assert.equal(t.session.cargo.paid,undefined);
});
await test('abort ends every flow',async()=>{
 const t=fixture({option:'abort'});await t.say('start',true);const r=await t.say('forget it I do not want this');
 assert.match(r,/cancelled at your request/);assert.equal(t.session.flowStacks.flat().length,0);assert.equal(t.session.lastFlowOutcome.outcome,'user_aborted');
});
await test('a new request goes to intent detection',async()=>{
 const t=fixture({option:'new_request'});await t.say('start',true);await t.say('actually I need something else entirely');
 assert.equal(t.session.cargo.other,true);assert.equal(t.session.cargo.paid,undefined);
});
await test('a closed choice argument stays separate from the field it qualifies',async()=>{
 const param={name:'detail',description:'What information is wanted?',enumDescriptions:{second:'expiry date',active:'active status'},enumNone:'no detail requested'};
 const choices=p=>[{key:'1',phrases:['first'],label:'First',parameters:[p]},{key:'2',phrases:['second'],label:'Second'}];
 for(const detail of ['second','none','unknown']){
  const t=fixture({choices:choices(param)});t.cfg.detail=detail;
  await t.say('start',true);await t.say('when does the original plan end?');
  const q=t.cfg.args;
  assert.deepEqual(q.systemOne.questions.p0.criteria,{...param.enumDescriptions,none:param.enumNone});
  assert.deepEqual(q.llm.schema.properties.detail.enum,['second','active','none']);
  assert.equal(t.session.cargo.paid,'1');
  assert.equal(t.session.cargo.choiceArguments?.detail,detail==='second'?'second':undefined);
 }
 for(const invalid of [{enumNone:''},{enumDescriptions:{none:'reserved'}},{enumDescriptions:{status:' '}},{type:'number'},{reads:'sub'}])
  assert.throws(()=>fixture({choices:choices({...param,...invalid})}),/described string choice/);
});
await test('a readable key needs no model call',async()=>{
 const t=fixture();await t.say('start',true);await t.say('Ya oprimí el uno.');assert.equal(t.session.cargo.paid,'1');assert.deepEqual(t.calls,[]);
});
await test('a bound choice argument resolves only a declared key of another input',async()=>{
 const detail={name:'detail',reads:'sub',description:'Which account?',enumDescriptions:{first:'older',second:'newer'},enumNone:'no selection'};
 const inputs=[{name:'mode',whole_reply:true,profile:{kind:'choice',choices:[{key:'1',phrases:['here'],parameters:[detail]}]},question:'Pay here?'},
  {name:'sub',profile:{kind:'choice',choices:[{key:'first',phrases:['old']},{key:'second',phrases:['new']}]},question:'Which account?'}];
 for(const answer of ['first','second','none','invalid']){
   const t=fixture({inputs:structuredClone(inputs)});t.cfg.detail=answer;
   await t.say('start',true);await t.say('That would work for me');
   assert.equal(t.session.cargo.paid,['first','second'].includes(answer)?answer:undefined);
 }
 detail.enumDescriptions.extra='unavailable';
 assert.throws(()=>fixture({inputs}),/must name choices/);
});
await test('only reviewed questions use their own form’s grouped meanings for corrections',async()=>{
 for(const reviewed of [false,true]){
  const inputs=[{name:'sub',rank_descriptions:reviewed,profile:{kind:'choice',choices:[{key:'keep',description:'keep it',phrases:['keep']}]},question:'Keep it?'},
    {name:'option',profile:{kind:'choice',choices:[{key:'one',label:'first',phrases:['first']},{key:'two',label:'second',phrases:['second']}]},question:'Which?'}];
  const t=fixture({inputs,key:null});
  await t.say('start',true);
  const state=Object.values(t.session.cargo.forms).find(f=>f.id.startsWith('pay:'));
  state.data.replyGroups={inputs:['option'],meanings:{one:'first for $30',two:null}};
  await t.say('Can you explain that?');
  assert.equal(t.cfg.labels.one,reviewed?'first for $30':'first');
  assert.equal(t.cfg.offered.includes('choice:two'),!reviewed);
 }
});
console.log(`Ranked form choice: all checks passed (${checks})`);
