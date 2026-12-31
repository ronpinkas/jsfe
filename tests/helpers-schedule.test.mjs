// jsfe/helpers schedule.js — schedules, service areas, reading a time preference, open times, a slot in words.
//   node tests/helpers-schedule.test.mjs
import assert from 'node:assert/strict';
import { agentHoursText, hoursPhrase, scheduleOpenNow, zipCovered, readWhen, whenOptions, openSlots, slotToWords, todayIn, minutesUntil, businessDaysPassed } from '../dist/helpers/schedule.js';
import { STANDARD_FUNCTIONS } from '../dist/helpers/index.js';

let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, what); checks++; };
const r = (open, close) => [{ open, close }];
const PT = 'America/Los_Angeles';

// ---- hours as words, open now (moved from hy-rag-lambdas foundation/voice/agent-hours.js, same results) ----
const collections = { timezone: PT, hours: { mon: r('09:00', '19:00'), tue: r('09:00', '19:00'), wed: r('09:00', '19:00'), thu: r('10:00', '19:00'), fri: r('10:00', '19:00'), sat: r('09:00', '15:00') } };
eq(agentHoursText(collections, 'en'), 'Our agents are available Monday through Wednesday 9 AM to 7 PM, Thursday and Friday 10 AM to 7 PM, and Saturday 9 AM to 3 PM, Pacific time.', 'agent hours, English');
eq(agentHoursText(collections, 'es'), 'Nuestros agentes están disponibles de lunes a miércoles de 9:00 a 19:00, jueves y viernes de 10:00 a 19:00, y sábado de 9:00 a 15:00, hora del Pacífico.', 'agent hours, Spanish');
for (const s of [undefined, null, {}, { hours: {} }, { hours: { mon: [] } }, { hours: { mon: [{ open: '', close: '' }] } }]) {
   eq(agentHoursText(s, 'en'), '', 'no hours: nothing to say');
}
eq(agentHoursText({ hours: { mon: [{ open: '9am', close: '5pm' }], tue: r('09:00', '17:00') } }, 'en'), 'Our agents are available Tuesday 9 AM to 5 PM.', 'malformed range skipped');
const everyDay = { timezone: PT, hours: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, r('09:00', '17:00')])) };
eq(hoursPhrase(everyDay, 'en'), 'every day from 9 AM to 5 PM, Pacific time', 'department phrase, every day');
eq(hoursPhrase(everyDay, 'es'), 'todos los días de 9:00 a 17:00, hora del Pacífico', 'department phrase, Spanish');
eq(scheduleOpenNow(null), true, 'no schedule: open');
eq(scheduleOpenNow(collections, new Date('2026-12-09T18:00:00Z')), true, 'Wednesday 10 AM PT: open');
eq(scheduleOpenNow(collections, new Date('2026-12-09T03:30:00Z')), false, 'Tuesday 7:30 PM PT: closed at the close');
eq(scheduleOpenNow(collections, new Date('2026-12-13T19:00:00Z')), false, 'Sunday: closed');
eq(scheduleOpenNow(collections, new Date('2026-12-10T08:00:00Z')), false, 'Thursday midnight Pacific (08:00 UTC): closed');
let told = '';
eq(scheduleOpenNow({ timezone: 'Mars/Base', hours: { mon: r('09:00', '17:00') } }, new Date(), (tz) => { told = tz; }), true, 'unknown zone: open, and told');
eq(told, 'Mars/Base', 'the zone named');

// ---- service areas ----
eq(zipCovered(['913xx'], '91325'), true, 'prefix');
eq(zipCovered(['913xx'], '91425'), false, 'other prefix');
eq(zipCovered(['91301-91311'], '91305'), true, 'range');
eq(zipCovered(['91301-91311'], '91312'), false, 'past the range');
eq(zipCovered(['90210'], '90210-1234'), true, 'zip+4 reads as its zip');
eq(zipCovered([], '91325'), true, 'no list: everywhere');
eq(zipCovered(['913xx'], ''), true, 'no zip: nothing to filter by');

// ---- reading a time preference ----
const NOW = '2026-12-09T18:00:00Z'; // Wednesday, December 9, 10 AM Pacific
const when = (text) => readWhen(text, { now: NOW, timezone: PT });
eq(when('Saturday morning'), { dates: ['2026-12-12'], from: '00:00', to: '12:00' }, 'Saturday morning');
eq(when('el sábado por la mañana'), { dates: ['2026-12-12'], from: '00:00', to: '12:00' }, 'sábado por la mañana');
eq(when('tomorrow afternoon'), { dates: ['2026-12-10'], from: '12:00', to: '17:00' }, 'tomorrow afternoon');
eq(when('mañana por la tarde'), { dates: ['2026-12-10'], from: '12:00', to: '17:00' }, 'mañana por la tarde');
eq(when('mañana por la mañana'), { dates: ['2026-12-10'], from: '00:00', to: '12:00' }, 'mañana por la mañana');
eq(when('pasado mañana'), { dates: ['2026-12-11'] }, 'pasado mañana');
eq(when('after 5 on weekdays').from, '17:00', 'after 5: afternoon by default');
eq(when('after 5 on weekdays').dates.length, 43, 'weekdays across 60 days');
eq(when('después de las 5 de la tarde'), { from: '17:00' }, 'después de las 5 de la tarde: one bound, not two');
eq(when('before noon'), { to: '12:00' }, 'before noon');
eq(when('between 9 and 1'), { from: '09:00', to: '13:00' }, 'between 9 and 1');
eq(when('entre las 10 y las 2'), { from: '10:00', to: '14:00' }, 'entre las 10 y las 2');
eq(when('Friday at 10'), { dates: ['2026-12-11'], at: '10:00' }, 'Friday at 10');
eq(when('a las 3 de la tarde el jueves'), { dates: ['2026-12-10'], at: '15:00' }, 'a las 3 de la tarde el jueves');
eq(when('at 7pm'), { at: '19:00' }, 'am/pm said');
eq(when('9:30'), { at: '09:30' }, 'a clock time alone');
eq(when('next Wednesday'), { dates: ['2026-12-16'] }, 'next Wednesday: not today');
eq(when('Wednesday'), { dates: ['2026-12-09'] }, 'Wednesday said on a Wednesday: today');
eq(when('next week'), { dates: ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20'] }, 'next week');
eq(when('this weekend'), { dates: ['2026-12-12', '2026-12-13'] }, 'this weekend');
eq(when('el fin de semana'), { dates: ['2026-12-12', '2026-12-13'] }, 'el fin de semana');
eq(when('December 18'), { dates: ['2026-12-18'] }, 'December 18');
eq(when('the 18th'), { dates: ['2026-12-18'] }, 'the 18th');
eq(when('18 de diciembre'), { dates: ['2026-12-18'] }, '18 de diciembre');
eq(when('January 4'), { dates: ['2027-01-04'] }, 'a month past now is next year');
eq(when('12/1'), { dates: ['2027-12-01'] }, 'a past date this year is next year');
eq(when('the 3rd'), { dates: ['2027-01-03'] }, 'a day of the month already past: next month');
eq(when('something later'), { later: true }, 'later');
eq(when('más tarde'), { later: true }, 'más tarde');
eq(when('any time'), { any: true }, 'any time');
eq(when('lo antes posible'), { any: true }, 'lo antes posible');
eq(when('Mondays'), { dates: ['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01'] }, 'every Monday within 60 days (to Feb 6)');
eq(when('I need my AC fixed'), null, 'nothing about time');
eq(when('may I come in'), null, 'a month word without a day is not a date');
eq(when(''), null, 'nothing');

// ---- whole: every word read, or the ranker reads it (owner 2026-12-28). A piece of a phrase is never the answer ----
const whole = (text) => readWhen(text, { now: NOW, timezone: PT, whole: true });
const span = (text) => { const d = whole(text)?.dates; return d ? [d[0], d.at(-1)] : null; };
for (const text of ['January 5th', 'the 5th of January', '5 January', 'January fifth', '1/5/27', '2027-01-05', 'el 5 de enero', 'el cinco de enero de 2027', 'can I do January 5?']) {
   eq(whole(text), { dates: ['2027-01-05'] }, `one date: ${text}`);
}
for (const [text, day] of [['Tuesday the 22nd', '2026-12-22'], ['Tuesday, December 22, 2026', '2026-12-22'], ['martes 22 de diciembre', '2026-12-22'], ['the twenty-second', '2026-12-22'], ['the day after tomorrow', '2026-12-11'],
   ['in 10 days', '2026-12-19'], ['a week from Friday', '2026-12-18'], ['three weeks from Monday', '2027-01-04'], ['Friday next week', '2026-12-18'], ['el viernes de la próxima semana', '2026-12-18'],
   ['Christmas Eve', '2026-12-24'], ['the day before Christmas Eve', '2026-12-23']]) {
   eq(whole(text), { dates: [day] }, `one day: ${text}`);
}
for (const [text, from, to] of [['next week', '2026-12-14', '2026-12-20'], ['anything next week', '2026-12-14', '2026-12-20'], ['the week after next', '2026-12-21', '2026-12-27'], ['la semana después de la próxima', '2026-12-21', '2026-12-27'],
   ['in two weeks', '2026-12-21', '2026-12-27'], ['the week of the 21st', '2026-12-21', '2026-12-27'], ['next month', '2027-01-01', '2027-01-31'], ['el mes que viene', '2027-01-01', '2027-01-31'], ['in January', '2027-01-01', '2027-01-31'], ['January', '2027-01-01', '2027-01-31'],
   ['late January', '2027-01-22', '2027-01-31'], ['a principios de enero', '2027-01-01', '2027-01-10'], ['end of the month', '2026-12-25', '2026-12-31'], ['before Christmas', '2026-12-09', '2026-12-24']]) {
   eq(span(text), [from, to], `a span: ${text}`);
}
eq(span('after Christmas')[0], '2026-12-26', 'after Christmas');
eq(span('después de las fiestas')[0], '2027-01-02', 'after the holidays: past New Year');
eq(whole('Mondays in January').dates, ['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25'], 'a weekday inside a month');
// what is said together must name the same days; it is never widened to the larger of them (Codex review 2026-12-28)
for (const [text, day] of [['the 15th of next month', '2027-01-15'], ['the 18th next week', '2026-12-18'], ['el 15 el próximo mes', '2027-01-15'], ['el 15 del próximo mes', '2027-01-15'], ['el 15 del mes que viene', '2027-01-15'], ['el 18 de la próxima semana', '2026-12-18'], ['the 5th in January', '2027-01-05'], ['January 5 in January', '2027-01-05'],
   ['Friday the 18th next week', '2026-12-18'], ['the 31st of next month', '2027-01-31'], ['today this week', '2026-12-09'], ['Saturday this weekend', '2026-12-12']]) {
   eq(whole(text), { dates: [day] }, `one day in its period: ${text}`);
}
for (const text of ['Monday this week', 'January 5th next week', 'the 31st next week', 'Friday the 25th next week', 'after Christmas next week', 'tomorrow next week', 'Friday or next week', 'the 15th or next week', 'the 20th or later',
   'Friday this weekend', 'before December 1']) {
   eq(whole(text), null, `no days in common, or two readings: ${text}`);
}
eq(when('el viernes siete de noviembre')?.dates?.length > 0, true, 'a loose read still reports the days of a slip: a form that only asks whether a day was said keeps it');
// twelve and the hours after it end a morning (Codex review 2026-12-28, second round)
const FRI = ['2026-12-11'];
for (const [text, want] of [['Friday morning between 9 and 12', { from: '09:00', to: '12:00', dates: FRI }], ['Friday morning before 12', { from: '00:00', to: '12:00', dates: FRI }], ['El viernes por la mañana entre 9 y 12', { from: '09:00', to: '12:00', dates: FRI }],
   ['Friday between 9 and 12 in the morning', { from: '09:00', to: '12:00', dates: FRI }], ['el viernes entre las 9 y las 12 de la mañana', { from: '09:00', to: '12:00', dates: FRI }], ['Friday morning between 10 and 1', { from: '10:00', to: '13:00', dates: FRI }],
   ['Friday morning until 1', { from: '00:00', to: '13:00', dates: FRI }], ['before 6 in the morning', { from: '00:00', to: '06:00' }], ['between 5 and 7 in the morning', { from: '05:00', to: '07:00' }], ['between 9 am and 12 pm', { from: '09:00', to: '12:00' }],
   ['between 12 am and 6 am', { from: '00:00', to: '06:00' }], ['after 12 in the afternoon', { from: '12:00', to: '17:00' }], ['between 8 and 12 at night', { from: '20:00', to: '24:00' }], ['Friday morning after 10', { from: '10:00', to: '12:00', dates: FRI }]]) {
   eq(whole(text), want, `the end of a part of the day: ${text}`);
}
// days that each have their own time are asked, never crossed; one time for all of them is one preference
for (const text of ['tomorrow morning or Friday afternoon', 'mañana por la mañana o el viernes por la tarde', 'tomorrow at 9 or Friday at 2', 'tomorrow between 9 and 12 or Friday between 1 and 3', 'tomorrow morning, Friday afternoon',
   'Monday or Tuesday morning or Friday afternoon', 'mañana a las 9 y el viernes a las 2', 'tomorrow morning or Friday after 3']) {
   eq(whole(text), { either: true, dates: [] }, `each day its own time: ${text}`);
}
eq(whole('tomorrow or Friday morning'), { from: '00:00', to: '12:00', dates: ['2026-12-10', '2026-12-11'] }, 'one time for both days');
eq(whole('Friday morning or afternoon'), { from: '00:00', to: '17:00', dates: FRI }, 'one day, either part');
eq(whole('Friday morning or Friday afternoon'), null, 'the same day twice: the ranker picks Friday, either part');
eq(span('after March 1')[0], '2027-03-02', 'a bound past the 60 days read keeps its date');
for (const [text, want] of [['Friday at 8 in the evening', { at: '20:00', dates: ['2026-12-11'] }], ['el viernes a las 8 por la noche', { at: '20:00', dates: ['2026-12-11'] }], ['at 8 in the morning', { at: '08:00' }],
   ['at 2 in the morning', { at: '02:00' }], ['between 6 and 8 in the evening', { from: '18:00', to: '20:00' }], ['between 9 and 1 in the afternoon', { from: '09:00', to: '13:00' }], ['after 8 at night', { from: '20:00', to: '24:00' }],
   ['morning or afternoon', { from: '00:00', to: '17:00' }], ['tonight at 8', { at: '20:00', dates: ['2026-12-09'] }]]) {
   eq(whole(text), want, `the hour in its part of the day: ${text}`);
}
for (const text of ['not this week', 'not Friday', 'Friday week', 'another day', 'otro día', 'the first week of January', 'after Friday', 'January 5 or 6', 'from Monday to Wednesday', 'February 30', 'Monday, December 22', 'after 5 may work', 'the second', 'the second one']) {
   eq(whole(text), null, `left to the ranker: ${text}`);
}
{
   const options = whenOptions({ now: NOW, timezone: PT, days: 60 }), of = (key) => options.find((o) => o.key === key);
   eq(of('day:2026-12-11').label, 'Friday, December 11 (the day after tomorrow)', 'a day option: its weekday and date');
   eq(of('week:2026-12-21').preference.dates.length, 7, 'a week option');
   eq(of('month:2027-01').preference.dates.length, 31, 'a month option');
   eq(of('date').parameters[0].name, 'date', 'a date further out: its day is extracted');
   eq([of('later').preference, of('any').preference, of('other').preference], [{ later: true }, { any: true }, {}], 'later, any, another day');
   eq(whenOptions({ now: NOW, timezone: PT, days: 14 }).some((o) => o.key.startsWith('month:')), false, 'nothing past the booking window');
   // a date the words name is a choice of its own, past the days listed and past the booking window (owner 2026-12-30: "move it to Friday January 22")
   const far = whenOptions({ now: NOW, timezone: PT, days: 14, saidDates: ['2027-01-22'] }).find((o) => o.key === 'day:2027-01-22');
   eq([far?.label, far?.preference.dates.join()], ['Friday, January 22', '2027-01-22'], 'the named date is offered by name');
   eq(whenOptions({ now: NOW, timezone: PT, days: 14, saidDates: ['2027-01-22', '2027-01-23'] }).some((o) => o.key === 'day:2027-01-22'), false, 'several days are a week, a month or a range, never one of them');
   eq(whenOptions({ now: NOW, timezone: PT, days: 14, saidDates: ['2020-01-22'] }).some((o) => o.key === 'day:2020-01-22'), false, 'a past date is not offered');
}

// ---- open times ----
const hours = { timezone: PT, hours: { mon: r('08:00', '17:00'), tue: r('08:00', '17:00'), wed: r('08:00', '17:00'), thu: r('08:00', '17:00'), fri: r('08:00', '17:00'), sat: r('09:00', '13:00') } };
const keys = (slots) => slots.map((s) => s.key);

// A. professional services: exact times, customer picks, a busy calendar
const doctors = [{ key: 'lee', name: 'Dr. Lee' }, { key: 'patel', name: 'Dr. Patel', schedule: { hours: { thu: r('12:00', '17:00') } } }];
const visit = { length: 60, buffer: 10, time: 'exact', step: 15, avail: 'check', notice: 240, ahead: 60 };
eq(openSlots({ hours, calendars: doctors, service: visit, now: NOW, preference: { dates: [] } }), [], 'no matching day is no opening, never every day');
eq(keys(openSlots({ hours, calendars: doctors, service: visit, now: NOW, calendar: 'lee' })), ['2026-12-09T14:00@lee', '2026-12-09T14:15@lee', '2026-12-09T14:30@lee'], '4 h notice from 10 AM: 2 PM first');
eq(keys(openSlots({ hours, calendars: doctors, service: visit, now: NOW, calendar: 'lee', busy: [{ calendar: 'lee', start: '2026-12-09T22:30:00Z', end: '2026-12-09T23:30:00Z' }] })),
   ['2026-12-09T15:45@lee', '2026-12-09T16:00@lee', '2026-12-10T08:00@lee'], 'a 2:30-3:30 booking plus 10 min buffers: 3:45 and 4:00, then tomorrow');
eq(keys(openSlots({ hours, calendars: doctors, service: visit, now: NOW, calendar: 'patel', preference: when('Thursday') })), ['2026-12-10T12:00@patel', '2026-12-10T12:15@patel', '2026-12-10T12:30@patel'], 'a calendar\'s own hours');
eq(keys(openSlots({ hours, calendars: doctors, service: visit, now: NOW, preference: when('Thursday at 1') })), ['2026-12-10T13:00@lee'], 'an exact time: one slot, first calendar with room');
eq(keys(openSlots({ hours, calendars: doctors, service: visit, now: NOW, calendar: 'lee', preference: { notBefore: '2026-12-11T08:00:00Z' } }))[0], '2026-12-11T08:00@lee', 'later: after the times offered');

// B. on-site service: arrival windows, jobs per window, zip and skill
const crews = [{ key: 'north', zips: ['913xx'], skills: ['HVAC'] }, { key: 'south', zips: ['914xx'], skills: ['HVAC', 'plumbing'] }];
const ac = { length: 90, buffer: 30, time: 'window', windows: [{ open: '08:00', close: '12:00' }, { open: '12:00', close: '16:00' }], per: 2, avail: 'check', notice: 120, ahead: 14, skill: 'hvac' };
const full = (day, from) => [0, 1].map(() => ({ calendar: 'north', start: `${day}T${from}:00Z`, end: `${day}T${from}:00Z` }));
eq(keys(openSlots({ hours, calendars: crews, service: ac, now: NOW, zip: '91325' })), ['2026-12-09T12:00@north', '2026-12-10T08:00@north', '2026-12-10T12:00@north'], 'the morning window has started: the afternoon one first');
eq(keys(openSlots({ hours, calendars: crews, service: ac, now: NOW, zip: '91325', busy: full('2026-12-09', '20') })), ['2026-12-10T08:00@north', '2026-12-10T12:00@north', '2026-12-11T08:00@north'], 'two jobs in the afternoon window: full');
eq(keys(openSlots({ hours, calendars: crews, service: { ...ac, skill: 'plumbing' }, now: NOW, zip: '91325' })), [], 'no crew in the area has the skill');
eq(keys(openSlots({ hours, calendars: crews, service: ac, now: NOW, zip: '90210' })), [], 'outside the service area');
eq(keys(openSlots({ hours, calendars: crews, service: ac, now: NOW, zip: '91425', preference: when('Saturday morning') })), [], 'Saturday 9-1 holds no full 8-12 window');
eq(openSlots({ hours, calendars: crews, service: ac, now: NOW, zip: '91325' })[1].label, 'tomorrow between 8 AM and 12 PM', 'a window as words');

// C. home improvement estimate: accept the customer's time, office assigns later
const estimators = [{ key: 'mike', zips: ['913xx'] }, { key: 'ana', zips: ['900xx', '902xx'] }];
const estimate = { length: 90, time: 'exact', step: 60, avail: 'accept', notice: 1440, ahead: 21 };
const sat10 = openSlots({ hours, calendars: estimators, service: estimate, now: NOW, zip: '91325', preference: when('Saturday morning'), busy: [{ calendar: 'mike', start: '2026-12-12T17:00:00Z', end: '2026-12-12T20:00:00Z' }] });
eq(keys(sat10), ['2026-12-12T09:00@mike', '2026-12-12T10:00@mike', '2026-12-12T11:00@mike'], 'accept: bookings do not block; inside Saturday hours');
eq(sat10[1].start, '2026-12-12T18:00:00.000Z', '10 AM Pacific in UTC');
eq(keys(openSlots({ hours, calendars: estimators, service: estimate, now: NOW, zip: '91325', preference: when('tomorrow') })), ['2026-12-10T10:00@mike', '2026-12-10T11:00@mike', '2026-12-10T12:00@mike'], '24 h notice from 10 AM: tomorrow from 10 AM');
eq(keys(openSlots({ hours, calendars: estimators, service: estimate, now: NOW, zip: '91325', preference: when('tomorrow after 3') })), ['2026-12-10T15:00@mike'], 'after 3, and 90 minutes must end by 5');
eq(openSlots({ hours, service: estimate, now: NOW }).length, 3, 'no calendars: one unnamed calendar');
eq(openSlots({ hours, service: estimate, now: NOW })[0].calendar, '', 'unnamed');
eq(openSlots({ service: estimate, now: NOW }), [], 'no business hours: nothing to book');

// daylight saving: Sunday 2027-03-14 springs forward; Monday 8 AM is 15:00Z, the Friday before is 16:00Z
const dst = openSlots({ hours, service: { length: 60, time: 'exact', step: 60, avail: 'accept', ahead: 10 }, now: '2027-03-12T08:00:00Z', preference: { dates: ['2027-03-12', '2027-03-15'], at: '08:00' }, count: 5 });
eq(dst.map((s) => s.start), ['2027-03-12T16:00:00.000Z', '2027-03-15T15:00:00.000Z'], '8 AM on both sides of the change');

// ---- a slot in words ----
const slot = { date: '2026-12-15', from: '09:15', to: '10:15' };
eq(slotToWords(slot), 'Tuesday, December 15 at 9:15 AM', 'exact, English');
eq(slotToWords(slot, 'es'), 'el martes 15 de diciembre a las 9:15', 'exact, Spanish');
eq(slotToWords({ date: '2026-12-15', from: '13:00', to: '14:00' }, 'es'), 'el martes 15 de diciembre a las 13:00', 'las 13:00');
eq(slotToWords({ date: '2026-12-15', from: '01:30', to: '02:30' }, 'es'), 'el martes 15 de diciembre a la 1:30', 'la 1:30');
eq(slotToWords({ date: '2026-12-10', from: '08:00', to: '12:00', window: true }, 'en', '2026-12-09'), 'tomorrow between 8 AM and 12 PM', 'tomorrow, window');
eq(slotToWords({ date: '2026-12-09', from: '12:00', to: '16:00', window: true }, 'es', '2026-12-09'), 'hoy entre las 12:00 y las 16:00', 'hoy, window');
eq(slotToWords({ date: '2026-12-15', from: '08:00', to: '12:00', window: true }), 'Tuesday, December 15, between 8 AM and 12 PM', 'a date, window');
eq(slotToWords(null), '', 'nothing');

// today in the business's zone, and minutes to a booking (the change cutoff)
eq(todayIn('America/Los_Angeles', Date.parse('2026-12-10T07:30:00Z')), '2026-12-09', 'still the 9th in Los Angeles');
eq(todayIn('America/Los_Angeles', Date.parse('2026-12-10T08:30:00Z')), '2026-12-10', 'the 10th past midnight Pacific');
eq(todayIn('Not/AZone', Date.parse('2026-12-10T08:30:00Z')), '', 'an unknown zone');
eq(minutesUntil('2026-12-10T18:00:00Z', Date.parse('2026-12-09T18:00:00Z')), 1440, 'a day ahead');
eq(minutesUntil('2026-12-09T17:00:00Z', Date.parse('2026-12-09T18:00:00Z')), -60, 'passed');

// one business day, 5 PM Pacific cutoff (owner 2026-12-22)
const biz = { days: 1, cutoff: '17:00', timezone: 'America/Los_Angeles', holidays: ['12-25', '01-01'] };
const passed = (from, at, o = biz) => businessDaysPassed(from, o, Date.parse(at));
eq(passed('2026-12-11T15:00-08:00', '2026-12-14T16:59-08:00'), false, 'Friday 3 PM, Monday 4:59 PM: not yet');
eq(passed('2026-12-11T15:00-08:00', '2026-12-14T17:00-08:00'), true, 'Friday 3 PM, Monday 5 PM: passed');
eq(passed('2026-12-11T17:00-08:00', '2026-12-15T16:59-08:00'), false, 'Friday 5 PM counts from Monday');
eq(passed('2026-12-12T09:00-08:00', '2026-12-15T17:00-08:00'), true, 'Saturday counts from Monday');
eq(passed('2026-12-24T12:00-08:00', '2026-12-25T18:00-08:00'), false, 'a holiday is no business day');
eq(passed('2026-12-24T12:00-08:00', '2026-12-28T17:00-08:00'), true, 'the Monday after it is');
eq(passed('2027-03-12T12:00-08:00', '2027-03-15T17:00-07:00'), true, 'across the daylight-saving change');
eq([passed('soon', '2026-12-28T17:00Z'), passed('2026-12-01T12:00Z', '2026-12-28T17:00Z', { ...biz, timezone: 'Not/AZone' }), passed('2026-12-01T12:00Z', '2026-12-28T17:00Z', { ...biz, cutoff: '5pm' })], [false, false, false], 'unreadable: false');

// the flow-callable ones are standard functions
for (const name of ['hoursPhrase', 'scheduleOpenNow', 'zipCovered', 'readWhen', 'whenOptions', 'openSlots', 'slotToWords', 'todayIn', 'minutesUntil', 'businessDaysPassed']) {
   eq(typeof STANDARD_FUNCTIONS[name], 'function', `${name} is a standard function`);
}
console.log(`schedule: ${checks} checks passed`);
