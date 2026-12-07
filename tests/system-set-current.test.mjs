/** flows/system.flows.json is the build of src/forms (scripts/system-set.mjs): a src change to a shared worker that is not
 * rebuilt into the set fails here, so the set a release uploads is always this checkout's (owner 2026-12-07). */
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
const r = spawnSync('node', [new URL('../scripts/system-set.mjs', import.meta.url).pathname, '--check'], { encoding: 'utf8' });
assert.equal(r.status, 0, (r.stderr || r.stdout).trim());
console.log('system set current: 1 check passed');
