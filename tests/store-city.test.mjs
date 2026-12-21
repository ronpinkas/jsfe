/** A place that sounds like a store city and is far from every store is asked about, never assumed ("Linwood, California" for
 * Lynwood, "North Greece" for Northridge); a place near a store is never asked about. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {matchStore, storeCitySearch, storeCityProposal, storeCityDeclined} from '../src/helpers/store-city.js';
import {soundAlikes, nearerSoundAlikes} from '../src/helpers/sound-alikes.js';

const STORES = [{name:'Acme Lynwood',city:'Lynwood',lat:33.93,lon:-118.22},{name:'Acme Los Angeles',city:'Los Angeles',address:'100 W Olympic Blvd',zip:'90015',lat:34.05,lon:-118.27},
   {name:'Acme Northridge',city:'Northridge',lat:34.24,lon:-118.56},{name:'Acme Anaheim',city:'Anaheim',lat:33.85,lon:-117.92},{name:'Acme Santa Ana',city:'Santa Ana',lat:33.71,lon:-117.92},
   {name:'Acme San Bernardino',city:'San Bernardino',lat:34.07,lon:-117.27},{name:'Acme Tucson',city:'Tucson',lat:32.29,lon:-110.98}];
const cargoFor = (value, data = {}, ok = true) => ({inputCheck:{ok, value}, voice:true, forms:{f:{data}}});
const candidate = (said, data, reading = {origin:'answer'}, stores = STORES) => { const q = storeCitySearch(cargoFor(said, data), 'f', reading, stores); return q ? soundAlikes(q.search, q.anchors)[0]?.name || '' : ''; };

assert.equal(matchStore('Olympic', STORES)?.city, 'Los Angeles', 'a store named by its street');
assert.equal(matchStore('la tienda Acme de Northridge', STORES)?.city, 'Northridge', 'the brand every store name shares is ignored');
assert.equal(matchStore('Acme', STORES), null, 'the brand alone names no store');
assert.equal(matchStore('Lynwood', [{name:'Acme Lynwood', city:'Lynwood'}])?.city, 'Lynwood', 'a single store keeps its whole name');
console.log('PASS a store named by city, street or ZIP');

for (const [said, city] of [['Linwood, California','Lynwood'],['North Greece','Northridge'],['Anahiem','Anaheim'],['Santa Anna','Santa Ana'],['Acme Linwood','Lynwood']]) assert.equal(candidate(said), city, said);
for (const said of ['Lynwood','Olympic','90015','9002','Banay','Fresno','San Francisco','San Diego','Santa Rosa','Santa Maria','Lancaster','El Salvador','Long Beach','Vernon','Whittier','Ca',''])
   assert.equal(candidate(said), '', said);
assert.equal(candidate('Linwood', {city_declined:'Linwood'}), '', 'kept with a NO: not asked again');
assert.equal(candidate('Linwood', {}, {proposalResume:{id:'r'}}), '', 'the proposal\'s own pass locates nothing');
assert.equal(candidate('Linwood', {}, {}, null), '');
assert.equal(storeCitySearch(cargoFor('Linwood', {}, false), 'f', {}, STORES), null, 'a refused answer');
assert.equal(storeCitySearch(cargoFor('Acme Linwood, California'), 'f', {}, STORES).search, 'Linwood, California', 'the brand is not part of the place');
console.log('PASS which store city a place sounds like');

const ask = (place, data = {}) => { const cargo = cargoFor('Linwood, California', data), q = storeCitySearch(cargo, 'f', {}, STORES);
   storeCityProposal(cargo, 'f', {}, nearerSoundAlikes(soundAlikes(q.search, q.anchors), place, q.anchors), 'no-worker'); return cargo.inputCheck; };
const FAR = {lat:36.78, lon:-119.42, types:['locality']};
for (const [why, place] of [['far from every store', FAR], ['no place found', {lat:null, lon:null, types:[]}], ['only a state', {lat:33.93, lon:-118.22, types:['administrative_area_level_1']}], ['geocoder failed', null]]) {
   const check = ask(place);
   assert.equal(check.value, 'Lynwood', why); assert.equal(check.proposal.on_declined, 'no-worker');
   assert.match(check.proposal.question, /^Did you mean Lynwood\? Press 1 or say YES/); assert.match(check.proposal.question_es, /^¿Quiso decir Lynwood\? Presione 1/);
}
assert.deepEqual(ask({lat:33.9, lon:-118.1, types:['locality']}), {ok:true, value:'Linwood, California'}, 'near a store: taken as said');
console.log('PASS asked only when far from every store or no place at all');

const data = {}; const {proposal} = ask(FAR, data), pass = (reading) => { const cargo = cargoFor('Lynwood', data); storeCityProposal(cargo, 'f', reading, [], 'no-worker'); return cargo.inputCheck; };
assert.deepEqual(pass({proposalResume:{id:'r'}}), {ok:true, value:'Lynwood', proposal}, 'waiting: the same question');
assert.deepEqual(pass({proposalResume:{id:'r'}, proposalApproval:{id:'r'}}), {ok:true, value:'Lynwood'}, 'YES'); assert.equal(data.city_check, null);
const none = {city_check:null}; storeCityDeclined({forms:{f:{data:none}}}, 'f', 'city'); assert.equal(none.city_declined, '');
console.log('PASS the proposal\'s passes');

const load = (n) => JSON.parse(readFileSync(new URL('../flows/' + n, import.meta.url)));
const validator = load('shopify.flows.json').find(f => f.id === 'shopify-ql-product-city-validate');
assert.deepEqual([validator.steps.at(-1).type, validator.steps.at(-1).value], ['FLOW', 'store-city-check'], 'the store finder checks last');
const system = load('system.flows.json');
assert.ok(['nearby-sound-alikes', 'store-city-check', 'store-city-declined'].every(id => system.some(f => f.id === id)));
console.log('PASS the shared workers are in the system set and the store finder calls it');
