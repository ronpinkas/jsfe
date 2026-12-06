// The forms the Scheduling card writes, one tenant per template, and an iag:calendar double that records every call.
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,attachScheduling,schedulingChangeForms} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {readFileSync} from 'node:fs';
// the system set the host runs beside a tenant's forms (give-up and the other shared flows); this build's own workers win
const own=new Set(FLOWS.map(f=>f.id));
const SYSTEM=JSON.parse(readFileSync(new URL('../flows/system.flows.json',import.meta.url),'utf8')).filter(f=>!own.has(f.id));
const SYSTEM_TOOLS=JSON.parse(readFileSync(new URL('../flows/system.tools.json',import.meta.url),'utf8'));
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
// what the card writes (name, description, the tenant's own fields), then what the host's Save attaches
const authored=(id,name,description)=>({declarationVersion:2,id,name,version:'1.0.0',primary:true,description,form:{inputs:[{name:'name',label:'name',label_es:'nombre',profile:{kind:'text'},question:'What is your name?',question_es:'¿Cuál es su nombre?'}]}});
const [move,cancel]=schedulingChangeForms();
export const FORMS={
 A:attachScheduling(authored('book-new-patient','BookNewPatient','Book a new patient visit'),{service:'new-patient',op:'book'}),
 B:attachScheduling(authored('book-ac-repair','BookAcRepair','Book an AC repair'),{service:'ac-repair',op:'book'}),
 C:attachScheduling(authored('book-estimate','BookEstimate','Book a free in-home estimate'),{service:'estimate',op:'book'}),
 move,cancel,
};
export {SERVICE};
const tools=[{id:'iag:calendar',name:'iag:calendar',description:'Calendar double',parameters:{type:'object',properties:{op:{type:'string'},request:{type:'object'}}},implementation:{type:'local',function:'iag:calendar',retries:0}}];
// what the parameter stage extracts from a sentence the ranker said answers the question
const TIME_WORDS=/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|today|tomorrow|morning|afternoon|evening|later|week|after|before|lunes|martes|miércoles|jueves|viernes|sábado|domingo|mañana|tarde|noche|semana|después|antes)\b/i;
export function harness(tenant,{busy=[],bookings=[],reply={}}={}){
 const calls=[],warnings=[];
 const engine=new WorkflowEngine({info(){},debug(){},error(){},warn:m=>warnings.push(String(m))},
  async(system,user,schema,request)=>request?.task==='rank_reply'?JSON.stringify({option:'answers'}):request?.stage===2?JSON.stringify({parameters:TIME_WORDS.test(String(request.input||''))?{sched_when:String(request.input)}:{}}):'{"flowName":"None"}',
  [...SYSTEM,...FLOWS,...Object.values(FORMS)],[...SYSTEM_TOOLS.filter(t=>t.id!=='iag:calendar'),...tools],
  {...STANDARD_FUNCTIONS,'iag:calendar':async({op,request})=>{calls.push({op,request:JSON.parse(JSON.stringify(request||{}))});
    if(op in reply){if(reply[op] instanceof Error)throw reply[op];return reply[op];}if(op==='busy')return busy;if(op==='find')return {bookings};return {status:{book:'booked',move:'moved',cancel:'cancelled'}[op],id:'BK1'};}},{},false,'en');
 engine.disableCommands();engine.actionPersistence='session-only';
 let session;
 const h={calls,warnings,engine,get session(){return session;},
  begin(flow,{language='en',voice=false,cargo={},identified=true}={}){session=engine.initSession('test',crypto.randomUUID(),language);Object.assign(session.cargo,{voice,verb:voice?'say':'type',verb_es:voice?'diga':'escriba',scheduling:{...JSON.parse(JSON.stringify(TENANTS[tenant])),identified},...cargo});h.flow=flow;h.started=false;return h;},
  async say(content){const first=!h.started;h.started=true;session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(first?{start:{flow:h.flow}}:{})},JSON.parse(JSON.stringify(session)))));return String(session.response||'').replace(/\s+/g,' ').trim();},
 };
 return h;
}
