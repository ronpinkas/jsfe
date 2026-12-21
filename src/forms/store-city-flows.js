/** The store finders' "Did you mean <store city>?" check, shared by every flow whose form asks for a place near a store. */
import {defineWorker} from './contracts.js';
const S=(id,variable,value)=>({id,type:'SET',variable,value});
const P=(name,type='string')=>({name,type,description:name});
const STORES="(typeof global_store_locations==='undefined' ? [] : global_store_locations)";
// Called last by a city input's validator. The place is located only when it sounds like a store city, so any other answer costs
// nothing. A geocoder failure counts as no place: the question is asked, never an assumption made.
const check=defineWorker({id:'store-city-check',name:'StoreCityCheck',description:'Ask about a place that sounds like a store city and is far from every store.',
   parameters:[P('form'),P('reading','object')],variables:{candidate:{type:'object',value:null},place:{type:'object',value:null},components:{type:'string',value:''}},
   contract:{role:'worker',summary:'Propose the store city a far or unknown place sounds like.',tools:['geocode-street'],result:{path:'cargo.inputCheck',type:'object'}},
   steps:[S('store_city_candidate','candidate','storeCityCandidate(cargo,form,reading,'+STORES+')'),
      S('store_city_country','components',"typeof global_store_country==='string' && /^[A-Za-z]{2}$/.test(global_store_country) ? 'country:'+global_store_country : ''"),
      {id:'store_city_locate',type:'CASE',branches:{'condition: !!candidate':{id:'store_city_place',type:'CALL-TOOL',tool:'geocode-street',variable:'place',args:{address:'{{candidate.said}}',components:'{{components}}'},onFail:S('store_city_place_failed','place','null')},default:S('store_city_locate_skip','noop','true')}},
      S('store_city_propose','noop',"storeCityProposal(cargo,form,reading,"+STORES+",candidate,place,'store-city-declined')")]});
const declined=defineWorker({id:'store-city-declined',name:'StoreCityDeclined',description:"NO to the store city: the caller's own words are searched, as said.",
   parameters:[P('form'),P('input'),P('value'),P('reading','object')],contract:{role:'worker',summary:"Keep the caller's own place after a NO."},
   steps:[S('store_city_declined','noop','storeCityDeclined(cargo,form,input)')]});
export const FLOWS=[check,declined];
