/** Shared identity protocols. Every conversational answer enters the ordinary FORM acceptance/matching pipeline. */
import {defineWorker,defineForm} from './contracts.js';
import {OTP_EXPIRY_MS} from '../helpers/otp-check.js';
// maskEmail is a standard function: these functions run as flow expressions too, where it is in scope by name.
import {maskEmail,emailAttempt,emailSaid} from '../helpers/contact.js';
// findNumbers/assignNumbers are standard functions too: otpDigits runs as a flow expression, where they are in scope by name.
import {findNumbers,assignNumbers} from '../helpers/numbers.js';
// an answer that tries to give an email is never a phone number (prod 2026-11-17); inlined, so it needs no host function
const emailTry=`(${emailAttempt.toString()})(contact_text)`;
const vars=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,{type:Array.isArray(v)?'array':v===null||typeof v==='object'?'object':typeof v,value:v}]));
const param=(name,description,type='string')=>({name,type,description});
const set=(id,variable,value)=>({id,type:'SET',variable,value});
const effect=(id,value)=>set(id,'noop',value);
const call=(id,value,parameters,callType='call')=>({id,type:'FLOW',value,callType,...(parameters?{parameters}:{})});
// REPLACE of a replaceTarget flow from below it: returns to its waiting frame (a local replace when the target is not marked).
const toParent=step=>({...step,toParent:true});
const when=(id,condition,step)=>({id,type:'CASE',branches:{[`condition: ${condition}`]:step,default:effect(id+'_skip','true')}});
const cases=(id,branches)=>({id,type:'CASE',branches});
const say=(id,value,value_es)=>({id,type:'SAY',value,value_es});
const end=id=>({id,type:'END'});
const expression=(fn,...args)=>`(${fn.toString()})(${args.join(',')})`;
const worker=(id,name,summary,extra)=>defineWorker({id,name,scope:'shared',description:summary,contract:{role:'worker',summary},...extra});
const otpMenuMessages=[];
const raw={name:'raw',label:'answer',label_es:'respuesta',argument_description:'An answer to the question',profile:{kind:'text'}};
// The caller's words as they are, which the named flow reads, checks and, when it finds nothing, asks the reply ranker about.
const rawFor=flow=>({...raw,checked_by:flow});
const SERVICE_RESULT='cargo.serviceAnswer';
function serviceAnswer(state, raw) {
   const values = {...state.values};
   const submittedFields = Object.keys(values).filter(name => state.accepted?.[name]?.origin === 'form_submission');
   // A form turn's text is a marker: the answer's text is the value submitted, which workers reading `raw` (the email
   // collector, the retry menu) then read as if it had been typed.
   const text = submittedFields.length ? String(values[submittedFields[0]]) : raw;
   return {raw:text, values, instance:state.id, ...(submittedFields.length ? {submittedFields} : {})};
}
function contactAnswer(answer) {
   // Use the accepted, named input when the contact was submitted through a form.
   for (const name of ['account', 'phone', 'email_address']) {
      if (answer.submittedFields?.includes(name)) return String(answer.values[name]);
   }
   return String(answer.raw || '');
}
const service=defineForm({id:'collect-service-answer',name:'CollectServiceAnswer',process:'Answering one question',description:'Collect one protocol answer against explicit profiles and the owning FORM ancestry; return its accepted readings and original text.',contract:{summary:'Shared FORM adapter for field-specific protocol services',result:{path:SERVICE_RESULT,type:'object'}},parameters:[param('profiles','Declared alternative input profiles','array'),param('question','English prompt'),param('question_es','Spanish prompt'),param('keypad','Keypad completion metadata','object'),param('prefill','An activation answer to validate through the same profiles'),param('context','Exit context'),param('context_es','Spanish exit context'),param('stop_path','State path that completes this protocol without another answer'),param('own_identifiers','This question reads identifiers itself: an owner form\'s identifier input never takes the answer','boolean')],extraVars:{profiles:[],question:'',question_es:'',keypad:null,prefill:'',context:'your request',context_es:'su solicitud',stop_path:'',service_initial:[],service_raw:'',service_chain:[],service_matches:null,service_prefilled:false},stop:'{{stop_path}}',close_on_stop:true,inputs:[{name:'answer',any_of:[raw],question_from:'question',answer_precheck:'service-answer-raw'}],
   before:[
      effect('service_declaration',"(function () {var state=cargo.forms[form_instance];state.data={question:question,question_es:question_es};state.specs=[{name:'answer',any_of:Array.isArray(profiles) && profiles.length?profiles:[{name:'raw',label:'answer',label_es:'respuesta',argument_description:'An answer to the question',profile:{kind:'text'}}],question_from:'question',digits:keypad,answer_precheck:'service-answer-raw',as_spoken:true,own_identifiers:own_identifiers===true||own_identifiers==='true'}];return true;})()"),
      set('service_chain','service_chain','formInputChain(cargo.forms,form_instance,cargo)'),
      set('service_prefill','service_matches',"prefill ? enrichFormMatches(matchInputs(prefill,service_chain,{form:form_instance,names:cargo.forms[form_instance].specs[0].any_of.map(function(f){return f.name;})},''),service_chain,form_instance,cargo.forms[form_instance].specs[0].any_of.map(function(f){return f.name;}),'answer') : {hits:[],ambiguous:[]}"),
      when('service_prefill_ambiguous','service_matches.ambiguous.length > 0',call('service_prefill_clarify','disambiguate-input',{readings:'{{service_matches.ambiguous}}',hits:'{{service_matches.hits}}'})),
      when('service_accept_prefill','!service_matches.ambiguous.length && service_matches.hits.length > 0',call('service_accept_initial','collect-input-accept',{hits:'{{service_matches.hits}}'})),
      set('service_prefill_taken','service_prefilled',"!!prefill && nextFormInput(cargo.forms[form_instance],cargo) === ''"),
      set('service_context','exit_context','context'),set('service_context_es','exit_context_es','context_es')],
   after:[effect('service_return',"(cargo.serviceAnswer="+expression(serviceAnswer,'cargo.forms[form_instance]', "service_prefilled ? prefill : String(cargo.choiceText || '')")+",true)")]});
/** Bind an idempotent gate lifecycle marker to its owning task, independent of the authentication protocol. */
export function setTaskGate(cargo,form,gate,active) {
   const state=cargo.forms && cargo.forms[form];
   const owner=state && cargo.forms[state.task];
   if(!owner || !gate)return false;
   if(active){owner.activeGates ||= {};owner.activeGates[gate]=true;}
   else if(owner.activeGates){delete owner.activeGates[gate];if(!Object.keys(owner.activeGates).length)delete owner.activeGates;}
   return true;
}
const taskGate=worker('task-gate','TaskGate','Mark the lifecycle of a task-owned gate so private provider questions wait for the existing gate rather than opening another.',{
   scope:'isolated',parameters:[param('form','Owning FORM instance'),param('gate','Stable gate service identifier'),param('active','Whether this gate is active','boolean')],
   variables:vars({form:'',gate:'',active:false}),contract:{role:'worker',summary:'Task-owned gate lifecycle for deferred provider requests'},
   steps:[effect('task_gate_state',expression(setTaskGate,'cargo','form','gate','active === true || active === \'true\''))]
});
const rawTransport=worker('service-answer-raw','ServiceAnswerRaw','Leave protocol commands to their owning service rather than the generic menu transport.',{parameters:[param('answer','Raw answer')],steps:[set('service_raw_key','answer_key',"'service:raw'")]});

/** Normalize spoken digits without interpreting numbers embedded in unrelated words. */
export function serviceDigits(text) {
   const words={zero:'0',cero:'0',one:'1',uno:'1',two:'2',dos:'2',three:'3',tres:'3',four:'4',cuatro:'4',five:'5',cinco:'5',six:'6',seis:'6',seven:'7',siete:'7',eight:'8',ocho:'8',nine:'9',nueve:'9'};
   return String(text || '').replace(/[a-záéíóúñ]+/gi,word=>Object.hasOwn(words,word.toLowerCase())?words[word.toLowerCase()]:word);
}
export function otpDigits(text) {
   // The code is ONE complete six-digit number, or the caller's restart of it ("57. 57, 21, 80.", or said twice), read by the
   // number finder (owner 2026-11-19). The OTP form reads the result three ways: six characters verify; any other non-empty
   // result says "I was expecting a 6-digit code" and counts a format miss (ended at 3); '' is no code given, read by the reply
   // ranker. Fewer than four digits in the whole answer are no attempt at a code ("No tengo los 6 dígitos", "un pago de 62
   // centavos"; owner 2026-12-02). Any other answer returns the digits it holds, except pieces separated by words that glue to
   // six: they are never a code ("572 and then 180" is "572180?", a format miss). Runs inside a flow expression, so
   // findNumbers/assignNumbers are the standard functions.
   const numbers=findNumbers(String(text || '')),read=assignNumbers(numbers,[{name:'code',kind:'digits',min:6}]);
   if(read.values.code)return read.values.code;
   const digits=numbers.map(n=>n.value).join('');
   return digits.length<4?'':digits.length===6?digits+'?':digits;
}
export function contactPrompt(cargo,options,callerAllowed,partial=false,es=false) {
   // What the contact is on file with: "your account" unless the flow asking names it (on_file, e.g. "your booking"). Inlined into flows.
   const onFile=(o,spanish)=>(spanish?o.on_file_es:o.on_file) || (spanish?'su cuenta':'your account');
   // to_reach: the contact is only how the caller is reached, so no account is implied (owner 2026-12-25).
   const which=(o,spanish)=>o.to_reach === true?(spanish?'donde podamos comunicarnos con usted':'where we can reach you'):(spanish?'asociado con ':'associated with ')+onFile(o,spanish);
   if(partial)return es?'Continúe.':'Go on.';
   const verb=es?cargo.verb_es:cargo.verb;const account=options.account_pattern?(es?options.account_name_es || options.account_name:options.account_name):'';
   const alternative=account?(es?', o ':', or ')+account:'';
   const lead=cargo.contactIntroSkip || options.fromMenu?'':(es?options.intro_es || options.intro:options.intro)||'';
   const key=cargo.voice?(es?callerAllowed?' seguido de la tecla numeral':' seguido de la tecla numeral si se ingresó usando el teclado de marcación':callerAllowed?' followed by the pound key':' followed by the pound key if entered using the dial pad'):'';
   const question=callerAllowed?(es?`Para usar su identificador de llamadas, por favor ${verb} sí. De lo contrario, por favor ${verb}${cargo.voice?' o ingrese':''} el teléfono o correo electrónico ${which(options,true)}${alternative}${key}.`:`To use your caller id, please ${verb} yes. Otherwise, please ${verb}${cargo.voice?' or enter':''} the phone or email ${which(options,false)}${alternative}${key}.`):(es?`Por favor ${verb}${cargo.voice?' o ingrese':''} el teléfono o correo electrónico ${which(options,true)}${alternative}${key}.`:`Please ${verb}${cargo.voice?' or enter':''} the phone or email ${which(options,false)}${alternative}${key}.`);
   return (lead?lead+' ':'')+question+(es?` Para salir en cualquier momento, puede ${cargo.voice?'presionar la tecla de asterisco o decir':'escribir'} SALIR.`:` To exit anytime you can ${cargo.voice?'press the asterisk key or ':''}${verb} EXIT.`);
}
const contactParams=[param('retry_flow','Retry destination'),param('cancel_flow','Exit destination'),param('cell_number','Phone already supplied'),param('email','Email already supplied'),param('acct_number','Account identifier already supplied'),param('account_pattern','Tenant account identifier pattern'),param('account_name','English account identifier label'),param('account_name_es','Spanish account identifier label'),param('account_shape','Tenant keypad identifier shapes','array'),param('intro','English introduction'),param('intro_es','Spanish introduction'),param('on_file','What the contact is on file with, e.g. your booking (default: your account)'),param('on_file_es','The same in Spanish, e.g. su cita'),param('caller_on_file','yes, no or unknown caller-ID eligibility'),param('retry_call_type','Retry destination invocation policy'),param('validate_flow','Contact existence validator'),param('merge_partials','Allow split account identifiers','boolean'),param('no_account','The asking flow also serves a customer who has no account: saying so ends the question with cargo.contactKind no_account and no contact (default: the question is asked again)','boolean'),param('to_reach','The contact is only how the caller is reached: the question and its retries ask for a phone or email where we can reach them, not one on an account (default: one on the account)','boolean'),param('parent_form','Owning task FORM instance'),param('contact_options','Internal options across protocol transitions','object'),param('retrying','Retry-menu continuation','boolean'),param('gce_partial','Internal split identifier continuation','boolean'),param('gce_rejected','Internal rejected contact continuation','boolean'),param('gce_missed','Internal misread contact continuation','boolean'),param('gce_alternative','Internal: another contact from the same answer, tried after one not on file','boolean')];
const contactDefaults={retry_flow:'authenticate-user',cancel_flow:'contact-support',cell_number:'',email:'',acct_number:'',account_pattern:'',account_name:'',account_name_es:'',account_shape:[],intro:'',intro_es:'',on_file:'',on_file_es:'',caller_on_file:'',retry_call_type:'reboot',validate_flow:'',merge_partials:false,no_account:false,to_reach:false,parent_form:'',contact_options:null,retrying:false,gce_partial:false,gce_rejected:false,gce_missed:false,gce_alternative:false,contact_pending_index:-1,contact_next:null,contact_alt_cell:'',contact_alt_mail:'',contact_allowed:false,contact_prefill:'',contact_partial:false,contact_text:'',contact_digits:'',contact_mail:'',contact_phone:'',contact_id:null,contact_profiles:[],contact_keypad:null,contact_question:'',contact_question_es:'',contact_check_key:'',contact_new_question:false,contact_error:'',contact_error_es:'',contact_kind:''};
const contactProfiles=[{name:'phone',label:'phone number',label_es:'número de teléfono',profile:{kind:'phone'}},{name:'email_address',label:'email address',label_es:'correo electrónico',profile:{kind:'email'}},{name:'account',label:'account number',label_es:'número de cuenta',profile:{kind:'identifier'}},
   // The caller names which kind they will give ("Correo", prod 2026-12-12 CAad5b36): the question's own answer, so an outer
   // choice with the same word (the payment route's LINK "correo") is not read out of order; the question is asked again.
   {name:'contact_named',label:'contact kind',label_es:'tipo de contacto',form_client:false,profile:{kind:'choice',choices:[
      {key:'email',exact:true,phrases:['email','e-mail','mail','email address','my email','my email address','correo','correo electrónico','correo electronico','mi correo','mi correo electrónico','mi correo electronico','el correo','el correo electrónico','el correo electronico']},
      {key:'phone',exact:true,phrases:['phone','phone number','my phone','my phone number','cell','cell phone','my cell','teléfono','telefono','mi teléfono','mi telefono','número de teléfono','numero de telefono','mi número de teléfono','mi numero de telefono','celular','mi celular','el teléfono','el telefono']}]}},
   {...rawFor('get-cell-or-email'),form_client:false}];
const contactReplay=(id,extra={})=>call(id,'get-cell-or-email',{contact_options:'{{contact_options}}',cell_number:'',email:'',acct_number:'',...extra},'replace');
// One answer that is no contact never ends the question (owner 2026-11-11): it is asked again, led by why, and only the
// third miss in a row offers the retry menu.
const contactMiss=id=>call(id,'contact-misread',{contact_options:'{{contact_options}}',error_message:'{{contact_error}}',error_message_es:'{{contact_error_es}}'},'replace');
const contactMenu=id=>call(id,'generic-retry-with-options',{error_message:'{{contact_error}}',error_message_es:'{{contact_error_es}}',retry_flow:'{{contact_options.retry_flow}}',cancel_flow:'{{contact_options.cancel_flow}}',capture_patterns:'{{cargo.authCapture}}',retry_call_type:'{{contact_options.retry_call_type}}',parent_form:'{{contact_options.parent_form}}',contact_options:'{{contact_options}}',gce_menu:true},'replace');
// The same settings govern which identifiers the question accepts and what the model can extract.
function contactOffers(options,cargo,caller) {
   const kinds=options.account_pattern?'phone number, email address or account number':'phone number or email address';
   const choices=[
      {key:'gives_contact',label:'provides an actual '+kinds+', including a replacement value',parameters:contactArguments(cargo.voice).concat(options.account_pattern ? [{name:'account_number',type:'string',description:'The account number the caller gave, as said; empty if none.'}] : [])},
      {key:'no_identifier',label:(options.no_account===true?'has an account but ':'')+'does not know or cannot supply the requested contact details'+(options.account_pattern?' or account number':'')+(options.to_reach===true && !options.no_account?', including when they lack an account':'')},
      {key:'other_contact',label:'offers a different phone number or email without giving the value yet'},
      {key:'__agent',label:'speak with a person (a live agent)'},
      {key:'exit',label:'does not want to continue and stops here'}
   ];
   if(caller)choices.push({key:'decline_caller',label:'declines using the calling number itself. Saying they have no account is a separate issue'});
   if(callerTextNumber(cargo))choices.push({key:'text',label:'continue the conversation by text message'});
   if(options.no_account===true)choices.push({key:'no_account',label:'says there is no account: they never had one, or are not an account customer'});
   return choices;
}

/** The line a ranked pick at the contact question is answered with, before the question again (owner 2026-11-18). */
export function rankedContactLine(kind,options,cargo,es=false) {
   const verb=es?cargo.verb_es:cargo.verb;
   const account=options.account_pattern?(es?options.account_name_es || options.account_name:options.account_name):'';
   if(kind==='other_contact')return es?`Claro, ${verb} ese teléfono o correo electrónico.`:`Sure, ${verb} that phone number or email.`;
   if(options.to_reach === true)return es?'No hay problema. Sirve cualquier teléfono o correo electrónico donde podamos comunicarnos con usted.':'No problem. Any phone number or email where we can reach you works.';
   return es?`No hay problema. Sirve cualquier teléfono o correo electrónico de su cuenta${account?', o '+account:''}.`:`No problem. Any phone number or email on your account works${account?', or '+account:''}.`;
}
export function contactError(kind,options,es=false) {
   // What the contact is on file with: "your account" unless the flow asking names it (on_file, e.g. "your booking"). Inlined into flows.
   const onFile=(o,spanish)=>(spanish?o.on_file_es:o.on_file) || (spanish?'su cuenta':'your account');
   const account=options.account_pattern?(es?options.account_name_es || options.account_name:options.account_name):'';
   const reach=options.to_reach === true;
   if(kind==='international' && reach)return es?'Un número fuera de EE. UU. y Canadá no se puede usar aquí. Por favor indique un correo electrónico'+(account?', o '+account:'')+', o un celular de EE. UU. o Canadá.':"A number outside the US and Canada can't be used here. Please give an email"+(account?', or '+account:'')+', or a US or Canadian mobile number.';
   if(kind==='international')return es?"Un número fuera de EE. UU. y Canadá no se puede usar aquí. Por favor indique el correo de su cuenta"+(account?', o '+account:'')+", o un celular de EE. UU. o Canadá.":"A number outside the US and Canada can't be used here. Please give the email on your account"+(account?', or '+account:'')+", or a US or Canadian mobile number.";
   if(kind==='invalid_email')return es?'Lo siento, no entendí el correo electrónico completo, por ejemplo: nombre arroba gmail punto com.':"Sorry, I didn't get the whole email address, for example: name at gmail dot com.";
   // A number said alone that is no identifier (owner 2026-11-25). Named an account number: the tenant's account shape, said.
   if(kind==='invalid_account'){
      const shapes=options.account_shape || [],first=[...new Set(shapes.flatMap(shape=>String(shape.first || '').split('')))],lengths=[...new Set(shapes.flatMap(shape=>shape.lengths || []))].sort((a,b)=>a-b);
      const list=(items,or)=>items.length>1?items.slice(0,-1).join(', ')+' '+or(items[items.length-1])+' '+items[items.length-1]:String(items[0]);
      return es?'Ese no es un número de cuenta válido. Los números de cuenta empiezan con '+list(first,()=>'o')+' y tienen '+list(lengths,n=>/^(8|11)/.test(String(n))?'u':'o')+' dígitos.':"That isn't a valid account number. Account numbers start with "+list(first,()=>'or')+' and are '+list(lengths,()=>'or')+' digits long.';
   }
   if(kind==='invalid_number')return options.account_pattern?(es?'Esto no parece ser un número de teléfono o de cuenta válido. Por favor revíselo e intente de nuevo.':"This doesn't seem to be a valid phone or account number. Please check it and try again."):(es?'Esto no parece ser un número de teléfono válido. Por favor revíselo e intente de nuevo.':"This doesn't seem to be a valid phone number. Please check it and try again.");
   return es?'Lo siento, necesito el teléfono o correo electrónico '+(reach?'donde podamos comunicarnos con usted':'asociado con '+onFile(options,true))+(account?', o '+account:'')+' para continuar.':'Sorry, I do need the phone or email '+(reach?'where we can reach you':'associated with '+onFile(options,false))+(account?', or '+account:'')+' to proceed.';
}

/** The contact was not on file (owner 2026-12-11): an email is read back in full, so a caller can hear what was looked up
 * (on a call letter by letter, with at / dot / underscore / dash spoken). */
export function contactNotFound(tried,kind,address,voice,es=false) {
   const both=(tried || []).length > 1,mail=String(address || '');
   // emailSaid is a standard function: this runs as a flow expression, where it is in scope by name
   const said=emailSaid(mail,voice,es);
   if(both)return mail?(es?'No encontré una cuenta con ese número de teléfono ni con el correo '+said+'.':'I could not find an account with that phone number or with the email '+said+'.'):(es?'No encontré una cuenta con ese número de teléfono ni con ese correo.':'I could not find an account with that phone number or that email.');
   if(kind === 'email')return mail?(es?'No encontré una cuenta con el correo '+said+'.':'I could not find an account with the email '+said+'.'):(es?'No encontré una cuenta con ese correo.':'I could not find an account with that email.');
   return es?'No encontré una cuenta con ese número de teléfono.':'I could not find an account with that phone number.';
}

/** The other phones and emails one answer holds (owner 2026-11-27): a contact card with several boxes filled, or "email and
 * phone" typed together. Only one is looked up first (account, then phone, then email); when it is not on file these are tried
 * in turn (phone, then email), each at most once, before the caller hears that none was found. */
export function contactAlternatives(answer,kind,phone,mail) {
   const values=answer && answer.values || {},text=String(answer && answer.raw || ''),out=[];
   const add=(k,value)=>{const v=String(value || '').trim();if(!v)return;const key=k==='email'?v.toLowerCase():v.replace(/\D/g,'').slice(-10);
      if((k==='phone' && kind==='phone' && key===String(phone).replace(/\D/g,'').slice(-10)) || (k==='email' && kind==='email' && key===String(mail).toLowerCase()))return;
      if(!out.some(a=>a.kind===k && a.key===key))out.push({kind:k,value:k==='phone'?key:v,key});};
   add('phone',readPhone(String(values.phone || '')));add('phone',readPhone(text));
   add('email',values.email_address?readEmail(String(values.email_address)):'');add('email',readEmail(text,{written:true}));
   return out;
}

/** A phone, email or account number the reply ranker extracted from the caller's sentence (owner 2026-11-25), kept only when
 * the caller's own words hold it (its digits in the spoken digits, the email's name in the text) and it is a valid identifier. */
export function contactGiven(reply,spoken,text,options) {
   const args=reply && reply.arguments || {},digits=String(spoken || '').replace(/\D/g,'');
   const grounded=value=>{const d=String(value || '').replace(/\D/g,'');return d.length>=7 && digits.includes(d)?d:'';};
   const account=options.account_pattern?grounded(args.account_number):'';
   if(account && new RegExp(options.account_pattern).test(account))return {acct_number:account,cell_number:'',email:''};
   const phone=grounded(args.phone);
   if(phone && validatePhone(phone))return {acct_number:'',cell_number:phone.slice(-10),email:''};
   // the email the ranker wrote from the caller's words is used as written when it is a whole address (owner 2026-12-11: a
   // spoken email is the ranker's to write; the lookup confirms it, and a miss reads the address back in full)
   const mail=args.email?readEmail(String(args.email),{written:true}):'';
   if(mail)return {acct_number:'',cell_number:'',email:String(mail)};
   return null;
}

const contact=worker('get-cell-or-email','GetCellOrEmail','Identify a supplied contact or account number; collect missing data through a FORM, with caller-ID eligibility and bounded contact validation.',{
   parameters:contactParams,variables:vars({...contactDefaults,contact_profiles_base:contactProfiles,contact_named_options:null,contact_dropped_options:null,contact_rank_asked:'',contact_rank_offers:[],contact_rank_reply:null,contact_rank_kind:'',contact_rank_options:null,contact_rank_first:false,contact_given:null,contact_number_words:['account','number','cuenta','numero','número','phone','telephone','cell','teléfono','telefono','celular','yes','yeah','si','sí','it','es','is','was','era'],contact_names_account:['número de cuenta','numero de cuenta','mi número de cuenta','mi numero de cuenta','con mi número de cuenta','con mi numero de cuenta','con el número de cuenta','con el numero de cuenta','account number','my account number','with my account number','with the account number']}),contract:{role:'collector',summary:'Contact identification with FORM ancestry',result:{paths:['cell_number','email','acct_number','cargo.contactKind','cargo.contactValue'],type:'object'}},
   steps:[
      // a caller flow's own entry (no carried options, no retry menu) is a new contact question
      set('identity_contact_new_question','contact_new_question',"!contact_options && !(retrying === true || retrying === 'true')"),
      set('identity_contact_options','contact_options',"contact_options || (retrying && cargo.contactOptions ? Object.assign({},cargo.contactOptions,{fromMenu:true,intro:'',intro_es:''}) : {retry_flow:retry_flow || 'authenticate-user',cancel_flow:cancel_flow || 'contact-support',account_pattern:account_pattern,account_name:account_name,account_name_es:account_name_es,account_shape:account_shape,intro:intro,intro_es:intro_es,on_file:on_file,on_file_es:on_file_es,caller_on_file:caller_on_file,retry_call_type:retry_call_type || 'reboot',validate_flow:validate_flow,merge_partials:merge_partials === true || merge_partials === 'true',no_account:no_account === true || no_account === 'true',to_reach:to_reach === true || to_reach === 'true',parent_form:parent_form})"),
      // options carried from an earlier verification may name a task the caller has since closed; opening under it fails
      set('identity_contact_live_parent','contact_options',"contact_options.parent_form && !(cargo.forms && cargo.forms[contact_options.parent_form]) ? Object.assign({},contact_options,{parent_form:''}) : contact_options"),
      effect('identity_contact_remember','(cargo.contactOptions=contact_options,cargo.authCapture=[{variable:"cell_number",reader:"phone"},{variable:"email",reader:"email"}].concat(contact_options.account_pattern?[{variable:"acct_number",reader:"account",regex:contact_options.account_pattern}]:[]),true)'),
      when('identity_contact_new_rejection_series','!gce_rejected',effect('identity_contact_rejections_reset','(cargo.gceRejects=0,true)')),
      when('identity_contact_new_miss_series','!gce_missed',effect('identity_contact_misses_reset','(cargo.gceMisses=0,cargo.gceRanked=false,true)')),
      set('identity_contact_partial','contact_partial',"!!(contact_options.merge_partials && gce_partial && cargo.gcePartial)"),
      when('identity_contact_partial_reset','!contact_partial',effect('identity_contact_partial_forget',"(cargo.gcePartial='',true)")),
      set('identity_contact_allowed','contact_allowed',"!!cargo.callerId && !callerIsInternational(cargo) && !cargo.callerDeclined && contact_options.caller_on_file !== 'no'"),
      set('identity_contact_prefill','contact_prefill',"String(acct_number || cell_number || email || (!contact_partial && contact_allowed && contact_options.caller_on_file === 'yes' ? cargo.callerId : ''))"),
      // a question answered from what is already known (the caller ID, a contact given) is never spoken: its intro (why the
      // account is needed) leads the verification code question instead (otpPrompt). A spoken question said it (or had none).
      effect('identity_contact_intro_unsaid',"(!contact_prefill ? (cargo.otpIntro='',cargo.otpIntro_es='') : contact_options.intro && !cargo.contactIntroSkip && !contact_options.fromMenu ? (cargo.otpIntro=String(contact_options.intro),cargo.otpIntro_es=String(contact_options.intro_es || contact_options.intro)) : true,true)"),
      effect('identity_contact_preselected',"(acct_number || cell_number || email ? true : (cargo.callerPreselected=!!(contact_prefill && contact_options.caller_on_file === 'yes')),true)"),
      set('identity_contact_profiles','contact_profiles',"contact_profiles_base.filter(function (field) {return field.name !== 'account' || !!contact_options.account_pattern;}).map(function (field) {return field.name === 'account' ? Object.assign({},field,{profile:{kind:'identifier',pattern:contact_options.account_pattern}}) : field;}).concat(contact_allowed ? [{name:'caller_decision',label:'caller ID choice',label_es:'opción del identificador de llamadas',profile:{kind:'choice',choices:[{key:'yes',phrases:['1','yes','si','sí'],exact:true,form_client:{label:'Yes',label_es:'Sí'}},{key:'no',phrases:['no','nope','nah'],exact:true,form_client:{label:'No',label_es:'No'}}]}}] : [])"),
      set('identity_contact_keypad','contact_keypad',"(function () {var shapes=[{first:'23456789',lengths:[10]},{first:'1',lengths:[11]}].concat(contact_options.account_shape || []);if(contact_partial){var left=[];(contact_options.account_shape || []).forEach(function(s){(s.lengths || []).forEach(function(n){var rest=n-String(cargo.gcePartial).length;if(rest>0 && left.indexOf(rest)<0)left.push(rest);});});return {min:1,max:12,autoSubmitMs:3000,complete:[{first:'0123456789',lengths:left.sort(function(a,b){return a-b;})}]};}return {min:7,max:12,autoSubmitMs:3000,autoSubmitChars:contact_allowed?['1']:[],complete:shapes};})()"),
      set('identity_contact_question','contact_question',expression(contactPrompt,'cargo','contact_options','contact_allowed','contact_partial')),
      set('identity_contact_question_es','contact_question_es',expression(contactPrompt,'cargo','contact_options','contact_allowed','contact_partial','true')),
      call('identity_contact_collect','collect-service-answer',{profiles:'{{contact_profiles}}',question:'{{contact_question}}',question_es:'{{contact_question_es}}',keypad:'{{contact_keypad}}',prefill:'{{contact_prefill}}',parent_form:'{{contact_options.parent_form}}',context:'account verification',context_es:'verificación de cuenta'}),
      set('identity_contact_answer','contact_text',expression(contactAnswer,'cargo.serviceAnswer')),
      set('identity_contact_spoken','contact_digits',`(${serviceDigits.toString()})(contact_text)`),
      set('identity_contact_piece','contact_digits',"!/@/.test(contact_text) && !readEmail(contact_text) && !"+emailTry+" && /^[^0-9]*[0-9][0-9\\s.,-]*[^0-9]*$/.test(contact_digits) ? contact_digits.replace(/\\D/g,'') : ''"),
      set('identity_contact_join','contact_text',"contact_partial && contact_digits ? String(cargo.gcePartial)+contact_digits : contact_text"),
      set('identity_contact_join_digits','contact_digits',"contact_partial && contact_digits ? String(cargo.gcePartial)+contact_digits : contact_digits"),effect('identity_contact_piece_consumed',"(cargo.gcePartial='',cargo.contactIntroSkip=false,true)"),
      when('identity_contact_split',"contact_options.merge_partials && contact_digits && (contact_options.account_shape || []).some(function(s){return String(s.first || '').includes(contact_digits.charAt(0)) && contact_digits.length < Math.min.apply(null,s.lengths || [0]);})",effect('identity_contact_hold','(cargo.gcePartial=contact_digits,true)')),
      when('identity_contact_split_continue','!!cargo.gcePartial',contactReplay('identity_contact_next_piece',{gce_partial:true,gce_rejected:'{{gce_rejected}}'})),
      when('identity_contact_split_overshoot',"contact_partial && contact_digits.length > (contact_options.account_shape || []).reduce(function(max,s){return Math.max(max,Math.max.apply(null,s.lengths || [0]));},0)",call('identity_contact_restart_split','contact-split-failed',{contact_options:'{{contact_options}}'},'replace')),
      set('identity_contact_identifier','contact_id',"contact_options.account_pattern ? readIdentifier(contact_text,contact_options.account_pattern) : null"),
      set('identity_contact_phone','contact_phone',"readPhone(contact_text)"),set('identity_contact_email','contact_mail','readEmail(contact_text,{written:true})'),
      set('identity_contact_classify','contact_kind',"contact_id && contact_id.kind === 'account' ? 'account' : contact_phone ? 'phone' : contact_mail ? 'email' : contact_options.account_pattern && !contact_digits && matchesChoice(contact_text,contact_names_account) ? 'names_account' : !contact_digits && cargo.serviceAnswer && ['email','phone'].includes(cargo.serviceAnswer.values && cargo.serviceAnswer.values.contact_named) ? 'names_contact' : readInternationalPhone(contact_text) ? 'international' : isAgentRequest(contact_text) ? 'agent' : isExitRequest(contact_text) ? 'exit' : "+emailTry+" ? (cargo.voice ? 'unmapped' : 'invalid_email') : contact_allowed && cargo.serviceAnswer && cargo.serviceAnswer.values.caller_decision === 'no' ? 'decline' : contact_allowed && cargo.serviceAnswer && cargo.serviceAnswer.values.caller_decision === 'yes' ? 'caller' : contact_digits ? (isReaderFiller(contact_text,contact_number_words) ? (contact_options.account_pattern && (contact_options.account_shape || []).length && /\\b(?:account|cuenta)\\b/i.test(contact_text) ? 'invalid_account' : 'invalid_number') : 'unmapped') : /[a-záéíóúñü]/i.test(contact_text) ? 'unmapped' : 'invalid'"),
      set('identity_contact_named','contact_named_options',"contact_kind === 'names_contact' ? Object.assign({},contact_options,{fromMenu:false,intro:cargo.serviceAnswer.values.contact_named === 'email' ? 'Sure, your email.' : 'Sure, your phone number.',intro_es:cargo.serviceAnswer.values.contact_named === 'email' ? 'Claro, su correo electrónico.' : 'Claro, su número de teléfono.'}) : Object.assign({},contact_options,{fromMenu:false,intro:'Sure, your account number.',intro_es:'Claro, su número de cuenta.'})"),
      // a caller number known to be on file is offered, never taken in place of a contact the caller gave
      set('identity_contact_dropped','contact_dropped_options',"Object.assign({},contact_options,{caller_on_file:contact_options.caller_on_file === 'no' ? 'no' : ''})"),
      set('identity_contact_error','contact_error',expression(contactError,'contact_kind','contact_options')),set('identity_contact_error_es','contact_error_es',expression(contactError,'contact_kind','contact_options','true')),
      // An unresolved reply may still supply a contact, for example a spoken email.
      set('identity_contact_rank_asked','contact_rank_asked',"language === 'es' ? contact_question_es : contact_question"),
      set('identity_contact_rank_offers','contact_rank_offers',expression(contactOffers,'contact_options','cargo','contact_allowed && !contact_partial')),
      set('identity_contact_rank_clear','contact_rank_reply','null'),
      cases('identity_contact_route',{
         "condition: contact_kind === 'agent'":call('identity_contact_agent','live-agent-requested',undefined,'reboot'),
         "condition: contact_kind === 'exit'":call('identity_contact_exit','{{contact_options.cancel_flow}}',undefined,'reboot'),
         "condition: contact_kind === 'decline'":call('identity_contact_declined','contact-caller-declined',{contact_options:'{{contact_options}}'},'replace'),
         // The caller names the account number without giving it yet (prod 2026-10-25 13:58: "número de cuenta" got the
         // failure menu, and the number keyed next was taken for other fields): the question again, acknowledged.
         "condition: contact_kind === 'names_account'":contactReplay('identity_contact_names_account',{contact_options:'{{contact_named_options}}'}),
         "condition: contact_kind === 'names_contact'":contactReplay('identity_contact_names_contact',{contact_options:'{{contact_named_options}}'}),
         "condition: contact_kind === 'international'":contactMiss('identity_contact_international'),
         "condition: contact_kind === 'invalid_account'":contactMiss('identity_contact_invalid_account'),
         "condition: contact_kind === 'invalid_number'":contactMiss('identity_contact_invalid_number'),
         "condition: contact_kind === 'invalid_email'":contactMiss('identity_contact_invalid_email'),
         // a contact given as an argument is no reply to rank: one that is no contact is dropped and the question asked (prod 2026-12-25)
         "condition: contact_kind === 'unmapped' && !!(acct_number || cell_number || email)":contactReplay('identity_contact_argument_dropped',{contact_options:'{{contact_dropped_options}}'}),
         "condition: contact_kind === 'unmapped'":{id:'identity_contact_off_topic',type:'DISPATCH',onResponse:'continue',responseContext:'Current question: {{contact_rank_asked}}',responseChoices:'contact_rank_offers',responseVariable:'contact_rank_reply',outcome:'unresolved',reason:'auth_prompt_off_topic'},
         "condition: contact_kind === 'invalid'":contactMiss('identity_contact_missing'),default:effect('identity_contact_typed','true')}),
      set('identity_contact_rank_read','contact_rank_kind',"contact_kind === 'unmapped' && contact_rank_reply && contact_rank_reply.key ? String(contact_rank_reply.key) : ''"),
      // Keep a leading refusal from re-offering caller ID, without swallowing the rest of the reply.
      when('identity_contact_decline_prefix',"contact_kind === 'unmapped' && contact_allowed && /^(?:no|nope|nah)\\b/i.test(contact_text.trim()) && !/[0-9@]/.test(contact_text)",set('identity_contact_hide_caller','contact_options',"Object.assign({},contact_options,{caller_on_file:'no'})")),
      set('identity_contact_rank_options','contact_rank_options',"['no_identifier','other_contact'].includes(contact_rank_kind) ? Object.assign({},contact_options,{fromMenu:false,intro:"+expression(rankedContactLine,'contact_rank_kind','contact_options','cargo')+",intro_es:"+expression(rankedContactLine,'contact_rank_kind','contact_options','cargo','true')+"}) : null"),
      // the first such pick in a row is answered and asked again; a second counts as a miss, with the same line
      set('identity_contact_rank_first','contact_rank_first','!!contact_rank_options && !cargo.gceRanked'),
      effect('identity_contact_rank_mark','(contact_rank_options ? cargo.gceRanked=true : true,true)'),
      set('identity_contact_rank_line','contact_error','contact_rank_options ? contact_rank_options.intro : contact_error'),set('identity_contact_rank_line_es','contact_error_es','contact_rank_options ? contact_rank_options.intro_es : contact_error_es'),
      set('identity_contact_given','contact_given',"contact_rank_kind === 'gives_contact' ? "+expression(contactGiven,'contact_rank_reply',`(${serviceDigits.toString()})(contact_text)`,'contact_text','contact_options')+" : null"),
      set('identity_contact_given_line','contact_error',"contact_rank_kind === 'gives_contact' && !contact_given ? (contact_rank_reply.arguments && contact_rank_reply.arguments.email ? "+expression(contactError,"'invalid_email'",'contact_options')+" : "+expression(contactError,"'invalid_number'",'contact_options')+") : contact_error"),set('identity_contact_given_line_es','contact_error_es',"contact_rank_kind === 'gives_contact' && !contact_given ? (contact_rank_reply.arguments && contact_rank_reply.arguments.email ? "+expression(contactError,"'invalid_email'",'contact_options','true')+" : "+expression(contactError,"'invalid_number'",'contact_options','true')+") : contact_error_es"),
      // A classified response is not authority to abandon identification: the question again, then the bounded recovery menu.
      cases('identity_contact_unmapped_retry',{
         // a valid identifier the ranker found in the caller's words is the answer; one that is not valid is a miss, with why
         "condition: contact_rank_kind === 'gives_contact' && !!contact_given":contactReplay('identity_contact_rank_given',{acct_number:'{{contact_given.acct_number}}',cell_number:'{{contact_given.cell_number}}',email:'{{contact_given.email}}'}),
         "condition: contact_rank_kind === 'gives_contact'":contactMiss('identity_contact_rank_given_invalid'),
         "condition: contact_rank_kind === 'decline_caller'":call('identity_contact_rank_declined','contact-caller-declined',{contact_options:'{{contact_options}}'},'replace'),
         "condition: contact_rank_kind === '__agent'":call('identity_contact_rank_agent','live-agent-requested',undefined,'reboot'),
         "condition: contact_rank_kind === 'exit'":call('identity_contact_rank_exit','{{contact_options.cancel_flow}}',undefined,'reboot'),
         "condition: contact_rank_kind === 'text'":call('identity_contact_rank_text','switch-to-text',undefined,'reboot'),
         // a customer with no account, where the asking flow serves one (owner 2026-12-25): no contact is taken and the asker goes on
         "condition: contact_rank_kind === 'no_account'":effect('identity_contact_no_account',"(cargo.contactKind='no_account',cargo.contactValue='',cargo.contactCheck='',cargo.contactAlternatives=null,cargo.gceAlternatives=[],true)"),
         "condition: contact_rank_first":contactReplay('identity_contact_rank_again',{contact_options:'{{contact_rank_options}}',gce_missed:true}),
         "condition: contact_kind === 'unmapped'":contactMiss('identity_contact_unmapped'),default:effect('identity_contact_unmapped_retry_skip','true')}),
      when('identity_contact_no_account_end',"contact_rank_kind === 'no_account'",end('identity_contact_no_account_done')),
      set('identity_contact_number','acct_number',"contact_kind === 'account' ? String(contact_id.value) : ''"),
      set('identity_contact_cell','cell_number',"contact_kind === 'caller' ? String(cargo.callerId) : contact_kind === 'phone' ? contact_phone : ''"),set('identity_contact_mail','email',"contact_kind === 'email' ? contact_mail : ''"),
      effect('identity_contact_record',"(cargo.contactKind=acct_number?'account':email?'email':String(cell_number).replace(/\\D/g,'').slice(-10)===String(cargo.callerId || '').replace(/\\D/g,'').slice(-10)?'caller':'phone',cargo.contactValue=String(acct_number || email || cell_number),cargo.contactAlternatives=cargo.serviceAnswer.values,true)"),
      // a contact handed back from the pending list (the tenant's lookup of the same answer's account number found nothing) is
      // that answer's next try: the rest of the list stays
      set('identity_contact_pending','contact_pending_index',"(function () {var key=contact_kind === 'email' ? String(contact_mail).toLowerCase() : ['phone','caller'].includes(contact_kind) ? String(contact_phone || cell_number).replace(/\\D/g,'').slice(-10) : '';return contact_prefill && key ? (cargo.gceAlternatives || []).findIndex(function (a) {return a.key === key;}) : -1;})()"),
      // "not on file" belongs to the question that found it (prod 12-18: the session's own update put the number on file);
      // a new question looks it up again, the same question's answers and alternatives keep it
      when('identity_contact_new_checks',"contact_new_question && contact_pending_index < 0 && !(gce_alternative === true || gce_alternative === 'true')",effect('identity_contact_forget_misses',"(cargo.gceChecks=Object.fromEntries(Object.entries(cargo.gceChecks || {}).filter(function (e) {return e[1] !== 'none';})),true)")),
      effect('identity_contact_alternatives',"(gce_alternative === true || gce_alternative === 'true' ? true : contact_pending_index >= 0 ? (cargo.gceAlternatives=cargo.gceAlternatives.filter(function (a,i) {return i !== contact_pending_index;})) : (cargo.gceAlternatives=['account','phone','email'].includes(contact_kind) ? "+expression(contactAlternatives,'cargo.serviceAnswer','contact_kind','contact_phone','contact_mail')+" : [],cargo.gceTried=[]),true)"),
      set('identity_contact_check_key','contact_check_key',"contact_options.validate_flow && !acct_number && !cargo.callerPreselected ? contact_options.validate_flow+'|'+(email?'email:'+email.toLowerCase():'phone:'+String(cell_number).replace(/\\D/g,'').slice(-10)) : ''"),
      effect('identity_contact_check_reset',"(cargo.contactCheck=contact_check_key && cargo.gceChecks && cargo.gceChecks[contact_check_key] || '',true)"),
      when('identity_contact_validate','contact_check_key && !cargo.contactCheck',call('identity_contact_validation','{{contact_options.validate_flow}}')),
      effect('identity_contact_check_record',"(contact_check_key ? (cargo.gceChecks=cargo.gceChecks || {},cargo.gceChecks[contact_check_key]=String(cargo.contactCheck || '')) : true,cargo.gceRejects=cargo.contactCheck === 'none'?Number(cargo.gceRejects || 0)+1:0,true)"),
      effect('identity_contact_tried',"(cargo.contactCheck === 'none' ? cargo.gceTried=(cargo.gceTried || []).concat([cargo.contactKind]) : true,true)"),
      set('identity_contact_next','contact_next',"cargo.contactCheck === 'none' && contact_options.validate_flow ? (cargo.gceAlternatives || []).filter(function (a) {return !(cargo.gceChecks || {})[contact_options.validate_flow+'|'+(a.kind === 'email' ? 'email:'+a.key : 'phone:'+a.key)];})[0] || null : null"),
      set('identity_contact_alt_cell','contact_alt_cell',"contact_next && contact_next.kind === 'phone' ? contact_next.value : ''"),set('identity_contact_alt_mail','contact_alt_mail',"contact_next && contact_next.kind === 'email' ? contact_next.value : ''"),
      when('identity_contact_alternative_uncounted','!!contact_next',effect('identity_contact_alternative_uncount','(cargo.gceRejects=Math.max(0,Number(cargo.gceRejects || 0)-1),true)')),
      when('identity_contact_alternative','!!contact_next',contactReplay('identity_contact_try_alternative',{cell_number:'{{contact_alt_cell}}',email:'{{contact_alt_mail}}',gce_alternative:true,gce_rejected:true})),
      set('identity_contact_rejected_message','contact_error',expression(contactNotFound,'cargo.gceTried','cargo.contactKind','email','cargo.voice')),
      set('identity_contact_rejected_message_es','contact_error_es',expression(contactNotFound,'cargo.gceTried','cargo.contactKind','email','cargo.voice','true')),
      when('identity_contact_reject','cargo.contactCheck === "none"',call('identity_contact_rejection','contact-not-on-file',{contact_options:'{{contact_options}}',error_message:'{{contact_error}}',error_message_es:'{{contact_error_es}}'},'replace'))]});
const misread=worker('contact-misread','ContactMisread','Ask the contact question again after an answer that is no contact, then offer the common retry menu at the third miss in a row.',{parameters:[param('contact_options','Current contact service options','object'),param('error_message','Why the answer was not used'),param('error_message_es','Spanish: why the answer was not used')],steps:[effect('contact_miss_count','(cargo.gceMisses=Number(cargo.gceMisses || 0)+1,true)'),set('contact_missed_options','contact_options',"Object.assign({},contact_options,{fromMenu:false,intro:error_message,intro_es:error_message_es})"),when('contact_missed_again','cargo.gceMisses <= 2',contactReplay('contact_missed_collect',{gce_missed:true})),effect('contact_misses_done','(cargo.gceMisses=0,true)'),set('contact_missed_error','contact_error','error_message'),set('contact_missed_error_es','contact_error_es','error_message_es'),contactMenu('contact_missed_menu')]});
const declined=worker('contact-caller-declined','ContactCallerDeclined','Repeat contact collection without offering caller ID.',{parameters:[param('contact_options','Current contact service options','object')],steps:[set('contact_declined_options','contact_options',"Object.assign({},contact_options,{caller_on_file:'no',intro:'',intro_es:''})"),contactReplay('contact_declined_repeat')]});
const splitFailed=worker('contact-split-failed','ContactSplitFailed','Restart a split identifier after too many digits.',{parameters:[param('contact_options','Current contact service options','object')],steps:[set('contact_split_options','contact_options',"Object.assign({},contact_options,{caller_on_file:'no',intro:cargo.voice?'I could not put that number together. Please enter it on your keypad.':'I could not put that number together. Please type the whole number.',intro_es:cargo.voice?'No pude juntar ese número. Por favor ingréselo con el teclado.':'No pude juntar ese número. Por favor escriba el número completo.'})"),contactReplay('contact_split_repeat')]});
const rejected=worker('contact-not-on-file','ContactNotOnFile','Re-collect a rejected account contact, then offer the common retry menu at the rejection limit.',{parameters:[param('contact_options','Current contact service options','object'),param('error_message','Rejection sentence'),param('error_message_es','Spanish rejection sentence')],steps:[set('contact_rejected_options','contact_options',"Object.assign({},contact_options,{caller_on_file:cargo.contactKind === 'caller' || contact_options.caller_on_file === 'no' ? 'no':'',fromMenu:false,intro:error_message,intro_es:error_message_es})"),when('contact_rejected_again','cargo.gceRejects <= 2',contactReplay('contact_rejected_collect',{gce_rejected:true})),set('contact_rejected_error','contact_error','error_message'),set('contact_rejected_error_es','contact_error_es','error_message_es'),contactMenu('contact_rejected_menu')]});
const AUTH_DEFAULTS={retry_flow:'',cancel_flow:'',cell_number:'',email:'',email_validator:'',cell_validator:'',code_validator:'',code_confirm:'',other_whole_answer:false,answer_handler:'',retry_returns:false,retrying:false,declined_caller:false,parent_form:'',task:'',task_es:'',failed_flow:'',on_file:'',on_file_es:'',contact_valid:false,auth_result:false,auth_contact_error:'',auth_contact_error_es:'',auth_previous_options:null,auth_restart:false,auth_join:false,otp_expiry_ms:OTP_EXPIRY_MS};
const authKeys=['retry_flow','cancel_flow','email_validator','cell_validator','code_validator','code_confirm','other_whole_answer','answer_handler','retry_returns','parent_form','task','task_es','failed_flow'];
// One destination's sends, by phone (last 10 digits) or email: a caller gets 3 codes per contact (owner 2026-11-01).
export const OTP_DESTINATION_JS="(cargo.otp_cell_number ? String(cargo.otp_cell_number).replace(/[^0-9]/g,'').slice(-10) : String(cargo.otp_email || '').toLowerCase())";
export const MAX_OTP_SENDS_PER_CONTACT=3;
const auth=worker('authenticate-user','AuthenticateUser','Authenticate a contact using shared FORM collection and one-time-code services.',{replaceTarget:true,parameters:Object.keys(AUTH_DEFAULTS).filter(k=>!['contact_valid','auth_result','auth_contact_error','auth_contact_error_es','auth_previous_options','auth_restart','auth_join','otp_expiry_ms'].includes(k)).map(k=>param(k,k.replace(/_/g,' '),['retry_returns','retrying','declined_caller'].includes(k)?'boolean':'string')).concat([param('caller_on_file','Caller-ID eligibility inherited from the invoking service')]),variables:vars(AUTH_DEFAULTS),contract:{role:'gate',summary:'Generic one-time-code identity gate',result:{paths:['cargo.otpVerified','cargo.authRetry'],type:'object'}},steps:[
   set('auth_restart','auth_restart',"retrying === true || retrying === 'true'"),
   set('auth_previous_options','auth_previous_options','cargo.authOptions ? Object.assign({},cargo.authOptions) : null'),
   when('auth_declined_caller',"declined_caller === true || declined_caller === 'true'",effect('auth_decline_state',"(cargo.callerDeclined=true,cargo.callerPreselected=false,cargo.otpHash=null,cargo.otpAltHash=null,cargo.otpAltTimestamp=null,cargo.contactIntroSkip=true,cargo.callerNamed ? (cargo.speakerName ? true : (cargo.displayName='',cargo.displayNameSetBy='flow'),cargo.callerNamed=false) : true,cargo.nameDeclined=!!cargo.speakerName,true)")),
   when('auth_already_verified','cargo.otpVerified === true',end('auth_verified_end')),
   ...authKeys.map(key=>set('auth_option_'+key,key,`auth_restart && cargo.authOptions ? cargo.authOptions.${key} || ${key==='retry_returns'?'false':"''"} : ${key}`)),
   set('auth_default_retry','retry_flow',"retry_flow || 'authenticate-user'"),set('auth_default_cancel','cancel_flow',"cancel_flow || 'contact-support'"),
   effect('auth_speaker_reset',"(cargo.speakerQuestion='',true)"),
   effect('auth_options',`(cargo.authOptions={${authKeys.map(key=>key+':'+key).join(',')}},cargo.authCancelFlow=cancel_flow,cargo.authRetry=!!(auth_restart && !cell_number && !email && retry_returns),true)`),
   when('auth_return_to_caller','cargo.authRetry',end('auth_retry_end')),
   call('auth_gate_begin','task-gate',{form:'{{parent_form}}',gate:'authenticate-user',active:true}),
   call('auth_contact','get-cell-or-email',{retry_flow:'{{retry_flow}}',cancel_flow:'{{cancel_flow}}',cell_number:'{{cell_number}}',email:'{{email}}',parent_form:'{{parent_form}}',caller_on_file:'{{caller_on_file}}',on_file:'{{on_file}}',on_file_es:'{{on_file_es}}'}),
   set('auth_validator_default','contact_valid','!((cell_number && cell_validator) || (email && email_validator))'),
   cases('auth_validate_contact',{'condition: cell_number && cell_validator':call('auth_cell_validator','{{cell_validator}}',{cell_number:'{{cell_number}}'}),'condition: email && email_validator':call('auth_email_validator','{{email_validator}}',{email:'{{email}}'}),default:effect('auth_contact_no_validator','true')}),
   set('auth_contact_error','auth_contact_error',"'Sorry, I could not verify '+(cell_number?'the number '+cell_number:'the email '+email)+'.'"),set('auth_contact_error_es','auth_contact_error_es',"'Lo siento, no pude verificar '+(cell_number?'el número '+cell_number:'el correo electrónico '+email)+'.'"),
   // The retry stays inside the task that asked, as every other menu here (owner 2026-12-27; prod 12-26: it rebooted, the caller entered
   // the right code and the payment was gone). until 2026-12-27: retry_flow:'{{retry_flow}}', and no retry_call_type.
   when('auth_contact_blocked','contact_valid !== true',call('auth_contact_retry','generic-retry-with-options',{error_message:'{{auth_contact_error}}',error_message_es:'{{auth_contact_error_es}}',retry_flow:'authenticate-user',retry_call_type:'replace',cancel_flow:'{{cancel_flow}}',capture_patterns:'{{cargo.authCapture}}',parent_form:'{{parent_form}}'},'replace')),
   set('auth_join','auth_join',"!!(!auth_restart && cargo.otpHash && Number(cargo.otpTimestamp)>0 && Date.now()-Number(cargo.otpTimestamp)<=otp_expiry_ms && (cell_number ? String(cell_number).replace(/\\D/g,'').slice(-10)===String(cargo.otp_cell_number || '').replace(/\\D/g,'').slice(-10) : email && String(email).toLowerCase()===String(cargo.otp_email || '').toLowerCase()))"),
   when('auth_join_options','auth_join',effect('auth_join_context',"(cargo.authOptions=Object.assign({},auth_previous_options || cargo.authOptions,{parent_form:parent_form || (auth_previous_options && auth_previous_options.parent_form && cargo.forms && cargo.forms[auth_previous_options.parent_form] ? auth_previous_options.parent_form : '')}),cargo.authCancelFlow=cargo.authOptions.cancel_flow || cancel_flow,true)")),
   when('auth_join_challenge','auth_join',call('auth_join_collect','get-and-validate-otp-code')),
   when('auth_join_release','auth_join',call('auth_join_gate_end','task-gate',{form:'{{parent_form}}',gate:'authenticate-user',active:false})),
   when('auth_join_return','auth_join',end('auth_join_complete')),
   effect('auth_challenge_init',"(cargo.verificationUnreachable=false,cargo.otpPhoneLost=false,cargo.otpLateCode='',cargo.otpResends=0,cargo.otpMismatches=0,cargo.otpFormatMisses=0,cargo.otpWordMisses=0,cargo.otpCodeHolds=0,cargo.otp_cell_number=cell_number || '',cargo.otp_email=email || '',cargo.otpAltSent=false,cargo.otpAltHash=null,cargo.otpAltTimestamp=null,true)"),
   when('auth_send_limit',`((cargo.otpSendsTo || {})[${OTP_DESTINATION_JS}] || 0) >= ${MAX_OTP_SENDS_PER_CONTACT}`,call('auth_send_limit_end','verification-failed',{form:'{{cargo.authOptions.parent_form}}'},'reboot')),
   call('auth_send','send-otp-code'),when('auth_send_failed','cargo.otpSendFailure',call('auth_send_failure','otp-send-failed',undefined,'replace')),
   call('auth_code','get-and-validate-otp-code'),
   cases('auth_complete',{'condition: cargo.otpVerified === true':set('auth_ok','auth_result','true'),'condition: cargo.authRetry':end('auth_return_retry'),default:otpMenu('auth_retry_code',"I couldn't verify your account. You can try again or use another contact.",'No pude verificar su cuenta. Puede intentarlo de nuevo o usar otro contacto.',true)}),
   when('auth_verified','cargo.otpVerified === true',effect('auth_sends_clear',`(cargo.otpSendsTo ? delete cargo.otpSendsTo[${OTP_DESTINATION_JS}] : true, true)`)),
   call('auth_gate_end','task-gate',{form:'{{parent_form}}',gate:'authenticate-user',active:false})]});
// Where the code went, for a caller who asks ('¿dónde está?'): the channel and the masked destination, never the code.
export function otpWhere(cargo,es=false) {
   const number=String(cargo.otp_cell_number || '').replace(/\D/g,'').slice(-4),tail=cargo.voice?number.split('').join(', '):number;
   if(cargo.otpSentOn==='whatsapp')return es?'Se lo acabo de enviar aquí en este chat.':'I just sent it to you here in this chat.';
   const masked=maskEmail(cargo.otpAltEmail,cargo.voice,es?'es':'en');
   if(cargo.otp_cell_number && cargo.otpAltSent === true)return es?'Se lo envié por mensaje de texto al celular que termina con '+tail+', y también le envié un código a su correo '+masked+'. Revise sus mensajes de texto y su correo.':'I sent it by text message to the cell ending with '+tail+', and I also sent a code to your email '+masked+'. Check your text messages and your email.';
   if(cargo.otp_cell_number)return es?'Se lo envié por mensaje de texto al celular que termina con '+tail+'. Revise sus mensajes de texto.':'I sent it by text message to the cell ending with '+tail+'. Check your text messages.';
   // until 2026-12-18: return es?'Se lo envié por correo electrónico a '+String(cargo.otp_email || '')+'. Revise su correo.':'I sent it by email to '+String(cargo.otp_email || '')+'. Check your email.';
   // The email is masked as the cell is: the caller is not verified yet (owner 2026-12-18).
   const email=maskEmail(cargo.otp_email,cargo.voice,es?'es':'en');
   return es?'Se lo envié a su correo'+(email?' '+email:'')+'. Revise su correo.':'I sent it to your email'+(email?' '+email:'')+'. Check your email.';
}
export function otpPrompt(cargo,es=false) {
   if(cargo.speakerQuestion)return es?cargo.speakerQuestion_es:cargo.speakerQuestion;
   const verb=es?cargo.verb_es:cargo.verb,number=String(cargo.otp_cell_number || '').replace(/\D/g,'').slice(-4),tail=cargo.voice?number.split('').join(', '):number;
   // until 2026-12-18: const where=cargo.otpSentOn==='whatsapp'?(es?'que le acabo de enviar aquí en este chat':'I just sent you here in this chat'):(es?'que recibió en ':'you received at ')+(cargo.otp_cell_number?(es?'celular que termina con ':'cell ending with ')+tail:(es?'correo electrónico: ':'email: ')+String(cargo.otp_email || ''));
   // The email is masked as the cell is: the caller is not verified yet (owner 2026-12-18).
   const email=maskEmail(cargo.otp_email,cargo.voice,es?'es':'en');
   const where=cargo.otpSentOn==='whatsapp'?(es?'que le acabo de enviar aquí en este chat':'I just sent you here in this chat'):(es?'que recibió en ':'you received at ')+(cargo.otp_cell_number?(es?'celular que termina con ':'cell ending with ')+tail:(es?'su correo':'your email')+(email?' '+email:''));
   const also=cargo.otp_cell_number && cargo.otpAltSent === true?(es?' o en su correo ':' or at your email ')+maskEmail(cargo.otpAltEmail,cargo.voice,es?'es':'en'):'';
   const name=cargo.callerPreselected && cargo.callerNamed && cargo.displayName && cargo.nameDeclined!==true?cargo.displayName:'';
   const lead=String((es?cargo.otpIntro_es:cargo.otpIntro) || '');
   return (lead?lead+' ':'')+(name?name+(es?', por favor':', please'):es?'Por favor':'Please')+' '+verb+' '+(cargo.voice?es?'o ingrese ':'or enter ':'')+(es?'el código de verificación de 6 dígitos ':'the 6-digit verification code ')+where+also+'. '+(es?`También puede ${cargo.voice?'presionar * o decir':'escribir'} SALIR para cancelar.`:`You can also ${cargo.voice?'press * or ':''}${verb} EXIT to cancel.`)+(cargo.callerPreselected?(es?` Para usar otra cuenta, ${verb} OTRA CUENTA.`:` To use another account, ${verb} ANOTHER ACCOUNT.`):'');
}
/** What the caller hears when a second code goes to the account's email, masked by maskEmail (jsfe/helpers). */
export function otpAlsoSent(cargo,es=false) {
   const masked=maskEmail(cargo.otpAltEmail,cargo.voice,es?'es':'en');
   return es?'Muy bien, también le envié un código a su correo '+masked+'.':'Okay, I also sent a code to your email '+masked+'.';
}
// The caller cannot find the texted code (or asks for another way, or for email): a second code goes to the account's email
// (cargo.otpAltEmail, set by the tenant's contact step when the code goes to a cell), once per challenge, without a question.
// The texted code stays valid beside it (send-email-otp additional: otpAltHash). A refused address says where the code went.
const emailToo=worker('send-otp-email-too','SendOtpEmailToo',"Email a second one-time code to the account's email beside the texted one, and say so.",{variables:vars({alt_hash:'',also_sent:'',also_sent_es:'',otp_where:'',otp_where_es:''}),contract:{role:'worker',summary:"Second one-time code to the account's email",tools:['send-email-otp']},steps:[
   {id:'otp_email_too_send',type:'CALL-TOOL',tool:'send-email-otp',variable:'alt_hash',args:{to:'{{cargo.otpAltEmail}}',container:'{{cargo}}',language:'{{language}}',additional:true},onFail:set('otp_email_too_failed','alt_hash',"''")},
   effect('otp_email_too_state',"(cargo.otpAltSent=/^[0-9a-f]{64}$/.test(String(alt_hash || ''))?true:'failed',true)"),
   set('otp_email_too_said','also_sent',expression(otpAlsoSent,'cargo')),set('otp_email_too_said_es','also_sent_es',expression(otpAlsoSent,'cargo','true')),
   set('otp_email_too_where','otp_where',expression(otpWhere,'cargo')),set('otp_email_too_where_es','otp_where_es',expression(otpWhere,'cargo','true')),
   cases('otp_email_too_say',{'condition: cargo.otpAltSent === true':say('otp_email_too_sent','{{also_sent}}','{{also_sent_es}}'),default:say('otp_email_too_refused','{{otp_where}}','{{otp_where_es}}')})]});
// in_sentence: the code is read wherever it is said (owner 2026-11-20), the named exception to a number being the whole answer: a
// wrong number only fails the check, which counts it.
const otpProfiles=flow=>[{name:'code',label:'verification code',label_es:'código de verificación',profile:{kind:'digits',min:6,max:6,in_sentence:true}},{...rawFor(flow),form_client:false}];
const code=worker('get-and-validate-otp-code','GetAndValidateOtpCode','Collect a one-time-code answer through the owning FORM ancestry, preserving protocol commands for validation.',{variables:vars({otp_code:'',user_choice:'',normalized_otp_code:'',otp_question:'',otp_question_es:'',otp_profiles:otpProfiles('validate-otp-code')}),contract:{role:'collector',summary:'One-time-code answer collector using shared FORM matching'},steps:[
   when('otp_already_verified','cargo.otpVerified === true',end('otp_existing_verification')),
   set('otp_question','otp_question',expression(otpPrompt,'cargo')),set('otp_question_es','otp_question_es',expression(otpPrompt,'cargo','true')),
   // a contact question's unsaid intro (identity_contact_intro_unsaid) leads the first code question only
   effect('otp_intro_said',"(cargo.otpIntro='',cargo.otpIntro_es='',true)"),
   call('otp_collect','collect-service-answer',{profiles:'{{otp_profiles}}',own_identifiers:true,question:'{{otp_question}}',question_es:'{{otp_question_es}}',keypad:{min:6,max:6},parent_form:'{{cargo.authOptions.parent_form}}',stop_path:'cargo.otpVerified',context:'account verification',context_es:'verificación de cuenta'}),
   when('otp_verified_by_join','cargo.otpVerified === true',end('otp_join_finished')),
   set('otp_answer','otp_code',"String(cargo.serviceAnswer.values.code || cargo.serviceAnswer.raw || '')"),set('otp_choice','user_choice','otp_code.trim().toLowerCase()'),set('otp_digits','normalized_otp_code',expression(otpDigits,'otp_code')),
   call('otp_validate','validate-otp-code',undefined,'replace')]});
// A verification that ran out of attempts ends cleanly (owner 2026-10-30): no retry question is left open for the next turn.
const verificationEnd=id=>call(id,'verification-failed',{form:'{{cargo.authOptions.parent_form}}'},'reboot');
function otpMenu(id,error,error_es,allow_code_entry=false){const en=id+'_message',es=id+'_message_es';otpMenuMessages.push([en,error],[es,error_es]);return call(id,'generic-retry-with-options',{error_message:'{{'+en+'}}',error_message_es:'{{'+es+'}}',retry_flow:'authenticate-user',retry_call_type:'replace',cancel_flow:'{{cargo.authCancelFlow}}',allow_code_entry,capture_patterns:'{{cargo.authCapture}}',parent_form:'{{cargo.authOptions.parent_form}}',question:'Would you like to try again to get access to your account?',question_es:'¿Le gustaría intentar nuevamente obtener acceso a su cuenta?'},'replace');}
const OTP_WORDS={
   other:['otra cuenta','otro número','otro numero','cuenta diferente','another account','different account','other account','another number','different number','not my account','no es mi cuenta','número de cuenta','numero de cuenta','account number'],
   // the offered OTRA CUENTA / ANOTHER ACCOUNT said by its first word, as the whole answer (prod 2026-10-25 00:19: "Otra")
   other_alone:['otra','otro','another','other'],
   email:['email','e-mail','e mail','emails','correo','correos','correo electrónico','correo electronico','imeil'],
   resend:['resend','send again','send it again','not received','never received','did not receive','didn t receive','didn t get','haven t received','nothing came','no code','no text','no llegó','no llego','no llega','no ha llegado','no me llegó','no me llego','no le llegó','no le llego','no me ha llegado','no recibí','no recibi','no lo recibí','no lo recibi','no tengo el código','no tengo el codigo','no lo tengo','no alcancé','no alcance','mándame el código','mandame el codigo','envíame el código','enviame el codigo','reenviar','reenvíe','reenvie'],
   // the caller cannot find the texted code, or asks for another way to get it or to verify
   cannot_find:['don t have it','i don t have it','don t have the code','i don t have the code','can t find','cannot find','can not find','couldn t find','could not find','can t find it','cannot find it','i can t find','i cannot find','not there','isn t there','it s not there','there s no code','no encuentro','no lo encuentro','no la encuentro','no encuentro el código','no encuentro el codigo','no aparece','no hay código','no hay codigo'],
   another_way:['another way','different way','other way','some other way','a different way','another option','other option','otra forma','otra manera','de otra forma','de otra manera','otra opción','otra opcion','hay otra forma','hay otra manera'],
   later:['driving','i am driving','i m busy','im busy','not now','later','call me later','call back','cant right now','can t right now','can t now','cannot right now','manejando','conduciendo','estoy manejando','voy manejando','ahora no','ahora no puedo','no puedo ahora','más tarde','mas tarde','estoy ocupado','estoy ocupada'],
   noPhone:['don t have that phone','don t have that number','don t have that phone anymore','don t have the phone','not my number anymore','not my phone anymore','that s an old number','old number','changed my number','changed my phone','lost my phone','no tengo ese teléfono','no tengo ese telefono','no tengo ese número','no tengo ese numero','ya no tengo ese','ya no tengo el teléfono','ya no tengo el telefono','ya no es mi número','ya no es mi numero','número viejo','numero viejo','cambié de número','cambie de numero','cambié mi número','perdí mi teléfono','perdi mi telefono','don t have a phone','don t have phone','don t have my phone','don t have a cell','don t have the cell','don t have my cell','don t have a cell phone','don t have access to that phone','don t have access to the phone','no tengo teléfono','no tengo telefono','no tengo celular','no tengo el celular','no tengo mi teléfono','no tengo mi telefono','no tengo mi celular','no tengo un teléfono','no tengo un telefono','no tengo acceso a ese teléfono','no tengo acceso a ese telefono']};
// /** Contact access is a protocol state, not an OTP-format error. Read negative possession/access grammar
//  * around the phone referent, including "no longer have", without treating an unrelated NO as a contact change. */
// 2026-12-13: no longer used; the code question takes whole replies only and the reply ranker reads a sentence (owner
// 2026-12-13, CA56b10d). Kept as it was:
// function otpPhoneUnavailable(value) {
//    const text=String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’]/g,"'");
//    return /\b(?:no longer|cannot|can't|dont|don't|do not)\s+(?:have(?:\s+access\s+to)?|access|use)\b[^.!?]{0,70}\b(?:phone|number|mobile|cellphone)\b/.test(text)
//       || /\b(?:ya\s+no|no)\s+(?:tengo|puedo\s+(?:usar|acceder))\b[^.!?]{0,70}\b(?:telefono|numero|celular|movil)\b/.test(text);
// }
// Who is speaking (owner 2026-12-27; prod 12-26, "that is not my name" three times, and still called by the account holder's name).
// At a question that names the caller from an account, a caller who is not that person, or calls for them, is asked their own name
// and called by it; the account keeps its holder. The name question takes the place of that question for one reply, so its own answer (a
// code, PAY) is still taken. Asked at most twice ("who", then "name" after a relationship alone), never insisted on.
// cargo.nameDeclined: an account's name is not said (the tenant reads it before set-user-name); cargo.speakerName: the name given.
export function speakerChoices(cargo,named) {
   const asked=!!cargo.speakerQuestion,parameters=[{name:'name',type:'string',description:"The speaker's own proper name, such as Rosa, copied exactly as they say it. Leave it out when they give only who they are to someone (his wife, the son), or name only the person they are not or are calling for."}];
   if(!named && cargo.nameDeclined!==true)return [];
   return [{key:'not_named',label:'says they are not the person named',parameters},
      {key:'speaker',label:asked?'says their own name, or who they are to the person named':'says they are calling for the person named, as a relative or helper; not that someone else has the phone',parameters}]
      .concat(asked?[{key:'no_name',label:'does not want to give their name',negative:true}]:[]);
}
/** The name as a person writes it, or '' for anything that is not one, or for the name we used that is not theirs. */
export function speakerFirstName(cargo,said) {
   if(cargo.nameDeclined!==true)cargo.speakerNot=String(cargo.displayName || '');
   const name=String(said || '').replace(/\\/g,'').replace(/[\s.,!?¡¿]+$/,'').trim();
   if(!/^\p{L}[\p{L}'’.-]*(?: \p{L}[\p{L}'’.-]*){0,2}$/u.test(name) || name.length>40 || name.toLowerCase()===cargo.speakerNot.toLowerCase())return '';
   return /\p{Lu}/u.test(name)?name:name.replace(/(^|[ '’-])(\p{L})/gu,(m,a,c)=>a+c.toUpperCase());
}
export function speakerReply(cargo,kind,name) {
   const ask=name || kind==='no_name'?'':kind==='not_named' && !cargo.speakerAsked?'who':kind==='speaker' && !cargo.speakerName && cargo.speakerAsked!=='name'?'name':'';
   cargo.nameDeclined=true;
   if(name)cargo.speakerName=name;
   else if(kind==='not_named')cargo.speakerName='';
   if(ask)cargo.speakerAsked=ask;
   cargo.speakerQuestion=ask==='who'?'Sorry, who am I speaking with?':ask?'Understood. And what is your name, please?':'';
   cargo.speakerQuestion_es=ask==='who'?'Disculpe, ¿con quién tengo el gusto de hablar?':ask?'Entendido. ¿Y cuál es su nombre, por favor?':'';
   return !ask;
}
const speakerOffer=worker('speaker-choices','SpeakerChoices','The reply choices of a question that names the caller from an account, in cargo.speakerChoices: not that person, calling for them, or (once asked) their name.',{parameters:[param('named','The question names the caller from an account','boolean')],contract:{role:'worker',summary:'Reply choices about who is speaking',result:{path:'cargo.speakerChoices',type:'array'}},steps:[
   effect('speaker_choices','(cargo.speakerChoices='+expression(speakerChoices,'cargo','named === true')+',true)')]});
const speakerTake=worker('speaker-name','SpeakerName',"Take a picked speaker choice: call the caller by the name given, or put the name question in cargo.speakerQuestion for the caller's next question.",{parameters:[param('kind','The picked choice'),param('name','The name given')],variables:vars({first:'',said:false,stored:''}),contract:{role:'worker',summary:'The name of the person speaking',tools:['set-user-name']},steps:[
   set('speaker_first','first',expression(speakerFirstName,'cargo','name')),
   set('speaker_reply','said',expression(speakerReply,'cargo','kind','first')),
   // no name: the account's is dropped; a name already given is kept unless it is the one refused
   when('speaker_store',"!!first || !cargo.speakerName",{id:'speaker_store_tool',type:'CALL-TOOL',tool:'set-user-name',variable:'stored',args:{name:'{{first}}',container:'{{cargo}}'},onFail:set('speaker_store_failed','stored',"''")}),
   when('speaker_said','said',say('speaker_line',"{{first ? 'Thank you, ' + first + '.' : 'Understood.'}}","{{first ? 'Gracias, ' + first + '.' : 'Entendido.'}}"))]});
// What the reply ranker may take at the code question beside the code: the step's offers. Email and another account are
// offered only where the step offers them (a code sent by text; a caller-ID preselection, or a tenant that takes an account
// number: its contact question's account_pattern or its code_validator; owner 2026-12-21: a question whether an account number
// can be used was sent an email code). Its route asks the contact question again; the number given there is identified.
// no_contact (owner 2026-12-27): losing the email is losing both only when the caller already said the phone is unavailable
// (cargo.otpPhoneLost) and the email has a code. An email code also follows a text that is only late, and that text may still arrive
// (Codex review 2026-12-27); until the phone is said lost, the option names both. The other options exclude an unreachable phone or
// email (owner 2026-12-31; prod 12-30: 'Neither that email' was read as not finding the code).
// The switch ends the call. A ranked request explains the command, leaving the actual switch to the caller.
const textSwitchChoices="(callerTextNumber(cargo) ? [{key:'text',label:'switch this conversation from voice to SMS so they can keep chatting by message. Should NOT be selected when they ask for something to be sent by text'}] : [])";
const otpLater=id=>cases(id,{
   'condition: !!callerTextNumber(cargo)':say(id+'_text',"No problem. To end this call and continue by message, say TEXT, or {{cargo.verb}} the code whenever you are ready.",'No hay problema. Para terminar esta llamada y seguir por mensaje, diga TEXTO, o {{cargo.verb_es}} el código cuando pueda.'),
   default:say(id+'_wait','No problem. You can {{cargo.verb}} the code when you are free.','No hay problema. Cuando esté listo, {{cargo.verb_es}} el código.')
});
const OTP_REPLY_CHOICES=[{key:'email',label:'asks for the code by email, or to use their email instead of the phone'},{key:'another_account',label:'use another account, or an account number'},{key:'no_other_account',label:'says they have no other account, this is their only one'},
   {key:'where',label:'asks where the code was sent'},{key:'cannot_find',label:'has the phone or email the code went to, looked there, and cannot find or see the code. Should NOT be selected when they do not have, or cannot get into, that phone or email'},{key:'another_way',label:'asks for another way to get the code, without naming email'},{key:'resend',label:'says the code has not arrived, or asks for it to be sent again. Should NOT be selected when they do not have, or cannot get into, that phone or email'},{key:'has_code',label:'has the code now or is getting it (here it is, one moment, let me look)'},{key:'no_phone',label:'does not have that phone or number, or cannot use it now (no longer has it, has a new line, lost it, it is off or out of battery). Should NOT be selected when they say they do not have the email either'},{key:'no_contact',phone_lost:false,label:'has neither the phone nor the email the codes go to, or cannot get into either one'},{key:'no_contact',phone_lost:true,label:"does not have the email either, or cannot get into it ('neither that email', 'not that one either', 'ese correo tampoco'): no code can reach them"},{key:'later',label:'is busy right now (driving, at work) and will look for the code later'},{key:'__agent',label:'speak with a person (a live agent)'}];
const validateCode=worker('validate-otp-code','ValidateOtpCode','Validate a challenge response with explicit bounded retries, alternate-contact handling and tenant callbacks.',{loopBound:'3 mismatches, 3 format misses, 2 resends, 3 sends per contact',variables:vars({otp_phrases:OTP_WORDS,email_too:false,no_code_given:false,wants_other_account:false,other_account_given:false,otp_validation_result:false,whatsapp_invite_sent:false,invite_text:'',otp_cancel:'contact-support',answer_key:'',answer_value:'',otp_reply_choices:OTP_REPLY_CHOICES,otp_words:'',otp_offers:[],otp_reply:{},otp_where:'',otp_where_es:'',otp_last_six:'',otp_last_six_ok:false,otp_asked:'',otp_name_asked:false,otp_named:false,otp_speaker_kind:'',otp_speaker_name:''}),contract:{role:'gate',summary:'Validate the active one-time challenge',tools:['validate-otp','send-whatsapp-invite'],result:{path:'cargo.otpVerified',type:'boolean'}},steps:[
   set('otp_cancel','otp_cancel',"cargo.authCancelFlow || 'contact-support'"),
   set('otp_email_too_ready','email_too',"!!(cargo.otp_cell_number && cargo.otpAltSent !== true && cargo.otpAltSent !== 'failed' && validateEmail(String(cargo.otpAltEmail || '')))"),
   set('otp_named','otp_named','!!(cargo.callerPreselected && cargo.callerNamed && cargo.displayName)'),
   call('otp_speaker_offer','speaker-choices',{named:'{{otp_named}}'}),
   set('otp_asked','otp_asked',"cargo.speakerQuestion ? cargo.speakerQuestion+' ('+cargo.speakerQuestion_es+')' : 'Please say the 6-digit verification code I sent you. (Por favor diga el código de verificación de 6 dígitos que le envié.)'"),
   set('otp_name_asked','otp_name_asked','!!cargo.speakerQuestion'),effect('otp_name_question_said',"(cargo.speakerQuestion='',true)"),
   set('otp_reset_no_code','no_code_given','false'),set('otp_reset_invite','whatsapp_invite_sent','false'),set('otp_reset_callback','answer_key',"''"),
   // Seven or more digits: the last six are tried as the code before the tenant reads the digits (owner 2026-12-05; prod
   // 12-04 'Código 5 5 3 2 4 2 4' was looked up as an account and a stranger got a code). A match verifies; a miss goes on as before.
   // until 2026-12-25 seven or eight digits only (/^\\d{7,8}$/): a code broken off and read again in full ("0860. 110860") was
   // refused (owner 2026-12-25; prod 12-24).
   set('otp_last_six','otp_last_six',"/^\\d{7,}$/.test(normalized_otp_code) ? normalized_otp_code.slice(-6) : ''"),set('otp_last_six_reset','otp_last_six_ok','false'),
   when('otp_last_six_try','!!otp_last_six',{id:'otp_last_six_tool',type:'CALL-TOOL',tool:'validate-otp',variable:'otp_last_six_ok',args:{otp:'{{otp_last_six}}',container:'{{cargo}}'},onFail:set('otp_last_six_failed','otp_last_six_ok','false')}),
   set('otp_last_six_code','normalized_otp_code',"otp_last_six_ok === true ? otp_last_six : normalized_otp_code"),
   when('otp_tenant_code','cargo.authOptions && cargo.authOptions.code_validator && String(user_choice).replace(/\\D/g,\'\').length !== 6 && /[0-9]/.test(user_choice) && otp_last_six_ok !== true',call('otp_tenant_code_call','{{cargo.authOptions.code_validator}}',{answer:'{{user_choice}}'})),
   set('otp_other_given','other_account_given',"answer_key === 'another_account' ? (cargo.authOtherAccount=String(answer_value || ''),true) : false"),
   // the lists write an apostrophe as a space ("can t find"), as matchesChoice read them
   set('otp_words','otp_words',"String(user_choice).replace(/['’]/g,' ')"),
   set('otp_other_requested','wants_other_account','other_account_given || !!(cargo.callerPreselected && normalized_otp_code.length !== 6 && (pickWholeChoice(otp_words,[{key:\'other\',phrases:otp_phrases.other}]) === \'other\' || otp_phrases.other_alone.includes(user_choice.replace(/[.,!?¡¿]/g,\'\').trim())))'),
   when('otp_tenant_answer','cargo.authOptions && cargo.authOptions.answer_handler && normalized_otp_code.length !== 6 && !wants_other_account && answer_key !== \'code_notice\'',call('otp_tenant_answer_call','{{cargo.authOptions.answer_handler}}',{answer:'{{user_choice}}'})),
   set('otp_where_early','otp_where',expression(otpWhere,'cargo')),set('otp_where_early_es','otp_where_es',expression(otpWhere,'cargo','true')),
   when('otp_phone_lost_said',"normalized_otp_code.length !== 6 && !!cargo.otp_cell_number && pickWholeChoice(otp_words,[{key:'noPhone',phrases:otp_phrases.noPhone}]) === 'noPhone'",effect('otp_phone_lost','(cargo.otpPhoneLost=true,true)')),
   cases('otp_response',{
      // The tenant's reading of the digits comes first (owner 2026-11-18: a real account number is taken before a code is tried).
      "condition: otp_last_six_ok === true":effect('otp_last_six_verified','true'),
      "condition: normalized_otp_code.length === 6 && answer_key !== 'another_account' && answer_key !== 'code_notice'":{id:'otp_check_tool',type:'CALL-TOOL',tool:'validate-otp',variable:'otp_validation_result',args:{otp:'{{normalized_otp_code}}',container:'{{cargo}}'},onFail:call('otp_check_failed','get-and-validate-otp-code',undefined,'replace')},
      'condition: wants_other_account':toParent(call('otp_change_account','authenticate-user',{cell_number:'',email:'',retrying:true,declined_caller:true},'replace')),
      // Email asked for at a code sent by text: authentication is an input step, so the contact question is asked again
      // (without the caller-ID offer) and the caller gives the email; a code sent by email keeps "no me llegó el correo" a resend.
      // "I don't have that phone" (owner 2026-11-26) is the strongest case for the second code: the code went to the account's
      // cell on file (an account number was given) and the caller no longer has it.
      ["condition: email_too && normalized_otp_code.length !== 6 && (pickWholeChoice(otp_words,[{key:'resend',phrases:otp_phrases.resend}]) === 'resend' || pickWholeChoice(otp_words,[{key:'cannot_find',phrases:otp_phrases.cannot_find}]) === 'cannot_find' || pickWholeChoice(otp_words,[{key:'another_way',phrases:otp_phrases.another_way}]) === 'another_way' || pickWholeChoice(otp_words,[{key:'email',phrases:otp_phrases.email}]) === 'email' || pickWholeChoice(otp_words,[{key:'noPhone',phrases:otp_phrases.noPhone}]) === 'noPhone')"]:call('otp_email_too','send-otp-email-too'),
      // the email code already sent (owner 2026-12-13, prod CA56b10d): "Está en mi correo" is where the code is, so the caller
      // hears where the codes went, as the ranked EMAIL does, never the contact question again
      "condition: cargo.otpAltSent === true && normalized_otp_code.length !== 6 && pickWholeChoice(otp_words,[{key:'email',phrases:otp_phrases.email}]) === 'email'":say('otp_email_sent','{{otp_where}}','{{otp_where_es}}'),
      "condition: !!cargo.otp_cell_number && normalized_otp_code.length !== 6 && pickWholeChoice(otp_words,[{key:'email',phrases:otp_phrases.email}]) === 'email'":toParent(call('otp_use_email','authenticate-user',{cell_number:'',email:'',retrying:true,declined_caller:true},'replace')),
      "condition: isExitRequest(user_choice)":call('otp_exit','{{otp_cancel}}',undefined,'reboot'),
      "condition: isAgentRequest(user_choice)":call('otp_agent','live-agent-requested',undefined,'reboot'),
      "condition: isAnswer(user_choice,'text')":call('otp_text','switch-to-text',undefined,'reboot'),
      "condition: pickWholeChoice(otp_words,[{key:'resend',phrases:otp_phrases.resend}]) === 'resend'":call('otp_resend','resend-otp-code',{resend_reason:'requested'}),
      "condition: pickWholeChoice(otp_words,[{key:'cannot_find',phrases:otp_phrases.cannot_find}]) === 'cannot_find'":say('otp_cannot_find','{{otp_where}}','{{otp_where_es}}'),
      "condition: pickWholeChoice(otp_words,[{key:'another_way',phrases:otp_phrases.another_way}]) === 'another_way'":say('otp_no_other_way','{{otp_where}}','{{otp_where_es}}'),
      "condition: pickWholeChoice(otp_words,[{key:'later',phrases:otp_phrases.later}]) === 'later'":otpLater('otp_later'),
      // code_validator said why this answer is not taken (answer_key 'code_notice'): the question is asked again; it counts as a format miss.
      "condition: answer_key === 'code_notice'":effect('otp_tenant_notice_said','true'),
      'condition: normalized_otp_code.length > 0 && Number(cargo.otpFormatMisses || 0)<2':say('otp_bad_format',"I was expecting a 6-digit code. Let's try again.","Esperaba un código de 6 dígitos. Intentemos de nuevo."),
      'condition: normalized_otp_code.length > 0':effect('otp_format_cap_next','true'),
      "condition: pickWholeChoice(otp_words,[{key:'noPhone',phrases:otp_phrases.noPhone}]) === 'noPhone'":otpMenu('otp_no_phone',"No problem. Then the code can't reach you there. You can use the email on your account instead.",'No hay problema. Entonces el código no le puede llegar ahí. Puede usar el correo electrónico de su cuenta.',false),
      default:set('otp_words_missing','no_code_given','true')}),
   // An answer none of the above reads goes to the reply ranker (owner 2026-10-29: prod 10-28, 128 of 238 such replies were
   // explained again, whatever they asked): an offer said in other words is taken; a use case authentication serves, or
   // anything else it cannot place, is explained again; an abort case or a request authentication does not serve leaves
   // through intent detection; a withdrawal ends.
   set('otp_reset_reply','otp_reply','({})'),
   // The step's offers, then the use cases authentication serves (the primaries that reach it, $callers): a caller who
   // states why they called is told again how to give the code, never sent to intent detection. Then the set's declared exits
   // ($data.gate_exits['authenticate-user'], read as $gateExits: what needs no code, e.g. a payment link), which leave as a
   // new request.
   // until 2026-12-21: another_account only after a caller-ID preselection: (c.key !== 'another_account' || !!cargo.callerPreselected)
   set('otp_offers','otp_offers',"otp_reply_choices.filter(function(c){return ((c.key !== 'email' && c.key !== 'no_contact') || !!cargo.otp_cell_number) && (c.phone_lost === undefined || c.phone_lost === (cargo.otpPhoneLost === true && cargo.otpAltSent === true)) && (c.key !== 'another_account' || !!cargo.callerPreselected || !!(cargo.contactOptions && cargo.contactOptions.account_pattern) || !!(cargo.authOptions && cargo.authOptions.code_validator)) && (c.key !== 'no_other_account' || !!(cargo.callerPreselected && cargo.authOptions && cargo.authOptions.other_whole_answer));})"
      +`.concat(${textSwitchChoices})`
      +".concat(cargo.speakerChoices || [])"
      +".concat(((typeof $callers !== 'undefined' && $callers && $callers['authenticate-user']) || []).map(function(c){return {key:'usecase:'+c.id,label:'states the reason for the call: '+c.label};}))"
      +".concat(((typeof $gateExits !== 'undefined' && $gateExits && $gateExits['authenticate-user']) || []).map(function(a){return {key:'exit:'+a.key,label:a.label,route:'new_request'};}))"),
   when('otp_off_topic','no_code_given',{id:'otp_reply_rank',type:'DISPATCH',onResponse:'continue',responseContext:'{{otp_asked}}',responseChoices:'otp_offers',responseVariable:'otp_reply',onNoIntent:'stay'}),
   set('otp_where','otp_where',expression(otpWhere,'cargo')),set('otp_where_es','otp_where_es',expression(otpWhere,'cargo','true')),
   set('otp_reply_picked','no_code_given',"no_code_given && !(otp_reply && otp_reply.key && String(otp_reply.key).indexOf('usecase:') !== 0)"),
   // Who is speaking: a picked choice, or anything else said to the name question, which is not asked again.
   set('otp_speaker_kind','otp_speaker_kind',"otp_reply && ['not_named','speaker','no_name'].includes(otp_reply.key) ? otp_reply.key : otp_name_asked && no_code_given && !(otp_reply && otp_reply.key) ? 'no_name' : ''"),
   set('otp_speaker_name','otp_speaker_name',"String(otp_speaker_kind && otp_reply && otp_reply.arguments && otp_reply.arguments.name || '')"),
   when('otp_speaker','otp_speaker_kind',call('otp_speaker_take','speaker-name',{kind:'{{otp_speaker_kind}}',name:'{{otp_speaker_name}}'})),
   set('otp_speaker_answered','no_code_given',"no_code_given && !otp_speaker_kind"),
   // "Aquí está", "one moment, let me look" (owner 2026-11-23; prod 11-22 11:48 ended verification as a third word miss): the caller
   // is answering, so it is no miss. Its own bound: from the fourth, it counts as a word miss again.
   set('otp_hold_cap','no_code_given',"no_code_given || !!(otp_reply && otp_reply.key === 'has_code' && (cargo.otpCodeHolds=Number(cargo.otpCodeHolds || 0)+1) > 3)"),
   when('otp_phone_lost_ranked',"!no_code_given && !!cargo.otp_cell_number && otp_reply && otp_reply.key === 'no_phone'",effect('otp_phone_lost_reply','(cargo.otpPhoneLost=true,true)')),
   cases('otp_reply_route',{
      "condition: !no_code_given && email_too && otp_reply && ['email','resend','cannot_find','another_way','no_phone'].includes(otp_reply.key)":call('otp_ranked_email_too','send-otp-email-too'),
      // the code already went to the email too: where both codes are, not a new contact question (prod 2026-12-13 CA56b10d)
      "condition: !no_code_given && otp_reply && otp_reply.key === 'email' && cargo.otpAltSent === true":say('otp_ranked_email_sent','{{otp_where}}','{{otp_where_es}}'),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'email'":toParent(call('otp_ranked_email','authenticate-user',{cell_number:'',email:'',retrying:true,declined_caller:true},'replace')),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'another_account'":toParent(call('otp_ranked_account','authenticate-user',{cell_number:'',email:'',retrying:true,declined_caller:true},'replace')),
      "condition: !no_code_given && otp_reply && (otp_reply.key === 'where' || otp_reply.key === 'cannot_find')":say('otp_ranked_where','{{otp_where}}','{{otp_where_es}}'),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'another_way'":say('otp_ranked_no_other_way','{{otp_where}}','{{otp_where_es}}'),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'has_code'":say('otp_ranked_has_code','Go ahead. Read me the six digits when you have them.','Adelante. Dígame los seis dígitos cuando los tenga.'),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'resend'":call('otp_ranked_resend','resend-otp-code',{resend_reason:'requested'}),
      // no code can reach the caller (owner 2026-12-27; prod 12-26, three calls sent back to the same phone and email): the closing says so and offers a person
      "condition: !no_code_given && otp_reply && otp_reply.key === 'no_contact'":call('otp_ranked_no_contact','verification-failed',{form:'{{cargo.authOptions.parent_form}}',unreachable:true},'reboot'),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'no_phone'":otpMenu('otp_ranked_no_phone',"No problem. Then the code can't reach you there. You can use the email on your account instead.",'No hay problema. Entonces el código no le puede llegar ahí. Puede usar el correo electrónico de su cuenta.',false),
      "condition: !no_code_given && otp_reply && otp_reply.key === 'no_other_account'":say('otp_ranked_no_other_account','I understand. We still need to secure access to your account.','Entiendo. Aún necesitamos asegurar el acceso a su cuenta.'),
      "condition: !no_code_given && otp_reply && ['later','text'].includes(otp_reply.key)":otpLater('otp_ranked_later'),
      "condition: !no_code_given && otp_reply && otp_reply.key === '__agent'":call('otp_ranked_agent','live-agent-requested',undefined,'reboot'),
      default:effect('otp_reply_route_none','true')}),
   effect('otp_word_count','(cargo.otpWordMisses=Number(cargo.otpWordMisses || 0)+(no_code_given?1:0),true)'),
   // Words alone end it at the sixth reply (owner 2026-12-04): at the third, callers still getting or saying the code lost it.
   when('otp_word_cap','no_code_given && cargo.otpWordMisses >= 6',verificationEnd('otp_word_end')),
   // a reason for the call authentication serves is acknowledged: verification comes first
   when('otp_usecase_ack',"no_code_given && otp_reply && String(otp_reply.key || '').indexOf('usecase:') === 0",say('otp_usecase_explain','Understood. First we need to finish verifying your identity. I sent you a message with a six-digit code in it. Read those six digits back to me. You can also {{cargo.verb}} EXIT to cancel.',"Entendido. Primero necesitamos completar la verificación de su identidad. Le envié un mensaje con un código de seis dígitos. Dígame esos seis dígitos. También puede {{cargo.voice ? 'decir' : 'escribir'}} SALIR para cancelar.")),
   when('otp_explanation',"no_code_given && !(no_code_given && otp_reply && String(otp_reply.key || '').indexOf('usecase:') === 0)",say('otp_explain','Let me explain. I sent you a message with a six-digit code in it. Read those six digits back to me. You can also {{cargo.verb}} EXIT to cancel.',"Le explico. Le envié un mensaje con un código de seis dígitos. Dígame esos seis dígitos. También puede {{cargo.voice ? 'decir' : 'escribir'}} SALIR para cancelar.")),
   effect('otp_format_count','(cargo.otpFormatMisses=Number(cargo.otpFormatMisses || 0)+(normalized_otp_code.length > 0 && normalized_otp_code.length !== 6?1:0),true)'),
   when('otp_format_cap','normalized_otp_code.length !== 6 && cargo.otpFormatMisses >= 3',verificationEnd('otp_format_end')),
   when('otp_format_retry','normalized_otp_code.length !== 6',call('otp_collect_again','get-and-validate-otp-code',undefined,'replace')),
   effect('otp_mismatch_count',"(cargo.otpMismatches=Number(cargo.otpMismatches || 0)+(!cargo.otpVerified && cargo.otpFailure === 'mismatch'?1:0),true)"),
   when('otp_mismatch_cap',"!cargo.otpVerified && cargo.otpFailure === 'mismatch' && cargo.otpMismatches >= 3",effect('otp_withdraw','(cargo.otpHash=null,cargo.otpAltHash=null,cargo.otpAltTimestamp=null,true)')),
   cases('otp_verified_result',{
      'condition: cargo.otpVerified === true':effect('otp_verified_record','(cargo.otpLateCode=String(normalized_otp_code),true)'),
      "condition: cargo.otpFailure === 'expired' || cargo.otpFailure === 'missing'":call('otp_refresh','resend-otp-code',{resend_reason:'{{cargo.otpFailure}}'}),
      "condition: cargo.otpFailure === 'mismatch' && cargo.otpMismatches >= 3":verificationEnd('otp_mismatch_end'),
      default:say('otp_mismatch',"That code didn't match. Let's try again.",'Ese código no coincide. Intentemos de nuevo.')}),
   set('otp_invite_text','invite_text',"language === 'es' ? typeof global_whatsapp_invite_es !== 'undefined' ? global_whatsapp_invite_es : '' : typeof global_whatsapp_invite !== 'undefined' ? global_whatsapp_invite : ''"),
   when('otp_invite',"!cargo.otpVerified && cargo.otpFailure === 'mismatch'",{id:'otp_invite_tool',type:'CALL-TOOL',tool:'send-whatsapp-invite',variable:'whatsapp_invite_sent',args:{accountSid:null,from:'{{cargo.twilioNumber}}',to:'{{cargo.otp_cell_number}}',inviteText:'{{invite_text}}',language:'{{language}}',container:'{{cargo}}'},onFail:set('otp_invite_failed','whatsapp_invite_sent','false')}),
   when('otp_invite_mention','whatsapp_invite_sent === true',say('otp_invite_sent','I texted you a WhatsApp link so you can try again on WhatsApp to help overcome voice limitations.','Te envié por texto un enlace de WhatsApp para que puedas intentarlo de nuevo allí y así evitar las limitaciones de la voz.')),
   when('otp_not_verified','cargo.otpVerified !== true',call('otp_retry_challenge','get-and-validate-otp-code',undefined,'replace'))]});
// Menu sentences are evaluated as SET values, so FLOW arguments remain plain paths.
for(const flow of [auth,validateCode]){
   for(const [name] of otpMenuMessages)flow.variables[name]={type:'string',value:''};
   flow.steps.unshift(...otpMenuMessages.map(([name,value])=>set(name,name,value.includes('{{')?value:JSON.stringify(value))));
}
const retryParams=[param('retry_misses','Replies already asked again','number'),param('error_message','Failure sentence'),param('error_message_es','Spanish failure sentence'),param('retry_flow','Retry destination'),param('cancel_flow','Exit destination'),param('capture_patterns','Declared contact capture readers','array'),param('retry_call_type','reboot or replace'),param('allow_code_entry','Accept the active six-digit challenge','boolean'),param('question','Retry question'),param('question_es','Spanish retry question'),param('caller_outcome','Unresolved outcome'),param('caller_reason','Unresolved reason'),param('parent_form','Owning task FORM instance'),param('contact_options','Contact field protocol declaration','object')];
const retry=worker('generic-retry-with-options','GenericRetryWithOptions','Collect a retry, alternate contact, code or exit through the shared FORM adapter.',{scope:'isolated',parameters:retryParams,variables:vars({error_message:'',error_message_es:'',retry_flow:'authenticate-user',cancel_flow:'contact-support',capture_patterns:[],retry_call_type:'reboot',allow_code_entry:false,question:'',question_es:'',caller_outcome:'',caller_reason:'',parent_form:'',contact_options:null,retry_misses:0,retry_known:false,retry_picked:'',retry_feedback:null,retry_asked:'',retry_reply:null,retry_ranked:[{key:'yes',label:'wants to try again'},{key:'exit',label:'does not want to try again and stops here'},{key:'__agent',label:'speak with a person (a live agent)'}],user_choice:'',smart_capture_result:null,normalized_otp_code:'',retry_question:'',retry_question_es:'',retry_yes_words:['phone','email','cell','mobile','teléfono','telefono','celular','móvil','movil','correo electrónico','correo','try again','try it again','retry','intentar','intentarlo','intentar de nuevo','intentar nuevamente','intentarlo de nuevo','intentarlo otra vez','de nuevo','nuevamente','otra vez','reintentar','volver a intentar','volver a intentarlo'],retry_otp_profiles:otpProfiles('generic-retry-with-options'),retry_profiles_base:[{name:'phone',label:'phone number',label_es:'número de teléfono',profile:{kind:'phone'}},{name:'email_address',label:'email address',label_es:'correo electrónico',profile:{kind:'email'}}],retry_profiles:[]}),contract:{role:'collector',summary:'Common bounded service retry menu'},steps:[
   // A parent is the menu's owning task only while it exists: a verification inside a task the caller has since closed leaves its
   // name in cargo.authOptions, and opening under a closed task fails (prod 2026-11-10, a case closed by NO, then an account switch).
   set('retry_parent','parent_form',"[parent_form,cargo.authOptions && cargo.authOptions.parent_form,cargo.contactOptions && cargo.contactOptions.parent_form].filter(function (p) {return !!p && !!(cargo.forms && cargo.forms[p]);})[0] || ''"),
   // The menu answers what its capture declares: an account number in the tenant's pattern (get-cell-or-email's
   // account_pattern, carried in cargo.authCapture) is the menu's own answer, never the parent's, so it reaches the lookup.
   set('retry_profiles','retry_profiles',"retry_profiles_base.concat((Array.isArray(capture_patterns) ? capture_patterns : []).filter(function (c) {return c && c.variable === 'acct_number' && c.regex;}).slice(0,1).map(function (c) {return {name:'account',label:'account number',label_es:'número de cuenta',profile:{kind:'identifier',pattern:c.regex}};}),retry_otp_profiles)"),
   set('retry_question','retry_question',"error_message+' '+(question || 'Would you like to try again?')+' To retry '+(cargo.voice?'Press 1 or ':'')+cargo.verb+' YES. '+(callerTextNumber(cargo)?'To switch to text press 9 or '+cargo.verb+' TEXT. ':'')+'To abort '+(cargo.voice?'press the asterisk key or ':'')+cargo.verb+' EXIT.'"),
   set('retry_question_es','retry_question_es',"error_message_es+' '+(question_es || '¿Le gustaría intentar nuevamente?')+' Para reintentar '+(cargo.voice?'Presione 1 o ':'')+cargo.verb_es+' SÍ. '+(callerTextNumber(cargo)?'Para cambiar a texto presione 9 o '+cargo.verb_es+' TEXTO. ':'')+'Para salir '+(cargo.voice?'presione la tecla de asterisco o ':'')+cargo.verb_es+' SALIR.'"),
   call('retry_collect','collect-service-answer',{profiles:'{{retry_profiles}}',question:'{{retry_question}}',question_es:'{{retry_question_es}}',keypad:{min:1,max:1},parent_form:'{{parent_form}}'}),
   set('retry_answer','user_choice','String(cargo.serviceAnswer.raw || "").trim().replace(/[.,!?;:]+$/,"")'),
   set('retry_default_cancel','cancel_flow',"cancel_flow || 'contact-support'"),
   when('retry_unknown_key_question','/^\\s*[2-8]\\s*$/.test(user_choice)',set('retry_unknown_question','retry_question',"'Sorry, that is not an option. To retry '+(cargo.voice?'Press 1 or ':'')+cargo.verb+' YES. '+(callerTextNumber(cargo)?'To switch to text press 9 or '+cargo.verb+' TEXT. ':'')+(cargo.voice?'For an agent press 0. ':'')+'To abort '+(cargo.voice?'press the asterisk key or ':'')+cargo.verb+' EXIT.'")),
   when('retry_unknown_key_question_es','/^\\s*[2-8]\\s*$/.test(user_choice)',set('retry_unknown_question_es','retry_question_es',"'Lo siento, esa no es una opción. Para reintentar '+(cargo.voice?'Presione 1 o ':'')+cargo.verb_es+' SÍ. '+(callerTextNumber(cargo)?'Para cambiar a texto presione 9 o '+cargo.verb_es+' TEXTO. ':'')+(cargo.voice?'Para un agente presione 0. ':'')+'Para salir '+(cargo.voice?'presione la tecla de asterisco o ':'')+cargo.verb_es+' SALIR.'")),
   when('retry_unknown_key','/^\\s*[2-8]\\s*$/.test(user_choice)',call('retry_bad_key_collect','collect-service-answer',{profiles:'{{retry_profiles}}',question:'{{retry_question}}',question_es:'{{retry_question_es}}',keypad:{min:1,max:1},parent_form:'{{parent_form}}'})),
   set('retry_latest_answer','user_choice','String(cargo.serviceAnswer.raw || "").trim().replace(/[.,!?;:]+$/,"")'),set('retry_capture','smart_capture_result','capture_patterns && capture_patterns.length ? normalizeAndFindCapture(user_choice,capture_patterns) : null'),
   cases('retry_capture_route',{'condition: smart_capture_result && retry_call_type === "replace"':toParent(call('retry_captured_replace','{{retry_flow}}',{cell_number:'',email:'','{{smart_capture_result.variable}}':'{{smart_capture_result.value}}',retry_flow:'{{retry_flow}}',cancel_flow:'{{cancel_flow}}',retrying:true,contact_options:null,parent_form:'{{parent_form}}'},'replace')),'condition: smart_capture_result':call('retry_captured_reboot','{{retry_flow}}',{'{{smart_capture_result.variable}}':'{{smart_capture_result.value}}',retry_flow:'{{retry_flow}}',cancel_flow:'{{cancel_flow}}',retrying:true,contact_options:null,parent_form:'{{parent_form}}'},'reboot'),default:effect('retry_no_capture','true')}),
   set('retry_typed_code','normalized_otp_code',"allow_code_entry && user_choice.replace(/\\D/g,'').length === 6 ? user_choice.replace(/\\D/g,'') : ''"),when('retry_validate_code','!!normalized_otp_code',call('retry_code_validate','validate-otp-code')),
   // A reply no key or whole answer settles goes to the reply ranker: it may pick an option, and a reply that picks none is asked again (twice at most), so a stray word never leaves this menu.
   set('retry_known','retry_known',"!!normalized_otp_code || (user_choice.trim() === '1' || isAnswer(user_choice,'yes',retry_yes_words)) || user_choice.trim() === '9' || isAnswer(user_choice,'text') || isAgentRequest(user_choice) || !user_choice.trim() || /^\\d$/.test(user_choice.trim()) || isExitRequest(user_choice)"),
   set('retry_rank_asked','retry_asked',"language === 'es' ? retry_question_es : retry_question"),
   set('retry_offers','retry_ranked',`retry_ranked.concat(${textSwitchChoices})`),
   when('retry_rank','!retry_known',{id:'retry_rank_dispatch',type:'DISPATCH',outcome:'{{caller_outcome}}',reason:'{{caller_reason}}',onResponse:'continue',responseContext:'Current question: {{retry_asked}}',responseChoices:'retry_ranked',responseVariable:'retry_reply'}),
   set('retry_picked','retry_picked',"retry_reply && retry_reply.key || ''"),
   set('retry_feedback','retry_feedback',`retry_picked === 'text' ? {en:'Switching to text ends this call.',es:'Cambiar a texto termina esta llamada.'} : {en:"Sorry, I didn't catch that.",es:'Disculpe, no le entendí.'}`),
   when('retry_again',"!retry_known && (!retry_picked || retry_picked === 'text') && retry_misses < 1",call('retry_ask_again','generic-retry-with-options',{error_message:'{{retry_feedback.en}}',error_message_es:'{{retry_feedback.es}}',retry_flow:'{{retry_flow}}',cancel_flow:'{{cancel_flow}}',capture_patterns:'{{capture_patterns}}',retry_call_type:'{{retry_call_type}}',allow_code_entry:'{{allow_code_entry}}',question:'{{question}}',question_es:'{{question_es}}',caller_outcome:'{{caller_outcome}}',caller_reason:'{{caller_reason}}',parent_form:'{{parent_form}}',contact_options:'{{contact_options}}',retry_misses:1},'replace')),
   cases('retry_decision',{'condition: normalized_otp_code && cargo.otpVerified === true':end('retry_verified'),"condition: (retry_picked === 'yes' || user_choice.trim() === '1' || isAnswer(user_choice,'yes',retry_yes_words)) && retry_call_type === 'replace'":toParent(call('retry_yes_replace','{{retry_flow}}',{retrying:true,cell_number:'',email:'',contact_options:null,parent_form:'{{parent_form}}'},'replace')),"condition: retry_picked === 'yes' || user_choice.trim() === '1' || isAnswer(user_choice,'yes',retry_yes_words)":call('retry_yes_reboot','{{retry_flow}}',{retrying:true,contact_options:null,parent_form:'{{parent_form}}'},'reboot'),"condition: user_choice.trim() === '9' || isAnswer(user_choice,'text')":call('retry_text','switch-to-text',undefined,'reboot'),"condition: retry_picked === '__agent' || isAgentRequest(user_choice)":call('retry_agent','live-agent-requested',undefined,'reboot'),"condition: retry_picked === 'exit' || !user_choice.trim() || /^\\d$/.test(user_choice.trim()) || isExitRequest(user_choice)":call('retry_cancel','{{cancel_flow}}',undefined,'reboot'),// Giving up is never silent (owner 2026-11-11): two unread replies end at the menu's declared exit, which tells the caller,
      // the same closing as EXIT. A new request has already left through the reply ranker above.
      default:{...call('retry_give_up','{{cancel_flow}}',undefined,'reboot'),outcome:'{{caller_outcome}}',reason:'{{caller_reason}}'}})]});
const EMAIL_CHOICES={ok:['1','ok','okay','yes','send','send it','si','sí','enviar','envíalo','correcto'],another:['otro correo','otro correo electrónico','otro correo electronico','otro email','otra dirección','otra direccion','a otro correo','another email','a different email','different email','other email','another address','a different address']};
export function emailReadback(address,voice,es=false) {
   let said=String(address || '');if(voice)said=said.split('').join(' ').replace(/ @ /,es?' arroba ':' at ').replace(/ \. /g,es?' punto ':' dot ').replace(/ _ /g,es?' guion bajo ':' underscore ').replace(/ - /g,es?' guion ':' dash ');
   return (es?'Tengo ':'I have ')+said+(es?'. ¿Es correcto? ':'. Is that right? ')+(es?voice?'Presione 1 o diga':'Escriba':voice?'Press 1 or say':'Type')+(es?' SÍ, o ':' YES, or ')+(es?voice?'presione 2 o diga':'escriba':voice?'press 2 or say':'type')+(es?' NO.':' NO.');
}
const email=worker('ask-email','AskEmail','Collect an email through shared FORM matching, retaining field-specific spelling and readback behavior.',{scope:'isolated',parameters:[param('question','English email question'),param('question_es','Spanish email question'),param('on_file','Known email offered by OK'),param('attempt','Retry attempt'),param('why','invalid, retry or more'),param('confirm','Read back a caller-supplied known address'),param('parent_form','Owning task FORM instance'),param('email_state','Internal field protocol state','object')],variables:vars({question:'',question_es:'',on_file:'',attempt:'',why:'',confirm:'',parent_form:'',email_state:null,email_question:'',email_question_es:'',email_raw:'',email_found:'',email_spelling:false,email_new:false,email_choice:'',email_rank_asked:'',email_rank_offers:[],email_rank_reply:null,email_rb_pick:'',email_rb_asked:'',email_rb_offers:[],email_rb_reply:null,email_ranked:false,email_stay:false,email_readback:'',email_readback_es:'',email_corrected:'',email_choices:EMAIL_CHOICES,email_profiles_base:[{name:'email_address',label:'email address',label_es:'correo electrónico',profile:{kind:'email'}},{...rawFor('ask-email'),form_client:false}],email_profiles:[],email_confirm_profiles:[{name:'decision',label:'email confirmation',label_es:'confirmación de correo',profile:{kind:'choice',choices:[{key:'no',phrases:['2','no','wrong','incorrect','incorrecto'],form_client:{label:'No',label_es:'No'}},{key:'yes',phrases:['1','yes','sí','si','correct','correcto'],form_client:{label:'Yes',label_es:'Sí'}}]}},rawFor('ask-email')]}),contract:{role:'collector',summary:'Email field spelling and readback service',result:{path:'cargo.email',type:'string'}},steps:[
   set('email_protocol','email_state',"email_state || {question:question,question_es:question_es || question,on_file:on_file,confirm:confirm === true || confirm === 'true',attempt:Number(attempt || 0),why:why,draft:why === 'more'?String(cargo.emailDraft || ''):'',ending:'',parent_form:parent_form}"),
   // Asked for a must_complete form, a worded reply that gives no address is asked again and never counted (owner 2027-01-01).
   set('email_stay','email_stay',"!!email_state.parent_form && formMustComplete(cargo,email_state.parent_form,'')"),
   set('email_profiles','email_profiles',"email_profiles_base.concat(email_state.on_file ? [{name:'known_email_choice',label:'email destination choice',label_es:'opción de destino del correo',profile:{kind:'choice',choices:[{key:'ok',phrases:email_choices.ok,form_client:{label:'Use this email',label_es:'Usar este correo'}},{key:'another',phrases:email_choices.another,form_client:{label:'Another email',label_es:'Otro correo'}}]}}] : [])"),
   set('email_question','email_question',"email_state.why === 'ending' ? 'What comes after '+email_state.ending.split('@')[1]+'? For example, dot com.' : email_state.why === 'more' ? 'Got it. Go on.' : email_state.why === 'first' ? formFirstLine(cargo,email_state.parent_form,'',false)+email_state.question : (email_state.attempt>0 ? email_state.why === 'retry' ? \"Okay, let's try again. \" : \"That doesn't look like an email address. \" : '')+email_state.question"),
   set('email_question_es','email_question_es',"email_state.why === 'ending' ? '¿Qué sigue después de '+email_state.ending.split('@')[1]+'? Por ejemplo, punto com.' : email_state.why === 'more' ? 'Entendido. Continúe.' : email_state.why === 'first' ? formFirstLine(cargo,email_state.parent_form,'',true)+email_state.question_es : (email_state.attempt>0 ? email_state.why === 'retry' ? 'De acuerdo, intentemos de nuevo. ' : 'Eso no parece un correo electrónico. ' : '')+email_state.question_es"),
   // An address given at the read-back is read back in its turn (owner 2026-12-08; prod 12-07 CA318720 12:12: a correction there was
   // claimed by the owning form, acknowledged 'Got it', and the first reading was sent). The read-back owns its answer: it is asked
   // with no parent form, so the owning form never claims a correction made there.
   when('email_ask',"!email_state.readback",call('email_collect','collect-service-answer',{profiles:'{{email_profiles}}',question:'{{email_question}}',question_es:'{{email_question_es}}',keypad:{min:1,max:1},parent_form:'{{email_state.parent_form}}',context:'email',context_es:'correo'})),
   set('email_raw','email_raw','email_state.readback ? "" : String(cargo.serviceAnswer.raw || "")'),
   cases('email_command',{"condition: isAgentRequest(email_raw)":call('email_agent','live-agent-requested',undefined,'reboot'),"condition: isExitRequest(email_raw)":call('email_exit','contact-support',{support_context:'email',support_context_es:'correo'},'reboot'),default:effect('email_is_answer','true')}),
   set('email_choice','email_choice',"pickChoice(email_raw,[{key:'ok',phrases:email_choices.ok},{key:'another',phrases:email_choices.another}],false)"),
   // A reply in words that no reader above takes goes to the reply ranker with the question's own options (owner 2026-12-09, the
   // contact question's pattern): prod 12-08 'Ok, para enviarlo.' at 'Presione 1 o diga OK para enviarlo' was sent to the Guru by a
   // word count. An address, an attempt at one (an @, 'at', 'arroba'), a provider without its ending and a spelled fragment are
   // read lexically and never ranked.
   set('email_rank_asked','email_rank_asked',"language === 'es' ? email_question_es : email_question"),
   set('email_rank_offers','email_rank_offers',"email_state.on_file ? [{key:'ok',label:'wants it sent to the email address on file'},{key:'another',label:'wants it sent to a different email address'}] : email_stay ? [{key:'__agent',label:'speak with a person (a live agent)'}] : []"),
   set('email_rank_clear','email_rank_reply','null'),
   set('email_ranked','email_ranked',"!email_choice && !readEmail(email_raw) && !(email_state.draft && readEmail(email_state.draft+' '+email_raw)) && !(email_state.ending && emailEnding(email_raw)) && !emailWithoutEnding(email_raw) && !isSpelledFragment(email_raw) && !/@|\\b(?:at|arroba)\\b/i.test(email_raw) && /[a-záéíóúüñ]/i.test(email_raw)"),
   when('email_other_request_clear','email_ranked',effect('email_other_request_draft',"(email_state.draft='',cargo.emailDraft='',true)")),
   // with no address on file the question has no options of its own: the ranker reads only answers / abort / new request
   when('email_rank',"email_ranked && email_rank_offers.length > 0",{id:'email_rank_dispatch',type:'DISPATCH',onResponse:'continue',responseContext:'Current question: {{email_rank_asked}}',responseChoices:'email_rank_offers',responseStay:'email_stay',responseVariable:'email_rank_reply',outcome:'unresolved',reason:'email_prompt_off_topic'}),
   when('email_rank_open',"email_ranked && !email_rank_offers.length",{id:'email_rank_open_dispatch',type:'DISPATCH',onResponse:'continue',responseContext:'Current question: {{email_rank_asked}}',outcome:'unresolved',reason:'email_prompt_off_topic'}),
   set('email_rank_pick','email_choice',"email_choice || (email_ranked && email_rank_reply && email_rank_reply.key ? String(email_rank_reply.key) : '')"),
   when('email_rank_agent',"email_choice === '__agent'",call('email_rank_agent_flow','live-agent-requested',undefined,'reboot')),
   when('email_first_mark',"email_stay && email_ranked && !email_choice",effect('email_first_state',"(email_state.why='first',email_state.ending='',true)")),
   when('email_first',"email_stay && email_ranked && !email_choice",call('email_first_field','ask-email',{email_state:'{{email_state}}'},'replace')),
   set('email_parse','email_found',"email_state.readback || (email_state.ending && emailEnding(email_raw) ? email_state.ending+emailEnding(email_raw) : '') || (email_state.draft ? readEmail(email_state.draft+' '+email_raw) : '') || readEmail(email_raw) || (email_choice === 'ok' && email_state.on_file ? String(email_state.on_file).toLowerCase() : '')"),
   effect('email_readback_taken',"(email_state.readback='',true)"),
   // a known provider without its ending (owner 2026-11-18): only what comes after the provider is asked; any other reply drops it
   effect('email_ending_drop',"(email_state.ending='',email_state.why=email_state.why === 'ending' ? '' : email_state.why,true)"),
   when('email_keep_ending',"!email_found && !email_choice && !!emailWithoutEnding(email_raw)",effect('email_ending_draft',"(email_state.ending=emailWithoutEnding(email_raw),email_state.why='ending',email_state.draft='',cargo.emailDraft='',true)")),
   when('email_ask_ending',"!email_found && !!email_state.ending",call('email_ending_field','ask-email',{email_state:'{{email_state}}'},'replace')),
   set('email_fragment','email_spelling',"!email_found && !email_choice && isSpelledFragment(email_raw) && email_state.draft.length<200"),
   when('email_keep_spelling','email_spelling',effect('email_draft',"(email_state.draft=(email_state.draft+' '+email_raw).trim(),email_state.why='more',cargo.emailDraft=email_state.draft,true)")),
   when('email_more','email_spelling',call('email_more_field','ask-email',{email_state:'{{email_state}}'},'replace')),
   set('email_new','email_new','!!email_found && (email_state.confirm || String(email_state.on_file || "").toLowerCase() !== email_found)'),
   set('email_readback','email_readback',expression(emailReadback,'email_found','cargo.voice')),set('email_readback_es','email_readback_es',expression(emailReadback,'email_found','cargo.voice','true')),
   when('email_verify_new','email_new',call('email_readback_collect','collect-service-answer',{profiles:'{{email_confirm_profiles}}',question:'{{email_readback}}',question_es:'{{email_readback_es}}',keypad:{min:1,max:1},parent_form:'',context:'email',context_es:'correo'})),
   // The read-back's own NO words before the address are the answer to it, not part of the address ("no, ana@x.com").
   set('email_corrected','email_corrected',"email_new && readEmail(String(cargo.serviceAnswer.raw || '').replace(/^\\s*(?:no|wrong|incorrect|incorrecto)\\b[\\s,.;:!-]*/i,'')) !== email_found ? readEmail(String(cargo.serviceAnswer.raw || '').replace(/^\\s*(?:no|wrong|incorrect|incorrecto)\\b[\\s,.;:!-]*/i,'')) : ''"),
   when('email_readback_correction','!!email_corrected',effect('email_readback_state',"(email_state.readback=email_corrected,email_state.confirm=true,email_state.why='',email_state.attempt=0,email_state.draft='',cargo.emailDraft='',true)")),
   when('email_readback_again','!!email_corrected',call('email_readback_field','ask-email',{email_state:'{{email_state}}'},'replace')),
   // YES or NO as the whole reply is read here; a reply in words is ranked against them (owner 2026-12-09; prod 12-08 CAca6195 'It is
   // right there.' went to the Guru, which said 'Thank you for confirming', and nothing was sent). An unread reply is a NO.
   set('email_rb_lexical','email_rb_pick',"email_new ? (pickChoice(cargo.serviceAnswer.raw,[{key:'no',phrases:['2','no','wrong','incorrect','incorrecto']},{key:'yes',phrases:['1','yes','sí','si','correct','correcto']}],false) || '') : ''"),
   set('email_rb_asked','email_rb_asked',"language === 'es' ? email_readback_es : email_readback"),
   set('email_rb_offers','email_rb_offers',"[{key:'yes',label:'says the email address read back is correct'},{key:'no',label:'says the email address read back is wrong'},{key:'__agent',label:'speak with a person (a live agent)'}]"),
   set('email_rb_clear','email_rb_reply','null'),
   when('email_readback_rank',"email_new && !email_rb_pick && /[a-záéíóúüñ]/i.test(String(cargo.serviceAnswer.raw || ''))",{id:'email_readback_rank_dispatch',type:'DISPATCH',onResponse:'continue',responseContext:'Current question: {{email_rb_asked}}',responseChoices:'email_rb_offers',responseStay:'email_stay',responseVariable:'email_rb_reply',outcome:'unresolved',reason:'email_readback_off_topic'}),
   set('email_rb_ranked','email_rb_pick',"email_rb_pick || (email_rb_reply && email_rb_reply.key ? String(email_rb_reply.key) : '')"),
   when('email_rb_agent',"email_new && email_rb_pick === '__agent'",call('email_rb_agent_flow','live-agent-requested',undefined,'reboot')),
   // the read-back of a must_complete question: a reply that is neither YES nor NO hears it again
   when('email_rb_first_mark',"email_stay && email_new && !email_rb_pick && !!email_rb_reply",effect('email_rb_first_state','(email_state.readback=email_found,email_state.confirm=true,true)')),
   when('email_rb_first',"email_stay && email_new && !email_rb_pick && !!email_rb_reply",call('email_rb_first_field','ask-email',{email_state:'{{email_state}}'},'replace')),
   when('email_readback_wrong',"email_new && email_rb_pick !== 'yes'",set('email_rejected','email_found',"''")),
   when('email_got_address','!!email_found',effect('email_store',"(cargo.email=email_found,cargo.emailDraft='',true)")),when('email_return_address','!!email_found',end('email_complete')),
   when('email_other_address',"email_choice === 'another' && !!email_state.on_file",effect('email_change_offer',"(email_state.question='What email address should I send it to?',email_state.question_es='¿A qué correo electrónico se lo envío?',email_state.on_file='',email_state.confirm=false,email_state.attempt=-1,true)")),
   effect('email_retry_state',"(email_state.attempt+=1,email_state.why=email_new?'retry':'invalid',email_state.draft='',cargo.emailDraft='',true)"),
   when('email_retry','email_state.attempt<2',call('email_retry_field','ask-email',{email_state:'{{email_state}}'},'replace')),
   effect('email_no_value',"(cargo.email='',cargo.emailDraft='',true)")]});

/** Reenter the existing owning FORM or its gate without making the owner its own parent. */
export function identityResumeContext(forms,owner,target,identifiers={}) {
   const state=forms && forms[owner];
   if(state && state.definition===target && ['acct_number','cell_number','email'].some(key=>!!identifiers[key])){
      state.arguments ||= {};
      for(const key of ['acct_number','cell_number','email'])state.arguments[key]=String(identifiers[key] || '');
   }
   return state && state.definition===target?{form_instance:owner,parent_form:state.parent || '',result_input:state.result_input || ''}:{form_instance:'',parent_form:owner || '',result_input:''};
}
const resume=worker('resume-identity-caller','ResumeIdentityCaller','Resume the caller of an account recovery with its original FORM instance and gate policy.',{
   parameters:[param('retry_flow','Caller definition to resume'),param('parent_form','Owning task FORM instance'),param('gate_options','Gate policy retained across recovery','object'),param('cell_number','New phone identifier'),param('email','New email identifier'),param('acct_number','New account identifier')],
   variables:vars({retry_flow:'get-account',parent_form:'',gate_options:null,cell_number:'',email:'',acct_number:'',resume_context:null}),
   contract:{role:'router',summary:'Identity recovery resumes the existing owner and preserves its ancestry'},
   steps:[set('identity_resume_context','resume_context',expression(identityResumeContext,'cargo.forms','parent_form','retry_flow','{acct_number:acct_number,cell_number:cell_number,email:email}')),
      toParent(call('identity_resume_caller','{{retry_flow}}',{form_instance:'{{resume_context.form_instance}}',parent_form:'{{resume_context.parent_form}}',result_input:'{{resume_context.result_input}}',gate_options:'{{gate_options}}',cell_number:'{{cell_number}}',email:'{{email}}',acct_number:'{{acct_number}}'},'replace'))]
});
// The closing a verification out of attempts says: the task it was for (authenticate-user's task), and that the caller can try
// again once the code can reach them (owner wording 2026-10-30); part 'agent' is its last sentence, said after the tenant's
// failed_flow. An unknown action result keeps its hold notice, with no agent sentence; so does a channel where the host says
// no person can be reached (cargo.agentReachable false; owner 2026-11-28: offer only a person someone can take).
export function verificationFailedText(cargo,ended,es=false,part='') {
   const hold=!!(ended && ended.recovery && ended.recovery.mode==='hold');
   if(part==='agent')return hold || cargo.agentReachable===false?'':es?'Para hablar con una persona, '+cargo.verb_es+' AGENTE.':'To reach a person, '+cargo.verb+' AGENT.';
   if(hold)return es?'El resultado de su solicitud anterior sigue sin confirmarse. Nuestro equipo debe revisarlo antes de otro intento.':'The result of your earlier request is still unknown. Our team needs to check it before another attempt.';
   const task=String((cargo.authOptions && (es?cargo.authOptions.task_es:cargo.authOptions.task)) || '');
   return es?'No pude verificar su cuenta, así que no puedo '+(task || 'continuar')+' en este momento. Cuando pueda recibir el código para esta cuenta, podemos intentarlo de nuevo.'
      :"I wasn't able to verify your account, so I can't "+(task || 'continue')+' right now. Whenever you have access to receive the code for this account, we can try again.';
}
const failed=worker('verification-failed','VerificationFailed','End a verification that ran out of attempts: retire the owning task, set cargo.verificationFailed, report it unresolved (verification_failed), say so, run the failed_flow given to authenticate-user, then offer an agent.',{
   // cargo.verificationUnreachable tells the tenant's failed_flow to send nothing to contacts the caller says they lost (owner 2026-12-27).
   parameters:[param('form','Owning task FORM instance'),param('unreachable','The caller said no code can reach them: sets cargo.verificationUnreachable for the failed_flow','boolean')],variables:vars({form:'',unreachable:false,ended:null,vf_text:'',vf_text_es:'',vf_agent:'',vf_agent_es:''}),
   contract:{role:'worker',summary:'Clean end of a failed verification'},
   steps:[set('vf_retire','ended',"form && cargo.forms && cargo.forms[form] ? cancelFormTask(cargo,form) : null"),
      effect('vf_clear_code',"(cargo.otpHash=null,cargo.otpTimestamp=null,cargo.otpAltHash=null,cargo.otpAltTimestamp=null,cargo.verificationFailed=true,cargo.verificationUnreachable=unreachable === true || unreachable === 'true',true)"),
      set('vf_text','vf_text',expression(verificationFailedText,'cargo','ended')),set('vf_text_es','vf_text_es',expression(verificationFailedText,'cargo','ended','true')),
      {id:'vf_say',type:'SAY',value:'{{vf_text}}',value_es:'{{vf_text_es}}',outcome:"{{ended && ended.recovery && ended.recovery.mode === 'hold' ? ended.outcome : 'unresolved'}}",reason:"{{ended && ended.recovery && ended.recovery.mode === 'hold' ? ended.reason : 'verification_failed'}}"},
      {id:'vf_failed_flow',type:'CASE',branches:{"condition: !(ended && ended.recovery && ended.recovery.mode === 'hold') && !!(cargo.authOptions && cargo.authOptions.failed_flow)":call('vf_run_failed_flow','{{cargo.authOptions.failed_flow}}',{}),default:set('vf_failed_flow_skip','noop','true')}},
      set('vf_agent','vf_agent',expression(verificationFailedText,'cargo','ended','false',"'agent'")),set('vf_agent_es','vf_agent_es',expression(verificationFailedText,'cargo','ended','true',"'agent'")),
      {id:'vf_offer_agent',type:'CASE',branches:{'condition: !!vf_agent':{id:'vf_agent_say',type:'SAY',value:'{{vf_agent}}',value_es:'{{vf_agent_es}}'},default:set('vf_agent_skip','noop','true')}},
      end('vf_end')]
});
// The global exit (owner 2026-11-11): the engine starts this flow when the whole answer is *, EXIT, QUIT or SALIR (and the
// question declares no choice of its own for it), after every flow has ended. Default (1.52.0, owner 2026-11-11): the process cancelled at the
// caller's request, or thanks when the outcome in force is resolved, each ending with an offer of more help; no contact list (the caller chose
// to leave, they are not stuck). A tenant
// gives the global exit its own path with a flow that `wraps` this one; the engine then starts that wrapper.
const globalExit=worker('global-exit','GlobalExit','Worker (started by the engine): the caller exited; say the process was cancelled at their request (thanks when the outcome in force is resolved) and offer more help.',{scope:'isolated',version:'1.1.0',parameters:[param('exit_outcome','The declared outcome in force when the caller exited (resolved: thanks)'),param('support_context','What the caller needed help with (the question\'s exit_context), English; not spoken since 1.52.0'),param('support_context_es','The same in Spanish')],steps:[
   {id:'global_exit_say',type:'SAY',value:"{{exit_outcome === 'resolved' ? 'Thank you for contacting us! Is there anything else I can help you with?' : 'The process has been cancelled at your request. Is there anything else I can help you with?'}}",value_es:"{{exit_outcome === 'resolved' ? '¡Gracias por comunicarse con nosotros! ¿Hay algo más en lo que pueda ayudarle?' : 'El proceso fue cancelado a petición suya. ¿Hay algo más en lo que pueda ayudarle?'}}",outcome:"{{exit_outcome === 'resolved' ? 'resolved' : 'user_aborted'}}",reason:"{{exit_outcome === 'resolved' ? 'left_after_resolved' : 'exit_requested'}}"}]});
export const FLOWS=[speakerOffer,speakerTake,taskGate,resume,service,rawTransport,contact,misread,declined,splitFailed,rejected,auth,code,validateCode,emailToo,retry,email,failed,globalExit];

