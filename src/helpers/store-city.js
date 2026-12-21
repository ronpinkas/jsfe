/**
 * A caller's answer to "what city are you near?" read against the tenant's own stores, before any geocoding.
 *
 * matchStore: a ZIP, a city or a street word that names exactly ONE store is that store (a street a store is on is not
 * a place a geocoder knows). A word in every store's name (the brand) is ignored, so "<brand> <city>" names that city's store.
 *
 * storeCityCandidate / storeCityProposal: a place that names no store is not taken on its spelling alone (speech recognition
 * writes a city as another place, and an exact spelling only proves that place exists). When it sounds like a store's city AND
 * lies FAR_MILES or more from every store, or is no place at all, the caller is asked ("Did you mean Lynwood?"). A place near
 * a store is never asked about: a mishearing there hardly changes the answer.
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

/** How much closer to a store the sound-alike city must be than the place heard, in miles. */
const FAR_MILES = 25;
/** The largest share of letters that may differ between the place heard and the store city it sounds like. */
const SOUND_ALIKE = 0.4;

function lettersApart(a, b) {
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

/** The share of letters that differ; a word both names carry ("Santa") says nothing about the rest, so it is left out. */
function unlike(said, city) {
   const own = (list, other) => { const rest = list.filter((w) => !other.includes(w)); return (rest.length ? rest : list).join(''); };
   const a = own(said, city), b = own(city, said);
   return lettersApart(a, b) / Math.max(a.length, b.length, 1);
}

/** The store city (as the tenant spells it) the answer sounds most like, or '' (a store named, a number, nothing alike). */
function soundsLike(answer, stores) {
   if (!Array.isArray(stores) || matchStore(answer, stores) || /\d/.test(String(answer ?? ''))) {
      return '';
   } else { /* compare the place words with each store city */ }
   const said = spoken(answer, stores);
   if (said.join('').length < 3) {
      return '';
   } else { /* the closest in sound */ }
   const alike = stores.map((store) => ({ city: String(store?.city ?? '').trim(), unlike: unlike(said, words(store?.city)) }))
      .filter((hit) => hit.city && hit.unlike <= SOUND_ALIKE).sort((x, y) => x.unlike - y.unlike);
   return alike[0]?.city || '';
}

const radians = (degrees) => Number(degrees) * Math.PI / 180;
function miles(from, to) {
   const h = Math.sin(radians(to.lat - from.lat) / 2) ** 2
      + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(radians(to.lon - from.lon) / 2) ** 2;
   return 2 * 3959 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const located = (at) => !!at && typeof at.lat === 'number' && typeof at.lon === 'number';

/** Miles from a geocoded place to its nearest store; Infinity when it is no place (nothing found, or a whole country or state). */
function milesToStore(place, stores) {
   const coarse = (place?.types || []).some((type) => type === 'country' || type === 'administrative_area_level_1');
   if (!located(place) || coarse) {
      return Infinity;
   } else {
      return Math.min(Infinity, ...stores.filter(located).map((store) => miles(place, store)));
   }
}

const isProposalPass = (reading) => !!(reading && (reading.proposalApproval || reading.proposalResume));

/**
 * After a city input's own check (cargo.inputCheck): the store city its accepted answer sounds like, as {said, city}, or null.
 * Only then is the place worth locating. Null on the proposal's own passes and for words the caller already kept with a NO.
 */
export function storeCityCandidate(cargo, form, reading, stores) {
   const check = cargo.inputCheck, said = check && check.ok ? String(check.value || '') : '';
   if (!said || isProposalPass(reading) || cargo.forms[form].data.city_declined === said) {
      return null;
   } else {
      const city = soundsLike(said, stores);
      return city ? { said, city } : null;
   }
}

/**
 * Asks about the candidate when `place` (the geocoder's answer for what was heard) is far from every store: cargo.inputCheck
 * becomes the store city with a proposal whose NO runs `onDeclined` (a worker that calls storeCityDeclined). The proposal's own
 * passes (jsfe re-validates while it waits and after YES) ask the same question, then take the city. Returns true.
 */
export function storeCityProposal(cargo, form, reading, stores, candidate, place, onDeclined) {
   const data = cargo.forms[form].data, c = data.city_check;
   if (c && reading && reading.proposalApproval) {
      cargo.inputCheck = { ok: true, value: c.city }; data.city_check = null;
   } else if (c && reading && reading.proposalResume) {
      cargo.inputCheck = { ok: true, value: c.city, proposal: c.proposal };
   } else if (candidate && milesToStore(place, stores) >= FAR_MILES) {
      const { said, city } = candidate;
      const proposal = { question: 'Did you mean ' + city + '? ' + yesNoKeys('en', cargo), question_es: '¿Quiso decir ' + city + '? ' + yesNoKeys('es', cargo), on_declined: onDeclined };
      data.city_check = { said, city, proposal };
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
