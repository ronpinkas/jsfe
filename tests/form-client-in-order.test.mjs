// A card that answers the asked field answers its other fields in order: none is acknowledged, as when each is asked in turn
// (owner 2026-12-02). A typed out-of-order answer, a correction and a rejection are said as before.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, projectForm, parseFormSubmission, formSubmissionReaders} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

const root={declarationVersion:2,id:'demo',primary:true,description:'Demo',form:{inputs:[
  {name:'name',label:'Name',profile:{kind:'text'},question:'Your name?'},
  {name:'contact',any_of:[{name:'phone',field:'phone'},{name:'email',field:'email'}],question:'Phone or email?'},
  {name:'time',label:'Time',profile:{kind:'choice',choices:[{key:'am',label:'Morning',phrases:['morning']},{key:'pm',label:'Evening',phrases:['evening']}]},question:'What time?'},
  {name:'notes',label:'Notes',profile:{kind:'text'},question:'Notes?',declinable:true}
],after:[{id:'done',type:'SET',variable:'noop',value:'(cargo.completed=Number(cargo.completed || 0)+1,true)'},{id:'say',type:'SAY',value:'Submitted.'}]}};
const quiet={info(){},warn(){},debug(){},error(){}};
const ACK=/Got it|Thank you, I already|I noted/;
let checks=0;const check=(x,m)=>{assert(x,m);checks++;};
async function journey(){
  const engine=new WorkflowEngine(quiet,async()=>'{"option":"answers","flowName":"None","parameters":{}}',[...FLOWS,structuredClone(root)],[],STANDARD_FUNCTIONS,{},false,'en');
  engine.disableCommands();
  let session=engine.initSession('test','forms','en');session.cargo.voice=false;
  const turn=async(content,start)=>{session=await engine.updateActivity({role:'user',content,...(start?{start:{flow:'demo'}}:{})},session);return session.response||'';};
  const card=async values=>{const names=['readFormAnswer','enrichFormMatches','formSubmissionText'],old=names.map(n=>engine.APPROVED_FUNCTIONS[n]);
    const prompt='JSFE_FORM_V1:'+JSON.stringify({form:projectForm(session).form,values});
    const submission={...parseFormSubmission(prompt,projectForm(session)),prompt};
    Object.assign(engine.APPROVED_FUNCTIONS,formSubmissionReaders(submission,()=>engine.getSessionContext()));
    try{return await turn(prompt);}finally{names.forEach((n,i)=>{engine.APPROVED_FUNCTIONS[n]=old[i];});}};
  await turn('begin',true);
  const form=projectForm(session).form;
  return {turn,card,values:()=>session.cargo.forms[form]?.values,completed:()=>session.cargo.completed};
}

{ const j=await journey();
  const r=await j.card({name:'Ann Lee',email:'ann@example.com',time:'pm',notes:'Ring twice'});
  check(j.completed()===1,'the whole card completes the form: '+r);
  check(!ACK.test(r)&&/Submitted\./.test(r),'and acknowledges no field: '+r);
}
{ const j=await journey();
  const r=await j.card({name:'Ann Lee',phone:'12',time:'pm',notes:'Ring twice'});
  check(!ACK.test(r)&&/phone/i.test(r),'a rejected field is still said, the rest stay unsaid: '+r);
  check(j.values().time==='pm'&&j.values().phone===undefined,'only the valid fields are stored');
  const again=await j.card({name:'Ann Lee',email:'ann@example.com',time:'am',notes:'Ring twice'});
  check(/noted your Time/.test(again)&&!/Got it/.test(again),'a value changed on the next card is a correction, acknowledged: '+again);
  check(j.completed()===1,'and the form completes');
}
{ const j=await journey();
  const r=await j.card({time:'pm'});
  check(/Got it, your Time/.test(r)&&/name/i.test(r),'a card that skips the asked field is out of order, acknowledged: '+r);
}
{ const j=await journey();
  const r=await j.turn('my email is ann@example.com');
  check(/Got it, your email/.test(r),'a typed out-of-order answer is acknowledged: '+r);
}
console.log(`form-client-in-order: ${checks} checks passed`);
