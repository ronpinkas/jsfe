import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
// A ZIP code can carry several place names (Google's postcode_localities): the caller picks one. A part named at the
// read-back ('the city is wrong') or picked after NO is the only part asked again.
const comp=(city)=>[{long_name:city,short_name:city,types:['locality']},{long_name:'California',short_name:'CA',types:['administrative_area_level_1']}];
const ZIP={'90023':{status:'OK',components:comp('Commerce'),localities:['Commerce','East Los Angeles','Los Angeles','Vernon']},'91352':{status:'OK',components:comp('Los Angeles'),localities:[]}};
// what the parameter stage extracts from a correction the ranker picked (live: jsfe-flows replay/address-corrections-live.mjs)
const CORRECTED={'la ciudad es Los Ángeles':{city:'Los Ángeles'}};
const warnings=[];const tools=['geocode-zip','geocode-street','validate-address'].map(id=>({id,name:id,description:'Synthetic geocoder',parameters:{type:'object',properties:{components:{type:'string'},address:{type:'string'}}},implementation:{type:'local',function:id,retries:0}}));
const engine=new WorkflowEngine({info(){},debug(){},error(){},warn:m=>warnings.push(String(m))},async(system,user,schema,request)=>request?.task==='rank_reply'?JSON.stringify({option:(request.options||[]).includes('choice:field:city')?'choice:field:city':'answers'}):request?.stage===2?JSON.stringify({parameters:CORRECTED[request.input]||{}}):'{"flowName":"None"}',linkFormSchemas(FLOWS),tools,{...STANDARD_FUNCTIONS,'validate-address':async()=>({status:'not_found'}),'geocode-zip':async(a)=>ZIP[(String((a&&a.components)||a).match(/\d{5}/)||[])[0]]||null,'geocode-street':async()=>null},{},false,'en');engine.disableCommands();
let session,checks=0;const say=async(content,start)=>{session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start:{flow:'collect-geocoded-address'}}:{})},JSON.parse(JSON.stringify(session)))));return String(session.response||'').replace(/\s+/g,' ');};
const begin=async(language,voice)=>{session=engine.initSession('test',crypto.randomUUID(),language);session.cargo.voice=voice;await say('start',true);};
const check=(ok,label)=>{assert.ok(ok,label);checks++;};
// Google could not be asked here (not_found): the street comes first, then the list (owner 2026-12-05).
await begin('es',true);
let r=await say('90023');check(r==='Entendido. ¿Cuál es la dirección?',`a ZIP code with several names: the street first, no city named [${r}]`);
r=await say('100 Main Street');check(r==='¿Qué ciudad es: Commerce, East Los Angeles, Los Angeles o Vernon? Presione 1 para Commerce, 2 para East Los Angeles, 3 para Los Angeles, 4 para Vernon.',`then the list (voice, es) [${r}]`);
for(const said of ['15','1 5','9','#']){await begin('es',true);await say('90023');await say('100 Main Street');r=await say(said);check(/¿Qué ciudad es: Commerce/.test(r),`a number that is no offered choice is not a city (${said}) [${r}]`);check(!JSON.stringify(session.cargo.forms).includes(`"city":"${said}"`),`and fills nothing (${said})`);}
await begin('es',true);await say('90023');await say('100 Main Street');
r=await say('3');r=await say('2');check(/100 Main Street Apt 2, Los Angeles, CA 90023\. ¿Es correcta\? (?:Escriba|Presione 1 o diga) SÍ, o (?:escriba|presione 2 o diga) NO\.$/.test(r),`its key picks the city, read back [${r}]`);
await say('sí');check(session.cargo.address?.city==='Los Angeles, CA',`stored [${JSON.stringify(session.cargo.address)}]`);
await begin('en',false);
await say('90023');r=await say('100 Main Street');check(/Type the city or its number, 1 to 4\.$/.test(r),`text wording [${r}]`);
r=await say('15');check(/Type the city or its number, 1 to 4\.$/.test(r),`typed, the same [${r}]`);
await say('Los Angeles');await say('none');
r=await say('the city is wrong');check(/^Which city is it: Commerce, East Los Angeles, Los Angeles or Vernon\?/.test(r),`a part named without a value: only that part is asked [${r}]`);
r=await say('2');check(/100 Main Street, East Los Angeles, CA 90023\. Is that correct\? (?:Type|Press 1 or say) YES, or (?:type|press 2 or say) NO\.$/.test(r),`and read back again, street kept [${r}]`);
await begin('es',false);
await say('90023');await say('10 Main Street');await say('Commerce');await say('ninguno');
r=await say('la ciudad es Los Ángeles');check(/10 Main Street, Los Angeles, CA 90023\. ¿Es correcta\? (?:Escriba|Presione 1 o diga) SÍ, o (?:escriba|presione 2 o diga) NO\.$/.test(r),`a part corrected with its value [${r}]`);
await begin('es',false);
r=await say('91352');check(/^Entendido, Los Angeles, CA\./.test(r),`one name: not asked [${r}]`);
await say('10 Main Street');await say('ninguno');
r=await say('la ciudad no');check(r==='¿Qué ciudad es?',`one name, named wrong: asked plainly [${r}]`);
r=await say('Sun Valley');check(/10 Main Street, Sun Valley, CA 91352\./.test(r),`the caller's own city is taken [${r}]`);
await begin('en',false);
await say('90023');await say('10 Main Street');await say('1');await say('none');
r=await say('no');check(/^Which part is wrong: 1 the zip code, 2 the city, 3 the street, or 4 the apartment\? Or (?:say|type) ALL to start over\.$/.test(r),`NO asks which part [${r}]`);
r=await say('3');check(/^Got it, Commerce, CA\. What is the street address\?$/.test(r),`only the street is asked again [${r}]`);
await say('20 Oak Street');r=await say('none');check(/20 Oak Street, Commerce, CA 90023/.test(r),`ZIP code and city kept [${r}]`);
assert.deepEqual(warnings,[]);checks++;
console.log(`Address city: all ${checks} checks passed`);
