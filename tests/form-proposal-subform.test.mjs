/** A change pending the caller's consent on a form is asked while one of its sub-forms is collecting: the sub-form's
 * question must not repeat with every answer held behind a proposal that is never asked. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,defineForm,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};
const kind={kind:'choice',choices:[{key:'address',words:['address']},{key:'general',words:['general']}]};
const place=defineForm({id:'place',name:'Place',version:'1',description:'The new address',contract:{summary:'Collect the address'},inputs:[{name:'zip',field:'zip',question:'What ZIP code?'},{name:'street',label:'street',profile:{kind:'choice',choices:[{key:'main',words:['main']}]},question:'What street?'}]});
const ticket=defineForm({id:'ticket',name:'Ticket',version:'1',description:'A request',contract:{summary:'File the request'},parameters:[{name:'kind',type:'string'}],inputs:[
   {name:'kind',label:'kind',profile:kind,question:'What kind?',proposal:{question:'CHANGE the request to general?',origins:['answer'],when:{kind:'general'}}},
   {name:'address',form:'place',when:{kind:'address'}},{name:'note',label:'note',profile:{kind:'choice',choices:[{key:'done',words:['done']}]},question:'Tell me more.'}]});
let checks=0;
for(const answer of ['yes','no']){
   // The ranker reads "I just told you" at the ZIP question as the owner's choice "general" (prod's misread).
   const ai=async(_s,_u,_m,request)=>{
      if(request?.task==='rank_reply')return JSON.stringify({option:/told you/.test(request.input)&&request.options.includes('choice:general')?'choice:general':'answers'});
      return JSON.stringify({flowName:'None',parameters:{}});
   };
   const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,place,ticket]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
   let session=engine.initSession('synthetic',crypto.randomUUID(),'en');
   const say=async(content,start)=>{session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start}:{})},session)));return session.response||'';};
   assert.match(await say('start',{flow:'ticket',arguments:{kind:'address'}}),/ZIP/i);
   const misread=await say('I just told you');
   const asked=/CHANGE the request/.test(misread)?misread:await say('90201');
   assert.match(asked,/CHANGE the request to general\?/,'the pending change is asked, not held behind the sub-question: '+asked);
   const after=await say(answer);
   const id=session.cargo.formTasks?.ticket;
   if(answer==='no'){
      assert.match(after,/street|ZIP/i,'back to the address: '+after);
      assert.equal(session.cargo.forms[id].values.kind,'address');
      if(!/street/i.test(after))assert.match(await say('90201'),/street/i,'the ZIP is taken');
   }else{
      assert.match(after,/Tell me more/,'the changed request goes on: '+after);
      assert.equal(session.cargo.forms[id].values.kind,'general');
   }
   checks++;
}
console.log(`Sub-form pending proposal: all checks passed (${checks})`);

// `revise: 'dispatch'`: the sub-form's ranker is not offered the owner's accepted choice; a change is a new request.
{
   const revisable=defineForm({id:'ticket2',name:'Ticket2',version:'1',description:'A request',contract:{summary:'File the request'},parameters:[{name:'kind',type:'string'}],inputs:[
      {name:'kind',label:'kind',profile:kind,revise:'dispatch',question:'What kind?',proposal:{question:'CHANGE the request to general?',origins:['answer'],when:{kind:'general'}}},
      {name:'address',form:'place',when:{kind:'address'}},{name:'note',label:'note',profile:{kind:'choice',choices:[{key:'done',words:['done']}]},question:'Tell me more.'}]});
   let offered=null;
   const ai=async(_s,_u,_m,request)=>{if(request?.task==='rank_reply'){offered=request.options;return JSON.stringify({option:'answers'});}return JSON.stringify({flowName:'None',parameters:{}});};
   const engine=new WorkflowEngine(quiet,ai,linkFormSchemas([...FLOWS,place,revisable]),[],STANDARD_FUNCTIONS,{},false,'en');engine.disableCommands();
   let session=engine.initSession('synthetic',crypto.randomUUID(),'en');
   const say=async(content,start)=>{session=JSON.parse(JSON.stringify(await engine.updateActivity({role:'user',content,...(start?{start}:{})},session)));return session.response||'';};
   await say('start',{flow:'ticket2',arguments:{kind:'address'}});
   await say('I just told you');
   assert.ok(offered&&!offered.includes('choice:general'),'the owner choice is not offered: '+offered);
   assert.doesNotMatch(await say('general'),/CHANGE the request/,'its words do not change it from the sub-question');
   assert.match(await say('90201'),/street/i);
}
console.log('Sub-form revise dispatch: passed');

