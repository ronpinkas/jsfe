// A named thing this conversation does not hold is never swapped for the latest reply (owner 2026-12-12; prod 12-11: "send me the
// receipt" for a past purchase was offered, then texted, the assistant's last answer). SendCopy names what it can send, the registered
// documents and the whole conversation, and ends unresolved. The confirmation names what was sent unless it is a reply. No network.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS, registerSendable} from '../dist/helpers/index.js';

let checks = 0;
const check = async (name, fn) => { await fn(); checks++; console.log('PASS', name); };
const quiet = {debug(){}, info(){}, warn(){}, error(){}};
const sent = [];
const workers = [
   {id: 'send-text', name: 'SendText', steps: [{id: 'st', type: 'SET', variable: 'noop', value: "(cargo.textSent = true, cargo.textTo4 = '1234', recordSent('text', message))"}]},
   {id: 'send-email-message', name: 'SendEmailMessage', steps: [{id: 'se', type: 'SET', variable: 'noop', value: "(cargo.emailSent = true, recordSent('email', message))"}]},
].map((f) => ({version: '1', description: f.name, scope: 'isolated', ...f}));
function engineFor({receipt = false, language = 'en'} = {}) {
   const ai = async (s, u, schema, r) => JSON.stringify(r?.task === 'rank_reply' ? {option: 'answers'} : r?.task === 'extract_parameters' ? {parameters: {}} : {flowName: 'None', parameters: {}});
   const functions = {...STANDARD_FUNCTIONS, recordSent: (medium, message) => { sent.push({medium, message}); return true; }};
   const engine = new WorkflowEngine(quiet, ai, linkFormSchemas([...FLOWS, ...workers]), [], functions, {}, false, language);
   engine.disableCommands();
   let session = engine.initSession('test', crypto.randomUUID(), language);
   Object.assign(session.cargo, {voice: false, twilioNumber: '+12135551000', callerId: '+13105551234', chatTurns: [{n: 1, role: 'user', text: 'balance?'}, {n: 2, role: 'assistant', text: 'Your balance is $10.'}]});
   if (receipt) registerSendable(session.cargo, {key: 'receipt-1', label: 'Your payment receipt', label_es: 'Su recibo de pago', content: 'Paid $10.00'});
   return {get cargo() { return session.cargo; }, async say(content, start) { session = JSON.parse(JSON.stringify(await engine.updateActivity({role: 'user', content, ...(start ? {start} : {})}, JSON.parse(JSON.stringify(session))))); return String(session.response || ''); }};
}
await check('a document the conversation does not hold is its own question on both executors, never an entry beside the replies', async () => {
   const {resolveEnumSources} = await import('../dist/helpers/enum-sources.js');
   const {buildParameterStage} = await import('../dist/host/index.js');
   const t = engineFor({receipt: true});
   t.cargo.chatTurns.push({n: 4, role: 'assistant', text: 'Before I submit it: a request about a copy of a document: receipt.'});
   const req = buildParameterStage('I need the receipt for my watch', [], resolveEnumSources(FLOWS.find(f => f.id === 'send-copy'), t.cargo));
   const item = req.flow.parameters.find(p => p.name === 'item'), missing = req.flow.parameters.find(p => p.name === 'unavailable');
   assert.deepEqual(item.enum, ['receipt-1', 'conversation', 'reply-2', 'reply-4']);
   assert.equal(missing.type, 'boolean');
   assert.ok(!missing.internal && req.systemOne.index.some(q => q.param === 'unavailable'));
   assert.ok(req.llm.system.includes('a reply that only mentions it is not it'));
});
await check('a receipt it does not hold: names what it can send, offers no reply, sends nothing (prod 12-11)', async () => {
   sent.length = 0;
   const t = engineFor();
   const r = await t.say('send me the receipt for my TV', {flow: 'SendCopy', arguments: {medium: 'text', unavailable: true}});
   assert.match(r, /^I can't send that from here\. I can send you the whole conversation\. Is there anything else/, r);
   assert.doesNotMatch(r, /last answer/);
   assert.deepEqual(sent, []);
});
await check('registered documents are named with the conversation, and never the replies one by one', async () => {
   const t = engineFor({receipt: true});
   const r = await t.say('send me my contract', {flow: 'SendCopy', arguments: {unavailable: true}});
   assert.match(r, /I can send you your payment receipt or the whole conversation\./, r);
   assert.doesNotMatch(r, /Reply 2/);
});
await check('Spanish', async () => {
   const t = engineFor({receipt: true, language: 'es'});
   const r = await t.say('mándeme mi contrato', {flow: 'SendCopy', arguments: {unavailable: true}});
   assert.match(r, /^No puedo enviarle eso desde aquí\. Puedo enviarle su recibo de pago o toda nuestra conversación\./, r);
});
await check('a picked item outranks unavailable: the receipt it holds is sent and named', async () => {
   sent.length = 0;
   const t = engineFor({receipt: true});
   await t.say('email me the receipt', {flow: 'SendCopy', arguments: {item: 'receipt-1', medium: 'email', destination: 'ana@example.com', unavailable: true}});
   const r = await t.say('yes');
   assert.match(r, /^Done\. I emailed your payment receipt to ana@example\.com\./, r);
   assert.deepEqual(sent.map((x) => x.message), ['Paid $10.00']);
});
await check('a reply picked beside unavailable is never sent as the document, in either language, with or without a request flow', async () => {
   for (const [language, receipt, unavailable, said] of [['en', false, true, /^I can't send that from here\. I can send you the whole conversation\./], ['en', true, 'true', /^I can't send that from here\. I can send you your payment receipt or the whole conversation\./], ['es', true, true, /^No puedo enviarle eso desde aquí\. Puedo enviarle su recibo de pago o toda nuestra conversación\./]]) {
      sent.length = 0;
      const t = engineFor({receipt, language});
      const r = await t.say('email me the receipt of my TV', {flow: 'SendCopy', arguments: {item: 'reply-2', medium: 'email', destination: 'ana@example.com', unavailable}});
      assert.match(r, said, r);
      assert.deepEqual(sent, []);
   }
});
await check('a reply picked with unavailable false or unset, and the whole conversation, are sent as before', async () => {
   for (const [item, extra, message] of [['reply-2', {unavailable: false}, /^Your balance is \$10\.$/], ['reply-2', {}, /^Your balance is \$10\.$/], ['conversation', {unavailable: true}, /Your balance is \$10\./]]) {
      sent.length = 0;
      const t = engineFor({receipt: true});
      await t.say('email me that', {flow: 'SendCopy', arguments: {item, medium: 'email', destination: 'ana@example.com', ...extra}});
      await t.say('yes');
      assert.equal(sent.length, 1, `${item} ${JSON.stringify(extra)}`);
      assert.match(sent[0].message, message);
   }
});
await check('a label opening with an acronym keeps its case in the confirmation', async () => {
   const t = engineFor();
   registerSendable(t.cargo, {key: 'pdf-1', label: 'PDF of your itinerary', content: 'Itinerary'});
   await t.say('email me the PDF', {flow: 'SendCopy', arguments: {item: 'pdf-1', medium: 'email', destination: 'ana@example.com'}});
   assert.match(await t.say('yes'), /^Done\. I emailed PDF of your itinerary to ana@example\.com\./);
});
await check('"email me that" still offers the latest answer, and its confirmation says "it"', async () => {
   sent.length = 0;
   const t = engineFor();
   assert.match(await t.say('email me that', {flow: 'SendCopy', arguments: {medium: 'email', destination: 'ana@example.com'}}), /Should I send you my last answer/);
   await t.say('yes');
   assert.match(await t.say('yes'), /^Done\. I emailed it to ana@example\.com\./);
});
console.log(`send-copy unavailable: ${checks} checks passed`);
