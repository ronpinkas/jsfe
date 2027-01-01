import {inheritFlowDeclaration} from './declaration-capture.js';
import {CONTEXTUAL_RESPONSES_REQUIREMENT,hasFormResponse,validateContextualResponseStep,contextualResponseRuntimeSteps} from '../helpers/contextual-response.js';
/** Build-time contracts for conversational flows. Transport operations remain registered tools. */
import {INPUT_PROPOSALS_REQUIREMENT,hasInputProposals,proposalRuntimeSteps} from './proposal-runtime.js';
import {ACTION_TOOLS} from './action-tools.js';
import {normalizeHostRequirements} from '../host/capabilities.js';
import {validateActionProjection,actionProjectionExpression} from './action-projection.js';
import { formFlow, FIELD_PRESETS, confirmationFirmness } from './flows.js';
import { resolveFormInputs } from '../helpers/form-state.js';

const ROLES = new Set(['provider','performer','collector','gate','router','worker']);
const EFFECTS = new Set(['read','send','write','charge','cancel','handoff']);
const value = v => ({type:Array.isArray(v)?'array':v!==null&&typeof v==='object'?'object':typeof v,value:v});
const fail = (id, message) => { throw new Error(`Flow contract ${id}: ${message}`); };
const stepList = steps => (steps || []).flatMap(step => [step,...stepList(Object.values(step.branches || {})),...(step.onFail ? stepList([step.onFail]) : [])]);

export function providerQuestions(provides) {
   return [...(provides.facts || []),...(provides.sets || [])].filter(f => (f.phrases ?? f.words ?? f.asks ?? []).length)
      .map(f => ({key:f.key,phrases:f.phrases ?? f.words ?? f.asks}));
}
export function providerParameter(provides) {
   const entries=[...(provides.facts || []).filter(f=>f.description || f.gloss || f.asks?.length),...(provides.sets || [])];
   return {name:'asked',type:'string',enum:entries.map(f=>f.key),description:entries.map(f=>`${f.key}: ${f.description || f.gloss || (f.asks || []).join('; ') || f.label || f.key}`).join('. ')};
}
/** Link declarative sub-forms before runtime so any descendant field can receive an early answer. */
export function linkFormSchemas(flows,{externalFlows=[]}={}) {
   // A flow set's shared entries (library: functions | data) are not flows; they pass through unchanged.
   const shared=flows.filter(flow=>flow&&flow.library!==undefined);
   if(shared.length)return [...linkFormSchemas(flows.filter(flow=>!(flow&&flow.library!==undefined)),{externalFlows}),...shared];
   const registry=new Map([...externalFlows,...flows].map(flow=>[flow.id,flow])),memo=new Map();
   const inputsFor=(id,active=new Set())=>{
      if(memo.has(id))return memo.get(id);
      if(active.has(id))fail(id,'recursive sub-form definitions need an explicit repeated-group protocol');
      const flow=registry.get(id);if(!flow||flow.metadata?.formProtocol!==2)return null;
      active=new Set(active);active.add(id);
      const inputs=flow.variables.inputs.value.map(input=>{
         if(!input.form)return input;
         const target=registry.get(input.form);if(!target)fail(id,`unknown sub-form or worker ${input.form}`);
         const child=inputsFor(input.form,active);
         return child?{...input,schema:{definition:target.id,version:target.version,inputs:child,provides:target.variables?.provides?.value || null,questions:target.variables?.questions?.value || [],on_exhausted:target.variables?.form_on_exhausted?.value || null}}:input;
      });
      resolveFormInputs(inputs,FIELD_PRESETS);
      memo.set(id,inputs);return inputs;
   };
   const leafSchema=input=>{
      if(input.schema)return objectSchema(input.schema.inputs);
      if(input.profile?.kind==='choice'&&!input.profile.accept_other&&!input.choices_from)return {type:'string',enum:(input.profile.choices||[]).map(c=>c.key),description:input.response?.description || input.description || input.label || input.name};
      return {type:'string',description:input.response?.description || input.description || input.label || input.name};
   };
   const objectSchema=inputs=>{
      const fields=inputs.flatMap(input=>input.any_of || [input]).filter(input=>input.schema || input.profile);
      return {type:'object',additionalProperties:false,required:fields.map(i=>i.name),properties:Object.fromEntries(fields.map(input=>[input.name,{anyOf:[leafSchema(input),{type:'null'}]}]))};
   };
   return flows.map(flow=>{
      const inputs=inputsFor(flow.id);if(!inputs)return flow;
      const parameters=[...(flow.parameters || [])];
      if(flow.primary)for(const input of inputs.flatMap(input=>input.any_of || [input])){
         if(parameters.some(p=>p.name===input.name)||!input.profile&&!input.schema)continue;
         // A closed choice whose options the form computes while it runs (choices_from) has none to name before it is asked.
         if(input.choices_from&&input.profile?.kind==='choice'&&!input.profile.accept_other)continue;
         parameters.push(input.schema?{name:input.name,type:'object',jsonSchema:objectSchema(input.schema.inputs),description:input.response?.description || input.description || input.label || input.name}
            :{name:input.name,type:'string',...(input.profile.kind==='choice'&&!input.profile.accept_other?{enum:input.profile.choices.map(c=>c.key)}:{}),description:input.response?.description || input.description || input.label || input.name});
      }
      const linked={...flow,parameters,variables:{...flow.variables,inputs:{...flow.variables.inputs,value:inputs}}};
      // Descendant schemas are linked after declaration; propagate their runtime requirement to the root entry.
      return inheritFlowDeclaration(flow,flow.variables?.contract ? declared(linked,flow.variables.contract.value) : {...linked,steps:proposalRuntimeSteps(flow.id,linked.steps,hasInputProposals(inputs)?[INPUT_PROPOSALS_REQUIREMENT]:[])});
   });
}
function declared(flow, contract) {
   if (!ROLES.has(contract.role)) fail(flow.id,'unknown role');
   if (!contract.summary) fail(flow.id,'summary is required');
   // Native declarations opt in explicitly; loading legacy flow JSON never changes its steps.
   const replacementDefaults=step=>({...step,
      ...(step.type==='FLOW'&&step.callType==='replace'?{initializeDefaults:step.initializeDefaults ?? true}:{}),
      ...(step.branches?{branches:Object.fromEntries(Object.entries(step.branches).map(([key,branch])=>[key,replacementDefaults(branch)]))}:{}),
      ...(step.onFail?{onFail:replacementDefaults(step.onFail)}:{})});
   const contextual=stepList(flow.steps).filter(step=>step.type==='DISPATCH').map(step=>validateContextualResponseStep(step,flow)).some(Boolean);
   const requirements=[...normalizeHostRequirements(contract.requires,flow.id),...(hasInputProposals(flow.variables?.inputs?.value)?[INPUT_PROPOSALS_REQUIREMENT]:[]),...(contextual || hasFormResponse(flow.variables?.inputs?.value)?[CONTEXTUAL_RESPONSES_REQUIREMENT]:[])];
   const metadata={version:1,...contract,parametersFrom:'parameters'};
   if(requirements.length || contract.requires!==undefined)Object.defineProperty(metadata,'requires',{
      value:normalizeHostRequirements(requirements,flow.id),enumerable:true,writable:false,configurable:false,
   });
   const guardedSteps=flow.steps.map(replacementDefaults);
   // Linking a form may declare it again. Rebuild an existing protocol-only prefix once.
   const rebuiltGuards=[...(requirements.includes(CONTEXTUAL_RESPONSES_REQUIREMENT)?['contextualResponseProtocol() === 1']:[]),...(requirements.includes(INPUT_PROPOSALS_REQUIREMENT)?['formProposalProtocol() === 1']:[])];
   if(requirements.includes(CONTEXTUAL_RESPONSES_REQUIREMENT))while(guardedSteps[0]?.type==='SET'&&guardedSteps[0]?.requireTrue===true&&rebuiltGuards.includes(guardedSteps[0]?.value))guardedSteps.shift();
   return {...flow,steps:contextualResponseRuntimeSteps(flow.id,proposalRuntimeSteps(flow.id,guardedSteps,requirements),requirements),variables:{...flow.variables,contract:value(metadata)}};
}
export function defineWorker({contract,...flow}) {
   return declared({scope:'isolated',version:'1.0.0',...flow},contract);
}
// Lower declarative gate arguments to a SET expression; FLOW arguments remain paths only.
function gateArgumentExpression(value) {
   if(typeof value==='string') {
      const expression=/^\{\{([\s\S]+)\}\}$/.exec(value);
      if(expression)return '('+expression[1]+')';
      if(value.includes('{{'))throw new Error('Provider gate argument templates must be whole expressions');
      return JSON.stringify(value);
   }
   if(Array.isArray(value))return '['+value.map(gateArgumentExpression).join(',')+']';
   if(value&&typeof value==='object')return '{'+Object.entries(value).map(([key,entry])=>{
      if(['__proto__','prototype','constructor'].includes(key))throw new Error('Provider gate argument uses an unsafe key');
      return JSON.stringify(key)+':'+gateArgumentExpression(entry);
   }).join(',')+'}';
   return JSON.stringify(value);
}
export function defineProvider({provides,contract,parameters=[],variables={},steps,before=[],gateParameters,...flow}) {
   const asked=providerParameter(provides);
   if(provides.default!==undefined&&![...(provides.facts || []),...(provides.sets || [])].some(entry=>entry.key===provides.default))fail(flow.id,'provider default must name a declared fact or set');
   return declared({scope:'isolated',version:'1.0.0',primary:true,...flow,
      parameters:[...parameters,asked],variables:{...variables,...(gateParameters!==undefined?{provider_gate_arguments:value(null)}:{}),asked:value(''),provides:value(provides)},
      steps:steps || [...before,...(provides.default!==undefined?[{id:`${flow.id}_default`,type:'SET',variable:'asked',value:`asked || ${JSON.stringify(provides.default)}`}]:[]),
         ...(gateParameters!==undefined?[{id:`${flow.id}_gate_arguments`,type:'SET',variable:'provider_gate_arguments',value:gateArgumentExpression(gateParameters)}]:[]),
         {id:`${flow.id}_provide`,type:'FLOW',value:'provide-data',callType:'call',parameters:{provides:'{{provides}}',asked:'{{asked}}',reply:'{{userInput}}',...(gateParameters!==undefined?{gate_params:'{{provider_gate_arguments}}'}:{})}}]},
      {role:'provider',...contract,catalog:'provides'});
}
export function defineForm({contract,provides,...spec}) {
   const flow=formFlow({...spec,confirm_soft:confirmationFirmness([])==='soft',...(provides?{extraVars:{...spec.extraVars,provides,questions:providerQuestions(provides)}}:{})});
   return declared(flow,{role:'collector',...contract,form:{inputs:'inputs'},...(provides?{catalog:'provides'}:{})});
}
export function definePerformer({performs,contract,prepare,present,project=[],provides,...spec}) {
   validateActionProjection(project,spec.id);
   if(!Array.isArray(performs)||!performs.length||!prepare||!present)fail(spec.id,'performer needs actions, request preparation and outcome presentation');
   const confirm=spec.confirm || (performs.length===1&&performs[0].confirm?.question ? performs[0].confirm : null);
   if(performs.some(action=>action.confirm?.exact)&&!confirm)fail(spec.id,'exact action needs a declared form confirmation');
   const set=(id,variable,expression)=>({id:`${spec.id}_${id}`,type:'SET',variable,value:expression});
   const call=(id,target,parameters)=>({id:`${spec.id}_${id}`,type:'FLOW',value:target,callType:'call',parameters});
   const when=(id,condition,step)=>({id:`${spec.id}_${id}`,type:'CASE',branches:{[`condition: ${condition}`]:step,default:set(`${id}_skip`,'noop','true')}});
   const prepareSteps=[
      set('request_reset','noop','(cargo.actionRequest = null, true)'),
      call('prepare',prepare,{form:'{{form_instance}}'}),
      set('request','pf_request','cargo.actionRequest'),
      set('select','pf_action','selectFormAction(cargo, form_instance, performs)'),
      when('bad_request',"!(pf_action === null || pf_action && typeof pf_action === 'object' && pf_action.action) || pf_action !== null && (!pf_request || typeof pf_request !== 'object')",
         {id:`${spec.id}_prepare_failed`,type:'FLOW',value:'give-up',callType:'reboot',recovery:{version:1,mode:'none',reason:'performer_request_invalid'},parameters:{context:'{{exit_context}}',context_es:'{{exit_context_es}}'}}),
      set('proposal','pf_record',"pf_action ? prepareFormAction(cargo, form_instance, pf_action, pf_request) : null"),
      // the action's declared label names it at a firm confirmation ('Exact confirmation is required for <label>.'; owner 2026-12-21)
      set('action_name','form_confirmation',"Object.assign({}, form_confirmation, pf_action && pf_action.label ? {action:pf_action.label, action_es:pf_action.label_es || pf_action.label} : {})"),
   ];
   const flow=formFlow({...spec,confirm,confirm_soft:confirmationFirmness(performs)==='soft',confirmation_condition:"pf_action !== null && pf_action && typeof pf_action === 'object'",
      extraVars:{...spec.extraVars,...(provides?{provides,questions:providerQuestions(provides)}:{}),performs,projection:project,pf_action:null,pf_request:null,pf_record:null,pf_result:null,pf_receipt:null},
      before_confirm:confirm?[...prepareSteps,...(spec.before_confirm || [])]:spec.before_confirm || [],
      after:[...(confirm?[]:prepareSteps),
         when('perform','pf_action && typeof pf_action === \'object\'',call('execute','perform-action',{form:'{{form_instance}}',action:'{{pf_action}}',request:'{{pf_request}}',defer_receipt:true})),
         when('no_action','pf_action === null',set('not_applicable','noop',"(cargo.actionResult = {status:'not_applicable'}, cargo.actionReceipt=null, true)")),
         set('result','pf_result','cargo.actionResult'),
         set('receipt','pf_receipt','cargo.actionReceipt'),
         {...set('project','pf_projected',actionProjectionExpression(project,{form:'form_instance',formSnapshot:'cargo.forms[form_instance]',request:'pf_request',result:'pf_result',key:"pf_record ? (pf_record.durableKey || pf_record.key) : ''"})),requireTrue:true},
         {...set('receipt_applied','noop','pf_receipt ? consumeActionReceipt(cargo,pf_receipt) : true'),requireTrue:true},
         call('present',present,{form:'{{form_instance}}',request:'{{pf_request}}',result:'{{pf_result}}'}),
         ...(spec.after || [])]});
   return declared(flow,{role:'performer',...contract,requires:['guardedActions',...normalizeHostRequirements(contract?.requires,spec.id)],actions:'performs',form:{inputs:'inputs'},prepares:prepare,presents:present,projects:'projection',...(provides?{catalog:'provides'}:{})});
}

/** A registered tool gets one generated adapter with explicit args; no dynamic tool-name interpreter is needed. */
export function operationWorkers(tools) {
   const workers=tools.map(tool=> {
      const schema=tool.schema || tool.parameters || tool;
      const names=Array.isArray(schema)?schema.map(p=>p.name):Object.keys(schema?.properties || schema || {}).filter(name => schema?.properties || schema[name] && typeof schema[name] === 'object' && !Array.isArray(schema[name]));
      const id=`operation:${tool.id}`;
      return defineWorker({id,name:`Operation ${tool.id}`,description:`Execute registered tool ${tool.id}; return its transport outcome.`,
         parameters:[{name:'request',type:'object',description:'Explicit tool arguments'}],variables:{request:value({}),operation_result:value(null)},
         contract:{role:'worker',summary:`Transport adapter for ${tool.id}`,tools:[tool.id],result:{path:'cargo.operationResult',type:'object'}},
         steps:[{id:`${id}_call`,type:'CALL-TOOL',tool:tool.id,variable:'operation_result',args:Object.fromEntries(names.map(name=>[name,`{{request.${name}}}`])),
            onFail:{id:`${id}_fail`,type:'FLOW',value:'operation-failed',callType:'replace',parameters:{error:'{{operation_result}}'}}},
            {id:`${id}_result`,type:'SET',variable:'noop',value:"(cargo.operationResult = { transport: 'ok', value: operation_result }, true)"}]});
   });
   workers.push(defineWorker({id:'operation-failed',name:'OperationFailed',description:'Return an explicit transport failure to the invoking performer or provider.',
      parameters:[{name:'error',type:'string',description:'Transport failure'}],contract:{role:'worker',summary:'Transport failure result',result:{path:'cargo.operationResult',type:'object'}},
      steps:[{id:'operation_failed_result',type:'SET',variable:'noop',value:"(cargo.operationResult = {transport:'failed',error:String(error || '')}, true)"}]}));
   return workers;
}

/**
 * For the authors of a flow set (its build or tests call this; an engine loading a tenant's forms does not): every question whose reply the
 * reply ranker judges says what it expects (`response.description` or `argument_description`), and its form says the `process`.
 */
export function validateReplyGates(flows) {
   const gated=i=>i&&i.profile&&!i.checked_by&&!i.confirmation&&!i.form&&!i.bind&&(i.response||i.profile.kind==='text'||i.profile.accept_other===true||i.profile.spoken_digits==='house_number');
   for (const flow of flows) {
      // a declaration (form.inputs), or a built flow (its inputs variable and metadata.process)
      const list=flow.form?.inputs||(flow.metadata?.formProtocol===2?flow.variables?.inputs?.value:null),process=flow.form?.process||flow.metadata?.process;
      const fields=(Array.isArray(list)?list:[]).flatMap(i=>i.any_of?.map(part=>i.rank_descriptions===true?{...part,rank_descriptions:true}:part)||[i]).map(i=>({...(i.field?FIELD_PRESETS[i.field]:{}),...i}));
      for(const step of stepList(flow.steps)) {
         const p=step.parameters;
         if(step.type==='FLOW' && step.value==='ask-choice' && p?.rank_descriptions===true && Array.isArray(p.choices))
            fields.push({name:step.id,rank_descriptions:true,profile:{choices:p.choices}});
      }
      for(const input of fields) if(input.rank_descriptions===true){
         const meanings=new Map();
         for(const c of input.profile?.choices||[]){
            if(typeof c.description!=='string'||!c.description.trim())fail(flow.id,`input ${input.name} choice ${c.key} needs a description`);
            if(meanings.has(c.key)&&meanings.get(c.key)!==c.description)fail(flow.id,`input ${input.name} has conflicting descriptions for ${c.key}`);
            meanings.set(c.key,c.description);
         }
      }
      if(flow.form?.rank_answers===false) continue;   // it opted out of answer gates
      const asked=fields.filter(gated);
      for (const input of asked) if(!(input.response?.description||input.argument_description)) fail(flow.id,`input ${input.name} needs argument_description: what its question expects, for the reply ranker`);
      if(asked.length&&!process) fail(flow.id,`needs process: what the form does, in a few words, for the reply ranker (${asked.map(i=>i.name).join(', ')})`);
   }
   return true;
}
/** Validate compiled declarations and all static references against the actual combined flow/tool registry. */
export function validateFlowContracts(flows, tools=[], {externalFlows=[],requireAll=true,presets=FIELD_PRESETS}={}) {
   flows=flows.filter(flow=>!(flow&&flow.library!==undefined));   // shared entries are not flows
   const ids=new Set(externalFlows),names=new Set(),toolIds=new Set([...tools,...ACTION_TOOLS].map(t=>t.id));
   for (const flow of flows) {
      if (ids.has(flow.id)) fail(flow.id,'duplicate id');
      if (names.has(flow.name)) fail(flow.id,'duplicate name');
      ids.add(flow.id);names.add(flow.name);
   }
   // `checked_by` keeps an answer from the reply ranker's gate, so the flow it names must rank that answer itself.
   const ranks=node=>!!node&&typeof node==='object'&&(node.type==='DISPATCH'&&node.onResponse==='continue'||Object.values(node).some(ranks));
   const checkers=(node,found=[])=>{if(node&&typeof node==='object'){if(typeof node.checked_by==='string'&&node.profile)found.push(node.checked_by);for(const child of Object.values(node))checkers(child,found);}return found;};
   for (const flow of flows) for (const id of new Set(checkers(flow))) {
      if(!ids.has(id))fail(flow.id,`unknown checked_by flow ${id}`);
      const target=flows.find(f=>f.id===id);
      if(target&&!ranks(target))fail(flow.id,`checked_by flow ${id} never asks the reply ranker (a DISPATCH with onResponse "continue")`);
   }
   const askers=(node,found=[])=>{if(node&&typeof node==='object'){if(typeof node.on_question==='string'&&node.profile&&node.on_question!=='answer')found.push(node.on_question);for(const child of Object.values(node))askers(child,found);}return found;};
   for (const flow of flows) for (const id of new Set(askers(flow))) if(!ids.has(id))fail(flow.id,`unknown on_question flow ${id}`);
   const missing=[];
   for (const flow of flows) {
      const contract=flow.variables?.contract?.value;
      if (!contract) {missing.push(flow.id);continue;}
      if (contract.version!==1 || !ROLES.has(contract.role) || !contract.summary) fail(flow.id,'invalid contract header');
      normalizeHostRequirements(contract.requires,flow.id);
      if(contract.projects)validateActionProjection(flow.variables?.[contract.projects]?.value,flow.id);
      const exhaustion=flow.variables?.form_on_exhausted?.value;
      if(exhaustion&&!ids.has(exhaustion))fail(flow.id,`unknown on_exhausted worker ${exhaustion}`);
      // A thin wrapper inherits the wrapped flow's description when the menu is installed (applyWraps).
      if (flow.primary && !flow.description && !flow.wraps) fail(flow.id,'primary requires trigger description');
      const inputSpecs=contract.inputs || flow.variables?.inputs?.value;
      if (inputSpecs) {
         // Already resolved field specs are valid without their original preset registry.
         const specs=resolveFormInputs(inputSpecs,presets), fieldNames=new Set(specs.flatMap(i=>[i.name,...(i.any_of || []).map(m=>m.name)]));
         const graph=new Map();
         for (const spec of specs.flatMap(i=>[i,...(i.any_of || [])])) {
            const deps=[...(spec.reset_on || []),...(spec.depends_on || []),...Object.keys({...spec.when,...spec.required_when}).filter(k=>!k.startsWith('cargo.')&&!k.startsWith('form.'))];
            for (const name of deps) if(!name.startsWith('cargo.')&&!name.startsWith('form.')&&!fieldNames.has(name)) fail(flow.id,`unknown dependency ${name}`);
            for(const name of [...Object.keys(spec.proposal?.when || {}),...(spec.proposal?.unless || [])])if(!name.startsWith('cargo.')&&!name.startsWith('form.')&&!fieldNames.has(name))fail(flow.id,`unknown proposal condition ${name}`);
            graph.set(spec.name,deps);
            for (const key of ['form','validator','prepare','refresh','after','answer_precheck','answer_validator','on_exhausted']) if(spec[key]&&!ids.has(spec[key])) fail(flow.id,`unknown ${key} worker ${spec[key]}`);
            for(const reference of [spec.proposal?.prepare,spec.proposal?.on_declined,...(spec.proposal?.interrupts || []).map(event=>event.flow)])if(reference&&!ids.has(reference))fail(flow.id,`unknown proposal worker ${reference}`);
         }
         const visited=new Set(),active=new Set();
         const visit=name=>{if(active.has(name)) fail(flow.id,`cyclic input dependency ${name}`);if(visited.has(name))return;active.add(name);for(const dep of graph.get(name)||[])visit(dep);active.delete(name);visited.add(name);};
         for(const name of graph.keys())visit(name);
      }
      const provides=contract.provides || (contract.catalog ? flow.variables?.[contract.catalog]?.value : null);
      if(contract.role==='provider'&&!provides)fail(flow.id,'provider needs a catalog');
      if (provides) {
         if (!Array.isArray(provides.facts)||!provides.facts.length) fail(flow.id,'provider needs facts');
         const keys=new Set();
         for(const fact of provides.facts){if(!fact.key||keys.has(fact.key))fail(flow.id,'invalid or duplicate fact key');keys.add(fact.key);if(!fact.path&&!fact.flow)fail(flow.id,`fact ${fact.key} needs a source path or worker`);if(fact.flow&&!ids.has(fact.flow))fail(flow.id,`unknown fact worker ${fact.flow}`);}
         for(const set of provides.sets||[]){if(!set.key||keys.has(set.key))fail(flow.id,'invalid or duplicate fact set');for(const key of set.facts||[])if(!keys.has(key))fail(flow.id,`unknown fact ${key}`);keys.add(set.key);}
         if(provides.facts.some(f=>!f.public)&&(!provides.gate?.flow||![].concat(provides.gate.verified||[]).filter(Boolean).length))fail(flow.id,'private provider needs an explicit gate and verification condition');
         for(const reference of [provides.gate?.flow,provides.source?.flow])if(reference&&!ids.has(reference))fail(flow.id,`unknown provider worker ${reference}`);
         const menu=provides.menu;
         if(provides.about!==undefined&&(typeof provides.about!=='string'||!provides.about.trim()||menu&&menu.rank_descriptions!==true))fail(flow.id,'provides.about names the class of questions answered here, with rank_descriptions: true');
         if(provides.exits!==undefined){
            if(!provides.about||typeof provides.exits!=='object')fail(flow.id,'provides.exits needs provides.about');
            for(const [name,exit] of Object.entries(provides.exits)){
               if(!['unknown','unrelated','not_understood'].includes(name))fail(flow.id,`unknown reply class ${name}`);
               if(exit.repeat!==undefined&&exit.repeat!==true&&!(Number.isInteger(exit.repeat)&&exit.repeat>=0))fail(flow.id,`exit ${name}: repeat is a count, or true for always`);
               if(exit.flow!==undefined&&(name!=='unknown'||!ids.has(exit.flow)))fail(flow.id,`exit ${name}: unknown worker ${exit.flow}`);
            }
         }
         if(menu?.rank_question_from!==undefined && (!provides.source?.result || typeof menu.rank_question_from!=='string' || !/^[a-zA-Z_]\w*(?:\.[a-zA-Z_]\w*)*$/.test(menu.rank_question_from)))fail(flow.id,'rank_question_from needs a field in the provider source');
         if(menu?.rank_descriptions===true){
            for(const c of [...provides.facts,...(provides.sets||[]),...(menu.choices||[]),...(menu.done?[menu.done]:[])])
               if(typeof c.description!=='string'||!c.description.trim())fail(flow.id,`provider menu choice ${c.key||'done'} needs a description`);
         }
         // a FLOW to a name that does not exist is skipped silently at run time, so a menu choice's target is checked here
         for(const choice of provides.menu?.choices || []){
            if(choice?.flow&&!ids.has(choice.flow))fail(flow.id,`unknown menu worker ${choice.flow}`);
            if(choice?.read_arguments!==undefined&&(typeof choice.read_arguments!=='boolean'||!choice.flow))fail(flow.id,`menu choice ${choice.key}: read_arguments is true or false, on a choice with a flow`);
         }
      }
      for (const action of contract.performs || flow.variables?.[contract.actions]?.value || []) {
         if(action.retry?.unknown&&!(action.effect==='send'&&action.retry.unknown==='explicit'))fail(flow.id,'unknown effects may be explicitly repeated only for declared send actions');
         if(!action.action||!EFFECTS.has(action.effect))fail(flow.id,'action needs a name and effect');
         if(!action.tool&&!action.flow)fail(flow.id,`action ${action.action} needs a tool or execution worker`);
         if(action.tool&&!toolIds.has(action.tool))fail(flow.id,`unknown action tool ${action.tool}`);
         if(action.flow&&!ids.has(action.flow))fail(flow.id,`unknown action worker ${action.flow}`);
         if(!action.outcomes||!Object.keys(action.outcomes).length)fail(flow.id,`action ${action.action} needs outcomes`);
         if((action.effect==='charge'||action.effect==='cancel'||action.reversible===false)&&action.confirm?.exact!==true)fail(flow.id,`action ${action.action} needs exact confirmation`);
      }
      for(const tool of contract.tools || [])if(!toolIds.has(tool))fail(flow.id,`unknown tool ${tool}`);
      for(const step of stepList(flow.steps)) {
         if(step.type==='DISPATCH')validateContextualResponseStep(step,flow);
         if(step.type==='FLOW'||step.type==='CALL-TOOL'){
            const inspect=value=>{
               if(typeof value==='string')for(const match of value.matchAll(/\{\{(.*?)\}\}/g)){
                  if(!/^[\w$]+(?:\.[\w$]+)*$/.test(match[1].trim()))fail(flow.id,`step ${step.id} arguments support dotted paths, not expressions`);
               } else if(value&&typeof value==='object')Object.values(value).forEach(inspect);
            };
            inspect(step.parameters || step.args);
         }

         if(step.type==='FLOW'&&typeof step.value==='string'&&!step.value.includes('{{')&&!ids.has(step.value))fail(flow.id,`unknown flow ${step.value}`);
         if(step.type==='CALL-TOOL'&&(!toolIds.has(step.tool)||!step.onFail))fail(flow.id,`tool call ${step.id} needs a registered tool and onFail`);
         if(step.type==='SAY-GET'&&contract.role!=='collector')fail(flow.id,'input collection must use a collector');
      }
   }
   if(requireAll&&missing.length)throw new Error(`Missing flow contracts: ${missing.join(', ')}`);
   return {total:flows.length,declared:flows.length-missing.length,missing};
}
