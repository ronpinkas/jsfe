import assert from 'node:assert/strict';
import {FLOWS,identityResumeContext,serviceDigits,otpDigits,contactPrompt,contactError,otpPrompt,emailReadback} from '../dist/forms/identity-flows.js';
let checks=0;const equal=(a,b)=>{assert.deepEqual(a,b);checks++;};
equal(serviceDigits('1 zero').replace(/\D/g,''),'10');equal(serviceDigits('three four, 356').replace(/\D/g,''),'34356');
equal(otpDigits('el código es uno 2 3 cuatro five seis'),'123456');equal(otpDigits('my code is 0 9 3 1'),'0931');equal(otpDigits('hold on'),'');
// A restarted or repeated code gives the code last (owner 2026-11-18); a single run of more digits is left alone.
equal(otpDigits('57. 57, 21, 80.'),'572180');equal(otpDigits('572180 572180'),'572180');equal(otpDigits('cinco siete, cinco siete dos uno ocho cero'),'572180');equal(otpDigits('my code is 5 7 2, 572 180'),'572180');equal(otpDigits('12123456'),'12123456');equal(otpDigits('56 00 00 01'),'56000001');equal(otpDigits('57 21 80 12'),'57218012');equal(otpDigits('1234 567'),'1234567');equal(otpDigits('5 5 1 9 9 3 6'),'5519936');equal(otpDigits('cuenta 5 5 1 9 9 3 6'),'5519936');equal(otpDigits('57 572180'),'57572180');equal(otpDigits('572 and then 180'),'572180?');equal(otpDigits('twenty one, thirty four, fifty six'),'213456');
// Fewer than four digits in the whole answer are no attempt at a code: the reply ranker reads it (owner 2026-12-02; prod 12-01, 32 of 88 "expecting a 6-digit code" lines).
for(const said of ['No tengo los 6 dígitos.','No he recibido los 6 dígitos.','27 Ya le dicto el código.','No, quiero hacer un pago de 62 centavos.','6 numbers. Oh, shit. Where is that?','849','4 5 9. Hello?'])equal(otpDigits(said),'',said);
equal(otpDigits('5785 Right.'),'5785');equal(otpDigits('Ahí está. Es 7 0 7 7 3.'),'70773');equal(otpDigits('Es 25 30 y 80.'),'253080?');equal(otpDigits('Oh here it is 123456, yes 123456'),'123456');equal(otpDigits('I got 2 messages, the code is 123456'),'123456');
const cargo={voice:false,verb:'type',verb_es:'escriba',callerPreselected:false};
equal(contactPrompt(cargo,{account_pattern:'^X',account_name:'your reference',account_name_es:'su referencia'},false).includes(', or your reference'),true);
equal(contactPrompt(cargo,{},true).startsWith('To use your caller id'),true);equal(contactPrompt(cargo,{},false,true),'Go on.');
equal(contactError('invalid',{account_pattern:'^X',account_name:'your reference'}).includes(', or your reference to proceed.'),true);
equal(contactError('invalid_number',{}),"This doesn't seem to be a valid phone number. Please check it and try again.");
equal(otpPrompt({...cargo,otp_cell_number:'8185551234'}).includes('cell ending with 1234'),true);
equal(otpPrompt({...cargo,voice:true,otp_cell_number:'8185551234'}).includes('cell ending with 1, 2, 3, 4'),true);
equal(otpPrompt({...cargo,otpSentOn:'whatsapp'}).includes('I just sent you here in this chat'),true);
equal(otpPrompt({...cargo,callerPreselected:true,callerNamed:true,displayName:'Ana',otp_email:'a@example.com'}).startsWith('Ana, please'),true);
equal(emailReadback('a_b@c.com',true).includes('underscore'),true);equal(emailReadback('a@b.com',true,true).includes('arroba'),true);equal(emailReadback('a@b.com',false),'I have a@b.com. Is that right? Type YES, or type NO.');
const steps=xs=>xs.flatMap(step=>[step,...steps(Object.values(step.branches || {})),...(step.onFail?steps([step.onFail]):[])]);
equal(FLOWS.every(flow=>flow.variables?.contract?.value?.summary),true);equal(FLOWS.some(flow=>steps(flow.steps).some(s=>s.type==='SAY-GET')),false);
for(const id of ['get-cell-or-email','get-and-validate-otp-code','generic-retry-with-options','ask-email'])equal(steps(FLOWS.find(f=>f.id===id).steps).filter(s=>s.type==='FLOW'&&s.value==='collect-service-answer').every(s=>s.parameters.parent_form!==undefined),true);
equal(identityResumeContext({owner:{definition:'task',parent:null,result_input:''}},'owner','task'),{form_instance:'owner',parent_form:'',result_input:''});
equal(identityResumeContext({child:{definition:'subtask',parent:'owner',result_input:'address'}},'child','subtask'),{form_instance:'child',parent_form:'owner',result_input:'address'});
equal(identityResumeContext({},'owner','get-account'),{form_instance:'',parent_form:'owner',result_input:''});
const resumed={owner:{definition:'task',parent:null,result_input:'',arguments:{email:'old@example.com',property:'email'}}};
identityResumeContext(resumed,'owner','task',{cell_number:'8184515475'});equal(resumed.owner.arguments,{email:'',property:'email',cell_number:'8184515475',acct_number:''});
console.log(`identity protocol declarations: all checks passed (${checks})`);
