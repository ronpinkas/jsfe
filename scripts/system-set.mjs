/**
 * The system set (owner 2026-12-07: system flows and tools are JSFE's, and only generic): flows/system.flows.json and
 * flows/system.tools.json, one file each for both stages, as the Shopify set. The shared FORM workers in it are built from
 * this checkout's src/forms; the set's other flows and its tools are authored in the files themselves.
 *
 *   node scripts/system-set.mjs --write   rebuilds the SDK flows into flows/system.flows.json
 *   node scripts/system-set.mjs --check   writes nothing; fails when the file is not the build of src
 *                                         (tests/system-set-current.test.mjs runs this in npm test)
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { FLOWS, linkFormSchemas, validateFlowContracts, withSafetyRevision } from '../src/forms/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FLOWS_FILE = path.join(ROOT, 'flows', 'system.flows.json');
const TOOLS_FILE = path.join(ROOT, 'flows', 'system.tools.json');
// Workers removed from jsfe that a set written before their removal may still carry: never kept.
const RETIRED = new Set(['assess-form-input', 'collect-semantic-answer', 'read-form-reply', 'collect-phone', 'collect-email', 'collect-zip', 'collect-street-address', 'collect-city', 'collect-card-number', 'collect-card-expiration', 'collect-card-cvv', 'collect-card-zip']);

export function buildSystemFlows(existing) {
   const out = existing.filter((f) => !RETIRED.has(f.id)).map((f) => FLOWS.find((n) => n.id === f.id) || f);
   for (const n of FLOWS) { if (!out.some((f) => f.id === n.id)) { out.push(n); } else { /* replaced in place */ } }
   const sharedIds = new Set(FLOWS.map((f) => f.id));
   validateFlowContracts(FLOWS, JSON.parse(fs.readFileSync(TOOLS_FILE, 'utf8')), { externalFlows: out.filter((f) => !sharedIds.has(f.id)).map((f) => f.id) });
   return JSON.stringify(linkFormSchemas(out.map((f) => f.id === 'live-agent-requested' ? withSafetyRevision(f, 'consent-routing-2026-10-22') : f)), null, 2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
   const current = fs.readFileSync(FLOWS_FILE, 'utf8');
   const want = buildSystemFlows(JSON.parse(current));
   if (process.argv.includes('--write')) {
      fs.writeFileSync(FLOWS_FILE, want);
      console.log(`wrote ${FLOWS.length} shared SDK flows into flows/system.flows.json`);
   } else if (current === want) {
      console.log(`flows/system.flows.json: the build of src (${FLOWS.length} shared SDK flows)`);
   } else {
      console.error('flows/system.flows.json is not the build of src: run node scripts/system-set.mjs --write');
      process.exitCode = 1;
   }
} else { /* imported */ }
