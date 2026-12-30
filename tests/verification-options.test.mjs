/** Verification menus, including the default retry path. All destinations are simulated. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WorkflowEngine} from '../dist/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

const quiet={info(){},debug(){},warn(){},error(){}};
const system=JSON.parse(readFileSync(new URL('../flows/system.flows.json',import.meta.url),'utf8'));
const stub=id=>({id,primary:id==='switch-to-text',name:id.replaceAll('-',''),version:'1',description:'Synthetic destination',steps:[{id:'visited',type:'SAY',value:'TEST '+id,value_es:'TEST '+id}]});
const targets=['switch-to-text','try-again','cancel-retry'];
const flows=[...system.filter(f=>!targets.includes(f.id)),...targets.map(stub)];
for(const lang of ['en','es'])for(const voice of [false,true]){
   const es=lang==='es';
   async function reply(input,pick,{otp=false,failed=false,retry='reboot',follow}={}){
      let menu;
      const ai=async(s,u,sch,r)=>{
         if(r?.task!=='rank_reply')return '{"flowName":"None"}';
         menu=r;
         return JSON.stringify({option:'choice:'+pick});
      };
      const e=new WorkflowEngine(quiet,ai,flows,[],STANDARD_FUNCTIONS,{},false,lang);
      e.disableCommands();
      let session=e.initSession('u','test',lang);
      Object.assign(session.cargo,{voice,verb:voice?'say':'type',verb_es:voice?'diga':'escriba',callerId:'8185550112',twilioNumber:'8185550113',
         otpUndeliverableTo:failed?'8185550112':'',otpVerified:false,authOptions:{parent_form:''},otp_cell_number:'8185550112',otpSentOn:'sms'});
      const start=otp?{flow:'get-and-validate-otp-code',arguments:{}}:{flow:'generic-retry-with-options',arguments:{retry_flow:'try-again',cancel_flow:'cancel-retry',retry_call_type:retry}};
      for(const msg of [{content:'start',start},{content:input}]){
         session=JSON.parse(JSON.stringify(await e.updateActivity({role:'user',...msg},session)));
      }
      assert.ok(menu,session.response);
      for(const c of menu.choices){
         assert.ok(c.label,c.key);
         for(const model of [menu.llm,menu.systemOne])assert.ok(JSON.stringify(model).includes(c.label),c.label);
      }
      assert.equal(session.cargo.otpVerified,false);
      if(follow){
         assert.match(session.response,/TEXT|TEXTO/);
         assert.doesNotMatch(session.response,/TEST|did not catch|no le entendí/);
         session=await e.updateActivity({role:'user',content:follow},session);
      }
      return {result:session.response,keys:menu.choices.map(c=>c.key)};
   }
   for(const retry of ['reboot','replace']){
      const a=await reply(es?'Probemos una vez más':'Please give it another try','yes',{retry});
      assert.match(a.result,/TEST try-again/);
      assert.equal(a.keys.includes('text'),voice);
   }
   for(const otp of [true,false]){
      for(const failed of [false,true]){
         const a=await reply(otp?(es?'Estoy ocupado por ahora':'I am busy right now'):(es?'Prefiero dejarlo así':'I would rather stop here'),otp?'later':'exit',{otp,failed});
         assert.equal(a.keys.includes('text'),voice&&!failed);
         if(otp)assert.equal(/say TEXT|diga TEXTO/.test(a.result),voice&&!failed,a.result);
         else assert.match(a.result,/TEST cancel-retry/);
      }
      if(voice){
         const a=await reply(es?'Sigamos esta conversación por mensaje de texto':'Let us continue this conversation by text message','text',{otp,follow:es?'TEXTO':'TEXT'});
         assert.match(a.result,/TEST switch-to-text/);
         const b=await reply(es?'Mándeme los detalles por mensaje':'Text me the details','text',{otp});
         assert.doesNotMatch(b.result,/TEST switch-to-text/);
         assert.match(b.result,/TEXT|TEXTO/);
         if(!otp){
            const again=await reply('Let us switch to messaging','text',{follow:es?'sí':'yes'});
            assert.match(again.result,/TEST try-again/);
            const twice=await reply('Let us switch to messaging','text',{follow:'Let us switch to messaging'});
            assert.match(twice.result,/TEST cancel-retry/);
         }
      }
   }
}
console.log('Verification and retry options — all checks passed');
