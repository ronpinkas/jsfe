/** A field of a sub-form is acknowledged by its own name, whichever form is open (owner 2026-12-30; prod web 12-30: a street given at
 * the time question heard "Got it, your service address: street address."). The joined label stays the engine's own, to tell the field
 * from the same field of another form. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS,formInputChain,enrichFormMatches} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};let checks=0;
const check=(ok,label)=>{assert.ok(ok,label);checks++;};
const zip={name:'zip',label:'ZIP code',label_es:'código postal',names:['zip code','zip','código postal'],profile:{kind:'digits',min:5,max:5},question:'What is the ZIP code?',question_es:'¿Cuál es el código postal?'};
const place=defineForm({id:'place',name:'Place',contract:{summary:'Collect a place'},inputs:[zip]});
const visitWith=(more)=>defineForm({id:'visit',name:'Visit',primary:true,description:'Book a visit',contract:{summary:'Book a visit'},
 inputs:[{name:'day',label:'day',label_es:'día',profile:{kind:'choice',choices:[{key:'mon',phrases:['monday','lunes']},{key:'tue',phrases:['tuesday','martes']}]},question:'Which day, Monday or Tuesday?',question_es:'¿Qué día, lunes o martes?'},
  ...more,
  {name:'note',label:'note',label_es:'nota',profile:{kind:'choice',choices:[{key:'dog',phrases:['dog','perro']},{key:'none',phrases:['nothing','nada']}]},question:'Any note?',question_es:'¿Alguna nota?'}],
 after:[{id:'effect',type:'SET',variable:'noop',value:'true'}]});
const start=async(language,voice,more=[{name:'site',label:'service address',label_es:'dirección del servicio',form:'place'}])=>{
 const visit=visitWith(more);
 const engine=new WorkflowEngine(quiet,async(_s,_u,_m,r)=>r?.task==='rank_reply'?'{"option":"answers"}':'{"parameters":{}}',linkFormSchemas([...FLOWS,place,visit]),[],STANDARD_FUNCTIONS,{},false,language);engine.disableCommands();
 let session=engine.initSession('synthetic',crypto.randomUUID(),language);session.cargo.voice=voice;
 const say=async(content,start)=>{session=await engine.updateActivity({role:'user',content,...(start?{start:{flow:'visit',arguments:{}}}:{})},session);return String(session.response||'').replace(/\s+/g,' ').trim();};
 await say('start',true);return {say,get cargo(){return session.cargo;}};
};
for(const voice of [false,true]){
 for(const [language,words] of [['en',{give:'zip code 91352',change:'zip code 90023',day:'monday',took:/^Got it, your ZIP code\. Which day/,noted:/^Okay, I noted your ZIP code\./,known:/^Thank you, I already have your ZIP code\./}],
  ['es',{give:'código postal 91352',change:'código postal 90023',day:'lunes',took:/^Entendido, su código postal\. ¿Qué día/,noted:/^Listo, anoté su código postal\./,known:/^Gracias, ya tengo su código postal\./}]]){
  const t=await start(language,voice),at=`${voice?'voice':'text'} ${language}`;
  let r=await t.say(words.give);check(words.took.test(r),`${at}: taken at another question [${r}]`);
  r=await t.say(words.give);check(words.known.test(r),`${at}: given again [${r}]`);
  r=await t.say(words.change);check(words.noted.test(r),`${at}: changed [${r}]`);
  r=await t.say(words.day);check(/note|nota/.test(r)&&!/ZIP|postal/.test(r),`${at}: the form goes on, the ZIP code kept [${r}]`);
 }
}
{ // the question between two fields names each by its own name; two that share one keep the form's name, which alone tells them apart
 const code={name:'code',label:'gate code',label_es:'código de entrada',profile:{kind:'digits',min:5,max:5},question:'What is the gate code?',question_es:'¿Cuál es el código de entrada?'};
 const site={name:'site',label:'service address',label_es:'dirección del servicio',form:'place'},billing={name:'billing',label:'billing address',label_es:'dirección de facturación',form:'place'};
 for(const voice of [false,true])for(const [language,inputs,want,pick,after] of [
  ['en',[site,code],/^Is 91352 your ZIP code or your gate code\? .*(say|type|Type) ZIP CODE, .*GATE CODE\.$/,'zip code',/^Got it, your ZIP code\./],
  ['es',[site,code],/^¿91352 es su código postal o su código de entrada\? .*CÓDIGO POSTAL, .*CÓDIGO DE ENTRADA\.$/,'código postal',/^Entendido, su código postal\./],
  ['en',[site,billing],/^Is 91352 your service address: ZIP code or your billing address: ZIP code\?/,'2',/^Got it, your ZIP code\./]]){
  const t=await start(language,voice,inputs),at=`${voice?'voice':'text'} ${language} ${inputs[1].name}`;
  let r=await t.say('91352');check(want.test(r),`${at}: asked which [${r}]`);
  r=await t.say(pick);check(after.test(r),`${at}: the name heard picks it [${r}]`);
 }
}
{ // the engine still tells it apart, and an option read at a choice keeps the option's label
 const t=await start('en',false);const root=Object.keys(t.cargo.forms).find(k=>k.startsWith('visit')),chain=formInputChain(t.cargo.forms,root,t.cargo),field=chain.find(i=>i.name==='zip');
 assert.deepEqual([field.label,field.label_es,field.own_label,field.own_label_es],['service address: ZIP code','dirección del servicio: código postal','ZIP code','código postal']);checks++;
 check(chain.find(i=>i.name==='day').own_label===undefined,'a field of the open form has one label');
 const hit=extra=>({form:field.form,name:'zip',value:'91352',...extra});
 const {hits:[plain,option]}=enrichFormMatches({hits:[hit(),hit({option_label:'Option A'})],ambiguous:[]},chain,root);
 assert.deepEqual([plain.own_label,plain.label,option.label,option.own_label],['ZIP code','service address: ZIP code','Option A',undefined]);checks++;
}
console.log(`PASS form-ack-own-label (${checks})`);
