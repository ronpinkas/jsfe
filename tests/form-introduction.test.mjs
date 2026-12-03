// A form's introduction: said once before the first question, and carried by the card's view so a client shows it on the card.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, projectForm, parseFormSubmission, formSubmissionReaders} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

const EN='Thanks for your interest.',ES='Gracias por su interés.';
const demo=(form={})=>({declarationVersion:2,id:'demo',primary:true,description:'Demo',form:{introduction:EN,introduction_es:ES,inputs:[
  {name:'name',label:'Name',profile:{kind:'text'},question:'Your name?',question_es:'¿Su nombre?'},
  {name:'contact',any_of:[{name:'phone',field:'phone'},{name:'email',field:'email'}],question:'Phone or email?'}
],after:[{id:'say',type:'SAY',value:'Submitted.'}],...form}});
const quiet={info(){},warn(){},debug(){},error(){}};
let checks=0;const check=(x,m)=>{assert(x,m);checks++;};
async function journey(flow=demo(),language='en',parameters={}){
  const engine=new WorkflowEngine(quiet,async()=>'{"option":"answers","flowName":"None","parameters":{}}',[...FLOWS,structuredClone(flow)],[],STANDARD_FUNCTIONS,{},false,language);
  engine.disableCommands();
  let session=engine.initSession('test','forms',language);session.cargo.voice=false;
  const turn=async(content,start)=>{session=await engine.updateActivity({role:'user',content,...(start?{start:{flow:'demo',parameters}}:{})},session);return session.response||'';};
  const card=async values=>{const names=['readFormAnswer','enrichFormMatches','formSubmissionText'],old=names.map(n=>engine.APPROVED_FUNCTIONS[n]);
    const prompt='JSFE_FORM_V1:'+JSON.stringify({form:projectForm(session).form,values});
    Object.assign(engine.APPROVED_FUNCTIONS,formSubmissionReaders({...parseFormSubmission(prompt,projectForm(session)),prompt},()=>engine.getSessionContext()));
    try{return await turn(prompt);}finally{names.forEach((n,i)=>{engine.APPROVED_FUNCTIONS[n]=old[i];});}};
  const opening=await turn('begin',true);
  return {opening,turn,card,view:()=>projectForm(session)};
}
const count=(text,part)=>text.split(part).length-1;

{ const j=await journey();
  check(count(j.opening,EN)===1&&j.opening.indexOf(EN)<j.opening.indexOf('Your name?'),'said once, before the first question: '+j.opening);
  check(j.view().introduction===EN&&j.view().question==='Your name?','the view carries it and the question it stands for');
  const r=await j.card({name:'Ann Lee',phone:'12'});
  check(!r.includes(EN),'never said again: '+r);
  check(j.view().introduction===EN&&j.view().question===undefined,'a redrawn card keeps it, and a refusal is not a plain question');
  const done=await j.card({phone:'2135550111'});
  check(/Submitted\./.test(done)&&j.view()===null,'and the form completes: '+done);
}
{ const j=await journey();
  const next=await j.turn('Ann Lee');
  check(!next.includes(EN)&&/Phone or email/.test(next),'typed answers go on without it: '+next);
}
{ const j=await journey(demo(),'es');
  check(j.opening.includes(ES)&&!j.opening.includes(EN)&&j.view().introduction===ES&&j.view().question==='¿Su nombre?','in Spanish: '+j.opening);
}
{ const j=await journey(demo({introduction_es:undefined}),'es');
  check(j.opening.includes(EN)&&j.view().introduction===EN,'without a translation, as written');
}
{ const flow=demo();delete flow.form.introduction;delete flow.form.introduction_es;
  const j=await journey(flow);
  check(!('introduction' in j.view())&&!('question' in j.view()),'a form without one has the same view as before');
}
{ const j=await journey(demo({confirm:{question:'Name {{cargo.forms[form_instance].values.name}}. Right?'}}));
  await j.card({name:'Ann Lee',phone:'2135550111'});
  const r=await j.turn('no, my name is Bea Ray');
  check(!r.includes(EN),'a form that runs again after a change does not repeat it: '+r);
}
for(const form of [{introduction:'Hi {{name}}'},{introduction:7},{introduction:undefined,introduction_es:ES}])
  {await assert.rejects(journey(demo(form)),/introduction/);checks++;}
console.log(`form-introduction: ${checks} checks passed`);
