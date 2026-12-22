/** A firm confirmation (owner 2026-12-21; generic, never assuming what it authorizes): the reply ranker is offered YES at every
 * firm confirmation, a form's or an input's, so a reply that agrees is read as agreeing and not as another choice. A YES it picks
 * confirms nothing: the caller hears "Exact confirmation is required for <declared action>." and the question again, without
 * "sorry", and the outcome is recorded for the flow (cargo.forms[id].confirmOutcome[input], '__confirm' for the form's own):
 * 'yes' | 'no' | 'soft_yes' | 'changed'. Only the exact YES (or its key) confirms. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,formFlow,defineForm,definePerformer,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
function run(flows,pick){
 const cfg={pick,offered:null};
 const ai=async(s,u,x,r)=>{if(r.task==='rank_reply'){cfg.offered=r.options;return JSON.stringify({option:r.options.includes('choice:'+cfg.pick)?'choice:'+cfg.pick:'answers'});}return null;};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,...flows]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=false;
 return {cfg,get session(){return session;},set lang(l){session.language=l;},async say(content,flow){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(flow?{start:{flow,arguments:{}}}:{})},session)));return session.response||'';}};
}
const giveUp={id:'give-up',name:'GiveUp',description:'A person takes over',parameters:[{name:'context',type:'string'},{name:'context_es',type:'string'}],steps:[{id:'gave-up',type:'SET',variable:'noop',value:'(cargo.gaveUp=true,true)'}]};
const formWith=(confirm)=>formFlow({id:'pay',name:'Pay',primary:true,description:'Do it',contract:{summary:'Do it'},confirm_soft:false,
 inputs:[{name:'amount',label:'amount',profile:{kind:'text'},question:'How much?'}],
 confirm:{question:'Do it now? Say YES or NO.',question_es:'¿Lo hago ahora? Diga SÍ o NO.',...confirm},
 after:[{id:'effect',type:'SET',variable:'noop',value:'(cargo.done=true,true)'}]});
const outcome=(t)=>Object.values(t.session.cargo.forms || {}).map(f=>f.confirmOutcome && f.confirmOutcome.__confirm).find(Boolean);
const at=async(t)=>{await t.say('start','pay');assert.match(await t.say('fifty'),/Do it now|Lo hago/);};
await test('form: YES offered; its pick names the declared action, asks again, does nothing, records soft_yes',async()=>{
 const t=run([formWith({action:'this transfer',action_es:'esta transferencia'}),giveUp],'yes');await at(t);const r=await t.say('sure, go right ahead with it');
 assert.ok(t.cfg.offered.includes('choice:yes'));assert.equal(t.session.cargo.done,undefined);
 assert.match(r,/^Exact confirmation is required for this transfer\.\s+Do it now\? Say YES or NO\.$/,r);assert.doesNotMatch(r,/sorry|catch/i);
 assert.equal(outcome(t),'soft_yes');
});
await test('form: Spanish names the declared action in Spanish',async()=>{
 const t=run([formWith({action:'this transfer',action_es:'esta transferencia'}),giveUp],'yes');t.lang='es';await at(t);const r=await t.say('sí, adelante con eso');
 assert.match(r,/^Se requiere una confirmación exacta para esta transferencia\.\s+¿Lo hago ahora\?/,r);
});
await test('form: no declared action: nothing is assumed',async()=>{
 const t=run([formWith({}),giveUp],'yes');await at(t);const r=await t.say('sure, go right ahead with it');assert.match(r,/^Exact confirmation is required\.\s+Do it now/,r);
});
await test('form: then the exact YES confirms, recorded yes',async()=>{
 const t=run([formWith({}),giveUp],'yes');await at(t);await t.say('sure, go right ahead with it');await t.say('yes');assert.equal(t.session.cargo.done,true);
});
await test('form: a NO pick is the NO, recorded no',async()=>{
 const t=run([formWith({}),giveUp],'no');await at(t);await t.say('no, I changed my mind about that');assert.equal(t.session.cargo.done,undefined);assert.equal(outcome(t),'no');
});
await test('form: four soft yeses are four tries: the fourth goes to a person, nothing done',async()=>{
 const t=run([formWith({}),giveUp],'yes');await at(t);for(let i=0;i<3;i++)assert.match(await t.say('sure, go right ahead with it'),/Exact confirmation/);
 await t.say('sure, go right ahead with it');assert.equal(t.session.cargo.gaveUp,true);assert.equal(t.session.cargo.done,undefined);
});
await test('form: a soft confirmation is unchanged: its YES confirms',async()=>{
 const soft=formFlow({id:'pay',name:'Pay',primary:true,description:'Do it',contract:{summary:'Do it'},inputs:[{name:'amount',label:'amount',profile:{kind:'text'},question:'How much?'}],confirm:{question:'Do it now? Say YES or NO.'},after:[{id:'effect',type:'SET',variable:'noop',value:'(cargo.done=true,true)'}]});
 const t=run([soft,giveUp],'yes');await at(t);await t.say('sure, go right ahead with it');assert.equal(t.session.cargo.done,true);
});
await test('input: a firm confirmation input offers YES; its pick names confirm_action, asks again, records soft_yes',async()=>{
 const f=defineForm({id:'keep',name:'Keep',primary:true,description:'Keep a card',contract:{summary:'Keep a card'},
  inputs:[{name:'save',label:'save the card',confirmation:'firm',confirm_action:'saving your card',confirm_action_es:'guardar su tarjeta',profile:{kind:'choice',choices:[{key:'yes',words:['yes']},{key:'no',words:['no']}]},question:'Save this card? Say YES or NO.'}],
  after:[{id:'kept',type:'SET',variable:'noop',value:'(cargo.saved=cargo.forms[form_instance].values.save,true)'}]});
 const t=run([f,giveUp],'yes');await t.say('start','keep');const r=await t.say('sure, go right ahead with it');
 assert.ok(t.cfg.offered.includes('choice:yes'),String(t.cfg.offered));assert.equal(t.session.cargo.saved,undefined);
 assert.match(r,/^Exact confirmation is required for saving your card\.\s+Save this card\?/,r);
 const st=Object.values(t.session.cargo.forms).find(x=>x.confirmOutcome);assert.equal(st?.confirmOutcome?.save,'soft_yes');
 await t.say('yes');assert.equal(t.session.cargo.saved,'yes');
});
await test('performer: the selected action\'s label is the declared action name',async()=>{
 const p=definePerformer({id:'act',name:'Act',description:'An action',inputs:[],contract:{summary:'Act'},performs:[{action:'charge',label:'this payment',label_es:'este pago',effect:'charge',flow:'charge-effect',confirm:{exact:true,question:'Charge it? YES or NO.'},outcomes:{paid:'resolved'}}],prepare:'prepare-act',present:'present-act'});
 const find=(o)=>o&&typeof o==='object'?(o.type==='SET'&&/_action_name$/.test(o.id||'')?o:Object.values(o).map(find).find(Boolean)):null;
 assert.match(find(p)?.value || '',/pf_action\.label/);
});
console.log(`confirm-soft-yes: ${checks} passed`);
