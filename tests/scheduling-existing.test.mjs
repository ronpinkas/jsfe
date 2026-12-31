// What two test calls on 2026-12-30 showed: the same visit booked twice with nobody told, two appointments read out in the same
// words, and a detail said after its question that never reached the booking.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,attachScheduling,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {harness,formsFor,TENANTS} from './scheduling-fixture.mjs';
import {readFileSync} from 'node:fs';
let checks=0;const check=(ok,label)=>{assert.ok(ok,label);checks++;};
const ops=h=>h.calls.map(c=>c.op).join(',');
const visit=(id,day,address,more={})=>({id,service:'ac-repair',calendar:'north',start:day+'T16:00:00Z',end:day+'T20:00:00Z',date:day,from:'08:00',to:'12:00',window:true,...(address?{address}:{}),...more});
const one=visit('BK5','2026-12-15','500 Oak Avenue, Northridge, CA 91325');
const talk=async(h,turns)=>{let r='';for(const t of turns)r=await h.say(t);return r;};

// ---- a visit of the same service is told first; another is booked as before ----
{const h=harness('B',{bookings:[one]}).begin('book-ac-repair',{voice:true});let r=await h.say('my AC is broken');
 check(r==='You already have AC repair booked Tuesday, December 15, between 8 AM and 12 PM. Would you like to change that one, or book another?',`told and asked [${r}]`);
 r=await h.say('book another');check(r==='What is the zip code where you need us?',`another goes on [${r}]`);
 r=await talk(h,['91325','1','Sam']);check(/Shall I book it\?/.test(r),`to the read-back [${r}]`);
 r=await h.say('yes');check(/^You are all set/.test(r)&&h.calls.filter(c=>c.op==='book').length===1,`booked [${r}]`);
 check(h.calls.filter(c=>c.op==='find').length===1,'looked up once');assert.deepEqual(h.warnings,[]);checks++;}
// CHANGE starts the reschedule form on that visit, with no question about which
{const h=harness('B',{bookings:[one,visit('OTHER','2026-12-17','',{service:'something-else'})]}).begin('book-ac-repair',{voice:true});await h.say('my AC is broken');
 let r=await h.say('change that one');check(/^I have .*Which works for you\?/.test(r),`straight to new times [${r}]`);
 r=await h.say('1');check(/^To confirm: I will move your AC repair from Tuesday, December 15, between 8 AM and 12 PM to /.test(r),`the move [${r}]`);
 r=await h.say('yes');check(/^Done\./.test(r)&&h.calls.at(-1).op==='move'&&h.calls.at(-1).request.id==='BK5'&&!h.calls.some(c=>c.op==='book'),`moved, not booked [${r}]`);
 assert.deepEqual(h.warnings,[]);checks++;}
// a day said with it goes along
{const h=harness('B',{bookings:[one]}).begin('book-ac-repair',{voice:true});await h.say('my AC is broken');const base=h.engine.aiCallback;
 h.engine.aiCallback=async(s,u,m,q)=>q?.task==='rank_reply'&&q.options.includes('choice:change')?JSON.stringify({option:'choice:change'}):q?.task==='rank_reply'&&q.options.includes('choice:day:2026-12-11')?JSON.stringify({option:'choice:day:2026-12-11'}):base(s,u,m,q);
 let r=await h.say('Oh, move that one to Friday');check(/^I have Friday, December 11, between 8 AM and 12 PM/.test(r),`Friday is offered [${r}]`);}
// a date past the booking window, named in a sentence, is a choice of its own and gets the limit, not that week's Monday
{const h=harness('B',{bookings:[one]}).begin('reschedule-appointment',{voice:true});await h.say('move my appointment');await h.say('yes');const base=h.engine.aiCallback;let seen=[];
 h.engine.aiCallback=async(s,u,m,q)=>{if(q?.task!=='rank_reply')return base(s,u,m,q);if(q.options.includes('choice:day:2027-06-18')){seen=q.options;return JSON.stringify({option:'choice:day:2027-06-18'});}return q.options.includes('choice:another_day')?JSON.stringify({option:'choice:another_day'}):base(s,u,m,q);};
 let r=await h.say('Could we move it to Friday June 18');check(seen.length>0,'the named date is offered to the ranker');check(/^We book only up to /.test(r),`the limit is said [${r}]`);}
// Spanish text, with keys
{const h=harness('B',{bookings:[one]}).begin('book-ac-repair',{language:'es'});let r=await h.say('mi aire no sirve');
 check(r==='Ya tiene una cita de reparación de aire acondicionado el martes 15 de diciembre entre las 8:00 y las 12:00. ¿Desea cambiar esa o reservar otra? Escriba 1 para cambiarla o 2 para reservar otra.',`es [${r}]`);
 r=await h.say('2');check(/código postal/.test(r),`es: another [${r}]`);}
// too close to change: another, or nothing
{const near=visit('BK6','2026-12-09','',{start:'2026-12-09T20:00:00Z',end:'2026-12-10T00:00:00Z',from:'12:00',to:'16:00'});
 let h=harness('B',{bookings:[near]}).begin('book-ac-repair',{voice:true});let r=await h.say('my AC is broken');
 check(r==='You already have AC repair booked today between 12 PM and 4 PM. Would you like to book another?',`near [${r}]`);
 r=await h.say('no');check(/^Okay, your appointment stays as it is\./.test(r)&&!h.calls.some(c=>c.op==='book'),`none [${r}]`);
 h=harness('B',{bookings:[near]}).begin('book-ac-repair',{voice:true});await h.say('my AC is broken');r=await h.say('yes');check(/zip code/.test(r),`yes is another [${r}]`);}
// no visit, another service, or a visitor nobody identified: no question, and nothing is looked up for the visitor
{let h=harness('B',{bookings:[visit('X','2026-12-15','',{service:'something-else'})]}).begin('book-ac-repair',{voice:true});check(/zip code/.test(await h.say('my AC is broken')),'another service');
 h=harness('B',{bookings:[one]}).begin('book-ac-repair',{identified:false});check(/zip code/.test(await h.say('my AC is broken'))&&!h.calls.some(c=>c.op==='find'),'web visitor: no lookup');
 h=harness('B',{reply:{find:new Error('down')}}).begin('book-ac-repair',{voice:true});check(/zip code/.test(await h.say('my AC is broken')),'a failed lookup never stops a booking');}

// ---- two bookings in the same words are told apart by the street ----
{const two=[one,visit('BK7','2026-12-15','123 Main Road, Northridge, CA 91325')];
 // Coming from the booking prompt must also ask which visit before selecting a new time.
 for(const bookings of [two,[...two].reverse()]){
  const move=harness('B',{bookings}).begin('book-ac-repair',{voice:true});
  const asked=await talk(move,['book','change that one']);
  check(asked.includes('500 Oak Avenue')&&asked.includes('123 Main Road'),`both visits offered [${asked}]`);
  const confirm=await talk(move,[String(bookings.indexOf(one)+1),'1']);
  check(confirm.includes('500 Oak Avenue')&&!move.calls.some(c=>c.op==='move'),`confirm the selected address [${confirm}]`);
  await move.say('yes');
  assert.deepEqual(move.calls.filter(c=>c.op==='move').map(c=>c.request.id),['BK5']);checks++;
 }
 let h=harness('B',{bookings:two}).begin('reschedule-appointment',{voice:true});let r=await h.say('move my appointment');
 check(r==='Which appointment is it: AC repair Tuesday, December 15, between 8 AM and 12 PM, at 500 Oak Avenue or AC repair Tuesday, December 15, between 8 AM and 12 PM, at 123 Main Road?',`told apart [${r}]`);
 h=harness('B',{bookings:two}).begin('cancel-appointment',{voice:false});await h.say('cancel');r=await h.say('2');
 check(/cancel your AC repair Tuesday, December 15, between 8 AM and 12 PM at 123 Main Road\?/.test(r),`the read-back says which [${r}]`);
 h=harness('B',{bookings:[one,visit('BK8','2026-12-16','1 Elm Street, X')]}).begin('reschedule-appointment',{voice:true});r=await h.say('move');check(!/Oak|Elm/.test(r),`different times need no street [${r}]`);}

// ---- the save: every flow passes the strict check; only the job question takes additions ----
{const form=attachScheduling({id:'x',name:'X',form:{inputs:[{name:'job',label:'rooms to clean',profile:{kind:'text'},question:'Which rooms?'},{name:'name',label:'name',profile:{kind:'text'},question:'Name?'},{name:'phone',field:'phone'}]}},{service:'ac-repair',op:'book',settings:TENANTS.B});
 assert.deepEqual(form.form.inputs.filter(i=>i.accepts_more).map(i=>i.name),['job']);checks++;
 const {engine}=harness('B');const errors=engine.flowsMenu.flatMap(f=>engine.validateFlow(f.name??f.id,{deep:false,validateTools:true,strictSchema:true,checkVariables:false}).errors);assert.deepEqual(errors,[]);checks++;
 check(!(engine.flowsMenu.find(f=>f.id==='book-ac-repair').parameters||[]).some(p=>p.name==='sched_again'),'never read from the first message');}

// ---- a detail said after its question ----
const read=f=>JSON.parse(readFileSync(new URL('../flows/'+f,import.meta.url),'utf8')),own=new Set(FLOWS.map(f=>f.id));
function jobs({pick,adds=true,language='en'}){
 const calls=[],offered=[];const text=(name,label,question)=>({name,label,label_es:label,profile:{kind:'text'},question,question_es:question});
 const form=attachScheduling({declarationVersion:2,id:'book-visit',name:'BookVisit',version:'1.0.0',primary:true,description:'Book a visit',form:{inputs:[text('job','rooms to clean','Which rooms should we clean, and are there any pet stains?'),text('name','name','What name should I put on the visit?'),{name:'address',label:'service address',form:'collect-geocoded-address'}]}},{service:'ac-repair',op:'book',settings:TENANTS.B});
 if(!adds)form.form.inputs.forEach(i=>{delete i.accepts_more;delete i.confirm_edit;});
 const local=id=>({id,name:id,description:'double',parameters:{type:'object',properties:{op:{type:'string'},request:{type:'object'},address:{type:'string'},components:{type:'string'}}},implementation:{type:'local',function:id,retries:0}}),D=['iag:calendar','geocode-zip','geocode-street','validate-address'];
 const engine=new WorkflowEngine({info(){},debug(){},error(){},warn(){}},async(s,u,m,q)=>{if(q?.task==='rank_reply'){offered.push(q.options);return JSON.stringify({option:pick(q)});}return q?.stage===2?'{"parameters":{}}':'{"flowName":"None"}';},
  [...read('system.flows.json').filter(f=>!own.has(f.id)),...linkFormSchemas([...FLOWS,form])],[...read('system.tools.json').filter(t=>!D.includes(t.id)),...D.map(local)],
  {...STANDARD_FUNCTIONS,'geocode-zip':async()=>({status:'OK',components:[{long_name:'Northridge',short_name:'Northridge',types:['locality']},{long_name:'California',short_name:'CA',types:['administrative_area_level_1']},{long_name:'91325',short_name:'91325',types:['postal_code']}],localities:[]}),'geocode-street':async()=>null,'validate-address':async()=>null,'iag:calendar':async({op,request})=>{calls.push({op,request:structuredClone(request||{})});return op==='busy'?[]:op==='book'?{status:'booked',id:'1'}:{bookings:[]};}},{},false,'en');
 engine.disableCommands();engine.actionPersistence='session-only';let session=engine.initSession('t',crypto.randomUUID(),language),first=true;Object.assign(session.cargo,{voice:true,verb:'say',verb_es:'diga',channel:'voice'});
 return {calls,offered,get session(){return session;},async say(content){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(first?{start:{flow:'book-visit'}}:{})},session)));first=false;return String(session.response||'').replace(/\s+/g,' ').trim();}};
}
const PET='Minor pet stains only in the living room.';
{const h=jobs({pick:q=>/pet/i.test(JSON.stringify(q.input||q))&&q.options.includes('choice:add:job')&&h.pet?'choice:add:job':'answers'});
 await talk(h,['book','91325','1','Living room and 2 bedrooms.']);h.pet=true;let r=await h.say(PET);h.pet=false;
 check(r==='Okay, I noted your rooms to clean. What name should I put on the visit?',`kept and asked on [${r}]`);
 const f=Object.values(h.session.cargo.forms).find(x=>x.values.job);check(f.values.job==='Living room and 2 bedrooms. '+PET&&f.values.name===undefined,`added [${JSON.stringify(f.values)}]`);
 check(!f.attempts?.name,'no failed try is counted for the name');
 await h.say('Sam');check(Object.values(h.session.cargo.forms).find(x=>x.values.job).values.name==='Sam','the name is the next answer');
 r=await talk(h,['123 Main Road','none','yes']);check(/ Rooms to clean: Living room and 2 bedrooms\. Minor pet stains only in the living room\. Shall I book it\?/.test(r),`the job is read back [${r}]`);
}
// a detail still missing at the read-back is added before the YES
{let late=false;const h=jobs({pick:q=>late&&q.options.includes('choice:add:job')?'choice:add:job':'answers'});let r=await talk(h,['book','91325','1','Living room','Sam','123 Main Road','none','yes']);
 check(/Rooms to clean: Living room\. Shall I book it/.test(r),`read back [${r}]`);late=true;r=await h.say('there are pet stains too');check(/Rooms to clean: Living room\. there are pet stains too\. Shall I book it/.test(r),`added at the read-back [${r}]`);
 await h.say('yes');const b=h.calls.find(c=>c.op==='book').request;assert.deepEqual([b.customer.job,b.address],['Living room. there are pet stains too',b.customer.address]);checks++;}
{const h=jobs({pick:()=>'answers',adds:false});await talk(h,['book','91325','1','Living room',PET]);check(!h.offered.flat().some(o=>/add:/.test(o)),'not declared: never offered');}
console.log(`Scheduling with a visit already booked, same words and late details: all ${checks} checks passed`);
