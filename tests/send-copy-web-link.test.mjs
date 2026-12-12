// SendCopy sends a link that continues the conversation on the web (owner 2026-11-26; prod CA4401413b 11-26 13:36: "Can you
// send me a link so I can continue this on my computer?" reached no flow). The link is a sendable off the web chat, made at
// send time by the host's get-web-chat-link tool; with nothing named it is texted to the caller, else emailed to the email
// on file; a named number or email is used as given.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS, sendables, registerSendable, WEB_LINK_KEY} from '../dist/helpers/index.js';

let checks = 0;
const check = async (name, fn) => { await fn(); checks++; console.log('PASS', name); };
const quiet = {debug(){}, info(){}, warn(){}, error(){}};
const LINK = 'https://shop.example/#iAIg-widget=tok';

await check('the link is offered off the web chat only, and its key is reserved', () => {
   const keys = (cargo) => sendables(cargo).map((item) => item.key);
   for (const cargo of [{voice: true}, {channel: 'voice'}, {channel: 'sms'}, {channel: 'whatsapp'}, {channel: 'email'}]) {
      assert.ok(keys(cargo).includes(WEB_LINK_KEY), JSON.stringify(cargo));
   }
   for (const cargo of [{channel: 'web'}, {}, {voice: false, channel: 'web'}]) {
      assert.ok(!keys(cargo).includes(WEB_LINK_KEY), JSON.stringify(cargo));
   }
   const item = sendables({voice: true}).find((i) => i.key === WEB_LINK_KEY);
   assert.equal(item.kind, 'web_link');
   assert.equal(item.content, undefined, 'made at send time, never stored');
   assert.throws(() => registerSendable({}, {key: WEB_LINK_KEY, label: 'x', content: 'y'}), /web-link/);
});

// Stand-ins for the system set's send workers, recording what was sent.
const sent = [];
const workers = [
   {id: 'send-text', name: 'SendText', steps: [{id: 'st', type: 'SET', variable: 'noop', value: "(cargo.textSent = true, true)"}, {id: 'st_rec', type: 'SET', variable: 'noop', value: "recordSent('text', cargo.textTo, message)"}]},
   {id: 'send-email-message', name: 'SendEmailMessage', steps: [{id: 'se', type: 'SET', variable: 'noop', value: "(cargo.emailSent = true, true)"}, {id: 'se_rec', type: 'SET', variable: 'noop', value: "recordSent('email', to, message)"}]},
].map((f) => ({version: '1', description: f.name, scope: 'isolated', ...f}));
const tools = [{id: 'get-web-chat-link', name: 'Get Web Chat Link', description: 'test link', parameters: {type: 'object', properties: {}}, implementation: {type: 'local', function: 'getWebChatLink', retries: 0}}];

async function run(cargo, args, link = LINK) {
   sent.length = 0;
   const functions = {...STANDARD_FUNCTIONS, getWebChatLink: async () => link, recordSent: (medium, to, message) => { sent.push({medium, to, message}); return true; }};
   const engine = new WorkflowEngine(quiet, async (s, u, sch, r) => r?.task === 'rank_reply' ? '{"option":"answers"}' : '{"flowName":"None"}', linkFormSchemas([...FLOWS, ...workers]), tools, functions, {}, false, 'en');
   engine.disableCommands();
   let session = engine.initSession('test', 'web-link', 'en');
   Object.assign(session.cargo, {chatTurns: [{n: 1, role: 'user', text: 'hi'}, {n: 2, role: 'assistant', text: 'Hello! How can I help?'}]}, cargo);
   session = await engine.updateActivity({role: 'user', content: 'can I continue this on my computer?', start: {flow: 'SendCopy', arguments: {item: WEB_LINK_KEY, ...args}}}, session);
   return String(session.response);
}

await check('nothing named, on a call with a line that texts: the link is texted to the caller', async () => {
   const r = await run({voice: true, twilioNumber: '+12135551000', callerId: '+13105551234'}, {});
   assert.deepEqual(sent, [{medium: 'text', to: '3105551234', message: `Continue our conversation on the web: ${LINK}`}], JSON.stringify(sent));
   assert.match(r, /^Done\. I texted a link to continue this conversation on the web to the number ending in/);
});

await check('nothing named, no line to text from: the link is emailed to the email on file', async () => {
   const r = await run({voice: true, otpVerified: true, otp_email: 'ana@example.com'}, {});
   assert.deepEqual(sent, [{medium: 'email', to: 'ana@example.com', message: `Continue our conversation on the web: ${LINK}`}], JSON.stringify(sent));
   assert.match(r, /^Done\. I emailed a link to continue this conversation on the web to ana@example\.com\./);
});

async function engineFor(cargo, language = 'en') {
   const functions = {...STANDARD_FUNCTIONS, getWebChatLink: async () => LINK, recordSent: (medium, to, message) => { sent.push({medium, to, message}); return true; }};
   const engine = new WorkflowEngine(quiet, async (s, u, sch, r) => r?.task === 'rank_reply' ? '{"option":"answers"}' : '{"flowName":"None"}', linkFormSchemas([...FLOWS, ...workers]), tools, functions, {}, false, language);
   engine.disableCommands();
   let session = engine.initSession('test', 'web-link-2', language);
   Object.assign(session.cargo, {chatTurns: [{n: 1, role: 'assistant', text: 'Hello'}]}, cargo);
   return {engine, session};
}
const CALLER = {voice: true, twilioNumber: '+12135551000', callerId: '+13105551234'};
await check('a target that is not the caller\'s is read back with the warning and sent only on YES', async () => {
   sent.length = 0;
   let {engine, session} = await engineFor(CALLER);
   session = await engine.updateActivity({role: 'user', content: 'text it to 213 555 0147', start: {flow: 'SendCopy', arguments: {item: WEB_LINK_KEY, destination: '(213) 555-0147'}}}, session);
   assert.match(String(session.response), /^This link opens our conversation, including any account details, for whoever has it\. Should I send it to \(213\) 555-0147\?/);
   assert.deepEqual(sent, [], 'nothing sent before YES');
   session = await engine.updateActivity({role: 'user', content: 'yes'}, session);
   assert.deepEqual(sent.map((x) => [x.medium, x.to]), [['text', '2135550147']]);
   sent.length = 0;
   ({engine, session} = await engineFor(CALLER));
   session = await engine.updateActivity({role: 'user', content: 'email it to bob', start: {flow: 'SendCopy', arguments: {item: WEB_LINK_KEY, medium: 'email', destination: 'bob@example.com'}}}, session);
   assert.match(String(session.response), /Should I send it to bob@example\.com\?/);
   session = await engine.updateActivity({role: 'user', content: 'no'}, session);
   assert.deepEqual(sent, [], 'NO: nothing sent');
   assert.match(String(session.response), /^Okay, I didn't send it\./);
});

await check('the caller\'s own phone, the verified cell and the email on file are sent without the question', async () => {
   await run(CALLER, {destination: '310-555-1234'});
   assert.deepEqual(sent.map((x) => x.to), ['3105551234']);
   await run({...CALLER, otp_cell_number: '8185550199'}, {destination: '818 555 0199'});
   assert.deepEqual(sent.map((x) => x.to), ['8185550199']);
   await run({...CALLER, otpVerified: true, otp_email: 'Ana@Example.com'}, {medium: 'email', destination: 'ana@example.com'});
   assert.deepEqual(sent.map((x) => [x.medium, x.to]), [['email', 'ana@example.com']]);
});

await check('every item to someone else is read back: a reply plainly, the conversation and a declared disclaimer with their warning', async () => {
   const ask = async (args, cargo = {}) => {
      sent.length = 0;
      let {engine, session} = await engineFor({...CALLER, chatTurns: [{n: 1, role: 'user', text: 'balance?'}, {n: 2, role: 'assistant', text: 'Your balance is $10.'}], ...cargo});
      session = await engine.updateActivity({role: 'user', content: 'send it', start: {flow: 'SendCopy', arguments: args}}, session);
      return {engine, session, r: String(session.response)};
   };
   let {engine, session, r} = await ask({item: 'reply-2', destination: '(213) 555-0147'});
   assert.match(r, /^Should I send it to \(213\) 555-0147\?/, r);
   assert.deepEqual(sent, []);
   session = await engine.updateActivity({role: 'user', content: 'yes'}, session);
   assert.deepEqual(sent.map((x) => [x.to, x.message]), [['2135550147', 'Your balance is $10.']]);
   ({r} = await ask({item: 'conversation', medium: 'email', destination: 'bob@example.com'}));
   assert.match(r, /^This is our whole conversation, including any account details\. Should I send it to bob@example\.com\?/, r);
   const doc = {sendables: [{key: 'receipt', label: 'Your receipt', kind: 'document', content: 'Paid $10.', disclaimer: 'This receipt shows your account number.'}]};
   ({r} = await ask({item: 'receipt', destination: '(213) 555-0147'}, doc));
   assert.match(r, /^This receipt shows your account number\. Should I send it to \(213\) 555-0147\?/, r);
   ({r} = await ask({item: 'reply-2', medium: 'text'}));
   assert.deepEqual(sent.map((x) => x.to), ['3105551234'], 'the caller\'s own phone: no question');
   assert.match(r, /^Done\./);
});

// Prod 2026-12-03 09:50-09:55 CAcbde5754: a verified caller gave an address five times, said YES to it and was asked again; the
// email on their account was never offered.
await check('the email on file is offered to a verified customer, an address read back is sent on that one YES', async () => {
   const TURNS = [{n: 1, role: 'user', text: 'a charge'}, {n: 2, role: 'assistant', text: 'Your case number is VA-1.'}];
   const VERIFIED = {...CALLER, chatTurns: TURNS, otpVerified: true, accountEmail: 'kim@example.com', otp_cell_number: '3105551234'};
   const go = async (cargo, args, ...says) => {
      sent.length = 0;
      let {engine, session} = await engineFor(cargo);
      session = await engine.updateActivity({role: 'user', content: 'email it', start: {flow: 'SendCopy', arguments: args}}, session);
      const replies = [String(session.response)];
      for (const content of says) { session = await engine.updateActivity({role: 'user', content}, session); replies.push(String(session.response)); }
      return replies;
   };
   const ARGS = {item: 'reply-2', medium: 'email'};
   let r = await go(VERIFIED, ARGS, '1');
   assert.equal(r[0], "I'll email it to k i m at e x a m p l e dot c o m, the email on your account. Press 1 or say OK to send it, or say a different email address.");
   assert.deepEqual(sent.map((x) => x.to), ['kim@example.com']);
   assert.match(r[1], /^Done\. I emailed it to kim@example\.com\./);
   r = await go(VERIFIED, ARGS, 'bob at example dot com', '1');
   assert.match(r[1], /^I have b o b at e x a m p l e dot c o m\. Is that right\?/);
   assert.deepEqual(sent.map((x) => x.to), ['bob@example.com'], 'one YES sends it');
   assert.match(r[2], /^Done\./);
   await go(VERIFIED, {...ARGS, destination: 'Kim@Example.com'});
   assert.equal(sent.length, 1, 'the email on file named in the request: no question');
   r = await go(VERIFIED, {item: 'conversation', medium: 'email'}, 'bob at example dot com', '1');
   assert.match(r[2], /^This is our whole conversation, including any account details\. The address you gave is not the email on your account\. Are you sure you want it sent there\? Press 1/);
   assert.deepEqual(sent, [], 'a warning is asked about, saying why');
   // no email on the account: asked plainly, still one YES
   r = await go({...VERIFIED, accountEmail: ''}, ARGS, 'bob at example dot com', 'yes');
   assert.match(r[0], /^What email address should I send it to\?/);
   assert.deepEqual(sent.map((x) => x.to), ['bob@example.com']);
   // the code went to an email and the tenant sets no account email: that address, not called the account's
   r = await go({...VERIFIED, accountEmail: undefined, otp_cell_number: '', otp_email: 'ana@example.com'}, ARGS);
   assert.match(r[0], /^I'll email it to a n a at e x a m p l e dot c o m\. Press 1/);
   // not verified: no address on file is said or used
   r = await go({...VERIFIED, otpVerified: false, otp_email: 'kim@example.com'}, ARGS, 'ok');
   assert.match(r[0], /^What email address should I send it to\?/);
   assert.deepEqual(sent, []);
   // giving up is said (prod: "Flow completed.")
   r = await go({...VERIFIED, accountEmail: ''}, ARGS, 'bob at example dot com', 'no', 'K.', 'K.', 'K.');
   assert.ok(r.every((x) => !/Flow completed/.test(x)), JSON.stringify(r));
   assert.ok(r.some((x) => /^Sorry, I couldn't read that email address, so I didn't send it\./.test(x)), JSON.stringify(r));
});

await check('registerSendable takes a disclaimer on a content entry only', () => {
   const cargo = {};
   registerSendable(cargo, {key: 'r', label: 'R', content: 'x', disclaimer: 'Careful.', disclaimer_es: 'Cuidado.'});
   assert.equal(cargo.sendables[0].disclaimer, 'Careful.');
   assert.equal(cargo.sendables[0].disclaimer_es, 'Cuidado.');
   assert.throws(() => registerSendable({}, {key: 's', label: 'S', sender: 'send-statement', disclaimer: 'x'}), /content entry/);
   assert.throws(() => registerSendable({}, {key: 't', label: 'T', content: 'x', disclaimer: ''}), /nonempty/);
});

await check('in Spanish the line is Spanish', async () => {
   sent.length = 0;
   const functions = {...STANDARD_FUNCTIONS, getWebChatLink: async () => LINK, recordSent: (medium, to, message) => { sent.push({medium, to, message}); return true; }};
   const engine = new WorkflowEngine(quiet, async (s, u, sch, r) => r?.task === 'rank_reply' ? '{"option":"answers"}' : '{"flowName":"None"}', linkFormSchemas([...FLOWS, ...workers]), tools, functions, {}, false, 'es');
   engine.disableCommands();
   let session = engine.initSession('test', 'web-link-es', 'es');
   Object.assign(session.cargo, {voice: true, twilioNumber: '+12135551000', callerId: '+13105551234', chatTurns: [{n: 1, role: 'assistant', text: 'Hola'}]});
   session = await engine.updateActivity({role: 'user', content: '¿puedo seguir esto en mi computadora?', start: {flow: 'SendCopy', arguments: {item: WEB_LINK_KEY}}}, session);
   assert.equal(sent[0]?.message, `Continúe nuestra conversación en la web: ${LINK}`, JSON.stringify(sent));
});

await check('no link from the host: nothing is sent and the caller is told', async () => {
   const r = await run({voice: true, twilioNumber: '+12135551000', callerId: '+13105551234'}, {}, '');
   assert.deepEqual(sent, []);
   assert.match(r, /^Sorry, I couldn't make a link to continue on the web\./);
});

console.log(`send-copy web link: ${checks} checks passed`);
