/** A ranked pick that fills another input than the one asked is acknowledged, as the word reader's out-of-order fill is
 * (owner 2026-11-02); a pick that answers the question asked is not, under acknowledge: 'data' (prod 2026-12-17 CAea0ffd:
 * "Ingresar tarjeta nueva." at the sub-account question was kept and the question repeated word for word). */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
let checks=0;const test=async(name,fn)=>{await fn();checks++;console.log('PASS '+name);};
function fixture(key){
 const form=defineForm({id:'pay',name:'Pay',primary:true,description:'Make a payment',contract:{summary:'Make a payment'},acknowledge:'data',
  inputs:[
   {name:'sub',label:'sub account',profile:{kind:'choice',choices:[{key:'1',phrases:['1','first account'],label:'First account'},{key:'2',phrases:['2','second account'],label:'Second account'}]},question:'Which account? Press 1 for the first account, 2 for the second account.'},
   {name:'method',label:'payment card',profile:{kind:'choice',choices:[{key:'saved',phrases:['saved card'],label:'saved card'},{key:'new',phrases:['new card'],label:'new card'}]},question:'Which card? Say SAVED CARD or NEW CARD.'}],
  after:[{id:'effect',type:'SET',variable:'noop',value:'(cargo.paid=[cargo.forms[form_instance].values.sub,cargo.forms[form_instance].values.method],true)'}]});
 const ai=async(system,user,schema,r)=>r.task==='rank_reply'?JSON.stringify({option:'choice:'+key}):JSON.stringify({parameters:{}});
 const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,form]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();engine.intentDetection='two-stage';
 let session=engine.initSession('synthetic',crypto.randomUUID(),'en');session.cargo.voice=false;
 return {get session(){return session;},async say(content,start){session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start:{flow:'pay',arguments:{}}}:{})},session)));return session.response||'';}};
}
await test('a ranked pick of another input is acknowledged, then the question asked again',async()=>{
 const t=fixture('new');assert.match(await t.say('start',true),/^Which account/);
 const r=await t.say('I want to put in a different card please');
 assert.doesNotMatch(r,/^Which account/,'acknowledged first');assert.match(r,/Which account/);
 assert.equal(t.session.cargo.forms[Object.keys(t.session.cargo.forms).find(k=>k.startsWith('pay'))].values.method,'new');
});
await test('a ranked pick of the input asked is not acknowledged (acknowledge: data)',async()=>{
 const t=fixture('1');await t.say('start',true);
 const r=await t.say('the top one I think');assert.match(r,/^Which card/);
});
console.log(`Ranked out-of-order acknowledgement: all checks passed (${checks})`);
