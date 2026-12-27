/** "Try again" after a contact the tenant refuses stays inside the task that asked (owner 2026-12-27; prod 12-26, two calls: it
 * rebooted, the caller entered the right code and heard only "Flow completed", the payment gone), and a code that could not be sent
 * leaves nothing behind, so the retry never asks for a code nobody received. Synthetic caller and codes. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {WorkflowEngine} from '../dist/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}},sha=v=>createHash('sha256').update(v).digest('hex'),GOOD='robin@example.com',CELL='8185550000';
const system=JSON.parse(readFileSync(new URL('../flows/system.flows.json',import.meta.url),'utf8'));
const pay={id:'pay',name:'Pay',version:'1',description:'A task behind verification.',steps:[{id:'auth',type:'FLOW',value:'authenticate-user',callType:'call',parameters:{task:'make your payment',task_es:'hacer su pago',email_validator:'known-email'}},{id:'paid',type:'SAY',value:'TEST paying',value_es:'TEST paying'}]};
const known={id:'known-email',name:'KnownEmail',version:'1',description:'Only one email is on file.',parameters:[{name:'email',type:'string'}],steps:[{id:'known',type:'SET',variable:'contact_valid',value:`email === '${GOOD}'`}]};
const tool=(id,properties)=>({id,name:id,description:'Synthetic '+id,parameters:{type:'object',properties},implementation:{type:'local',function:id,retries:0}});
const box={container:{type:'object'},language:{type:'string'}};
const tools=[tool('send-sms-otp',{to:{type:'string'},from:{type:'string'},accountSid:{type:'string'},...box}),tool('send-email-otp',{to:{type:'string'},additional:{type:'boolean'},...box}),tool('validate-otp',{otp:{type:'string'},container:{type:'object'}})];
let smsWorks=true,sent=[];
const store=(c,code)=>{c.otpHash=sha(code);c.otpTimestamp=Date.now();return c.otpHash;};
const functions={...STANDARD_FUNCTIONS,
   // as the host does: the code is stored, then sent
   'send-sms-otp':async({to,container})=>{sent.push(to);store(container,'111111');if(!smsWorks)throw new Error('text refused');container.otpSentOn='sms';return container.otpHash;},
   'send-email-otp':async({to,container})=>{sent.push(to);container.otpSentOn='email';return store(container,'222222');},
   'validate-otp':async({otp,container})=>STANDARD_FUNCTIONS.validateOTP(otp,container)};
const ai=async(s,u,schema,r)=>r?.task==='rank_reply'?JSON.stringify({option:'answers'}):'{"flowName":"None"}';
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
async function open(lang,voice){
   const engine=new WorkflowEngine(quiet,ai,[...system,pay,known],tools,functions,{},false,lang);engine.disableCommands();sent=[];smsWorks=true;
   let s=engine.initSession('u','retry-'+Math.random(),lang);Object.assign(s.cargo,{voice,verb:voice?'say':'type',verb_es:voice?'diga':'escriba',otpVerified:false});
   const turn=async m=>{s=JSON.parse(JSON.stringify(await engine.updateActivity(m,s)));return String(s.response||'').replace(/\s+/g,' ');};
   return {first:()=>turn({role:'user',content:'pay',start:{flow:'pay',arguments:{}}}),say:c=>turn({role:'user',content:c}),get cargo(){return s.cargo;}};
}
for(const lang of ['en','es'])for(const voice of [false,true]){
   const yes=lang==='es'?'sí':'yes',tag=`${lang} ${voice?'call':'text'}`;
   for(const retry of [[yes,GOOD],[GOOD]]){
      const t=await open(lang,voice);await t.first();
      let r=await t.say('wrong@example.org');ok(/could not verify the email|no pude verificar el correo/.test(r),`${tag}: the unknown email is refused [${r}]`);
      for(const x of retry)r=await t.say(x);
      ok(/6-digit|6 dígitos/.test(r)&&sent.join()===GOOD,`${tag}: ${retry.length>1?'try again':'another email at the menu'} sends the code there [${r}]`);
      r=await t.say('222222');ok(/TEST paying/.test(r)&&!/Flow completed|Flujo completado/i.test(r),`${tag}: the task goes on after the code [${r}]`);
   }
   // a text that could not be sent leaves no code: giving the same number again sends a new one, never "the code you received"
   const t=await open(lang,voice);await t.first();smsWorks=false;
   let r=await t.say(CELL);ok(/delivery failed|entrega del mensaje de texto falló/.test(r)&&!t.cargo.otpHash&&!t.cargo.otpTimestamp,`${tag}: a refused text leaves no code [${r}] ${t.cargo.otpHash}`);
   smsWorks=true;await t.say(yes);r=await t.say(CELL);ok(sent.length===2&&/6-digit|6 dígitos/.test(r),`${tag}: a new code is sent [${sent}]`);
   r=await t.say('111111');ok(/TEST paying/.test(r),`${tag}: and it opens the task [${r}]`);
}
console.log(`identity retry keeps task: ${checks} checks passed`);
