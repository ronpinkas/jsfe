// Which input a value the request carried belongs to is asked when the form asks that input, never when the form opens
// (owner 2026-11-17). Prod 2026-11-16 18:15: a payment request carrying 1500 and the monthly option heard "nothing is due"
// and, in the same reply, "Is 1500 your amount or your payment option?". A form that stops first never asks; a conflict in a
// reply is the caller answering now and is still asked at once.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS,openFormInstance,deferFormClarification,takeFormClarification,formClarificationKept,acceptFormReadings,sameMoney,statesCents} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
const selection={name:'selection',exclusive:true,label:'payment',question:'An amount or an option?',question_es:'¿Un monto o una opción?',
 any_of:[{name:'amount',label:'amount',label_es:'monto',profile:{kind:'amount',min:1}},
  {name:'option',label:'payment option',label_es:'opción de pago',profile:{kind:'choice',choices:[{key:'monthly',phrases:['monthly','1500','75']},{key:'full',phrases:['full balance']}]}}]};
let rankPick=null,extracted=null;
function fixture(own=null){
 const form=own?own[0]:defineForm({id:'pay',name:'Pay',primary:true,description:'Make a payment',contract:{summary:'Make a payment'},stop:'cargo.stopPay',
  inputs:[{name:'account',label:'account',profile:{kind:'choice',choices:[{key:'50',phrases:['50']},{key:'51',phrases:['51']}]},question:'Which account?',question_es:'¿Qué cuenta?'},selection],
  after:[{id:'pay-done',type:'SET',variable:'noop',value:'(cargo.paid=cargo.forms[form_instance].values,true)'}]});
 const ranked=[];
 const ai=async(system,user,schema,r)=>{if(r&&r.task==='extract_parameters')return JSON.stringify({parameters:extracted||{}});if(r&&r.task==='rank_reply'){ranked.push({input:r.input,options:r.options,choices:r.choices});const o=(typeof rankPick==='function'?rankPick(r.input,r.options):null)||'answers';return JSON.stringify({option:o});}return JSON.stringify({flowName:'None',parameters:{}});};
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,form,...(own?own.slice(1):[])]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
 let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=false;
 return {ranked,get session(){return session;},set(k,v){session.cargo[k]=v;},
  async say(content,args){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(args?{start:{flow:'pay',arguments:args}}:{})},session)));return String(session.response||'').replace(/\s+/g,' ');}};
}
const conflict={amount:'1500',option:'monthly'};
const pay=t=>Object.values(t.session.cargo.forms||{}).find(f=>f.definition==='pay');
await test('a conflict the request carried is not asked when the form opens: the first question is',async()=>{
 const t=fixture();const r=await t.say('pay 1500 monthly',conflict);
 assert.match(r,/^Which account\?/,r);assert.doesNotMatch(r,/your amount|payment option \(/i,r);
 assert.equal(pay(t).clarify.length,1,'kept on the form');
});
await test('it is asked when the form reaches its input, and the pick is taken',async()=>{
 const t=fixture();await t.say('pay 1500 monthly',conflict);const r=await t.say('51');
 assert.match(r,/Do you mean your amount \(1500\) or your payment option\?/,r);
 await t.say('1');assert.deepEqual(t.session.cargo.paid,{account:'51',amount:'1500'},JSON.stringify(t.session.cargo.paid));
});
await test('a form that stops before the input never asks it (nothing due)',async()=>{
 const t=fixture();t.set('stopPay',true);const r=await t.say('pay 1500 monthly',conflict);
 assert.doesNotMatch(r,/your amount|payment option \(/i,r);
});
await test('a form that stops after the first answer never asks it',async()=>{
 const t=fixture();await t.say('pay 1500 monthly',conflict);t.set('stopPay',true);const r=await t.say('51');
 assert.doesNotMatch(r,/your amount|payment option \(/i,r);
});
await test('Spanish: asked at its input',async()=>{
 const t=fixture();t.session.language='es';await t.say('pagar 1500 mensual',conflict);const r=await t.say('51');
 assert.match(r,/¿Se refiere a su monto \(1500\) o a su opción de pago\?/,r);
});
await test('a conflict in a reply is still asked at once',async()=>{
 const t=fixture();await t.say('pay',{});const r=await t.say('$50 full balance');
 assert.match(r,/Do you mean your amount|Is .* your amount/i,r);
});
await test('an amount said with a money word outranks an option read from the same request: nothing is asked (prod 12-11 ced4b3b0)',async()=>{
 const t=fixture();const r=await t.say('Instead of $92, I would like to pay $300 each month',{amount:'300',option:'monthly',__extracted_arguments:['amount']});
 assert.match(r,/^Which account\?/,r);assert.equal(pay(t).clarify,undefined,'no conflict kept');
 const r2=await t.say('51');assert.doesNotMatch(r2,/Do you mean|your amount/i,r2);
 assert.deepEqual(t.session.cargo.paid,{account:'51',amount:'300'},JSON.stringify(t.session.cargo.paid));
});
await test('without a money word the conflict is still asked (owner 2026-11-17)',async()=>{
 const t=fixture();await t.say('pay 300 each month',{amount:'300',option:'monthly',__extracted_arguments:['amount']});
 assert.match(await t.say('51'),/Do you mean your amount \(300\) or your payment option\?/);
});
await test('an option the request names in its own words is still asked beside a stated amount ("$50, full balance")',async()=>{
 const t=fixture();await t.say('pay $50, full balance',{amount:'50',option:'full',__extracted_arguments:['amount']});
 assert.match(await t.say('51'),/Do you mean your amount \(\$?50\) or your payment option\?/);
});
await test('a reply in words that restates a value goes to the reply ranker, never to a label word ("option")',async()=>{
 const t=fixture();await t.say('pay 1500 monthly',conflict);await t.say('51');
 rankPick=(input,options)=>options.find(o=>/r0$/.test(o));
 try{await t.say('My option want to pay 1500 as the amount');}finally{rankPick=null;}
 assert.equal(t.ranked.length,1,'the ranker read it');
 assert.deepEqual(t.session.cargo.paid,{account:'51',amount:'1500'},JSON.stringify(t.session.cargo.paid));
});
await test('the label alone still picks: PAYMENT OPTION',async()=>{
 const t=fixture();await t.say('pay 1500 monthly',conflict);await t.say('51');await t.say('PAYMENT OPTION');
 assert.deepEqual(t.session.cargo.paid,{account:'51',option:'monthly'},JSON.stringify(t.session.cargo.paid));assert.equal(t.ranked.length,0);
});
await test('one value read two ways: a whole key or label picks; any other reply goes to the ranker, which extracts the value it states (prod 12-16 17:11)',async()=>{
 // Owner 2026-12-17: every matcher is tight lexical, else the reply ranker with all its options and argument extraction. Prod CA130fbb:
 // "Monto de la cuenta, 50 50 215 dólares." at "¿50 es su monto o su subcuenta?" was picked by the label word "monto" inside the
 // sentence and the $215 it named was dropped. ('75' is both an amount and the monthly option's phrase.)
 const at=async()=>{const t=fixture();await t.say('pay',{});await t.say('51');assert.match(await t.say('75'),/^Is 75 your amount or your payment option\?/);return t;};
 const run=async(said,pick,args)=>{const t=await at();rankPick=pick?(i,o)=>o.find(x=>x==='choice:'+pick||x===pick):null;extracted=args||null;try{await t.say(said);}finally{rankPick=null;extracted=null;}return t;};
 let t=await run('Amount, 215 dollars.','r0',{amount:'215'});
 assert.deepEqual(t.ranked[0].choices.filter(c=>/^r[01]$/.test(c.key)).map(c=>c.label),[
  'The caller means the amount (monto)', 'The caller means the payment option (opción de pago)'
 ]);
 assert.equal(t.ranked.length,1,'the ranker read it');assert.deepEqual(t.session.cargo.paid,{account:'51',amount:'215'},JSON.stringify(t.session.cargo.paid));
 t=await run('Amount, 215 dollars.','r0',{amount:'999'});
 assert.deepEqual(t.session.cargo.paid,{account:'51',amount:'999'},'the extracted amount is taken even when the words do not show it (owner 2026-12-17; the payment confirms it): '+JSON.stringify(t.session.cargo.paid));
 for(const said of ['Monto, doscientos quince.','Amount, two hundred fifteen.','Monto de la cuenta, 50 50 215 dólares.']){
  t=await run(said,'r0',{amount:'215'});assert.deepEqual(t.session.cargo.paid,{account:'51',amount:'215'},said+' '+JSON.stringify(t.session.cargo.paid));}
 t=await run('Amount, 215 dollars.',null,null);
 assert.equal(t.session.cargo.paid,undefined,'no pick: nothing taken '+JSON.stringify(t.session.cargo.paid));
 for(const [said,paid] of [['Amount.',{account:'51',amount:'75'}],['1',{account:'51',amount:'75'}],['Payment option.',{account:'51',option:'monthly'}]]){
  t=await run(said,null,null);assert.deepEqual(t.session.cargo.paid,paid,said+' '+JSON.stringify(t.session.cargo.paid));assert.equal(t.ranked.length,0,said+': lexical, no ranker');}
});
await test('a value given at the question settles a kept conflict: never asked later, even after a reset',()=>{
 const cargo={};const id=openFormInstance(cargo,'pay-unit',[{name:'account',profile:{kind:'text'}},selection]);
 const readings=[{form:id,name:'amount',value:1500,origin:'activation'},{form:id,name:'option',value:'monthly',origin:'activation'}];
 deferFormClarification(cargo,readings);
 assert.equal(takeFormClarification(cargo,id,'account'),null,'another input does not take it');
 assert.equal(formClarificationKept(cargo,id,'option'),true);assert.equal(formClarificationKept(cargo,id,'account'),false);
 acceptFormReadings(cargo,[{form:id,name:'option',value:'full',ok:true}]);
 assert.equal(cargo.forms[id].clarify,undefined);assert.equal(takeFormClarification(cargo,id,'selection'),null);
 deferFormClarification(cargo,readings);
 assert.equal(cargo.forms[id].values.option,undefined,'a previous selection cannot skip the new clarification');
 assert.equal(takeFormClarification(cargo,id,'selection').length,2,'its group takes it');
 assert.equal(takeFormClarification(cargo,id,'selection'),null,'taken once');
 assert.throws(()=>deferFormClarification(cargo,[readings[0]]));
});
// An amount and a named plan (owner 2026-12-27; prod 12-26, "los 10 dolores del monto vencido", "de la subcuenta que debo 116 dólares").
// The plan's money comes from the group's prepare, for the sub account chosen by then.
const priced=structuredClone(selection);priced.prepare='price';
const pricer={id:'price',name:'Price',version:'1',description:'price',parameters:[{name:'form',type:'string'},{name:'input',type:'string'}],steps:[{id:'priced',type:'SET',variable:'x',value:"(cargo.priced=(cargo.priced||0)+1,cargo.forms[form].specs.find(s=>s.name==='selection').any_of[1].profile.choices.forEach(c=>{const m=(cargo.money[cargo.forms[form].values.account]||cargo.money.all)[c.key];c.amount=m;c.label='pay '+c.key+' $'+m+' (words only the ranker reads)';c.form_client={label:'Plan '+c.key+', $'+m,label_es:'Opción '+c.key+', $'+m};}),true)"}],variables:{x:{type:'boolean',value:false}}};
const priceForm=defineForm({id:'pay',name:'Pay',primary:true,description:'Make a payment',contract:{summary:'Make a payment'},
 inputs:[{name:'account',label:'account',profile:{kind:'choice',choices:[{key:'50',phrases:['50']},{key:'51',phrases:['51']}]},prepare:'price',question:'Which account?',question_es:'¿Qué cuenta?'},priced],
 after:[{id:'pay-done',type:'SET',variable:'noop',value:'(cargo.paid=cargo.forms[form_instance].values,true)'}]});
function pricedAt(table,language='en'){const t=fixture([structuredClone(priceForm),pricer]);t.session.language=language;t.set('money',table);return t;}
async function money(said,args,table,language){
 const t=pricedAt(table,language),r=await t.say(said,{...args,__extracted_arguments:Object.keys(args),userInput:said});
 return {r,paid:t.session.cargo.paid,asked:/Do you mean|refiere/.test(r)};
}
await test('whole dollars said of a plan are the plan; cents said are exact, even when the model drops them',async()=>{
 for(const [said,amount,m] of [['pay the 10 of the monthly','10',10],['pay the 10 of the monthly','10.00',10],['pay the 10 of the monthly','10',10.75],['pay the 11 of the monthly','11',10.75],['pay $10.75 of the monthly','10.75',10.75],['pay $10.00 of the monthly','10',10]]){
  const x=await money(said,{amount,option:'monthly',account:'51'},{all:{full:900,monthly:m}});assert.equal(x.asked,false,said+' '+m+': '+x.r);assert.deepEqual(x.paid,{account:'51',option:'monthly'},said);}
 for(const [said,amount,m] of [['pay $10.00 toward the monthly','10.00',10.75],['pay $10.00 toward the monthly','10',10.75],['pay 10 dollars and 0 cents of the monthly','10',10.75],['pay 20 of the monthly','20',10.75]]){
  const x=await money(said,{amount,option:'monthly',account:'51'},{all:{full:900,monthly:m}});assert.equal(x.asked,true,said+' is never raised to '+m+': '+x.r);assert.equal(x.paid,undefined);}
});
await test('the plan is priced for the account the request names, not for all of them, and the question names it so',async()=>{
 const table={all:{full:900,monthly:544.02},51:{full:335.92,monthly:38.95}},on=(said,amount)=>money(said,{amount,option:'monthly',account:'51'},table);
 for(const [said,amount] of [['pay the $38.95 monthly on 51','38.95'],['pay the 38 monthly on 51','38']]){const x=await on(said,amount);assert.equal(x.asked,false,x.r);assert.deepEqual(x.paid,{account:'51',option:'monthly'});}
 const all=await on('pay the $544.02 monthly on 51','544.02');assert.match(all.r,/your amount \(\$?544\.02\) or your .*\(Plan monthly, \$38\.95\)/,'the figure of every account is not account 51\'s plan');
 assert.doesNotMatch(all.r,/only the ranker/);
 const es=await money('pagar 20 del mensual en 51',{amount:'20',option:'monthly',account:'51'},table,'es');assert.match(es.r,/Opción monthly, \$38\.95/);assert.doesNotMatch(es.r,/only the ranker/);
});
await test('said together at the question, the account is stored and the plan priced for it before they are compared',async()=>{
 const run=async said=>{const t=pricedAt({all:{full:900,monthly:544.02},51:{full:335.92,monthly:38.95}});await t.say('start',{});return {r:await t.say(said),t};};
 const one=await run('51, $38.95 monthly');assert.doesNotMatch(one.r,/Do you mean/,one.r);assert.deepEqual(one.t.session.cargo.paid,{account:'51',option:'monthly'});
 const other=await run('51, $544.02 monthly');assert.match(other.r,/Is 544\.02 your amount or your payment option\?/,other.r);assert.equal(other.t.session.cargo.paid,undefined);
});
await test('one rule for what money an amount said is',()=>{
 for(const [m,said,words,yes] of [[10.75,10,'10',1],[10.75,11,'11 dollars',1],[10.75,10,'$10.00',0],[10.75,10.75,'10.75',1],[157.95,157,'157.',1],[157.95,157,'$157.00',0],[157.95,158,'158',1],[157.95,156,'156',0],[10,10,'10 dolares y 0 centavos',1]])
  assert.equal(sameMoney(m,said,statesCents(words)),!!yes,words+' '+m);
});
console.log(`form deferred clarification: ${checks} checks passed`);
