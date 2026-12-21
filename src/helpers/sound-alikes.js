/**
 * Which known places a heard place name may really be. Speech recognition writes one place as another, and an exact spelling only
 * proves that some place has that name, so a name is weighed against the places that make sense here: the caller's `anchors`
 * ({name, lat, lon}: stores, branches, pickup points, service areas). Behind the shared worker `nearby-sound-alikes`.
 *
 * soundAlikes: the anchors a name sounds like. nearerSoundAlikes: of those, what is worth asking about once the name has been
 * located: all when it is far from every anchor or is no place at all, none when it is near one. Neither asks anything.
 */
/** The largest share of letters that may differ between a heard name and an anchor's. */
const SOUND_ALIKE = 0.4;
/** How far from every anchor a place must be before an anchor that sounds like it is a better reading, in miles. */
const FAR_MILES = 25;
/** Words around a place name that are not part of it. */
const AROUND = new Set([
   'the', 'a', 'an', 'of', 'in', 'on', 'at', 'near', 'by', 'and', 'my', 'i', 'im', 'am', 'is', 'to', 'city',
   'el', 'la', 'los', 'las', 'de', 'del', 'en', 'cerca', 'y', 'mi', 'estoy', 'es', 'por', 'al', 'ciudad',
   'ca', 'california', 'nv', 'nevada', 'az', 'arizona', 'tx', 'texas',
]);
const nameWords = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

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
function unlike(said, name) {
   const own = (list, other) => { const rest = list.filter((w) => !other.includes(w)); return (rest.length ? rest : list).join(''); };
   const a = own(said, name), b = own(name, said);
   return lettersApart(a, b) / Math.max(a.length, b.length, 1);
}

const radians = (degrees) => Number(degrees) * Math.PI / 180;
function miles(from, to) {
   const h = Math.sin(radians(to.lat - from.lat) / 2) ** 2
      + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(radians(to.lon - from.lon) / 2) ** 2;
   return 2 * 3959 * Math.asin(Math.min(1, Math.sqrt(h)));
}
const located = (at) => !!at && typeof at.lat === 'number' && typeof at.lon === 'number';

/**
 * @param {string} search   the place name as heard
 * @param {Array<{name: string, lat?: number, lon?: number}>} anchors
 * @returns {Array<{name: string, difference: number}>}  the anchors it sounds like, closest first (difference 0..1, the share of
 *                    letters that differ); [] for a number or for fewer than three letters
 */
export function soundAlikes(search, anchors) {
   const said = nameWords(search).filter((w) => !AROUND.has(w));
   if (!Array.isArray(anchors) || /\d/.test(String(search ?? '')) || said.join('').length < 3) {
      return [];
   } else { /* the anchors alike in sound, each name once */ }
   const alike = new Map();
   for (const anchor of anchors) {
      const name = String(anchor?.name ?? '').trim(), difference = name ? unlike(said, nameWords(name)) : 1;
      if (difference <= SOUND_ALIKE && !alike.has(name)) alike.set(name, { name, difference: Math.round(difference * 100) / 100 });
      else { /* not alike, or listed already */ }
   }
   return [...alike.values()].sort((x, y) => x.difference - y.difference);
}

/**
 * @param {Array<object>} alike    soundAlikes' answer
 * @param {object|null} place      the geocoder's answer for the heard name ({lat, lon, types}); null when it failed
 * @param {Array<object>} anchors
 * @param {number} [farMiles]      25 unless given
 * @returns {Array<object>}  `alike`, each with miles_closer: how far the heard place is from its nearest anchor (null when it is
 *                    no place: nothing found, or only a country or a state); [] when that is under farMiles
 */
export function nearerSoundAlikes(alike, place, anchors, farMiles) {
   const coarse = (place?.types || []).some((type) => type === 'country' || type === 'administrative_area_level_1');
   const known = (anchors || []).filter(located), far = typeof farMiles === 'number' ? farMiles : FAR_MILES;
   const away = located(place) && !coarse && known.length ? Math.min(...known.map((anchor) => miles(place, anchor))) : null;
   return away !== null && away < far ? [] : (alike || []).map((hit) => ({ ...hit, miles_closer: away === null ? null : Math.round(away * 10) / 10 }));
}
