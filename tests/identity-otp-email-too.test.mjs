/** A caller who cannot find the texted code, or asks for another way, gets a second code at the account's email without a
 * question (owner 2026-10-30, prod voice call of 10-30: seven "I can't find it" and two "another way" each heard "I sent it
 * by text message" again). The texted code stays valid beside the emailed one; one email per challenge; with no email on
 * file, or a refused address, the caller hears where the code went (no person is offered unasked; owner 2026-11-28).
 * Synthetic caller and codes. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const sha=v=>createHash('sha256').update(v).digest('hex');
const variable=value=>({type:typeof value,value});
const probe={id:'otp-probe',name:'OtpProbe',version:'1',description:'Ask for the code through the actual collector and validator.',steps:[{id:'ask',type:'FLOW',value:'get-and-validate-otp-code',callType:'call'},{id:'done',type:'SAY',value:'TEST verified'}]};
const resend={id:'resend-otp-code',name:'ResendOtpCode',version:'1',description:'Count resends.',steps:[{id:'record',type:'SET',variable:'noop',value:'(cargo.testResends=Number(cargo.testResends||0)+1,true)'}]};
const tool=(id,properties)=>({id,name:id,description:'Synthetic '+id,parameters:{type:'object',properties},implementation:{type:'local',function:id,retries:0}});
const tools=[tool('send-email-otp',{to:{type:'string'},container:{type:'object'},language:{type:'string'},additional:{type:'boolean'}}),tool('validate-otp',{otp:{type:'string'},container:{type:'object'}})];
let emails=[],refuse=false,checks=0;
const functions={...STANDARD_FUNCTIONS,
   'send-email-otp':async({to,container,additional})=>{emails.push({to,additional});if(refuse)throw new Error('Failed to generate OTP: address refused');const h=sha('222222');if(additional){container.otpAltHash=h;container.otpAltTimestamp=Date.now();}return h;},
   'validate-otp':async({otp,container})=>STANDARD_FUNCTIONS.validateOTP(otp,container)};
let rankOption='answers';
let offered=[];
const ai=async(system,user,schema,r)=>r?.task==='rank_reply'?(offered=r.choices||[],JSON.stringify({option:rankOption})):'{"flowName":"None"}';
const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,probe,resend]),tools,functions,{},false,'en');engine.disableCommands();
let s;
const say=async content=>{s=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content},JSON.parse(JSON.stringify(s)))));return String(s.response||'').replace(/\s+/g,' ');};
async function begin(language,voice,altEmail='robin@example.com'){
   emails=[];refuse=false;
   s=engine.initSession('u','otp-email-too-'+Math.random(),language);
   Object.assign(s.cargo,{voice,verb:voice?'say':'type',verb_es:voice?'diga':'escriba',authOptions:{parent_form:''},authCancelFlow:'contact-support',otpVerified:false,otp_cell_number:'8185550000',otp_email:'',otpSentOn:'sms',otpHash:sha('111111'),otpTimestamp:Date.now(),otpAltEmail:altEmail,otpAltSent:false});
   s=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content:'start',start:{flow:'otp-probe',arguments:{}}},s)));
   return String(s.response||'');
}
const ok=(cond,msg)=>{assert.ok(cond,msg);checks++;};
const W={en:{text:'Okay, I also sent a code to your email ro***@example.com.',voice:'Okay, I also sent a code to your email starting with r, o, at example.com.',also:/the 6-digit verification code you received at cell ending with (0000|0, 0, 0, 0) or at your email (ro\*\*\*@example\.com|starting with r, o, at example\.com)\./,where:/^I sent it by text message to the cell ending with (0000|0, 0, 0, 0), and I also sent a code to your email/},
   es:{text:'Muy bien, también le envié un código a su correo ro***@example.com.',voice:'Muy bien, también le envié un código a su correo que empieza con r, o, arroba example.com.',also:/el código de verificación de 6 dígitos que recibió en celular que termina con (0000|0, 0, 0, 0) o en su correo (ro\*\*\*@example\.com|que empieza con r, o, arroba example\.com)\./,where:/^Se lo envié por mensaje de texto al celular que termina con (0000|0, 0, 0, 0), y también le envié un código a su correo/}};
const RANKED={"Let's try another way.":'choice:another_way',"I'm sorry, there's no code.":'choice:resend'};
const SAID={en:["I can't find it.","Let's try another way.","Don't have it.","I'm sorry, there's no code."],es:['No lo encuentro.','¿Hay otra forma?','No me llegó.','No lo tengo.']};
for(const lang of ['en','es'])for(const voice of [false,true]){
   const w=W[lang],tag=`${lang} ${voice?'call':'text'}`;
   for(const said of SAID[lang]){
      // a sentence reaches the reply ranker (owner 2026-12-13: whole replies only); its verdict, measured live, is stubbed here
      rankOption=RANKED[said] || 'answers';
      await begin(lang,voice);
      const r=await say(said);
      ok(r.startsWith(voice?w.voice:w.text)&&w.also.test(r),`${tag}: "${said}" emails a second code and says so, no question [${r}]`);
      ok(emails.length===1&&emails[0].to==='robin@example.com'&&emails[0].additional===true&&!s.cargo.testResends,`${tag}: one email, additional; no text resent (${JSON.stringify(emails)})`);
   }
   rankOption='answers';
   // either code works afterwards
   await begin(lang,voice);await say(SAID[lang][0]);
   let r=await say('111111');ok(s.cargo.otpVerified===true&&/TEST verified/.test(r),`${tag}: the texted code still works [${r}]`);
   await begin(lang,voice);await say(SAID[lang][0]);
   r=await say('222222');ok(s.cargo.otpVerified===true&&s.cargo.otpAltHash===null&&s.cargo.otpHash===null,`${tag}: the emailed code works and both are cleared [${r}]`);
   // once per challenge: a second difficulty hears where both went
   await begin(lang,voice);await say(SAID[lang][0]);
   r=await say(SAID[lang][0]);ok(emails.length===1&&w.where.test(r),`${tag}: a second "can't find" sends nothing more and says where both went [${r}]`);
   // no email on file: where the code went, and no person offered (owner 2026-11-28)
   await begin(lang,voice,'');
   r=await say(SAID[lang][0]);ok(!emails.length&&/^(I sent it by text message|Se lo envié por mensaje de texto)/.test(r),`${tag}: no email on file, where the code went [${r}]`);
   r=await say(SAID[lang][1]);ok(!emails.length&&!/AGENTE?\b/.test(r),`${tag}: another way with no email offers no agent [${r}]`);
   // an address stored in capitals is masked in lowercase (maskEmail)
   await begin(lang,voice,'ROBIN@EXAMPLE.COM');
   r=await say(SAID[lang][0]);ok(r.startsWith(voice?w.voice:w.text)&&!/EXAMPLE/.test(r)&&emails[0].to==='ROBIN@EXAMPLE.COM',`${tag}: a capitalised address is said in lowercase, sent as stored [${r}]`);
   // a refused address: where the code went, and no second attempt
   await begin(lang,voice);refuse=true;
   r=await say(SAID[lang][0]);ok(emails.length===1&&s.cargo.otpAltSent==='failed'&&/^(I sent it by text message|Se lo envié por mensaje de texto)/.test(r)&&!/also|también/.test(r.split('.')[0]),`${tag}: a refused address says where the code went [${r}]`);
   r=await say(SAID[lang][0]);ok(emails.length===1,`${tag}: and is not tried again`);
}
// "I don't have that phone" (owner 2026-11-26; prod 11-25 CA7f25: the code went to the account's cell on file, the caller no
// longer had it, an email was on file and nothing was sent there): the second code goes to the email. Said in words, and in
// other words through the reply ranker.
const NO_PHONE={en:["I don't have that phone number anymore.",'I changed my number last year.'],es:['Ya no tengo ese teléfono.','Cambié de número el año pasado.']};
for(const lang of ['en','es'])for(const voice of [false,true]){
   const w=W[lang],tag=`${lang} ${voice?'call':'text'}`;
   for(const [i,said] of NO_PHONE[lang].entries()){
      rankOption='choice:no_phone';   // said in a sentence, the ranker reads it (owner 2026-12-13)
      await begin(lang,voice);
      let r=await say(said);
      ok(r.startsWith(voice?w.voice:w.text)&&emails.length===1&&emails[0].to==='robin@example.com'&&emails[0].additional===true,`${tag}: "${said}" emails a second code and says so [${r}]`);
      await begin(lang,voice,'');
      r=await say(said);
      // no email known to the step (none on file, or the caller gave a phone and no account was read): nothing is sent, and the
      // caller may still give an email, which starts a new challenge there (an identity-recovery journey)
      ok(!emails.length&&(lang==='es'?/el código no le puede llegar ahí\. Puede usar el correo electrónico de su cuenta\./:/the code can't reach you there\. You can use the email on your account instead\./).test(r)&&!/AGENTE?\b/.test(r),`${tag}: "${said}" with no email known: nothing sent, an email may be given [${r}]`);
   }
   rankOption='answers';
}
// The email word once the code went to the email too names where the code is (prod 2026-12-13 CA56b10d: "Y en el correo
// dice, 3 0" dropped the code for the contact question): the code is still asked, the reply to the ranker. Before the email
// code, the same word still asks to use the email instead.
for(const [lang,said] of [['es','Y en el correo dice, 3 0'],['en','And in the email it says, 3 0']]){
   rankOption='choice:has_code';
   await begin(lang,true);await say(SAID[lang][0]);
   let r=await say(said);
   ok(!/(phone or email|teléfono o correo)/.test(r)&&s.cargo.otpAltSent===true,`${lang}: "${said}" after the email code keeps the code question [${r}]`);
   r=await say('222222');ok(s.cargo.otpVerified===true,`${lang}: and the emailed code still works [${r}]`);
   // a sentence is the ranker's (owner 2026-12-13: whole replies only): its EMAIL asks for the email when no code went there
   rankOption='choice:email';
   await begin(lang,true,'');
   r=await say(lang==='es'?'mándelo a mi correo':'send it to my email');
   ok(/(phone or email|teléfono o correo)/.test(r),`${lang}: before any email code, EMAIL asks for the email [${r}]`);
   rankOption='answers';
}
// No code can reach the caller (owner 2026-12-27; prod 12-26, three calls sent back to the same phone and email): "neither" ends with the
// closing, which offers a person.
const NEITHER={en:'I have neither the phone nor the email',es:'No tengo mi correo ni mi número de teléfono.'},CLOSED={en:/I wasn't able to verify your account.*To reach a person, (say|type) AGENT\./,es:/No pude verificar su cuenta.*Para hablar con una persona, (diga|escriba) AGENTE\./};
for(const lang of ['en','es'])for(const voice of [false,true])for(const sent of [false,true]){
   const tag=`${lang} ${voice?'call':'text'} ${sent?'after':'before'} the email code`;
   await begin(lang,voice);if(sent){rankOption='choice:cannot_find';await say(SAID[lang][0]);}
   rankOption='choice:no_contact';let r=await say(NEITHER[lang]);
   ok(CLOSED[lang].test(r)&&!s.cargo.otpHash&&!s.cargo.otpAltHash&&!(s.flowStacks||[]).some(x=>x.length),`${tag}: neither one ends verification and offers a person [${r}]`);
   ok(emails.length===(sent?1:0),`${tag}: nothing more is sent`);
   ok(s.cargo.verificationUnreachable===true,`${tag}: the tenant's failed_flow can tell no contact works`);
}
// The phone said lost again once the email has its code opens the menu, where another email or phone may be given.
for(const lang of ['en','es'])for(const said of [NO_PHONE[lang][0],{en:'I lost my phone',es:'perdí mi teléfono'}[lang]]){
   rankOption='choice:no_phone';await begin(lang,true);await say(said);
   const r=await say(said);ok(/(like to try again|gustaría intentar nuevamente)/.test(r)&&emails.length===1,`${lang}: "${said}" after the email code opens the contact menu [${r}]`);
}
// Losing the email means losing both only after the phone was said to be unavailable: an email code also follows a text that is only
// late, or an email the caller asked for, and the text may still arrive (Codex review 2026-12-27).
const lostEmail=()=>/does not have the email either/.test(offered.find(c=>c.key==='no_contact')?.label||'');
// an unreachable phone or email is none of these (owner 2026-12-31; prod 12-30: "Neither that email" was read as not finding the code)
const excludes=()=>[['no_phone',/Should NOT be selected when they say they do not have the email either/],['cannot_find',/Should NOT be selected when they do not have, or cannot get into, that phone or email/],['resend',/Should NOT be selected when they do not have, or cannot get into, that phone or email/]].every(([k,re])=>re.test(offered.find(c=>c.key===k)?.label||''));
for(const lang of ['en','es'])for(const voice of [false,true]){
   const tag=`${lang} ${voice?'call':'text'}`;
   for(const [why,key] of [['the text is late','resend'],['the email was asked for','email']]){
      rankOption='choice:'+key;await begin(lang,voice);await say('TEST words for '+key);ok(emails.length===1,`${tag}: ${why}, an email code is sent`);
      rankOption='choice:cannot_find';await say('TEST the email is lost');
      ok(!lostEmail()&&offered.filter(c=>c.key==='no_contact').length===1,`${tag}: ${why}: a lost email alone is not offered as losing both`);
      const r=await say('111111');ok(s.cargo.otpVerified===true&&/TEST verified/.test(r),`${tag}: ${why}: the text arrives and still verifies [${r}]`);
   }
   for(const said of ['TEST the phone is lost',{en:'I lost my phone',es:'perdí mi teléfono'}[lang]]){
      rankOption='choice:no_phone';await begin(lang,voice);await say(said);rankOption='choice:no_contact';
      const r=await say('TEST the email is lost');ok(lostEmail()&&CLOSED[lang].test(r),`${tag}: "${said}", then the email: neither one, a person offered [${r}]`);
      ok(excludes(),`${tag}: the phone, not-found and resend options exclude having neither contact`);
   }
}
rankOption='answers';
console.log(`OTP email too: ${checks} checks passed`);
