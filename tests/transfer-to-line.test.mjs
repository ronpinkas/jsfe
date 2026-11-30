// TransferToLine (owner 2026-11-29): a warm transfer to one of the tenant's approved departments, named by key. On a call
// inside the department's hours the caller is asked and YES sets cargo.transferTo (the host dials the configured number);
// closed, off the phone, or on NO, the number and hours are given. A key the tenant did not configure transfers nowhere.
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS, linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

let checks = 0;
const check = async (name, fn) => { await fn(); checks++; console.log('PASS', name); };
const quiet = {debug(){}, info(){}, warn(){}, error(){}};

const LINE = {name: 'our store delivery team', name_es: 'nuestro equipo de entregas', phone: '1-800-440-0544',
   hours: 'every day from 9 AM to 5 PM, Pacific time', hours_es: 'todos los días de 9:00 a 17:00, hora del Pacífico'};
// A primary that offers the department, as a tenant flow would.
const caller = {id: 'delivery-late', name: 'DeliveryLate', version: '1', primary: true, scope: 'isolated', description: 'Says the delivery did not come.',
   steps: [{id: 'dl_offer', type: 'FLOW', value: 'transfer-to-line', callType: 'call', parameters: {line: 'store_delivery', lead: "I'm sorry it hasn't arrived.", lead_es: 'Lamento que no haya llegado.'}}]};

const askedFor = {id: 'connect-delivery', name: 'ConnectDelivery', version: '1', primary: true, scope: 'isolated', description: 'Asks to be connected with the delivery team.',
   steps: [{id: 'cd_go', type: 'FLOW', value: 'transfer-to-line', callType: 'call', parameters: {line: 'store_delivery', confirmed: true}}]};

async function start(cargo, language = 'en', flow = 'DeliveryLate') {
   const engine = new WorkflowEngine(quiet, async () => '{"flowName":"None"}', linkFormSchemas([...FLOWS, caller, askedFor]), [], {...STANDARD_FUNCTIONS}, {}, false, language);
   engine.disableCommands();
   let session = engine.initSession('test', 'transfer-line', language);
   Object.assign(session.cargo, cargo);
   session = await engine.updateActivity({role: 'user', content: "it hasn't arrived", start: {flow, arguments: {}}}, session);
   return {engine, session};
}

await check('on a call inside its hours: asked, and YES marks the transfer and ends with the connecting line', async () => {
   let {engine, session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: true}}});
   assert.match(String(session.response), /^I'm sorry it hasn't arrived\. Would you like me to connect you with our store delivery team now\? Press 1 or say YES/);
   assert.equal(session.cargo.transferTo, undefined, 'nothing marked before the answer');
   session = await engine.updateActivity({role: 'user', content: 'yes'}, session);
   assert.equal(String(session.response), 'Connecting you with our store delivery team.');
   assert.equal(session.cargo.transferTo, 'store_delivery');
   assert.ok(!session.flowStacks.some((s) => s.length), 'every flow ended');
});

await check('the keypad answers it: 1 transfers, 2 gives the number and offers more help', async () => {
   let {engine, session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: true}}});
   session = await engine.updateActivity({role: 'user', content: '1'}, session);
   assert.equal(session.cargo.transferTo, 'store_delivery');
   ({engine, session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: true}}}));
   session = await engine.updateActivity({role: 'user', content: '2'}, session);
   assert.equal(session.cargo.transferTo, undefined);
   assert.equal(String(session.response), 'Okay. You can reach our store delivery team at one, eight hundred, four four zero, zero five four four, every day from 9 AM to 5 PM, Pacific time. Is there anything else I can help you with?');
});

await check('NO gives the number and never transfers', async () => {
   let {engine, session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: true}}});
   session = await engine.updateActivity({role: 'user', content: 'no'}, session);
   assert.equal(session.cargo.transferTo, undefined);
   assert.match(String(session.response), /^Okay\. You can reach our store delivery team at one, eight hundred, four four zero, zero five four four,/);
});

await check('on a call outside its hours: not offered; the number and hours are given', async () => {
   const {session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: false}}});
   assert.equal(String(session.response), "I'm sorry it hasn't arrived. Our store delivery team can help, but I am not able to connect you at this time. Their working hours are every day from 9 AM to 5 PM, Pacific time, and their direct phone number is one, eight hundred, four four zero, zero five four four. Is there anything else I can help you with?");
   assert.equal(session.cargo.transferTo, undefined);
});

await check('off the phone: the number and hours, never an offer', async () => {
   const {session} = await start({voice: false, transferLines: {store_delivery: {...LINE, available: false}}});
   assert.equal(String(session.response), "I'm sorry it hasn't arrived. You can reach our store delivery team at 1-800-440-0544, every day from 9 AM to 5 PM, Pacific time. Is there anything else I can help you with?");
});

await check('a key the tenant did not configure: no transfer, said so', async () => {
   const {session} = await start({voice: true, transferLines: {}});
   assert.match(String(session.response), /Sorry, I can't connect you with that team from here\./);
   assert.equal(session.cargo.transferTo, undefined);
});

await check('Spanish: the offer, the connecting line and the number in Spanish', async () => {
   let {engine, session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: true}}}, 'es');
   assert.match(String(session.response), /^Lamento que no haya llegado\. ¿Desea que le comunique ahora con nuestro equipo de entregas\? Presione 1/);
   session = await engine.updateActivity({role: 'user', content: 'sí'}, session);
   assert.equal(String(session.response), 'Le comunico con nuestro equipo de entregas.');
   assert.equal(session.cargo.transferTo, 'store_delivery');
   ({session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: false}}}, 'es'));
   assert.equal(String(session.response), 'Lamento que no haya llegado. Nuestro equipo de entregas le puede ayudar, pero no puedo comunicarle en este momento. Su horario de atención es todos los días de 9:00 a 17:00, hora del Pacífico, y su número directo es uno, ochocientos, cuatro cuatro cero, cero cinco cuatro cuatro. ¿Hay algo más en lo que le pueda ayudar?');
});

await check('confirmed (the caller asked to be connected): no question, the transfer starts; closed, the number', async () => {
   let {session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: true}}}, 'en', 'ConnectDelivery');
   assert.equal(String(session.response), 'Connecting you with our store delivery team.');
   assert.equal(session.cargo.transferTo, 'store_delivery');
   ({session} = await start({voice: true, transferLines: {store_delivery: {...LINE, available: false}}}, 'en', 'ConnectDelivery'));
   assert.equal(session.cargo.transferTo, undefined);
   assert.match(String(session.response), /^Our store delivery team can help, but I am not able to connect you at this time\. Their working hours are/);
});

console.log(`${checks} checks passed`);
