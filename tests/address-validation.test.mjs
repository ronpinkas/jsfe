// The system address form checks the whole address with Google Address Validation (host tool validate-address; owner
// 2026-12-05): a ZIP code with several names asks the street first and Google names the city (else the list, strictly),
// every address is asked its unit (worded for a building Google flags),
// a unit answer holds a unit, Google's corrected street is confirmed before it is taken, and a failed check leaves the
// form exactly as before. Synthetic geocoder and validation answers.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, defineForm, linkFormSchemas, projectForm, parseFormSubmission, formSubmissionReaders} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
import {unitPrecheck} from '../dist/helpers/address.js';

const comp = (city, state = 'California', st = 'CA') => [{long_name: city, short_name: city, types: ['locality']}, {long_name: state, short_name: st, types: ['administrative_area_level_1']}];
const ZIP = {
  '90023': {status: 'OK', components: comp('Commerce'), localities: ['Commerce', 'East Los Angeles', 'Los Angeles', 'Vernon']},
  '91352': {status: 'OK', components: comp('Los Angeles'), localities: []},
  '92570': {status: 'OK', components: comp('Perris'), localities: []},
  '49797': {status: 'OK', components: comp('Waters', 'Michigan', 'MI'), localities: []},
  '90680': {status: 'OK', components: comp('Stanton'), localities: []},
  '89122': {status: 'OK', components: comp('Las Vegas', 'Nevada', 'NV'), localities: ['Las Vegas', 'Whitney']},
};
const part = (text, level = 'CONFIRMED', extra = {}) => ({text, level, corrected: false, replaced: false, inferred: false, unexpected: false, ...extra});
const ok = (parts, {granularity = 'PREMISE', missing = [], next = 'ACCEPT'} = {}) => ({status: 'ok', response_id: 'resp-1', formatted: '', granularity, complete: !missing.length, next_action: next, parts, missing, unresolved: [], usps: null});
const place = (number, route, city, zip, st = 'CA', extra = {}) => ({street_number: part(number), route: part(route), locality: part(city), administrative_area_level_1: part(st), postal_code: part(zip), ...extra});
// What Google answers for each line (keyed by its street and unit); a line it was not given throws, like a failed call.
const ANSWERS = {
  '100 Main Street': ok(place('100', 'Main Street', 'Los Angeles', '91352')),
  '200 Oak Street': ok(place('200', 'Oak Street', 'Los Angeles', '91352'), {missing: ['subpremise'], next: 'CONFIRM_ADD_SUBPREMISES'}),
  '200 Oak Street Apt 12': ok(place('200', 'Oak Street', 'Los Angeles', '91352', 'CA', {subpremise: part('Apt 12')}), {granularity: 'SUB_PREMISE'}),
  '200 Oak Street Apt B': ok(place('200', 'Oak Street', 'Los Angeles', '91352', 'CA', {subpremise: part('Apt B')}), {granularity: 'SUB_PREMISE'}),
  '200 Oak Street Apt 7': ok(place('200', 'Oak Street', 'Los Angeles', '91352', 'CA', {subpremise: part('Apt 7', 'UNCONFIRMED_BUT_PLAUSIBLE')}), {granularity: 'PREMISE'}),
  '501 Reading Way': ok({street_number: part('501', 'UNCONFIRMED_BUT_PLAUSIBLE'), route: part('Read Street', 'CONFIRMED', {replaced: true}), locality: part('Perris'), administrative_area_level_1: part('CA'), postal_code: part('92570')}, {granularity: 'ROUTE'}),
  '2715 al norte de la 122 Drive': ok(place('2715', '122nd Drive', 'Perris', '92570', 'CA', {route: part('122nd Drive', 'CONFIRMED', {corrected: true})})),
  '2715 122nd Drive': ok(place('2715', '122nd Drive', 'Perris', '92570')),
  '350 5th Avenue': ok(place('350', '5th Avenue', 'Perris', '92570')),
  // a street Google cannot place in one ZIP code, and in the other it finds (or not, per `stantonFound`)
  '8091 Skye Salman Avenue|49797': ok({street_number: part('8091', 'UNCONFIRMED_BUT_PLAUSIBLE'), route: part('Skye Salman Avenue', 'UNCONFIRMED_BUT_PLAUSIBLE'), locality: part('Waters'), administrative_area_level_1: part('MI'), postal_code: part('49797')}, {granularity: 'ROUTE'}),
  '8091 Skye Salman Avenue|90680': () => stantonFound ? ok(place('8091', 'Skye Salman Avenue', 'Stanton', '90680'))
    : ok({street_number: part('8091', 'UNCONFIRMED_BUT_PLAUSIBLE'), route: part('Skye Salman Avenue', 'UNCONFIRMED_BUT_PLAUSIBLE'), locality: part('Stanton'), administrative_area_level_1: part('CA'), postal_code: part('90680')}, {granularity: 'ROUTE'}),
  '400 Elm Street': ok(place('400', 'Elm Street', 'East Los Angeles', '90023')),
  '500 Ash Street': ok(place('500', 'Ash Street', 'Montebello', '90023')),
  '5600 Boulder Highway': ok(place('5600', 'Boulder Highway', 'Las Vegas', '89122', 'NV', {locality: part('Las Vegas', 'CONFIRMED', {replaced: true})}), {next: 'CONFIRM'}),
};
let failing = false, stantonFound = false;
const lines = [];
const validate = async args => {
  const line = String(args && args.address || '');
  lines.push(line);
  if (failing) throw new Error('Address Validation HTTP 500');
  const key = line.split(',')[0], zip = (line.match(/\d{5}$/) || [''])[0];
  if (ANSWERS[key + '|' + zip]) return structuredClone(typeof ANSWERS[key + '|' + zip] === 'function' ? ANSWERS[key + '|' + zip]() : ANSWERS[key + '|' + zip]);
  if (!ANSWERS[key]) throw new Error('unexpected line ' + line);
  return structuredClone(ANSWERS[key]);
};
// The host's give-up (system set): a field asked to its limit ends here.
const GIVE_UP = {id: 'give-up', name: 'GiveUp', version: '1.0.0', description: 'Synthetic give-up', parameters: [{name: 'context', type: 'string'}, {name: 'context_es', type: 'string'}], steps: [{id: 'gave_up', type: 'SET', variable: 'noop', value: '(cargo.gaveUp = true, true)'}]};
const warnings = [];
const tools = ['geocode-zip', 'geocode-street', 'validate-address'].map(id => ({id, name: id, description: 'Synthetic ' + id, parameters: {type: 'object', properties: {components: {type: 'string'}, address: {type: 'string'}, previous_response_id: {type: 'string'}}}, implementation: {type: 'local', function: id, retries: 0}}));
const ai = async (system, user, schema, request) => request?.task === 'rank_reply' ? JSON.stringify({option: 'answers'}) : '{"flowName":"None"}';
const engine = new WorkflowEngine({info(){}, debug(){}, error(){}, warn: m => warnings.push(String(m))}, ai, linkFormSchemas([...FLOWS, GIVE_UP]), tools,
  {...STANDARD_FUNCTIONS, 'geocode-zip': async a => ZIP[(String((a && a.components) || a).match(/\d{5}/) || [])[0]] || null, 'geocode-street': async () => null, 'validate-address': validate}, {}, false, 'en');
engine.disableCommands();
let session, checks = 0, r;
const flat = s => String(s || '').replace(/\s+/g, ' ');
const say = async (content, start) => { session = JSON.parse(JSON.stringify(await engine.updateActivity({role: 'user', content, ...(start ? {start: {flow: 'collect-geocoded-address'}} : {})}, JSON.parse(JSON.stringify(session))))); return flat(session.response); };
const begin = async (language = 'en', voice = false) => { session = engine.initSession('test', crypto.randomUUID(), language); session.cargo.voice = voice; failing = false; lines.length = 0; await say('start', true); };
const values = () => Object.values(session.cargo.forms || {}).find(f => f.definition === 'collect-geocoded-address')?.values || {};
const check = (ok, label) => { assert.ok(ok, label); checks++; };
const submit = async (vals, declined) => {
  const view = projectForm(session);
  const request = parseFormSubmission('JSFE_FORM_V1:' + JSON.stringify({form: view.form, values: vals, ...(declined ? {declined} : {})}), view);
  const old = {readFormAnswer: engine.APPROVED_FUNCTIONS.readFormAnswer, enrichFormMatches: engine.APPROVED_FUNCTIONS.enrichFormMatches, formSubmissionText: engine.APPROVED_FUNCTIONS.formSubmissionText};
  Object.assign(engine.APPROVED_FUNCTIONS, formSubmissionReaders(request, () => engine.getSessionContext()));
  try { session = await engine.updateActivity({role: 'user', content: request.prompt}, session); }
  finally { Object.assign(engine.APPROVED_FUNCTIONS, old); }
  return flat(session.response);
};
const BUILDING = 'This building has apartments. What is the apartment number?';
const BUILDING_ES = 'Este edificio tiene apartamentos. ¿Cuál es el número de apartamento?';
const READBACK = /Is that correct\? (?:Type|Press 1 or say) YES/;

// 1. A ZIP code with several names: the street comes first and Google names the city; the read-back first says it.
await begin();
r = await say('90023');
check(r === 'What is the street address?', `no city asked or named before the street, no bare acknowledgement [${r}]`);
r = await say('400 Elm Street');
check(/^Is there an apartment or unit number\?/.test(r) && values().city === 'East Los Angeles', `Google's city, one of the ZIP code's names, fills it [${r}] ${JSON.stringify(values())}`);
r = await say('none');
check(/400 Elm Street, East Los Angeles, CA 90023\./.test(r), `the read-back says it [${r}]`);
// Google names a city the ZIP code does not list, or cannot be asked: the list, strictly.
await begin();
await say('90023');
r = await say('500 Ash Street');
check(/^Which city is it: Commerce, East Los Angeles, Los Angeles or Vernon\?/.test(r), `a city not on the list: the list is asked [${r}]`);
await begin();
await say('90023');
r = await say('300 Pine Street');
check(/^Which city is it: Commerce, East Los Angeles, Los Angeles or Vernon\?/.test(r), `no answer from Google: the list is asked [${r}]`);
r = await say('Fine.');
check(/^Which city is it: Commerce, East Los Angeles, Los Angeles or Vernon\?/.test(r) && values().city === undefined, `other text is refused and the list asked again [${r}] ${JSON.stringify(values())}`);
r = await say('Los Ángeles');
check(/^Is there an apartment or unit number\?/.test(r) && values().city === 'Los Angeles', `an accented listed name is that name [${r}]`);
await begin();
await say('90023'); await say('300 Pine Street');
r = await say('Vernon.');
check(values().city === 'Vernon', `edge punctuation is not part of the name [${r}] ${JSON.stringify(values())}`);
await begin();
await say('90023'); await say('300 Pine Street');
let asked = 0;
for (let i = 0; i < 8; i++) { r = await say('300 Pine Street'); if (/^Which city is it/.test(r)) asked++; }
check(asked <= 3 && session.cargo.gaveUp === true && values().city === undefined, `a street said at the city question does not loop: the list asked ${asked} of 8 times, then the form gives up [${r}]`);

// 2. Every address is asked its unit (Google cannot tell a house: a real Apt 1 came back complete); read back as Google has it.
await begin();
await say('91352');
r = await say('100 Main Street');
check(/Is there an apartment or unit number\? Type the number, or NONE\.$/.test(r), `a complete address still asks the unit [${r}]`);
check(lines[0] === '100 Main Street, Los Angeles, CA 91352', `one check of the whole line [${JSON.stringify(lines)}]`);
r = await say('none');
check(READBACK.test(r) && /100 Main Street, Los Angeles, CA 91352\./.test(r), `NONE completes it [${r}]`);
await say('yes');
check(session.cargo.address?.verified === true && session.cargo.address?.address_verified === true, `stored as verified by Google [${JSON.stringify(session.cargo.address)}]`);

// 2b. A unit said with the street ("# 2", "Apt 2", "#2", "apartamento 2") is taken: the street's one check carries it
// (prod 1.104.0: "2928 E Roeser Rd # 2 Phoenix Az 85040" was asked "This building has apartments").
for (const [language, said] of [['en', '200 Oak Street # 12'], ['en', '200 Oak Street Apt 12'], ['en', '200 Oak Street #12'], ['es', '200 Oak Street apartamento 12']]) {
  await begin(language);
  await say('91352');
  r = await say(said);
  check(values().unit === '12' && /200 Oak Street Apt 12, Los Angeles, CA 91352\./.test(r) && !r.includes(BUILDING) && !r.includes(BUILDING_ES), `${language} "${said}": the unit is taken, read back [${r}] ${JSON.stringify(values())}`);
  check(lines.length === 1 && lines[0] === '200 Oak Street Apt 12, Los Angeles, CA 91352', `${language} "${said}": one check, with the unit [${JSON.stringify(lines)}]`);
  // the read-back says the unit, so it is not acknowledged first (unit field silent: true; owner 2026-12-05)
  check(!/your apartment or unit|su apartamento o unidad/.test(r), `${language} "${said}": no acknowledgement before the read-back [${r}]`);
}
await say('sí');
check(session.cargo.address?.unit_verified === true, `its unit verified [${JSON.stringify(session.cargo.address)}]`);
// a unit given before the street goes into the street's check too
await begin();
await say('91352'); await say('apartment 12');
r = await say('200 Oak Street');
check(/200 Oak Street Apt 12, Los Angeles, CA 91352\./.test(r) && JSON.stringify(lines) === JSON.stringify(['200 Oak Street Apt 12, Los Angeles, CA 91352']), `a unit before the street: one check with it [${r}] ${JSON.stringify(lines)}`);
// Google cannot confirm the unit said with the street: asked once more, then kept as given
await begin();
await say('91352');
r = await say('200 Oak Street Apt 7');
check(/I could not confirm apartment 7 at that address\. Is there an apartment or unit number\?/.test(r), `an unconfirmed unit with the street is asked once more [${r}]`);
r = await say('7');
check(READBACK.test(r) && /200 Oak Street Apt 7, /.test(r) && lines.length === 1, `then kept as given, no second check [${r}] ${JSON.stringify(lines)}`);
// the street asked again with no city to name: no bare acknowledgement
await begin();
await say('90023');
r = await say('Fine');
check(r === 'Please give the street number and street name. What is the street address?', `the street re-ask names no city and says no bare "Got it." [${r}]`);
await begin('es');
await say('90023');
r = await say('Fine');
check(r === 'Indique el número y nombre de la calle. ¿Cuál es la dirección?', `es: the same [${r}]`);
await begin();
await say('91352');
r = await say('Fine');
check(/^Please give the street number and street name\. Got it, Los Angeles, CA\. What is the street address\?$/.test(r), `a city to name keeps "Got it, City, ST." [${r}]`);

// 3. A building without a unit asks it; NONE to that question still declines.
for (const [language, question, none] of [['en', BUILDING, 'none'], ['es', BUILDING_ES, 'ninguno']]) {
  await begin(language);
  await say('91352');
  r = await say('200 Oak Street');
  check(r.endsWith(question), `${language}: a building asks its apartment [${r}]`);
  r = await say(none);
  check(/200 Oak Street, Los Angeles, CA 91352\./.test(r), `${language}: NONE at the building's question declines [${r}]`);
}
await begin();
await say('91352'); await say('200 Oak Street');
r = await say('12');
check(READBACK.test(r) && /200 Oak Street Apt 12, Los Angeles, CA 91352\./.test(r) && lines.at(-1) === '200 Oak Street Apt 12, Los Angeles, CA 91352', `a unit is checked with the address [${r}] ${JSON.stringify(lines)}`);
await say('yes');
check(session.cargo.address?.unit_verified === true, `its unit verified [${JSON.stringify(session.cargo.address)}]`);

// 4. A unit answer holds a unit number or letter; a sentence or a word is not read as one and goes to the reply ranker (owner
// 2026-12-18; this file's ranker answers "answers", so the question is asked again).
await begin('es');
await say('91352'); await say('200 Oak Street');
r = await say('Ok. ¿Te hablaré latina?');
// check(/^Eso no parece un número de apartamento\. Este edificio tiene apartamentos\./.test(r) && values().unit === undefined, `a sentence is not a unit [${r}] ${JSON.stringify(values())}`); // until 2026-12-18
check(/no le entendí\. Este edificio tiene apartamentos\./.test(r) && values().unit === undefined, `a sentence is not a unit [${r}] ${JSON.stringify(values())}`);
r = await say('es');
// check(/^Eso no parece un número de apartamento\./.test(r) && values().unit === undefined, `nor a word [${r}]`); // until 2026-12-18
check(/no le entendí\. Este edificio tiene apartamentos\./.test(r) && values().unit === undefined, `nor a word [${r}]`);
r = await say('Apt B');
check(/200 Oak Street Apt B, Los Angeles, CA 91352\./.test(r), `"Apt B" is unit B [${r}]`);
for (const said of ['3036 E', 'B', '12', '4', 'F108', 'No. 5']) check(unitPrecheck({}, said).ok === true, `"${said}" is a unit`);
for (const said of ['Ok. ¿Te hablaré latina?', 'es', 'Ok', 'sala', 'Ninguno', 'I live in 4 with my mom']) check(unitPrecheck({}, said).ok === false, `"${said}" is not a unit`);

// 5. A unit Google leaves unconfirmed is asked once more, then kept as given.
await begin();
await say('91352'); await say('200 Oak Street');
r = await say('7');
check(/^I could not confirm apartment 7 at that address\. This building has apartments\./.test(r) && values().unit === undefined, `an unconfirmed unit is asked once more [${r}]`);
r = await say('7');
check(/200 Oak Street Apt 7, Los Angeles, CA 91352\./.test(r), `then kept as given [${r}]`);

// 6. Google replaced the street: confirmed first.
await begin();
await say('92570');
r = await say('501 Reading Way');
check(/^Did you mean 501 Read Street\? Type YES, or type NO\.$/.test(r) && values().street === undefined, `a replaced street is confirmed before it is taken [${r}]`);
await say('yes');
r = await say('none');
check(/501 Read Street, Perris, CA 92570\./.test(r), `YES takes Google's street [${r}]`);
await say('yes');
check(session.cargo.address?.street === '501 Read Street' && session.cargo.address?.said === '501 Reading Way' && session.cargo.address?.verified === false, `the caller's words kept beside it; a street number Google could not place is not verified [${JSON.stringify(session.cargo.address)}]`);
await begin('es', true);
await say('92570');
r = await say('501 Reading Way');
check(/^¿Quiso decir 501 Read Street\? Presione 1 o diga SÍ/.test(r), `es call: the same question [${r}]`);
r = await say('no');
check(/¿Cuál es la dirección\?$/.test(r) && values().street === undefined, `NO asks the street again [${r}]`);
r = await say('501 Reading Way');
check(!/Quiso decir/.test(r) && values().street === '501 Reading Way', `asked once: the caller's words are kept [${r}] ${JSON.stringify(values())}`);
await say('ninguno'); await say('sí');
check(session.cargo.address?.street === '501 Reading Way' && session.cargo.address?.verified === false, `and stored NOT verified [${JSON.stringify(session.cargo.address)}]`);

// 7. Google replaced the city the caller chose (on a card, where the city is drawn).
await begin();
await say('89122');
r = await submit({city: 'Whitney', street: '5600 Boulder Highway', unit: ''}, ['unit']);
check(/^That ZIP code is in Las Vegas\. Is that right\? Type YES, or type NO\.$/.test(r), `a replaced city is confirmed [${r}]`);
r = await say('yes');
check(/5600 Boulder Highway, Las Vegas, NV 89122\./.test(r), `YES takes Google's city [${r}]`);

// 8. Google could not be asked: exactly as before (the unit question is asked).
await begin();
await say('91352');
failing = true;
r = await say('100 Main Street');
check(/Is there an apartment or unit number\? Type the number, or NONE\.$/.test(r), `a failed check asks the unit as before [${r}]`);
r = await say('none');
check(/100 Main Street, Los Angeles, CA 91352\./.test(r), `and reads back the caller's address [${r}]`);
warnings.length = 0;

// 9. On a card the unit is drawn from the start and optional; a building left blank comes back asking it.
await begin();
check(!!projectForm(session)?.fields.find(f => f.name === 'unit'), 'the card draws the unit');
r = await submit({zip: '91352', street: '200 Oak Street', unit: ''}, ['unit']);
let unit = projectForm(session)?.fields.find(f => f.name === 'unit');
check(r === BUILDING && unit?.current === true, `a building left blank: the card comes back with the unit [${r}] ${JSON.stringify(unit)}`);
r = await submit({zip: '91352', street: '200 Oak Street', unit: '12'});
check(/200 Oak Street Apt 12, Los Angeles, CA 91352\./.test(r), `and takes the unit [${r}]`);
await begin();
r = await submit({zip: '91352', street: '200 Oak Street', unit: ''}, ['unit']);
r = await submit({zip: '91352', street: '200 Oak Street', unit: ''}, ['unit']);
check(/200 Oak Street, Los Angeles, CA 91352\./.test(r), `left blank twice, there is none [${r}]`);
await begin();
r = await submit({zip: '91352', street: '100 Main Street', unit: ''}, ['unit']);
check(READBACK.test(r) && /100 Main Street, Los Angeles, CA 91352\./.test(r), `a building Google does not flag completes with the unit blank [${r}]`);

// 7. A numbered street with its ordinal: Google's correction is offered, and a caller who says one is not refused
// (prod 2026-12-13 CA04f089: "2715 122nd Drive" failed the house-number check three times and the caller was transferred).
await begin('es', true);
await say('92570');
r = await say('27 15 al norte de la 122 Drive');
check(/¿Quiso decir 2715 122nd Drive\?/.test(r) && values().street === undefined, `Google's ordinal street is offered, not refused [${r}]`);
await say('sí');
check(values().street === '2715 122nd Drive', `YES takes it [${JSON.stringify(values())}]`);
await begin();
await say('92570');
r = await say('350 5th Avenue');
check(!/street number and street name/.test(r) && values().street === '350 5th Avenue', `an ordinal street said by the caller is taken [${r}] ${JSON.stringify(values())}`);

// 8. A ZIP code corrected while the street waits for its confirmation: the street is checked again in the new ZIP code,
// never confirmed as checked in the old one (prod 2026-12-13 CA746c1e: "90 6 80" at "No pude confirmar …" asked the same
// question again, and YES would have taken the street with the city of the old ZIP code).
await begin('es', true);
await say('49797');
r = await say('8091 Skye Salman Avenue');
check(/No pude confirmar 8091 Skye Salman Avenue/.test(r), `the street Google cannot place is asked [${r}]`);
r = await say('es? ¿90 6 80?');
check(values().zip === '90680' && lines.some(l => /Stanton, CA 90680$/.test(l)), `the new ZIP code is taken and the street checked in it [${r}] ${JSON.stringify(lines)}`);
await say('sí');
check(values().street === '8091 Skye Salman Avenue' && values().city === 'Stanton' && values().zip === '90680', `YES takes the street in the new ZIP code [${JSON.stringify(values())}]`);
stantonFound = true;
await begin('es', true);
await say('49797');
await say('8091 Skye Salman Avenue');
r = await say('90680');
check(!/No pude confirmar/.test(r) && values().zip === '90680' && values().city !== 'Waters', `a street the new ZIP code finds is not asked about as before [${r}] ${JSON.stringify(values())}`);
stantonFound = false;

// The whole address carried in at activation, and Google proposes a change: the street is geocoded and checked once, and its
// proposal is asked (owner 2026-12-18; prod 2026-12-17 66c0b5c0: the pending street was re-validated every pass, 20 calls each
// until the rate limit). A null unit is the answer "none": no unit validator runs and no unit message is said.
{
  const owner = defineForm({id: 'address-owner', name: 'AddressOwner', description: 'Collect an address.', contract: {summary: 'Owned address input'}, parameters: [{name: 'address', type: 'object', description: 'The address'}], inputs: [{name: 'address', form: 'collect-geocoded-address'}]});
  const calls = {'geocode-street': 0, 'validate-address': 0};
  const seeded = new WorkflowEngine({info(){}, debug(){}, error(){}, warn: m => warnings.push(String(m))}, ai, linkFormSchemas([...FLOWS, GIVE_UP, owner]), tools,
    {...STANDARD_FUNCTIONS, 'geocode-zip': async a => ZIP[(String((a && a.components) || a).match(/\d{5}/) || [])[0]] || null, 'geocode-street': async () => (calls['geocode-street']++, null), 'validate-address': async a => (calls['validate-address']++, validate(a))}, {}, false, 'en');
  seeded.disableCommands();
  let s = seeded.initSession('test', crypto.randomUUID(), 'en'); s.cargo.voice = false; failing = false;
  s = await seeded.updateActivity({role: 'user', content: 'change my address', start: {flow: 'address-owner', arguments: {address: {street: '501 Reading Way', zip: '92570', city: 'Perris', unit: null}}}}, s);
  r = flat(s.response);
  check(/^Did you mean 501 Read Street\? Type YES, or type NO\.$/.test(r), `the seeded street's proposal is asked [${r}]`);
  check(calls['geocode-street'] === 1 && calls['validate-address'] === 1, `one geocode and one validation [${JSON.stringify(calls)}]`);
  const state = Object.values(s.cargo.forms).find(f => f.definition === 'collect-geocoded-address');
  check(Object.hasOwn(state.values, 'unit') && state.values.unit === null && !state.pending?.street, `unit none, the street no longer pending [${JSON.stringify(state.values)}]`);
  s = await seeded.updateActivity({role: 'user', content: 'yes'}, s);
  r = flat(s.response);
  check(/^Your new address is 501 Read Street, Perris, CA 92570\. Is that correct\?/.test(r) && calls['validate-address'] === 1, `YES reads back Google's street, no unit question [${r}] ${JSON.stringify(calls)}`);
}

assert.deepEqual(warnings, []); checks++;
console.log(`Address validation: all ${checks} checks passed`);
