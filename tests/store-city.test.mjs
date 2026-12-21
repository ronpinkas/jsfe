/** A place that names no store but sounds like exactly one store's city is asked about, never assumed: speech recognition
 * spells a city as another place ("Linwood, California" for Lynwood), which a geocoder finds far away. The Shopify store
 * finder's city validator proposes the store city ("Did you mean Lynwood?"); YES takes it, NO searches the caller's words. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {closeStoreCity, matchStore, soundex, storeCityProposal, storeCityDeclined} from '../src/helpers/store-city.js';

const STORES = [{name:'Acme Lynwood',city:'Lynwood'},{name:'Acme Los Angeles',city:'Los Angeles',address:'100 W Olympic Blvd',zip:'90015'},
   {name:'Acme Huntington Park',city:'Huntington Park'},{name:'Acme Northridge',city:'Northridge'},{name:'Acme Anaheim',city:'Anaheim'},
   {name:'Acme Santa Ana',city:'Santa Ana'},{name:'Acme Phoenix',city:'Phoenix'}];
assert.equal(soundex('Linwood'), 'L530'); assert.equal(soundex('Lynwood'), 'L530'); assert.equal(soundex('Ashcraft'), 'A261');
for (const [said, city] of [['Linwood, California','Lynwood'],['linwood','Lynwood'],['Anahiem','Anaheim'],['Northrige','Northridge'],['Santa Anna','Santa Ana']])
   assert.equal(closeStoreCity(said, STORES), city, said);
console.log('PASS a place that sounds like one store city names it');
for (const said of ['Lynwood','Lynwood, CA','Olympic','90015','9002','Banay','Lingweh, California','Vernon','Downey','Lakewood','','Ca'])
   assert.equal(closeStoreCity(said, STORES), '', said);
assert.equal(closeStoreCity('Linwood', [...STORES, {name:'Other', city:'Lenwood'}]), '', 'two close store cities name neither');
assert.equal(closeStoreCity('Linwood', []), ''); assert.equal(closeStoreCity('Linwood', undefined), '');
assert.equal(matchStore('Olympic', STORES)?.city, 'Los Angeles', 'a store named by its street is still that store');
assert.equal(matchStore('la tienda Acme de Northridge', STORES)?.city, 'Northridge', 'the brand every store name shares is ignored');
assert.equal(matchStore('Acme', STORES), null, 'the brand alone names no store');
assert.equal(matchStore('Lynwood', [{name:'Acme Lynwood', city:'Lynwood'}])?.city, 'Lynwood', 'a single store keeps its whole name');
assert.equal(closeStoreCity('Acme Linwood', STORES), 'Lynwood', 'the brand is ignored when it sounds like a city');
console.log('PASS a store, a ZIP, a number, nothing close or two close cities: no question');

const flows = JSON.parse(readFileSync(new URL('../flows/shopify.flows.json', import.meta.url)));
const validator = flows.find(f => f.id === 'shopify-ql-product-city-validate');
const step = validator.steps.find(s => s.id === 'product_city_sounds_like_store');
const ids = validator.steps.map(s => s.id);
assert.ok(ids.indexOf('product_city_valid') < ids.indexOf('product_city_sounds_like_store'), 'it reads the validator\'s verdict');
const run = (check, data, reading = {origin:'answer'}, voice = true) => { const cargo = {inputCheck: check, voice, forms: {f: {data}}};
   new Function('cargo','form','reading','global_store_locations','storeCityProposal','return ('+step.value+');')(cargo,'f',reading,STORES,storeCityProposal); return cargo.inputCheck; };
const data = {};
let check = run({ok:true, value:'Linwood, California'}, data);
assert.equal(check.value, 'Lynwood'); assert.equal(check.proposal.on_declined, 'shopify-ql-product-city-declined');
assert.match(check.proposal.question, /^Did you mean Lynwood\? Press 1 or say YES/); assert.match(check.proposal.question_es, /^¿Quiso decir Lynwood\? Presione 1/);
assert.deepEqual({said:data.city_check.said, city:data.city_check.city}, {said:'Linwood, California', city:'Lynwood'});
// the proposal's own passes carry token objects (jsfe formProposalReadings): while it waits the same question, after YES the city
check = run({ok:false}, data, {proposalResume:{id:'r1'}});
assert.deepEqual(check, {ok:true, value:'Lynwood', proposal:data.city_check.proposal}, 'waiting: the same question');
check = run({ok:false}, data, {proposalResume:{id:'r1'}, proposalApproval:{id:'r1'}});
assert.deepEqual(check, {ok:true, value:'Lynwood'}, 'YES: Lynwood'); assert.equal(data.city_check, null);
assert.equal(run({ok:true, value:'Linwood, California'}, {city_declined:'Linwood, California'}).proposal, undefined, 'declined once: not asked again');
assert.equal(run({ok:true, value:'Lynwood'}, {}).proposal, undefined); assert.equal(run({ok:false, value:'Linwood'}, {}).proposal, undefined);
assert.equal(run({ok:true, value:'90262'}, {}).proposal, undefined);
const classify = validator.steps.find(s => s.id === 'product_city_needs_classification');
assert.equal(Object.keys(classify.branches)[1], 'condition: !!reading && (!!reading.proposalResume || !!reading.proposalApproval) && !!cargo.forms[form].data.city_check', 'the proposal passes skip the AI read of the reply');
console.log('PASS the store finder asks "Did you mean Lynwood?"; YES takes it; the passes skip the AI read');

const declined = flows.find(f => f.id === 'shopify-ql-product-city-declined');
assert.ok(declined, 'the NO handler exists'); assert.ok(flows.findIndex(f => f.id === 'shopify-ql-product-city-declined') >= 0);
const no = declined.steps.find(s => s.id === 'product_city_declined');
assert.equal(no.value, "storeCityDeclined(cargo,form,'city')");
const after = {city_check:null};
storeCityDeclined({forms:{f:{data:after}}}, 'f', 'city');
assert.equal(after.city_declined, '', 'nothing said: nothing kept, the city is asked again');
console.log('PASS the NO worker calls storeCityDeclined (the caller\'s words kept: engine journey, AIDevelopment)');
