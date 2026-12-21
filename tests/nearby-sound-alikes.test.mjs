/** nearby-sound-alikes: any flow's known places (campuses here) against a heard name. It returns candidates and asks nothing. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

const CAMPUSES=[{name:'Marion',lat:40.56,lon:-85.66},{name:'Merion',lat:40.00,lon:-75.25},{name:'Dayton',lat:39.76,lon:-84.19}];
const at=(lat,lon,...types)=>({lat,lon,types}), FAR=at(33.0,-111.0,'locality'), NEAR=at(39.8,-84.3,'locality');
const located=[];let place=FAR;
const tool={id:'geocode-street',name:'geocode-street',description:'Synthetic geocoder',parameters:{type:'object',properties:{address:{type:'string'},components:{type:'string'}}},implementation:{type:'local',function:'geocode-street',args:['args']}};
const probe=(id,parameters)=>({id,name:id,version:'1.0.0',description:id,primary:true,parameters:[],variables:{search:{type:'string',value:''},campuses:{type:'array',value:CAMPUSES},far:{type:'number',value:900000}},
   steps:[{id:'s',type:'SET',variable:'search',value:'cargo.heard'},{id:'c',type:'FLOW',value:'nearby-sound-alikes',callType:'call',parameters:{search:'{{search}}',anchors:'{{campuses}}',...parameters}},{id:'say',type:'SAY',value:'done'}]});
const warnings=[],quiet={info(){},debug(){},error:m=>warnings.push(String(m)),warn:m=>warnings.push(String(m))};
const engine=new WorkflowEngine(quiet,async()=>'{"flowName":"None"}',[...FLOWS.filter(f=>f.id==='nearby-sound-alikes'),probe('probe',{}),probe('probe-far',{far_miles:'{{far}}'})],[tool],
   {...STANDARD_FUNCTIONS,'geocode-street':async(args)=>{located.push(args);if(place instanceof Error)throw place;return place;}});
const ask=async(heard,where=FAR,flow='probe')=>{located.length=0;place=where;let session=engine.initSession('test',crypto.randomUUID(),'en');session.cargo.heard=heard;
   session=await engine.updateActivity({role:'user',content:'go',start:{flow}},session);return session.cargo.soundAlikes;};

let hits=await ask('Marian');
assert.deepEqual(hits.map(h=>h.name),['Marion','Merion'],'every place it sounds like, closest first');
assert.ok(hits[0].difference<=hits[1].difference&&hits[0].miles_closer>1000,JSON.stringify(hits));
assert.equal(located.length,1);assert.equal(located[0].address,'Marian');assert.equal(located[0].components||'','','no country: anywhere');
assert.equal((await ask('Deyton')).map(h=>h.name).join(),'Dayton');
assert.deepEqual(await ask('Deyton',NEAR),[],'near a known place: the name stands');
assert.equal((await ask('Deyton',at(null,null)))[0].miles_closer,null,'no place found');
assert.equal((await ask('Deyton',at(39.8,-84.3,'administrative_area_level_1')))[0].miles_closer,null,'only a state');
assert.deepEqual(await ask('Deyton',FAR,'probe-far'),[],'far_miles is the caller\'s to set');
for(const said of ['Chicago','','45401','Da']){assert.deepEqual(await ask(said),[],said);assert.equal(located.length,0,`"${said}": nothing located`);}
assert.deepEqual(warnings,[]);
place=new Error('down');assert.equal((await ask('Deyton',place))[0].name,'Dayton','geocoder down: counted as no place');
console.log('Nearby sound-alikes: all checks passed');
