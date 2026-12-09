/** ask-email: a reply in words that no reader takes is ranked against the question's own options (owner 2026-12-09). Prod 12-08:
 * 'Ok, para enviarlo.' at the statement offer and 'It is right there.' at the read-back went to the Guru by a word count; the Guru
 * said 'Thank you for confirming' and nothing was sent. An address, a spelled fragment and whole-answer OK/YES stay lexical. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const probe={id:'email-probe',name:'EmailProbe',version:'1',description:'Ask for an email through the actual worker.',steps:[
   {id:'ask',type:'FLOW',value:'ask-email',callType:'call',parameters:{question:'I will send it to the email on file starting with a at gmail.com. Press 1 or say OK to send it, or say another email.',question_es:'Lo enviaré al correo registrado. Presione 1 o diga OK para enviarlo, o diga otro correo electrónico.',on_file:'{{cargo.testOnFile}}'}},
   {id:'done',type:'SAY',value:'TEST sent to {{cargo.email}}'}]};
let option='answers',asked=[];
const ai=async(system,user,schema,r)=>{if(r?.task==='rank_reply'){asked.push({options:r.options,question:r.question,input:r.input});return JSON.stringify({option});}return '{"flowName":"None"}';};
const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,probe]),[],{...STANDARD_FUNCTIONS},{},false,'en');engine.disableCommands();
let s,checks=0;
const say=async content=>{s=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content},JSON.parse(JSON.stringify(s)))));return String(s.response||'').replace(/\s+/g,' ');};
async function begin(onFile='ana@gmail.com',language='en'){
   s=engine.initSession('u','ask-email-rank-'+Math.random(),language);
   Object.assign(s.cargo,{voice:true,verb:'say',verb_es:'diga',testOnFile:onFile});
   s=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content:'start',start:{flow:'email-probe',arguments:{}}},s)));
   return String(s.response||'');
}
const ok=(cond,msg)=>{assert.ok(cond,msg);checks++;};
// the offer
await begin('ana@gmail.com','es'); asked=[]; option='choice:ok';
let r=await say('Ok, para enviarlo.');
ok(asked.length===1&&asked[0].options.includes('choice:ok')&&asked[0].options.includes('choice:another'),`prod CA2ca039 offer: ranked with ok/another ${JSON.stringify(asked[0]?.options)}`);
ok(/TEST sent to ana@gmail\.com/.test(r),`ranked ok: the address on file is used [${r}]`);
await begin(); asked=[]; option='choice:another';
r=await say('I would rather use a different one.');
ok(asked.length===1&&/What email address should I send it to\?/.test(r),`ranked another: the address is asked [${r}]`);
await begin(); asked=[];
r=await say('OK');
ok(asked.length===0&&/TEST sent to ana@gmail\.com/.test(r),`whole-answer OK: lexical, not ranked [${r}]`);
await begin(); asked=[];
r=await say('bob at gmail dot com');
ok(asked.length===0&&/I have b o b at g m a i l dot c o m/.test(r),`an address: lexical, read back, not ranked [${r}]`);
await begin(); asked=[]; option='answers';
r=await say('I am not sure about that.');
ok(asked.length===1&&!/TEST sent/.test(r),`ranked, nothing picked: not sent, asked again [${r}]`);
// the read-back
await begin(); await say('bob at gmail dot com'); asked=[]; option='choice:yes';
r=await say('It is right there.');
ok(asked.length===1&&asked[0].options.includes('choice:yes')&&asked[0].options.includes('choice:no'),`prod CAca6195 read-back: ranked with yes/no ${JSON.stringify(asked[0]?.options)}`);
ok(/TEST sent to bob@gmail\.com/.test(r),`ranked yes: the address read back is used [${r}]`);
await begin(); await say('bob at gmail dot com'); asked=[]; option='choice:no';
r=await say('That is not my address.');
ok(asked.length===1&&!/TEST sent/.test(r),`ranked no: not used, asked again [${r}]`);
await begin(); await say('bob at gmail dot com'); asked=[];
r=await say('yes');
ok(asked.length===0&&/TEST sent to bob@gmail\.com/.test(r),`whole-answer YES: lexical [${r}]`);
await begin(); await say('bob at gmail dot com'); asked=[];
r=await say('no, carl at gmail dot com');
ok(asked.length===0&&/I have c a r l at g m a i l dot c o m/.test(r),`a correction at the read-back: read back, not ranked [${r}]`);
console.log(`ask-email rank: ${checks} checks passed`);
