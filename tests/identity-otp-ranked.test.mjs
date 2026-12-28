/** An answer at the code question that no branch of validate-otp-code reads goes to the reply ranker, offered the step's
 * offers (owner 2026-10-29): an offer said in other words is taken, a new request leaves through intent detection, a
 * withdrawal ends, anything else is explained again. The code is asked first; the answer comes in the next turn. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {otpDigits} from '../dist/forms/identity-flows.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const variable=value=>({type:typeof value,value});
const probe={id:'otp-probe',name:'OtpProbe',version:'1',description:'Ask for the code, then enter the actual OTP validator.',variables:{answer:variable(''),otp_code:variable(''),normalized_otp_code:variable(''),user_choice:variable('')},steps:[{id:'ask',type:'SAY-GET',variable:'answer',value:'Code?'},{id:'raw',type:'SET',variable:'user_choice',value:'answer.trim().toLowerCase()'},{id:'otp',type:'SET',variable:'otp_code',value:'answer'},{id:'digits',type:'SET',variable:'normalized_otp_code',value:`(${otpDigits})(answer)`},{id:'validate',type:'FLOW',value:'validate-otp-code',callType:'replace',initializeDefaults:true}]};
const resend={id:'resend-otp-code',name:'ResendOtpCode',version:'1',description:'Count resends.',steps:[{id:'record',type:'SET',variable:'noop',value:'(cargo.testResends=Number(cargo.testResends||0)+1,true)'}]};
const other={id:'balance',name:'Balance',primary:true,description:'Account balance',steps:[{id:'ran',type:'SET',variable:'noop',value:'(cargo.balanceRan=true,true)'},{id:'said',type:'SAY',value:'TEST balance'}]};
// a primary behind authentication (a use case) and the set's declared exit from it
const pay={id:'pay',name:'Pay',declarationVersion:2,version:'1',primary:true,description:'The caller wants to make a payment. Not: a payment link.',steps:[{id:'auth',type:'FLOW',value:'authenticate-user',callType:'call'}]};
const data={id:'test-data',library:'data',declarationVersion:2,data:{gate_exits:{'authenticate-user':[{key:'payment_link',label:'get a payment link instead (no code needed)'}]}}};
const agent={id:'live-agent-requested',name:'LiveAgentRequested',version:'1',description:'A person',steps:[{id:'ran',type:'SET',variable:'noop',value:'(cargo.agent=true,true)'},{id:'said',type:'SAY',value:'TEST agent'}]};
const nameTool=[JSON.parse(readFileSync(new URL('../flows/system.tools.json',import.meta.url)))].flatMap(f=>f.tools||f).find(x=>x.id==='set-user-name');
let checks=0;
async function at(answer,option,detected='Balance',extra={},ranked=true,given=''){
 const calls=[],offered={},stored=[];
 const ai=async(system,user,schema,r)=>{calls.push(r?.task);if(r?.task==='rank_reply'){offered.options=r.options;offered.choices=r.choices;return JSON.stringify({option});}if(r?.task==='extract_parameters')return JSON.stringify({parameters:given?{name:given}:{}});if(r?.task==='detect_flow')return JSON.stringify({flowName:detected});return '{"flowName":"None"}';};
 const engine=new WorkflowEngine(quiet,ai,[...FLOWS,probe,resend,other,agent,pay,data],[nameTool],{...STANDARD_FUNCTIONS,setUserName:(name,cargo)=>{stored.push(name);cargo.displayName=name;return 'OK';}},{},false,'en');engine.disableCommands();
 let s=engine.initSession('u','otp-ranked','en');Object.assign(s.cargo,{voice:false,verb:'type',verb_es:'escriba',authOptions:{parent_form:''},authCancelFlow:'contact-support',otpVerified:false,otp_cell_number:'8185550000',otpSentOn:'cell'});
 Object.assign(s.cargo,extra);
 s=await engine.updateActivity({role:'user',content:'start',start:{flow:'otp-probe',arguments:{}}},JSON.parse(JSON.stringify(s)));
 assert.match(s.response,/Code\?/);
 s=await engine.updateActivity({role:'user',content:answer},JSON.parse(JSON.stringify(s)));
 if(ranked)assert.ok(calls.includes('rank_reply'),answer+': ranked '+JSON.stringify(calls)+' '+s.response);checks++;
 return {s,offered,calls,stored};
}
let r=await at('my code never showed up','choice:resend');
assert.equal(r.s.cargo.testResends,1);assert.doesNotMatch(r.s.response,/Let me explain/);
assert.deepEqual(r.offered.options.filter(o=>o.startsWith('choice:')),['choice:email','choice:where','choice:cannot_find','choice:another_way','choice:resend','choice:has_code','choice:no_phone','choice:no_contact','choice:later','choice:__agent','choice:usecase:pay','choice:exit:payment_link'],'the step offers (another account only after a caller-ID preselection), the use cases, the declared exits');
assert.match(r.offered.choices.find(c=>c.key==='usecase:pay').label,/^states the reason for the call: The caller wants to make a payment\.$/,'a use case is labelled by its description, without its Not: list');
console.log('PASS a resend said in other words resends');
// "Aquí está" (owner 2026-11-23; prod 2026-11-22 11:48 ended verification as a third word miss): the caller has the code or is
// getting it, so it is answered and no miss is counted; from the fourth such reply it counts again.
r=await at('Here it is.','choice:has_code','Balance',{otpWordMisses:2});
assert.match(r.s.response,/^Go ahead\. Read me the six digits when you have them\./,r.s.response);assert.equal(r.s.cargo.otpWordMisses,2);assert.equal(r.s.cargo.otpCodeHolds,1);checks++;
r=await at('One moment, I am looking.','choice:has_code','Balance',{otpWordMisses:2,otpCodeHolds:3});
assert.doesNotMatch(r.s.response,/Go ahead/,r.s.response);assert.equal(r.s.cargo.otpWordMisses,3);checks++;
console.log('PASS having or getting the code is no word miss, within its own bound');
// Words that are not a code end the verification at the sixth, not the third (owner 2026-12-04; prod 12-03 11:09: "Estoy diciendo" cancelled the code the caller read 11 seconds later).
for(const misses of [2,4]){r=await at('Okay then','answers','Balance',{otpWordMisses:misses});assert.match(r.s.response,/Let me explain/,r.s.response);assert.equal(r.s.cargo.otpWordMisses,misses+1);checks++;}
r=await at('Okay then','answers','Balance',{otpWordMisses:5});
assert.match(r.s.response,/wasn't able to verify/,r.s.response);assert.doesNotMatch(r.s.response,/Let me explain/);checks++;
console.log('PASS words alone end the verification at the sixth reply');
// A digit or two inside a sentence is no attempt at a code (owner 2026-12-02; prod 12-01 "No tengo los 6 dígitos." heard "I was expecting a 6-digit code" and counted a miss).
r=await at('No tengo los 6 dígitos.','choice:resend','Balance',{otpFormatMisses:2});
assert.equal(r.s.cargo.testResends,1);assert.doesNotMatch(r.s.response,/expecting a 6-digit|Esperaba/);assert.equal(r.s.cargo.otpFormatMisses,2);checks++;
r=await at('5785 Right.','choice:resend','Balance',{},false);
assert.ok(!r.calls.includes('rank_reply'));assert.match(r.s.response,/I was expecting a 6-digit code/);assert.equal(r.s.cargo.otpFormatMisses,1);checks++;
console.log('PASS fewer than four digits are ranked; four or more are a wrong-length code');
// authOptions.other_whole_answer: "another account" inside a sentence goes to the ranker, which also hears "I have no other" (prod 2026-11-03: it switched accounts).
const wholeOther={callerPreselected:true,authOptions:{parent_form:'',other_whole_answer:true}};
r=await at("I don't have another account.",'choice:no_other_account','Balance',wholeOther);
assert.match(r.s.response,/^I understand\. We still need to secure access to your account\./);assert.match(r.s.response,/6-digit verification code/);assert.doesNotMatch(r.s.response,/phone or email/);
assert.ok(r.offered.options.includes('choice:no_other_account')&&r.offered.options.includes('choice:another_account'));checks++;
console.log('PASS with other_whole_answer, "no other account" inside a sentence stays and is acknowledged');
r=await at("I'd like to use a different account please",'choice:another_account','Balance',wholeOther);
assert.doesNotMatch(r.s.response,/secure access/);console.log('PASS the ranker can still take another account');
assert.ok(!(await at('my code never showed up','choice:resend')).offered.options.includes('choice:no_other_account'),'not offered unless declared');
console.log('PASS not offered unless declared');
// An account number asked for where the tenant takes one (owner 2026-12-21: a question whether an account number can be used was sent an email code):
// offered without a caller-ID preselection, and its pick asks the contact question again (the number is identified there).
const acct={contactOptions:{account_pattern:'^5\\d{6,7}$',account_name:'your account number',account_name_es:'su número de cuenta'}};
r=await at("Can't I use my account number?",'choice:another_account','Balance',acct);
assert.ok(r.offered.options.includes('choice:another_account'),'offered where the contact question takes an account number');
assert.match(r.offered.choices.find(c=>c.key==='another_account').label,/account number/);
assert.match(r.s.response,/phone or email associated with your account/,r.s.response);assert.doesNotMatch(r.s.response,/sent a code to your email|Let me explain/);assert.equal(r.s.cargo.otpWordMisses||0,0);checks++;
console.log('PASS an account number asked for at the code question asks the contact question again');
r=await at('Ay dónde está?','choice:where');
assert.match(r.s.response,/I sent it by text message to the cell ending with 0000\. Check your text messages\./,'where the code went: the channel and the masked number');
assert.match(r.s.response,/6-digit verification code/,'and the code is asked again');assert.equal(r.s.cargo.testResends||0,0,'nothing is sent again');assert.doesNotMatch(r.s.response,/Let me explain/);console.log('PASS a caller asking where the code is hears where it went');
r=await at('I would rather sort this out with your staff','choice:__agent');
assert.equal(r.s.cargo.agent,true);console.log('PASS a person said in other words');
r=await at('what is my balance','new_request');
assert.equal(r.s.cargo.balanceRan,true);assert.doesNotMatch(r.s.response,/Let me explain/);console.log('PASS a new request leaves the code step');
r=await at('forget the whole thing','abort');
assert.doesNotMatch(r.s.response,/Let me explain/);assert.notEqual(r.s.cargo.otpVerified,true);console.log('PASS a withdrawal ends');
r=await at('blue sky','answers');
assert.match(r.s.response,/Let me explain\. I sent you a message with a six-digit code/);console.log('PASS anything else is explained again');
r=await at('I just want to pay my bill','choice:usecase:pay');
assert.match(r.s.response,/^Understood\. First we need to finish verifying your identity\. I sent you a message with a six-digit code/);assert.doesNotMatch(r.s.response,/Let me explain/);assert.equal(r.s.cargo.balanceRan,undefined);console.log('PASS a use case authentication serves is acknowledged (verification first), never routed');
r=await at('just text me the link to pay','choice:exit:payment_link');
assert.ok(r.calls.includes('detect_flow'),'a declared exit goes to intent detection');assert.equal(r.s.cargo.balanceRan,true);assert.doesNotMatch(r.s.response,/Let me explain/);console.log('PASS a declared exit leaves as a new request');
r=await at('quiere comer ya','new_request','None');
assert.ok(r.calls.includes('detect_flow'));assert.match(r.s.response,/Let me explain\. I sent you a message with a six-digit code/);assert.equal(r.s.cargo.balanceRan,undefined);console.log('PASS a new request no flow serves stays at the code step and is explained (onNoIntent: stay)');
assert.equal(r.calls.filter(t=>t==='detect_flow').length,1,'intent detection asked once');
r=await at('what is my balance','new_request');
assert.equal(r.calls.filter(t=>t==='detect_flow').length,1,'a served request: intent detection asked once, its decision reused');
// "That is not my name" (owner 2026-12-27; prod 12-26: said three times, and the caller was still called by that name): offered only where
// the code question named the caller from the caller ID's account. The caller is asked their own name, once in place of the code question
// and at most twice, and called by it; the code question then goes on, naming nobody else.
const named={callerPreselected:true,callerNamed:true,displayName:'Sample'},WHO='Sorry, who am I speaking with?',NAME='Understood. And what is your name, please?';
const picks=r=>r.offered.options.filter(o=>/not_named|speaker|no_name/.test(o)).join();
r=await at("I'm not Sample",'choice:not_named','Balance',named);
assert.equal(picks(r),'choice:not_named,choice:speaker');assert.equal(r.s.response,WHO);assert.equal(r.s.cargo.nameDeclined,true);assert.equal(r.s.cargo.otpWordMisses||0,0);checks++;
r=await at("No, I'm Alex",'choice:not_named','Balance',named,true,'Alex');
assert.match(r.s.response,/^Thank you, Alex\.\s+Please type the 6-digit verification code/);assert.doesNotMatch(r.s.response,/Sample/);assert.equal(r.s.cargo.speakerName,'Alex');assert.deepEqual(r.stored,['Alex']);checks++;
r=await at("I'm her son",'choice:speaker','Balance',named);
assert.equal(r.s.response,NAME);checks++;
r=await at("I'm her son, Sample is at work",'choice:speaker','Balance',named,true,'Sample');
assert.equal(r.s.response,NAME,'the name just refused is never taken as the speaker\'s');checks++;
const asked={...named,displayName:'',nameDeclined:true,speakerNot:'Sample',speakerAsked:'who',speakerQuestion:WHO,speakerQuestion_es:'Disculpe, ¿con quién tengo el gusto de hablar?'};
r=await at("I'm her son",'choice:speaker','Balance',asked);
assert.equal(picks(r),'choice:not_named,choice:speaker,choice:no_name');assert.equal(r.s.response,NAME);checks++;
r=await at("I'm her son",'choice:speaker','Balance',{...asked,speakerAsked:'name',speakerQuestion:NAME});
assert.match(r.s.response,/^Understood\.\s+Please type the 6-digit/,'never asked a third time');checks++;
for(const [said,option] of [["I'd rather not say",'choice:no_name'],['blue sky','answers'],['uh the','irrelevant']]){
 r=await at(said,option,'Balance',asked);
 assert.match(r.s.response,/^Understood\.\s+Please type the 6-digit/,said+': '+r.s.response);assert.equal(r.s.cargo.otpWordMisses||0,0);assert.equal(r.s.cargo.speakerQuestion,'');checks++;
}
r=await at("I told you I'm not Sample",'choice:not_named','Balance',{...asked,speakerQuestion:'',displayName:'Sample'});
assert.doesNotMatch(r.s.response,/Sample/,'a name the host fills in again is not said');checks++;
for(const extra of [{},{callerPreselected:true},{displayName:'Sample'},{callerNamed:true,displayName:'Sample'}])assert.equal(picks(await at('blue sky','answers','Balance',extra)),'','not offered where the question named nobody: '+JSON.stringify(extra));
for(const speakerName of ['','Alex']){
 r=await at("I'd like to use a different account please",'choice:another_account','Balance',{...named,nameDeclined:true,speakerName,displayName:speakerName});
 assert.equal(r.s.cargo.nameDeclined,!!speakerName);assert.equal(r.s.cargo.displayName,speakerName,'another account: only a name the caller gave stays');checks++;
}
console.log('PASS a caller who is not the person named is asked their name and called by it');
{ // the code question asked again in the same frame offers each choice once (the offers are rebuilt, never appended)
 const offers=[];
 const ai=async(system,user,schema,q)=>{if(q?.task==='rank_reply'){offers.push(q.options);return JSON.stringify({option:'answers'});}return '{"flowName":"None"}';};
 const engine=new WorkflowEngine(quiet,ai,[...FLOWS,probe,resend,other,agent,pay,data],[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let s=engine.initSession('u','otp-twice','en');Object.assign(s.cargo,{voice:false,verb:'type',verb_es:'escriba',authOptions:{parent_form:''},authCancelFlow:'contact-support',otpVerified:false,otp_cell_number:'8185550000',otpSentOn:'cell'});
 s=await engine.updateActivity({role:'user',content:'start',start:{flow:'otp-probe',arguments:{}}},JSON.parse(JSON.stringify(s)));
 for(const answer of ['blue sky','green grass','red sun'])s=await engine.updateActivity({role:'user',content:answer},JSON.parse(JSON.stringify(s)));
 assert.ok(offers.length>=2,'ranked more than once: '+offers.length);
 for(const o of offers)assert.equal(new Set(o).size,o.length,'unique options '+JSON.stringify(o));
 assert.deepEqual(offers[1],offers[0]);checks++;console.log('PASS asked again, each choice is offered once');
}
console.log(`OTP ranked: ${checks} ranked answers, every case passed`);
