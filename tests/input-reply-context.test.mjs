/** An input's reply_context reaches the reply ranker beside the question, by its own name or its group's, and is never spoken;
 * without one the ranker gets the question alone. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,formFlow,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}},FACT='Sub accounts: 62 (Loan), 70 (Card).';let checks=0;
const plan=extra=>({name:'plan',label:'plan',label_es:'plan',profile:{kind:'choice',choices:[{key:'due',label:'pay what is due',words:['due']},{key:'full',label:'pay it all',words:['full']}]},question:'Due or full?',question_es:'¿Lo pendiente o todo?',...extra});
for(const language of ['en','es'])for(const [title,inputs,wanted] of [
 ['an input',[plan({reply_context:FACT})],true],
 ['a group',[{name:'selection',question:'Due or full?',question_es:'¿Lo pendiente o todo?',reply_context:FACT,any_of:[plan(),{name:'amount',field:'amount'}]}],true],
 ['none',[plan()],false]]){
 const asked=[],e=new WorkflowEngine(quiet,async(_s,_u,_j,request)=>{if(request?.task==='rank_reply')asked.push(request.question);return request?.task==='rank_reply'?'{"option":"answers"}':'{"flowName":"None"}';},linkFormSchemas([...FLOWS,formFlow({id:'paying',name:'Paying',inputs})]),[],STANDARD_FUNCTIONS,{},false,language);e.disableCommands();
 let s=e.initSession('user',crypto.randomUUID(),language);s.cargo.voice=false;
 const say=async(content,start)=>{s=JSON.parse(JSON.stringify(await e.updateActivity({role:'user',content,...(start?{start:{flow:'paying'}}:{})},JSON.parse(JSON.stringify(s)))));return s.response||'';};
 const said=[await say('start',true),await say('well I am not so sure about it')];
 assert.equal(asked.length,1,`${title} ${language}: ranked`);assert.match(asked[0],/Due or full|pendiente o todo/);
 assert.equal(asked[0].endsWith(FACT),wanted,`${title} ${language}: ${asked[0]}`);assert.ok(said.every(r=>!r.includes('Sub accounts')),`${title} ${language}: never spoken`);checks+=3;
}
console.log(`Input reply context: all ${checks} checks passed`);
