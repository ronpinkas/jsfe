/** A heard place name weighed against known places: the generic nearby-sound-alikes, and the store finders' question over it. */
import {defineWorker} from './contracts.js';
const S=(id,variable,value)=>({id,type:'SET',variable,value});
const P=(name,type='string',description=name)=>({name,type,description});
const STORES="(typeof global_store_locations==='undefined' ? [] : global_store_locations)";
// Asks nothing and knows no form or tenant. The name is located only when it sounds like an anchor, so any other costs nothing; a
// geocoder failure counts as no place.
const alikes=defineWorker({id:'nearby-sound-alikes',name:'NearbySoundAlikes',description:'The known places (anchors) a heard place name may really be: those it sounds like, when it is far from every anchor or is no place at all.',
   parameters:[P('search','string','The place name as heard'),P('anchors','array','Known places: [{name, lat, lon}]'),P('country','string','Two-letter country to locate the name in; any when empty'),P('far_miles','number','How far from every anchor the place must be; 25 when not given')],
   variables:{alike:{type:'array',value:[]},place:{type:'object',value:null},components:{type:'string',value:''}},
   contract:{role:'worker',summary:'Candidates in cargo.soundAlikes, best first: [{name, difference, miles_closer}]; [] when there is none.',tools:['geocode-street'],result:{path:'cargo.soundAlikes',type:'array'}},
   steps:[S('sound_alikes_heard','alike','soundAlikes(search,anchors)'),
      S('sound_alikes_country','components',"/^[A-Za-z]{2}$/.test(String(country || '')) ? 'country:'+country : ''"),
      {id:'sound_alikes_locate',type:'CASE',branches:{'condition: alike.length > 0':{id:'sound_alikes_place',type:'CALL-TOOL',tool:'geocode-street',variable:'place',args:{address:'{{search}}',components:'{{components}}'},onFail:S('sound_alikes_place_failed','place','null')},default:S('sound_alikes_locate_skip','noop','true')}},
      S('sound_alikes_result','noop','(cargo.soundAlikes=nearerSoundAlikes(alike,place,anchors,far_miles),true)')]});
// Called last by a city input's validator (cargo.inputCheck holds its verdict).
const check=defineWorker({id:'store-city-check',name:'StoreCityCheck',description:'Ask "Did you mean <store city>?" about a place that sounds like a store city and is far from every store.',
   parameters:[P('form'),P('reading','object')],variables:{asked:{type:'object',value:null},country:{type:'string',value:''}},
   contract:{role:'worker',summary:'Propose the store city a far or unknown place sounds like.',result:{path:'cargo.inputCheck',type:'object'}},
   steps:[S('store_city_search','asked','storeCitySearch(cargo,form,reading,'+STORES+')'),
      S('store_city_country','country',"typeof global_store_country==='string' ? global_store_country : ''"),
      {id:'store_city_alikes',type:'CASE',branches:{'condition: !!asked':{id:'store_city_alikes_call',type:'FLOW',value:'nearby-sound-alikes',callType:'call',parameters:{search:'{{asked.search}}',anchors:'{{asked.anchors}}',country:'{{country}}'}},default:S('store_city_alikes_none','noop','(cargo.soundAlikes=[],true)')}},
      S('store_city_propose','noop',"storeCityProposal(cargo,form,reading,cargo.soundAlikes,'store-city-declined')")]});
const declined=defineWorker({id:'store-city-declined',name:'StoreCityDeclined',description:"NO to the store city: the caller's own words are searched, as said.",
   parameters:[P('form'),P('input'),P('value'),P('reading','object')],contract:{role:'worker',summary:"Keep the caller's own place after a NO."},
   steps:[S('store_city_declined','noop','storeCityDeclined(cargo,form,input)')]});
export const FLOWS=[alikes,check,declined];
