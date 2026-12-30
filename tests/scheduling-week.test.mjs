import assert from 'node:assert/strict';
import {harness,TENANTS} from './scheduling-fixture.mjs';
import {readWhen,whenOptions} from '../dist/helpers/index.js';

const now=Date.parse('2026-12-30T04:04:31Z'),timezone='America/Denver';
Date.now=()=>now;
// An existing booking date identifies the appointment, never the desired replacement.
{
 const {engine}=harness('B');
 for(const id of ['reschedule-appointment','book-ac-repair']){
  const flow=engine.flowsMenu.find(f=>f.id===id);
  const preference=flow.parameters.find(p=>p.name==='sched_when');
  const inputs=flow.variables.inputs.value;
  const slot=inputs.find(i=>i.name==='sched_slot');
  assert.equal(slot.rank_parameters.find(p=>p.name==='sched_when').description,preference.description);
  assert.equal(preference.description.includes('existing appointment'),id==='reschedule-appointment');
 }
}
const next=readWhen('next week',{now,timezone}).dates;
const read=(text,dates=next)=>readWhen(text,{timezone,contextDates:dates,whole:true});
assert.deepEqual(read('Tuesday'),{dates:['2027-01-05']});
assert.deepEqual(read('Wednesday',['2027-01-04']),{dates:['2027-01-06']});
assert.deepEqual(read('Friday morning'),{dates:['2027-01-08'],from:'00:00',to:'12:00'});
assert.deepEqual(read('el martes a las 10'),{dates:['2027-01-05'],at:'10:00'});
for(const [text,date] of [['today','2026-12-29'],['this Tuesday','2026-12-29'],['este martes','2026-12-29'],['tomorrow','2026-12-30'],['January 12','2027-01-12'],['Tuesday January 12','2027-01-12']]){
   assert.deepEqual(read(text)?.dates,[date],text);
}
assert.deepEqual(read('Thursday',[]),{dates:['2026-12-31']});
assert.equal(read('the week after').dates[0],'2027-01-11');
assert.equal(read('the week after next').dates[0],'2027-01-11');
const opts=whenOptions({timezone,contextDates:next});
assert.match(opts.find(o=>o.key==='day:2027-01-05').label,/Tuesday/);
assert.doesNotMatch(opts.find(o=>o.key==='day:2026-12-29').label,/Tuesday/);
assert.equal(read('If you have Tuesday at 10, that will be great.'),null);
// Booking and moving share the same real workers. Only intent, ranking and calendar operations are simulated.
const settings=structuredClone(TENANTS.B);
settings.hours.timezone='America/Denver';
settings.services['ac-repair'].per=1;settings.services['ac-repair'].windows=[{open:'08:00',close:'10:00'},{open:'10:00',close:'12:00'},{open:'12:00',close:'14:00'}];
const job={id:'BK5',service:'ac-repair',calendar:'north',start:'2027-01-08T15:00:00Z',end:'2027-01-08T17:00:00Z',date:'2027-01-08',from:'08:00',to:'10:00',window:true,zip:'91325'};
async function begin(move=false,language='en',busy=[],when='next week'){
 const h=harness('B',{settings,bookings:move?[job]:[],busy}).begin(move?'reschedule-appointment':'book-ac-repair',{voice:true,language});
 h.engine.todaysDate='Tuesday, December 29, 2026';
 const base=h.engine.aiCallback;h.engine.intentDetection='two-stage';h.started=true;
 h.engine.aiCallback=async(...a)=>a[3]?.stage===1?JSON.stringify({flowName:a[3].flows.find(f=>(move?/Reschedule/:/AcRepair/).test(f.name)).name}):a[3]?.stage===2?JSON.stringify({parameters:{sched_when:when}}):base(...a);
 await h.say(move?'Move my appointment next week':'Can I get my carpet cleansed early next week?');
 h.offer=await h.say(move?(language==='es'?'sí':'yes'):'91325');
 h.engine.aiCallback=base;
 return h;
}

const request='If you have Tuesday at 10, that will be great.';
const correction='I was asking about Tuesday morning.';
async function follow(move,text,answer,options={}) {
   const h=await begin(move,options.language,options.busy);
   assert.match(h.offer,/Monday, January 4|lunes 4 de enero/);
   h.engine.aiCallback=async(s,u,sc,q)=>{
      if(q?.stage===2)return JSON.stringify({parameters:{sched_when:q.input}});
      if(q?.options?.includes('choice:another_day'))return JSON.stringify({option:'choice:another_day'});
      if(q?.options?.includes('choice:day:2027-01-05')){
         assert.match(q.systemOne.state.assistant_instructions,/week of January 4/);
         return JSON.stringify({option:answer});
      }
      return JSON.stringify({option:'answers'});
   };
   const r=await h.say(text);
   assert.ok(!h.calls.some(c=>['book','move','cancel'].includes(c.op)));
   assert.deepEqual(h.warnings,[]);
   return {h,r};
}
for(const move of [false,true]){
   for(const [text,want] of [[request,/Tuesday, January 5, between 10 AM and 12 PM\./],[correction,/Tuesday, January 5, between 8 AM and 10 AM or Tuesday, January 5, between 10 AM and 12 PM\./],['Tuesday',/Tuesday, January 5/],['Wednesday',/Wednesday, January 6/],['Friday morning',/Friday, January 8/],['el martes a las 10',/martes 5 de enero entre las 10:00 y las 12:00/]]){
      const {r}=await follow(move,text,'choice:day:2027-01-05',{language:text.startsWith('el ')?'es':'en'});
      assert.match(r,want,text+' returned '+r);
   }
   for(const answer of ['answers','choice:other']){
      const {h,r}=await follow(move,request,answer);
      assert.match(r,/December 29 or January 5/);
      assert.doesNotMatch(r,/Monday|between/);
      assert.match(await h.say(answer==='answers'?'January 5':'2'),/Tuesday, January 5, between 10 AM and 12 PM\./);
      assert.ok(!h.calls.some(c=>['book','move','cancel'].includes(c.op)));
   }
   const repeated=await follow(move,request,'answers');
   assert.match(await repeated.h.say('Tuesday'),/Tuesday, January 5, between 10 AM and 12 PM\./);
   const unresolved=await follow(move,request,'choice:other');
   const retry=await unresolved.h.say(request);
   assert.match(retry,/Please tell me the month and day/);
   assert.doesNotMatch(retry,/Monday|between/);
   assert.match(await unresolved.h.say('January 5'),/Tuesday, January 5, between 10 AM and 12 PM\./);
   for(const {h} of [repeated,unresolved])assert.ok(!h.calls.some(c=>['book','move','cancel'].includes(c.op)));
   // A miss with no extracted preference bypasses takeWhen. Still change the prompt.
   const missed=await follow(move,request,'answers');
   const callback=missed.h.engine.aiCallback;
   missed.h.engine.aiCallback=async(...args)=>args[3]?.stage===2?JSON.stringify({parameters:{}}):callback(...args);
   const again=await missed.h.say(correction);
   assert.match(again,/Please tell me the month and day/);
   const ok=await missed.h.say('Ok.');
   assert.match(ok,/December 29 or January 5/);
   assert.doesNotMatch(again+ok,/Monday|between/);
   assert.match(await missed.h.say('2'),/Tuesday, January 5, between 10 AM and 12 PM\./);
   assert.ok(!missed.h.calls.some(c=>['book','move','cancel'].includes(c.op)));
   const generic=await follow(move,'another day','choice:other');
   assert.equal(generic.r,'Sure, which day would you like?');
   assert.match(await generic.h.say('Tuesday'),/Tuesday, January 5/);
}
const busy=[{calendar:'north',start:'2027-01-05T17:00:00Z',end:'2027-01-05T19:00:00Z'}];
const {r}=await follow(false,'Tuesday at 10',null,{busy});
assert.match(r,/Tuesday, January 5, between 8 AM and 10 AM or Tuesday, January 5, between 12 PM and 2 PM/);
assert.doesNotMatch(r,/between 10 AM and 12 PM/);

// No week was named and it is Tuesday night: "Tuesday" cannot be today, so it is next Tuesday. Words that say today stay today.
assert.deepEqual(read('Tuesday at 10',['2026-12-30']),{dates:['2026-12-29'],at:'10:00',next:'2027-01-05'});
for(const text of ['today','this Tuesday','December 29','Wednesday']) assert.equal(read(text,['2026-12-30']).next,undefined,text);
for(const move of [false,true]) for(const [text,answer,want] of [
   [request,'answers',/December 29 or January 5/],
   ['Tuesday at 10',null,/Tuesday, January 5, between 10 AM and 12 PM\./],
   [request,'choice:day:2026-12-29',/Tuesday, January 5, between 10 AM and 12 PM\./],
   [correction,'choice:day:2026-12-29',/Tuesday, January 5, between 8 AM and 10 AM or Tuesday, January 5, between 10 AM and 12 PM\./],
   ['today',null,/do not have an opening then/],
]){
   const h=await begin(move,'en',[],'tomorrow');
   assert.match(h.offer,/tomorrow/);
   h.engine.aiCallback=async(s,u,sc,q)=>{
      if(q?.stage===2)return JSON.stringify({parameters:{sched_when:q.input}});
      if(q?.options?.includes('choice:another_day'))return JSON.stringify({option:'choice:another_day'});
      return JSON.stringify({option:answer||'answers'});
   };
   const said=await h.say(text);
   assert.match(said,want,text+' returned '+said);
   assert.deepEqual(h.warnings,[]);
   if(answer==='answers'){
      assert.doesNotMatch(said,/tomorrow|between/);
      assert.match(await h.say('2'),/Tuesday, January 5, between 10 AM and 12 PM\./);
      assert.ok(!h.calls.some(c=>['book','move','cancel'].includes(c.op)));
   }else if(answer) assert.match(await h.say('Friday morning'),/Friday, January 8/);
}
console.log('Booking and rescheduling across the year boundary passed');
