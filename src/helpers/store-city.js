/**
 * A caller's answer to "what city are you near?" read against the tenant's own stores, before any geocoding.
 *
 * matchStore: a ZIP, a city or a street word that names exactly ONE store is that store (a street a store is on is not
 * a place a geocoder knows). A word in every store's name (the brand) is ignored, so "<brand> <city>" names that city's store.
 *
 * closeStoreCity: an answer that names no store but SOUNDS like exactly one store's city is that city to ASK about
 * ("Did you mean Lynwood?"), never to assume: speech recognition spells a city name as another place, which a geocoder then
 * finds far away. Sounds like = the same Soundex code and at most two letters apart; two store cities that sound alike
 * name neither.
 */

import { yesNoKeys } from './phrases.js';
import { acceptFormReadings } from './form-state.js';

const STOP = new Set([
   'the', 'a', 'an', 'of', 'in', 'on', 'at', 'near', 'by', 'and', 'my', 'i', 'im', 'am', 'is', 'to',
   'el', 'la', 'los', 'las', 'de', 'del', 'en', 'cerca', 'y', 'mi', 'estoy', 'es', 'por', 'al',
   'store', 'stores', 'tienda', 'tiendas', 'location', 'ubicacion',
   'street', 'st', 'avenue', 'ave', 'av', 'boulevard', 'blvd', 'road', 'rd', 'drive', 'dr', 'calle', 'avenida', 'bulevar',
   'north', 'south', 'east', 'west', 'n', 's', 'e', 'w', 'norte', 'sur', 'este', 'oeste',
   'city', 'ciudad', 'ca', 'california', 'nv', 'nevada', 'az', 'arizona', 'tx', 'texas',
]);

const fold = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const words = (text) => fold(text).split(/[^a-z0-9]+/).filter(Boolean);
/** The words every store's name shares (the brand); none for a single store, whose name is its own. */
function brandWords(stores) {
   if (!Array.isArray(stores) || stores.length < 2) {
      return new Set();
   } else {
      const [first, ...rest] = stores.map((s) => new Set(words(s.name)));
      return new Set([...first].filter((w) => rest.every((set) => set.has(w))));
   }
}
const spoken = (answer, stores) => { const brand = brandWords(stores); return words(answer).filter((w) => !STOP.has(w) && !brand.has(w)); };

/**
 * @param {string} answer   what the caller said
 * @param {Array<{name?: string, city?: string, address?: string, zip?: string|number}>} stores
 * @returns {object|null}   the one store the answer names, or null
 */
export function matchStore(answer, stores) {
   if (!Array.isArray(stores) || stores.length === 0) {
      return null;
   } else { /* match below */ }
   const zip = fold(answer).match(/\b\d{5}\b/)?.[0];
   if (zip) {
      const byZip = stores.filter((s) => String(s.zip ?? '') === zip);
      return byZip.length === 1 ? byZip[0] : null;
   } else { /* by words */ }
   const asked = spoken(answer, stores).filter((w) => !/^\d+$/.test(w));
   if (asked.length === 0) {
      return null;
   } else { /* every remaining word must appear in the store's name, city or address */ }
   const hits = stores.filter((s) => {
      const have = new Set(words(`${s.name ?? ''} ${s.city ?? ''} ${s.address ?? ''}`));
      return asked.every((w) => have.has(w));
   });
   return hits.length === 1 ? hits[0] : null;
}

/** American Soundex of letters only ("linwood" and "lynwood" are both L530). */
export function soundex(text) {
   const letters = fold(text).replace(/[^a-z]/g, '');
   if (!letters) return '';
   const code = { b: 1, f: 1, p: 1, v: 1, c: 2, g: 2, j: 2, k: 2, q: 2, s: 2, x: 2, z: 2, d: 3, t: 3, l: 4, m: 5, n: 5, r: 6 };
   let out = letters[0].toUpperCase(), last = code[letters[0]] || 0;
   for (const ch of letters.slice(1)) {
      const c = code[ch] || 0;
      if (c && c !== last) out += c;
      if (ch !== 'h' && ch !== 'w') last = c;
      if (out.length === 4) break;
   }
   return out.padEnd(4, '0');
}

function distance(a, b) {
   const row = Array.from({ length: b.length + 1 }, (_, i) => i);
   for (let i = 1; i <= a.length; i++) {
      let prev = row[0]; row[0] = i;
      for (let j = 1; j <= b.length; j++) {
         const keep = row[j];
         row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
         prev = keep;
      }
   }
   return row[b.length];
}

/**
 * @param {string} answer   what the caller said
 * @param {Array<{city?: string}>} stores
 * @returns {string}  the one store city (as the tenant spells it) the answer sounds like, or '' (a store named, a ZIP,
 *                    nothing close, or two cities close)
 */
export function closeStoreCity(answer, stores) {
   if (!Array.isArray(stores) || stores.length === 0 || matchStore(answer, stores) || /\d/.test(String(answer ?? ''))) {
      return '';
   } else { /* compare the place words with each store city */ }
   const said = spoken(answer, stores).join('');
   if (said.length < 3) {
      return '';
   } else { /* by sound */ }
   const close = new Map();
   for (const store of stores) {
      const city = String(store?.city ?? '').trim();
      const key = words(city).join('');
      if (key && key !== said && soundex(key) === soundex(said) && distance(key, said) <= 2) close.set(key, city);
      else { /* not close */ }
   }
   return close.size === 1 ? [...close.values()][0] : '';
}

/**
 * A city input's validator, after its own check (cargo.inputCheck): a place that names no store but sounds like exactly one
 * store city becomes that city, with a proposal ("Did you mean Lynwood?") whose NO runs `onDeclined` (a worker that calls
 * storeCityDeclined). The proposal's own passes (jsfe re-validates while it waits and after YES; the reading carries
 * proposalResume / proposalApproval tokens) ask the same question, then take the city. A NO is not asked again for the same
 * words. Returns true.
 */
export function storeCityProposal(cargo, form, reading, stores, onDeclined) {
   const data = cargo.forms[form].data, c = data.city_check;
   if (c && reading && reading.proposalApproval) {
      cargo.inputCheck = { ok: true, value: c.city }; data.city_check = null;
      return true;
   } else if (c && reading && reading.proposalResume) {
      cargo.inputCheck = { ok: true, value: c.city, proposal: c.proposal };
      return true;
   } else { /* a new answer */ }
   const check = cargo.inputCheck, said = check && check.ok ? String(check.value || '') : '';
   const city = said && data.city_declined !== said ? closeStoreCity(said, stores) : '';
   if (city) {
      const proposal = { question: 'Did you mean ' + city + '? ' + yesNoKeys('en', cargo), question_es: '¿Quiso decir ' + city + '? ' + yesNoKeys('es', cargo), on_declined: onDeclined };
      data.city_check = { said, city, proposal };
      cargo.inputCheck = { ...check, value: city, proposal };
   } else {
      data.city_check = null;
   }
   return true;
}

/** NO to the proposed store city: the caller's own words fill `input`, as said, and are not asked about again. */
export function storeCityDeclined(cargo, form, input) {
   const data = cargo.forms[form].data, said = String(data.city_check?.said || '');
   data.city_declined = said; data.city_check = null;
   if (said) acceptFormReadings(cargo, [{ form, name: input, value: said, ok: true, origin: 'answer' }]);
   else { /* nothing said to keep: the question is asked again */ }
   return true;
}
