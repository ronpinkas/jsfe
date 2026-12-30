/** The contact question and its retry menu never fail silently (owner 2026-11-11): an answer that is no contact asks the
 * question again (three attempts) before the retry menu; a parent form the caller has since closed is not the menu's owner;
 * the menu's give-up takes its declared exit; and a step whose expression throws fails the turn to the host, which tells the caller.
 * No network calls. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const lookup={id:'lookup',name:'Lookup',version:'1',primary:true,description:'Look up an account',steps:[{id:'gce',type:'FLOW',value:'get-cell-or-email',callType:'call',parameters:{retry_flow:'lookup',cancel_flow:'contact-support'}},{id:'done',type:'SAY',value:'FOUND {{cell_number}}{{email}}'}]};
const serves={id:'serves',name:'Serves',version:'1',primary:true,description:'A task that serves a customer with no account',steps:[{id:'gce',type:'FLOW',value:'get-cell-or-email',callType:'call',parameters:{no_account:true,cancel_flow:'contact-support'}},{id:'done',type:'SAY',value:'KIND {{cargo.contactKind}}'}]};
const reach={id:'reach',name:'Reach',version:'1',primary:true,description:'A task that only needs a way to reach the caller',steps:[{id:'gce',type:'FLOW',value:'get-cell-or-email',callType:'call',parameters:{to_reach:true,account_pattern:'^5\\d{6,7}$',account_name:'your account number',account_name_es:'su número de cuenta',retry_flow:'reach',cancel_flow:'contact-support'}},{id:'done',type:'SAY',value:'FOUND {{cell_number}}{{email}}'}]};
const contactValues=['cell_number','email','acct_number','caller_on_file'].map(name=>({name,type:'string',description:name}));
const given={id:'given',name:'Given',version:'1',primary:true,description:'A lookup that may start with a contact',parameters:contactValues,steps:[{id:'gce',type:'FLOW',value:'get-cell-or-email',callType:'call',parameters:{account_pattern:'^5\\d{6,7}$',account_name:'account number',cell_number:'{{cell_number}}',email:'{{email}}',acct_number:'{{acct_number}}',caller_on_file:'{{caller_on_file}}',cancel_flow:'contact-support'}},{id:'done',type:'SAY',value:'FOUND {{cell_number}}{{email}}{{acct_number}}'}]};
const support={id:'contact-support',name:'ContactSupport',description:'Support closing',steps:[{id:'cs',type:'SAY',value:'Closing.',value_es:'Cierre.'}]};
const relookup={id:'relookup',name:'Relookup',version:'1',primary:true,description:'Retry a lookup',steps:[{id:'gce',type:'FLOW',value:'get-cell-or-email',callType:'call',parameters:{retrying:true}},{id:'done',type:'SAY',value:'FOUND {{cell_number}}{{email}}'}]};
const verify={id:'verify',name:'Verify',version:'1',primary:true,description:'Verify a caller',steps:[{id:'auth',type:'FLOW',value:'authenticate-user',callType:'call',parameters:{retry_flow:'verify',cancel_flow:'contact-support',cell_number:'8185551234'}},{id:'done',type:'SAY',value:'VERIFIED'}]};
const outer={id:'outer',name:'Outer',version:'1',primary:true,description:'Calls boom',steps:[{id:'call_boom',type:'FLOW',value:'boom',callType:'call'},{id:'outer_after',type:'SAY',value:'OUTER NEVER'}]};
const outerReq={id:'outer-req',name:'OuterReq',version:'1',primary:true,description:'Calls a required step',steps:[{id:'call_req',type:'FLOW',value:'boom-req',callType:'call'},{id:'outer_req_after',type:'SAY',value:'OUTER NEVER'}]};
const boomReq={id:'boom-req',name:'BoomReq',version:'1',primary:true,description:'A required step that fails',steps:[{id:'ask',type:'SAY-GET',variable:'a',value:'Say something',value_es:'Diga algo'},{id:'must',type:'SET',variable:'v',value:'false',requireTrue:true},{id:'after',type:'SAY',value:'NEVER'}]};
const boom={id:'boom',name:'Boom',version:'1',primary:true,description:'A step that throws',steps:[{id:'ask',type:'SAY-GET',variable:'a',value:'Say something',value_es:'Diga algo'},{id:'bad',type:'SET',variable:'v',value:'openFormInstance(cargo, "collect-service-answer", [], { parent: "closed-task:1" })'},{id:'after',type:'SAY',value:'NEVER'}]};
// the stand-in ranker answers from this table, never from understanding (what the real model picks is measured live)
const RANKED={'No tengo cuenta':'choice:no_account','No sé cuál es mi número':'choice:no_identifier','Please do not use this number':'choice:decline_caller',"I don't have an account":'choice:no_account',"Don't know it.":'choice:no_identifier','No lo sé.':'choice:no_identifier','I have different phone number, different email.':'choice:other_contact',"I'd rather stop here":'choice:exit','Talk to someone please':'choice:__agent','Check my order status':'new_request'};
const rankedSeen=[];
// the stand-in extraction (task extract_parameters) for spoken emails the ranker writes on a call (owner 2026-12-11)
const EXTRACTED={'Juana Perez 12 34 at gmail.':{email:'juanaperez1234@gmail.com',phone:''},'Lucia Gómez número 5 arroba punto com.':{email:'luciagomez5@.com',phone:''}};
function fixture(cargo={},language='en'){
 const engine=new WorkflowEngine(quiet,async(s,u,schema,r)=>r && r.task==='rank_reply'?(rankedSeen.push(r),JSON.stringify({option:RANKED[r.input] || (EXTRACTED[r.input]?'choice:gives_contact':'answers')})):r && r.task==='extract_parameters' && EXTRACTED[r.input]?JSON.stringify({parameters:EXTRACTED[r.input]}):'{"flowName":"None"}',[...FLOWS,lookup,given,serves,reach,relookup,verify,support,outer,boom,outerReq,boomReq],[],STANDARD_FUNCTIONS,{},false,language);engine.disableCommands();
 let s=engine.initSession('u','misses',language);Object.assign(s.cargo,{voice:false,verb:'type',verb_es:'escriba'},cargo);
 return {get s(){return s;},async start(flow,args={}){s=await engine.updateActivity({role:'user',content:'go',start:{flow,arguments:args}},JSON.parse(JSON.stringify(s)));return String(s.response||'');},
  attempted:null,async say(content){const next=JSON.parse(JSON.stringify(s));this.attempted=next;s=await engine.updateActivity({role:'user',content},next);return s.response;}};
}
const flows=s=>(s.flowStacks||[]).flat().map(f=>f.flowName);
await test('two answers that are no contact ask the question again; the third offers the retry menu',async()=>{
 const t=fixture();assert.match(await t.start('lookup'),/phone or email/);
 for(const said of ['the small account please','my little account']){const r=await t.say(said);assert.match(r,/^Sorry, I do need the phone or email.*Please type the phone or email/,said);assert.ok(flows(t.s).includes('GetCellOrEmail'));}
 assert.match(await t.say('no idea which account'),/Would you like to try again\?/);assert.ok(flows(t.s).includes('GenericRetryWithOptions'));
});
await test('contact meanings and extracted fields follow the active question',async()=>{
 for(const flow of ['lookup','serves','reach','given'])for(const voice of [false,true]){
  const t=fixture({voice,callerId:'+18185550124',twilioNumber:'+18185550122'});
  await t.start(flow);rankedSeen.length=0;
  await t.say("Don't know it.");
  assert.equal(rankedSeen.length,1);
  const {choices}=rankedSeen[0],account=flow==='reach'||flow==='given';
  const gives=choices.find(c=>c.key==='gives_contact');
  assert.deepEqual(gives.parameters.map(p=>p.name),account?['phone','email','account_number']:['phone','email']);
  assert.equal(/written as an email address/.test(gives.parameters[1].description),voice);
  assert.equal(choices.some(c=>c.key==='text'),voice);
  assert.equal(choices.some(c=>c.key==='no_account'),flow==='serves');
  for(const c of choices) {
   assert.ok(c.label && c.label!==c.key);
   if(['gives_contact','no_identifier'].includes(c.key)){
    assert.equal(/account number/.test(c.label),account);
    if(flow==='reach') assert.doesNotMatch(c.label,/on (the|their) account|for the account/);
   }
  }
 }
});

await test('a purchase contact need not belong to an account',async()=>{
 const t=fixture();await t.start('get-cell-or-email',{on_file:'your purchase'});rankedSeen.length=0;
 await t.say("Don't know it.");
 const {question,choices}=rankedSeen.at(-1);
 assert.match(question,/your purchase/);
 assert.doesNotMatch(choices.find(c=>c.key==='gives_contact').label,/account/);
 assert.ok(!choices.some(c=>c.key==='decline_caller'));
});

await test('caller ID needs direct consent. A longer reply still gets its own decision',async()=>{
 for(const voice of [false,true]){
  const start=async()=>{const t=fixture({voice,callerId:'+18185550124'},'es');await t.start('serves');rankedSeen.length=0;return t;};
  for(const reply of ['No','No gracias']){
   const t=await start();assert.doesNotMatch(await t.say(reply),/identificador|KIND/);assert.equal(rankedSeen.length,0);
  }
  let t=await start();assert.equal(await t.say('No tengo cuenta'),'KIND no_account');
  assert.equal(t.s.cargo.contactValue,'');
  const offered=rankedSeen.at(-1).options;
  assert.ok(offered.includes('choice:decline_caller') && !offered.includes('choice:caller'));
  for(const reply of ['Please do not use this number','No sé cuál es mi número','No, déjeme pensar']){
   t=await start();assert.doesNotMatch(await t.say(reply),/identificador|KIND/);assert.equal(rankedSeen.length,1);
  }
  t=await start();assert.equal(await t.say('Sí'),'KIND caller');assert.equal(rankedSeen.length,0);
 }
});

await test('no_account: a customer with no account ends the question where the asking flow serves one; elsewhere it is not offered (owner 2026-12-25)',async()=>{
 let t=fixture();await t.start('serves');rankedSeen.length=0;
 assert.equal(await t.say("I don't have an account"),'KIND no_account');assert.ok(rankedSeen.at(-1).options.includes('choice:no_account'));
 assert.equal(t.s.cargo.contactValue,'');
 t=fixture();await t.start('serves');assert.equal(await t.say('8185551234'),'KIND phone');
 t=fixture();await t.start('lookup');rankedSeen.length=0;await t.say("Don't know it.");
 assert.ok(!rankedSeen.at(-1).options.includes('choice:no_account'));assert.ok(flows(t.s).includes('GetCellOrEmail'));
});
await test('to_reach: the question, its retries and its errors ask for a contact to reach the caller on, never one on an account (owner 2026-12-25)',async()=>{
 const ACCOUNT=/on your account|associated with|de su cuenta|asociado con/;
 for(const [language,said,want] of [['en',["Don't know it.",'my little account','+52 55 1234 5678'],[/^Please type the phone or email where we can reach you, or your account number\./,/^No problem\. Any phone number or email where we can reach you works\. Please type the phone or email where we can reach you/,/^Sorry, I do need the phone or email where we can reach you, or your account number to proceed\./,/^A number outside the US and Canada can't be used here\. Please give an email, or your account number, or a US or Canadian mobile number\./]],
   ['es',['No lo sé.','mi cuentita','+52 55 1234 5678'],[/^Por favor escriba el teléfono o correo electrónico donde podamos comunicarnos con usted, o su número de cuenta\./,/^No hay problema\. Sirve cualquier teléfono o correo electrónico donde podamos comunicarnos con usted\. Por favor escriba/,/^Lo siento, necesito el teléfono o correo electrónico donde podamos comunicarnos con usted, o su número de cuenta para continuar\./,/^Un número fuera de EE\. UU\. y Canadá no se puede usar aquí\. Por favor indique un correo electrónico, o su número de cuenta, o un celular/]]]){
  const t=fixture({},language);let r=await t.start('reach');assert.match(r,want[0]);assert.doesNotMatch(r,ACCOUNT);
  for(let i=0;i<3;i++){r=await t.say(said[i]);assert.match(r,want[i+1]);assert.doesNotMatch(r,ACCOUNT);}
  assert.equal(await fixtureReach(language),'FOUND 8185551234');
 }
});
async function fixtureReach(language){const t=fixture({},language);await t.start('reach');return t.say('8185551234');}
await test('a reply with no identifier is ranked against the question\'s options; the first not-knowing pick is answered, the second counts (owner 2026-11-18)',async()=>{
 let t=fixture();await t.start('lookup');rankedSeen.length=0;
 let r=await t.say("Don't know it.");
 assert.deepEqual(rankedSeen.at(-1).options.filter(o=>o.startsWith('choice:')).sort(),['choice:__agent','choice:exit','choice:gives_contact','choice:no_identifier','choice:other_contact']);
 assert.match(r,/^No problem\. Any phone number or email on your account works\. Please type the phone or email/);
 assert.equal(t.s.cargo.gceMisses,0);
 r=await t.say("Don't know it.");assert.match(r,/^No problem\. Any phone number.*Please type the phone or email/);assert.equal(t.s.cargo.gceMisses,1);
 assert.equal(await t.say('8185551234'),'FOUND 8185551234');
 t=fixture({},'es');await t.start('lookup');
 assert.match(await t.say('No lo sé.'),/^No hay problema\. Sirve cualquier teléfono o correo electrónico de su cuenta\. Por favor escriba/);
 t=fixture();await t.start('lookup');
 assert.match(await t.say('I have different phone number, different email.'),/^Sure, type that phone number or email\. Please type the phone or email/);
 assert.equal(await t.say('ana@example.com'),'FOUND ana@example.com');
});
await test('a short reply with no identifier reaches the ranker too; an identifier anywhere in the reply is read, never ranked',async()=>{
 let t=fixture();await t.start('lookup');rankedSeen.length=0;
 assert.match(await t.say('Maria Lopez?'),/^Sorry, I do need the phone or email/);assert.equal(rankedSeen.length,1);
 t=fixture();await t.start('lookup');rankedSeen.length=0;
 assert.equal(await t.say("I don't know, maybe it's 818 555 1234 I think"),'FOUND 8185551234');assert.equal(rankedSeen.length,0);
});
await test('ranked exit, person and new request leave the question',async()=>{
 let t=fixture();await t.start('lookup');
 assert.equal(await t.say("I'd rather stop here"),'Closing.');
 t=fixture();await t.start('lookup');await t.say('Talk to someone please');assert.ok(!flows(t.s).includes('GetCellOrEmail'));
 t=fixture();await t.start('lookup');await t.say('Check my order status');assert.ok(!flows(t.s).includes('GetCellOrEmail'));
});
await test('a spoken email is written by the reply ranker on a call, one it cannot make whole is asked as an email, never an invalid phone (prod 2026-11-17; owner 2026-12-11)',async()=>{
 let t=fixture({voice:true});await t.start('lookup');
 assert.equal(await t.say('Juana Perez 12 34 at gmail.'),'FOUND juanaperez1234@gmail.com');
 t=fixture({voice:true});await t.start('lookup');
 // a known provider without its ending asks only the ending, and the ending alone completes it (owner 2026-11-18)
 const r=await t.say('J d o e 7 7 at Yahoo');assert.equal(r,'What comes after yahoo? For example, dot com.');assert.equal(await t.say('dot com'),'FOUND jdoe77@yahoo.com');
 t=fixture({voice:true},'es');await t.start('lookup');
 assert.match(await t.say('Lucia Gómez número 5 arroba punto com.'),/^Lo siento, no entendí el correo electrónico completo/);
});
await test('a new contact question starts a new count',async()=>{
 const t=fixture();await t.start('lookup');await t.say('the small account please');await t.say('my little account');await t.say('no idea which account');
 assert.match(await t.say('yes'),/^Please type the phone or email/);
 assert.match(await t.say('the small account please'),/^Sorry, I do need the phone or email.*Please type/);
});
await test('a parent form the caller has since closed is not the retry menu owner (the menu opens)',async()=>{
 const t=fixture({authOptions:{parent_form:'closed-task:14'},forms:{}});await t.start('lookup');
 for(const said of ['the small account please','my little account'])await t.say(said);
 const r=await t.say('no idea which account');assert.match(String(r),/Would you like to try again\?/);assert.ok(flows(t.s).includes('GenericRetryWithOptions'));
});
await test('a retried contact question never opens under a task the caller has since closed',async()=>{
 const t=fixture({contactOptions:{retry_flow:'lookup',cancel_flow:'contact-support',parent_form:'closed-task:3'},forms:{}});
 assert.match(await t.start('relookup'),/phone or email/);assert.equal(await t.say('8185551234'),'FOUND 8185551234');
});
await test('joining a live code never opens under the earlier verification\'s closed task',async()=>{
 const t=fixture({authOptions:{retry_flow:'verify',cancel_flow:'contact-support',parent_form:'closed-task:5'},forms:{},otpHash:'x',otpTimestamp:Date.now(),otp_cell_number:'8185551234'});
 assert.match(await t.start('verify'),/code/i);assert.equal(t.s.cargo.authOptions.parent_form,'');
});
await test("the retry menu's give-up takes its declared exit, never a silent hand-off",async()=>{
 const t=fixture();await t.start('lookup');for(const said of ['the small account please','my little account','no idea which account'])await t.say(said);
 assert.match(await t.say('still no idea'),/didn't catch that/);
 assert.equal(await t.say('whatever really'),'Closing.');assert.equal(flows(t.s).length,0);
});
await test('a step whose expression throws fails the turn to the host (JSFEExecutionError) and ends every flow, never a silent empty turn',async()=>{
 const t=fixture();await t.start('outer');assert.deepEqual(flows(t.s),['Outer','Boom']);
 await assert.rejects(t.say('hello'),e=>e.name==='JSFEExecutionError' && e.cause?.name==='JSFEStepExpressionFailed' && /SET step bad in Boom: .*FORM parent does not exist/.test(e.message));
 assert.equal(t.attempted.flowStacks.flat().length,0,'no frame is left to resume mid-task');
});
await test('a required SET that fails also ends every flow, so the next turn cannot resume the broken frame (prod 2026-11-11 CA6619feed)',async()=>{
 const t=fixture();await t.start('outer-req');assert.deepEqual(flows(t.s),['OuterReq','BoomReq']);
 await assert.rejects(t.say('hello'),e=>e.name==='JSFEExecutionError' && e.cause?.name==='JSFERequiredSetFailed');
 assert.equal(t.attempted.flowStacks.flat().length,0,'no frame is left to resume mid-task');
});
await test('a contact argument that is no contact is dropped and the question asked, never ranked as a reply (prod 2026-12-25)',async()=>{
 for(const [args,voice] of [[{email:'ana66yahoo.com'}],[{cell_number:'Era el número'}],[{email:'ana yahoo.com'},true]]){
  const t=fixture(voice?{voice:true,verb:'say',verb_es:'diga'}:{});rankedSeen.length=0;
  assert.match(await t.start('given',args),/^Please (?:type|say).*the phone or email/,JSON.stringify(args));
  assert.equal(rankedSeen.length,0);assert.equal(t.s.cargo.gceMisses,0);
  // the question asked, a reply that is no contact is the ranker's, as ever
  await t.say("Don't know it.");assert.equal(rankedSeen.length,1);
  assert.equal(await t.say('8185551234'),'FOUND 8185551234');
 }
 // a valid argument is used, and one with the wrong digits says so, as before
 assert.equal(await fixture().start('given',{email:'ana66@yahoo.com'}),'FOUND ana66@yahoo.com');
 assert.equal(await fixture().start('given',{cell_number:'8185551234'}),'FOUND 8185551234');
 assert.equal(await fixture().start('given',{acct_number:'51234567'}),'FOUND 51234567');
 assert.match(await fixture().start('given',{cell_number:'562451399'}),/^This doesn't seem to be a valid phone or account number\..*Please type the phone or email/);
});
await test('a dropped contact argument never selects a caller number known to be on file: the question asks, and offers it (owner 2026-12-25)',async()=>{
 const known={callerId:'8185559999'};
 let t=fixture(known);assert.equal(await t.start('given',{caller_on_file:'yes'}),'FOUND 8185559999','no contact given: the caller number is used, as before');
 t=fixture(known);assert.match(await t.start('given',{caller_on_file:'yes',email:'ana66yahoo.com'}),/^To use your caller id, please type yes\. Otherwise, please type the phone or email/);
 assert.equal(await t.say('yes'),'FOUND 8185559999');
 t=fixture(known);await t.start('given',{caller_on_file:'yes',email:'ana66yahoo.com'});assert.equal(await t.say('ana66@yahoo.com'),'FOUND ana66@yahoo.com');
 // a caller number that must not be offered stays that way
 t=fixture(known);assert.match(await t.start('given',{caller_on_file:'no',email:'ana66yahoo.com'}),/^Please type the phone or email/);
});
console.log(`identity contact misses: all ${checks} checks passed`);
