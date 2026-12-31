/** One compiled flow set shared by many engines: same behaviour as an engine that compiled its own, nothing crosses sessions. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { WorkflowEngine, prepareFlowSet } from '../dist/index.js';
import { STANDARD_FUNCTIONS } from '../dist/helpers/index.js';

const logger = { debug() {}, info() {}, warn() {}, error() {} };
const read = (f) => JSON.parse(fs.readFileSync(new URL(`../flows/${f}`, import.meta.url)));
const flows = [...read('system.flows.json'), { id: 'name-form', name: 'NameForm', version: '1.0.0', declarationVersion: 2, primary: true, description: 'Collect a postal code.', form: { inputs: [{ name: 'zip', field: 'zip' }] } }];
const tools = read('system.tools.json');
const make = (menu, t) => new WorkflowEngine(logger, async () => '', menu, t, STANDARD_FUNCTIONS, {}, false, 'en');
const before = JSON.stringify([flows, tools]);
const set = prepareFlowSet(flows, tools);
assert.equal(JSON.stringify([flows, tools]), before, 'the host\'s own flows are not changed');
assert.ok(!Object.isFrozen(tools[0]) && !Object.isFrozen(flows[0]), 'nor frozen: the host still owns them');

const own = make(structuredClone(flows), structuredClone(tools)), a = make(set, []), b = make(set, []);
assert.equal(a.flowsMenu, b.flowsMenu, 'the definitions are the same objects');
assert.equal(JSON.stringify(a.flowsMenu), JSON.stringify(own.flowsMenu), 'and equal what an engine compiles for itself');
assert.deepEqual(await a.getActionRecoveryIdentity(), await own.getActionRecoveryIdentity(), 'one recovery identity either way');
assert.deepEqual(a.getFlowDeclarations(), own.getFlowDeclarations());
assert.ok(Object.isFrozen(set.flowsMenu[0].steps), 'a definition cannot be changed by a request');
assert.throws(() => make(set, tools), /carries its tools/);

const run = async (engine, id, answer) => {
   let s = engine.initSession('u', id);
   s = await engine.updateActivity({ role: 'user', content: 'go', start: { flow: 'name-form' } }, s);
   const asked = s.response;
   s = JSON.parse(JSON.stringify(s));
   s = await engine.updateActivity({ role: 'user', content: answer }, s);
   return { asked, response: s.response, forms: Object.values(s.cargo.forms || {}).map((f) => f.values || f), id: s.sessionId };
};
const strip = (r) => JSON.stringify(r).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'uuid').replaceAll(r.id, 'id');
const definitions = JSON.stringify(set.flowsMenu);
const [ownRun, one, two] = [await run(own, 'S1', '90044'), await run(a, 'S1', '90044'), await run(b, 'S2', '10001')];
assert.equal(strip(one), strip(ownRun), 'a turn on a shared set equals a turn on an engine\'s own');
assert.ok(!JSON.stringify(two).includes('90044'), 'nothing of one session reaches another');
assert.equal(JSON.stringify(set.flowsMenu), definitions, 'the turns left the definitions as they were');
console.log('prepared flow set: all checks passed');
