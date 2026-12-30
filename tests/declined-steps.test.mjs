// A version 2 form's `declined` steps run on NO with no companion flow to author (owner 2026-12-30; the form used to fail to
// load: "unknown flow <id>-declined"). A set that has that flow keeps its own.
import assert from 'node:assert/strict';
import {compileFlowDeclarations} from '../dist/forms/declarations.js';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const form=declined=>({declarationVersion:2,id:'take-note',name:'TakeNote',version:'1.0.0',primary:true,description:'Take a note',form:{inputs:[{name:'note',label:'note',profile:{kind:'text'},question:'What is the note?'}],
  confirm:{question:'Save it?',question_es:'¿La guardo?'},...(declined?{declined}:{}),after:[{id:'saved',type:'SAY',value:'Saved.'}]}});
const say=[{id:'not_saved',type:'SAY',value:'Not saved.',value_es:'No la guardé.'}];
const run=async(flows,turns,language='en')=>{const e=new WorkflowEngine({info(){},debug(){},warn(){},error(){}},async(s,u,m,q)=>q?.task==='rank_reply'?'{"option":"answers"}':'{"flowName":"None"}',flows,[],{...STANDARD_FUNCTIONS},{},false,'en');
  e.disableCommands();let session=e.initSession('t',crypto.randomUUID(),language),first=true;
  for(const content of turns){session=JSON.parse(JSON.stringify(await e.updateActivity({role:'user',content,...(first?{start:{flow:'take-note'}}:{})},session)));first=false;}
  return String(session.response||'').trim();};
assert.equal(await run([...FLOWS,form(say)],['note','buy milk','no']),'Not saved.');
assert.equal(await run([...FLOWS,form(say)],['nota','leche','no'],'es'),'No la guardé.');
assert.match(await run([...FLOWS,form(say)],['note','buy milk','yes']),/^Saved\./);
const ids=flows=>compileFlowDeclarations(flows).map(f=>f.id).filter(id=>id.endsWith('take-note-declined'));
assert.deepEqual(ids([...FLOWS,form(say)]),['take-note-declined']);
assert.deepEqual(ids([...FLOWS,form()]),[],'no steps, no worker');
const own={declarationVersion:2,id:'take-note-declined',name:'TakeNoteDeclined',version:'1.0.0',description:'Own reply',parameters:[{name:'form_instance',type:'string',internal:true,description:'The form'}],contract:{role:'worker',summary:'Own reply'},steps:[{id:'own_reply',type:'SAY',value:'My own words.'}]};
assert.equal(await run([...FLOWS,form(say),own],['note','buy milk','no']),'My own words.','the set\'s own flow wins');
console.log('Declined steps of a version 2 form: all 7 checks passed');
