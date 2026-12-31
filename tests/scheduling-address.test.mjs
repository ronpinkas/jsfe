// A booking form that asks for the address with jsfe's own address form (owner 2026-12-30; a call had "123 Main Road" cut in
// two, "1, 2, 3." and "Main Road,", and a plain text field kept the number alone). The zip code the booking has is handed to
// the address form, the parts said apart are joined, the address is read back, and the booking keeps the confirmed line.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,attachScheduling,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {TENANTS,bookSettings} from './scheduling-fixture.mjs';
import {readFileSync} from 'node:fs';
let checks=0;const check=(ok,label)=>{assert.ok(ok,label);checks++;};
const own=new Set(FLOWS.map(f=>f.id)),read=f=>JSON.parse(readFileSync(new URL('../flows/'+f,import.meta.url),'utf8'));
const SYSTEM=read('system.flows.json').filter(f=>!own.has(f.id)),TOOLS=read('system.tools.json');
const place=(city,zip)=>({status:'OK',components:[{long_name:city,short_name:city,types:['locality']},{long_name:'California',short_name:'CA',types:['administrative_area_level_1']},{long_name:zip,short_name:zip,types:['postal_code']}],localities:[]});
const ZIPS={'90001':place('Los Angeles','90001'),'90210':place('Beverly Hills','90210'),'91325':place('Northridge','91325'),'91304':place('Canoga Park','91304')};
const text=(name,label,question)=>({name,label,profile:{kind:'text'},question});
const local=(id)=>({id,name:id,description:'double',parameters:{type:'object',properties:{op:{type:'string'},request:{type:'object'},address:{type:'string'},components:{type:'string'}}},implementation:{type:'local',function:id,retries:0}});
const DOUBLES=['iag:calendar','geocode-zip','geocode-street','validate-address'];
function start({language='en',settings=TENANTS.B}={}){
 const calls=[],warnings=[],service=settings===TENANTS.B?'ac-repair':'new-patient';
 const form=attachScheduling({declarationVersion:2,id:'book-visit',name:'BookVisit',version:'1.0.0',primary:true,description:'Book a visit',form:{inputs:[text('name','name','What is your name?'),
   {name:'address',label:'address',label_es:'dirección',form:'collect-geocoded-address'}]}},{service,op:'book',settings:{...settings}});
 const engine=new WorkflowEngine({info(){},debug(){},error(){},warn:m=>warnings.push(String(m))},
  async(s,u,m,q)=>q?.task==='rank_reply'?JSON.stringify({option:q.options.includes('choice:zip')?'choice:zip':'answers'}):q?.stage===2?'{"parameters":{}}':'{"flowName":"None"}',
  [...SYSTEM,...linkFormSchemas([...FLOWS,form])],[...TOOLS.filter(t=>!DOUBLES.includes(t.id)),...DOUBLES.map(local)],
  {...STANDARD_FUNCTIONS,'geocode-zip':async a=>ZIPS[(JSON.stringify(a).match(/\d{5}/)||[])[0]]||null,'geocode-street':async()=>null,'validate-address':async()=>null,
   'iag:calendar':async({op,request})=>{calls.push({op,request:structuredClone(request||{})});return op==='busy'?[]:op==='book'?{status:'booked',id:'BK1'}:{bookings:[]};}},{},false,'en');
 engine.disableCommands();engine.actionPersistence='session-only';
 let session=engine.initSession('test',crypto.randomUUID(),language),first=true;Object.assign(session.cargo,{voice:true,verb:'say',verb_es:'diga',channel:'voice'});
 return {calls,warnings,get session(){return session;},async say(content){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(first?{start:{flow:'book-visit'}}:{})},session)));first=false;return String(session.response||'').replace(/\s+/g,' ').trim();}};
}
const booked=h=>h.calls.filter(c=>c.op==='book').map(c=>c.request);

// the call, as speech-to-text cut it
{const h=start();await h.say('my AC is broken');await h.say('91325');await h.say('1');
 let r=await h.say('Sam Porter.');check(r==='What is the street of your address in Northridge, CA?',`the zip code is not asked again, and nothing out of place is said [${r}]`);
 r=await h.say('1, 2, 3.');check(r==='What is the street name?',`a number alone asks for the street [${r}]`);
 r=await h.say('Main Road,');check(/apartment or unit/.test(r),`joined [${r}]`);
 r=await h.say('none');check(/^Your address is 123 Main Road, Northridge, CA 91325\. Is that correct\?/.test(r),`read back [${r}]`);
 r=await h.say('yes');check(/Shall I book it\?/.test(r),`then the booking [${r}]`);
 r=await h.say('yes');check(/^You are all set/.test(r),`booked [${r}]`);
 assert.deepEqual(booked(h).map(b=>[b.zip,b.customer]),[['91325',{name:'Sam Porter.',address:'123 Main Road, Northridge, CA 91325'}]]);checks++;
 assert.deepEqual(h.warnings,[]);checks++;}
// Spanish
{const h=start({language:'es'});await h.say('mi aire no sirve');await h.say('91325');await h.say('1');
 let r=await h.say('Ana');check(r==='¿Cuál es la calle de su dirección en Northridge, CA?',`es: zip kept [${r}]`);
 await h.say('123 Main Road');r=await h.say('ninguno');check(/^Su dirección es 123 Main Road, Northridge, CA 91325\. ¿Es correcta\?/.test(r),`es: read back [${r}]`);
 await h.say('sí');await h.say('sí');check(booked(h)[0]?.customer.address==='123 Main Road, Northridge, CA 91325','es: booked');}
// a service that needs no zip code: the address form asks for it itself
{const h=start({settings:TENANTS.A});await h.say('I need a visit');await h.say('first available');await h.say('1');
 const r=await h.say('Ron');check(/zip code/i.test(r),`no booking zip: the address form asks [${r}]`);}
// another zip code clears the address; only a booking form's address form is touched
{const form=attachScheduling({id:'x',name:'X',form:{inputs:[{name:'address',form:'collect-geocoded-address'},text('job','job','What job?')]}},{service:'ac-repair',op:'book',settings:TENANTS.B});
 const at=n=>form.form.inputs.find(i=>i.name===n);assert.deepEqual(at('address').reset_on,['sched_zip']);checks++;check(at('job').reset_on===undefined,'other inputs untouched');}
// A ZIP correction inside the address form must also move the appointment to a covered calendar.
async function correctZip(zip){
 const h=start();
 for(const turn of ['book','91325','1','Ron','123 Main Road','4B','no','zip code',zip,'123 Main Road','4B'])await h.say(turn);
 return {h,reply:await h.say('yes')};
}
{
 const {h,reply}=await correctZip('90001');
 check(/Which works for you/.test(reply)&&!/Shall I book/.test(reply),'choose a new time for the new ZIP ['+reply+']');
 check(/Shall I book/.test(await h.say('1'))&&!booked(h).length,'keeps the confirmed address and still needs YES');
 await h.say('yes');
 assert.deepEqual(booked(h).map(b=>[b.calendar,b.zip,b.customer.address]),[['south','90001','123 Main Road Apt 4B, Los Angeles, CA 90001']]);checks++;
}
{
 const {h,reply}=await correctZip('90210');
 check(/do not serve zip code 90210/i.test(reply)&&!/Shall I book/.test(reply),'outside the service area ['+reply+']');
 await h.say('yes');check(!booked(h).length,'a YES cannot book the old slot');
 check(/Which works for you/.test(await h.say('91304')),'can give a covered ZIP instead');
 check(/Canoga Park/.test(await h.say('1')),'asks for a fresh address in the corrected ZIP');
}
// NO to the read-back says what did not happen, never the engine's "Flow completed." (owner 2026-12-30)
{const {harness}=await import('./scheduling-fixture.mjs');
 const job={id:'BK5',service:'ac-repair',calendar:'north',start:'2026-12-15T16:00:00Z',end:'2026-12-15T20:00:00Z',date:'2026-12-15',from:'08:00',to:'12:00',window:true};
 const cases=[['book-ac-repair','en',['my AC is broken','91325','1','Ron'],"Okay, I haven't booked it. Is there anything else I can help you with?"],
  ['book-ac-repair','es',['mi aire no sirve','91325','1','Ana'],'De acuerdo, no la he reservado. ¿Hay algo más en lo que pueda ayudarle?'],
  ['reschedule-appointment','en',['I need to move my appointment','yes','2'],'Okay, your appointment stays as it was. Is there anything else I can help you with?'],
  ['cancel-appointment','en',['cancel my appointment','yes'],"Okay, I haven't cancelled it. Is there anything else I can help you with?"]];
 for(const [flow,language,turns,want] of cases){const h=harness('B',{bookings:flow.startsWith('book-')?[]:[job]}).begin(flow,{language,voice:true});let r='';for(const t of turns)r=await h.say(t);
  check(/YES|SÍ/.test(r),flow+': the read-back');
  const asked=r;r=await h.say('no');check(r===want,`${flow} ${language}: [${asked}] then [${r}]`);
  check(!h.calls.some(c=>['book','move','cancel'].includes(c.op)),flow+': nothing was written');}
 const mine=attachScheduling({id:'x',name:'X',form:{inputs:[],declined:[{id:'own',type:'SAY',value:'Bye'}]}},{service:'ac-repair',op:'book',settings:TENANTS.B});
 check(mine.form.declined.length===1&&mine.form.declined[0].id==='own','an authored reply is kept');}
console.log(`Scheduling with an address form: all ${checks} checks passed`);
