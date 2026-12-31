import assert from 'node:assert/strict';
import {FLOWS, projectForm, projectChoices, offeredReplies, formFlow} from '../dist/forms/index.js';
import {readInputProfile} from '../dist/helpers/match-inputs.js';
import {formInputSpec} from '../dist/helpers/form-conversation.js';

const choices = [
  {key:'due', label:'pay the amount due now, $72 (lo pendiente)', phrases:['due','pendiente'], description:'Current bill', form_client:{label:'Amount due', label_es:'Lo pendiente'}},
  {key:'other', label:'asks about a bank account', phrases:['bank','banco'], form_client:false},
  {key:'link', label:'send a payment link', phrases:['link','enlace'], form_client:{label:'Payment link', label_es:'Enlace de pago'}}
];
const profile = {kind:'choice', choices};
const legacy = choices.map(({form_client,...choice}) => choice);
const field = {name:'method',label:'Method',profile};
const state = {id:'root', values:{}, specs:[field], data:{}};
const frame = {pendingVariable:'answer',flowId:'ask-choice',variables:{form_context:{form:'root',current:'method'}, choices}};
const session = {cargo:{forms:{root:state}},flowStacks:[[frame]]};
const snapshot = structuredClone(choices);
for (const language of ['en','es']) {
  session.language = language;
  const displayed = projectForm(session).fields[0].choices;
  assert.deepEqual(displayed, [choices[0],choices[2]].map(c => ({key:c.key,label:c.form_client[language==='es'?'label_es':'label']})));
  assert.deepEqual(projectForm(session, undefined, {forSubmission:true}).fields[0].choices,
    [choices[0],choices[2]].map(({key,label})=>({key,label})));
  const buttons = projectChoices(session).options;
  assert.deepEqual(buttons.map(({say,...item})=>item),displayed);
  frame.variables.choices = legacy;
  const previous = projectChoices(session).options;
  const replies = offeredReplies(session);
  frame.variables.choices = choices;
  assert.deepEqual(offeredReplies(session), replies);
  for (const button of buttons) {
    assert.equal(button.say,previous.find(b=>b.key===button.key).say);
    assert.equal(readInputProfile(profile,button.say).value,button.key);
  }
}
assert.deepEqual(choices,snapshot);
assert.equal(readInputProfile(profile,'banco').value,'other');
state.specs = [{...field,choices_from:'methods'}];
state.data.methods = [{key:'test',phrases:['test'],form_client:{label:'Demo',label_es:'Prueba'}}];
assert.deepEqual(projectForm(session).fields[0].choices,[{key:'test',label:'Prueba'}]);
frame.variables.choices = [...choices,{key:'bare',phrases:['word'],form_client:{label:'Word',label_es:'Palabra'}}];
assert.equal(projectChoices(session),null,'a new label alone does not enable buttons');
const steps = FLOWS.flatMap(f => f.steps);
for (const id of ['rc_choices','choice_ranked','provider_reply_ranked','gate_ranked']) {
  const step = steps.find(s => s.id===id);
  const rank = new Function('formInputSpec','cargo','form','input','choices','firm','rc_stay','others','adds','return '+step.value);
  for (const enabled of [false,true]) {
    state.specs = [{...field,rank_descriptions:enabled}];
    const read = options => rank(formInputSpec,session.cargo,state.id,field.name,options,false,false,[],[]);
    assert.deepEqual(read(choices),read(legacy),id);
    if (id==='choice_ranked'||id==='gate_ranked') assert.equal(read(choices)[0].label,enabled ? choices[0].description : choices[0].label,id);
  }
}
for (const bad of [true,{}, {label:'Yes'}, {label:'Yes',label_es:' '}, {label:'Yes',label_es:'Sí',other:true}]) {
  assert.throws(()=>formFlow({id:'broken',inputs:[{...field,profile:{...profile,choices:[{key:'yes',form_client:bad}]}}]}),/form_client choice/);
}
console.log('PASS choice display, button round trips, recognition and ranking isolation');
