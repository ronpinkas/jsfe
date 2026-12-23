// A house number said alone at the street question is kept and only the street name is asked (owner 2026-12-01; prod
// 2026-12-01 CAd21f1af: "15 1 5 0." at the street was read as a ZIP code out of order and replaced the accepted 92683).
// A form card's street field never takes this path.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, linkFormSchemas, projectForm, parseFormSubmission, formSubmissionReaders} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

const quiet = {info(){}, warn(){}, debug(){}, error(){}};
let checks = 0;
const check = (ok, label) => { assert.ok(ok, label); checks++; };
// The system address form on a card.
const comp = city => [{long_name: city, short_name: city, types: ['locality']}, {long_name: 'California', short_name: 'CA', types: ['administrative_area_level_1']}];
const ZIP = {'90023': {status: 'OK', components: comp('Commerce'), localities: ['Commerce', 'East Los Angeles', 'Los Angeles', 'Vernon']}, '91352': {status: 'OK', components: comp('Los Angeles'), localities: []}};
const tools = ['geocode-zip', 'geocode-street'].map(id => ({id, name: id, description: 'Synthetic geocoder', parameters: {type: 'object', properties: {components: {type: 'string'}, address: {type: 'string'}}}, implementation: {type: 'local', function: id, retries: 0}}));
const engine = new WorkflowEngine(quiet, async(_s,_u,_m,request)=>request?.task==='rank_reply'?'{"option":"answers"}':'{"flowName":"None"}', linkFormSchemas(FLOWS), tools,
  {...STANDARD_FUNCTIONS, 'geocode-zip': async a => ZIP[(String((a && a.components) || a).match(/\d{5}/) || [])[0]] || null, 'geocode-street': async () => null}, {}, false, 'en');
engine.disableCommands();
let session;
const say = async (content, start) => { session = await engine.updateActivity({role: 'user', content, ...(start ? {start: {flow: 'collect-geocoded-address'}} : {})}, session); return String(session.response || '').replace(/\s+/g, ' '); };
const begin = async language => { session = engine.initSession('test', crypto.randomUUID(), language); session.cargo.voice = false; await say('start', true); };
const field = (view, name) => view?.fields.find(f => f.name === name);
const submit = async (values, declined) => {
  const view = projectForm(session);
  const request = parseFormSubmission('JSFE_FORM_V1:' + JSON.stringify({form: view.form, values, ...(declined ? {declined} : {})}), view);
  const old = {readFormAnswer: engine.APPROVED_FUNCTIONS.readFormAnswer, enrichFormMatches: engine.APPROVED_FUNCTIONS.enrichFormMatches};
  Object.assign(engine.APPROVED_FUNCTIONS, formSubmissionReaders(request, () => engine.getSessionContext()));
  try { session = await engine.updateActivity({role: 'user', content: request.prompt}, session); }
  finally { Object.assign(engine.APPROVED_FUNCTIONS, old); }
  return String(session.response || '').replace(/\s+/g, ' ');
};

const values = () => session.cargo.forms[Object.keys(session.cargo.forms).find(k => k.startsWith('collect-geocoded-address'))]?.values || {};

for (const voice of [false, true]) {
  // the call: ZIP, then the house number alone, then the name
  await begin('es'); session.cargo.voice = voice;
  await say('91352');
  let r = await say('15 1 5 0.');
  check(/¿Cuál es el nombre de la calle\?$/.test(r) && values().zip === '91352' && !Object.hasOwn(values(), 'street'), `${voice ? 'call' : 'text'}: the number alone asks the street name, the ZIP code kept [${r}] ${JSON.stringify(values())}`);
  r = await say('Magnolia.');
  check(/^15150 Magnolia/.test(values().street || '') && values().zip === '91352', `${voice ? 'call' : 'text'}: the name completes the street (${JSON.stringify(values())}) [${r}]`);
}
{
  await begin('en');
  await say('91352');
  check(/What is the street name\?$/.test(await say('1605')), 'English: the street name is asked');
  await say('1605 West Olympic Boulevard');
  check(values().street === '1605 West Olympic Boulevard', `a whole line after the number is read as given, never joined (${values().street})`);
}
{
  // a number that is not a house number (starts with 0) is read as before
  await begin('en');
  await say('91352');
  const r = await say('0');
  check(!/street name/.test(r), `"0" is not held [${r}]`);
}
{
  // the card: its street field is read by the card reader, never held
  await begin('en');
  await say('91352');
  const r = await submit({street: '15150', unit: ''}, ['unit']);
  check(!/What is the street name\?/.test(r) && /street number and street name/.test(r) && !Object.keys(session.cargo.forms[Object.keys(session.cargo.forms)[0]].data || {}).some(k => k.startsWith('__house_')), `a card's street of a number alone is not held [${r}]`);
}
{
  // a number typed in chat, then a card: the card is read as submitted, the held number dropped
  await begin('en');
  await say('91352');
  await say('15150');
  await submit({street: '15150 Magnolia Street', unit: ''}, ['unit']);
  check(values().street === '15150 Magnolia Street' && values().zip === '91352' && values().unit === null, `the card's street stands alone, its declined unit kept (${JSON.stringify(values())})`);
}
console.log(`address-house-number: ${checks} checks passed`);
