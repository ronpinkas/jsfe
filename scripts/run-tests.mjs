/** Every tests/*.test.mjs, each in its own process, as many at once as there are CPUs. A failure prints that test's whole output;
 *  the rest still run, so one run names everything that is broken. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';

const tests = fs.readdirSync('tests').filter((f) => f.endsWith('.test.mjs')).sort();
const failed = [];
let next = 0;
const run = (test) => new Promise((done) => {
   const child = spawn(process.execPath, [`tests/${test}`], { stdio: ['ignore', 'pipe', 'pipe'] });
   let out = '';
   for (const s of [child.stdout, child.stderr]) s.on('data', (d) => { out += d; });
   child.on('close', (code, signal) => {
      if (code === 0) console.log(`ok      ${test}`);
      else { failed.push(test); console.log(`FAILED  ${test} (${signal || `exit ${code}`})\n${out}`); }
      done();
   });
});
await Promise.all(Array.from({ length: os.availableParallelism() }, async () => { while (next < tests.length) await run(tests[next++]); }));
failed.sort();
console.log(failed.length || !tests.length ? `${failed.length} of ${tests.length} tests FAILED: ${failed.join(', ')}` : `all ${tests.length} tests passed`);
process.exit(failed.length || !tests.length ? 1 : 0);
