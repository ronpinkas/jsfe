// Every matcher is a tight lexical parser, else the reply ranker with all its options and argument extraction (owner 2026-12-17).
// ask-choice's ranked fallback passes a choice's declared parameters to the ranker and returns what it extracted
// (cargo.rankedArguments); each question reads an argument only from the caller's own words. Covered here: SendCopy's offer
// ("Sí, por correo" is not asked the medium again), its medium question (exact words; a sentence is the ranker's) and the address
// read-back's "Which part is wrong?" (exact parts; "the street is 200 Oak Street" is not asked the street again). No network.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

let checks = 0;
const check = async (name, fn) => { await fn(); checks++; console.log('PASS', name); };
const quiet = {debug(){}, info(){}, warn(){}, error(){}};
// The stand-in ranker: rank.pick(options) names the option it picks (none: 'answers'); rank.args is what extraction returns.
const rank = {pick: null, args: null, seen: []};
const ai = async (s, u, schema, r) => {
   if (r?.task === 'rank_reply') { rank.seen.push(r.input); const o = rank.pick ? (r.options || []).find(rank.pick) : null; return JSON.stringify({option: o || 'answers'}); }
   if (r?.task === 'extract_parameters') return JSON.stringify({parameters: rank.args || {}});
   return JSON.stringify({flowName: 'None', parameters: {}});
};
const reset = () => { rank.pick = null; rank.args = null; rank.seen = []; };

// ── SendCopy ───────────────────────────────────────────────────────────────────────────────────────────────────────
const workers = [
   {id: 'send-text', name: 'SendText', steps: [{id: 'st', type: 'SET', variable: 'noop', value: '(cargo.textSent = true, true)'}]},
   {id: 'send-email-message', name: 'SendEmailMessage', steps: [{id: 'se', type: 'SET', variable: 'noop', value: '(cargo.emailSent = true, true)'}]},
].map((f) => ({version: '1', description: f.name, scope: 'isolated', ...f}));
function sendCopy(language = 'en') {
   const engine = new WorkflowEngine(quiet, ai, linkFormSchemas([...FLOWS, ...workers]), [], STANDARD_FUNCTIONS, {}, false, language);
   engine.disableCommands();
   let session = engine.initSession('test', crypto.randomUUID(), language);
   Object.assign(session.cargo, {voice: false, twilioNumber: '+12135551000', callerId: '+13105551234', chatTurns: [{n: 1, role: 'user', text: 'balance?'}, {n: 2, role: 'assistant', text: 'Your balance is $10.'}]});
   return {async say(content, start) { session = JSON.parse(JSON.stringify(await engine.updateActivity({role: 'user', content, ...(start ? {start} : {})}, JSON.parse(JSON.stringify(session))))); return String(session.response || ''); }};
}
const MEDIUM = /by text or by email|por mensaje de texto o por correo/;
await check('SendCopy offer: a YES that says how to send it is not asked the medium again (ranker + extraction)', async () => {
   for (const [language, said, words] of [['en', 'Yes, by email please', 'by email'], ['es', 'Sí, por correo', 'por correo'],
      ['en', 'No email, please send a text message', 'text message'],
      ['es', 'No tengo correo, mándeme un mensaje de texto', 'mensaje de texto']]) {
      reset();
      const t = sendCopy(language);
      assert.match(await t.say('send me that', {flow: 'SendCopy', arguments: {}}), /last answer|última respuesta/);
      rank.pick = (o) => /yes/.test(o); rank.args = {medium: words};
      const r = await t.say(said);
      assert.equal(rank.seen.length, 1, 'the ranker read it');
      assert.doesNotMatch(r, MEDIUM, r);
      assert.match(r, words.includes('text') ? /phone|teléfono/i : /email|correo/i, r);
   }
});
await check('SendCopy offer: a complete refusal stays lexical', async () => {
   for (const reply of ['No', 'No gracias', 'No thanks', '2']) {
      reset();
      const t = sendCopy('en');
      await t.say('send me that', {flow: 'SendCopy', arguments: {}});
      assert.match(await t.say(reply), /Tell me what/);
      assert.equal(rank.seen.length, 0);
   }
});

await check('SendCopy offer: an extracted medium that is no medium is not taken; a whole YES is lexical and asks the medium', async () => {
   reset();
   let t = sendCopy();
   await t.say('send me that', {flow: 'SendCopy', arguments: {}});
   rank.pick = (o) => /yes/.test(o); rank.args = {medium: 'by fax'};
   assert.match(await t.say('Yes, send it over please'), MEDIUM);
   reset();
   t = sendCopy();
   await t.say('send me that', {flow: 'SendCopy', arguments: {}});
   assert.match(await t.say('yes'), MEDIUM);
   assert.equal(rank.seen.length, 0, 'lexical: no ranker');
});
await check('SendCopy medium: the words are exact; a sentence goes to the ranker', async () => {
   reset();
   let t = sendCopy();
   await t.say('send me that', {flow: 'SendCopy', arguments: {}});
   await t.say('yes');
   rank.pick = (o) => /text/.test(o) && !/email/.test(o);
   const r = await t.say("I don't have email");
   assert.equal(rank.seen.length, 1, 'the ranker read it');
   assert.doesNotMatch(r, MEDIUM, r);
   reset();
   t = sendCopy();
   await t.say('send me that', {flow: 'SendCopy', arguments: {}});
   await t.say('yes');
   assert.doesNotMatch(await t.say('Text.'), MEDIUM);
   assert.equal(rank.seen.length, 0, 'lexical: no ranker');
});

// ── Address read-back: which part is wrong ───────────────────────────────────────────────────────────────────────────
const geoTools = ['geocode-zip', 'geocode-street', 'validate-address'].map((id) => ({id, name: id, description: 'Synthetic geocoder', parameters: {type: 'object', properties: {components: {type: 'string'}, address: {type: 'string'}}}, implementation: {type: 'local', function: id, retries: 0}}));
function address() {
   const engine = new WorkflowEngine(quiet, ai, linkFormSchemas(FLOWS), geoTools, {...STANDARD_FUNCTIONS, 'validate-address': async () => ({status: 'not_found'}), 'geocode-zip': async () => null, 'geocode-street': async () => null}, {}, false, 'en');
   engine.disableCommands();
   let session = engine.initSession('test', crypto.randomUUID(), 'en');
   session.cargo.voice = false;
   const t = {get session() { return session; }, async say(content, start) { session = JSON.parse(JSON.stringify(await engine.updateActivity({role: 'user', content, ...(start ? {start: {flow: 'collect-geocoded-address'}} : {})}, JSON.parse(JSON.stringify(session))))); return String(session.response || ''); }};
   return t;
}
const atPart = async () => {
   const t = address();
   await t.say('start', true); await t.say('90001'); await t.say('Los Angeles CA'); await t.say('100 Main Street');
   assert.match(await t.say('NONE'), /100 Main/);
   assert.deepEqual(rank.seen, ['Los Angeles CA'], 'set-up: only the city and state, which nothing confirms, were judged (gate)');
   assert.match(await t.say('wrong'), /Which part is wrong/);
   rank.seen = [];
   return t;
};
const street = (t) => Object.values(t.session.cargo.forms).map((s) => s.values && s.values.street).find(Boolean);
await check('which part: a correction in the reply is read by the ranker with its value, and not asked again', async () => {
   reset();
   const t = await atPart();
   rank.pick = (o) => /street/i.test(o); rank.args = {street: '200 Oak Street'};
   const r = await t.say('The street is 200 Oak Street');
   assert.equal(rank.seen.length, 1, 'the ranker read it');
   assert.doesNotMatch(r, /street address\?/i, r);
   assert.equal(street(t), '200 Oak Street', JSON.stringify(t.session.cargo.forms));
});
await check('which part: no value extracted, the part is asked', async () => {
   reset();
   const t = await atPart();
   rank.pick = (o) => /street/i.test(o); rank.args = null;
   assert.match(await t.say('The street is wrong'), /street address\?/i);
});
await check('which part: a part word inside a sentence no longer picks it; a whole part word does, without the ranker', async () => {
   reset();
   let t = await atPart();
   rank.pick = (o) => /everything|all/i.test(o);
   assert.match(await t.say('Everything is wrong except the city'), /5-digit zip/);
   assert.equal(rank.seen.length, 1, 'the ranker read it');
   reset();
   t = await atPart();
   assert.match(await t.say('Street.'), /street/i);
   assert.equal(rank.seen.length, 0, 'lexical: no ranker');
});
console.log(`Ranked choice arguments: all ${checks} checks passed`);
