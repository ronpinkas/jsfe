// The system address form's unit (owner 2026-12-18): a unit-shaped answer, alone or after its word, is read as given; any
// other sentence goes to the reply ranker, which offers NONE (prod 2026-12-17 WhatsApp: "Ninguno es casa" was kept as the
// unit and refused). The real unit input; synthetic geocoder; a stub ranker.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {unitPrecheck, UNIT_SHAPE} from '../dist/helpers/address.js';

const component = (long_name, short_name, types) => ({long_name, short_name, types});
const tools = ['geocode-zip', 'geocode-street', 'validate-address'].map(id => ({id, name: id, description: 'Synthetic ' + id, parameters: {type: 'object', properties: {components: {type: 'string'}, address: {type: 'string'}, previous_response_id: {type: 'string'}}}, implementation: {type: 'local', function: id, retries: 0}}));
const functions = {
  'validate-address': async () => ({status: 'not_found'}),
  'geocode-zip': async () => ({status: 'OK', results: [{address_components: [component('90015', '90015', ['postal_code']), component('Los Angeles', 'Los Angeles', ['locality']), component('California', 'CA', ['administrative_area_level_1']), component('United States', 'US', ['country'])]}]}),
  'geocode-street': async () => ({status: 'OK', results: [{address_components: [component('22', '22', ['street_number']), component('Elm Street', 'Elm St', ['route']), component('90015', '90015', ['postal_code'])], types: ['street_address'], geometry: {location_type: 'ROOFTOP'}, partial_match: false, formatted_address: '22 Elm St, Los Angeles, CA 90015, USA'}]}),
};
let checks = 0;
const atUnit = async (said, language = 'es') => {
  const offers = [];
  const ai = async (system, user, schema, request) => request?.task === 'rank_reply' ? (offers.push(request.options), JSON.stringify({option: 'choice:__none'})) : '{"flowName":"None"}';
  const engine = new WorkflowEngine({info(){}, debug(){}, error(){}, warn(){}}, ai, linkFormSchemas([...FLOWS]), tools, {...STANDARD_FUNCTIONS, ...functions}, {}, false, language);
  engine.disableCommands();
  let s = engine.initSession('test', crypto.randomUUID(), language); s.cargo.voice = false;
  const say = async (content, start) => { s = JSON.parse(JSON.stringify(await engine.updateActivity({role: 'user', content, ...(start ? {start: {flow: 'collect-geocoded-address'}} : {})}, JSON.parse(JSON.stringify(s))))); return String(s.response || ''); };
  await say('begin', true); await say('90015');
  assert.match(await say('22 Elm St'), /apartamento o unidad|apartment or unit/, 'the unit is asked');
  const reply = await say(said);
  const state = Object.values(s.cargo.forms || {}).find(f => f.definition === 'collect-geocoded-address');
  return {reply, offers, values: state.values};
};

// Read as given, no ranker: "none" in its words, and a unit-shaped answer alone or after its word.
for (const [said, unit] of [['No', null], ['Ninguno', null], ['Apt 4', '4'], ['4B', '4B'], ['B', 'B'], ['# 2', '2'], ['Es el apartamento 12', '12'], ['apartamento 12B', '12B'], ['No. 5', '5'], ['Nº 7', '7'], ['number 3', '3'], ['número 4', '4']]) {
  const {reply, offers, values} = await atUnit(said);
  assert.equal(offers.length, 0, `${said}: no ranker`);
  assert.ok(Object.hasOwn(values, 'unit') && values.unit === unit, `${said}: unit ${JSON.stringify(values.unit)}`);
  assert.match(reply, /¿Es correcta\?/, `${said}: the read-back [${reply}]`);
  checks++;
}
// Any other sentence goes to the ranker, offered NONE; its NONE answers the unit with no value.
for (const said of ['Ninguno es casa', 'Es casa', 'Es una casa, no tiene apartamento', 'No tiene apartamento porque es casa', 'Ninguno, es casa', 'Vivo en el 4B', 'apartamento porque es casa', 'No tiene apartamento y es casa']) {
  const {reply, offers, values} = await atUnit(said);
  assert.ok(offers.length === 1 && offers[0].includes('choice:__none'), `${said}: the ranker is offered none [${JSON.stringify(offers)}]`);
  assert.ok(Object.hasOwn(values, 'unit') && values.unit === null, `${said}: unit none ${JSON.stringify(values)}`);
  assert.doesNotMatch(reply, /no parece un número de apartamento/, `${said}: no unit refusal [${reply}]`);
  checks++;
}
// The one shape: unitPrecheck reads UNIT_SHAPE.
for (const said of ['3036 E', 'E 3036', 'B', '12', 'F108', 'No. 5', 'Apt 4']) assert.equal(unitPrecheck({}, said, UNIT_SHAPE).ok, true, said), checks++;
for (const said of ['es', 'Ok', 'sala', 'Ninguno', 'porque', 'I live in 4 with my mom', '123456789']) assert.equal(unitPrecheck({}, said, UNIT_SHAPE).ok, false, said), checks++;

console.log(`address unit: all ${checks} checks passed`);
