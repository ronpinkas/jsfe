// rank_parameters on a free-text question (owner 2026-12-24): an answer its validator refused, or could not confirm, is judged by the
// reply ranker as before, and the declared values are then read from it, for this question and for others of the form. Synthetic places.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(...a){throw new Error(a.map(String).join(' '));}};
// a one-word place is confirmed, several words are kept unconfirmed, a digit is refused
const check={id:'place-check',name:'PlaceCheck',version:'1',scope:'isolated',description:'synthetic',parameters:['form','input','value'].map(name=>({name,type:'string',description:name})),variables:{},
   steps:[{id:'pc',type:'SET',variable:'noop',value:"(cargo.seen=(cargo.seen||[]).concat([input+':'+value]),cargo.inputCheck=/^to /.test(value)&&input==='origin'?{ok:false,belongs_to:'destination',value:value.slice(3)}:/\\d/.test(value)?{ok:false,message:'Not a place.'}:/ /.test(value)?{ok:true,value:value,unverified:true}:{ok:true,value:value},true)"}]};
const PARAMS=[{name:'origin',reads:'origin',description:'Where from'},{name:'destination',reads:'destination',description:'Where to'}];
const run=async(replies,{verdict='answers',extracted={},declared=true,fail=false}={})=>{
   const place=(name,question)=>({name,label:name,question,argument_description:'A city',validator:'place-check',profile:{kind:'text'},...(declared?{rank_parameters:PARAMS}:{})});
   const form=defineForm({id:'trip',name:'Trip',version:'1',description:'A trip',process:'Planning a trip',contract:{summary:'Plan a trip'},inputs:[place('origin','Where from?'),place('destination','Where to?'),{name:'zip',label:'zip',profile:{kind:'digits',min:5,max:5},question:'What ZIP code?'}]});
   const calls=[];
   const ai=async(_s,_u,_m,r)=>{calls.push(r?.task);if(r?.task==='rank_reply')return JSON.stringify({option:verdict});
      if(r?.task==='extract_parameters'){if(fail)throw new Error('synthetic outage');return JSON.stringify({parameters:extracted});}return JSON.stringify({flowName:'None',parameters:{}});};
   const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,check,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();engine.intentDetection='two-stage';
   let session=engine.initSession('synthetic',crypto.randomUUID(),'en');
   const say=async(content,start)=>{session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start}:{})},session)));};
   await say('start',{flow:'trip',arguments:{}});for(const r of replies)await say(r);
   const values=Object.values(session.cargo?.forms||{}).find(f=>f.values)?.values||{};
   return {text:session.response||'',calls,seen:session.cargo.seen||[],o:values.origin,d:values.destination};
};
let n=0;const t=async(name,f)=>{try{await f();n++;}catch(e){console.error('FAILED '+name);throw e;}};
const ROUTE='from Avalon to Camelot',BOTH={origin:'Avalon',destination:'Camelot'},TWO=['rank_reply','extract_parameters'];
await t('an unconfirmed answer fills both questions',async()=>{const r=await run([ROUTE],{extracted:BOTH});assert.deepEqual(r.calls,TWO);assert.deepEqual([r.o,r.d],['Avalon','Camelot']);assert.match(r.text,/ZIP/);
   assert.deepEqual(r.seen,['origin:'+ROUTE,'origin:Avalon','destination:Camelot'],'each value is validated alone');});
await t('a refused answer too',async()=>{const r=await run([ROUTE+' on the 5th'],{extracted:BOTH});assert.deepEqual([r.o,r.d],['Avalon','Camelot']);assert.doesNotMatch(r.text,/Not a place/);});
await t('at the second question, a restated first value stays',async()=>{const r=await run(['Avalon',ROUTE],{extracted:BOTH});assert.deepEqual(r.calls,TWO);assert.deepEqual([r.o,r.d],['Avalon','Camelot']);assert.match(r.text,/ZIP/);});
await t('at the second question, the first is corrected when said otherwise',async()=>{const r=await run(['Ravenna',ROUTE],{extracted:BOTH});assert.deepEqual([r.o,r.d],['Avalon','Camelot']);});
await t('only the other value: it is kept and this question is asked again',async()=>{const r=await run(['going to Camelot'],{extracted:{origin:'',destination:'Camelot'}});assert.deepEqual([r.o,r.d],[undefined,'Camelot']);assert.match(r.text,/Where from/);});
await t('a value of several words is not judged twice',async()=>{const r=await run(['from Old Avalon to Camelot'],{extracted:{origin:'Old Avalon',destination:'New Camelot'}});assert.deepEqual(r.calls,TWO);assert.deepEqual([r.o,r.d],['Old Avalon','New Camelot']);});
await t('an extracted value the validator refuses is not stored',async()=>{const r=await run([ROUTE],{extracted:{origin:'Avalon 5'}});assert.equal(r.o,undefined);assert.match(r.text,/Not a place[\s\S]*Where from/);});
await t('nothing extracted, or extraction down: the validator\'s verdict stands',async()=>{for(const o of [{extracted:{}},{fail:true}]){const kept=await run(['Old Avalon'],o);assert.deepEqual([kept.o,kept.d],['Old Avalon',undefined]);
   const refused=await run(['5 Avalon'],o);assert.equal(refused.o,undefined);assert.match(refused.text,/Not a place/);}});
await t('a confirmed answer asks no model',async()=>{const r=await run(['Avalon','Camelot'],{extracted:BOTH});assert.deepEqual(r.calls,[]);assert.deepEqual([r.o,r.d],['Avalon','Camelot']);});
await t('any other verdict extracts nothing',async()=>{for(const verdict of ['new_request','abort','irrelevant','asks']){const r=await run([ROUTE],{verdict,extracted:BOTH});assert.ok(!r.calls.includes('extract_parameters'),verdict);assert.deepEqual([r.o,r.d],[undefined,undefined],verdict);}});
await t("an answer the validator gives to the other question is that question's once the ranker says it answers it",async()=>{for(const declared of [true,false]){const r=await run(['to Camelot'],{declared,extracted:{}});
   assert.deepEqual(r.calls,declared?TWO:['rank_reply']);assert.deepEqual([r.o,r.d],[undefined,'Camelot']);assert.match(r.text,/Where from/);}
   const bad=await run(['to Camelot 5']);assert.deepEqual([bad.o,bad.d],[undefined,undefined],'it is validated there');
   for(const verdict of ['irrelevant','asks']){const no=await run(['to be honest'],{verdict});assert.deepEqual([no.o,no.d,no.calls],[undefined,undefined,['rank_reply']],verdict);assert.match(no.text,/Where from/);}});
await t('without rank_parameters nothing changes',async()=>{const r=await run([ROUTE],{declared:false,extracted:BOTH});assert.deepEqual(r.calls,['rank_reply']);assert.deepEqual([r.o,r.d],[ROUTE,undefined]);});
console.log(`form text arguments: ${n} checks passed`);
