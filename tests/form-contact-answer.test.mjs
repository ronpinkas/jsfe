// contact_answer (owner 2026-12-22): a phone or an email given in a sentence is judged and extracted before the validator; a bare one
// goes straight to it. Synthetic values.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {contactArguments} from '../dist/helpers/contact.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {resolveFormInputs} from '../dist/helpers/form-state.js';
const quiet={info(){},debug(){},warn(){},error(...a){throw new Error(a.map(String).join(' '));}};
const check={id:'reach-check',name:'ReachCheck',version:'1',scope:'isolated',description:'synthetic',parameters:['form','input','value'].map(name=>({name,type:'string',description:name})),variables:{},
   steps:[{id:'rc',type:'SET',variable:'noop',value:"(cargo.seen=(cargo.seen||[]).concat([value]),cargo.inputCheck=value==='none'?{ok:true,value:'none'}:(readPhone(value)||readEmail(value))?{ok:true,value:readPhone(value)||readEmail(value)}:{ok:false,message:'No phone or email.'},true)"}]};
const run=async(reply,{verdict='answers',extracted={},voice=true,fail=false,extra={},field={}}={})=>{
   const form=defineForm({id:'visit',name:'Visit',version:'1',description:'A visit',process:'Booking a visit',contract:{summary:'Book a visit'},...extra,inputs:[
      {name:'reach',label:'contact',question:'How do we reach you?',argument_description:'A phone number or email',contact_answer:true,validator:'reach-check',profile:{kind:'choice',choices:[{key:'none',phrases:['none']}],accept_other:true},...field},
      {name:'zip',label:'zip',profile:{kind:'digits',min:5,max:5},question:'What ZIP code?'}]});
   const calls=[];
   const ai=async(system,_u,_m,request)=>{if(request?.task==='rank_reply'){calls.push('rank');return JSON.stringify({option:verdict});}
      if(/CurrentQuestion/.test(JSON.stringify([system,_u,_m,request]))){calls.push('extract');calls.system=JSON.stringify([system,_u,_m]);if(fail)throw new Error('synthetic outage');return JSON.stringify({parameters:extracted});}
      return JSON.stringify({flowName:'None',parameters:{}});};
   const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,check,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
   let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=voice;
   const say=async(content,start)=>{session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start}:{})},session)));};
   await say('start',{flow:'visit',arguments:{}});await say(reply);
   return {text:session.response||'',calls,seen:session.cargo.seen||[],value:Object.values(session.cargo?.forms||{}).find(f=>f.values)?.values.reach};
};
let n=0;const t=async(name,f)=>{try{await f();n++;}catch(e){console.error('FAILED '+name);throw e;}};
const SPOKEN='you can reach me at jane dot doe at gmail dot com';
await t('an email in a sentence is extracted, never joined with it',async()=>{const r=await run(SPOKEN,{extracted:{phone:'',email:'jane.doe@gmail.com'}});
   assert.deepEqual([...r.calls],['rank','extract']);assert.equal(r.value,'jane.doe@gmail.com');assert.deepEqual(r.seen,['jane.doe@gmail.com']);assert.match(r.text,/ZIP/);assert.ok(r.calls.system.includes(contactArguments(true)[1].description));});
await t('spoken digit and separator instructions are limited to voice email extraction',async()=>{
   const spoken=contactArguments(true).find(p=>p.name==='email').description;
   assert.match(spoken,/spoken digit.*numeral/);
   assert.match(spoken,/separator.*punto.*guion/);
   assert.match(spoken,/final correction/);
   const text=await run('my address is ava.42@example.com',{voice:false,extracted:{email:'ava.42@example.com'}});
   assert.equal(text.value,'ava.42@example.com');
   assert.ok(!text.calls.system.includes(spoken));
});
await t('a phone in a sentence is extracted, spoken in words too',async()=>{assert.equal((await run('call my cell, eight one eight five five five zero one four seven',{extracted:{phone:'8185550147',email:''}})).value,'8185550147');
   assert.equal((await run('llame al 818 555 0147 por favor',{extracted:{phone:'818 555 0147'}})).value,'8185550147');});
await t('a phone the caller did not say is not taken',async()=>{const r=await run('use my work phone',{extracted:{phone:'2135550100'}});assert.equal(r.value,undefined);assert.match(r.text,/No phone or email[\s\S]*reach you/);});
await t('a written address is read from the words, whatever the model extracted',async()=>{const text=(reply,email)=>run(reply,{voice:false,extracted:{phone:'',email}});
   assert.equal((await text('please email right@example.com thanks','wrong@example.com')).value,'right@example.com');
   assert.equal((await text('not old@example.com, use new@example.com','new@example.com')).value,'new@example.com');
   assert.equal((await text('escríbame a josé.pérez@example.com por favor','wrong@example.com')).value,'jose.perez@example.com','accents are dropped, never a boundary');
   assert.equal((await text('no maría@example.com, use josé.pérez@example.com','jose.perez@example.com')).value,'jose.perez@example.com');
   assert.equal((await text('write to jane@gamil.com thanks','jane@gamil.com')).value,'jane@gmail.com');
   assert.equal((await text('I am Jhonatan Rios 87@example.com','rios87@example.com')).value,undefined,'a name typed with a space is asked again');
   const r=await text('not old@example.com, use new@example.com','wrong@example.com');assert.equal(r.value,undefined);assert.match(r.text,/reach you/);});
await t('contact_answer is judged in a form that opts out (rank_answers: false), as an open question is',async()=>{
   const r=await run('my phone is 818 555 0147',{extra:{rank_answers:false},extracted:{phone:'8185550147'}});assert.deepEqual([...r.calls],['rank','extract']);assert.equal(r.value,'8185550147');});
await t('nothing extracted: refused, the sentence is never joined',async()=>{const r=await run(SPOKEN,{extracted:{}});assert.equal(r.value,undefined);assert.match(r.text,/No phone or email/);});
await t('extraction down: what is plainly visible is taken, else asked again',async()=>{assert.equal((await run('my number is 818 555 0147 thanks',{fail:true})).value,'8185550147');
   assert.equal((await run('write to jane.doe@example.com thanks',{fail:true,voice:false})).value,'jane.doe@example.com');assert.equal((await run(SPOKEN,{fail:true})).value,undefined);});
await t('a bare number or address asks no model',async()=>{for(const [said,value] of [['818 555 0147','8185550147'],['jane.doe@example.com','jane.doe@example.com']]){const r=await run(said);assert.deepEqual([...r.calls],[]);assert.equal(r.value,value);}});
await t('any other verdict extracts nothing',async()=>{for(const verdict of ['new_request','abort','irrelevant','asks']){const r=await run('what is this about at my dot',{verdict,extracted:{email:'a@example.com'}});assert.ok(!r.calls.includes('extract'),verdict);assert.equal(r.value,undefined);assert.deepEqual(r.seen,[],verdict);
      if(verdict==='irrelevant'||verdict==='asks')assert.match(r.text,/reach you/);}});
await t("the field's own choice, in other words",async()=>{const r=await run('there is nothing I could give you',{verdict:'choice:none'});assert.deepEqual([...r.calls],['rank']);assert.equal(r.value,'none');});
await t('must_complete: a new request extracts nothing and asks again',async()=>{const r=await run('pay my bill',{verdict:'new_request',field:{must_complete:true}});assert.deepEqual([...r.calls],['rank']);assert.equal(r.value,undefined);assert.match(r.text,/reach you/);});
await t('declaration',async()=>{const ok={name:'a',validator:'v',contact_answer:true,profile:{kind:'text'}};assert.doesNotThrow(()=>resolveFormInputs([ok]));
   for(const bad of [{...ok,contact_answer:'yes'},{...ok,validator:undefined},{...ok,profile:{kind:'digits',min:3,max:4}}])assert.throws(()=>resolveFormInputs([bad]),/contact_answer/);});
console.log(`form contact answer: ${n} checks passed`);
