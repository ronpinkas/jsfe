/** The caller names which kind of contact they will give ("Correo", "Teléfono", "Email") at the contact question: the
 * question's own answer, asked again with it acknowledged, never read as another field's choice with the same word (prod
 * 2026-12-12 CAad5b36: "Correo" at the payment's contact question was read as the route's LINK). No network. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const ok=(cond,msg)=>{assert.ok(cond,msg);checks++;console.log('PASS '+msg);};
const plain={id:'plain',name:'Plain',version:'1',primary:true,description:'Look up by phone or email',steps:[{id:'gce',type:'FLOW',value:'get-cell-or-email',callType:'call',parameters:{retry_flow:'plain',cancel_flow:'contact-support'}},{id:'done',type:'SAY',value:'FOUND {{cell_number}}{{email}}'}]};
const support={id:'contact-support',name:'ContactSupport',description:'Support closing',steps:[{id:'cs',type:'SAY',value:'Closing.',value_es:'Cierre.'}]};
const ranked=[];
function fixture(language='en'){
 const engine=new WorkflowEngine(quiet,async(s,u,schema,r)=>{
  if(r && r.task==='rank_reply'){ranked.push(r);return JSON.stringify({option:'answers'});}
  return '{"flowName":"None"}';},[...FLOWS,plain,support],[],STANDARD_FUNCTIONS,{},false,language);engine.disableCommands();
 let s=engine.initSession('u','named',language);Object.assign(s.cargo,{voice:false,verb:'type',verb_es:'escriba'});
 return {async start(flow){s=await engine.updateActivity({role:'user',content:'go',start:{flow,arguments:{}}},JSON.parse(JSON.stringify(s)));return String(s.response||'');},
  async say(content){s=await engine.updateActivity({role:'user',content},JSON.parse(JSON.stringify(s)));return String(s.response||'').replace(/\s+/g,' ');}};
}
for(const [lang,said,line] of [['es','Correo',/^Claro, su correo electrónico\./],['es','mi correo electrónico',/^Claro, su correo electrónico\./],['es','Teléfono',/^Claro, su número de teléfono\./],['en','Email',/^Sure, your email\./],['en','my phone number',/^Sure, your phone number\./]]){
 const t=fixture(lang);await t.start('plain');ranked.length=0;
 const r=await t.say(said);ok(line.test(r)&&!ranked.length&&/(phone|teléfono)/i.test(r.slice(30)),`"${said}" asks again, acknowledged [${r.slice(0,70)}]`);
}
// the identifiers themselves are read as before
{const t=fixture();await t.start('plain');const r=await t.say('8185551234');ok(!/Sure, your/.test(r),`a number is a number [${r.slice(0,60)}]`);}
// inside a sentence it is not the whole answer: the reply ranker reads it, as before
{const t=fixture();await t.start('plain');ranked.length=0;const r=await t.say('I would rather use my email if that works');ok(ranked.length===1&&!/^Sure, your email/.test(r),`a sentence goes to the ranker [${r.slice(0,60)}]`);}
console.log(`identity-contact-named: ${checks} checks passed`);
