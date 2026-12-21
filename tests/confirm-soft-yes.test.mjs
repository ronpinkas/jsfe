/** confirm.soft_yes (opt-in, firm confirmations; owner 2026-12-21): the reply ranker is also offered YES, so a reply that agrees
 * is read as agreeing and not as another choice. A YES it picks confirms nothing: the caller hears that exact confirmation is
 * required for the action, then the question again, without "sorry". Only the exact YES (or key 1) confirms. Without the
 * attribute a firm confirmation is unchanged: YES is never offered. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,formFlow,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
function fixture({soft_yes,pick='yes'}={}){
 const form=formFlow({id:'pay',name:'Pay',primary:true,description:'Make a payment',contract:{summary:'Make a payment'},confirm_soft:false,
  inputs:[{name:'amount',label:'amount',profile:{kind:'text'},question:'How much?'}],
  confirm:{question:'Charge it now? Say YES or NO.',question_es:'¿Lo cobro ahora? Diga SÍ o NO.',...(soft_yes?{soft_yes}:{})},
  after:[{id:'effect',type:'SET',variable:'noop',value:'(cargo.paid=true,true)'}]});
 const giveUp={id:'give-up',name:'GiveUp',description:'A person takes over',parameters:[{name:'context',type:'string'},{name:'context_es',type:'string'}],steps:[{id:'gave-up',type:'SET',variable:'noop',value:'(cargo.gaveUp=true,true)'}]};
 const cfg={pick,offered:null};
 const ai=async(system,user,schema,r)=>{if(r.task==='rank_reply'){cfg.offered=r.options;return JSON.stringify({option:r.options.includes('choice:'+cfg.pick)?'choice:'+cfg.pick:'answers'});}return null;};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,form,giveUp]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=false;
 return {cfg,get session(){return session;},set lang(l){session.language=l;},async say(content,start){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start:{flow:'pay',arguments:{}}}:{})},session)));return session.response||'';}};
}
const SOFT={action:'this payment',action_es:'este pago'};
async function atConfirm(t){await t.say('start',true);assert.match(await t.say('fifty'),/Charge it now|Lo cobro/);}
await test('offered YES; a YES pick says exact confirmation is required, asks again, charges nothing',async()=>{
 const t=fixture({soft_yes:SOFT});await atConfirm(t);const r=await t.say('sure, go ahead with that payment');
 assert.ok(t.cfg.offered.includes('choice:yes'),String(t.cfg.offered));
 assert.equal(t.session.cargo.paid,undefined);
 assert.match(r,/^Exact confirmation is required for this payment\.\s+Charge it now\? Say YES or NO\.$/,r);
 assert.doesNotMatch(r,/sorry|didn't catch/i);
});
await test('then the exact YES charges',async()=>{
 const t=fixture({soft_yes:SOFT});await atConfirm(t);await t.say('sure, go ahead with that payment');await t.say('yes');assert.equal(t.session.cargo.paid,true);
});
await test('Spanish line',async()=>{
 const t=fixture({soft_yes:SOFT});t.lang='es';await atConfirm(t);const r=await t.say('sí, adelante con ese pago');
 assert.match(r,/^Se requiere una confirmación exacta para este pago\.\s+¿Lo cobro ahora\?/,r);assert.equal(t.session.cargo.paid,undefined);
});
await test('a NO pick is still the NO',async()=>{
 const t=fixture({soft_yes:SOFT,pick:'no'});await atConfirm(t);await t.say('no, I changed my mind about that');
 assert.equal(t.session.cargo.paid,undefined);assert.deepEqual(Object.values(t.session.cargo.formConfirm),['no']);
});
await test('repeated soft YES counts as tries: the fourth goes to a person, nothing charged',async()=>{
 const t=fixture({soft_yes:SOFT});await atConfirm(t);
 for(let i=0;i<3;i++)assert.match(await t.say('sure, go ahead with that payment'),/Exact confirmation is required/);
 await t.say('sure, go ahead with that payment');assert.equal(t.session.cargo.gaveUp,true);assert.equal(t.session.cargo.paid,undefined);
});
await test('without soft_yes: unchanged, YES is never offered',async()=>{
 const t=fixture();await atConfirm(t);const r=await t.say('sure, go ahead with that payment');
 assert.ok(!t.cfg.offered.includes('choice:yes'));assert.doesNotMatch(r,/Exact confirmation/);assert.equal(t.session.cargo.paid,undefined);
});
console.log(`confirm-soft-yes: ${checks} passed`);
