// An answer no reader matched reaches the reply ranker whenever it is not empty (owner 2026-11-28; Guru Ops 11-27: "479." at a
// product list and "Text for the links." at SendCopy's text-or-email question were asked again unread). ask-choice's `rank`:
// insist offers only the declared choices and never DISPATCHes; open also offers a person and lets a new request leave.
// SendCopy takes an email address or a phone number as an answer at text-or-email and at its read-back. No network calls.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, validateReplyGates, linkFormSchemas, formFlow} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

let checks = 0;
const check = async (name, fn) => { await fn(); checks++; console.log('PASS', name); };
const quiet = {debug(){}, info(){}, warn(){}, error(){}};
const sent = [];
const workers = [
   {id: 'send-text', name: 'SendText', steps: [{id: 'st', type: 'SET', variable: 'noop', value: "(cargo.textSent = true, recordSent('text', cargo.textTo, message))"}]},
   {id: 'send-email-message', name: 'SendEmailMessage', steps: [{id: 'se', type: 'SET', variable: 'noop', value: "(cargo.emailSent = true, recordSent('email', to, message))"}]},
].map((f) => ({version: '1', description: f.name, scope: 'isolated', ...f}));

// rank(input, offered) -> the option the stub ranker returns; every call is recorded
function engineFor(rank, {cargo = {}, flows = [], language = 'en'} = {}) {
   const calls = [];
   const ai = async (s, u, schema, r) => {
      if (r?.task === 'rank_reply') { calls.push({task: 'rank_reply', input: r.input, options: r.options}); const o = rank(r.input, r.options, r.choices); assert.ok(r.options.includes(o), `stub picked an unoffered ${o}`); return JSON.stringify({option: o}); }
      if (r?.task === 'extract_parameters') return JSON.stringify({parameters: {}});
      calls.push({task: r?.task || 'detect_flow', input: r?.input}); return '{"flowName":"None","parameters":{}}';
   };
   const functions = {...STANDARD_FUNCTIONS, recordSent: (medium, to, message) => { sent.push({medium, to, message}); return true; }};
   const engine = new WorkflowEngine(quiet, ai, linkFormSchemas([...FLOWS, ...workers, ...flows]), [], functions, {}, false, language);
   engine.disableCommands();
   let session = engine.initSession('test', crypto.randomUUID(), language);
   Object.assign(session.cargo, {chatTurns: [{n: 1, role: 'user', text: 'balance?'}, {n: 2, role: 'assistant', text: 'Your balance is $10.'}]}, cargo);
   return {calls, async say(content, start) { session = JSON.parse(JSON.stringify(await engine.updateActivity({role: 'user', content, ...(start ? {start} : {})}, JSON.parse(JSON.stringify(session))))); return String(session.response || ''); }, get session() { return session; }};
}
const WEB = {voice: false, twilioNumber: '+12135551000', callerId: '+13105551234'};
const askMedium = {flow: 'SendCopy', arguments: {item: 'reply-2'}};

await check('text-or-email: a typed email address is the answer and where it goes (read back, sent on YES)', async () => {
   sent.length = 0;
   const t = engineFor(() => 'answers', {cargo: WEB});
   assert.match(await t.say('send me that', askMedium), /text or by email/);
   assert.match(await t.say('bob@example.com.'), /Should I send it to bob@example\.com\?/);
   assert.deepEqual(t.calls, [], 'read by its shape, no model');
   await t.say('yes');
   assert.deepEqual(sent.map((x) => [x.medium, x.to]), [['email', 'bob@example.com']]);
});

await check('text-or-email: a typed phone number is the answer and where it goes', async () => {
   sent.length = 0;
   const t = engineFor(() => 'answers', {cargo: WEB});
   await t.say('send me that', askMedium);
   assert.match(await t.say('213 555 0147'), /Should I send it to \(213\) 555-0147\?/);
   await t.say('yes');
   assert.deepEqual(sent.map((x) => [x.medium, x.to]), [['text', '2135550147']]);
});

await check('text-or-email (insist): "to my phone please" reaches the ranker, offered only text and email', async () => {
   sent.length = 0;
   const t = engineFor((input) => /phone/i.test(input) ? 'choice:text' : 'answers', {cargo: WEB});
   await t.say('send me that', askMedium);
   assert.match(await t.say('to my phone please'), /^What phone number should I text it to\?/, 'text taken (no number on file on the web)');
   assert.deepEqual(t.calls.map((c) => c.task), ['rank_reply']);
   assert.deepEqual(t.calls[0].options.filter((o) => o.startsWith('choice:')), ['choice:text', 'choice:email'], 'no person, no other choice');
});

await check('text-or-email (insist): noise is ranked, asked again, and after a second miss nothing is sent and no flow is detected', async () => {
   sent.length = 0;
   const t = engineFor((input, options) => options.includes('new_request') && /pay/.test(input) ? 'new_request' : 'answers', {cargo: WEB});
   await t.say('send me that', askMedium);
   assert.match(await t.say('¿Aló?'), /didn't catch that.*text or by email/);
   assert.match(await t.say('I want to pay'), /^Okay, I didn't send it\./, 'a new request is not taken at an insisting question');
   assert.ok(t.calls.every((c) => c.task === 'rank_reply'), JSON.stringify(t.calls));
   assert.deepEqual(sent, []);
});

await check('no_closing: a calling flow that continues the conversation gets no closing question, also after a correction', async () => {
   sent.length = 0;
   const t = engineFor(() => 'answers', {cargo: WEB});
   await t.say('email it to bob', {flow: 'SendCopy', arguments: {item: 'reply-2', medium: 'email', destination: 'bob@example.com', no_closing: true}});
   await t.say('no, it is rob@example.com');
   const r = await t.say('yes');
   assert.equal(r, 'Done. I emailed it to rob@example.com.');
   const t2 = engineFor(() => 'answers', {cargo: WEB});
   await t2.say('email it to bob', {flow: 'SendCopy', arguments: {item: 'reply-2', medium: 'email', destination: 'bob@example.com'}});
   assert.match(await t2.say('yes'), /Done\. I emailed it to bob@example\.com\. Is there anything else I can help you with\?$/, 'without it, as before');
});

await check('read-back (insist, firm): YES is never offered to the ranker; a corrected email is read back in its turn', async () => {
   sent.length = 0;
   const t = engineFor(() => 'answers', {cargo: WEB});
   assert.match(await t.say('email it to bob', {flow: 'SendCopy', arguments: {item: 'reply-2', medium: 'email', destination: 'bob@example.com'}}), /Should I send it to bob@example\.com\?/);
   await t.say('sure thing pal');
   assert.ok(!t.calls[0].options.includes('choice:yes'), JSON.stringify(t.calls[0].options));
   assert.ok(t.calls[0].options.includes('choice:no'));
   const t2 = engineFor(() => 'answers', {cargo: WEB});
   await t2.say('email it to bob', {flow: 'SendCopy', arguments: {item: 'reply-2', medium: 'email', destination: 'bob@example.com'}});
   assert.match(await t2.say('no, it is rob@example.com'), /Should I send it to rob@example\.com\?/);
   assert.deepEqual(sent, [], 'nothing sent before YES');
   await t2.say('yes');
   assert.deepEqual(sent.map((x) => [x.medium, x.to]), [['email', 'rob@example.com']]);
});

await check('send and transfer decisions use their own meanings and retain firm consent', async () => {
   const line = {name: 'delivery', name_es: 'entregas', phone: '8005550123', available: true};
   const parent = {id: 'offer-transfer', name: 'OfferTransfer', version: '1', description: 'offer',
      steps: [{id: 'offer', type: 'FLOW', value: 'transfer-to-line', callType: 'call', parameters: {line: 'delivery'}}]};
   for (const language of ['en', 'es']) {
      for (const [start, keys] of [
         [{flow: 'SendCopy', arguments: {}}, ['yes','no']],
         [askMedium, ['text','email']],
         [{flow: 'SendCopy', arguments: {item: 'reply-2', medium: 'email', destination: 'bob@example.com'}}, ['no']],
         [{flow: 'OfferTransfer'}, ['yes','no']],
      ]) {
         sent.length = 0;
         const transfer = start.flow === 'OfferTransfer';
         const target = FLOWS.find(f => f.id === (transfer ? 'transfer-to-line' : 'send-copy'));
         const menus = target.steps.map(s => s.branches ? Object.values(s.branches)[0] : s)
            .filter(s => s.value === 'ask-choice').map(s => s.parameters);
         const menu = menus.find(m => m.firm ? keys.length === 1 : keys.length === 2 && m.choices[0].key === keys[0]);
         assert.equal(menu.rank_descriptions, true);
         validateReplyGates([target]);
         const seen = [];
         const t = engineFor((input, options, choices) => { seen.push(choices); return 'answers'; },
            {language, cargo: transfer ? {voice:true, transferLines:{delivery:line}} : WEB, flows:[parent]});
         await t.say('start', start);
         await t.say('one moment');
         await t.say('just a moment');
         assert.equal(seen.length, 2);
         for (const choices of seen) {
            assert.deepEqual(choices.map(c => c.key), keys);
            for (const c of choices) {
               const declared = menu.choices.find(d => d.key === c.key);
               assert.ok(declared.description);
               assert.equal(c.label, declared.description);
               assert.deepEqual(c.parameters, declared.parameters);
            }
         }
         assert.equal(t.session.cargo.transferTo, undefined);
         assert.deepEqual(sent, []);
      }
   }
});

await check('direct menus use reviewed descriptions on both attempts only when enabled', async () => {
   for (const enabled of [false, true]) {
      const choice = {key: 'copy', label: 'Copy', phrases: ['copy'], description: 'requests a copy of the document'};
      const ask = {id: 'ask', type: 'FLOW', value: 'ask-choice', callType: 'call', parameters: {
         question: 'Would you like a copy?', rank: 'insist', rank_descriptions: enabled, choices: [choice]
      }};
      const probe = {id: 'probe', name: 'Probe', version: '1', description: 'probe', steps: [ask, {id: 'said', type: 'SAY', value: 'PICKED {{cargo.choice}}'}]};
      const labels = [];
      const t = engineFor((input, options, choices) => {
         labels.push(choices.find(c => c.key === 'copy').label);
         return labels.length === 1 ? 'answers' : 'choice:copy';
      }, {flows: [probe]});
      await t.say('go', {flow: 'probe'});
      await t.say('what was that');
      assert.match(await t.say('send me that document'), /PICKED copy/);
      assert.deepEqual(labels, Array(2).fill(enabled ? choice.description : choice.label));
      delete choice.description;
      if (enabled) assert.throws(() => validateReplyGates([probe]), /copy needs a description/);
      else validateReplyGates([probe]);
   }
});

await check('ask-choice without rank is unchanged: a short miss is asked again with no model call', async () => {
   const probe = {id: 'probe', name: 'Probe', version: '1', description: 'probe', steps: [{id: 'ask', type: 'FLOW', value: 'ask-choice', callType: 'call', parameters: {question: 'Red or blue?', choices: [{key: 'red', phrases: ['red']}, {key: 'blue', phrases: ['blue']}]}}, {id: 'said', type: 'SAY', value: 'PICKED {{cargo.choice}}'}]};
   const t = engineFor(() => 'answers', {flows: [probe]});
   await t.say('go', {flow: 'probe'});
   assert.match(await t.say('479.'), /didn't catch that/);
   assert.deepEqual(t.calls, []);
});

// A form question: "479." used to be asked again unread (no letter); now the ranker picks the product it names.
const LIST = {name: 'pick', label: 'product', question: 'Which one? 1 the TV for $479, 2 the soundbar for $399.', question_es: '¿Cuál? 1 el TV de $479, 2 la barra de sonido de $399.',
   profile: {kind: 'choice', choices: [{key: 'tv', label: 'the TV for $479', words: ['tv'], exact: true}, {key: 'bar', label: 'the soundbar for $399', words: ['soundbar'], exact: true}]}};
const products = formFlow({id: 'products', name: 'Products', version: '1', inputs: [LIST], after: [{id: 'took', type: 'SAY', value: 'TOOK', value_es: 'TOMÉ'}]});
await check('form question: a price said alone reaches the ranker and picks the product', async () => {
   const t = engineFor((input, options) => input.startsWith('479') ? options.find((o) => /tv$/.test(o)) || 'answers' : 'answers', {flows: [products]});
   await t.say('begin', {flow: 'products'});
   const r = await t.say('479.');
   assert.deepEqual(t.calls.map((c) => c.task), ['rank_reply'], JSON.stringify(t.calls));
   assert.ok(t.calls[0].options.some((o) => /tv$/.test(o)), JSON.stringify(t.calls[0].options));
   assert.match(r, /^TOOK/, 'the pick filled the question and the form completed');
});

await check('form question: a wordless no-pick still costs a miss, never an attempt', async () => {
   const t = engineFor(() => 'answers', {flows: [products]});
   await t.say('begin', {flow: 'products'});
   const r = await t.say('.');
   assert.match(r, /didn't catch that/);
   const form = Object.values(t.session.cargo.forms).find((f) => f.specs?.some((s) => s.name === 'pick'));
   assert.equal(form.misses.pick, 1);
   assert.equal((form.attempts || {}).pick, undefined);
});

console.log(`choice rank fallback: ${checks} checks passed`);
