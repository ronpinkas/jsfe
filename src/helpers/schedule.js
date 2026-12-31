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
   [/\b(?:evenings?|tonight|(?:at )?nights?|(?:por|en|de) la noche|por las noches|esta noche)\b/, ['17:00', '24:00']],
];
// Holidays with one fixed date, said as that date ("after Christmas"); "the holidays" end with New Year's Day.
const HOLIDAYS = [
   [/\b(?:christmas eve|nochebuena)\b/, 'december 24'], [/\b(?:christmas(?: day)?|navidad)\b(?! week)/, 'december 25'],
   [/\b(?:new years? eve|nochevieja|fin de ano)\b/, 'december 31'], [/\b(?:(?:the )?new years?(?: day)?|ano nuevo|(?<=(?:after|despues de) )(?:the holidays|las fiestas))\b/, 'january 1'],
];
const COUNT_WORDS = { a: 1,  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, un: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, diez: 10, quince: 15 };
// Days of the month as a caller says them ("January fifth", "el veintidós de diciembre"), in the fold's spelling.
const ONES_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth'];
const DAY_WORDS = {
   ...Object.fromEntries([...ONES_EN, 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'].map((w, i) => [w, i + 1])),
   ...Object.fromEntries(ONES_EN.map((w, i) => [`twenty ${w}`, i + 21])), thirtieth: 30, 'thirty first': 31,
   ...Object.fromEntries(['primero', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciseis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
      'veintiuno', 'veintidos', 'veintitres', 'veinticuatro', 'veinticinco', 'veintiseis', 'veintisiete', 'veintiocho', 'veintinueve', 'treinta', 'treinta y uno'].map((w, i) => [w, i + 1])),
};
const DAY_WORD = Object.keys(DAY_WORDS).sort((a, b) => b.length - a.length).join('|');
// Words around a day or time that never change which one it is. A word not here (not, but, before, last, other...) sends the reply to the ranker.
const WHEN_FILLER = new Set(('a an the on in at for to of and or by this i im id we you my it is be would will like want need prefer could can do does have has get got come take make book ' +
   'please thanks thank ok okay yes yeah sure hi hello maybe how about what works work good great fine best better perfect instead sometime some time day me us if possible only just then there anything ' +
   'el la los las un una en por para de a al que y o este esta me nos lo le es seria sea quiero quisiera puedo puede pueden podria tiene tienen hay si claro favor gracias mejor bien perfecto dia hora solo queda viene ' +
   'venir ir gustaria necesito prefiero cita').split(' '));
// hour, minutes, am/pm, and a Spanish part of day said as the am/pm ("a las 5 de la tarde"), consumed with the time
const HOUR = '(\\d{1,2})(?::(\\d{2}))?(?:\\s*(am|pm|a m|p m))?(?:\\s+(de la (?:tarde|noche|manana)|in the (?:morning|afternoon|evening)|at night))?';

// A time said with a marker: "5", "5pm", "5:30 p.m.", "17:00", "noon". A bare 1-6 is afternoon, 7-11 morning. Twelve said with a part
// of the day is noon, at night midnight; only "12 am" is the start of the day.
function hourOf(h, m, ampm, part) {
   let hour = parseInt(h, 10);
   const minute = m ? parseInt(m, 10) : 0;
   const mark = ampm ? ampm.replace(' ', '') : (/(tarde|noche|afternoon|evening|night)$/.test(part || '') ? 'pm' : (/(manana|morning)$/.test(part || '') ? 'am' : ''));
   if (hour > 23 || minute > 59) {
      return null;
   } else if (hour === 12 && part && !ampm) {
      return /(noche|evening|night)$/.test(part) ? '24:00' : hhmmOf(720 + minute);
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

// A weekday without an explicit date belongs to the week under discussion, even when only Monday was offered.
// Across weeks use only dates actually in the request or offer. Never manufacture a date in the past.
function discussedDays(contextDates, today) {
   const dates = [...new Set(contextDates || [])].filter(d => d >= today).sort();
   if (!dates.length) return [];
   const monday = addDays(dates[0], -DAYS.indexOf(dayOf(dates[0])));
   if (dates.at(-1) >= addDays(monday, 7)) return dates;
   return DAYS.map((_, i) => addDays(monday, i)).filter(d => d >= today);
}

/**
 * The days, weeks and months a caller may mean, as the ranker's choices, for words readWhen({whole:true}) does not read. Each has
 * the preference it stands for: { dates } | { later } | { any } | {} (another day, not said which: it is asked). `date` is a date further
 * out, whose day the ranker's argument extraction gives as YYYY-MM-DD. `saidDates`: what readWhen found in the words; a single date is
 * offered by name, however far out ("move it to Friday January 22" was taken for any day of that week).
 */
export function whenOptions({ now = Date.now(), timezone = 'UTC', days = 60, contextDates, saidDates } = {}) {
   const today = todayIn(timezone, now);
   const span = Math.max(7, Math.min(120, Number(days) || 60));
   const calendarDate = date => `${MONTH_NAMES.en[Number(date.slice(5, 7)) - 1]} ${Number(date.slice(8))}`;
   const named = date => `${DAY_NAMES.en[dayOf(date)]}, ${calendarDate(date)}`;
   const run = (from, to) => { const out = []; for (let d = from; d <= to; d = addDays(d, 1)) { out.push(d); } return out; };
   const last = addDays(today, span);
   const options = [];
   const discussed = discussedDays(contextDates, today);
   const dates = new Set(run(today, addDays(today, Math.min(span, 20))));
   if (discussed.length <= 7) {
      for (const date of discussed) if (date <= last) dates.add(date);
   }
   if (saidDates?.length === 1 && saidDates[0] >= today) dates.add(saidDates[0]);
   for (const date of dates) {
      const near = { [today]: ' (today)', [addDays(today, 1)]: ' (tomorrow)', [addDays(today, 2)]: ' (the day after tomorrow)' }[date] || '';
      // Keep every explicit calendar date available. Only the discussed date claims the bare weekday.
      const same = discussed.filter(d => dayOf(d) === dayOf(date));
      const label = !same.length ? named(date) : same.length === 1 && same[0] === date
         ? DAY_NAMES.en[dayOf(date)] + ' or ' + calendarDate(date) : calendarDate(date);
      options.push({ key: `day:${date}`, label: label + near, preference: { dates: [date] } });
   }
   for (const day of DAYS) {
      const matches = discussed.filter(d => dayOf(d) === day);
      if (matches.length > 1) options.push({ key: 'weekday:' + day, label: DAY_NAMES.en[day] + ' without a date', preference: { dates: [], clarify: matches } });
   }
   const monday = addDays(today, 7 - DAYS.indexOf(dayOf(today)));
   for (let w = 0, start = monday; start <= last && w < 9; w++, start = addDays(start, 7)) {
      const near = ['next week', 'the week after next'][w];
      options.push({ key: `week:${start}`, label: `any day of the week of ${named(start)} to ${named(addDays(start, 6))}${near ? ` (${near})` : ''}`, preference: { dates: run(start, addDays(start, 6)) } });
   }
   for (let m = 1; m <= 3; m++) {
      const index = Number(today.slice(5, 7)) - 1 + m;
      const first = `${Number(today.slice(0, 4)) + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
      if (first > last) { break; } else { /* within reach */ }
      options.push({ key: `month:${first.slice(0, 7)}`, label: `any day in ${MONTH_NAMES.en[index % 12]}${m === 1 ? ' (next month)' : ''}, no week named`, preference: { dates: run(first, addDays(first, 30)).filter((d) => d.slice(0, 7) === first.slice(0, 7)) } });
   }
   options.push({ key: 'date', label: 'one specific date, given by its month and day or counted from a day, that no single day above names', parameters: [{ name: 'date', type: 'string', description: `The date the caller asks for, as YYYY-MM-DD. Today is ${named(today)}, ${today.slice(0, 4)}; a month and day already past is next year's.` }], preference: null });
   options.push({ key: 'later', label: 'a later time than those offered, naming no day', preference: { later: true } });
   options.push({ key: 'any', label: 'the soonest opening, or any time at all', preference: { any: true } });
   options.push({ key: 'other', label: 'another day, with no hint of which day, week, month, holiday or number of days', preference: {} });
   return options;
}

/**
 * What a customer said about when, as a constraint for openSlots, or null when nothing in it is a time.
 *   readWhen('Saturday morning', { now, timezone }) → { dates: ['2026-12-12'], from: '00:00', to: '12:00' }
 * English and Spanish: today, tomorrow, weekday names (plural = every one), this/next week, weekend, weekdays, a date
 * ("the 12th", "Dec 12", "12 de diciembre", "12/12"), morning/afternoon/evening, at/after/before/between a time,
 * later ({ later: true }: after the times already offered) and any time ({ any: true }). Dates run `days` ahead (60).
 * `whole: true` (owner 2026-12-28): null unless every word is accounted for and the days said agree, so a piece of a phrase is never the answer ("a week
 * from Friday" is not Friday, "not this week" is not this week). What it does not read is for the ranker (whenOptions). Days that each
 * have their own time ("tomorrow morning or Friday afternoon") are { either: true, dates: [] }, which no time fits: ask which one first.
 */
export function readWhen(text, { now = Date.now(), timezone = 'UTC', days = 60, whole = false, contextDates } = {}) {
   let t = HOLIDAYS.reduce((said, [re, date]) => said.replace(re, date), ` ${fold(text).replace(/([a-z])-(?=[a-z])/g, '$1 ').replace(/['’]/g, '')} `);
   // "tomorrow morning or Friday afternoon": each day has its own time, and one preference holds one time. Never crossed; asked.
   if (whole) {
      const clauses = String(text ?? '').split(/[,;]/).flatMap((piece) => fold(piece).split(/\b(?:or|o|and|y|but|pero)\b(?!\s*(?:a )?(?:las? )?\d)/))
         .map((piece) => readWhen(piece, { now, timezone, days, contextDates })).filter((read) => read && read.dates && (read.from || read.to || read.at));
      const differ = (key) => new Set(clauses.map((read) => JSON.stringify(key(read)))).size > 1;
      if (differ((read) => read.dates) && differ((read) => [read.from, read.to, read.at])) { return { either: true, dates: [] }; } else { /* one time for the days said */ }
   } else {
      // only which days were said
   }
   if (MONTH_WORDS.flat().includes(t.trim())) { t = ` in${t}`; } else { /* a month alone is that month */ }
   let misread = false; // a date that does not exist or contradicts its weekday: `whole` leaves it to the ranker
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
   // An hour said without am or pm takes the part of the day said with it: "at 8 in the evening" is 20:00.
   const parts = PARTS_OF_DAY.filter(([re]) => re.test(t)).map(([, range]) => range);
   const said = parts.length === 1 ? { '00:00': 'morning', '12:00': 'afternoon', '17:00': 'evening' }[parts[0][0]] : '';
   const hour = (h, m, ampm, part) => hourOf(h, m, ampm, part || said);
   // the end of a time: "Friday morning between 10 and 1" ends at 1 PM, an hour the morning has already passed
   const end = ([h, m, ampm, part], start) => {
      const read = hour(h, m, ampm, part);
      return read && read <= start && said === 'morning' && !ampm && !part ? hourOf(h, m, '', '') : read;
   };

   // times first, so their words ("de la tarde", "a las 5") are not read as days
   const between = take(new RegExp(`\\b(?:between|entre(?: las?)?|from|de(?: las?)?)\\s+${HOUR}\\s*(?:and|to|until|till|-|y(?: las?)?|a(?: las?)?|hasta(?: las?)?)\\s+${HOUR}`));
   if (between) {
      out.from = hour(between[1], between[2], between[3], between[4]);
      out.to = end(between.slice(5, 9), out.from || '');
      if (out.from && out.to && out.from > out.to && !between[3] && !between[4] && parseInt(between[1], 10) <= 12) {
         out.from = hour(between[1], between[2], 'am', ''); // "between 9 and 1": 9 AM to 1 PM
      } else {
         // as read
      }
   } else {
      // no range said
   }
   const after = take(new RegExp(`\\b(?:after|despues de(?: las?)?|from|starting at|a partir de(?: las?)?)\\s+${HOUR}`));
   if (after) {
      out.from = hour(after[1], after[2], after[3], after[4]);
   } else {
      // no start said
   }
   const before = take(new RegExp(`\\b(?:before|by|until|antes de(?: las?)?|hasta(?: las?)?)\\s+${HOUR}`));
   if (before) {
      out.to = end(before.slice(1, 5), out.from || '04:59');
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
      out.at = hour(at[1], at[2], at[3], at[4]);
   } else if (take(/\b(?:at noon|noon|midday|(?:al|a) mediodia|mediodia)\b/)) {
      out.at = '12:00';
   } else {
      // no exact time
   }
   const tonight = /\b(?:tonight|esta noche)\b/.test(t);
   PARTS_OF_DAY.forEach(([re]) => take(re));
   if (parts.length && !out.at) {
      const [from, to] = [parts.map(([f]) => f).sort()[0], parts.map(([, u]) => u).sort().at(-1)];
      if (!out.from && (!out.to || from < out.to)) { out.from = from; } else { /* a start was said */ }
      if (!out.to && to > out.from) { out.to = to; } else { /* an end was said */ }
   } else {
      // no part of the day, or the exact time already carries it
   }

   // Days. Each thing said is one set of days: `exact` (tomorrow, a date), `weekdays`, `within` (a week, a month). They are the same
   // days said twice ("Friday the 18th next week"), so together they are the days all of them allow; sets that allow none in
   // common contradict each other or were misread, and are never widened to the larger one (owner 2026-12-28).
   const joined = /\b(?:or|and|o|y)\b/.test(t);
   const exact = [];
   const addDates = (list) => { exact.push(list); };
   if (take(/\b(?:pasado manana|(?:the )?day after tomorrow)\b/)) {
      addDates([addDays(today, 2)]);
   } else if (take(/\b(?:tomorrow|manana)\b/)) {
      addDates([addDays(today, 1)]);
   } else {
      // not tomorrow
   }
   if (take(/\b(?:today|hoy|later today|mas tarde hoy)\b/) || tonight) {
      addDates([today]);
   } else {
      // not today
   }
   const monday = addDays(today, 7 - DAYS.indexOf(dayOf(today)));
   const discussed = discussedDays(contextDates, today);
   const weekFrom = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => d >= today);
   const weekOf = (date) => weekFrom(addDays(date, -DAYS.indexOf(dayOf(date))));

   // one date: "december 12", "the 12th of december", "january fifth", "12 de diciembre", "12/12", "2026-12-12", "the 12th", "el 12",
   // with its weekday or year when said
   const monthIndex = (word) => MONTH_WORDS.findIndex((names) => names.includes(word));
   const dayNumber = (word) => DAY_WORDS[word] || Number(word);
   const singleDays = WEEKDAY_WORDS.filter(([, words]) => words.some((w) => new RegExp(`\\b${w}\\b`).test(t))).map(([day]) => day);
   const resolve = (month, day, said) => {
      const year = Number(today.slice(0, 4));
      const years = said ? [said.length === 2 ? 2000 + Number(said) : Number(said)] : [year, year + 1];
      for (const y of years) {
         const date = `${y}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
         if (month >= 0 && month < 12 && date >= today && new Date(`${date}T00:00:00Z`).getUTCDate() === day) {
            return date;
         } else {
            // past, or no such day this year
         }
      }
      return null;
   };
   const monthWord = MONTH_WORDS.flat().join('|');
   const sureMonth = MONTH_WORDS.flat().filter((w) => !['may', 'march', 'mar'].includes(w)).join('|'); // "after 5 may work" is no date
   const YEAR = '(?:\\s+(?:del? )?(20\\d{2}))?';
   const side = take(new RegExp(`\\b((?:the |el |un )?(?:day|dia) )?(?:(after|despues del?)|(before|antes del?))\\s+(?=(?:the |el )?(?:(?:${monthWord}) (?:the )?(?:\\d|${DAY_WORD})|\\d{1,2}(?:st|nd|rd|th)\\b|\\d{1,2} de [a-z]))`));
   const weekNamed = take(/(?<!(?:first|second|third|fourth|last|1st|2nd|3rd|4th) )\b(?:the )?week of\b|\b(?:la )?semana del?\b(?=\s*(?:lunes |martes |miercoles |jueves |viernes |sabado |domingo )?(?:\d|[a-z]+ de ))/);
   const md = take(new RegExp(`\\b(${monthWord})\\s+(?:the )?(?:(\\d{1,2})(?:st|nd|rd|th)?|(${DAY_WORD}))\\b(?!:)${YEAR}`));
   const dm = md ? null : take(new RegExp(`\\b(?:(\\d{1,2})(?:st|nd|rd|th)?|(${DAY_WORD}))\\s+(?:of|de)\\s+(${monthWord})\\b${YEAR}`)) || take(new RegExp(`\\b(?:(\\d{1,2})(?:st|nd|rd|th)?|(${DAY_WORD}))\\s+(${sureMonth})\\b${YEAR}`));
   const isoDay = md || dm ? null : take(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
   const slash = md || dm || isoDay ? null : take(/\b(\d{1,2})\/(\d{1,2})(?:\/(20\d{2}|\d{2}))?\b/);
   // spelled, "the first", "the second" and "the third" are places in an offer, not days
   const nth = md || dm || isoDay || slash ? null : take(/\b(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\b|\bel (\d{1,2})\b/) || take(new RegExp(`\\b(?:the|el) (?!first|second|third|primero|dos\\b|tres\\b)(${DAY_WORD})\\b`));
   let named = null;
   if (md) {
      named = resolve(monthIndex(md[1]), dayNumber(md[2] || md[3]), md[4]);
   } else if (dm) {
      named = resolve(monthIndex(dm[3]), dayNumber(dm[1] || dm[2]), dm[4]);
   } else if (isoDay) {
      named = resolve(Number(isoDay[2]) - 1, Number(isoDay[3]), isoDay[1]);
   } else if (slash) {
      named = resolve(Number(slash[1]) - 1, Number(slash[2]), slash[3]);
   } else if (nth) {
      const day = dayNumber(nth[1] || nth[2] || nth[3]);
      named = horizon.find((d) => Number(d.slice(8)) === day && (singleDays.length !== 1 || dayOf(d) === singleDays[0])) || horizon.find((d) => Number(d.slice(8)) === day) || null;
   } else {
      // no date
   }
   const numbered = nth ? dayNumber(nth[1] || nth[2] || nth[3]) : 0; // a day of the month whose month is `within`, else the next one
   if ((md || dm || isoDay || slash || nth) && !named) { misread = true; } else { /* no date, or a real one */ }

   // a week or a month; a weekday said with it is that weekday in it ("Friday of next week")
   let within = null;
   const count = '(\\d{1,2}|' + Object.keys(COUNT_WORDS).join('|') + ')';
   const ahead = take(new RegExp(`\\b(?:in|en|dentro de) ${count} (days?|weeks?|dias?|semanas?)\\b`)) || take(new RegExp(`\\b${count} (days?|weeks?) from (?:now|today)\\b`));
   // "a week from Friday", "three weeks from Monday", "two weeks from tomorrow": one day
   const counted = ahead ? null : take(new RegExp(`\\b${count} weeks? from (tomorrow|${WEEKDAY_WORDS.flatMap(([, words]) => words).join('|')})\\b`));
   // part of a month, or all of it: "end of the month", "late January", "a principios de enero", "in January"
   const part = ahead || counted ? null : take(new RegExp(`\\b(?:(early|beginning of|a principios de|principios de)|(mid|middle of|a mediados de|mediados de)|(late|(?:the )?end of|a fin(?:ales)? de|fin(?:ales)? de)|(?:sometime )?(?:in|en))\\s+(?:(the month|mes)|(next month|(?:el )?(?:proximo mes|mes que viene))|(${monthWord}))\\b(?! \\d)`));
   if (counted) {
      const day = (WEEKDAY_WORDS.find(([, words]) => words.includes(counted[2])) || [])[0];
      addDates([addDays(day ? horizon.find((d) => dayOf(d) === day) : addDays(today, 1), 7 * (COUNT_WORDS[counted[1]] || Number(counted[1])))]);
   } else if (part) {
      const thisMonth = Number(today.slice(5, 7)) - 1;
      const month = part[4] ? thisMonth : part[5] ? (thisMonth + 1) % 12 : monthIndex(part[6]);
      const first = `${Number(today.slice(0, 4)) + (month < thisMonth ? 1 : 0)}-${String(month + 1).padStart(2, '0')}-01`;
      const all = Array.from({ length: 31 }, (_, i) => addDays(first, i)).filter((d) => d.slice(0, 7) === first.slice(0, 7) && d >= today);
      const from = part[2] ? 11 : part[3] ? all.length && Number(all.at(-1).slice(8)) - (/late/.test(part[3]) ? 9 : 6) : 1;
      const to = part[1] ? 10 : part[2] ? 20 : 31;
      within = all.filter((d) => Number(d.slice(8)) >= from && Number(d.slice(8)) <= to);
      misread = misread || !within.length;
   } else {
      // no counted weekday, no part of a month
   }
   if (ahead) {
      const n = COUNT_WORDS[ahead[1]] || Number(ahead[1]);
      const date = addDays(today, /^(?:day|dia)/.test(ahead[2]) ? n : n * 7);
      // so many weeks ahead is that week, never one exact day
      if (/^(?:day|dia)/.test(ahead[2])) { addDates([date]); } else { within = weekOf(date); }
   } else if (take(/\b(?:the )?week after next(?: week)?\b|\b(?:la )?(?:semana (?:despues de|siguiente a)|subsiguiente a) la (?:proxima(?: semana)?|semana proxima|(?:semana )?que viene)\b|\bla semana subsiguiente\b/)) {
      within = weekFrom(addDays(monday, 7));
   } else if (discussed.length && take(/\b(?:the week after|la semana siguiente)\b/)) {
      within = weekOf(addDays(discussed.at(-1), 7));
   } else if (take(/\b(?:next week|(?:de )?la semana que viene|(?:de )?la proxima semana|(?:de )?la semana proxima)\b/)) {
      within = weekFrom(monday);
   } else if (take(/\b(?:this week|esta semana)\b/)) {
      within = horizon.slice(0, 7 - DAYS.indexOf(dayOf(today)));
   } else if (take(/\b(?:next month|d?el mes que viene|d?el proximo mes|d?el mes proximo)\b/)) {
      const next = addDays(`${today.slice(0, 8)}01`, 31).slice(0, 8);
      within = Array.from({ length: 31 }, (_, i) => addDays(`${next}01`, i)).filter((d) => d.startsWith(next));
   } else {
      // no week or month named
   }
   if (numbered && within) {
      named = within.find((d) => Number(d.slice(8)) === numbered) || null;
      misread = misread || !named;
   } else {
      // the date as read
   }
   if (named && side && !side[1]) {
      // after a date is open-ended, however far off; before one is a bound only when it is near
      const near = named <= horizon.at(-1);
      if (side[2]) { exact.push(Array.from({ length: span }, (_, i) => addDays(named, i + 1))); } else if (near) { exact.push(horizon.filter((d) => d < named)); } else { misread = true; }
   } else if (named) {
      exact.push(side ? [addDays(named, side[2] ? 1 : -1)] : weekNamed ? weekOf(named) : [named]);
   } else {
      misread = misread || !!weekNamed || !!side;
   }

   const weekdays = [];
   const pool = exact.length ? [...new Set([...exact.flat(), ...horizon])].sort() : within || horizon;
   const every = exact.length > 0 && !joined; // with a date, a weekday only says which day the date is
   if (take(/\b(?:weekends|los fines de semana)\b/)) {
      weekdays.push(pool.filter((d) => ['sat', 'sun'].includes(dayOf(d))));
   } else if (take(/\b(?:this weekend|the weekend|weekend|este fin de semana|el fin de semana|fin de semana)\b/)) {
      weekdays.push(pool.filter((d) => ['sat', 'sun'].includes(dayOf(d))).slice(0, 2));
   } else if (take(/\b(?:(?:any |a )?weekdays?|during the week|entre semana)\b/)) {
      weekdays.push(pool.filter((d) => !['sat', 'sun'].includes(dayOf(d))));
   } else {
      // no weekend or weekdays
   }
   const weekend = weekdays.length && !joined ? [weekdays.pop()] : []; // "Saturday this weekend" is both, not either
   for (const [day, words] of WEEKDAY_WORDS) {
      for (const word of words) {
         const plural = take(new RegExp(`\\b(?:${word}s|(?:los|todos los) ${word}s?)\\b`));
         const next = plural ? null : take(new RegExp(`\\b(?:next|el proximo|este proximo) ${word}\\b`));
         const current = plural || next ? null : take(new RegExp(`\\b(?:this|este) ${word}\\b`));
         const single = plural || next ? null : current || take(new RegExp(`\\b${word}\\b`));
         const matching = pool.filter((d) => dayOf(d) === day && !(next && d === today));
         if (plural || (single && (within || every))) {
            weekdays.push(matching);
         } else if (next || single) {
            const contextual = single && !current && !exact.length ? discussed.filter(d => dayOf(d) === day) : [];
            if (contextual.length > 1) out.clarify = contextual;
            // A bare weekday that is today: the same day next week, for the offer to use when today has no time left.
            if (contextDates && single && !current && !exact.length && day === dayOf(today) && !(contextual.length && contextual[0] !== today)) out.next = addDays(today, 7);
            weekdays.push(contextual.length ? contextual : matching.slice(0, 1));
         } else {
            // not this weekday
         }
      }
   }
   // "tomorrow or Friday" and "Friday or Saturday next week" are either; "Friday or next week" is not one set of days: the ranker's.
   const either = [...weekend, ...(weekdays.length ? [[...new Set(weekdays.flat())]] : [])];
   const sets = joined && !within ? [[...exact, ...either].flat()].filter((set) => set.length) : [...exact, ...either, ...(within ? [within] : [])];
   if (joined && within && (exact.length || weekdays.length === 1)) { misread = true; } else { /* one set of days */ }
   if (sets.length && !misread) {
      const days = [...new Set(sets[0])].filter((d) => sets.every((set) => set.includes(d))).sort();
      if (days.length) { out.dates = days; } else { misread = true; }
   } else {
      // no day said, or one that was misread
   }

   if (take(whole ? /\b(?:later|something later|algo mas tarde|mas tarde)\b/ : /\b(?:later|something later|mas tarde|otro dia|another day|other times?|otra hora|otras horas)\b/)) {
      out.later = true;
   } else {
      // not later
   }
   if (take(/\b(?:any ?time|whenever|anything|asap|as soon as possible|earliest|first available|cuando sea|cualquier (?:dia|hora|momento)|lo antes posible|lo mas pronto posible)\b/)) {
      out.any = true;
   } else {
      // no "any time"
   }
   // a date "or later" is not that date alone
   if (out.later && exact.length) { misread = true; } else { /* later alone, or in a week */ }
   // Without `whole` the question is only which days were said, so days that contradict each other are all reported.
   const mentioned = [...new Set([...exact, ...weekdays, ...(within ? [within] : [])].flat())].sort();
   if (!whole && misread && mentioned.length) { out.dates = mentioned; } else { /* the days they agree on, or a strict read */ }
   if (whole && (misread || t.split(' ').some((word) => word && !WHEN_FILLER.has(word)))) {
      return null;
   } else {
      // every word read, or a piece is enough
   }
   // "anything next week" is next week, not any time at all
   if (out.any && (out.dates || out.from || out.to || out.at)) { delete out.any; } else { /* any time, or a preference alone */ }
   for (const key of ['from', 'to', 'at']) {
      if (out[key] === null) { delete out[key]; } else { /* read */ }
   }
   if (out.clarify) out.dates = [];
   if (out.next && !(out.dates && out.dates.length === 1 && out.dates[0] === today)) delete out.next;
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
export function openSlots({ hours, calendars, service, busy = [], preference = null, now = Date.now(), zip = '', calendar = '', count = 3, nearby = false } = {}) {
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
   const wantDates = Array.isArray(pref.dates) ? new Set(pref.dates) : null; // an empty list matches no day, never every day
   const nearest = nearby && pref.at && wantDates?.size === 1;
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
            if (nearest || (from < wantTo && to > wantFrom)) { spans.push([from, to]); } else { /* outside the preference */ }
         }
      } else {
         for (let from = 0; from + length <= 1440; from += step) {
            if (nearest || (from >= wantFrom && from < wantTo)) { spans.push([from, from + length]); } else { /* outside the preference */ }
         }
      }
      // One requested clock time on one day. Try that slot first, then the nearest alternatives on the same day.
      const fits = ([from, to]) => svc.time === 'window' ? from <= wantFrom && wantFrom < to : from === wantFrom;
      if (nearest) {
         const distance = span => fits(span) ? -1 : Math.abs(span[0] - wantFrom);
         spans.sort((a, b) => distance(a) - distance(b));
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
            if (slots.length >= count || (nearest && fits([from, to]))) { break; } else { /* room for more */ }
         } else {
            // no calendar has room
         }
      }
   }
   return nearest ? slots.sort((a, b) => a.from.localeCompare(b.from)) : slots;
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
