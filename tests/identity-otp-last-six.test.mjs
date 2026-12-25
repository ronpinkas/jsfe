/** Seven or more digits (seven or eight until 2026-12-25) at the code question: the last six are tried as the code before the tenant's code_validator reads
 * the digits as an account (owner 2026-12-05; prod 12-04 "Código 5 5 3 2 4 2 4" was looked up as an account and a stranger
 * got a code). A match verifies without the validator; a miss goes to the validator as before. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {otpDigits} from '../dist/forms/identity-flows.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const variable=value=>({type:typeof value,value});
const tools=JSON.parse(readFileSync(new URL('../flows/system.tools.json',import.meta.url))).filter(t=>t.id==='validate-otp');
const probe={id:'otp-probe',name:'OtpProbe',version:'1',description:'Ask for the code, then enter the actual OTP validator.',variables:{answer:variable(''),otp_code:variable(''),normalized_otp_code:variable(''),user_choice:variable('')},steps:[{id:'ask',type:'SAY-GET',variable:'answer',value:'Code?'},{id:'raw',type:'SET',variable:'user_choice',value:'answer.trim().toLowerCase()'},{id:'otp',type:'SET',variable:'otp_code',value:'answer'},{id:'digits',type:'SET',variable:'normalized_otp_code',value:`(${otpDigits})(answer)`},{id:'validate',type:'FLOW',value:'validate-otp-code',callType:'replace',initializeDefaults:true},{id:'after',type:'SAY',value:'TEST verified={{cargo.otpVerified}}'}]};
const lookup={id:'tenant-code',name:'TenantCode',version:'1',description:'Reads the digits as an account.',steps:[{id:'ran',type:'SET',variable:'noop',value:'(cargo.lookedUp=true,true)'},{id:'said',type:'SAY',value:'TEST looked up'}]};
const resend={id:'resend-otp-code',name:'ResendOtpCode',version:'1',description:'Count resends.',steps:[{id:'record',type:'SET',variable:'noop',value:'(cargo.testResends=Number(cargo.testResends||0)+1,true)'}]};
async function at(answer,code){
 const engine=new WorkflowEngine(quiet,async(a,b,c,r)=>r?.task==='rank_reply'?JSON.stringify({option:'answers'}):'{"flowName":"None"}',[...FLOWS,probe,lookup,resend],tools,STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let s=engine.initSession('u','otp-last-six','en');
 Object.assign(s.cargo,{voice:false,verb:'type',verb_es:'escriba',authOptions:{parent_form:'',code_validator:'tenant-code'},authCancelFlow:'contact-support',otpVerified:false,otp_cell_number:'8185550000',otpHash:createHash('sha256').update(code).digest('hex'),otpTimestamp:Date.now()});
 s=await engine.updateActivity({role:'user',content:'start',start:{flow:'otp-probe',arguments:{}}},JSON.parse(JSON.stringify(s)));
 return engine.updateActivity({role:'user',content:answer},JSON.parse(JSON.stringify(s)));
}
let s=await at('Código 5 5 3 2 4 2 4.','532424');
assert.equal(s.cargo.otpVerified,true,s.response);assert.ok(!s.cargo.lookedUp,'the validator is not asked');
console.log('PASS the last six of seven digits verify without the account lookup');
s=await at('12345678','532424');
assert.equal(s.cargo.lookedUp,true,s.response);assert.notEqual(s.cargo.otpVerified,true);assert.equal(s.cargo.otpHash!=null,true,'the pending code stays');
console.log('PASS eight digits whose last six are not the code go to the account lookup');
s=await at('532424','532424');
assert.equal(s.cargo.otpVerified,true,s.response);assert.ok(!s.cargo.lookedUp);
console.log('PASS six digits are the code, as before');
// A code broken off and read again in full (owner 2026-12-25; prod 12-24, two calls refused, 43 in the week).
for(const [said,code] of [['0 8 6 0. 1 1 0 8 6 0.','110860'],['8 9 2 8 6. 4 8 9 2 8 6.','489286']]){
 s=await at(said,code);
 assert.equal(s.cargo.otpVerified,true,said+' -> '+s.response);assert.ok(!s.cargo.lookedUp,'the validator is not asked');
}
console.log('PASS a code broken off and read again in full verifies');
s=await at('8185551234','532424');
assert.equal(s.cargo.lookedUp,true,s.response);assert.notEqual(s.cargo.otpVerified,true);assert.equal(s.cargo.otpHash!=null,true,'the pending code stays');
assert.equal(Number(s.cargo.otpMismatches||0),0,'no wrong-code count');
console.log('PASS ten digits whose last six are not the code go to the account lookup');
