import {validateFormResponse} from './contextual-response.js';
import {validateFormProposalPolicy} from './proposal-contract.js';
/** Shared FORM semantics. Pure readers plus explicit mutations of the supplied session container; no host I/O. */
import { readInputProfile, groundAmount } from './match-inputs.js';
import {validateMoneyOptions,sameMoney,statesCents} from './money.js';

const own = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
export function formValuesEqual(a,b) {
   if(Object.is(a,b))return true;
   if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
   const ak=Object.keys(a),bk=Object.keys(b);
   return ak.length===bk.length&&ak.every(k=>own(b,k)&&formValuesEqual(a[k],b[k]));
}
export const hasFormValue = v => v !== undefined && v !== null && v !== '';
/** A `declinable` input answered "there is none" holds an explicit null: answered, with no value (never the same as
 * unanswered, which has no key at all). Only a declinable input can hold it. */
export const formDeclined = (input, values) => input?.declinable === true && own(values, input.name) && values[input.name] === null;
export function formPath(root, path) {
   return String(path || '').split('.').reduce((o, k) => forbidden.has(k) || o === undefined || o === null || !own(o, k) ? undefined : o[k], root);
}

/** Resolve once before the state is used by collection, validation or completion. */
export function resolveFormInputs(inputs, presets = {}) {
   if (!Array.isArray(inputs)) throw new Error('FORM inputs must be an array');
   const names = new Set();
   const resolve = raw => {
      if (!raw || typeof raw !== 'object' || !raw.name || forbidden.has(raw.name)) throw new Error('FORM input needs a safe name');
      if (names.has(raw.name)) throw new Error(`Duplicate FORM input ${raw.name}`);
      names.add(raw.name);
      if (raw.field && !own(presets, raw.field)) throw new Error(`Unknown FORM field preset ${raw.field}`);
      const input = { ...(raw.field ? presets[raw.field] : {}), ...raw };
      if(input.profile?.money!==undefined){if(input.profile.kind!=='amount')throw new Error('FORM money options require amount profile');validateMoneyOptions(input.profile.money);}
      // rank_shape 'choice': the reply ranker asks this choice question as ONE native choice among its options (a list the
      // reply names one item of, such as the products shown), never one yes/no per option (owner 2026-12-12).
      if(input.rank_shape!==undefined&&(input.rank_shape!=='choice'||input.profile?.kind!=='choice'))throw new Error(`FORM rank_shape ${input.name} is 'choice', on a choice input`);
      validateFormExhaustion(input.on_exhausted);
      if(input.declinable!==undefined&&(input.declinable!==true||!input.profile||input.form||input.any_of||input.bind||input.confirmation||input.profile.kind==='choice'||input.proposal!==undefined))throw new Error(`FORM declinable ${input.name} must be true on a readable leaf input that is not a choice, a confirmation or a proposal`);
      if(input.meaning!==undefined)throw new Error('FORM meaning is retired; use a contextual response description');
      if(input.response!==undefined){if(!input.profile || input.form || input.any_of || input.bind)throw new Error('FORM response requires a readable leaf input');validateFormResponse(input.response);}
      if(input.checked_by!==undefined&&(typeof input.checked_by!=='string'||!input.checked_by||!input.profile||input.form||input.any_of||input.bind||input.response!==undefined||input.confirmation))throw new Error(`FORM checked_by ${input.name} names the flow that ranks its answer, on a readable leaf input without a response or a confirmation`);
      // on_question: what a reply about the question itself does: a flow that answers it (the question follows), or 'answer' (it is the answer).
      if(input.on_question!==undefined&&(typeof input.on_question!=='string'||!/^[\w-]+$/.test(input.on_question)||!input.profile||input.form||input.any_of||input.bind||input.checked_by||input.confirmation||input.on_question==='answer'&&input.validator))throw new Error(`FORM on_question ${input.name} names a flow, or is 'answer' on an input without a validator, on a leaf input the reply ranker judges`);
      if(input.revise!==undefined&&input.revise!=='dispatch')throw new Error(`FORM revise ${input.name} is 'dispatch'`);
      // contact_answer: the answer is a phone or an email; given in a sentence, the reply ranker judges it and a model extracts it before the validator.
      if(input.contact_answer!==undefined&&(input.contact_answer!==true||!input.validator||input.profile?.accept_other!==true&&input.profile?.kind!=='text'||input.checked_by||input.response||input.confirmation))throw new Error(`FORM contact_answer ${input.name} is true, on a free-text input with a validator`);
      if(input.proposal!==undefined){
         if(!input.profile || input.form || input.any_of || input.bind)throw new Error('FORM proposal requires a readable leaf input; declare it on each group member or inside the subform');
         validateFormProposalPolicy(input.proposal);
      }
      if(input.confirm_out_of_order!==undefined&&(typeof input.confirm_out_of_order?.word!=='string'||!input.confirm_out_of_order.word||typeof input.confirm_out_of_order.message!=='string'))throw new Error('FORM confirm_out_of_order needs a word and a message');
      if(input.must_complete!==undefined&&typeof input.must_complete!=='boolean')throw new Error('FORM must_complete must be true or false');
      if(input.max_misses!==undefined&&(!Number.isInteger(input.max_misses)||input.max_misses<1))throw new Error('FORM max_misses must be a positive integer');
      if (input.max_attempts !== undefined && (!Number.isInteger(input.max_attempts) || input.max_attempts < 1)) throw new Error('FORM max_attempts must be a positive integer');
      if (input.any_of) input.any_of = input.any_of.map(member=>resolve({...member,
         depends_on:[...new Set([...(input.depends_on || []),...(member.depends_on || [])])],
         reset_on:[...new Set([...(input.reset_on || []),...(member.reset_on || [])])],
         when:{...(input.when || {}),...(member.when || {})}}));
      if (!input.form && !input.profile && !input.any_of && !input.bind) throw new Error(`FORM input ${input.name} has no reader or worker`);
      return input;
   };
   const resolved=inputs.map(resolve);
   for(const input of resolved)if(input.activate!==undefined||input.activate_on!==undefined)validateFormActivation(input,resolved);
   return resolved;
}

/** Dormant entry is explicit: named descendant fields may propose local controllers, never ambient state. A subform
 * names its entry fields (activate_on); a plain input is its own entry ("NEW CARD, LINK, or a different amount": an
 * amount said there chooses the amount option), so it declares no activate_on. */
function validateFormActivation(input,specs) {
   const plain=!input.form&&!!input.profile&&input.activate_on===undefined;
   if(!input.activate||typeof input.activate!=='object'||Array.isArray(input.activate)||!Object.keys(input.activate).length||!plain&&(!input.form||!Array.isArray(input.activate_on)||!input.activate_on.length))
      throw new Error(`FORM activation ${input.name} needs controllers, and a subform with activate_on fields or a plain input without them`);
   for(const [name,value] of Object.entries(input.activate)) {
      const controller=specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===name);
      if(!controller?.profile||controller.form||controller.bind||name===input.name||!hasFormValue(value)||typeof value==='object')throw new Error(`FORM activation ${input.name} has invalid controller ${name}`);
      const reading=controller.profile.kind==='choice'&&(controller.profile.choices||[]).some(choice=>choice.key===value)?{value}:readInputProfile({...controller.profile,marked:false},value,true);
      if(!reading||!own(reading,'value')||!hasFormValue(reading.value)||!formValuesEqual(reading.value,value))throw new Error(`FORM activation ${input.name} has invalid controller value ${name}`);
   }
   for(const path of input.activate_on || []) {
      if(typeof path!=='string'||!path||path.split('.').some(name=>!name||forbidden.has(name)))throw new Error(`FORM activation ${input.name} has invalid entry field`);
      if(input.schema){let inputs=input.schema.inputs,entry;
         for(const name of path.split('.')){const group=inputs?.find(s=>s.name===name||s.any_of?.some(i=>i.name===name));entry=group?.any_of?.find(i=>i.name===name)||group;if(entry?.prepare||group?.prepare)throw new Error(`FORM activation ${input.name} entry ${path} requires preparation`);inputs=entry?.schema?.inputs;}
         if(!entry?.profile||entry.form)throw new Error(`FORM activation ${input.name} has unknown entry ${path}`);
      }
   }
}
function dormantActivation(spec,state,cargo) {
   if(spec.activate===undefined&&spec.activate_on===undefined)return null;
   validateFormActivation(spec,state.specs);
   return formCondition(spec,{...state.values,...spec.activate},cargo,state)===true?{form:state.id,input:spec.name,assignments:spec.activate}:null;
}

/** ONE condition language for selection, matching, unwinding and presentation. */
function formCondition(input, values = {}, cargo = {}, state = {}) {
   const value = key => key.startsWith('cargo.') || key.startsWith('form.') ? formPath({ cargo, form:state }, key) : values[key];
   if ((input.unless || []).some(key => hasFormValue(value(key)) && value(key) !== false)) return false;
   const conditions=Object.entries(input.when || {}).map(([key, wanted]) => {
      const have = String(value(key) ?? '');
      const list = [].concat(wanted).map(String);
      const yes = list.filter(v => !v.startsWith('!'));
      const matches=(!yes.length || yes.includes(have)) && list.filter(v => v.startsWith('!')).every(v => have !== v.slice(1));
      return matches ? true : !hasFormValue(value(key)) && !(own(values,key) && values[key] === null) ? null : false;
   });
   return conditions.includes(false)?false:conditions.includes(null)?null:true;
}
export function formInputApplies(input, values = {}, cargo = {}, state = {}) {
   return formCondition(input,values,cargo,state)===true;
}
export function formInputFilled(input, state, cargo = {}, checking = new Set()) {
   if(checking.has(input.name))return false;
   checking=new Set(checking);checking.add(input.name);
   for(const name of input.depends_on || []) {
      if(name.startsWith('cargo.')||name.startsWith('form.')){if(!hasFormValue(formPath({cargo,form:state},name)))return false;continue;}
      const dependency=state.specs.find(s=>s.name===name||s.any_of?.some(i=>i.name===name));
      if(!dependency||!formInputFilled(dependency,state,cargo,checking))return false;
   }
   if (input.bind) {
      const v = formPath({ cargo }, input.bind);
      return hasFormValue(v) && v !== false;
   }
   const filled = name => !(state.inputProposals?.[name]&&!state.inputProposals[name].committed&&['pending','confirmed'].includes(state.inputProposals[name].status)) && !state.errors?.[name] && !state.pending?.[name] && (hasFormValue(state.values[name]) || formDeclined(state.specs.flatMap(s=>s.any_of || [s]).find(s=>s.name===name),state.values));
   return input.any_of ? input.any_of.some(i => formInputApplies(i,state.values,cargo,state)&&formInputFilled(i,state,cargo,checking)) : filled(input.name);
}
export function nextFormInput(state, cargo = {}) {
   if(!state)return '';
   const requirement=input=>input.required_when===undefined?true:formCondition({when:input.required_when},state.values,cargo,state);
   const relevant=(state.specs || []).filter(input=>formCondition(input,state.values,cargo,state)!==false&&requirement(input)!==false);
   const missing=relevant.filter(input=>formInputApplies(input,state.values,cargo,state)&&requirement(input)===true&&!formInputFilled(input,state,cargo));
   const ready=missing.find(input=>(input.depends_on || []).every(name=>name.startsWith('cargo.')||name.startsWith('form.')?hasFormValue(formPath({cargo,form:state},name)):formInputFilled(state.specs.find(s=>s.name===name)||{name},state,cargo)));
   return ready?.name || (missing.length||relevant.some(input=>formCondition(input,state.values,cargo,state)===null||requirement(input)===null)?'__blocked__':'');
}
export function formInputChain(forms, id, cargo = {}) {
   const out = [], seen = new Set(), origin = id;
   // A confirmation of a proposed value still takes a correction of it.
   const proposing = !!forms[origin]?.proposalPrompt;
   const walk=(target,scope,prefix='',prefixEs='',activation=null,entries=null)=>{
      if(!forms[target]||seen.has(target))return;
      seen.add(target);
      const state=forms[target];
      for(const spec of state.specs || []) {
         if(spec.after&&state.afterRunning)continue;
         const condition=formCondition(spec,state.values,cargo,state);
         const dormant=condition!==true&&spec.form&&spec.schema?dormantActivation(spec,state,cargo):null;
         if(condition===false&&!dormant)continue;
         if(entries&&!entries.some(path=>path===spec.name||path.startsWith(spec.name+'.')||spec.any_of?.some(i=>path===i.name)))continue;
         if(spec.form&&spec.schema) {
            // A dormant ancestor nominates only these entries; nested inactive branches need their own contract.
            if(activation&&condition===false)continue;
            const child=openFormInstance(cargo,spec.form,spec.schema.inputs,{parent:target,input:spec.name,providers:spec.schema.provides,questions:spec.schema.questions,on_exhausted:spec.schema.on_exhausted});
            const childState=forms[child];
            if(state.values[spec.name]&&typeof state.values[spec.name]==='object'&&!Object.keys(childState.values).length) {
               childState.values=structuredClone(state.values[spec.name]);
               const snapshot=state.childResults?.[spec.name];
               childState.data=structuredClone(snapshot?.data || {});childState.prepared=structuredClone(snapshot?.prepared || {});childState.revision=Number(snapshot?.revision || 0);
               childState.accepted=structuredClone(snapshot?.accepted || Object.fromEntries(Object.keys(childState.values).map(name=>[name,{origin:'child',revision:0}])));
            }
            const childEntries=entries?entries.filter(path=>path.startsWith(spec.name+'.')).map(path=>path.slice(spec.name.length+1)):null;
            walk(child,scope,spec.label || prefix,spec.label_es || spec.label || prefixEs,activation||dormant,dormant?spec.activate_on:childEntries);
         } else for(const input of spec.any_of || [spec]) {
            if(entries&&!entries.includes(input.name))continue;
            // `revise: 'dispatch'`: once another form has accepted this value, a sub-form does not read a change of it;
            // the change is a new request (the ranker's new_request, then intent detection).
            if(input.revise==='dispatch'&&target!==origin&&!proposing&&hasFormValue(state.values[input.name]))continue;
            const inputCondition=formCondition(input,state.values,cargo,state);
            // A dormant plain input that declares activate proposes its controllers when it is answered.
            const inputDormant=inputCondition!==true&&!activation&&!input.form&&input.activate!==undefined?dormantActivation(input,state,cargo):null;
            if((inputCondition!==false||inputDormant)&&!input.form&&input.profile)out.push({...input,
               // label tells it from the same field of another form; own_label is what the caller hears (owner 2026-12-30)
               ...(prefix?{label:`${prefix}: ${input.label || input.name}`,label_es:`${prefixEs || prefix}: ${input.label_es || input.label || input.name}`,own_label:input.label || input.name,own_label_es:input.label_es || input.label || input.name} : {}),
               ...(input.choices_from&&Array.isArray(state.data?.[input.choices_from])?{profile:{...input.profile,choices:state.data[input.choices_from]}}:{}),
               ...(activation||inputDormant?{activation:activation||inputDormant}:{}),...(inputCondition===null?{when_open:true}:{}),form:target,scope,...(spec.any_of?{group:spec.name,exclusive:spec.exclusive===true}:{}),value:state.values[input.name],
               // its declared prerequisites hold accepted values: a field that cannot be validated yet is not a context for
               // an unnamed out-of-order answer (contract, reference §5)
               ready:(input.depends_on||spec.depends_on||[]).every(name=>hasFormValue(state.values[name]))});
         }
      }
   };
   while (id && forms[id] && !seen.has(id)) {
      const state = forms[id];
      walk(id,id);
      id = state.parent;
   }
   return out;
}

/** The message for a number of the wrong length (readFormAnswer's lengthMiss): the field's own length_message, else a generic
 * one. {heard} is the digits heard; {lengths} the lengths the field takes ("5", "6 to 12" / "de 6 a 12"). */
export function formLengthMessage(spec,miss,language='en'){
   const es=language==='es';
   const lengths=miss.min===miss.max?String(miss.min):(es?`de ${miss.min} a ${miss.max}`:`${miss.min} to ${miss.max}`);
   const template=(es?spec.length_message_es:spec.length_message)||(es?'Escuché {heard} dígitos; se necesitan {lengths}.':`I heard {heard} digits; the ${spec.own_label||spec.label||'answer'} has {lengths}.`);
   return String(template).replace(/\{heard\}/g,String(miss.heard)).replace(/\{lengths\}/g,lengths);
}
/** Whether the reply ranker must judge this answer before it is accepted or refused (docs/copilot-reference.md, "Unconfirmed answers").
 * An open reading (the reader took the words as they are) with no validator, or that its validator refused or kept without
 * confirming (`unverified: true`), and only as the reply to the field's own question (`answered`): elsewhere (a read-back, an
 * extracted argument) the ranker has read the reply already. A value a reader recognized or a validator confirmed is never ranked,
 * nor is a field that names the flow that ranks its answer itself (`checked_by`), or whose own reader does (`response`, `confirmation`),
 * nor any answer of a form that opts out (`rank_answers: false`, its sub-forms included). A card's fields are never `answered`: what is
 * typed into a labelled field is that field's value (owner 2026-12-22). */
export function formAnswerNeedsGate(cargo,reading,check) {
   const state=cargo.forms[reading.form],spec=state&&state.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===reading.name);
   if(!spec||spec.checked_by||spec.response!==undefined||spec.confirmation||reading.answered!==true||reading.declined===true||reading.keypad===true||reading.origin&&reading.origin!=='answer'
      ||reading.fromPending||reading.proposalResume||reading.proposalApproval||reading.revalidate)return false;
   for(let form=state,seen=new Set();form&&!seen.has(form.id);form=cargo.forms[form.parent]){seen.add(form.id);if(form.rank_answers===false)return false;}
   return !!check&&reading.open===true&&/\p{L}/u.test(String(reading.value??''))&&(!reading.validator||check.ok!==true||check.unverified===true);
}
/** Attach the canonical field contract to every claim, including independent ambiguity groups. */
export function enrichFormMatches(matches,chain,form,names=[],asked='') {
   const enrich=h=>{
      const spec=chain.find(c=>c.form===h.form&&c.name===h.name)||{};
      if(h.lengthMiss){h={...h,message:formLengthMessage(spec,h.lengthMiss,'en'),message_es:formLengthMessage(spec,h.lengthMiss,'es')};}else{/* read by its reader */}
      return {...h,label:h.option_label||spec.label||h.name,label_es:h.option_label_es||spec.label_es||spec.label||h.name,...(h.option_label?{option:true}:spec.own_label?{own_label:spec.own_label,own_label_es:spec.own_label_es}:{}),
         validator:h.declined===true?'':spec.validator||'',...((matches.decisions||[]).some(d=>d.form===h.form&&d.name===h.name&&(d.rule==='out_of_order'||d.rule==='compound'))?{out_of_order:true}:{}),...(!(h.form===form&&names.includes(h.name))&&spec.profile&&!['choice','amount','text'].includes(spec.profile.kind)&&/\d/.test(String(h.value))?{out_of_order_number:true}:{}),...(spec.response?{response:spec.response}:{}),after:spec.after||'',validate_always:spec.validate_always===true,...(spec.activation?{activation:spec.activation}:{}),...(spec.silent===true?{silent:true}:{}),pii:spec.pii===true,current:h.form===form&&names.includes(h.name),asked};
   };
   return {...matches,hits:matches.hits.map(enrich),ambiguous:matches.ambiguous.map(enrich),remaining:(matches.remaining||[]).map(group=>group.map(enrich))};
}
/** Expand inferred controllers before normal ordering/validation. A slot's entry and controllers form one commit unit. */
export function expandFormActivations(cargo,hits=[]) {
   const result=hits.map(h=>({...h})),groups=new Map();
   for(const hit of result)if(hit.activation&&!hit.activation_group){const a=hit.activation,key=`${a.form}/${a.input}`;
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(hit);
   }
   for(const [key,entries] of groups){
      const a=entries[0].activation,state=cargo.forms?.[a.form],slot=state?.specs.find(s=>s.name===a.input);
      if(!state||!slot)throw new Error('FORM activation owner no longer exists');
      validateFormActivation(slot,state.specs);
      const controllers=[];let conflict=false;
      for(const [name,value] of Object.entries(slot.activate)){
         let hit=result.find(h=>h.form===state.id&&h.name===name&&!h.activation_inferred);
         if(hit&&!formValuesEqual(hit.value,value)){conflict=true;break;}
         if(!hit){const spec=state.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===name);
            hit={...spec,form:state.id,value,raw:String(value),utterance:entries[0].utterance,origin:'inferred',activation_inferred:true,current:false,silent:true};
            controllers.push(hit);
         }else controllers.push(hit);
      }
      if(conflict){for(const hit of entries){hit.invalid=true;hit.activation_conflict=true;}continue;}
      const members=entries.concat(controllers).map(h=>`${h.form}/${h.name}`);
      for(const hit of entries.concat(controllers)){hit.activation_group=key;hit.activation_members=members;if(hit.activation_inferred)hit.activation_entry={form:entries[0].form,name:entries[0].name,label:entries[0].label,label_es:entries[0].label_es,asked:entries[0].asked};}
      for(const hit of controllers)if(!result.includes(hit))result.push(hit);
   }
   return result;
}
/** No partial activation: validation failure suppresses inferred changes; pending prerequisites retain the complete group. */
export function settleFormActivations(batch={},cargo=null) {
   // A number read out of order is taken only when it is valid (owner 2026-11-02): one its validator rejects fills nothing and
   // says nothing, and the current question is asked again.
   const invalidNumbers=(batch.rejected||[]).filter(h=>h.out_of_order_number===true);
   batch={...batch,rejected:(batch.rejected||[]).filter(h=>h.out_of_order_number!==true),ignored:[...(batch.ignored||[]),...invalidNumbers]};
   const accepted=[...(batch.accepted||[])],rejected=[...(batch.rejected||[])],pending=[...(batch.pending||[])];
   const all=accepted.concat(rejected,pending),keys=new Set(all.map(h=>h.activation_group).filter(Boolean));
   const held=new Set(),discarded=new Set();
   for(const key of keys){const group=all.filter(h=>h.activation_group===key),members=new Set(group.map(h=>`${h.form}/${h.name}`));
      if(rejected.some(h=>h.activation_group===key)||(group[0].activation_members||[]).some(name=>!members.has(name)))discarded.add(key);
      else if(pending.some(h=>h.activation_group===key))held.add(key);
   }
   if(cargo&&discarded.size)for(const state of Object.values(cargo.forms||{}))for(const [name,hit] of Object.entries(state.pending||{}))if(discarded.has(hit.activation_group))delete state.pending[name];
   return {ignored:[...(batch.ignored||[])],accepted:accepted.filter(h=>!held.has(h.activation_group)&&!discarded.has(h.activation_group)),
      rejected:rejected.map(h=>h.activation_inferred?{...h,...h.activation_entry,activation_inferred:false}:h),pending:pending.concat(accepted.filter(h=>held.has(h.activation_group))).filter(h=>!discarded.has(h.activation_group)).map(h=>held.has(h.activation_group)?{...h,ok:undefined,outcome:'pending',silent:true}:h)};
}
/** Explicit ownership: unrelated tasks and sibling inputs never share an instance by definition id. */
export function openFormInstance(cargo, definition, specs, { parent = null, input = '', resume = '', task = '', providers = null, questions = null, context = false, resume_on_parent_change = undefined, incomplete_outcome = undefined, on_exhausted = undefined, on_no = undefined, acknowledge = undefined, must_complete = undefined, first_task = undefined, first_task_es = undefined, user_description = undefined, user_description_es = undefined, process = undefined, rank_answers = undefined } = {}) {
   const incomplete=validateFormIncompleteOutcome(incomplete_outcome);
   validateFormExhaustion(on_exhausted);
   if(acknowledge!==undefined&&acknowledge!=='all'&&acknowledge!=='data')throw new Error("FORM acknowledge must be 'all' or 'data'");
   cargo.forms ||= {};
   const existing = resume && cargo.forms[resume];
   if (resume && !existing) throw new Error('FORM resume instance no longer exists');
   if (existing) {
      if (existing.definition !== definition || existing.parent !== parent || existing.result_input !== input || !!existing.context_only !== !!context || (task && existing.task !== task)) throw new Error('FORM resume ownership mismatch');
      if(resume_on_parent_change!==undefined)existing.resume_on_parent_change=resume_on_parent_change===true;
      if(incomplete_outcome!==undefined)existing.incomplete_outcome=incomplete;
      if(on_exhausted!==undefined)existing.on_exhausted=on_exhausted;
      if(on_no!==undefined)existing.on_no=on_no || '';
      if(must_complete!==undefined)existing.must_complete=must_complete===true;
      if(first_task!==undefined)existing.first_task=first_task;
      if(first_task_es!==undefined)existing.first_task_es=first_task_es;
      if(user_description!==undefined)existing.user_description=user_description;
      if(user_description_es!==undefined)existing.user_description_es=user_description_es;
      if(process!==undefined)existing.process=process;
      if(rank_answers!==undefined)existing.rank_answers=rank_answers;
      if(acknowledge!==undefined)existing.acknowledge=acknowledge;
      return resume;
   }
   if (parent && !cargo.forms[parent]) throw new Error('FORM parent does not exist');
   const owner = parent ? cargo.forms[parent] : null;
   if (owner) {
      const child = context ? owner.contexts?.[definition] : owner.children?.[input];
      if (child && cargo.forms[child]) {
         if (cargo.forms[child].definition !== definition) throw new Error('FORM child definition changed without invalidation');
         if(resume_on_parent_change!==undefined)cargo.forms[child].resume_on_parent_change=resume_on_parent_change===true;
         if(incomplete_outcome!==undefined)cargo.forms[child].incomplete_outcome=incomplete;
         if(on_exhausted!==undefined)cargo.forms[child].on_exhausted=on_exhausted;
         if(on_no!==undefined)cargo.forms[child].on_no=on_no || '';
         if(must_complete!==undefined)cargo.forms[child].must_complete=must_complete===true;
         if(first_task!==undefined)cargo.forms[child].first_task=first_task;
         if(first_task_es!==undefined)cargo.forms[child].first_task_es=first_task_es;
         if(user_description!==undefined)cargo.forms[child].user_description=user_description;
         if(user_description_es!==undefined)cargo.forms[child].user_description_es=user_description_es;
         if(process!==undefined)cargo.forms[child].process=process;
         if(rank_answers!==undefined)cargo.forms[child].rank_answers=rank_answers;
         if(acknowledge!==undefined)cargo.forms[child].acknowledge=acknowledge;
         return child;
      }
   }
   cargo.formSequence = Number(cargo.formSequence || 0) + 1;
   const id = `${definition}:${cargo.formSequence}`;
   cargo.forms[id] = { id, definition, task: owner?.task || task || id, parent, result_input: input,
      on_exhausted:on_exhausted || '', on_no:on_no || '', must_complete:must_complete===true, ...(first_task!==undefined?{first_task}:{}), ...(first_task_es!==undefined?{first_task_es}:{}), ...(user_description!==undefined?{user_description}:{}), ...(user_description_es!==undefined?{user_description_es}:{}), ...(process!==undefined?{process}:{}), ...(rank_answers!==undefined?{rank_answers}:{}), ...(acknowledge!==undefined?{acknowledge}:{}), incomplete_outcome:incomplete, context_only:!!context, resume_on_parent_change:resume_on_parent_change===true, parent_revision:owner?.revision ?? null, specs, values: {}, accepted: {}, errors: {}, pending: {}, seeds:{}, attempts: {}, misses:{}, feedback:{}, prepared: {}, data:{}, arguments:{}, contexts:{}, children: {}, childResults:{}, revision: 0,
      providers: providers || owner?.providers || null, questions: questions?.length ? questions : owner?.questions || [], status: 'collecting' };
   if (owner) {if(context){owner.contexts ||= {};owner.contexts[definition]=id;}else owner.children[input]=id;}
   return id;
}

/** An incomplete optional follow-up may preserve an explicitly completed task outcome. */
export function validateFormIncompleteOutcome(value) {
   if(value===undefined||value===null)return null;
   if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>!['outcome','reason'].includes(key))||!['resolved','unresolved','deflected'].includes(value.outcome)||typeof value.reason!=='string'||!value.reason.trim())throw new Error('FORM incomplete_outcome requires a valid outcome and a nonempty reason');
   return {outcome:value.outcome,reason:value.reason.trim()};
}
/** Only actual owned ancestors may provide a fallback; another task's outcome is irrelevant. */
export function formIncompleteOutcome(cargo,id,fallback={outcome:'unresolved',reason:'form_incomplete'}) {
   const seen=new Set();
   while(id&&cargo.forms?.[id]&&!seen.has(id)) {
      seen.add(id);const state=cargo.forms[id],declared=validateFormIncompleteOutcome(state.incomplete_outcome);
      if(declared)return {...declared,owner:id};
      id=state.parent;
   }
   return {...validateFormIncompleteOutcome(fallback),owner:''};
}

/** Explicit worker references only; recovery cannot contain an inline effect or caller expression. */
export function validateFormExhaustion(value) {
   if(value===undefined||value===null||value==='')return '';
   if(typeof value!=='string'||! /^[A-Za-z][A-Za-z0-9_-]*$/.test(value))throw new Error('FORM on_exhausted must name a worker');
   return value;
}
/** Resolve nearest declared owner, release only its exhausted input branch, and withdraw old consent.
 * A reboot to this worker unwinds the collector; no incomplete value is handed to an ancestor.
 * Recovery must deliberately collect another choice before resuming the preserved owning draft.
 */
export function exhaustFormInput(cargo,failed_form,failed_input='') {
   const seen=new Set();let id=failed_form,input=failed_input;
   while(id&&cargo.forms?.[id]&&!seen.has(id)) {
      seen.add(id);const state=cargo.forms[id];
      const group=(state.specs||[]).find(s=>s.name===input||s.any_of?.some(i=>i.name===input));
      const member=group?.any_of?.find(i=>i.name===input);
      const flow=validateFormExhaustion(member?.on_exhausted||group?.on_exhausted||state.on_exhausted);
      if(flow) {
         const result={flow,form:id,failed_form,input,failed_input,reason:'attempts_exhausted'};
         if(input){resetFormInputs(cargo,id,[input]);delete state.attempts[input];for(const member of group?.any_of||[])delete state.attempts[member.name];}
         else {resetFormInputs(cargo,id,state.specs.map(spec=>spec.name));state.attempts={};}
         state.validationAttempts=0;state.confirmation=null;
         delete cargo.formConfirm?.[id];
         return result;
      }
      input=state.context_only?'':state.result_input;id=state.parent;
   }
   return null;
}

/** Activation values are queued for the same validator flow as conversational readings. */
export function rememberFormArguments(state,supplied,names,resume=false) {
   state.arguments ||= {};
   if(!resume)for(const name of names)if(hasFormValue(supplied[name]))state.arguments[name]=structuredClone(supplied[name]);
   return state.arguments;
}
export function formInitialReadings(state, supplied = {},cargo={}) {
   const hits = [];
   // Named initial fields have no ambiguity to resolve. Conditions are evaluated against validated
   // predecessors by the common batch, so a new controller is never hidden by its old committed value.
   for (const group of state.specs || []) for (const input of group.any_of || [group]) {
      if(own(supplied,input.name)&&supplied[input.name]===null&&input.declinable===true){
         // hits.push({...input,label:input.label||input.name,label_es:input.label_es||input.label||input.name,form:state.id,value:null,declined:true,invalid:false,known:formDeclined(input,state.values),current:true,origin:'activation',raw:'',utterance:String(supplied.userInput||'')}); // until 2026-12-18
         // A "none" never runs the input's validator, at activation as in an answer (enrichFormMatches; owner 2026-12-18, prod 12-17
         // 66c0b5c0: a null unit ran the unit validator and said "That doesn't look like an apartment number.").
         hits.push({...input,validator:'',label:input.label||input.name,label_es:input.label_es||input.label||input.name,form:state.id,value:null,declined:true,invalid:false,known:formDeclined(input,state.values),current:true,origin:'activation',raw:'',utterance:String(supplied.userInput||'')});
         continue;
      }
      if (!own(supplied,input.name)||!hasFormValue(supplied[input.name])||!input.profile)continue;
      // An amount the model extracted at activation is read from where the caller said it (owner 2026-11-18); not found there,
      // the model's value is taken (owner 2026-12-17: never refused; the payment confirms it). A value the host or a flow passed is read as given.
      const said=String(supplied.userInput||'');
      const extracted=Array.isArray(supplied.__extracted_arguments)&&supplied.__extracted_arguments.includes(input.name);
      const grounded=extracted&&input.profile.kind==='amount'&&said.trim()&&typeof supplied[input.name]!=='object'?groundAmount(said,supplied[input.name]):undefined;
      // if(grounded===null)continue; // until 2026-12-17
      const value=grounded?grounded.text:supplied[input.name];
      // Said with its money word ("$300", "300 dollars"): the caller stated this amount, so an option the request was only
      // read as (Jev's "monthly" for "each month") never makes it a question (owner 2026-12-12, prod 12-11 ced4b3b0).
      const spoken=grounded??(input.profile.kind==='amount'&&said.trim()&&typeof supplied[input.name]!=='object'?groundAmount(said,supplied[input.name]):null);
      const stated=!!spoken&&/\$|\b(?:dollars?|d[oó]lar(?:es)?|bucks?)\b/i.test(spoken.text);
      const reading=typeof value==='object'?null:input.profile.kind==='choice'&&(input.profile.choices||[]).some(c=>c.key===String(value))
         ?{value:String(value)}:readInputProfile({...input.profile,marked:false},value,true);
      const valid=reading&&own(reading,'value')&&hasFormValue(reading.value);
      hits.push({...input,label:input.label||input.name,label_es:input.label_es||input.label||input.name,form:state.id,
         value:valid?reading.value:value,...(reading?.refused===true?{refused:true}:{}),invalid:!valid,known:false,current:true,origin:'activation',...(stated?{stated:true}:{}),raw:String(value),utterance:String(supplied.userInput||'')});
   }
   const projected=proposedFormValues(cargo,state.id,hits.filter(h=>!h.invalid));
   for(const group of state.specs||[]){
      const nested=supplied[group.name];
      if(!group.form||!nested||typeof nested!=='object'||Array.isArray(nested))continue;
      const condition=formCondition(group,projected,cargo,state),inactive=formCondition(group,state.values,cargo,state)!==true;
      const nominated=group.activate_on?.some(path=>hasFormValue(formPath(nested,path)));
      const activation=inactive&&nominated?dormantActivation(group,{...state,values:projected},cargo):null;
      if(!group.schema||condition===false&&!activation||inactive&&group.activate&&!activation&&condition!==true){state.seeds[group.name]=nested;continue;}
      const child=openFormInstance(cargo,group.form,group.schema.inputs,{parent:state.id,input:group.name,providers:group.schema.provides,questions:group.schema.questions,on_exhausted:group.schema.on_exhausted});
      const readings=formInitialReadings(cargo.forms[child],{...nested,userInput:supplied.userInput||nested.userInput||''},cargo);
      // Every explicitly supplied descendant participates in the same atomic subform change. A
      // nominated entry is still required to propose controllers; bare ancillary values cannot do so.
      hits.push(...readings.map(hit=>activation?{...hit,activation}:hit));
   }
   return hits;
}

/** The readings with their form's profiles as they are now: a plan is priced after the request was read, or for the sub account it named. */
export function currentFormReadings(cargo,readings=[]) {
   return readings.map(h=>{const spec=(cargo.forms?.[h.form]?.specs||[]).flatMap(s=>s.any_of||[s]).find(s=>s.name===h.name);return spec?.profile?{...h,profile:spec.profile}:h;});
}
/** The exclusive group whose two readings are an amount and a named plan, the pair sameMoneyReading may settle; else ''. */
export function moneyPlanGroup(cargo,readings=[]) {
   const kinds=currentFormReadings(cargo,readings).map(h=>h.profile?.kind).sort().join();
   if(readings.length!==2||kinds!=='amount,choice'||readings[0].form!==readings[1].form)return '';
   return (cargo.forms?.[readings[0].form]?.specs||[]).find(s=>s.exclusive&&readings.every(h=>s.any_of?.some(i=>i.name===h.name)))?.name||'';
}
/**
 * An amount and a named plan that are the same money are one answer, the plan's ("the $10 of the past due" when $10.00 is past due),
 * never a question between them (owner 2026-12-27; prod 12-26 "Quiero pagar los 10 dolores del monto vencido"). The plan's money is its
 * choice's `amount`, which the flow keeps current; sameMoney decides, on the caller's own words. Returns the plan's reading, else null.
 */
export function sameMoneyReading(cargo,readings=[]) {
   if(!moneyPlanGroup(cargo,readings))return null;
   const now=currentFormReadings(cargo,readings),plan=now.find(h=>h.profile.kind==='choice'),amount=now.find(h=>h.profile.kind==='amount');
   const money=(plan.profile.choices||[]).find(c=>String(c.key)===String(plan.value))?.amount;
   const words=[amount.raw??amount.value,amount.origin==='activation'?amount.utterance:''],said=Number(String(amount.value??'').replace(/[$,\s]/g,''));
   return typeof money==='number'&&said>0&&sameMoney(money,said,words.some(statesCents))?plan:null;
}
/** One exclusive group is clarified at a time; independent readings continue through the same protocol. */
export function exclusiveFormReadings(cargo,hits=[]) {
   for(const hit of hits){
      const group=cargo.forms?.[hit.form]?.specs.find(s=>s.exclusive&&s.any_of?.some(i=>i.name===hit.name));
      if(!group)continue;
      const members=new Set(group.any_of.map(i=>i.name));
      const ambiguous=hits.filter(h=>h.form===hit.form&&members.has(h.name));
      if(new Set(ambiguous.map(h=>h.name)).size<2)continue;
      // The request carried an amount said with its money word and options it was only read as: the amount is the answer
      // (owner 2026-12-12). Two stated values, or a number said bare, are still asked.
      // An option counts as only read (inferred) when none of its own words are in what was said: "pay $50, full balance"
      // names both and is still asked; "pay $300 each month" names no option word.
      const plain=t=>' '+String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
      const named=h=>{const c=(h.profile?.choices||[]).find(x=>x.key===String(h.value));const words=[h.value,c?.label,c?.label_es,...(Array.isArray(c?.phrases)?c.phrases:[])].filter(w=>typeof w==='string'&&plain(w).trim());return words.some(w=>plain(h.utterance).includes(plain(w)));};
      const stated=ambiguous.filter(h=>h.stated===true);
      if(stated.length===1&&ambiguous.every(h=>h.origin==='activation'&&(h===stated[0]||h.profile?.kind==='choice'&&!named(h))))
         return exclusiveFormReadings(cargo,hits.filter(h=>!ambiguous.includes(h)||h===stated[0]));
      return {ambiguous,hits:hits.filter(h=>!ambiguous.includes(h))};
   }
   return {ambiguous:[],hits};
}
export function orderFormReadings(cargo, hits = []) {
   const result = [], pending = hits.slice();
   const dependencies = h => {
      const spec=cargo.forms?.[h.form]?.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===h.name)||{};
      return [...formReadingDependencies(cargo,h),...(spec.reset_on||[]),...Object.keys(spec.when||{}).filter(k=>!k.startsWith('cargo.')&&!k.startsWith('form.'))];
   };
   const blocks=(h,other)=>{
      if(other.form===h.form&&other.name!==h.name&&dependencies(h).includes(other.name))return true;
      let state=cargo.forms?.[h.form];const seen=new Set();
      while(state?.parent&&!seen.has(state.parent)){seen.add(state.parent);const parent=cargo.forms[state.parent];const spec=parent?.specs.find(s=>s.name===state.result_input);
         if(parent&&other.form===parent.id&&[...(spec?.depends_on||[]),...(spec?.reset_on||[]),...Object.keys(spec?.when||{})].includes(other.name))return true;
         state=parent;
      }return false;
   };
   while (pending.length) {
      const i = pending.findIndex(h => !pending.some(other => blocks(h,other)));
      if (i < 0) throw new Error('FORM candidate dependencies contain a cycle');
      result.push(pending.splice(i, 1)[0]);
   }
   return result;
}
export function formReadingDependencies(cargo, hit) {
   const spec = cargo.forms?.[hit.form]?.specs.flatMap(s => s.any_of || [s]).find(s => s.name === hit.name) || {};
   return spec.depends_on || [];
}
export function rejectFormReadings(cargo, hits = []) {
   for (const hit of hits) {
      const state = cargo.forms?.[hit.form];
      if (!state) throw new Error('FORM rejection requires an existing instance');
      state.errors ||= {};
      state.errors[hit.name] = hit.message || 'invalid';
      delete state.pending[hit.name];
      state.confirmation = null;
   }
   return true;
}
export function proposedFormValues(cargo, id, accepted = []) {
   return Object.assign({}, cargo.forms?.[id]?.values, ...accepted.filter(h => h.form === id).map(h => ({ [h.name]: h.value })));
}
/** Bind deferred candidates to the exact controller proposal that made their context uncertain.
 * A declined or replaced controller never reinterprets those words under the previous context. */
function readingProposalDependencies(cargo,hit) {
   const found=[],visited=new Set();
   const inspect=(owner,input)=>{
      if(!owner||!input)return;
      const key=owner.id+'/'+input.name;if(visited.has(key))return;visited.add(key);
      for(const name of [...(input.depends_on||[]),...(input.reset_on||[]),...Object.keys(input.when||{})]){
         if(name.startsWith('cargo.')||name.startsWith('form.'))continue;
         const dependency=owner.specs.find(s=>s.name===name)||owner.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===name);
         for(const member of dependency?.any_of||[dependency||{name}]){
            const proposal=owner.inputProposals?.[member.name];
            if(proposal&&!proposal.committed&&['pending','confirmed'].includes(proposal.status))found.push({form:owner.id,input:member.name,id:proposal.id,value:structuredClone(proposal.value)});
            inspect(owner,member);
         }
         inspect(owner,dependency);
      }
   };
   let owner=cargo.forms?.[hit.form];inspect(owner,owner?.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===hit.name));
   const seen=new Set();while(owner?.parent&&!seen.has(owner.parent)){
      seen.add(owner.parent);const child=owner;owner=cargo.forms[owner.parent];
      if(!child.context_only)inspect(owner,owner?.specs.find(s=>s.name===child.result_input));
   }
   return found;
}
function proposalDependencyStatus(cargo,hit) {
   let waiting=false;
   for(const binding of hit.dependencyProposals||[]){
      const owner=cargo.forms?.[binding.form],record=owner?.inputProposals?.[binding.input];
      if(!record||record.id!==binding.id||!formValuesEqual(record.value,binding.value)||['declined','superseded'].includes(record.status))return 'obsolete';
      if(record.committed&&!formValuesEqual(owner.values[binding.input],binding.value))return 'obsolete';
      if(!record.committed)waiting=true;
   }
   return waiting||readingProposalDependencies(cargo,hit).length?'waiting':'ready';
}
export function formReadingRelevant(cargo,hit,accepted=[]) {
   const dependencyStatus=proposalDependencyStatus(cargo,hit);
   if(dependencyStatus==='obsolete')return false;
   if(dependencyStatus==='waiting')return true;
   let state=cargo.forms?.[hit.form];if(!state)return false;
   const input=state.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===hit.name);
   if(!input||formCondition(input,proposedFormValues(cargo,state.id,accepted),cargo,state)===false)return false;
   const seen=new Set();while(state.parent&&!seen.has(state.parent)){
      seen.add(state.parent);const parent=cargo.forms[state.parent];if(state.context_only){if(!parent)return false;state=parent;continue;}const slot=parent?.specs.find(s=>s.name===state.result_input);
      if(!parent||!slot||formCondition(slot,proposedFormValues(cargo,parent.id,accepted),cargo,parent)===false)return false;
      state=parent;
   }return true;
}
export function formReadingReady(cargo,hit,accepted=[],rejected=[]) {
   if(proposalDependencyStatus(cargo,hit)!=='ready')return false;
   const state=cargo.forms?.[hit.form];if(!state)return false;
   const spec=state.specs.flatMap(s=>s.any_of||[s]).find(s=>s.name===hit.name);if(!spec)return false;
   const values=proposedFormValues(cargo,hit.form,accepted);
   const errors={...state.errors},pending={...state.pending};
   for(const h of accepted.filter(h=>h.form===hit.form)){delete errors[h.name];delete pending[h.name];}
   for(const h of rejected.filter(h=>h.form===hit.form))errors[h.name]='invalid';
   const projected={...state,values,errors,pending};
   const dependencies=spec.depends_on || [];
   const ready=(input,owner)=>formInputApplies(input,owner.values,cargo,owner)&&(input.depends_on||[]).every(name=>{
      if(name.startsWith('cargo.')||name.startsWith('form.'))return hasFormValue(formPath({cargo,form:owner},name));
      const dependency=owner.specs.find(s=>s.name===name||s.any_of?.some(i=>i.name===name));
      return !!dependency&&formInputFilled(dependency,owner,cargo);
   });
   if(!ready(spec,projected))return false;
   // Preparations (for example sending an OTP) observe committed prerequisites only.
   const group=state.specs.find(s=>s.any_of?.some(i=>i.name===hit.name));
   if(spec.prepare||group?.prepare){
      if(!ready(spec,state))return false;
      const context=[...dependencies,...(spec.reset_on||[]),...Object.keys(spec.when||{})];
      if(accepted.some(h=>h.form===state.id&&context.includes(h.name)&&!formValuesEqual(state.values[h.name],h.value)))return false;
   }
   let ancestor=state;const seen=new Set();
   while(ancestor.parent&&!seen.has(ancestor.parent)){
      seen.add(ancestor.parent);const parent=cargo.forms[ancestor.parent];if(!parent)return false;
      if(ancestor.context_only){ancestor=parent;continue;}
      const parentSpec=parent.specs.find(s=>s.name===ancestor.result_input);if(!parentSpec)return false;
      const activation=hit.activation_group===`${parent.id}/${parentSpec.name}`;
      const projectedParent=activation?{...parent,values:proposedFormValues(cargo,parent.id,accepted),errors:{...parent.errors},pending:{...parent.pending}}:parent;
      if(activation)for(const h of accepted.filter(h=>h.form===parent.id&&h.activation_group===hit.activation_group)){delete projectedParent.errors[h.name];delete projectedParent.pending[h.name];}
      if(!ready(parentSpec,projectedParent)||activation&&(parentSpec.prepare&&!parent.prepared[parentSpec.name]||(spec.prepare||group?.prepare)&&accepted.some(h=>h.form===parent.id&&h.activation_group===hit.activation_group&&!formValuesEqual(parent.values[h.name],h.value))))return false;
      const context=[...(parentSpec.depends_on||[]),...(parentSpec.reset_on||[]),...Object.keys(parentSpec.when||{})];
      if(accepted.concat(rejected).some(h=>h.form===parent.id&&context.includes(h.name)&&(!h.ok||!formValuesEqual(parent.values[h.name],h.value))&&!(activation&&h.ok&&h.activation_group===hit.activation_group&&own(parentSpec.activate,h.name))))return false;
      ancestor=parent;
   }
   return true;
}
export function formPreparation(cargo,id,input) {
   const state=cargo.forms?.[id],group=state?.specs.find(s=>s.name===input||s.any_of?.some(i=>i.name===input));
   const member=group?.any_of?.find(i=>i.name===input);
   const spec=member?.prepare?member:group;
   return spec?.prepare&&!state.prepared[spec.name]?{flow:spec.prepare,input:spec.name}:null;
}
export function queueFormReadings(cargo,hits=[]) {
   for(const hit of hits){const state=cargo.forms?.[hit.form];if(!state)throw new Error('Pending candidate has no owning form');const bindings=hit.dependencyProposals||readingProposalDependencies(cargo,hit);state.pending[hit.name]={...hit,...(bindings.length?{dependencyProposals:bindings}:{}),outcome:'pending'};}
   return true;
}
export function pendingFormReadings(cargo,id) {
   const out=[],seen=new Set();
   const walk=key=>{const state=cargo.forms?.[key];if(!state||seen.has(key))return;seen.add(key);
      for(const [slot,seed] of Object.entries(state.seeds||{})){
         const spec=state.specs.find(s=>s.name===slot);
         if(spec?.schema){const readings=formInitialReadings(state,{[slot]:seed},cargo);
            if(readings.length){queueFormReadings(cargo,expandFormActivations(cargo,readings));delete state.seeds[slot];}}
      }
      for(const h of Object.values(state.pending||{})){if(proposalDependencyStatus(cargo,h)==='obsolete'){delete state.pending[h.name];continue;}if(!h.activation_group&&formReadingReady(cargo,h))out.push({...h,fromPending:true});}
      for(const child of Object.values(state.children||{}).concat(Object.values(state.contexts||{})))walk(child);
   };walk(id);
   const task=cargo.forms?.[id]?.task,groups=new Map();
   for(const state of Object.values(cargo.forms||{}))if(state.task===task)for(const h of Object.values(state.pending||{}))if(h.activation_group){if(!groups.has(h.activation_group))groups.set(h.activation_group,[]);groups.get(h.activation_group).push(h);}
   for(const group of groups.values()){const proposed=group.filter(h=>h.activation_inferred).map(h=>({...h,ok:true}));
      if(group.every(h=>formReadingReady(cargo,h,proposed)))out.push(...group.map(h=>({...h,fromPending:true})));}
   return orderFormReadings(cargo,out);
}
/** The caller answered: the runaway guard (replays > formWorkLimit) counts passes WITHOUT an answer, which is what an
 * internal loop is, so an answer resets it on the answering form and every ancestor. Counting answers too ended a form
 * whose caller simply needed several tries (a must_complete field re-asks every unreadable answer). */
export function answerResetsFormReplays(cargo,id) {
   const seen=new Set();while(id&&cargo.forms?.[id]&&!seen.has(id)){seen.add(id);cargo.forms[id].replays=0;id=cargo.forms[id].parent;}
   return true;
}
export function formWorkLimit(cargo,id) {
   const ancestors=new Set();while(cargo.forms?.[id]?.parent&&!ancestors.has(id)){ancestors.add(id);id=cargo.forms[id].parent;}
   const seen=new Set();let fields=0;
   const count=specs=>{for(const spec of specs||[]){fields+=(spec.any_of||[spec]).length;if(spec.schema)count(spec.schema.inputs);}};
   const walk=key=>{const state=cargo.forms?.[key];if(!state||seen.has(key))return;seen.add(key);
      for(const spec of state.specs){fields+=(spec.any_of||[spec]).length;const child=state.children[spec.name];if(child)walk(child);else if(spec.schema)count(spec.schema.inputs);}
      for(const context of Object.values(state.contexts || {}))walk(context);
   };walk(id);return 3*Math.max(1,fields)+3;
}
export function applyFormValidation(cargo,id,result) {
   const state=cargo.forms?.[id];
   if(!state)return 'failed';
   if(result?.ok===true){state.validationAttempts=0;return 'valid';}
   if(result?.ok!==false||!Array.isArray(result.invalid)||!result.invalid.length)return 'failed';
   const names=new Set(state.specs.flatMap(s=>s.any_of||[s]).map(s=>s.name));
   if(result.invalid.some(i=>!names.has(i.name)))return 'failed';
   rejectFormReadings(cargo,result.invalid.map(i=>({...i,form:id})));
   state.validationAttempts=Number(state.validationAttempts||0)+1;
   return state.validationAttempts>3?'failed':'retry';
}

/** Invalidation is transitive and independent of declaration order. */
export function invalidateFormInputs(cargo, id, changed, preserve = [], preserveNodes = []) {
   const state = cargo.forms?.[id];
   if (!state) return [];
   const invalid = new Set(), pending = new Set(changed), kept = new Set(preserve);
   for (;;) {
      let added = false;
      for (const spec of state.specs || []) {
         if (!invalid.has(spec.name) && [...(spec.reset_on || []),...(spec.depends_on || [])].some(name => pending.has(name))) {
            invalid.add(spec.name); pending.add(spec.name); added = true;
         }
      }
      if (!added) break;
   }
   for (const name of invalid) {
      if (kept.has(name)) continue;
      const spec = state.specs.find(s => s.name === name);
      for (const input of spec?.any_of || [{ name }]) { delete state.values[input.name]; delete state.accepted[input.name]; delete state.prepared[input.name]; delete state.pending[input.name]; }
      delete state.prepared[name];
      delete state.pending[name];delete state.seeds[name];delete state.childResults[name];
      const child = state.children[name];
      if (child) {
         const ownsCandidate=key=>preserveNodes.some(target=>{let s=cargo.forms[target],seen=new Set();while(s&&!seen.has(s.id)){seen.add(s.id);if(s.id===key)return true;s=cargo.forms[s.parent];}return false;});
         const reset=key=>{const childState=cargo.forms[key];if(!childState)return;
            for(const nested of Object.values(childState.children||{}))if(ownsCandidate(nested))reset(nested);else closeFormInstance(cargo,nested,false);
            Object.assign(childState,{values:{},accepted:{},errors:{},pending:{},seeds:{},prepared:{},data:{},childResults:{},confirmation:null,revision:childState.revision+1});
         };
         if(ownsCandidate(child))reset(child);else closeFormInstance(cargo, child, false);
      }
   }
   if (changed.length) { state.revision++; state.confirmation = null; }
   return [...invalid];
}

/** An intentional retry resets the named inputs as well as all of their dependent state. Unknown actions stay held. */
export function resetFormInputs(cargo,id,names=[]) {
   const state=cargo.forms?.[id];if(!state)throw new Error('FORM reset requires an instance');
   const changed=[];
   for(const name of [].concat(names)){
      const spec=state.specs.find(s=>s.name===name||s.any_of?.some(member=>member.name===name));
      if(!spec)throw new Error(`Unknown FORM reset input ${name}`);
      const members=spec.name===name?spec.any_of||[spec]:spec.any_of.filter(member=>member.name===name);
      for(const input of members){changed.push(input.name);delete state.values[input.name];delete state.accepted[input.name];delete state.errors[input.name];delete state.pending[input.name];delete state.prepared[input.name];}
      delete state.prepared[spec.name];delete state.seeds[name];delete state.childResults[name];
      if(state.children[name])closeFormInstance(cargo,state.children[name],false);
   }
   invalidateFormInputs(cargo,id,changed);
   return true;
}
/** Commit only validated readings. Callers batch dependency-related candidates before invoking this transition. */
export function acceptFormReadings(cargo, hits, additionalCandidates=[]) {
   const deferred=[];
   for(const state of Object.values(cargo.forms||{}))for(const hit of Object.values(state.pending||{})){
      const bindings=hit.dependencyProposals||[];
      if(bindings.length&&bindings.some(binding=>(hits||[]).some(change=>change.form===binding.form&&change.name===binding.input&&formValuesEqual(change.value,binding.value)))&&bindings.every(binding=>{
         const record=cargo.forms[binding.form]?.inputProposals?.[binding.input];
         return record?.id===binding.id&&!['declined','superseded'].includes(record.status)&&formValuesEqual(record.value,binding.value);
      }))deferred.push({hit,task:state.task,definition:state.definition});
   }
   const preservedNodes=()=>hits.concat(additionalCandidates,deferred.map(entry=>entry.hit)).map(h=>h.form);
   const groups = new Map();
   for (const hit of hits || []) {
      const state = cargo.forms?.[hit.form];
      if (!state || hit.ok !== true) throw new Error('FORM acceptance requires an existing instance and a validated value');
      const input = state.specs.flatMap(s => s.any_of || [s]).find(s => s.name === hit.name);
      if (!input || !(hasFormValue(hit.value) || hit.declined === true && hit.value === null && input.declinable === true)) throw new Error('FORM acceptance names an unknown input or empty value');
      if (!groups.has(hit.form)) groups.set(hit.form, []);
      groups.get(hit.form).push(hit);
   }
   for (const [id, readings] of groups) {
      const state = cargo.forms[id];
      // An accepted answer or correction, however it was read, starts the reply classes' counts again (data.replyGroups.exits).
      delete state.replyRepeats;
      const cleared=[];
      // A conflict kept from the request (deferFormClarification) is settled once any input it names, or a member of that input's
      // exclusive group, takes a value: it is never asked later, even if the input is reset.
      if(Array.isArray(state.clarify)){
         const settled=new Set(readings.flatMap(h=>{const group=state.specs.find(s=>s.any_of&&s.any_of.some(i=>i.name===h.name));return [h.name,...(group?group.any_of.map(i=>i.name):[])];}));
         state.clarify=state.clarify.filter(group=>!group.some(r=>settled.has(r.name)));
         if(!state.clarify.length)delete state.clarify;
      }
      for(const group of state.specs.filter(s=>s.exclusive&&s.any_of)){
         const selected=readings.filter(h=>group.any_of.some(i=>i.name===h.name));
         if(new Set(selected.map(h=>h.name)).size>1)throw new Error('Exclusive FORM alternatives require clarification');
         if(selected.length)for(const member of group.any_of){if(member.name!==selected[0].name){
            if(hasFormValue(state.values[member.name]))cleared.push(member.name);
            delete state.values[member.name];delete state.accepted[member.name];delete state.pending[member.name];delete state.errors[member.name];
         }}
      }
      const changed = [...cleared,...readings.filter(h => !formValuesEqual(state.values[h.name],h.value)).map(h => h.name)];
      const invalidating=changed.filter(name=>cleared.includes(name)||hasFormValue(state.values[name])||own(state.values,name)&&state.values[name]===null);
      invalidateFormInputs(cargo, id, invalidating, readings.map(h => h.name),preservedNodes());
      if(changed.length&&!invalidating.length){state.revision++;state.confirmation=null;}
      for (const hit of readings) {
         state.values[hit.name] = hit.value;
         if (state.errors) delete state.errors[hit.name];
         delete state.pending[hit.name];
         state.acceptanceSequence=Number(state.acceptanceSequence || 0)+1;
         state.accepted[hit.name] = { revision: state.revision, sequence:state.acceptanceSequence, origin: hit.origin || 'answer' };
      }
      if(changed.length){
         let child=state;const seen=new Set();
         while(child.parent&&cargo.forms[child.parent]&&!seen.has(child.parent)){
            seen.add(child.parent);const parent=cargo.forms[child.parent],slot=child.result_input;
            if(child.context_only){child=parent;continue;}
            delete parent.values[slot];delete parent.accepted[slot];
            invalidateFormInputs(cargo,parent.id,[slot],[],preservedNodes());
            child=parent;
         }
      }
   }
   for(const {hit,task,definition} of deferred){const state=cargo.forms?.[hit.form];if(state?.task===task&&state.definition===definition&&!own(state.values,hit.name))state.pending[hit.name]=hit;}
   return true;
}
/** Resolve the outermost stale opted-in context through actual active ownership, without mutation.
 * An unflagged wrapper must not hide an ancestor whose owner accepted a different field value.
 * Optional pure ownerWork schedules owned pending work (such as input consent) before the context re-asks.
 */
export function formParentResume(cargo, id, explicit = false, ownerWork = null) {
   const forms=cargo?.forms || {},seen=new Set();
   let state=forms[id],selected=null;
   if(!state)return null;
   while(state) {
      if(seen.has(state.id) || forms[state.id]!==state || state.status!=='collecting')return null;
      seen.add(state.id);
      if(!state.parent)break;
      const parent=forms[state.parent];
      if(!parent || parent.task!==state.task || (state.context_only ? parent.contexts?.[state.definition]!==state.id : parent.children?.[state.result_input]!==state.id))return null;
      if(state.context_only && (state.resume_on_parent_change===true || state.id===id && explicit===true) && (parent.revision!==state.parent_revision || typeof ownerWork==='function' && ownerWork(cargo,parent.id)))selected={owner:parent.id,child:state.id};
      // A sub-form yields to a change awaiting the caller's consent on the form that owns it, and keeps what it has
      // collected (`keep`): unasked, that proposal holds every later answer behind it and the sub-form asks again
      // for ever (prod 2026-12-21 CA2e2475af: a ZIP asked six times).
      else if(!state.context_only && typeof ownerWork==='function' && ownerWork(cargo,parent.id))selected={owner:parent.id,child:state.id,keep:true};
      else { /* nothing above asks for this form's turn */ }
      state=parent;
   }
   return selected && formInstanceApplies(cargo,selected.owner) ? selected : null;
}
export function formInstanceApplies(cargo, id, seen = new Set()) {
   const state = cargo.forms?.[id];
   if (!state || seen.has(id)) return false;
   seen.add(id);
   if (!state.parent) return true;
   const parent = cargo.forms[state.parent];
   if(state.context_only)return !!parent&&formInstanceApplies(cargo,parent.id,seen);
   const input = parent?.specs.find(i => i.name === state.result_input);
   return !!input && formInputApplies(input, parent.values, cargo,parent) && !formInputFilled(input, parent, cargo);
}
export function closeFormInstance(cargo, id, handOn = true) {
   const state = cargo.forms?.[id];
   if (!state) return null;
   for (const child of Object.values(state.children || {}).concat(Object.values(state.contexts || {}))) closeFormInstance(cargo, child, false);
   const result = { ...state.values };
   const parent = state.parent && cargo.forms[state.parent];
   if (parent) {
      if(state.context_only)delete parent.contexts?.[state.definition];else delete parent.children[state.result_input];
      if (handOn&&!state.context_only) { acceptFormReadings(cargo,[{form:parent.id,name:state.result_input,value:result,ok:true,origin:'child'}]); parent.childResults[state.result_input]={accepted:structuredClone(state.accepted),data:structuredClone(state.data || {}),prepared:structuredClone(state.prepared || {}),revision:state.revision}; }
   }
   cargo.formResults ||= {};
   if (handOn) cargo.formResults[id] = result;
   if (cargo.formTasks?.[state.definition] === id) delete cargo.formTasks[state.definition];
   delete cargo.forms[id];
   return result;
}
