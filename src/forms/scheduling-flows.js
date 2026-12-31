/**
 * Scheduling (owner 2026-12-05): the shared workers behind the tenant's booking, reschedule and cancel forms.
 * Tenant-agnostic; built into the system set like transfer-to-line.
 *
 * The User Admin Scheduling card writes ordinary native Performers that call these workers. Like the Leads card, it writes
 * the tenant's settings into those flows when it saves: each form's sched-start call carries them as `settings`, and
 * sched-start keeps them in the form's data (cargo.forms[form].data.settings) for the other workers:
 *   { hours: { timezone, hours },                      the business hours (the User Admin hours editor's shape)
 *     calendars: [{ key, name, name_es?, schedule?, zips?, skills? }],
 *     services: { <key>: { name, name_es?, length, buffer?, time: 'exact'|'window', step?, windows?, per?,
 *                 avail: 'check'|'accept', notice?, ahead?, skill?, who: 'pick'|'first'|'later', leads: 'us'|'customer',
 *                 cutoff? (minutes before the start after which it cannot be changed here) } } }
 * A booking form's services hold the one it books; the reschedule and cancel forms hold every service. The channel's own
 * number identifies the customer on a call or a text (cargo.channel, set by the host); on the web a one-time code does.
 *
 * One host tool, iag:calendar ({ op, request, container: the cargo }), does everything that needs a tenant's data or credentials:
 *   busy   { calendars, days }        → [{ calendar, start, end }]
 *   find   {}                         → { bookings: [{ id, service, calendar, start, end, date, from, to, window, address? }] }
 *          the bookings of the verified customer: the caller's own number, or the contact a one-time code proved
 *   book   { service, calendar, start, end, window, zip, customer, address? } → { status: 'booked'|'taken'|'failed', id? }
 *   move   { id, service, calendar, start, end, window }           → { status: 'moved'|'taken'|'failed' } (the old time
 *          is kept until the new one is booked)
 *   cancel { id }                                                   → { status: 'cancelled'|'failed' }
 *
 * The forms: the tenant authors a booking form per service (name, description and its own fields, as the Leads card
 * writes them); the host's Save calls attachScheduling(form, {service, op:'book'}) for the fixed part (inputs sched_zip,
 * sched_calendar, sched_when, sched_slot, the first step, the read-back and the action) and installs
 * schedulingChangeForms() for reschedule and cancel. Both are below; the journeys test exactly these.
 */
import {defineWorker} from './contracts.js';

const S=(id,variable,value)=>({id,type:'SET',variable,value});
const W=(id,condition,step)=>({id,type:'CASE',branches:{['condition: '+condition]:step,default:S(id+'_skip','noop','true')}});
const V=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,{type:Array.isArray(v)?'array':v===null||typeof v==='object'?'object':typeof v,value:v}]));
const E=(fn,...args)=>`(${fn.toString()})(${args.join(',')})`;
const P=(name,type='string')=>({name,type,description:name});
const C=(id,summary,steps,extra={})=>defineWorker({id,name:id.split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(''),description:summary,...extra,contract:{role:'worker',summary,...extra.contract},steps});
const CALENDAR=(id,op,request,variable,fallback)=>({id,type:'CALL-TOOL',tool:'iag:calendar',variable,args:{op,request,container:'{{cargo}}'},onFail:S(id+'_failed',variable,fallback)});
// Ends the form and every flow under it: a worker's own END would end only the worker, and the form would ask on.
// Its wording is set in the worker's own stop_* variables first, so the new root flow receives plain values.
const STOP=(id,condition,message,message_es,outcome,reason)=>[
   S(id+'_message','stop_message',message),S(id+'_message_es','stop_message_es',message_es),S(id+'_outcome','stop_outcome',outcome),S(id+'_reason','stop_reason',reason),
   W(id,condition,{id:id+'_flow',type:'FLOW',value:'sched-stop',callType:'reboot',parameters:{message:'{{stop_message}}',message_es:'{{stop_message_es}}',outcome:'{{stop_outcome}}',reason:'{{stop_reason}}'}})];
const STOP_VARS={stop_message:'',stop_message_es:'',stop_outcome:'',stop_reason:''};
const ANYTHING_ELSE=" {{anythingElse('en')}}";
const ANYTHING_ELSE_ES=" {{anythingElse('es')}}";

// ---- pure pieces, inlined into the expressions (standard functions are in scope by name there) ----

// The form's settings, as its own flow passes them, and the service the form names.
function startData(cargo, form, service, op, settings) {
   const cfg = settings && typeof settings === 'object' ? settings : {}, svc = (cfg.services || {})[service] || null, cals = Array.isArray(cfg.calendars) ? cfg.calendars : [];
   // every flag a form's conditions read is set, false when it does not apply: an unset one blocks the form
   const data = Object.assign({again: false}, cargo.forms[form].data || {}, {settings: cfg, op: op, service: service, ok: op !== 'book' || !!svc, need_zip: false, pick: false, customer_leads: false});
   if (svc) {
      data.service_name = String(svc.name || service);
      data.service_name_es = String(svc.name_es || svc.name || service);
      data.need_zip = cals.some(function (c) { return Array.isArray(c.zips) && c.zips.length > 0; });
      data.pick = svc.who === 'pick' && cals.length > 1;
      data.customer_leads = svc.leads === 'customer';
   } else {
      data.service_name = '';
      data.service_name_es = '';
   }
   cargo.forms[form].data = data;
   return data.ok;
}

// The calendars that can take the service at the customer's zip code.
function eligible(cfg, svc, zip) {
   const skill = String((svc && svc.skill) || '').toLowerCase();
   return (Array.isArray(cfg.calendars) ? cfg.calendars : []).filter(function (c) {
      return zipCovered(c.zips, zip) && (!skill || (Array.isArray(c.skills) && c.skills.some(function (s) { return String(s).toLowerCase() === skill; })));
   });
}

// "a, b or c" / "a, b o c" (inlined functions see no module scope: offerData and bookingData carry their own copy).
function listed(items, or) {
   return items.length < 2 ? (items[0] || '') : items.slice(0, -1).join(', ') + ' ' + or + ' ' + items[items.length - 1];
}

// The offered times as choices, and the question that offers them.
function offerData(data, slots, voice, until) {
   const listed = function (items, or) { return items.length < 2 ? (items[0] || '') : items.slice(0, -1).join(', ') + ' ' + or + ' ' + items[items.length - 1]; };
   // Every option is taken by its words alone (exact). Said with anything more, the reply is the ranker's: "Friday at 10 am" is not
   // today's 10 AM, and "the 20th or later" is not a later time today (2026-12-28).
   const later = {key: 'later', phrases: ['later', 'something later', 'a later time', 'later times', 'más tarde', 'algo más tarde', 'otra hora más tarde', 'A later time than those offered, naming no day'], label: 'A later time than those offered, naming no day', label_es: 'Más tarde', form_client: {label: 'A later time', label_es: 'Más tarde'}, neutral: true, exact: true};
   data.slots = slots;
   const other = {key: 'another_day', phrases: ['another day', 'a different day', 'otro día'], label: 'Another day, week or date than the times offered, named or not', label_es: 'Otro día', form_client: {label: 'Another day', label_es: 'Otro día'}, neutral: true, exact: true};
   // an exact time is also picked by its clock ("10 AM", "a las 10"), never by a bare number, which is a key
   const clocks = function (s) {
      if (s.window) return [];
      const h = parseInt(s.from, 10), m = s.from.slice(3), h12 = h % 12 || 12, ap = h < 12 ? 'am' : 'pm', hm = m === '00' ? String(h12) : h12 + ':' + m;
      return [hm + ' ' + ap, hm + ap, 'at ' + hm, 'a las ' + (m === '00' ? String(h) : h + ':' + m), 'a la ' + hm];
   };
   const clockCount = {};
   slots.forEach(function (s) { clocks(s).forEach(function (c) { clockCount[c] = (clockCount[c] || 0) + 1; }); });
   // What the ranker reads: which of the times offered, and the date behind "tomorrow". Without the date "Friday morning" was
   // taken as tomorrow morning (2026-12-28), and with "A later time" alone a named day was taken as later. The customer hears and sees s.label.
   const ranked = function (s, i) { const dated = slotToWords(s, 'en', ''); return 'Offered time ' + (i + 1) + ' of ' + slots.length + ': ' + s.label + (dated === s.label ? '' : ' (' + dated + ')'); };
   data.slot_choices = slots.map(function (s, i) {
      const own = clocks(s).filter(function (c) { return clockCount[c] === 1; });
      return {key: s.key, keys: [String(i + 1)], phrases: [s.label, s.label_es].concat(own, slots.length === 1 ? ['yes', 'sí', 'si', 'that works', 'ok', 'okay'] : [], ranked(s, i)), label: ranked(s, i), label_es: s.label_es, form_client: {label: s.label, label_es: s.label_es}, neutral: true, exact: true};
   }).concat(slots.length ? [later, other] : []);
   const en = slots.map(function (s) { return s.label; }), es = slots.map(function (s) { return s.label_es; });
   const keysEn = voice ? '' : ' ' + (slots.length > 1 ? 'Type 1 to ' + slots.length + '.' : 'Type 1 or YES.');
   const keysEs = voice ? '' : ' ' + (slots.length > 1 ? 'Escriba del 1 al ' + slots.length + '.' : 'Escriba 1 o SÍ.');
   if (data.pref && data.pref.clarify) {
      // A missed reply can refresh this question without producing a new preference.
      const previous = data.slot_question;
      const dates = data.pref.clarify;
      const enDates = dates.map(function (date) { return dateToWords(date, 'en', false); });
      const esDates = dates.map(function (date) { return dateToWords(date, 'es', false); });
      if (dates.length === 2) {
         data.slot_choices = dates.map(function (date, i) {
            return {key:date,keys:[String(i+1)],phrases:[enDates[i],esDates[i]],label:enDates[i],label_es:esDates[i],exact:true,neutral:true};
         });
      }
      data.slot_question = dates.length === 2 ? 'Which date works for you, ' + listed(enDates, 'or') + '?' : 'Sure, which day would you like?';
      data.slot_question_es = dates.length === 2 ? '¿Qué fecha le funciona, el ' + listed(esDates, 'o el') + '?' : 'Claro, ¿qué día le gustaría?';
      if (data.slot_question === previous) {
         data.slot_question = 'Please tell me the month and day you would like.';
         data.slot_question_es = 'Por favor, dígame el mes y el día que desea.';
      }
   } else if (data.pref && data.pref.either) {
      // two days, each with its own time (readWhen): one is checked at a time
      data.slot_question = 'Sure, which day and time should I check first?';
      data.slot_question_es = 'Claro, ¿qué día y hora reviso primero?';
   } else if (!slots.length && until) {
      // the days asked for are past the booking window
      data.slot_question = 'We book only up to ' + dateToWords(until, 'en', false) + ' for now. What day before then would work for you?';
      data.slot_question_es = 'Por ahora solo reservamos hasta el ' + dateToWords(until, 'es', false) + '. ¿Qué día antes de esa fecha le funcionaría?';
   } else if (!slots.length) {
      data.slot_question = data.pref ? 'I do not have an opening then. What other day or time would work for you?' : 'I do not see an opening in the coming days. What day or time would work for you?';
      data.slot_question_es = data.pref ? 'No tengo un espacio disponible en ese momento. ¿Qué otro día u hora le funcionaría?' : 'No veo espacios disponibles en los próximos días. ¿Qué día u hora le funcionaría?';
   } else if (slots.length === 1) {
      data.slot_question = 'I have ' + en[0] + '. Does that work for you?' + keysEn;
      data.slot_question_es = 'Tengo ' + es[0] + '. ¿Le funciona?' + keysEs;
   } else {
      data.slot_question = 'I have ' + listed(en, 'or') + '. Which works for you? You can also ask for another day or time.' + keysEn;
      data.slot_question_es = 'Tengo ' + listed(es, 'o') + '. ¿Cuál le funciona? También puede pedir otro día u hora.' + keysEs;
   }
   return true;
}

// The customer's bookings as choices; one too close to change is named and not offered.
function bookingData(data, bookings, services, timezone, voice) {
   const listed = function (items, or) { return items.length < 2 ? (items[0] || '') : items.slice(0, -1).join(', ') + ' ' + or + ' ' + items[items.length - 1]; };
   const today = todayIn(timezone);
   const name = function (b, es) { const s = services[b.service] || {}; return String((es ? s.name_es : '') || s.name || b.service || (es ? 'cita' : 'appointment')); };
   const said = function (b, es) { return name(b, es) + ' ' + slotToWords(b, es ? 'es' : 'en', today); };
   // two bookings said in the same words are told apart by their street (owner 2026-12-30)
   const street = function (b) { return String(b.address || '').split(',')[0].trim(); };
   const all = Array.isArray(bookings) ? bookings : [];
   const at = function (b) { return street(b) && all.some(function (o) { return o !== b && said(o, false) === said(b, false) && street(o) !== street(b); }) ? street(b) : ''; };
   const word = function (b, es) { return said(b, es) + (at(b) ? (es ? ', en ' : ', at ') + at(b) : ''); };
   const open = [], locked = [];
   all.forEach(function (b) {
      const cutoff = Number((services[b.service] || {}).cutoff) || 0;
      if (minutesUntil(b.start) < Math.max(0, cutoff)) { locked.push(b); } else { open.push(Object.assign({}, b, {place: at(b)})); }
   });
   data.bookings = open;
   data.booking_choices = open.map(function (b, i) { return {key: String(b.id), keys: [String(i + 1)], phrases: [word(b, false), word(b, true)].concat(open.length === 1 ? ['yes', 'sí', 'si', 'that one', 'esa'] : []), label: word(b, false), label_es: word(b, true), neutral: true}; });
   data.locked_note = locked.length ? 'Your ' + word(locked[0], false) + ' is too close to change here; please call our office.' : '';
   data.locked_note_es = locked.length ? 'Su cita de ' + word(locked[0], true) + ' está demasiado cerca para cambiarla aquí; por favor llame a nuestra oficina.' : '';
   data.no_bookings = !open.length;
   const keys = voice ? '' : (open.length > 1 ? ' Type 1 to ' + open.length + '.' : ' Type 1 or YES.');
   const keysEs = voice ? '' : (open.length > 1 ? ' Escriba del 1 al ' + open.length + '.' : ' Escriba 1 o SÍ.');
   data.booking_question = open.length === 1 ? 'I found your ' + word(open[0], false) + '. Is that the one?' + keys : 'Which appointment is it: ' + listed(open.map(function (b) { return word(b, false); }), 'or') + '?' + keys;
   data.booking_question_es = open.length === 1 ? 'Encontré su cita de ' + word(open[0], true) + '. ¿Es esa?' + keysEs : '¿Qué cita es: ' + listed(open.map(function (b) { return word(b, true); }), 'o') + '?' + keysEs;
   return true;
}

// The exact request for the confirmed action, and the read-back that confirms it.
function prepareData(cargo, form) {
   const f = cargo.forms[form], d = f.data || {}, v = f.values || {}, cfg = cargo.forms[form].data.settings || {};
   const svc = (cfg.services || {})[d.service] || {}, tz = (cfg.hours && cfg.hours.timezone) || 'UTC', today = todayIn(tz);
   const cal = (cfg.calendars || []).filter(function (c) { return d.slot && c.key === d.slot.calendar; })[0];
   const yn = {en: yesNoKeys('en', cargo), es: yesNoKeys('es', cargo)};
   const name = {en: d.service_name || 'appointment', es: d.service_name_es || d.service_name || 'cita'};
   const place = d.booking && d.booking.place ? {en: ' at ' + d.booking.place, es: ' en ' + d.booking.place} : {en: '', es: ''};
   // an address form's answer is kept as the line the customer confirmed
   const customer = {};
   let address = '';
   Object.keys(v).forEach(function (k) { if (k.indexOf('sched_') !== 0) { const line = v[k] && v[k].resolved && v[k].resolved.line; if (line) address = address || line; customer[k] = line || v[k]; } });
   if (d.op === 'cancel') {
      cargo.actionRequest = {op: 'cancel', id: String(d.booking.id)};
      cargo.schedulingConfirm = {
         question: 'Would you like me to cancel your ' + name.en + ' ' + slotToWords(d.booking, 'en', today) + place.en + '? If you would rather move it to another time, just say so. ' + yn.en,
         question_es: '¿Desea que cancele su cita de ' + name.es + ' ' + slotToWords(d.booking, 'es', today) + place.es + '? Si prefiere cambiarla a otra hora, solo dígalo. ' + yn.es};
      return true;
   }
   const who = svc.who === 'later' ? '' : String(d.slot.calendar || '');
   const withWhom = d.pick && cal ? {en: ' with ' + cal.name, es: ' con ' + (cal.name_es || cal.name)} : {en: '', es: ''};
   if (d.op === 'move') {
      cargo.actionRequest = {op: 'move', id: String(d.booking.id), service: d.service, calendar: who, start: d.slot.start, end: d.slot.end, window: !!d.slot.window};
      cargo.schedulingConfirm = {
         question: 'To confirm: I will move your ' + name.en + place.en + ' from ' + slotToWords(d.booking, 'en', today) + ' to ' + slotToWords(d.slot, 'en', today) + '. Is that right? ' + yn.en,
         question_es: 'Para confirmar: cambiaré su cita de ' + name.es + place.es + ' de ' + slotToWords(d.booking, 'es', today) + ' a ' + slotToWords(d.slot, 'es', today) + '. ¿Es correcto? ' + yn.es};
      return true;
   }
   // what the customer said about the job is read back, so a detail that is missing can be added before the YES (confirm_edit)
   const job = {en: '', es: ''};
   (f.specs || []).forEach(function (i) {
      const said = i.accepts_more === true && typeof v[i.name] === 'string' ? v[i.name].trim().replace(/[\s.]+$/, '') : '';
      if (!said) return;
      const line = function (label) { return ' ' + label.charAt(0).toUpperCase() + label.slice(1) + ': ' + said + '.'; };
      job.en += line(String(i.label || i.name));
      job.es += line(String(i.label_es || i.label || i.name));
   });
   cargo.actionRequest = {op: 'book', service: d.service, calendar: who, start: d.slot.start, end: d.slot.end, window: !!d.slot.window, zip: String(v.sched_zip || ''), customer: customer, ...(address ? {address: address} : {})};
   cargo.schedulingConfirm = {
      question: 'To confirm: ' + name.en + ' ' + slotToWords(d.slot, 'en', today) + withWhom.en + '.' + job.en + ' Shall I book it? ' + yn.en,
      question_es: 'Para confirmar: ' + name.es + ' ' + slotToWords(d.slot, 'es', today) + withWhom.es + '.' + job.es + ' ¿Reservo la cita? ' + yn.es};
   return true;
}

// What the customer hears once the calendar answered.
function presentLine(cargo, form, result, es) {
   const d = cargo.forms[form].data || {}, cfg = cargo.forms[form].data.settings || {}, svc = (cfg.services || {})[d.service] || {};
   const today = todayIn((cfg.hours && cfg.hours.timezone) || 'UTC');
   const L = es ? 'es' : 'en', name = es ? (d.service_name_es || d.service_name || 'cita') : (d.service_name || 'appointment');
   const status = result && result.status;
   if (status === 'booked') {
      return es ? 'Listo, su cita de ' + name + ' quedó reservada para ' + slotToWords(d.slot, L, today) + '.' + (svc.who === 'later' ? ' Nuestra oficina le avisará quién irá.' : '')
         : 'You are all set: ' + name + ' ' + slotToWords(d.slot, L, today) + '.' + (svc.who === 'later' ? ' Our office will let you know who is coming.' : '');
   } else if (status === 'moved') {
      return es ? 'Listo, su cita de ' + name + ' ahora es ' + slotToWords(d.slot, L, today) + '.' : 'Done. Your ' + name + ' is now ' + slotToWords(d.slot, L, today) + '.';
   } else if (status === 'cancelled') {
      return es ? 'Su cita de ' + name + ' ' + slotToWords(d.booking, L, today) + ' quedó cancelada.' : 'Your ' + name + ' ' + slotToWords(d.booking, L, today) + ' is cancelled.';
   } else if (status === 'taken') {
      return es ? 'Lo siento, ese horario se acaba de ocupar. Pídame otra hora cuando guste.' : 'I am sorry, that time was just taken. Ask me for another time whenever you like.';
   } else if (status === 'failed') {
      return es ? 'Lo siento, no pude hacer ese cambio en este momento.' : 'I am sorry, I could not make that change right now.';
   } else {
      return es ? 'No pude confirmar si el cambio se hizo, así que por favor consulte con nuestra oficina antes de intentarlo de nuevo.' : 'I could not confirm whether that went through, so please check with our office before trying again.';
   }
}

// The customer's booking a change is about: the form holds it, its service and that service's words.
function takeBooking(cargo, form, id) {
   const d = cargo.forms[form].data, b = (d.bookings || []).filter(function (x) { return String(x.id) === String(id); })[0];
   if (!b) return false;
   const svc = ((d.settings || {}).services || {})[b.service] || {};
   d.booking = b;
   d.service = b.service;
   d.customer_leads = svc.leads === 'customer';
   d.service_name = String(svc.name || b.service || '');
   d.service_name_es = String(svc.name_es || svc.name || b.service || '');
   return true;
}

// A customer who already has this service booked is told, and asked whether to change it or book another (owner 2026-12-30: two
// calls booked the same visit twice). A visit too close to change here can only be added to.
function againData(cargo, form, bookings) {
   const d = cargo.forms[form].data, cfg = d.settings || {}, svc = (cfg.services || {})[d.service] || {}, voice = cargo.voice === true;
   const mine = (Array.isArray(bookings) ? bookings : []).filter(function (b) { return b.service === d.service; }).sort(function (a, b) { return a.start < b.start ? -1 : 1; });
   const b = mine[0], today = todayIn((cfg.hours && cfg.hours.timezone) || 'UTC');
   d.again_checked = true;
   d.again = !!b;
   d.again_id = '';
   if (!b) return true;
   const change = minutesUntil(b.start) >= Math.max(0, Number(svc.cutoff) || 0);
   const another = {key: 'another', keys: [change ? '2' : '1'], phrases: ['another', 'another one', 'book another', 'book another one', 'a new one', 'otra', 'otra cita', 'reservar otra'].concat(change ? [] : ['yes', 'sí', 'si']), label: 'Book another visit besides the one they have', label_es: 'Reservar otra', form_client: {label: 'Book another', label_es: 'Reservar otra'}, neutral: true, exact: true};
   d.again_choices = change ? [{key: 'change', keys: ['1'], phrases: ['change', 'change it', 'change that one', 'move it', 'cambiar', 'cambiarla', 'cambiar esa'], label: 'Change or move the visit they already have', label_es: 'Cambiar la que tiene', form_client: {label: 'Change that one', label_es: 'Cambiar esa'}, neutral: true, exact: true}, another]
      : [another, {key: 'none', keys: ['2'], phrases: ['no', 'no thanks', 'no gracias'], label: 'No other visit: the one they have is enough', label_es: 'No reservar otra', form_client: {label: 'No', label_es: 'No'}, neutral: true, exact: true}];
   const said = slotToWords(b, 'en', today), dicho = slotToWords(b, 'es', today), en = d.service_name, es = d.service_name_es;
   // Only skip the reschedule picker if the visit just described identifies one booking.
   if (!mine.some(function (other) { return other !== b && slotToWords(other, 'en', today) === said; })) d.again_id = String(b.id);
   d.again_question = 'You already have ' + en + ' booked ' + said + '. ' + (change ? 'Would you like to change that one, or book another?' : 'Would you like to book another?') + (voice ? '' : change ? ' Type 1 to change it, or 2 to book another.' : ' Type 1 or YES, or 2 or NO.');
   d.again_question_es = 'Ya tiene una cita de ' + es + ' ' + dicho + '. ' + (change ? '¿Desea cambiar esa o reservar otra?' : '¿Desea reservar otra?') + (voice ? '' : change ? ' Escriba 1 para cambiarla o 2 para reservar otra.' : ' Escriba 1 o SÍ, o 2 o NO.');
   return true;
}

// ---- workers ----

const IDENTIFIED="(['voice','sms','whatsapp'].indexOf(cargo.channel) >= 0 || cargo.otpVerified === true)";
const start=C('sched-start','Keep the settings the form passes and load the service it books; a service the tenant does not offer ends the form.',[
   S('sched_start','ok',E(startData,'cargo','form','service','op','settings')),
   ...STOP('sched_start_stop','!ok',"'Sorry, I cannot book that here.'","'Lo siento, no puedo reservar eso aquí.'","'unresolved'","'scheduling_not_offered'"),
   // the customer's own bookings, only when the channel or a code already says who they are: a booking asks about one of the same
   // service (once), and a change sent from there (sched-again-validate) starts on that booking
   S('sched_start_look','look',"ok && "+IDENTIFIED+" && (op === 'book' ? !cargo.forms[form].data.again_checked : op === 'move' && !!cargo.schedulingChange)"),
   W('sched_start_find','look',CALENDAR('sched_start_find_tool','find',{},'found','null')),
   W('sched_start_again',"look && op === 'book'",S('sched_start_again_data','noop',E(againData,'cargo','form','found && found.bookings'))),
   W('sched_start_change',"look && op === 'move'",S('sched_start_change_data','noop',"("+E(bookingData,'cargo.forms[form].data','found && found.bookings',"(cargo.forms[form].data.settings||{}).services || {}","((cargo.forms[form].data.settings||{}).hours || {}).timezone || 'UTC'",'cargo.voice === true')+","+E(takeBooking,'cargo','form','cargo.schedulingChange')+" && acceptFormReadings(cargo,[{form:form,name:'sched_booking',value:String(cargo.schedulingChange),ok:true}]),cargo.schedulingChange=null,true)"))
],{parameters:[P('form'),P('service'),P('op'),P('settings','object')],variables:V({ok:false,look:false,found:null,...STOP_VARS}),contract:{tools:['iag:calendar'],result:{path:'cargo.forms[form].data',type:'object'}}});

// An accepted zip code is also what the address form of the same booking starts from (its `given`), so it is never asked twice.
const zip=C('sched-zip-validate','A zip code no calendar covers is outside the service area.',[
   S('sched_zip_check','noop',"(function(cfg,svc,zip){var ok="+E(eligible,'cfg','svc','zip')+".length>0;if(ok)cargo.forms[form].context=Object.assign({},cargo.forms[form].context,{given:zip});cargo.inputCheck=ok?{ok:true,value:zip}:{ok:false,message:'Sorry, we do not serve zip code '+zip+'.',message_es:'Lo siento, no damos servicio en el código postal '+zip+'.'};return true;})((cargo.forms[form].data.settings||{}),((cargo.forms[form].data.settings||{}).services||{})[cargo.forms[form].data.service],String(value))")
],{parameters:[P('form'),P('value')],contract:{result:{path:'cargo.inputCheck',type:'object'}}});

const calendarPrompt=C('sched-calendar-prompt','Offer the calendars that cover the customer\'s zip code, by name, and first available.',[
   S('sched_calendar_prompt','noop',"(function(d,cfg,voice){var cals="+E(eligible,'cfg','(cfg.services||{})[d.service]',"String((cargo.forms[form].values||{}).sched_zip||'')")+",names=cals.map(function(c){return c.name;}),names_es=cals.map(function(c){return c.name_es||c.name;});d.calendar_choices=cals.map(function(c,i){return {key:c.key,keys:[String(i+1)],phrases:[c.name].concat(c.name_es?[c.name_es]:[]),label:c.name,label_es:c.name_es||c.name,neutral:true};}).concat([{key:'any',keys:[String(cals.length+1)],phrases:['first available','anyone','any','whoever is first','el primero disponible','cualquiera'],label:'First available',label_es:'El primero disponible',neutral:true}]);d.calendar_question='Who would you like: '+"+E(listed,'names',"'or'")+"+'? Or I can book whoever is first available.'+(voice?'':' Type 1 to '+(cals.length+1)+'.');d.calendar_question_es='¿Con quién desea: '+"+E(listed,'names_es',"'o'")+"+'? O puedo reservar con el primero disponible.'+(voice?'':' Escriba del 1 al '+(cals.length+1)+'.');return true;})(cargo.forms[form].data,(cargo.forms[form].data.settings||{}),cargo.voice===true)")
],{parameters:[P('form'),P('input')],contract:{result:{path:'cargo.forms[form].data',type:'object'}}});

// A day or time in the customer's words → cargo.whenRead, its preference or null (owner 2026-12-28). The reader takes it only when it
// accounts for every word; anything else goes to the ranker, as ONE choice among the real days, weeks and months, told today's date.
// A part of the day said with it ("the week after next, in the morning") is kept from the reader. A pick under the ranker's cut is no pick.
function rankedDay(options, reply, value, zone, context) {
   const picked = options.filter(function (o) { return reply && o.key === String(reply.key || ''); })[0];
   const said = readWhen(String(value || ''), {timezone:zone,contextDates:context}) || {};
   let out = picked && picked.preference;
   if (picked && picked.key === 'date') out = readWhen(String((reply.arguments || {}).date || ''), {timezone:zone,whole:true});
   if (!out || !Object.keys(out).length) {
      if (!context.length) return picked ? {} : null;
      // A partial read may suggest dates to clarify, never decide one on the caller's behalf.
      const near = readWhen(String(value || ''), {timezone:zone}) || {};
      const dates = (said.dates || []).concat(near.dates || [], said.next || []);
      out = {dates:[],clarify:said.clarify || dates.filter(function (date, i) { return dates.indexOf(date) === i; }).sort()};
   }
   ['from','to','at'].forEach(function (k) { if (said[k]) out[k] = said[k]; });
   if (said.next && out.dates && out.dates.length === 1 && said.dates && out.dates[0] === said.dates[0]) out.next = said.next;
   return out;
}
const readDay=C('sched-read-when','Read when the customer would like to come: every word read, or the day, week or month the ranker picks.',[
   S('sched_day_zone','zone',"((cargo.forms[form].data.settings||{}).hours||{}).timezone||'UTC'"),
   S('sched_day_context','context',"(function(d){return (d.pref&&d.pref.context?d.pref.context:d.pref&&d.pref.clarify?d.pref.clarify:d.pref&&d.pref.dates&&d.pref.dates.length?d.pref.dates:(d.slots||[]).map(function(s){return s.date;}));})(cargo.forms[form].data)"),
   S('sched_day_read','pref',"value ? readWhen(String(value),{timezone:zone,contextDates:context,whole:true}) : null"),
   S('sched_day_options','options',"pref ? [] : whenOptions({timezone:zone,contextDates:context,saidDates:(readWhen(String(value||''),{timezone:zone,contextDates:context})||{}).dates,days:Number((((cargo.forms[form].data.settings||{}).services||{})[cargo.forms[form].data.service]||{}).ahead)||30})"),
   S('sched_day_ranked','ranked',"options.map(function(o){return Object.assign({key:o.key,label:o.label},o.parameters?{parameters:o.parameters}:{});})"),
   W('sched_day_rank','!pref && !!value && ranked.length > 0',{id:'sched_day_dispatch',type:'DISPATCH',onResponse:'continue',responseContext:"Current question: {{cargo.forms[form].data.slot_question || 'When would be a good time for you?'}} {{context.length && !options.some(function(o){return o.key.indexOf('weekday:')===0;}) ? 'Which day does the caller want? A weekday without a date refers to the week of ' + dateToWords(context[0], 'en', false) + '. The time of day is handled separately.' : ''}}",responseInput:'{{value}}',responseChoices:'ranked',responseVariable:'reply',responseShape:'shape',responseStay:'stay'}),
   S('sched_day_take','noop',"(cargo.whenRead=pref||"+E(rankedDay,'options','reply','value','zone','context')+",true)")
],{parameters:[P('form'),P('value')],variables:V({zone:'',context:[],pref:null,options:[],ranked:[],reply:null,shape:'choice',stay:true}),contract:{result:{path:'cargo.whenRead',type:'object'}}});
const READ_DAY=(id,value)=>({id,type:'FLOW',value:'sched-read-when',callType:'call',parameters:{form:'{{form}}',value}});

// What a read preference does to the offer; {} is another day, not said which.
function takeWhen(d, pref) {
   if (pref.clarify) {
      pref.context = d.pref && (d.pref.context || d.pref.dates) || (d.slots || []).map(function (s) { return s.date; });
   }
   if (d.pref && d.pref.clarify && pref.dates && !pref.at && !pref.from && !pref.to) {
      ['from','to','at'].forEach(function (k) { if (d.pref[k]) pref[k] = d.pref[k]; });
   }
   if (!pref.dates && !pref.later && !pref.any && d.pref && d.pref.dates && !d.pref.either) { pref.dates = d.pref.dates; }
   // later than the times offered, unless it names other days ("later next week")
   const last = d.slots && d.slots.length ? d.slots[d.slots.length - 1] : null;
   d.not_before = pref.later && last && (!pref.dates || pref.dates.indexOf(last.date) >= 0) ? new Date(Date.parse(last.start) + 60000).toISOString() : null;
   d.pref = pref.any || (pref.later && !pref.dates) ? null : pref;
   return true;
}
const NO_DAY="{ok:false,message:'Sorry, I did not catch a day or time.',message_es:'Disculpe, no entendí un día o una hora.'}";
const WHICH_DAY="{ok:false,message:'Sure, which day would you like?',message_es:'Claro, ¿qué día le gustaría?'}";

const when=C('sched-when-validate','Read when the customer would like to come; a time with no day keeps the day already asked for; words with no day or time are asked again.',[
   READ_DAY('sched_when_read','{{value}}'),
   S('sched_when_check','noop',"(function(d,pref){if(!pref){cargo.inputCheck="+NO_DAY+";return true;}if(!Object.keys(pref).length){cargo.inputCheck="+WHICH_DAY+";return true;}"+E(takeWhen,'d','pref')+";cargo.inputCheck={ok:true,value:String(value)};return true;})(cargo.forms[form].data,cargo.whenRead)")
],{parameters:[P('form'),P('value')],contract:{result:{path:'cargo.inputCheck',type:'object'}}});

const OPEN_SLOTS="svc.avail !== 'accept' && !Array.isArray(busy) ? [] : openSlots({hours:cfg.hours,calendars:cals,service:svc,busy:Array.isArray(busy)?busy:[],preference:d.not_before?Object.assign({},d.pref||{},{notBefore:d.not_before}):d.pref,zip:String(vals.sched_zip||''),count:3,nearby:true})";
const offer=C('sched-offer','Before each time question: read the busy times (unless the customer\'s time is accepted) and offer up to three open times.',[
   S('sched_offer_cfg','cfg','(cargo.forms[form].data.settings||{})'),
   S('sched_offer_data','d','cargo.forms[form].data'),
   S('sched_offer_svc','svc',"(cfg.services || {})[d.service] || {}"),
   S('sched_offer_values','vals','cargo.forms[form].values || {}'),
   S('sched_offer_cals','cals',E(eligible,'cfg','svc',"String(vals.sched_zip || '')")+".filter(function(c){return (!vals.sched_calendar || vals.sched_calendar === 'any' || c.key === vals.sched_calendar) && (!d.booking || !d.booking.calendar || c.key === d.booking.calendar);})"),
   S('sched_offer_keys','keys','cals.map(function(c){return c.key;})'),
   S('sched_offer_days','days','Number(svc.ahead) || 30'),
   W('sched_offer_busy',"svc.avail !== 'accept' && cals.length > 0",CALENDAR('sched_offer_busy_tool','busy',{calendars:'{{keys}}',days:'{{days}}'},'busy','null')),
   S('sched_offer_slots','slots',OPEN_SLOTS),
   // "Tuesday" on a Tuesday with no time left today is next Tuesday
   W('sched_offer_next',"slots.length === 0 && !!d.pref && !!d.pref.next && (svc.avail === 'accept' || Array.isArray(busy))",S('sched_offer_next_slots','slots',"(d.pref=Object.assign({},d.pref,{dates:[d.pref.next]}),delete d.pref.next,"+OPEN_SLOTS+")")),
   S('sched_offer_question','noop',E(offerData,'d','slots','cargo.voice === true',"(function(last){return d.pref&&d.pref.dates&&d.pref.dates[0]>last?last:'';})(new Date(Date.parse(todayIn((cfg.hours||{}).timezone||'UTC')+'T12:00:00Z')+(Number(svc.ahead)||30)*86400000).toISOString().slice(0,10))")),
   W('sched_offer_unreachable',"svc.avail !== 'accept' && cals.length > 0 && !Array.isArray(busy)",S('sched_offer_unreachable_q','noop',"(d.slot_question='I am sorry, I cannot see our calendar right now. Please try again a little later.',d.slot_question_es='Lo siento, no puedo ver nuestro calendario en este momento. Por favor intente un poco más tarde.',true)"))
],{parameters:[P('form'),P('input')],variables:V({cfg:null,d:null,svc:null,vals:null,cals:[],keys:[],days:30,busy:null,slots:[]}),contract:{tools:['iag:calendar'],result:{path:'cargo.forms[form].data',type:'object'}}});

const slot=C('sched-slot-validate','Take an offered time; LATER moves the offer past the last time offered; another day is read from the reply.',[
   // a later time the ranker picked may name a day too ("after March 1"): the words are read, and the pick alone never drops them
   W('sched_slot_other',"String(value) === 'another_day' || (String(value) === 'later' && !!(reading && reading.said))",READ_DAY('sched_slot_read','{{reading.said}}')),
   S('sched_slot_check','noop',"(function(d){var key=String(value),pref=cargo.whenRead,s=(d.slots||[]).filter(function(x){return x.key===key;})[0];if(d.pref&&d.pref.clarify&&d.pref.clarify.indexOf(key)>=0){pref={dates:[key]};key='another_day';}if(key==='another_day'||(key==='later'&&reading&&reading.said)){if(!pref||!Object.keys(pref).length)pref={dates:[],clarify:[]};"+E(takeWhen,'d','pref')+";cargo.inputCheck={ok:false,quiet:true};return true;}if(key==='later'){d.not_before=d.slots&&d.slots.length?new Date(Date.parse(d.slots[d.slots.length-1].start)+60000).toISOString():null;cargo.inputCheck={ok:false,quiet:true};return true;}if(!s){cargo.inputCheck={ok:false,quiet:true};return true;}d.slot=s;cargo.inputCheck={ok:true,value:key};return true;})(cargo.forms[form].data)")
],{parameters:[P('form'),P('value'),P('reading','object')],contract:{result:{path:'cargo.inputCheck',type:'object'}}});

const find=C('sched-find','Before the booking question: prove who the customer is (a one-time code unless their own number identifies them), then list their upcoming bookings.',[
   W('sched_find_verify',"!(['voice','sms','whatsapp'].indexOf(cargo.channel) >= 0) && cargo.otpVerified !== true",{id:'sched_find_auth',type:'FLOW',value:'authenticate-user',callType:'call',parameters:{parent_form:'{{form}}',on_file:'your booking',on_file_es:'su cita'}}),
   W('sched_find_lookup',"['voice','sms','whatsapp'].indexOf(cargo.channel) >= 0 || cargo.otpVerified === true",CALENDAR('sched_find_tool','find',{},'found','null')),
   S('sched_find_data','noop',E(bookingData,'cargo.forms[form].data','found && found.bookings',"(cargo.forms[form].data.settings||{}).services || {}","((cargo.forms[form].data.settings||{}).hours || {}).timezone || 'UTC'",'cargo.voice === true')),
   ...STOP('sched_find_stop',"cargo.forms[form].data.no_bookings","!found ? 'I am sorry, I cannot look up appointments right now.' : (cargo.forms[form].data.locked_note || 'I do not see any upcoming appointments for you.')","!found ? 'Lo siento, no puedo consultar citas en este momento.' : (cargo.forms[form].data.locked_note_es || 'No veo citas próximas a su nombre.')","found ? 'resolved' : 'unresolved'","found ? (cargo.forms[form].data.locked_note ? 'booking_inside_cutoff' : 'no_bookings') : 'calendar_unavailable'")
],{parameters:[P('form'),P('input')],variables:V({found:null,...STOP_VARS}),contract:{tools:['iag:calendar'],result:{path:'cargo.forms[form].data',type:'object'}}});

const booking=C('sched-booking-validate','Take one of the customer\'s bookings; a move offers times for the same service, on the same calendar.',[
   S('sched_booking_check','noop',"(cargo.inputCheck="+E(takeBooking,'cargo','form','value')+" ? {ok:true,value:String(value)} : {ok:false,quiet:true}, true)")
],{parameters:[P('form'),P('value')],contract:{result:{path:'cargo.inputCheck',type:'object'}}});

// CHANGE leaves the booking for the tenant's reschedule form, on the visit they have; a tenant without that form sends them to the office.
const again=C('sched-again-validate','A customer who already has this service booked: change that visit, or book another.',[
   W('sched_again_change',"String(value) === 'change'",S('sched_again_which','noop',"(cargo.schedulingChange=cargo.forms[form].data.again_id,cargo.forms[form].data.again_checked=false,true)")),
   // a day or time said with it ("move that one to Wednesday") goes along
   S('sched_again_when','when_said',"(function(said,zone){var w=said ? readWhen(said,{timezone:zone}) : null;return w && ((w.dates && w.dates.length) || w.at || w.from || w.to) ? said : '';})(String(value) === 'change' ? String((reading && reading.said) || '') : '',((cargo.forms[form].data.settings||{}).hours||{}).timezone||'UTC')"),
   W('sched_again_move',"String(value) === 'change'",{id:'sched_again_flow',type:'FLOW',value:'{{change_form}}',callType:'reboot',parameters:{sched_when:'{{when_said}}'}}),
   ...STOP('sched_again_stop',"['change','none'].indexOf(String(value)) >= 0","String(value) === 'none' ? 'Okay, your appointment stays as it is.' : 'To change that appointment, please call our office.'","String(value) === 'none' ? 'De acuerdo, su cita queda como está.' : 'Para cambiar esa cita, por favor llame a nuestra oficina.'","String(value) === 'none' ? 'resolved' : 'unresolved'","String(value) === 'none' ? 'already_booked' : 'change_not_offered'"),
   S('sched_again_check','noop',"(cargo.inputCheck={ok:true,value:String(value)},true)")
],{parameters:[P('form'),P('value'),P('reading','object')],variables:V({when_said:'',change_form:'reschedule-appointment',...STOP_VARS}),contract:{result:{path:'cargo.inputCheck',type:'object'}}});

// The customer can correct the ZIP inside the address read-back, after choosing a time.
// Reuse the service-area check and let sched_zip's dependencies discard the old calendar and slot.
function changedAddress(f) {
   if (f.data.op !== 'book' || !f.data.need_zip) return null;
   const input = f.specs.find(function (s) { return s.form === 'collect-geocoded-address'; });
   const address = input && f.values[input.name], zip = address && address.resolved && address.resolved.zip;
   return zip && zip !== f.values.sched_zip ? {name:input.name, zip:zip} : null;
}

function changeZip(cargo, form, correction) {
   const f = cargo.forms[form], check = cargo.inputCheck;
   if (check.ok) {
      // Keep the address just confirmed in the same acceptance as its ZIP.
      acceptFormReadings(cargo, [
         {form:form, name:'sched_zip', value:check.value, ok:true},
         {form:form, name:correction.name, value:f.values[correction.name], ok:true, origin:'child'}
      ]);
      keepFormLine(cargo, form, 'Let me check availability for ZIP code ' + check.value + '.', 'Voy a consultar la disponibilidad para el código postal ' + check.value + '.');
   } else {
      resetFormInputs(cargo, form, ['sched_zip']);
      keepFormLine(cargo, form, check.message, check.message_es);
   }
   return true;
}

const prepare=C('sched-prepare','The exact request for the confirmed booking, move or cancellation, and its read-back.',[
   S('sched_address_zip','correction',E(changedAddress,'cargo.forms[form]')),
   W('sched_address_check','!!correction',{id:'sched_address_validate',type:'FLOW',value:'sched-zip-validate',callType:'call',parameters:{form:'{{form}}',value:'{{correction.zip}}'}}),
   W('sched_address_change','!!correction',S('sched_address_apply','noop',E(changeZip,'cargo','form','correction'))),
   W('sched_address_retry','!!correction',{id:'sched_address_resume',type:'FLOW',value:'resume-form',callType:'reboot',parameters:{form:'{{form}}'}}),
   S('sched_prepare','noop',E(prepareData,'cargo','form'))
],{parameters:[P('form')],variables:V({correction:null}),contract:{result:{path:'cargo.actionRequest',type:'object'}}});

const execute=C('sched-execute','Send the confirmed request to the tenant\'s calendar once; no answer is an unknown result, never a retry.',[
   CALENDAR('sched_execute_tool','{{request.op}}','{{request}}','reply',"({status:'unknown'})"),
   S('sched_execute_result','noop',"(cargo.actionOutcome = reply && typeof reply === 'object' && reply.status ? reply : {status:'unknown'}, true)")
],{parameters:[P('request','object')],variables:V({reply:null}),contract:{tools:['iag:calendar'],result:{path:'cargo.actionOutcome',type:'object'}}});

const present=C('sched-present','Tell the customer what the calendar did.',[
   S('sched_present_en','line',E(presentLine,'cargo','form','result','false')),
   S('sched_present_es','line_es',E(presentLine,'cargo','form','result','true')),
   {id:'sched_present_say',type:'SAY',value:'{{line}}'+ANYTHING_ELSE,value_es:'{{line_es}}'+ANYTHING_ELSE_ES}
],{parameters:[P('form'),P('request','object'),P('result','object')],variables:V({line:'',line_es:''})});

const stop=C('sched-stop','Say why scheduling cannot go on here, and end.',[
   {id:'sched_stop_say',type:'SAY',value:'{{message}}'+ANYTHING_ELSE,value_es:'{{message_es || message}}'+ANYTHING_ELSE_ES},
   {id:'sched_stop_end',type:'END',outcome:'{{outcome}}',reason:'{{reason}}'}
],{parameters:[P('message'),P('message_es'),P('outcome'),P('reason')]});

// ---- the fixed part of every scheduling form: one source for the host's Save and for the tests ----

const WHEN_HINT='When the customer would rather come, in their own words: a day, a date, a week, a month, a part of the day or a time ("Thursday afternoon", "January 5th", "the week after next", "after 5", "el sábado por la mañana"), or a request for later times';
const MOVE_WHEN_HINT='Only the NEW time requested for the replacement appointment, in the customer’s own words. Include relative preferences such as a later time, a different day, a week, a month or a time range. A date or time identifying the existing appointment supplies NO value. If only the existing appointment is specified, return null.';
const timing=description=>({
   sched_when:{name:'sched_when',label:'preferred time',label_es:'hora preferida',argument_description:description,description,profile:{kind:'text'},validator:'sched-when-validate',required_when:{'form.data.customer_leads':true},question:'When would be a good time for you?',question_es:'¿Cuándo sería un buen momento para usted?'},
   sched_slot:{name:'sched_slot',label:'time',label_es:'hora',profile:{kind:'choice',choices:[]},choices_from:'slot_choices',refresh:'sched-offer',question_from:'slot_question',validator:'sched-slot-validate',max_attempts:8,rank_parameters:[{name:'sched_when',description,reads:'sched_when'}],question:'Which time works for you?',question_es:'¿Qué hora le funciona?'},
});
const INPUTS={
   sched_again:{name:'sched_again',label:'visit they already have',label_es:'cita que ya tiene',profile:{kind:'choice',choices:[]},choices_from:'again_choices',question_from:'again_question',validator:'sched-again-validate',when:{'form.data.again':true},question:'Would you like to change the visit you have, or book another?',question_es:'¿Desea cambiar la cita que tiene o reservar otra?'},
   sched_zip:{name:'sched_zip',field:'zip',when:{'form.data.need_zip':true},validator:'sched-zip-validate',question:'What is the zip code where you need us?',question_es:'¿Cuál es el código postal donde nos necesita?'},
   sched_calendar:{name:'sched_calendar',label:'who',label_es:'con quién',profile:{kind:'choice',choices:[]},choices_from:'calendar_choices',refresh:'sched-calendar-prompt',question_from:'calendar_question',question:'Who would you like?',question_es:'¿Con quién desea?',when:{'form.data.pick':true},reset_on:['sched_zip']},
   sched_booking:{name:'sched_booking',label:'appointment',label_es:'cita',profile:{kind:'choice',choices:[]},choices_from:'booking_choices',refresh:'sched-find',question_from:'booking_question',validator:'sched-booking-validate',question:'Which appointment is it?',question_es:'¿Qué cita es?'},
};
const ACTIONS={
   book:{action:'book_appointment',effect:'write',ok:'booked'},
   move:{action:'move_appointment',effect:'write',ok:'moved'},
   cancel:{action:'cancel_appointment',effect:'cancel',ok:'cancelled'},
};
const OWN_STEP='sched_begin';
// what NO to the read-back says; a form that authored its own `declined` keeps it
const DECLINED={
   book:["Okay, I haven't booked it.",'De acuerdo, no la he reservado.'],
   move:['Okay, your appointment stays as it was.','De acuerdo, su cita queda como estaba.'],
   cancel:["Okay, I haven't cancelled it.",'De acuerdo, no la he cancelado.'],
};
const clone=value=>JSON.parse(JSON.stringify(value));
// the tenant's own open questions about the job: a detail remembered later is added to the answer (a name is not added to)
const describes=input=>!!input && input.profile && input.profile.kind==='text' && !input.field && !/\b(name|nombre)\b/i.test(input.name+' '+(input.label || ''));

/**
 * The scheduling inputs, first step, read-back and action, attached to a form the tenant authored (its name, description
 * and own fields, as the Leads card writes them). `op` is book, move or cancel; `service` the settings.services
 * key a booking form books; `settings` the tenant's (header), written into the form's sched-start call. Idempotent: a form saved again gets the current fixed part, its own fields untouched.
 */
export function attachScheduling(declaration, {service = '', op = 'book', settings = {}} = {}) {
   if (!ACTIONS[op]) throw new Error(`attachScheduling: unknown op ${op}`);
   const flow=clone(declaration), form=flow.form=flow.form || {};
   // the address form starts from the booking's zip code, so another zip code asks for the address again
   const own=(form.inputs || []).filter(input=>!String(input && input.name || '').startsWith('sched_'))
      .map(input=>op==='book' && input.form==='collect-geocoded-address' ? {...input,reset_on:[...new Set([...(input.reset_on || []),'sched_zip'])]} : op==='book' && describes(input) ? {...input,accepts_more:true,confirm_edit:true} : input);
   const {sched_when,sched_slot}=timing(op==='move'?MOVE_WHEN_HINT:WHEN_HINT);
   const fixed=op==='book'?[INPUTS.sched_again,INPUTS.sched_zip,INPUTS.sched_calendar,sched_when,{...sched_slot,reset_on:['sched_zip','sched_calendar','sched_when']}]
      :op==='move'?[INPUTS.sched_booking,sched_when,{...sched_slot,depends_on:['sched_booking'],reset_on:['sched_when','sched_booking']}]
      :[INPUTS.sched_booking];
   form.inputs=[...clone(fixed),...own];
   form.before=[{id:OWN_STEP,type:'FLOW',value:'sched-start',callType:'call',parameters:{form:'{{form_instance}}',service,op,settings:clone(settings)}},...(form.before || []).filter(step=>step && step.id!==OWN_STEP)];
   form.confirm={question:'{{cargo.schedulingConfirm.question}}',question_es:'{{cargo.schedulingConfirm.question_es}}'};
   form.declined ||= [{id:'sched_declined',type:'SAY',value:DECLINED[op][0]+' Is there anything else I can help you with?',value_es:DECLINED[op][1]+' ¿Hay algo más en lo que pueda ayudarle?'}];
   const a=ACTIONS[op];
   flow.performs=[{action:a.action,effect:a.effect,flow:'sched-execute',confirm:{exact:true},outcomes:{[a.ok]:'resolved',taken:'unresolved',failed:'unresolved',unknown:'unresolved'}}];
   flow.prepare='sched-prepare';
   flow.present='sched-present';
   return flow;
}

/** The tenant's reschedule and cancel forms: no fields of their own, so nothing for the tenant to author. `settings`
 * holds every service (header). */
export function schedulingChangeForms(settings = {}) {
   const base=(id,name,description)=>({declarationVersion:2,id,name,version:'1.0.0',primary:true,description,form:{inputs:[]}});
   return [
      attachScheduling(base('reschedule-appointment','RescheduleAppointment','The customer wants to move an appointment they already have to another day or time.'),{op:'move',settings}),
      attachScheduling(base('cancel-appointment','CancelAppointment','The customer wants to cancel an appointment they already have.'),{op:'cancel',settings}),
   ];
}

export const FLOWS=[stop,start,again,zip,calendarPrompt,readDay,when,offer,slot,find,booking,prepare,execute,present];
