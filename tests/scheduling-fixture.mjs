// The forms the Scheduling card writes, one tenant per template, and an iag:calendar double that records every call.
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,definePerformer,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
export const NOW=Date.parse('2026-12-09T18:00:00Z'); // Wednesday 10 AM Pacific
Date.now=()=>NOW;
const WEEK={mon:[{open:'08:00',close:'17:00'}],tue:[{open:'08:00',close:'17:00'}],wed:[{open:'08:00',close:'17:00'}],thu:[{open:'08:00',close:'17:00'}],fri:[{open:'08:00',close:'17:00'}],sat:[{open:'09:00',close:'13:00'}]};
const HOURS={timezone:'America/Los_Angeles',hours:WEEK};
export const TENANTS={
 A:{hours:HOURS,calendars:[{key:'lee',name:'Dr. Lee'},{key:'patel',name:'Dr. Patel'}],services:{'new-patient':{name:'new patient visit',name_es:'consulta de paciente nuevo',length:60,buffer:10,time:'exact',step:15,avail:'check',notice:240,ahead:60,who:'pick',leads:'us',cutoff:1440}}},
 B:{hours:HOURS,calendars:[{key:'north',name:'North crew',zips:['913xx'],skills:['hvac']},{key:'south',name:'South crew',zips:['90001-90099'],skills:['hvac']}],services:{'ac-repair':{name:'AC repair',name_es:'reparación de aire acondicionado',length:60,time:'window',windows:[{open:'08:00',close:'12:00'},{open:'12:00',close:'16:00'}],per:3,avail:'check',ahead:14,skill:'hvac',who:'first',leads:'us',cutoff:240}}},
 C:{hours:HOURS,calendars:[{key:'mike',name:'Mike R.',zips:['913xx']},{key:'ana',name:'Ana S.',zips:['900xx','902xx']}],services:{estimate:{name:'free in-home estimate',name_es:'estimado gratis en casa',length:90,time:'exact',step:60,avail:'accept',notice:1440,ahead:21,who:'later',leads:'customer',cutoff:1440}}},
};
const SERVICE={A:'new-patient',B:'ac-repair',C:'estimate'};
const start=(service,op)=>({id:'sched_begin',type:'FLOW',value:'sched-start',callType:'call',parameters:{form:'{{form_instance}}',service,op}});
const confirm={question:'{{cargo.schedulingConfirm.question}}',question_es:'{{cargo.schedulingConfirm.question_es}}'};
const WHEN_HINT='When the customer would rather come, in their own words: a day, a date, a part of the day or a time ("Thursday afternoon", "after 5", "el sábado por la mañana"), or a request for later times';
const inputs={
 zip:{name:'zip',field:'zip',when:{'form.data.need_zip':true},validator:'sched-zip-validate',question:'What is the zip code where you need us?',question_es:'¿Cuál es el código postal donde nos necesita?'},
 calendar:{name:'calendar',label:'who',label_es:'con quién',profile:{kind:'choice',choices:[]},choices_from:'calendar_choices',refresh:'sched-calendar-prompt',question_from:'calendar_question',question:'Who would you like?',question_es:'¿Con quién desea?',when:{'form.data.pick':true},reset_on:['zip']},
 when:{name:'when',label:'preferred time',label_es:'hora preferida',argument_description:WHEN_HINT,profile:{kind:'text'},validator:'sched-when-validate',required_when:{'form.data.customer_leads':true},question:'When would be a good time for us?',question_es:'¿Cuándo sería un buen momento para usted?'},
 slot:{name:'slot',label:'time',label_es:'hora',profile:{kind:'choice',choices:[]},choices_from:'slot_choices',refresh:'sched-offer',question_from:'slot_question',validator:'sched-slot-validate',reset_on:['zip','calendar','when'],max_attempts:8,rank_parameters:[{name:'when',description:WHEN_HINT,reads:'when'}],question:'Which time works for you?',question_es:'¿Qué hora le funciona?'},
 booking:{name:'booking',label:'appointment',label_es:'cita',profile:{kind:'choice',choices:[]},choices_from:'booking_choices',refresh:'sched-find',question_from:'booking_question',validator:'sched-booking-validate',question:'Which appointment is it?',question_es:'¿Qué cita es?'},
 name:{name:'name',label:'name',label_es:'nombre',profile:{kind:'text'},question:'What is your name?',question_es:'¿Cuál es su nombre?'},
};
const action=(name,effect,ok)=>({action:name,effect,flow:'sched-execute',confirm:{exact:true},outcomes:{[ok]:'resolved',taken:'unresolved',failed:'unresolved',unknown:'unresolved'}});
const performer=(id,description,service,op,list,act)=>definePerformer({id,name:id,description,primary:true,contract:{summary:description},before:[start(service,op)],inputs:list,confirm,performs:[act],prepare:'sched-prepare',present:'sched-present'});
export const FORMS={
 A:performer('book-new-patient','Book a new patient visit','new-patient','book',[inputs.zip,inputs.calendar,inputs.when,inputs.slot,inputs.name],action('book_appointment','write','booked')),
 B:performer('book-ac-repair','Book an AC repair','ac-repair','book',[inputs.zip,inputs.calendar,inputs.when,inputs.slot,inputs.name],action('book_appointment','write','booked')),
 C:performer('book-estimate','Book a free in-home estimate','estimate','book',[inputs.zip,inputs.calendar,inputs.when,inputs.slot,inputs.name],action('book_appointment','write','booked')),
 move:performer('reschedule-appointment','Move an existing appointment to another time','','move',[inputs.booking,inputs.when,{...inputs.slot,depends_on:['booking'],reset_on:['when','booking']}],action('move_appointment','write','moved')),
 cancel:performer('cancel-appointment','Cancel an existing appointment','','cancel',[inputs.booking],action('cancel_appointment','cancel','cancelled')),
};
export {SERVICE};
const tools=[{id:'iag:calendar',name:'iag:calendar',description:'Calendar double',parameters:{type:'object',properties:{op:{type:'string'},request:{type:'object'}}},implementation:{type:'local',function:'iag:calendar',retries:0}}];
// what the parameter stage extracts from a sentence the ranker said answers the question
const TIME_WORDS=/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|morning|afternoon|evening|later|week|after|before|lunes|martes|miércoles|jueves|viernes|sábado|domingo|mañana|tarde|noche|semana|después|antes)\b/i;
export function harness(tenant,{busy=[],bookings=[],reply={}}={}){
 const calls=[],warnings=[];
 const engine=new WorkflowEngine({info(){},debug(){},error(){},warn:m=>warnings.push(String(m))},
  async(system,user,schema,request)=>request?.task==='rank_reply'?JSON.stringify({option:'answers'}):request?.stage===2?JSON.stringify({parameters:TIME_WORDS.test(String(request.input||''))?{when:String(request.input)}:{}}):'{"flowName":"None"}',
  linkFormSchemas([...FLOWS,...Object.values(FORMS)]),tools,
  {...STANDARD_FUNCTIONS,'iag:calendar':async({op,request})=>{calls.push({op,request:JSON.parse(JSON.stringify(request||{}))});
    if(op in reply){if(reply[op] instanceof Error)throw reply[op];return reply[op];}if(op==='busy')return busy;if(op==='find')return {bookings};return {status:{book:'booked',move:'moved',cancel:'cancelled'}[op],id:'BK1'};}},{},false,'en');
 engine.disableCommands();engine.actionPersistence='session-only';
 let session;
 const h={calls,warnings,get session(){return session;},
  begin(flow,{language='en',voice=false,cargo={},identified=true}={}){session=engine.initSession('test',crypto.randomUUID(),language);Object.assign(session.cargo,{voice,verb:voice?'say':'type',verb_es:voice?'diga':'escriba',scheduling:{...JSON.parse(JSON.stringify(TENANTS[tenant])),identified},...cargo});h.flow=flow;h.started=false;return h;},
  async say(content){const first=!h.started;h.started=true;session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(first?{start:{flow:h.flow}}:{})},JSON.parse(JSON.stringify(session)))));return String(session.response||'').replace(/\s+/g,' ').trim();},
 };
 return h;
}
