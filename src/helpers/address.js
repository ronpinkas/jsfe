/** Address interpretation and geocoder projection, independent of collection order. */
import { joinSpokenDigits } from './spoken-digits.js';
export function addressDraft(raw) {
   const said=joinSpokenDigits(String(raw || '').trim(),'house_number');
   const zip=/(?:^|\D)(\d{5})(?:-\d{4})?(?:\D|$)/.exec(said)?.[1] || '';
   const unit=/(?:\bapt\.?|\bunit|#)\s*([\w-]+)/i.exec(said)?.[1] || '';
   let street=said.split(/[,\n]/)[0].replace(/\s*(?:apt\.?|unit|#)\s*[\w-]+.*$/i,'').trim();
   street=street.replace(/\s+\d{5}(?:-\d{4})?$/,'').replace(/\s+[A-Z]{2}$/,'').trim();
   if(!/^\d{1,6}\s+\S/.test(street))street='';
   return {zip,street,unit,said:street};
}
export function zipLocation(result) {
   const components=result?.components || result?.results?.[0]?.address_components || [];
   const part=(kind,short=false)=>{const row=components.find(c=>(c.types || []).includes(kind));return row ? String(short?row.short_name || row.long_name:row.long_name || row.short_name) : '';};
   // The place name its mail carries: the locality, else (inside a city Google splits into named areas, such as Los Angeles's
   // Canoga Park and West Hills, where it returns no locality) the sublocality or neighborhood.
   const city=part('locality')||part('postal_town')||part('sublocality')||part('sublocality_level_1')||part('neighborhood'),state=part('administrative_area_level_1',true);
   // A ZIP code can belong to several places (90023: Commerce, East Los Angeles, Los Angeles, Vernon); each is a name its
   // mail may carry, so the caller picks one. Google lists them as postcode_localities; at most 7 (8 is a reserved key).
   const listed=[].concat(result?.localities || result?.results?.[0]?.postcode_localities || []).map(String).filter(Boolean);
   const cities=listed.length>1?[...new Set(listed)].slice(0,7):[];
   return result?.status==='OK'&&city&&state?{city,state,line:city+', '+state,cities}:null;
}
export function cityChoices(location) {
   return (location?.cities || []).map((name,index)=>({key:name,keys:[String(index+1)],phrases:[name],label:name,neutral:true}));
}
export function streetLocation(result,said,zip) {
   const row=result?.results?.[0] || result || {},components=row.components || row.address_components || [];
   const part=kind=>components.find(c=>(c.types || []).includes(kind))?.long_name || '';
   const types=row.types || [],locationType=row.location_type || row.geometry?.location_type || '';
   const exact=result?.status==='OK'&&row.partial_match!==true&&types.includes('street_address')&&locationType==='ROOFTOP'&&part('street_number')&&part('route')&&(!part('postal_code')||part('postal_code')===zip);
   // An exact street match names the place its mail carries; it corrects a city read from the ZIP code alone (90805 is
   // Lakewood to the ZIP lookup, while its streets are Long Beach and Lakewood)
   const city=exact?part('locality')||part('postal_town')||part('sublocality')||part('sublocality_level_1')||part('neighborhood'):'';
   return {street:exact?part('street_number')+' '+part('route'):String(said).trim(),said:String(said).trim(),verified:!!exact,city};
}
/** A place name as the caller gave it, matched to the listed name it means: accents, case and edge punctuation never
 * distinguish two names ("Los Ángeles" is Los Angeles, "Highland." is Highland). '' when it is none of them. */
export function listedPlace(value,choices) {
   const fold=s=>String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
   const said=fold(value),hit=said?(choices || []).find(c=>fold(c.key)===said||fold(c.label)===said):null;
   return hit?String(hit.key):'';
}
/** The whole address as one line for Google Address Validation: "street[ Apt unit], City, ST zip". */
export function addressLine(street,unit,values,data) {
   const u=String(unit ?? '').replace(/^(apt\.?|unit|#)\s*/i,'').trim(),state=data?.location?.state || '';
   // a ZIP code with several place names and no city yet: the state alone, so Google names the city (never one of the list guessed)
   const city=values?.city?values.city+(state?', '+state:''):String(values?.city_state || (data?.city_choice?state:data?.location?.line) || '');
   return [String(street ?? '').trim()+(u?' Apt '+u:''),city].filter(Boolean).join(', ')+(values?.zip?' '+values.zip:'');
}
/** validate-address's answer reduced to what the form decides on; null when Google could not be asked or found nothing.
 * The parts are the verdict, never next_action alone (measured: "501 Reading Way" came back "501 Read Street", ROUTE, ACCEPT).
 * ask: 'street' (Google's street differs from the caller's: "Did you mean …?"), 'street_unconfirmed' (the same street, but
 * Google could not place it at a premise), 'place' (Google replaced the city or ZIP code), else ''. */
export function addressVerdict(result,said) {
   if(!result || result.status!=='ok' || !result.parts || typeof result.parts!=='object')return null;
   const p=result.parts,text=k=>String(p[k]?.text || ''),g=String(result.granularity || '');
   const number=p.street_number || null,route=p.route || null,street=[text('street_number'),text('route')].filter(Boolean).join(' ');
   const fold=s=>String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
   const changed=[number,route].some(x=>x&&(x.corrected===true||x.replaced===true));
   const coarse=!['PREMISE','SUB_PREMISE','PREMISE_PROXIMITY'].includes(g)||g==='PREMISE_PROXIMITY'&&number?.level!=='CONFIRMED';
   const suspicious=[number,route].some(x=>x&&x.level==='UNCONFIRMED_AND_SUSPICIOUS');
   const differs=!!street&&fold(street)!==fold(said);
   const cityReplaced=p.locality?.replaced===true,zipReplaced=p.postal_code?.replaced===true;
   const ask=!street?'':differs&&(changed||coarse||suspicious)?'street':coarse||suspicious?'street_unconfirmed':cityReplaced||zipReplaced?'place':'';
   return {street,city:text('locality') || text('postal_town') || text('sublocality') || text('sublocality_level_1') || text('neighborhood'),
      state:text('administrative_area_level_1'),zip:(/\d{5}/.exec(text('postal_code')) || [''])[0],formatted:String(result.formatted || '').replace(/,\s*USA$/,''),
      granularity:g,verified:!!number&&!!route&&!coarse&&!suspicious,ask,city_replaced:cityReplaced,zip_replaced:zipReplaced,
      units_needed:(result.missing || []).includes('subpremise'),unit_confirmed:p.subpremise?.level==='CONFIRMED',response_id:String(result.response_id || '')};
}
/** The validate-address verdict applied to the street answer (the street validator's last step). Returns the validator's
 * answer: a proposal to confirm Google's version first, or the street accepted. `keys` are the yes/no words for each language. */
/** The unit that goes into the street's one check: the form's, else the unit the street answer itself carries ("# 2",
 * "Apt 2", "apartamento 2"), read with the unit input's own pattern. '' when none, or when it is not unit-shaped. */
export function streetUnit(state,values,reading) {
   const norm=x=>String(x ?? '').replace(/^(apartment|apartamento|departamento|apt\.?|unit|unidad|#)\s*/i,'').replace(/[.,#:]+/g,' ').replace(/\s+/g,' ').trim();
   const shaped=u=>/^[A-Za-z]$/.test(u)||/\d/.test(u)&&/^[A-Za-z0-9-]{1,8}(?:\s[A-Za-z0-9-]{1,4})?$/.test(u)?u:'';
   const given=Object.assign({},state.values,values).unit;
   if(given)return shaped(norm(given));
   const spec=(state.specs || []).find(x=>x.name==='unit'),profile=spec&&spec.profile,raw=String(reading&&reading.raw || '');
   if(!raw||!profile||!profile.regex)return '';
   // const m=new RegExp(profile.regex,'i').exec(raw); // until 2026-12-18
   const m=new RegExp(profile.out_of_order&&profile.out_of_order.regex||profile.regex,'i').exec(raw);   // a unit inside another answer: after its word
   return m?shaped(norm(m[profile.group || 0])):'';
}
/** Whether a proposal's refresh keeps the staged check: only while the ZIP code and city it was checked with stand. */
export function streetHeld(state,values,reading) {
   const c=state.data.check,cur=Object.assign({},state.values,values);
   return !!(reading&&reading.proposalResume&&c&&c.place===String(cur.zip ?? '')+'|'+String(cur.city || cur.city_state || ''));
}
export function streetCheck(state,values,verdict,value,reading,keys,unit) {
   const data=state.data,said=String(value),cur=Object.assign({},state.values,values);
   const derived=state.accepted?.city?.origin==='derived',cityInput=data.city_known===true;
   const setCity=v=>{if(!v.city)return;if(cityInput){state.values.city=v.city;cur.city=v.city;}else{state.values.city_state=v.city+(v.state?', '+v.state:'');cur.city_state=state.values.city_state;}};
   const units=v=>{data.units_needed=!!(v&&v.units_needed);};
   // the city Google names, when the form has none yet: one of the ZIP code's listed names (accents, case, punctuation folded), or any city when it lists none
   const fold=x=>String(x ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
   const cityFrom=v=>{if(!v||!v.city||!cityInput||cur.city)return '';const list=data.city_choices || [];if(!list.length)return v.city;const hit=list.find(c=>fold(c.key)===fold(v.city));return hit?String(hit.key):'';};
   const take=(v,street)=>{
      data.validation=Object.assign({},v,{input:{street,city:String(cur.city || data.street_city || cur.city_state || ''),zip:String(cur.zip || '')}});
      data.street={street:v.street,said:data.check?data.check.said:said,verified:v.verified,city:v.city};
   };
   // the staged version checked again while it waits for the caller (the proposal's refresh): the same question, while
   // the ZIP code and city it was checked with stand (prod 2026-12-13 CA746c1e: a ZIP corrected at the proposal kept
   // asking about the street as checked in the old one)
   const place=String(cur.zip ?? '')+'|'+String(cur.city || cur.city_state || '');
   if(reading&&reading.proposalResume&&!reading.proposalApproval&&data.check&&data.check.place===place)return {ok:true,value:said,proposal:data.check.proposal};
   // YES to Google's version (the proposal's revalidation): its street, city and ZIP code
   if(reading&&reading.proposalApproval&&data.check){
      const v=data.check.verdict;
      if(v.city_replaced||derived&&v.city&&cur.city!==v.city)setCity(v);
      if(v.zip_replaced&&v.zip){state.values.zip=v.zip;cur.zip=v.zip;}
      data.street_city=cityFrom(v);take(v,said);units(v);data.check=null;
      return {ok:true,value:said};
   }
   // the unit checked with the street, and whether Google confirmed it: the unit's own check and the form's check read it
   data.check_unit=unit&&verdict&&verdict.street?{unit:String(unit),confirmed:verdict.unit_confirmed===true}:null;
   data.check=null;data.street_city=cityFrom(verdict);data.check_street=verdict&&verdict.street?verdict.street:'';data.check_rid=verdict?verdict.response_id:'';
   // Google could not be asked, found nothing or named no street: the form goes on as before
   if(!verdict||!verdict.street){data.validation=null;units(null);return {ok:true,value:said,unverified:true};}
   // a city the form derived from the ZIP code follows Google's, as it follows an exact street match
   if(derived&&verdict.city&&cur.city!==verdict.city){state.values.city=verdict.city;cur.city=verdict.city;}
   const ask=verdict.ask==='place'&&!verdict.zip_replaced&&derived?'':verdict.ask;
   if(ask&&!data.check_declined){
      const q=ask==='street'?['Did you mean '+verdict.street+'?','¿Quiso decir '+verdict.street+'?']
         :ask==='street_unconfirmed'?['I could not confirm '+said+'. Is that right?','No pude confirmar '+said+'. ¿Es correcto?']
         :verdict.zip_replaced?['The ZIP code for that address is '+verdict.zip+'. Is that right?','El código postal de esa dirección es '+verdict.zip+'. ¿Es correcto?']
         :['That ZIP code is in '+verdict.city+'. Is that right?','Ese código postal está en '+verdict.city+'. ¿Es correcto?'];
      const proposal={question:q[0]+' '+keys.en,question_es:q[1]+' '+keys.es,on_declined:'address-check-declined'};
      data.check={kind:ask,said,verdict,proposal,place:String(cur.zip ?? '')+'|'+String(cur.city || cur.city_state || '')};
      return {ok:true,value:ask==='street'?verdict.street:said,proposal,unverified:true};
   }
   // asked once and declined: the caller's words, not verified
   if(ask){data.validation=null;data.street={street:said,said,verified:false,city:''};units(Object.assign({},verdict,{verified:false}));return {ok:true,value:said,unverified:true};}
   take(verdict,said);units(verdict);
   return {ok:true,value:said};
}
/** NO to Google's version. A street is asked again (once: the next answer is kept as given). A city or ZIP code: the
 * caller's street is kept, not verified, and the city or ZIP code is asked again. */
export function checkDeclined(cargo,form,accept,reset) {
   const state=cargo.forms[form],data=state.data,c=data.check || {};
   data.check_declined=true;data.check=null;
   if(c.kind==='place'){
      accept(cargo,[{form,name:'street',value:c.said,ok:true,origin:'answer'}]);
      data.street={street:c.said,said:c.said,verified:false,city:''};data.validation=null;data.city_ask='yes';data.street_city='';
      reset(cargo,form,[c.verdict&&c.verdict.zip_replaced?'zip':data.city_known===true?'city':'city_state']);
   }
   return true;
}
/** After the street is accepted: the city is asked when still missing, unless Google named one (a ZIP code with several
 * place names asks none before the street). The read-back is the first place that city is said. */
export function streetAccepted(state) {
   const data=state.data;data.city_ask='yes';
   const v=state.values.city;
   if(data.city_known===true&&(v===undefined||v===null||v==='')&&data.street_city){state.values.city=data.street_city;state.accepted.city={origin:'derived',revision:state.revision || 0};}
   return true;
}
/** The whole form's check: a card that left the unit blank on a building Google says has units comes back asking it,
 * once (a NONE said to the question is an answer). */
export function unitsGiven(state) {
   const data=state.data,accepted=state.accepted&&state.accepted.unit;
   if(data.units_needed&&state.values.unit===null&&accepted&&accepted.origin==='form_submission'&&!data.units_told){data.units_told=true;return {ok:false,invalid:[{name:'unit'}]};}
   // the unit Google checked with the street (given with it or before it) and could not confirm: asked once more, then kept as given
   const c=data.check_unit,given=String(state.values.unit ?? '').replace(/^(apartment|apartamento|departamento|apt\.?|unit|unidad|#)\s*/i,'').replace(/[.,#:]+/g,' ').replace(/\s+/g,' ').trim();
   if(c&&c.confirmed===false&&given===c.unit&&!data.unit_retry){
      data.unit_retry=true;
      return {ok:false,invalid:[{name:'unit'}],message:'I could not confirm apartment '+c.unit+' at that address.',message_es:'No pude confirmar el apartamento '+c.unit+' en esa dirección.'};
   }
   return {ok:true};
}
/** The unit question: the building's own wording once Google says it has units, else the form's ordinary one. */
export function unitQuestion(data,building) {
   if(data.unit_question_plain===undefined){data.unit_question_plain=data.unit_question;data.unit_question_plain_es=data.unit_question_es;}
   data.unit_question=data.units_needed?building.en:data.unit_question_plain;data.unit_question_es=data.units_needed?building.es:data.unit_question_plain_es;
   return true;
}
/** A unit number or letter: one letter alone, or a 1-8 character token with a digit and an optional short second part ("3036 E",
 * "F108", "B"). The second part is taken only where the answer ends, so the unit input's pattern reads "2" in "Apt 2 Los Angeles".
 * The one statement of the shape: unitPrecheck and the unit input's pattern (forms/address-flows.js) both read it. */
export const UNIT_SHAPE='(?:[A-Za-z]|(?=[A-Za-z0-9-]*(?:\\s[A-Za-z0-9-]*)?\\d)[A-Za-z0-9-]{1,8}(?:\\s(?=[A-Za-z0-9-]{1,4}\\s*$)[A-Za-z0-9-]{1,4})?)';
/** A unit answer, before Google is asked: a unit number or letter ("3036 E", "B", "F108", never a sentence or a word), and
 * whether Google should check it (a "none" never reaches a validator). A flow expression passes `shape` (UNIT_SHAPE): it sees no module scope. */
export function unitPrecheck(data,value,shape=UNIT_SHAPE) {
   const u=String(value).replace(/^(apartment|apartamento|departamento|apt\.?|unit|unidad|#)\s*/i,'').replace(/[.,#:]+/g,' ').replace(/\s+/g,' ').trim();
   // if(!(/^[A-Za-z]$/.test(u)||/\d/.test(u)&&/^[A-Za-z0-9-]{1,8}(?:\s[A-Za-z0-9-]{1,4})?$/.test(u))) // until 2026-12-18
   if(!new RegExp('^'+shape+'$').test(u))
      return {ok:false,message:"That doesn't look like an apartment number.",message_es:'Eso no parece un número de apartamento.'};
   if(data.check_unit&&data.check_unit.unit===u)return {ok:true,value:String(value),check:true,known:true,confirmed:data.check_unit.confirmed,unit:u};
   return data.check_street?{ok:true,value:String(value),check:true,unit:u}:{ok:true,value:String(value)};
}
/** Google's answer for the address with its unit: a unit it could not confirm is asked once more, then kept as given. */
export function unitResult(data,pre,checked) {
   if(!pre.check)return {ok:pre.ok,...(pre.value!==undefined?{value:pre.value}:{}),...(pre.quiet?{quiet:true}:{}),...(pre.message?{message:pre.message,message_es:pre.message_es}:{})};
   // a unit the street's check already carried: taken without a second call; the form's check asks it once more when unconfirmed
   const unconfirmed=()=>({ok:false,message:'I could not confirm apartment '+pre.unit+' at that address.',message_es:'No pude confirmar el apartamento '+pre.unit+' en esa dirección.'});
   if(pre.known){if(data.validation)data.validation.unit_confirmed=pre.confirmed;return {ok:true,value:pre.value};}
   const confirmed=!!(checked&&checked.status==='ok'&&checked.parts&&checked.parts.subpremise&&checked.parts.subpremise.level==='CONFIRMED');
   if(checked&&checked.status==='ok'&&!confirmed&&!data.unit_retry){
      data.unit_retry=true;
      return unconfirmed();
   }
   data.unit_retry=false;
   if(data.validation)data.validation.unit_confirmed=confirmed;
   return {ok:true,value:pre.value};
}
export function resolvedAddress(values,data) {
   const unit=String(values.unit ?? '').replace(/^(apt\.?|unit|#)\s*/i,'');
   // Google's address, when it validated the street, city and ZIP code the form holds now (a later correction falls back to the caller's words)
   const v=data.validation,checked=!!(v&&v.input&&v.input.street===String(values.street || '')&&v.input.zip===String(values.zip || '')&&v.input.city===String(values.city || values.city_state || ''));
   const street=checked&&v.street?v.street:data.street?.street || values.street || '',city=checked&&v.city?v.city+(v.state?', '+v.state:''):values.city && data.location?.state ? values.city+', '+data.location.state : data.location?.line || values.city_state || '';
   const zip=checked&&v.zip?v.zip:String(values.zip || '');
   return {street,unit,city,zip,line:street+(unit?' Apt '+unit:'')+', '+city+' '+zip,verified:checked?v.verified===true:data.street?.verified===true,said:data.street?.said || values.street || '',
      address_verified:checked&&v.verified===true,unit_verified:checked&&!!unit&&v.unit_confirmed===true,formatted:checked?v.formatted:''};
}
