/** Shared FORM retry, contextual yield and recovery policy; all state is conversation-owned. */
import {formIncompleteOutcome,closeFormInstance,resetFormInputs} from './form-state.js';
import {isWholeNo} from './answer.js';
import {readInputProfile} from './match-inputs.js';
import {sorryNotCaught} from './phrases.js';

export function clearFormMisses(cargo,id,input) {
   const state=cargo.forms?.[id];if(!state)return true;
   state.misses ||= {};state.feedback ||= {};delete state.misses[input];delete state.feedback[input];return true;
}
/**
 * A validator's line (an input's rejection, the form validator's message) is kept on the form, never queued: the next question
 * asked by any form of the same task (this form, its parent or a sub-form) says it first (formInputPrompt), so it is said only when the form asks again. Lines
 * live for one turn: the engine drops any left at the start of the next (clearFormLines), so a form that gave up, yielded or
 * exited never says one later (owner 2026-11-14).
 */
export function keepFormLine(cargo,id,message,message_es) {
   const state=cargo.forms?.[id],en=String(message||'').trim();
   if(!state||!en)return true;
   (state.lines ||= []).push({message:en,message_es:String(message_es||'').trim()||en});
   return true;
}
/**
 * Which input an activation value belongs to is asked when the form asks that input, never when the form opens (owner
 * 2026-11-17; prod 2026-11-16 18:15: a payment request carrying 1500 and the monthly option said "nothing is due" and, in the
 * same reply, "Is 1500 your amount or your payment option?"). The conflicting readings are kept on their form; run-form asks
 * them in place of the question of the first of their inputs it reaches (takeFormClarification). A form that stops, ends or
 * fills those inputs first never asks. A conflict in a reply is the caller answering now and is still asked at once.
 */
export function deferFormClarification(cargo,readings) {
   const list=Array.isArray(readings)?readings.filter(Boolean):[];
   const state=cargo.forms?.[list[0]?.form];
   if(!state||list.length<2)throw new Error('A deferred clarification needs two or more readings of an open form');
   if(list.some(r=>r.form!==state.id))throw new Error('A deferred clarification must belong to one form');
   // A filled exclusive group would skip the question that resolves these new readings on resume.
   const group=state.specs.find(s=>s.exclusive&&s.any_of&&list.every(r=>s.any_of.some(i=>i.name===r.name)));
   if(group&&group.any_of.some(i=>Object.hasOwn(state.values,i.name)))resetFormInputs(cargo,state.id,[group.name]);
   (state.clarify ||= []).push(list.map(r=>({...r})));
   return true;
}
/** The kept clarification for input `next` of form `id` (one of its readings is `next` or a member of its group), removed from the form; else null. */
export function takeFormClarification(cargo,id,next) {
   const state=cargo.forms?.[id];
   if(!state||!next||!Array.isArray(state.clarify)||!state.clarify.length)return null;
   const spec=(state.specs||[]).find(s=>s.name===next);
   const names=new Set([next,...((spec&&spec.any_of)||[]).map(i=>i.name)]);
   const i=state.clarify.findIndex(group=>group.some(r=>names.has(r.name)));
   if(i<0)return null;
   const [group]=state.clarify.splice(i,1);
   if(!state.clarify.length)delete state.clarify;
   return group;
}
/** Whether a conflict kept from the request names input `name` of form `id`: the caller gave a value for it, so a flow that
 * fills inputs on its own (a default plan) leaves it for the form to ask, as it does for a pending value. */
export function formClarificationKept(cargo,id,name) {
   const state=cargo.forms?.[id];
   return !!state&&Array.isArray(state.clarify)&&state.clarify.some(group=>group.some(r=>r.name===name));
}
/** The forms whose lines the question of form `id` says: every open form of its task (the same root form), outermost first. */
function formRoot(cargo,id) {
   const seen=new Set();let root=id;
   for(let f=id;f&&cargo.forms?.[f]&&!seen.has(f);f=cargo.forms[f].parent){seen.add(f);root=f;}
   return root;
}
function lineForms(cargo,id) {
   if(!cargo.forms?.[id])return [];
   const root=formRoot(cargo,id),depth=f=>{let n=0;const seen=new Set();for(let x=f;cargo.forms?.[x]?.parent&&!seen.has(x);x=cargo.forms[x].parent){seen.add(x);n++;}return n;};
   return Object.keys(cargo.forms).filter(f=>cargo.forms[f]&&formRoot(cargo,f)===root).sort((a,b)=>depth(a)-depth(b)).map(f=>cargo.forms[f]);
}
/** Start of a turn: lines kept by the last turn are obsolete (said with a question then, or never to be said). */
export function clearFormLines(cargo) {
   for(const state of Object.values(cargo?.forms||{}))if(state&&state.lines)delete state.lines;
   return true;
}
export function missFormInput(cargo,id,input) {
   const state=cargo.forms?.[id];if(!state)throw new Error('Cannot record a miss without its owned form');
   state.misses ||= {};state.feedback ||= {};state.misses[input]=Number(state.misses[input]||0)+1;state.feedback[input]='miss';return state.misses[input];
}
/** must_complete: the field's own declaration (true or false) wins, else any enclosing form that declares it. Such an input never hands the
 * turn away on an unreadable answer: it says it did not catch that and asks again. Its exits stay explicit (the form's
 * stop words, max_attempts and on_exhausted, and whatever the host intercepts before the engine). */
export function formMustComplete(cargo,id,input) {
   const seen=new Set();let name=input;
   while(id&&cargo.forms?.[id]&&!seen.has(id)) {
      seen.add(id);const state=cargo.forms[id];
      const group=(state.specs||[]).find(s=>s.name===name||s.any_of?.some(i=>i.name===name));
      const member=group?.any_of?.find(i=>i.name===name);
      for(const declared of [member?.must_complete,group?.must_complete])if(typeof declared==='boolean')return declared;
      if(state.must_complete===true)return true;
      name=state.result_input;id=state.parent;
   }
   return false;
}
/** How to cancel: the global exit (*, EXIT, SALIR), worded for the channel. */
function cancelLine(cargo,es) {
   return es?(cargo?.voice?'Para cancelar, presione la tecla de asterisco o diga SALIR.':'Para cancelar, escriba SALIR.'):(cargo?.voice?'To cancel, press the asterisk key or say EXIT.':'To cancel, type EXIT.');
}
/** A must_complete question's reply that picks nothing the ranker was offered is acknowledged with how to cancel, then the
 * question again (owner 2026-11-02; the exit named, owner 2026-11-15): "I understand, first let's enter your new card details.
 * To cancel, press the asterisk key or say EXIT." The task is the nearest enclosing form's first_task. */
export function formFirstLine(cargo,id,input,es) {
   const seen=new Set();let task='';
   while(id&&cargo.forms?.[id]&&!seen.has(id)&&!task){seen.add(id);const state=cargo.forms[id];task=(es?state.first_task_es||state.first_task:state.first_task)||'';id=state.parent;}
   return (es?`Entiendo, primero vamos a ${task||'terminar esto'}. `:`I understand, first let's ${task||'finish this'}. `)+cancelLine(cargo,es)+' ';
}
/**
 * A form's user_description (owner 2026-11-11): what the process does, for a caller who doubts the current process is what they
 * need. The nearest form in the chain that declares one, from the asking form outward, so a shared sub-form (an address) speaks
 * for the task that opened it. Returns {form, text} with the TEMPLATE as declared (the engine renders it with the engine's own
 * {{...}} expressions, that form's data and values in scope), or null when none declares one.
 */
export function formUserDescriptionSource(cargo,id,es) {
   const seen=new Set();
   while(id&&cargo?.forms?.[id]&&!seen.has(id)) {
      seen.add(id);const state=cargo.forms[id];const text=es?state.user_description_es||state.user_description:state.user_description;
      if(typeof text==='string'&&text.trim())return {form:id,text};
      id=state.parent;
   }
   return null;
}
/**
 * What the reply ranker needs to judge a reply to this input's question (owner 2026-12-22), and no more: the process (the `process` of
 * the outermost form in the chain that declares one, so a shared sub-form speaks for the task that opened it; {{name}} is one of that
 * form's data or values), the question, and what it expects.
 */
export function formGate(cargo,id,input,language='en') {
   const state=cargo.forms[id],group=state.specs.find(s=>s.name===input||(s.any_of||[]).some(m=>m.name===input));
   const own=group.any_of?.find(m=>m.name===input)||group,spec={...group,...own};
   for(const key of ['question','question_es','question_from'])spec[key]=own[key]||group[key];
   let process='';const seen=new Set();
   for(let at=id;at&&cargo.forms[at]&&!seen.has(at);at=cargo.forms[at].parent){
      seen.add(at);const form=cargo.forms[at];
      if(form.process)process=form.process.replace(/\{\{(\w+)\}\}/g,(_,name)=>String(form.data?.[name]??form.values?.[name]??'')).replace(/\s+/g,' ').trim();
   }
   // an older declaration of a reason question names what is not wanted instead of a process
   const unwanted=own.response?.reason_for||own.response?.reason_for_from&&state.data?.[own.response.reason_for_from];
   if(!process&&unwanted)process='Cancelling '+unwanted;
   const expects=[own.response?.description||own.argument_description||own.label||own.name,own.reply_context].filter(Boolean).join(' ');
   return {process,question:formInputPrompt(cargo,id,input,spec,state.data||{},language),expects};
}
/** CONCERN: the description as the engine rendered it for this verdict (state.concernText), how to cancel (the global exit:
 * *, EXIT, SALIR), then the question again. */
export function formConcernLine(cargo,id,es) {
   const said=String(cargo?.forms?.[id]?.concernText||'').replace(/\s+/g,' ').trim(),end=!said||/[.!?]$/.test(said)?'':'.';
   return (said?said+end+' ':'')+cancelLine(cargo,es)+' ';
}
/**
 * Explicit retry wins. Otherwise acknowledge only an actual unrecognized answer, once per re-ask.
 * question_text / retry_text (and _es): the written-channel wording, used only when the conversation is not a call.
 */
export function formInputPrompt(cargo,id,input,spec,data={},language='en') {
   const es=language==='es',feedback=cargo.forms?.[id]?.feedback?.[input],text=!cargo?.voice;
   const written=(key)=>text?(es?(spec[key+'_text_es']||spec[key+'_text']):spec[key+'_text']):undefined;
   const question=spec.question_from&&(es?(data[spec.question_from+'_es']||data[spec.question_from]):data[spec.question_from]) || written('question') || (es?(spec.question_es||spec.question):spec.question) || '';
   const retry=written('retry') || (es?spec.retry_es:spec.retry);
   if(feedback==='partial')return es?'Continúe.':'Go on.';
   if(feedback==='street_name')return es?'¿Cuál es el nombre de la calle?':'What is the street name?';
   if(feedback==='email_ending'){const provider=String(cargo.forms?.[id]?.data?.['__email_'+input]||'').split('@')[1]||'';return es?`¿Qué sigue después de ${provider}? Por ejemplo, punto com.`:`What comes after ${provider}? For example, dot com.`;}
   // What a validator said about the last answer this turn (keepFormLine) leads the question.
   const lead=lineForms(cargo,id).flatMap(state=>state.lines||[]).map(x=>es?x.message_es||x.message:x.message).filter(Boolean).join('\n\n');
   const body=feedback==='first'?formFirstLine(cargo,id,input,es)+(retry||question)
      :feedback==='concern'?formConcernLine(cargo,id,es)+question
      :feedback&&retry?retry
      :(feedback==='miss'?sorryNotCaught(es?'es':'en',cargo):'')+question;
   return lead?lead+'\n\n'+body:body;
}
/** Whether an accepted input is acknowledged ("Got it, your amount."). A form declaring acknowledge: 'data' (jsfe 1.20.0,
 * owner 2026-10-31), or the nearest enclosing form that declares it, acknowledges only a value the caller supplied (digits,
 * email, phone, amount, identifier, account, text), never a pick among offered words (choice, pattern) to the question asked.
 * An input filled out of order is always acknowledged (owner 2026-11-02). Default: every input. */
const DATA_KINDS=new Set(['digits','email','phone','amount','identifier','account','text']);
export function formAcknowledges(cargo,reading) {
   const seen=new Set();let id=reading&&reading.form,mode='all';
   while(id&&cargo.forms?.[id]&&!seen.has(id)){seen.add(id);const state=cargo.forms[id];if(state.acknowledge){mode=state.acknowledge;break;}id=state.parent;}
   if(mode!=='data'||reading.out_of_order===true)return true;
   const state=cargo.forms[reading.form]||{},group=(state.specs||[]).find(s=>s.name===reading.name||s.any_of?.some(i=>i.name===reading.name));
   const spec=group?.any_of?.find(i=>i.name===reading.name)||group,kind=spec?.profile?.kind;
   return DATA_KINDS.has(kind);
}
/** The line a firm confirmation says when the ranker read a YES that is not the exact one (owner 2026-12-21): it names what the
 * flow declared it authorizes (a performer action's label, an input's confirm_action), never an assumed one. */
export function exactConfirmationLine(action,language) {
   const named=typeof action==='string'&&action.trim()?action.trim():'';
   return language==='es'?`Se requiere una confirmación exacta${named?' para '+named:''}.`:`Exact confirmation is required${named?' for '+named:''}.`;
}
/** What was said at a confirmation, for the flow: cargo.forms[id].confirmOutcome[input] ('__confirm' for the form's own
 * confirmation) = 'yes' | 'no' | 'soft_yes' | 'changed'. before_confirm may word the next question by it. */
export function recordConfirmOutcome(cargo,id,input,outcome) {
   const state=cargo.forms?.[id];if(!state)return true;
   if(outcome==='yes'||outcome==='no')delete state.replyRepeats;   // a definite answer starts the reply classes' counts again
   state.confirmOutcome ||= {};state.confirmOutcome[input]=String(outcome || '');return true;
}
/** An input's declaration in a form (its any_of members included), or {}. */
export function formInputSpec(cargo,id,input) {
   return ((cargo.forms?.[id]?.specs)||[]).reduce((all,i)=>all.concat([i],i.any_of||[]),[]).find(i=>i.name===input) || {};
}
export function consumeFormFeedback(cargo,id,input) {
   const state=cargo.forms?.[id];if(!state)return true;
   if(state.feedback)delete state.feedback[input];
   for(const form of lineForms(cargo,id))delete form.lines;   // said with this question
   return true;
}

/** Recovery refers to the actual owning root, and never permits a fresh attempt at an unknown action. */
export function formConversationOutcome(cargo,id,reason,failure=false,recoveryMode='resume') {
   const completed=formIncompleteOutcome(cargo,id,{outcome:'unresolved',reason});
   if(completed.owner&&['resolved','deflected'].includes(completed.outcome))return {outcome:completed.outcome,reason:completed.reason,recovery:{version:1,mode:'none',reason:completed.reason}};
   const seen=new Set();let state=cargo.forms?.[id],root=state;
   while(state&&!seen.has(state.id)){seen.add(state.id);root=state;state=cargo.forms?.[state.parent];}
   if(!root)return {outcome:'unresolved',reason,recovery:{version:1,mode:'none',reason}};
   const belongs=form=>{const visited=new Set();while(form&&!visited.has(form.id)){if(form.id===root.id)return true;visited.add(form.id);form=cargo.forms?.[form.parent];}return false;};
   const unknown=Object.values(cargo.forms||{}).filter(belongs).some(form=>Object.values(form.actions||{}).some(record=>['attempted','unknown'].includes(record.status)));
   const mode=unknown?'hold':recoveryMode,why=unknown?'action_result_unknown':completed.owner?completed.reason:reason;
   return {outcome:unknown?'unresolved':completed.owner?completed.outcome:failure?'unresolved':'pending',reason:why,recovery:{version:1,mode,reason:why,form:root.id,flow:root.definition}};
}

/** An explicit withdrawal retires the owning task; unknown actions remain held for reconciliation. */
export function cancelFormTask(cargo,id) {
 // A completed primary may own an optional follow-up with an unknown send result.
 // That completion does not permit withdrawing the unresolved action's evidence.
 let root=cargo.forms?.[id];const ancestors=new Set();
 while(root?.parent && cargo.forms?.[root.parent] && !ancestors.has(root.id)){ancestors.add(root.id);root=cargo.forms[root.parent];}
 if(root){
  const belongs=state=>{const seen=new Set();while(state&&!seen.has(state.id)){if(state.id===root.id)return true;seen.add(state.id);state=cargo.forms?.[state.parent];}return false;};
  const unknown=Object.values(cargo.forms || {}).filter(belongs).some(state=>Object.values(state.actions || {}).some(record=>['attempted','unknown'].includes(record.status)));
  if(unknown)return {outcome:'unresolved',reason:'action_result_unknown',recovery:{version:1,mode:'hold',reason:'action_result_unknown',form:root.id,flow:root.definition}};
 }
 const outcome=formConversationOutcome(cargo,id,'request_cancelled',false,'none');
 if(outcome.recovery.mode==='hold')return outcome;
 const owner=outcome.recovery.form || root?.id || id;
 closeFormInstance(cargo,owner,false);
 return {outcome:'resolved',reason:'request_cancelled',recovery:{version:1,mode:'none',reason:'request_cancelled'}};
}

/** The form that answers a whole NO said at this question: the nearest form up the chain (this one, or a sub-form's owner)
 * that declares `on_no`, when the question is not a yes/no or confirmation and does not read the NO itself. '' if none. */
export function formNoOwner(cargo,id,spec,answer) {
   const raw=String(answer ?? '').trim();
   if(!raw || !isWholeNo(raw) || !spec || spec.confirmation || spec.proposal)return '';
   if([spec,...(Array.isArray(spec.any_of)?spec.any_of:[])].some(s=>s && s.profile && readInputProfile(s.profile,raw,true)))return '';   // the question offers NO itself
   const seen=new Set();
   for(let f=id;f&&cargo.forms?.[f]&&!seen.has(f);f=cargo.forms[f].parent){seen.add(f);if(cargo.forms[f].on_no)return f;}
   return '';
}
