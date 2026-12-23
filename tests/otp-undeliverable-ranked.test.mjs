/** The question after a code that cannot be texted ("the number ending 0000 can't receive text messages"): a reply holding
 * no contact goes to the reply ranker, which may pick EXIT or a person, or route another request; until 2026-12-22 every
 * unread reply restarted verification. An email or a mobile number is never ranked. Synthetic values. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const asked=JSON.parse(readFileSync(new URL('../flows/system.flows.json',import.meta.url))).find(f=>f.id==='otp-text-undeliverable');
const stub=(id,params=[])=>({id,name:id.replace(/-/g,''),version:'1',description:'stub',parameters:params.map(name=>({name,type:'string',description:name})),variables:{},
   steps:[{id:id+'_ran',type:'SET',variable:'noop',value:`(cargo.went={flow:'${id}'${params.map(p=>`,${p}:typeof ${p}==='undefined'?'':${p}`).join('')}},true)`},{id:id+'_said',type:'SAY',value:'went '+id}]});
const other={id:'report-card',name:'ReportCard',version:'1',primary:true,description:'Report a stolen card',variables:{},steps:[{id:'rc',type:'SAY',value:'went report-card'}]};
let option='answers',ranked=[];
const ai=async(_s,_u,_m,r)=>{if(r?.task==='rank_reply'){ranked.push(r);return JSON.stringify({option});}return JSON.stringify({flowName:/stolen|robaron/.test(String(r?.input))?'ReportCard':'None',parameters:{}});};
let checks=0;const ok=(c,m)=>{assert.ok(c,m);checks++;};
for(const [lang,voice] of [['en',false],['en',true],['es',false],['es',true]]){
   const tag=`${lang} ${voice?'call':'text'}`;
   const reply=async(content,verdict='answers')=>{
      option=verdict;ranked=[];
      const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS.filter(f=>!['authenticate-user','contact-support','live-agent-requested'].includes(f.id)),asked,stub('authenticate-user',['email','cell_number']),stub('contact-support'),stub('live-agent-requested'),other]),[],STANDARD_FUNCTIONS,{},false,lang);engine.disableCommands();
      let s=engine.initSession('u','otp-undeliverable-'+Math.random(),lang);
      Object.assign(s.cargo,{voice,verb:voice?'say':'type',verb_es:voice?'diga':'escriba',authOptions:{parent_form:''},authCancelFlow:'contact-support',otpUndeliverableTo:'8185550000'});
      s=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content:'start',start:{flow:'otp-text-undeliverable',arguments:{}}},s)));
      ok(/can't receive text messages|no puede recibir mensajes de texto/.test(s.response),`${tag}: asked`);
      s=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content},s)));return {text:String(s.response||''),went:s.cargo.went||{}};
   };
   let r=await reply('robin@example.com');ok(r.went.flow==='authenticate-user'&&r.went.email==='robin@example.com'&&!ranked.length,`${tag}: an email is used, unranked ${JSON.stringify(r)}`);
   r=await reply('818-555-0111');ok(r.went.flow==='authenticate-user'&&/8185550111/.test(r.went.cell_number)&&!ranked.length,`${tag}: a mobile number is used, unranked`);
   r=await reply(lang==='es'?'me robaron la tarjeta':'my card was stolen','new_request');ok(/report-card/.test(r.text)&&!r.went.flow&&ranked.length===1,`${tag}: another request is routed ${JSON.stringify(r)}`);
   ok(['choice:exit','choice:__agent'].every(k=>ranked[0].options.includes(k)),`${tag}: EXIT and a person are offered`);
   r=await reply(lang==='es'?'ya no quiero seguir con esto':'forget about all of this','choice:exit');ok(r.went.flow==='contact-support',`${tag}: a ranked EXIT leaves`);
   r=await reply(lang==='es'?'páseme con alguien de ahí':'put somebody on for me','choice:__agent');ok(r.went.flow==='live-agent-requested',`${tag}: a ranked request for a person ${JSON.stringify(r)}`);
   r=await reply(lang==='es'?'el otro que tengo':'the other one I have');ok(r.went.flow==='authenticate-user'&&!r.went.email,`${tag}: an answer with no contact asks again`);
}
console.log(`otp undeliverable: ${checks} checks passed`);
