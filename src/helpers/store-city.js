/**
 * A caller's answer to "what city are you near?" read against the tenant's own stores, before any geocoding.
 *
 * matchStore: a ZIP, a city or a street word that names exactly ONE store is that store (a street a store is on is not
 * a place a geocoder knows). A word in every store's name (the brand) is ignored, so "<brand> <city>" names that city's store.
 *
 * storeCitySearch / storeCityProposal: a place that names no store is weighed against the stores' cities (sound-alikes.js); one
 * that sounds like a store city but is far from every store, or is no place, is asked about ("Did you mean Lynwood?").
 */

import { yesNoKeys } from './phrases.js';
import { acceptFormReadings } from './form-state.js';

const STOP = new Set([
   'the', 'a', 'an', 'of', 'in', 'on', 'at', 'near', 'by', 'and', 'my', 'i', 'im', 'am', 'is', 'to',
   'el', 'la', 'los', 'las', 'de', 'del', 'en', 'cerca', 'y', 'mi', 'estoy', 'es', 'por', 'al',
   'store', 'stores', 'tienda', 'tiendas', 'location', 'ubicacion',
   'street', 'st', 'avenue', 'ave', 'av', 'boulevard', 'blvd', 'road', 'rd', 'drive', 'dr', 'calle', 'avenida', 'bulevar',
   'city', 'ciudad', 'ca', 'california', 'nv', 'nevada', 'az', 'arizona', 'tx', 'texas',
]);

/** Street directions: no help naming a store, but part of a city's name when its sound is compared ("North…"). */
const DIRECTIONS = new Set(['north', 'south', 'east', 'west', 'n', 's', 'e', 'w', 'norte', 'sur', 'este', 'oeste']);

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
   const asked = spoken(answer, stores).filter((w) => !DIRECTIONS.has(w) && !/^\d+$/.test(w));
   if (asked.length === 0) {
      return null;
   } else { /* every remaining word must appear in the store's name, city or address */ }
   const hits = stores.filter((s) => {
      const have = new Set(words(`${s.name ?? ''} ${s.city ?? ''} ${s.address ?? ''}`));
      return asked.every((w) => have.has(w));
   });
   return hits.length === 1 ? hits[0] : null;
}

const isProposalPass = (reading) => !!(reading && (reading.proposalApproval || reading.proposalResume));

/**
 * After a city input's own check (cargo.inputCheck): what to weigh its accepted answer against, as {search, anchors} for the
 * worker nearby-sound-alikes (the words without the brand; each store's city), or null: a store named, words the caller already
 * kept with a NO, or the proposal's own passes.
 */
export function storeCitySearch(cargo, form, reading, stores) {
   const check = cargo.inputCheck, said = check && check.ok ? String(check.value || '') : '';
   if (!said || !Array.isArray(stores) || isProposalPass(reading) || cargo.forms[form].data.city_declined === said || matchStore(said, stores)) {
      return null;
   } else {
      const brand = brandWords(stores);
      return { search: said.split(/\s+/).filter((w) => !brand.has(words(w).join(''))).join(' '), anchors: stores.map(({ city, lat, lon }) => ({ name: city, lat, lon })) };
   }
}

/**
 * Asks about the best of `candidates` (nearby-sound-alikes' answer): cargo.inputCheck becomes that store city with a proposal
 * whose NO runs `onDeclined` (a worker that calls storeCityDeclined). The proposal's own passes (jsfe re-validates while it waits
 * and after YES) ask the same question, then take the city. Returns true.
 */
export function storeCityProposal(cargo, form, reading, candidates, onDeclined) {
   const data = cargo.forms[form].data, c = data.city_check, city = candidates?.[0]?.name;
   if (c && reading && reading.proposalApproval) {
      cargo.inputCheck = { ok: true, value: c.city }; data.city_check = null;
   } else if (c && reading && reading.proposalResume) {
      cargo.inputCheck = { ok: true, value: c.city, proposal: c.proposal };
   } else if (city) {
      const proposal = { question: 'Did you mean ' + city + '? ' + yesNoKeys('en', cargo), question_es: '¿Quiso decir ' + city + '? ' + yesNoKeys('es', cargo), on_declined: onDeclined };
      data.city_check = { said: String(cargo.inputCheck.value), city, proposal };
      cargo.inputCheck = { ...cargo.inputCheck, value: city, proposal };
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
