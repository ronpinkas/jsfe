// Scheduling on the real engine (owner 2026-12-05): the three templates booked, moved and cancelled, on calls and in text,
// in English and Spanish, with the iag:calendar double recording every call. Now is Wednesday 2026-12-09, 10 AM Pacific.
import assert from 'node:assert/strict';
import {harness,FORMS,TENANTS,bookSettings} from './scheduling-fixture.mjs';
import {attachScheduling} from '../dist/forms/index.js';
let checks=0;const check=(ok,label)=>{assert.ok(ok,label);checks++;};
const ops=h=>h.calls.map(c=>c.op).join(',');
const last=h=>h.calls[h.calls.length-1]?.request;
const quiet=h=>{assert.deepEqual(h.warnings,[]);checks++;};
const far={id:'BK9',service:'new-patient',calendar:'lee',start:'2026-12-15T17:00:00Z',end:'2026-12-15T18:00:00Z',date:'2026-12-15',from:'09:00',to:'10:00',window:false};
const crewJob={id:'BK5',service:'ac-repair',calendar:'north',start:'2026-12-15T16:00:00Z',end:'2026-12-15T20:00:00Z',date:'2026-12-15',from:'08:00',to:'12:00',window:true};
const estimate={id:'BK3',service:'estimate',calendar:'',start:'2026-12-14T18:00:00Z',end:'2026-12-14T19:30:00Z',date:'2026-12-14',from:'10:00',to:'11:30',window:false};

// ---- the Save's check (hy-rag-lambdas checkFlowSet): every flow passes the engine's strict schema check. A closed choice
// computed at run time (choices_from) is no activation parameter: its empty authored list once failed as an empty enum.
{const {engine}=harness('A');
 const errors=engine.flowsMenu.flatMap(flow=>engine.validateFlow(flow.name??flow.id,{deep:false,validateTools:true,strictSchema:true,checkVariables:false}).errors);
 assert.deepEqual(errors,[]);checks++;
 for(const id of ['book-new-patient','reschedule-appointment','cancel-appointment']){const flow=engine.flowsMenu.find(f=>f.id===id);check(flow&&!(flow.parameters||[]).some(p=>['sched_calendar','sched_slot','sched_booking'].includes(p.name)),id+': runtime choices are no activation parameter');}}

// ---- A. professional services: the customer picks a doctor, we offer exact times ----
let h=harness('A').begin('book-new-patient');let r;
r=await h.say('I need an appointment');check(r==='Who would you like: Dr. Lee or Dr. Patel? Or I can book whoever is first available. Type 1 to 3.',`A: the doctors by name [${r}]`);
r=await h.say('Dr. Patel');check(r==='I have today at 2 PM, today at 2:15 PM or today at 2:30 PM. Which works for you? You can also ask for another day or time. Type 1 to 3.',`A: three times after the 4-hour notice [${r}]`);
check(ops(h)==='find,busy'&&last(h).calendars.join()==='patel',`A: busy times read for the picked doctor only [${JSON.stringify(h.calls)}]`);
r=await h.say('2');check(r==='What is your name?',`A: a key picks the time [${r}]`);
r=await h.say('Ana Ruiz');check(r==='To confirm: new patient visit today at 2:15 PM with Dr. Patel. Shall I book it? Type YES, or type NO.',`A: one read-back [${r}]`);
check(ops(h)==='find,busy',`A: nothing is booked before YES [${ops(h)}]`);
r=await h.say('yes');check(r==='You are all set: new patient visit today at 2:15 PM. Is there anything else I can help you with?',`A: booked [${r}]`);
assert.deepEqual(last(h),{op:'book',service:'new-patient',calendar:'patel',start:'2026-12-09T22:15:00.000Z',end:'2026-12-09T23:15:00.000Z',window:false,zip:'',customer:{name:'Ana Ruiz'}});checks++;quiet(h);

h=harness('A',{busy:[{calendar:'lee',start:'2026-12-09T22:00:00Z',end:'2026-12-09T23:00:00Z'}]}).begin('book-new-patient',{language:'es',voice:true});
r=await h.say('quiero una cita');check(r==='¿Con quién desea: Dr. Lee o Dr. Patel? O puedo reservar con el primero disponible.',`A es voice: no keypad text on a call [${r}]`);
r=await h.say('el primero disponible');check(r==='Tengo hoy a las 14:00, hoy a las 14:15 o hoy a las 14:30. ¿Cuál le funciona? También puede pedir otro día u hora.',`A es: first available, Dr. Patel free at 2 [${r}]`);
r=await h.say('algo más tarde');check(r==='Tengo hoy a las 14:45, hoy a las 15:00 o hoy a las 15:15. ¿Cuál le funciona? También puede pedir otro día u hora.',`A es: LATER moves past the times offered [${r}]`);
r=await h.say('el jueves por la tarde');check(r==='Tengo mañana a las 12:00, mañana a las 12:15 o mañana a las 12:30. ¿Cuál le funciona? También puede pedir otro día u hora.',`A es: another day, read from the sentence [${r}]`);
r=await h.say('a las 12:15');check(r==='¿Cuál es su nombre?',`A es: a clock picks the time [${r}]`);
await h.say('Ana Ruiz');r=await h.say('sí');check(/^Listo, su cita de consulta de paciente nuevo quedó reservada para mañana a las 12:15\./.test(r),`A es: booked [${r}]`);
check(last(h).calendar==='lee'&&last(h).start==='2026-12-10T20:15:00.000Z',`A es: the first doctor with room [${JSON.stringify(last(h))}]`);quiet(h);

// ---- B. on-site service: the zip code decides the crew, we offer arrival windows ----
const full=['16:00','16:30','17:00'].map(t=>({calendar:'north',start:`2026-12-10T${t}:00Z`,end:`2026-12-10T${t.replace(':00',':59').replace(':30',':59')}:00Z`}));
h=harness('B',{busy:full}).begin('book-ac-repair',{voice:true});
r=await h.say('my AC is broken');check(r==='What is the zip code where you need us?',`B: the zip code first [${r}]`);
r=await h.say('90210');check(/^Sorry, we do not serve zip code 90210\./.test(r),`B: outside every crew's area [${r}]`);
r=await h.say('91325');check(r==='I have today between 12 PM and 4 PM, tomorrow between 12 PM and 4 PM or Friday, December 11, between 8 AM and 12 PM. Which works for you? You can also ask for another day or time.',`B: windows; tomorrow morning is full (3 jobs) [${r}]`);
check(h.calls.find(c=>c.op==='busy').request.calendars.join()==='north',`B: only the crew covering 91325 [${JSON.stringify(h.calls[0])}]`);
r=await h.say('something later');check(/^I have Friday, December 11, between 12 PM and 4 PM, Monday, December 14, between 8 AM and 12 PM or Monday, December 14, between 12 PM and 4 PM\./.test(r),`B: later windows; Saturday's hours fit no window [${r}]`);
await h.say('1');await h.say('Sam Lee');r=await h.say('yes');check(/^You are all set: AC repair Friday, December 11, between 12 PM and 4 PM\./.test(r),`B: booked [${r}]`);
check(last(h).calendar==='north'&&last(h).window===true&&last(h).zip==='91325',`B: the crew, the window and the zip code [${JSON.stringify(last(h))}]`);quiet(h);

// ---- the ranker reads the date behind "tomorrow" and the place in the offer; the customer's form shows neither ----
h=harness('B').begin('book-ac-repair',{identified:false});await h.say('my AC is broken');await h.say('91325');
{const choices=Object.values(h.session.cargo.forms)[0].data.slot_choices;
 assert.deepEqual(choices.slice(0,3).map(c=>c.label),['Offered time 1 of 3: today between 12 PM and 4 PM (Wednesday, December 9, between 12 PM and 4 PM)','Offered time 2 of 3: tomorrow between 8 AM and 12 PM (Thursday, December 10, between 8 AM and 12 PM)','Offered time 3 of 3: tomorrow between 12 PM and 4 PM (Thursday, December 10, between 12 PM and 4 PM)']);checks++;
 assert.deepEqual(choices.slice(0,3).map(c=>c.form_client.label),['today between 12 PM and 4 PM','tomorrow between 8 AM and 12 PM','tomorrow between 12 PM and 4 PM']);checks++;
 assert.equal(choices[3].label,'A later time than those offered, naming no day');assert.equal(choices[3].form_client.label,'A later time');checks++;
 const {projectForm}=await import('../dist/forms/form-client.js');
 for(const [forSubmission,want] of [[false,'tomorrow between 8 AM and 12 PM'],[true,choices[1].label]]){
  const view=projectForm(h.session,h.engine.flowsMenu,{forSubmission}),field=view.fields.find(f=>f.name==='sched_slot');
  check(field.choices[1].label===want,`the card's option [${field.choices[1].label}]`);}
 r=await h.say(choices[1].label);check(r==='What is your name?',`a time picked on the card is that time [${r}]`);
 check(Object.values(h.session.cargo.forms)[0].values.sched_slot===choices[1].key,'the second window');}

// ---- the engine sends the host's date with every reply it ranks ----
for(const line of [undefined,'Wednesday, December 9, 2026']){
 h=harness('B').begin('book-ac-repair',{voice:true});if(line)h.engine.todaysDate=line;
 const stub=h.engine.aiCallback,seen=[];h.engine.aiCallback=async(...a)=>{if(a[3]?.task==='rank_reply')seen.push(a);return stub(...a);};
 await h.say('my AC is broken');await h.say('91325');await h.say('Friday morning');
 check(seen.length>0&&seen.every(a=>a[3].systemOne.state.assistant_instructions.includes(line?`(today is ${line}):`:'The current question:')&&a[0].startsWith('Today is ')===!!line),`the ranked reply carries ${line||'no date when the host gives none'}`);}

// ---- another day at the offer (owner 2026-12-28): the ranker picks "another day", the caller's words are read whole, and only
// words the reader does not account for go back to the ranker, as one choice among the real days, weeks and months ----
{const ranked=async(said,picks,{language='en',extracted=null,change=false}={})=>{
  const h=harness('B',change?{bookings:[crewJob]}:{});if(change)h.begin('reschedule-appointment',{voice:true,language});else h.begin('book-ac-repair',{voice:true,language});
  const seen=[],base=h.engine.aiCallback;
  if(change){await h.say('I need to move my appointment');await h.say('yes');}else{await h.say('my AC is broken');await h.say('91325');}
  h.engine.aiCallback=async(s,u,sc,q)=>{if(q?.task==='rank_reply'){seen.push(q);return JSON.stringify({option:picks[seen.length-1]});}if(q?.stage===2)return JSON.stringify({parameters:extracted||{}});return base(s,u,sc,q);};
  const r=await h.say(said);return {r,seen,h};};
 const DAY='choice:another_day';
 let x=await ranked('Tuesday the 22nd',[DAY]);check(/^I have Tuesday, December 22, between 8 AM and 12 PM or Tuesday, December 22, between 12 PM and 4 PM\./.test(x.r)&&x.seen.length===1,`another day: read from the words, no second ranking [${x.r}]`);
 check(x.seen[0].options.includes('choice:another_day')&&x.seen[0].options.includes('choice:later'),'another day and a later time are both offered to the ranker');
 x=await ranked('Do you have anything the week after next?',[DAY]);check(/^I have Monday, December 21, between 8 AM/.test(x.r)&&x.seen.length===1,`the week after next [${x.r}]`);
 x=await ranked('el mes que viene',[DAY],{language:'es'});check(x.r==='Por ahora solo reservamos hasta el 23 de diciembre. ¿Qué día antes de esa fecha le funcionaría?',`next month, past the 14-day booking window: said so [${x.r}]`);
 x=await ranked('the Friday after next, in the morning',[DAY,'choice:day:2026-12-18']);check(/^I have Friday, December 18, between 8 AM and 12 PM\./.test(x.r)&&x.seen.length===2,`the ranker picks the day, the part of the day is kept [${x.r}]`);
 check(x.seen[1].options.includes('choice:week:2026-12-21')&&!x.seen[1].options.includes('choice:__agent'),'the second ranking is over the days, weeks and months');
 x=await ranked('my wife is home on the date of our anniversary, January 28',[DAY,'choice:date'],{extracted:{date:'2027-01-28'}});check(/^We book only up to December 23 for now\./.test(x.r),`a date further out, extracted [${x.r}]`);
 x=await ranked('sometime after March 1',['choice:later']);check(/^We book only up to December 23 for now\./.test(x.r)&&x.seen.length===1,`"later" with a date said: the date stands [${x.r}]`);
 x=await ranked('got anything a little further along?',['choice:later','choice:later']);check(/^I have Friday, December 11|^I have Thursday|^I have tomorrow/.test(x.r)===true&&!/today/.test(x.r),`a later time in free words is still later [${x.r}]`);
 x=await ranked('the 15th of next month',[DAY]);check(/^We book only up to December 23 for now\./.test(x.r),`one day of next month, not this month's [${x.r}]`);
 x=await ranked('the 18th or later',[DAY,'choice:day:2026-12-18']);check(/^I have Friday, December 18/.test(x.r)&&x.seen.length===2,`"or later" is not a later time today [${x.r}]`);
 for(const [said,want] of [['Friday at 10 am',/^I have Friday, December 11 at 10 AM/],['January 5th at 9 am',/^We book only up to/],['10 am please',/^What is your name\?/]]){
  const settings=structuredClone(TENANTS.B);Object.assign(settings.services['ac-repair'],{time:'exact',step:60,windows:undefined});
  const h=harness('B',{settings}).begin('book-ac-repair',{voice:true});await h.say('my AC is broken');const offer=await h.say('91325');
  const base=h.engine.aiCallback;let n=0;h.engine.aiCallback=async(s,u,sc,q)=>{if(q?.task==='rank_reply'){n++;return JSON.stringify({option:DAY});}return base(s,u,sc,q);};
  const r=await h.say(said);check(/^I have today at 10 AM/.test(offer)&&want.test(r)&&n===(said==='10 am please'?0:1),`an offered clock time in a longer reply never takes today's: ${said} [${r}]`);
 }
 for(const [said,language,ask] of [['tomorrow morning or Friday afternoon','en',/^Sure, which day and time should I check first\?/],['mañana por la mañana o el viernes por la tarde','es',/^Claro, ¿qué día y hora reviso primero\?/]]){
  x=await ranked(said,[DAY],{language});check(ask.test(x.r)&&x.seen.length===1,`each day its own time: asked, never crossed [${x.r}]`);
 }
 x=await ranked('tomorrow morning or Friday afternoon',[DAY,'answers'],{extracted:{sched_when:'Friday afternoon'}});let after=await x.h.say('Friday afternoon');check(/^I have Friday, December 11, between 12 PM and 4 PM\./.test(after),`the one chosen first is what is offered [${after}]`);
 for(const change of [false,true]){const h=harness('B',change?{bookings:[crewJob]}:{}).begin(change?'reschedule-appointment':'book-ac-repair',{voice:true});
  const base=h.engine.aiCallback;let said='tomorrow morning or Friday afternoon';h.engine.intentDetection='two-stage';h.started=true;h.engine.aiCallback=async(s,u,sc,q)=>q?.stage===1?JSON.stringify({flowName:q.flows.find((f)=>(change?/Reschedule/:/AcRepair/).test(f.name)).name}):q?.stage===2?JSON.stringify({parameters:{sched_when:said}}):q?.task==='rank_reply'?JSON.stringify({option:'answers'}):base(s,u,sc,q);
  let r=await h.say('Can you come tomorrow morning or Friday afternoon?');r=await h.say(change?'yes':'91325');
  check(/^Sure, which day and time should I check first\?/.test(r),`said in the opening request: asked, not dropped (${change?'move':'book'}) [${r}]`);
  said='Friday afternoon';r=await h.say(said);check(/I have Friday, December 11, between 12 PM and 4 PM\./.test(r),`and the answer is offered [${r}]`);}
 for(const said of ['Friday morning between 8 and 12','Friday morning before 12']){x=await ranked(said,[DAY]);check(/^I have Friday, December 11, between 8 AM and 12 PM\./.test(x.r),`${said}: noon ends the morning [${x.r}]`);}
 x=await ranked('none of those work',[DAY,'choice:other']);check(/^Sure, which day would you like\?/.test(x.r)&&Object.values(x.h.session.cargo.forms)[0].values.sched_slot===undefined,`another day, not said which: asked, nothing taken [${x.r}]`);
 x=await ranked('mumble mumble',[DAY,'answers']);check(/^Sure, which day would you like\?/.test(x.r),`no pick is no guess [${x.r}]`);
 x=await ranked('the week after next',[DAY],{change:true});check(/Monday, December 21/.test(x.r),`the reschedule form reads another day the same way [${x.r}]`);
}

// the opening request's extraction is told what "when" covers, not only the label (owner 2026-12-28: "next month" was dropped)
{const {engine}=harness('B');for(const id of ['book-ac-repair','reschedule-appointment']){const p=engine.flowsMenu.find(f=>f.id===id).parameters.find(p=>p.name==='sched_when');check(/a week, a month/.test(p.description),id+': the full description reaches extraction');}}

// an opening request whose words only the ranker reads: ranked in the turn that starts the form, over the words alone (owner 2026-12-28)
{const h=harness('A').begin('book-new-patient',{voice:true}),base=h.engine.aiCallback,seen=[];h.started=true;h.engine.intentDetection='two-stage';
 h.engine.aiCallback=async(s,u,sc,q)=>{if(q?.stage===1)return JSON.stringify({flowName:'BookNewPatient'});if(q?.stage===2)return JSON.stringify({parameters:{sched_when:'Christmas week'}});if(q?.task==='rank_reply'){seen.push(q);return JSON.stringify({option:'choice:week:2026-12-21'});}return base(s,u,sc,q);};
 let r=await h.say('I am a new patient, can I come Christmas week?');check(/^Who would you like/.test(r),`the form starts [${r}]`);
 check(seen.length===1&&seen[0].input==='Christmas week',`the extracted words alone are ranked [${seen.map(q=>q.input)}]`);
 r=await h.say('anyone');check(/^I have Monday, December 21 at /.test(r),`that week is offered [${r}]`);}

// ---- C. estimate: the customer says when, the time is accepted, the office assigns later ----
h=harness('C').begin('book-estimate');
r=await h.say('I would like an estimate for a new kitchen');check(r==='What is the zip code where you need us?',`C: the zip code [${r}]`);
r=await h.say('91325');check(r==='When would be a good time for you?',`C: the customer leads [${r}]`);
r=await h.say('Saturday morning');check(/^I have Saturday, December 12 at 9 AM, Saturday, December 12 at 10 AM or Saturday, December 12 at 11 AM\./.test(r),`C: inside Saturday's hours [${r}]`);
r=await h.say('10 am');check(r==='What is your name?',`C: the clock picks [${r}]`);
await h.say('Kim');r=await h.say('yes');check(r==='You are all set: free in-home estimate Saturday, December 12 at 10 AM. Our office will let you know who is coming. Is there anything else I can help you with?',`C: booked, office assigns [${r}]`);
check(ops(h)==='find,book'&&last(h).calendar===''&&last(h).zip==='91325',`C: no busy check, no calendar named [${JSON.stringify(h.calls)}]`);quiet(h);

h=harness('C').begin('book-estimate',{language:'es',voice:true});
await h.say('quiero un estimado');await h.say('91325');
r=await h.say('mañana después de las 3 de la tarde');check(r==='Tengo mañana a las 15:00. ¿Le funciona?',`C es: after 3, past the 24-hour notice; 90 minutes fit once before 5 [${r}]`);
r=await h.say('sí');await h.say('Kim');r=await h.say('sí');check(/^Listo, su cita de estimado gratis en casa quedó reservada para mañana a las 15:00\. Nuestra oficina le avisará quién irá\./.test(r),`C es: booked [${r}]`);quiet(h);

h=harness('C').begin('book-estimate');await h.say('estimate please');
r=await h.say('2 PM');check(r==='Please type your 5-digit ZIP code.'&&ops(h)==='find',`C: a time is never taken as a zip code [${r}]`);

// ---- reschedule: the old time stays until the move is confirmed ----
h=harness('B',{bookings:[crewJob]}).begin('reschedule-appointment',{voice:true});
r=await h.say('I need to move my appointment');check(r==='I found your AC repair Tuesday, December 15, between 8 AM and 12 PM. Is that the one?',`move: the caller's own booking, found by their number [${r}]`);
r=await h.say('yes');check(/^I have today between 12 PM and 4 PM, tomorrow between 8 AM and 12 PM or tomorrow between 12 PM and 4 PM\./.test(r),`move: times for the same service [${r}]`);
check(h.calls[1].request.calendars.join()==='north',`move: the same crew [${JSON.stringify(h.calls[1])}]`);
r=await h.say('Friday afternoon');r=await h.say('1');check(r==='To confirm: I will move your AC repair from Tuesday, December 15, between 8 AM and 12 PM to Friday, December 11, between 12 PM and 4 PM. Is that right? Press 1 or say YES, or press 2 or say NO.',`move: read back [${r}]`);
check(!h.calls.some(c=>c.op==='move'),'move: nothing moved before YES');
r=await h.say('yes');check(/^Done\. Your AC repair is now Friday, December 11, between 12 PM and 4 PM\./.test(r),`move: moved [${r}]`);
assert.deepEqual(last(h),{op:'move',id:'BK5',service:'ac-repair',calendar:'north',start:'2026-12-11T20:00:00.000Z',end:'2026-12-12T00:00:00.000Z',window:true});checks++;quiet(h);

h=harness('C',{bookings:[estimate]}).begin('reschedule-appointment');
await h.say('can I change my estimate');r=await h.say('yes');check(r==='When would be a good time for you?',`move C: the customer leads again [${r}]`);
r=await h.say('next Tuesday at 1 pm');check(/^I have Tuesday, December 15 at 1 PM\. Does that work for you\? Type 1 or YES\.$/.test(r),`move C: the one time asked for [${r}]`);
await h.say('yes');r=await h.say('yes');check(/^Done\. Your free in-home estimate is now Tuesday, December 15 at 1 PM\./.test(r)&&last(h).calendar==='',`move C: moved, still unassigned [${r}]`);quiet(h);

// ---- cancel: exact confirmation, once ----
h=harness('A',{bookings:[far]}).begin('cancel-appointment',{language:'es'});
r=await h.say('quiero cancelar mi cita');check(r==='Encontré su cita de consulta de paciente nuevo el martes 15 de diciembre a las 9:00. ¿Es esa? Escriba 1 o SÍ.',`cancel es: found [${r}]`);
r=await h.say('sí');check(/^¿Desea que cancele su cita de consulta de paciente nuevo el martes 15 de diciembre a las 9:00\? Si prefiere cambiarla a otra hora, solo dígalo\./.test(r),`cancel es: confirm, reschedule offered [${r}]`);
r=await h.say('sí');check(/^Su cita de consulta de paciente nuevo el martes 15 de diciembre a las 9:00 quedó cancelada\./.test(r),`cancel es: cancelled [${r}]`);
assert.deepEqual(last(h),{op:'cancel',id:'BK9'});checks++;quiet(h);

h=harness('A',{bookings:[far,{...far,id:'BK7',start:'2026-12-16T17:00:00Z',end:'2026-12-16T18:00:00Z',date:'2026-12-16'}]}).begin('cancel-appointment',{voice:true});
r=await h.say('cancel my appointment');check(r==='Which appointment is it: new patient visit Tuesday, December 15 at 9 AM or new patient visit Wednesday, December 16 at 9 AM?',`cancel: two bookings named [${r}]`);
await h.say('2');r=await h.say('no');check(!h.calls.some(c=>c.op==='cancel'),`cancel: NO cancels nothing [${r}]`);

h=harness('A',{bookings:[{...far,start:'2026-12-10T17:00:00Z',end:'2026-12-10T18:00:00Z',date:'2026-12-10'}]}).begin('cancel-appointment');
r=await h.say('cancel my appointment');check(r==='Your new patient visit tomorrow at 9 AM is too close to change here; please call our office. Is there anything else I can help you with?',`cancel: inside the 24-hour cutoff [${r}]`);
check(ops(h)==='find'&&h.session.lastFlowOutcome?.reason==='booking_inside_cutoff',`cancel: nothing changed, the form ended [${ops(h)} ${JSON.stringify(h.session.lastFlowOutcome)}]`);

h=harness('A').begin('cancel-appointment');r=await h.say('cancel my appointment');check(r==='I do not see any upcoming appointments for you. Is there anything else I can help you with?',`cancel: none found [${r}]`);

// ---- proving it is theirs: on the web a one-time code comes first ----
h=harness('A',{bookings:[far]}).begin('cancel-appointment',{identified:false});
r=await h.say('cancel my appointment');check(/the phone or email associated with your booking\./.test(r)&&!/account/.test(r)&&!h.calls.length,`web: the one-time-code flow first, about the booking, no lookup yet [${r}]`);
h=harness('A',{bookings:[far]}).begin('cancel-appointment',{identified:false,cargo:{otpVerified:true}});
r=await h.say('cancel my appointment');check(/^I found your new patient visit/.test(r)&&ops(h)==='find',`web: a verified code is enough [${r}]`);

// ---- failures are said as they are; an unknown result is never repeated ----
const toConfirm=async h=>{await h.say('book');await h.say('1');await h.say('1');return h.say('Ana');};
h=harness('A',{reply:{book:{status:'taken'}}}).begin('book-new-patient');await toConfirm(h);
r=await h.say('yes');check(/^I am sorry, that time was just taken\./.test(r),`taken [${r}]`);
h=harness('A',{reply:{book:new Error('timeout')}}).begin('book-new-patient');await toConfirm(h);
r=await h.say('yes');check(/^I could not confirm whether that went through, so please check with our office before trying again\./.test(r),`no answer: unknown, said honestly [${r}]`);
await h.say('book');await h.say('yes');check(h.calls.filter(c=>c.op==='book').length===1,`no answer: never booked twice [${ops(h)}]`);
h=harness('A',{reply:{busy:new Error('down')}}).begin('book-new-patient');await h.say('book');
r=await h.say('1');check(r==='I am sorry, I cannot see our calendar right now. Please try again a little later.',`calendar down: said, nothing offered [${r}]`);
h=harness('A',{settings:{...TENANTS.A,services:{}}}).begin('book-new-patient');
r=await h.say('book');check(r==='Sorry, I cannot book that here. Is there anything else I can help you with?'&&!h.calls.length,`a service the tenant does not offer [${r}]`);

// ---- the host's Save: attaching again changes nothing; the tenant's fields and description stay as written ----
const again=attachScheduling(FORMS.B,{service:'ac-repair',op:'book',settings:bookSettings('B')});
assert.deepEqual(again,FORMS.B);checks++;
check(FORMS.B.form.inputs.map(i=>i.name).join()==='sched_again,sched_zip,sched_calendar,sched_when,sched_slot,name'&&FORMS.B.description==='Book an AC repair',`attach: fixed inputs first, then the tenant's [${FORMS.B.form.inputs.map(i=>i.name)}]`);
check(attachScheduling(FORMS.B,{service:'ac-repair',op:'cancel'}).performs[0].confirm.exact===true,'attach: a cancellation is confirmed exactly');
assert.throws(()=>attachScheduling(FORMS.B,{op:'delete'}),/unknown op/);checks++;


// ---- the contact question names what the contact is on file with: the account by default, the booking here ----
{const {contactPrompt,contactError}=await import('../dist/forms/identity-flows.js');
 const cargo={verb:'type',verb_es:'escriba'},plain={},booking={on_file:'your booking',on_file_es:'su cita'};
 check(contactPrompt(cargo,plain,false)==='Please type the phone or email associated with your account. To exit anytime you can type EXIT.','default: unchanged');
 check(contactPrompt(cargo,plain,false,false,true).includes('asociado con su cuenta'),'default es: unchanged');
 check(contactError('',plain)==='Sorry, I do need the phone or email associated with your account to proceed.','default error: unchanged');
 check(contactPrompt(cargo,booking,false).includes('associated with your booking.')&&contactPrompt(cargo,booking,false,false,true).includes('asociado con su cita'),'booking: named');
 check(contactError('',booking,true).includes('asociado con su cita'),'booking error es: named');}
// ---- the settings live in the tenant's own flows, as the Leads card writes them; nothing reads them from the session ----
{const {FLOWS}=await import('../dist/forms/index.js');
 check(!/cargo\.scheduling\b/.test(JSON.stringify(FLOWS))&&!/cargo\.scheduling\b/.test(JSON.stringify(FORMS)),'settings: no worker or form reads cargo.scheduling');
 const call=f=>f.form.before.find(st=>st.value==='sched-start').parameters.settings;
 check(Object.keys(call(FORMS.B).services).join()==='ac-repair'&&call(FORMS.B).calendars.length===2&&call(FORMS.B).hours.timezone==='America/Los_Angeles','settings: a booking form carries its own service, the calendars and the hours');
 check(Object.keys(call(FORMS.move).services).join()==='new-patient'&&call(FORMS.cancel).hours.timezone==='America/Los_Angeles','settings: the change forms carry every service');}
console.log(`Scheduling journeys + contact wording: all ${checks} checks passed`);
