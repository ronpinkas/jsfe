/**
 * Schedules and appointment times (APPROVED_FUNCTIONS scheduleOpenNow, hoursPhrase, agentHoursText, readWhen, todayIn, minutesUntil, businessDaysPassed,
 * openSlots, slotToWords, zipCovered). ONE place for what "open" means, so the live agent, a transfer department and a
 * booking can never disagree.
 *
 * A schedule is the shape the User Admin hours editor saves: { timezone, hours: { mon: [{ open: 'HH:MM', close:
 * 'HH:MM' }], … } }. No schedule, or no range on any day, means always open.
 *
 * Pure: no credentials, no network. Times cross the sandbox as ISO strings or epoch milliseconds, never Date objects.
 * Part of jsfe/helpers; zero imports.
 */

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_NAMES = {
   en: { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' },
   es: { mon: 'lunes', tue: 'martes', wed: 'miércoles', thu: 'jueves', fri: 'viernes', sat: 'sábado', sun: 'domingo' },
};
const MONTH_NAMES = {
   en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
   es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
};
// Spoken zone names for the zones a schedule is set in; any other zone is not named.
const ZONES = {
   'America/Los_Angeles': { en: 'Pacific time', es: 'hora del Pacífico' },
   'America/Denver': { en: 'Mountain time', es: 'hora de la Montaña' },
   'America/Phoenix': { en: 'Arizona time', es: 'hora de Arizona' },
   'America/Chicago': { en: 'Central time', es: 'hora del Centro' },
   'America/New_York': { en: 'Eastern time', es: 'hora del Este' },
};

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const MINUTE = 60000;
const DAY_MS = 86400000;

function validRanges(ranges) {
   return (Array.isArray(ranges) ? ranges : []).filter((r) => r && HHMM.test(r.open || '') && HHMM.test(r.close || ''));
}

const minutesOf = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const hhmmOf = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// "9 AM", "9:30 AM", "12 PM" in English; "9:00", "19:00" in Spanish (read naturally by every TTS voice).
function clock(hhmm, lang) {
   const [h, m] = hhmm.split(':').map(Number);
   if (lang === 'es') {
      return `${h}:${String(m).padStart(2, '0')}`;
   } else {
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return `${h12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
   }
}

function rangesText(ranges, lang) {
   const parts = ranges.map((r) => (lang === 'es' ? `de ${clock(r.open, lang)} a ${clock(r.close, lang)}` : `${clock(r.open, lang)} to ${clock(r.close, lang)}`));
   return joinList(parts, lang);
}

function joinList(items, lang) {
   const and = lang === 'es' ? 'y' : 'and';
   if (items.length <= 1) {
      return items.join('');
   } else if (items.length === 2) {
      return `${items[0]} ${and} ${items[1]}`;
   } else {
      return `${items.slice(0, -1).join(', ')}, ${and} ${items[items.length - 1]}`;
   }
}

function daysText(days, lang) {
   const names = DAY_NAMES[lang];
   if (days.length === 1) {
      return names[days[0]];
   } else if (days.length === 2) {
      return `${names[days[0]]} ${lang === 'es' ? 'y' : 'and'} ${names[days[1]]}`;
   } else {
      return lang === 'es' ? `de ${names[days[0]]} a ${names[days.at(-1)]}` : `${names[days[0]]} through ${names[days.at(-1)]}`;
   }
}

// Runs of consecutive open days with identical ranges; a closed day is null and breaks a run.
function dayGroups(schedule) {
   const hours = schedule && typeof schedule.hours === 'object' && schedule.hours ? schedule.hours : {};
   const groups = [];
   for (const day of DAYS) {
      const ranges = validRanges(hours[day]);
      const key = JSON.stringify(ranges.map((r) => [r.open, r.close]));
      const last = groups.at(-1);
      if (!ranges.length) {
         groups.push(null);
      } else if (last && last.key === key && last.days.at(-1) === DAYS[DAYS.indexOf(day) - 1]) {
         last.days.push(day);
      } else {
         groups.push({ key, days: [day], ranges });
      }
   }
   return groups.filter(Boolean);
}

/**
 * The live agent's hours as one spoken sentence, or '' when there are no hours.
 *   → "Our agents are available Monday through Friday 9 AM to 7 PM, and Saturday 9 AM to 3 PM, Pacific time."
 */
export function agentHoursText(schedule, lang = 'en') {
   const L = lang === 'es' ? 'es' : 'en';
   const open = dayGroups(schedule);
   if (!open.length) {
      return '';
   } else {
      const spans = open.map((g) => `${daysText(g.days, L)} ${rangesText(g.ranges, L)}`);
      const zone = ZONES[schedule.timezone]?.[L];
      const list = joinList(spans, L);
      return L === 'es'
         ? `Nuestros agentes están disponibles ${list}${zone ? `, ${zone}` : ''}.`
         : `Our agents are available ${list}${zone ? `, ${zone}` : ''}.`;
   }
}

/**
 * Hours as a phrase that follows a number ("…at 1-800-440-0544, every day from 9 AM to 5 PM, Pacific time."), or ''
 * when there are none (always open). Seven days alike read "every day".
 */
export function hoursPhrase(schedule, lang = 'en') {
   const L = lang === 'es' ? 'es' : 'en';
   const open = dayGroups(schedule);
   if (!open.length) {
      return '';
   } else {
      const spans = open.map((g) => {
         const days = g.days.length === 7 ? (L === 'es' ? 'todos los días' : 'every day') : daysText(g.days, L);
         return L === 'es' ? `${days} ${rangesText(g.ranges, L)}` : `${days} from ${rangesText(g.ranges, L)}`;
      });
      const zone = ZONES[schedule.timezone]?.[L];
      return `${joinList(spans, L)}${zone ? `, ${zone}` : ''}`;
   }
}

// ---- time zones: wall time <-> epoch, through Intl only ----

const formatters = new Map();
function zoneFormatter(tz) {
   if (!formatters.has(tz)) {
      formatters.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short' }));
   } else {
      // cached
   }
   return formatters.get(tz);
}

/** The wall clock in `tz` at `epoch`: { date: 'YYYY-MM-DD', minutes, day: 'mon'… }. Throws on an unknown zone. */
function wallClock(epoch, tz) {
   const parts = Object.fromEntries(zoneFormatter(tz).formatToParts(new Date(epoch)).map((p) => [p.type, p.value]));
   const hour = parseInt(parts.hour, 10) % 24;
   return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: hour * 60 + parseInt(parts.minute, 10), day: String(parts.weekday).toLowerCase() };
}

/** The epoch of wall time `date` + `minutes` in `tz`. A time a daylight-saving change skips lands an hour later. */
function epochOf(date, minutes, tz) {
   const [y, m, d] = date.split('-').map(Number);
   const guess = Date.UTC(y, m - 1, d) + minutes * MINUTE;
   const offsetAt = (epoch) => {
      const w = wallClock(epoch, tz);
      const [wy, wm, wd] = w.date.split('-').map(Number);
      return Date.UTC(wy, wm - 1, wd) + w.minutes * MINUTE - epoch;
   };
   const first = guess - offsetAt(guess);
   const second = guess - offsetAt(first);
   return second;
}

const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const dayOf = (date) => DAYS[(new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7];
const toEpoch = (t) => (typeof t === 'number' ? t : Date.parse(String(t ?? '')));

/**
 * Is a schedule open at `now`? The rule for the live agent's agentSchedule and every transfer department's schedule:
 *   - no schedule (or no range on any day) → always open
 *   - otherwise open only when `now`, in schedule.timezone (UTC when unset), falls inside one of that day's [open, close)
 * A schedule that cannot be evaluated (an unknown zone) counts as open; `onError(tz, error)` is told.
 */
export function scheduleOpenNow(schedule, now = new Date(), onError = () => {}) {
   if (!schedule || !schedule.hours || typeof schedule.hours !== 'object') {
      return true;
   } else if (!DAYS.some((d) => Array.isArray(schedule.hours[d]) && schedule.hours[d].some((r) => r && r.open && r.close))) {
      return true;
   } else {
      const tz = schedule.timezone || 'UTC';
      try {
         const w = wallClock(now instanceof Date ? now.getTime() : toEpoch(now), tz);
         return validRanges(schedule.hours[w.day]).some((r) => w.minutes >= minutesOf(r.open) && w.minutes < minutesOf(r.close));
      } catch (error) {
         onError(tz, error);
         return true;
      }
   }
}

// ---- service areas ----

/**
 * Does a calendar's zip list cover `zip`? Entries are a zip ('91325'), a prefix with x's ('913xx') or a range
 * ('91301-91311'). No list covers everywhere; no zip given is covered (nothing to filter by).
 */
export function zipCovered(zips, zip) {
   const z = String(zip ?? '').trim().slice(0, 5);
   const list = (Array.isArray(zips) ? zips : []).map((e) => String(e ?? '').trim().toLowerCase()).filter(Boolean);
   if (!list.length || !/^\d{5}$/.test(z)) {
      return true;
   } else {
      return list.some((entry) => {
         const range = /^(\d{5})\s*-\s*(\d{5})$/.exec(entry);
         if (range) {
            return z >= range[1] && z <= range[2];
         } else if (/^[\dx]{5}$/.test(entry)) {
            return [...entry].every((c, i) => c === 'x' || c === z[i]);
         } else {
            return false;
         }
      });
   }
}

// ---- reading what a customer says about time ----

const fold = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.,;!?¡¿]/g, ' ').replace(/\s+/g, ' ').trim();
const WEEKDAY_WORDS = [
   ['mon', ['monday', 'lunes']], ['tue', ['tuesday', 'tues', 'martes']], ['wed', ['wednesday', 'miercoles']],
   ['thu', ['thursday', 'thurs', 'jueves']], ['fri', ['friday', 'viernes']], ['sat', ['saturday', 'sabado']], ['sun', ['sunday', 'domingo']],
];
const MONTH_WORDS = [
   ['january', 'jan', 'enero'], ['february', 'feb', 'febrero'], ['march', 'mar', 'marzo'], ['april', 'apr', 'abril'],
   ['may', 'mayo'], ['june', 'jun', 'junio'], ['july', 'jul', 'julio'], ['august', 'aug', 'agosto'],
   ['september', 'sept', 'sep', 'septiembre', 'setiembre'], ['october', 'oct', 'octubre'], ['november', 'nov', 'noviembre'], ['december', 'dec', 'diciembre'],
];
const PARTS_OF_DAY = [
   [/\b(?:mornings?|(?:por|en|de) la manana|por las mananas)\b/, ['00:00', '12:00']],
   [/\b(?:afternoons?|(?:por|en|de) la tarde|por las tardes)\b/, ['12:00', '17:00']],
   [/\b(?:evenings?|tonight|(?:por|en|de) la noche|por las noches|esta noche)\b/, ['17:00', '24:00']],
];
// hour, minutes, am/pm, and a Spanish part of day said as the am/pm ("a las 5 de la tarde"), consumed with the time
const HOUR = '(\\d{1,2})(?::(\\d{2}))?(?:\\s*(am|pm|a m|p m))?(?:\\s+(de la (?:tarde|noche|manana)))?';

// A time said with a marker: "5", "5pm", "5:30 p.m.", "17:00", "noon". A bare 1-6 is afternoon, 7-11 morning.
function hourOf(h, m, ampm, part) {
   let hour = parseInt(h, 10);
   const minute = m ? parseInt(m, 10) : 0;
   const mark = ampm ? ampm.replace(' ', '') : (/(tarde|noche)$/.test(part || '') ? 'pm' : (/manana$/.test(part || '') ? 'am' : ''));
   if (hour > 23 || minute > 59) {
      return null;
   } else if (mark === 'pm' && hour < 12) {
      hour += 12;
   } else if (mark === 'am' && hour === 12) {
      hour = 0;
   } else if (!mark && hour >= 1 && hour <= 6) {
      hour += 12;
   } else {
      // as said
   }
   return hhmmOf(hour * 60 + minute);
}

/**
 * What a customer said about when, as a constraint for openSlots, or null when nothing in it is a time.
 *   readWhen('Saturday morning', { now, timezone }) → { dates: ['2026-12-12'], from: '00:00', to: '12:00' }
 * English and Spanish: today, tomorrow, weekday names (plural = every one), this/next week, weekend, weekdays, a date
 * ("the 12th", "Dec 12", "12 de diciembre", "12/12"), morning/afternoon/evening, at/after/before/between a time,
 * later ({ later: true }: after the times already offered) and any time ({ any: true }). Dates run `days` ahead (60).
 */
export function readWhen(text, { now = Date.now(), timezone = 'UTC', days = 60 } = {}) {
   let t = ` ${fold(text)} `;
   let today;
   try {
      today = wallClock(toEpoch(now), timezone).date;
   } catch {
      today = new Date(toEpoch(now)).toISOString().slice(0, 10);
   }
   const span = Math.max(1, Math.min(366, Number(days) || 60));
   const horizon = Array.from({ length: span }, (_, i) => addDays(today, i));
   const out = {};
   const take = (re) => { const m = re.exec(t); if (m) { t = t.replace(m[0], ' '); } else { /* not said */ } return m; };
   const addDates = (list) => { out.dates = [...new Set([...(out.dates || []), ...list])].sort(); };

   // times first, so their words ("de la tarde", "a las 5") are not read as days
   const between = take(new RegExp(`\\b(?:between|entre(?: las?)?|from|de(?: las?)?)\\s+${HOUR}\\s*(?:and|to|until|till|-|y(?: las?)?|a(?: las?)?|hasta(?: las?)?)\\s+${HOUR}`));
   if (between) {
      out.from = hourOf(between[1], between[2], between[3], between[4]);
      out.to = hourOf(between[5], between[6], between[7], between[8]);
      if (out.from && out.to && out.from > out.to && !between[3] && !between[4] && parseInt(between[1], 10) <= 12) {
         out.from = hourOf(between[1], between[2], 'am', ''); // "between 9 and 1": 9 AM to 1 PM
      } else {
         // as read
      }
   } else {
      // no range said
   }
   const after = take(new RegExp(`\\b(?:after|despues de(?: las?)?|from|starting at|a partir de(?: las?)?)\\s+${HOUR}`));
   if (after) {
      out.from = hourOf(after[1], after[2], after[3], after[4]);
   } else {
      // no start said
   }
   const before = take(new RegExp(`\\b(?:before|by|until|antes de(?: las?)?|hasta(?: las?)?)\\s+${HOUR}`));
   if (before) {
      out.to = hourOf(before[1], before[2], before[3], before[4]);
   } else {
      // no end said
   }
   if (take(/\b(?:before noon|antes del mediodia)\b/)) {
      out.to = '12:00';
   } else if (take(/\b(?:after noon|despues del mediodia)\b/)) {
      out.from = '12:00';
   } else {
      // no noon bound
   }
   const at = take(new RegExp(`\\b(?:at|around|a las?|tipo|como a las?)\\s+${HOUR}`)) || take(new RegExp(`\\b(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a m|p m)\\b`)) || take(/\b(\d{1,2}):(\d{2})()\b/);
   if (at) {
      out.at = hourOf(at[1], at[2], at[3], at[4]);
   } else if (take(/\b(?:at noon|noon|midday|(?:al|a) mediodia|mediodia)\b/)) {
      out.at = '12:00';
   } else {
      // no exact time
   }
   for (const [re, [from, to]] of PARTS_OF_DAY) {
      if (take(re)) {
         out.from = out.from && out.from > from ? out.from : from;
         out.to = out.to && out.to < to ? out.to : to;
      } else {
         // not this part of the day
      }
   }

   // days
   if (take(/\bpasado manana\b/)) {
      addDates([addDays(today, 2)]);
   } else if (take(/\b(?:tomorrow|manana)\b/)) {
      addDates([addDays(today, 1)]);
   } else {
      // not tomorrow
   }
   if (take(/\b(?:today|hoy|later today|mas tarde hoy)\b/)) {
      addDates([today]);
   } else {
      // not today
   }
   if (take(/\b(?:next week|la semana que viene|la proxima semana|la semana proxima)\b/)) {
      const toMonday = (7 - DAYS.indexOf(dayOf(today))) % 7 || 7;
      addDates(Array.from({ length: 7 }, (_, i) => addDays(today, toMonday + i)));
   } else if (take(/\b(?:this week|esta semana)\b/)) {
      addDates(horizon.slice(0, 7 - DAYS.indexOf(dayOf(today))));
   } else {
      // no week named
   }
   if (take(/\b(?:weekends|los fines de semana)\b/)) {
      addDates(horizon.filter((d) => ['sat', 'sun'].includes(dayOf(d))));
   } else if (take(/\b(?:this weekend|the weekend|weekend|este fin de semana|el fin de semana|fin de semana)\b/)) {
      addDates(horizon.filter((d) => ['sat', 'sun'].includes(dayOf(d))).slice(0, 2));
   } else if (take(/\b(?:weekdays|during the week|entre semana)\b/)) {
      addDates(horizon.filter((d) => !['sat', 'sun'].includes(dayOf(d))));
   } else {
      // no weekend or weekdays
   }
   for (const [day, words] of WEEKDAY_WORDS) {
      for (const word of words) {
         const plural = take(new RegExp(`\\b(?:${word}s|(?:los|todos los) ${word}s?)\\b`));
         const next = plural ? null : take(new RegExp(`\\b(?:next|el proximo|este proximo) ${word}\\b`));
         const single = plural || next ? null : take(new RegExp(`\\b${word}\\b`));
         const matching = horizon.filter((d) => dayOf(d) === day && !(next && d === today));
         if (plural) {
            addDates(matching);
         } else if (next || single) {
            addDates(matching.slice(0, 1));
         } else {
            // not this weekday
         }
      }
   }

   // a date: "december 12", "12 de diciembre", "12/12", "the 12th", "el 12"
   const monthIndex = (word) => MONTH_WORDS.findIndex((names) => names.includes(word));
   const resolve = (month, day) => {
      const year = Number(today.slice(0, 4));
      for (const y of [year, year + 1]) {
         const date = `${y}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
         if (date >= today && new Date(`${date}T00:00:00Z`).getUTCDate() === day) {
            return date;
         } else {
            // past, or no such day this year
         }
      }
      return null;
   };
   const monthWord = MONTH_WORDS.flat().join('|');
   const md = take(new RegExp(`\\b(${monthWord})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`)) || take(new RegExp(`\\b(\\d{1,2})\\s+de\\s+(${monthWord})\\b`));
   const slash = md ? null : take(/\b(\d{1,2})\/(\d{1,2})\b/);
   const nth = md || slash ? null : take(/\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b|\bel (\d{1,2})\b/);
   if (md) {
      const [month, day] = /^\d/.test(md[1]) ? [monthIndex(md[2]), Number(md[1])] : [monthIndex(md[1]), Number(md[2])];
      const date = resolve(month, day);
      if (date) { addDates([date]); } else { /* no such date */ }
   } else if (slash) {
      const date = resolve(Number(slash[1]) - 1, Number(slash[2]));
      if (date) { addDates([date]); } else { /* no such date */ }
   } else if (nth) {
      const day = Number(nth[1] || nth[2]);
      const date = horizon.find((d) => Number(d.slice(8)) === day);
      if (date) { addDates([date]); } else { /* not within the horizon */ }
   } else {
      // no date
   }

   if (take(/\b(?:later|something later|mas tarde|otro dia|another day|other times?|otra hora|otras horas)\b/)) {
      out.later = true;
   } else {
      // not later
   }
   if (take(/\b(?:any ?time|whenever|anything|asap|as soon as possible|earliest|first available|cuando sea|cualquier (?:dia|hora|momento)|lo antes posible|lo mas pronto posible)\b/)) {
      out.any = true;
   } else {
      // no "any time"
   }
   for (const key of ['from', 'to', 'at']) {
      if (out[key] === null) { delete out[key]; } else { /* read */ }
   }
   return Object.keys(out).length ? out : null;
}

// ---- open times ----

/**
 * Up to `count` open times, earliest first, as [{ key, calendar, date, start, end, from, to, label, label_es }]
 * (start/end ISO; from/to wall time in the zone; label for a button or a list).
 *
 *   hours     the business schedule; a calendar with its own `schedule` uses that instead
 *   calendars [{ key, name?, schedule?, zips?, skills? }]; none = one unnamed calendar
 *   service   { length, buffer?, time: 'exact' | 'window', step? (exact, default 30), windows? [{open, close}] (window),
 *               per? (jobs per window per calendar, default 1), avail: 'check' | 'accept', notice? (minutes),
 *               ahead? (days, default 30), skill? }
 *   busy      [{ calendar, start, end }] existing bookings (ignored when avail is 'accept')
 *   preference readWhen's result, plus notBefore (epoch or ISO) for "later"
 *   zip, calendar  the customer's zip; the calendar they picked
 * A slot fits a preference when it starts inside its dates and from/to (a window when it overlaps from/to). The first
 * calendar (in the order given) with room takes the slot; a time two calendars share is offered once.
 */
export function openSlots({ hours, calendars, service, busy = [], preference = null, now = Date.now(), zip = '', calendar = '', count = 3 } = {}) {
   const svc = service || {};
   const tz = hours?.timezone || 'UTC';
   const nowMs = toEpoch(now);
   const length = Math.max(5, Number(svc.length) || 60);
   const buffer = Math.max(0, Number(svc.buffer) || 0);
   const step = Math.max(5, Number(svc.step) || 30);
   const per = Math.max(1, Number(svc.per) || 1);
   const earliest = nowMs + Math.max(0, Number(svc.notice) || 0) * MINUTE;
   const ahead = Math.max(1, Math.min(366, Number(svc.ahead) || 30));
   const pref = preference && typeof preference === 'object' ? preference : {};
   const notBefore = pref.notBefore !== undefined ? toEpoch(pref.notBefore) : NaN;
   const wantFrom = pref.at ? minutesOf(pref.at) : (pref.from && HHMM.test(pref.from) ? minutesOf(pref.from) : 0);
   const wantTo = pref.at ? minutesOf(pref.at) + 1 : (pref.to === '24:00' ? 1440 : (pref.to && HHMM.test(pref.to) ? minutesOf(pref.to) : 1440));
   const wantDates = Array.isArray(pref.dates) && pref.dates.length ? new Set(pref.dates) : null;
   const skill = String(svc.skill || '').toLowerCase();
   const cals = (Array.isArray(calendars) && calendars.length ? calendars : [{ key: '' }]).filter((c) =>
      c && (!calendar || c.key === calendar) && zipCovered(c.zips, zip) &&
      (!skill || (Array.isArray(c.skills) && c.skills.some((s) => String(s).toLowerCase() === skill))));
   const bookings = (svc.avail === 'accept' ? [] : (Array.isArray(busy) ? busy : []))
      .map((b) => ({ calendar: b?.calendar ?? '', start: toEpoch(b?.start), end: toEpoch(b?.end) }))
      .filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end));
   const today = wallClock(nowMs, tz).date;
   const slots = [];
   const seen = new Set();
   for (let i = 0; i <= ahead && slots.length < count; i++) {
      const date = addDays(today, i);
      if (wantDates && !wantDates.has(date)) {
         continue;
      } else {
         // a day to look at
      }
      // candidate [from, to) wall-minute spans this day, before any calendar's own hours
      const spans = [];
      if (svc.time === 'window') {
         for (const w of validRanges(svc.windows)) {
            const from = minutesOf(w.open), to = minutesOf(w.close);
            if (from < wantTo && to > wantFrom) { spans.push([from, to]); } else { /* outside the preference */ }
         }
      } else {
         for (let from = 0; from + length <= 1440; from += step) {
            if (from >= wantFrom && from < wantTo) { spans.push([from, from + length]); } else { /* outside the preference */ }
         }
      }
      for (const [from, to] of spans) {
         const start = epochOf(date, from, tz);
         const end = epochOf(date, to, tz);
         if (start < earliest || (Number.isFinite(notBefore) && start < notBefore) || seen.has(start)) {
            continue;
         } else {
            // in the future, after the notice
         }
         const taker = cals.find((c) => {
            const ranges = validRanges((c.schedule?.hours ? c.schedule : hours)?.hours?.[dayOf(date)]);
            const inHours = ranges.some((r) => from >= minutesOf(r.open) && to <= minutesOf(r.close));
            const mine = bookings.filter((b) => b.calendar === (c.key ?? ''));
            if (!inHours) {
               return false;
            } else if (svc.avail === 'accept') {
               return true;
            } else if (svc.time === 'window') {
               return mine.filter((b) => b.start >= start && b.start < end).length < per;
            } else {
               return !mine.some((b) => b.start < end + buffer * MINUTE && start < b.end + buffer * MINUTE);
            }
         });
         if (taker) {
            seen.add(start);
            const slot = { key: '', calendar: taker.key ?? '', date, start: new Date(start).toISOString(), end: new Date(end).toISOString(), from: hhmmOf(from), to: hhmmOf(to), window: svc.time === 'window' };
            slot.key = `${date}T${slot.from}${slot.calendar ? `@${slot.calendar}` : ''}`;
            slot.label = slotToWords(slot, 'en', today);
            slot.label_es = slotToWords(slot, 'es', today);
            slots.push(slot);
            if (slots.length >= count) { break; } else { /* room for more */ }
         } else {
            // no calendar has room
         }
      }
   }
   return slots;
}

/**
 * A slot in words: "tomorrow at 9:15 AM", "Tuesday, December 8, between 8 AM and 12 PM" / "mañana a las 9:15", "el
 * martes 8 de diciembre entre las 8:00 y las 12:00". `today` ('YYYY-MM-DD') turns today and tomorrow into words.
 */
export function slotToWords(slot, lang = 'en', today = '') {
   const L = lang === 'es' ? 'es' : 'en';
   if (!slot || !/^\d{4}-\d{2}-\d{2}$/.test(String(slot.date || '')) || !HHMM.test(String(slot.from || ''))) {
      return '';
   } else {
      const [, m, d] = slot.date.split('-').map(Number);
      const name = DAY_NAMES[L][dayOf(slot.date)];
      const relative = today && slot.date === today ? (L === 'es' ? 'hoy' : 'today') : (today && slot.date === addDays(today, 1) ? (L === 'es' ? 'mañana' : 'tomorrow') : '');
      const day = relative || (L === 'es' ? `el ${name} ${d} de ${MONTH_NAMES.es[m - 1]}` : `${name}, ${MONTH_NAMES.en[m - 1]} ${d}`);
      const art = (hhmm) => (L === 'es' ? `${minutesOf(hhmm) >= 60 && minutesOf(hhmm) < 120 ? 'la' : 'las'} ${clock(hhmm, L)}` : clock(hhmm, L));
      if (slot.window && HHMM.test(String(slot.to || ''))) {
         return L === 'es' ? `${day} entre ${art(slot.from)} y ${art(slot.to)}` : `${day}${relative ? '' : ','} between ${art(slot.from)} and ${art(slot.to)}`;
      } else {
         return L === 'es' ? `${day} a ${art(slot.from)}` : `${day} at ${art(slot.from)}`;
      }
   }
}

/** Today's date in `timezone` ('YYYY-MM-DD'), the `today` slotToWords takes; '' for an unknown zone. */
export function todayIn(timezone = 'UTC', now = Date.now()) {
   try {
      return wallClock(toEpoch(now), timezone || 'UTC').date;
   } catch (error) {
      return '';
   }
}

/** Whole minutes from `now` until `time` (ISO or epoch), negative once it has passed: a change cutoff. */
export function minutesUntil(time, now = Date.now()) {
   return Math.floor((toEpoch(time) - toEpoch(now)) / MINUTE);
}

/**
 * Has `days` business days passed since `time` (ISO or epoch)? A business day is Monday to Friday, minus `holidays` ('MM-DD', every
 * year, or 'YYYY-MM-DD'), and ends at `cutoff` in `timezone`. A time at or after the cutoff, or on a day off, counts from the next
 * business day: with a 17:00 cutoff and 1 day, Friday 3 PM has passed Monday 5 PM; Friday 6 PM and Saturday, Tuesday 5 PM. False when
 * the time, the zone or the cutoff cannot be read.
 */
export function businessDaysPassed(time, { days = 1, cutoff = '17:00', timezone = 'UTC', holidays = [] } = {}, now = Date.now()) {
   const since = toEpoch(time);
   if (!Number.isFinite(since) || !HHMM.test(cutoff) || !Number.isInteger(days) || days < 0 || days > 60) {
      return false;
   } else {
      const off = Array.isArray(holidays) ? holidays : [];
      const working = (date) => !['sat', 'sun'].includes(dayOf(date)) && !off.includes(date) && !off.includes(date.slice(5));
      const next = (date) => { let d = addDays(date, 1); while (!working(d)) d = addDays(d, 1); return d; };
      try {
         const w = wallClock(since, timezone);
         let date = working(w.date) && w.minutes < minutesOf(cutoff) ? w.date : next(w.date);
         for (let i = 0; i < days; i++) date = next(date);
         return toEpoch(now) >= epochOf(date, minutesOf(cutoff), timezone);
      } catch (error) {
         return false;
      }
   }
}
