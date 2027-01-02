// jsfe/helpers contact.js — a contact in a customer's answer.
//   node tests/helpers-contact.test.mjs
import assert from 'node:assert/strict';
import { readEmail, emailAttempt, readPhone, readIdentifier, last4, maskEmail, callerTextNumber, textDestination, readInternationalPhone, callerIsInternational } from '../dist/helpers/contact.js';

let checks = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, what); checks++; };
eq(readEmail('my email is Ron@Example.com.'), 'ron@example.com', 'in a sentence, lowercased, trailing period dropped');
eq(readEmail('juan at gmail dot com'), 'juan@gmail.com', 'spoken');
eq(readEmail('j u a n arroba gmail punto com'), 'juan@gmail.com', 'spelled, Spanish');
eq(readEmail('J u a, n p, e r. E z 1985@gm a i l.com.'), 'juanperez1985@gmail.com', 'spelled with commas and a period, the domain spelled too (prod 2026-10-28)');
eq(readEmail('j u a n @ y a h o o . c o m'), 'juan@yahoo.com', 'a spelled top-level domain');
eq(readEmail('maria@hot mail.com.mx'), 'maria@hotmail.com.mx', 'a domain in two pieces, two-level top-level domain');
eq(readEmail('juan@gmail.com and my phone is 555'), 'juan@gmail.com', 'words after the domain are not joined to it');
eq(readEmail('juan@gmail.com y ya'), 'juan@gmail.com', 'single letters after the domain are not joined to it');
eq(readEmail('my email is ron'), '', 'no address');
eq(readEmail('a@b'), '', 'no domain');
// A local part spoken in several pieces keeps every piece (dev voice calls 2026-10-13 lost all but the last).
eq(readEmail('J. A Garcia at aura.com.'), 'jagarcia@aura.com', 'initials then a name');
eq(readEmail('Maria jose@gmail.com.'), 'mariajose@gmail.com', 'two words before the @');
eq(readEmail('J? A g a r, c i a at i.com.'), 'jagarcia@i.com', 'spelled across punctuation');
eq(readEmail('send it to bob@gmail.com'), 'bob@gmail.com', 'a filler phrase is not part of it');
eq(readEmail('mi correo es juan perez arroba gmail punto com'), 'juanperez@gmail.com', 'Spanish filler');
eq(readEmail('it is jane.doe@gmail.com'), 'jane.doe@gmail.com', 'a typed address keeps its dots');
eq(readEmail('Yes, ann@x.com'), 'ann@x.com', 'a leading yes is not part of it');
// Real prod answers (2026-10-13/14) the earlier reader cut down to their last piece
eq(readEmail('Rivera punto Luis 93@gmail.com'), 'rivera.luis93@gmail.com', 'spoken dot inside the name');
eq(readEmail('correo electrónico Raúl Jiménez Ortega 31@gmail.com'), 'rauljimenezortega31@gmail.com', 'accents dropped');
eq(readEmail('En el correo es Lucia campo@790@gmail.com.'), 'luciacampo790@gmail.com', 'a stray @ inside the name');
eq(readEmail('hola, es maria at hotmail dot com'), 'maria@hotmail.com', 'a greeting is not part of it');
eq(readEmail('my email address is j u a n at gmail dot com'), 'juan@gmail.com', 'spelled after a filler phrase');
// how speech engines write the commonest providers (prod 2026-11-10..17); gmail alone is gmail.com (owner 2026-11-17)
eq(readEmail('Juana Perez 12 34 at gmail.'), 'juanaperez1234@gmail.com', 'gmail with no ending is gmail.com (prod 2026-11-17)');
eq(readEmail('Anna07@Gmail.'), 'anna07@gmail.com', 'typed @Gmail with no ending');
eq(readEmail('j u a n x 3 at g mail.'), 'juanx3@gmail.com', '"g mail"');
eq(readEmail('JP at Gmail com.'), 'jp@gmail.com', '"Gmail com" without the dot');
eq(readEmail('MariaElenaLopez@Gmaildot.'), 'mariaelenalopez@gmail.com', '"Gmaildot"');
eq(readEmail('Castillo Mónica 22 Gmail punto com.'), 'castillomonica22@gmail.com', 'the "at" dropped by the speech engine, the ending said');
eq(readEmail('I am giving you the email, Smith Laura 4 5 6 Gmail dot com.'), 'smithlaura456@gmail.com', 'dropped "at" after a lead-in');
eq(readEmail('juan arroba gmail punt com'), 'juan@gmail.com', '"punt"');
eq(readEmail('juan arroba gmail ponto com'), 'juan@gmail.com', '"ponto"');
eq(readEmail('juan at hotmail dot con'), 'juan@hotmail.com', 'a misheard ending of a known provider');
eq(readEmail('8 4 Gmail punto com.'), '', 'digits alone before a guessed @ are the end of an address given across turns');
eq(readEmail('9 11 at Gmail.'), '', 'digits alone before a completed gmail');
eq(readEmail('Send it to my Gmail dot com.'), '', 'no name');
eq(readEmail('arroba Gmail punt com.'), '', 'a leading arroba is no name');
eq(readEmail('J d o e 7 7 at Yahoo'), '', 'yahoo without its ending is not guessed (country domains)');
eq(readEmail('juan at gmail.co'), 'juan@gmail.co', 'a stated ending other than a misheard .com is kept');
eq(emailAttempt('J d o e 7 7 at Yahoo'), true, 'an email attempt');
eq(emailAttempt('Lucia G Gómez número 5 arroba punto com.'), true, 'arroba is an email attempt');
eq(emailAttempt('I am at home 213 555'), false, '"at" alone is not');
eq(readPhone('(213) 555-0147'), '2135550147', 'formatted');
eq(readPhone('1 213 555 0147'), '2135550147', 'leading 1');
eq(readPhone('555-0147'), '', 'seven digits is not a phone');
eq(readIdentifier('my account is 5603521', '^5\\d{6,7}$'), { kind: 'account', value: '5603521' }, 'the tenant account shape');
eq(readIdentifier('213-555-0147', '^5\\d{6,7}$'), { kind: 'phone', value: '2135550147' }, 'a phone');
eq(readIdentifier('juan at gmail dot com'), { kind: 'email', value: 'juan@gmail.com' }, 'a spoken email');
eq(readIdentifier('yes'), null, 'nothing');
eq(readIdentifier('5603521', '['), null, 'an invalid pattern identifies no account');
// last4: spaced on a call, plain otherwise; any value
eq(last4('2135550147', true), '0, 1, 4, 7', 'voice: one by one');
eq(last4('2135550147', false), '0147', 'text: as written');
eq(last4(56035214, false), '5214', 'a number');
eq(last4('', true), '', 'empty');
eq(last4(undefined, false), '', 'undefined');
// maskEmail: said back without reading it all out
eq(maskEmail('Ann.Lee@Gmail.com', true), 'starting with a, n, at gmail.com', 'voice, English');
eq(maskEmail('ann@gmail.com', true, 'es'), 'que empieza con a, n, arroba gmail.com', 'voice, Spanish');
eq(maskEmail('ann@gmail.com', false), 'an***@gmail.com', 'written');
eq(maskEmail('a@x.com', true), 'starting with a, at x.com', 'a one-letter name');
eq(maskEmail('not an email', true), '', 'not an email');
eq(maskEmail(undefined, false), '', 'undefined');
// callerTextNumber / textDestination: one rule for offering TEXT and for sending one
const CALL = { voice: true, twilioNumber: '+12135550100' };
eq(callerTextNumber({ ...CALL, callerId: '+12135550147' }), '2135550147', 'a US caller on a call');
eq(callerTextNumber({ ...CALL, callerId: '+525512345678' }), '', 'a Mexican number: never texted (was cut to 5512345678)');
eq(callerTextNumber({ ...CALL, callerId: '+12135550147', otpUndeliverableTo: '2135550147' }), '', 'a line a code could not reach');
eq(callerTextNumber({ ...CALL, voice: false, callerId: '+12135550147' }), '', 'not on a call');
eq(callerTextNumber({ voice: true, callerId: '+12135550147' }), '', 'no sender');
eq(textDestination({ ...CALL, callerId: '+12135550147', otp_cell_number: '3235550123' }), '3235550123', 'the verified cell first');
eq(textDestination({ ...CALL, callerId: '+525512345678', otp_cell_number: '' }), '', 'no verified cell, a foreign caller: nowhere');
eq(textDestination({ twilioNumber: '+12135550100', otp_cell_number: '3235550123' }), '3235550123', 'a verified cell on a text channel');
// readInternationalPhone / callerIsInternational: a number from outside the US / Canada is recognised, not ignored
eq(readInternationalPhone('525512345678.'), '525512345678', 'Mexico, said without a prefix (12 digits)');
eq(readInternationalPhone('Plus 525512345678.'), '525512345678', '"plus"');
eq(readInternationalPhone('+52 551 234 5678'), '525512345678', 'typed with +');
eq(readInternationalPhone('00 52 551 234 5678'), '525512345678', 'the 00 call prefix');
eq(readInternationalPhone('+44 20 7946 0958'), '442079460958', 'UK');
eq(readInternationalPhone('2135550147'), '', 'a US number is readPhone\'s');
eq(readInternationalPhone('1 213 555 0147'), '', 'a US number with 1');
eq(readInternationalPhone('56035214'), '', 'an account number');
eq(readInternationalPhone('4111111111111111'), '', 'a card number (16 digits, no prefix)');
eq(readInternationalPhone('ann@gmail.com'), '', 'an email');
eq(readIdentifier('+52 551 234 5678', '^5\\d{6,7}$'), { kind: 'international_phone', value: '525512345678' }, 'identified as an international phone');
// a restated number is read when words separate the tries; a false start run into it is the reply ranker's
eq(readIdentifier('Area code 21. 213 555 0147.', '^5\\d{6,7}$'), null, 'a false start run into the number is not exactly a number: the reply ranker decides (owner 2027-01-02)');
eq(readIdentifier('Area code, 213 555. Area code 213-555-0147.', '^5\\d{6,7}$'), { kind: 'phone', value: '2135550147' }, 'half the number, then all of it');
eq(readPhone('Código de área 213. 213 555 0147'), '', 'the same in Spanish');
eq(readPhone('818 451 5475. No, 323 555 0147.'), '3235550147', 'a correction: the last number');
eq(readPhone('213.555.0147'), '2135550147', 'a dotted number is one number');
eq(readPhone('Area code 21. 504 9590.'), '', 'no complete number anywhere');
eq(readInternationalPhone('+44. 20 7946 0958'), '442079460958', 'an international prefix is never split into a US number');
eq(readInternationalPhone('Area code 21. 213 555 0147.'), '', 'a restated US number is not international');
eq(callerIsInternational({ voice: true, callerId: '+525512345678' }), true, 'a Mexican caller');
eq(callerIsInternational({ voice: true, callerId: '+12135550147' }), false, 'a US caller');
eq(callerIsInternational({ voice: true, callerId: 'anonymous' }), false, 'no caller ID');
eq(callerIsInternational({ voice: false, callerId: '+525512345678' }), false, 'not a call');
// Spelled addresses (prod 2026-10-18)
eq(readEmail('S o n. N y underscore. L e, o s at gmail dot com'), 'sonny_leos@gmail.com', 'spelled, with underscore, across fragments');
eq(readEmail('s o n n y at gmail dot com'), 'sonny@gmail.com', 'a spelled "y" beside letters is a letter');
eq(readEmail('juan guion perez at gmail dot com'), 'juan-perez@gmail.com', 'guion is a dash');
eq(readEmail('mary y juan at gmail dot com'), 'juan@gmail.com', '"y" between words is still a lead-in');
eq(readEmail('my email is a b at x dot com'), 'ab@x.com', 'two spelled letters after a lead-in');
// An email and a phone claim their part of the answer (owner 2026-11-24, prod 2026-11-18..23): a number inside the email is the
// email's; when a complete phone and the email overlap, the one that begins first keeps its part, the other is read on the rest.
const ACCOUNT = '^5\\d{6,7}$';
eq(readIdentifier('Ab5123456@Gmail.com.', ACCOUNT), { kind: 'email', value: 'ab5123456@gmail.com' }, 'the digits inside an email are not an account');
eq(readIdentifier('The email is a b 5 1 2 3 4 5 6 at Gmail dot com.', ACCOUNT), { kind: 'email', value: 'ab5123456@gmail.com' }, 'spoken, the same');
eq(readIdentifier('correo electrónico: maria36@gmail.com; número de cuenta: 55512345', ACCOUNT), { kind: 'account', value: '55512345' }, 'the email\'s digits never join the account into a phone');
eq(readPhone('john2135550147@gmail.com'), '', 'a phone-shaped name inside an email is the email\'s');
eq(readEmail('213-555-0147  jperez@ymail.com'), 'jperez@ymail.com', 'a phone before the email keeps its part');
eq(readPhone('213-555-0147  jperez@ymail.com'), '2135550147', 'and is read');
eq(readEmail('2135550148 \n\nJuanperez10@gmail.com'), 'juanperez10@gmail.com', 'on its own line, the same');
eq(readPhone('ana30594@gmail.com\n213 555 0149'), '2135550149', 'a phone after the email is read');
eq(readEmail('Con 8 lopez 6 5 4 arroba Gmail punto com.'), '8lopez654@gmail.com', 'a number that is no phone stays in the email');
// A number is digits joined only by phone punctuation; never a digit total across words or an address (owner 2026-12-11).
eq(readInternationalPhone('(657)705- 5530 lanuzamaria733@gmail.com'), '', 'prod 12-10 WhatsApp: a US phone beside an email is no foreign number');
eq(readInternationalPhone('486... I mean, 480? 4163111.'), '', 'prod 12-10 CA7180087: a self-corrected number is no foreign number');
eq(readInternationalPhone('+52 (55) 1234-5678'), '525512345678', 'phone punctuation joins one number');
eq(readInternationalPhone('mi número es 52 55 1234 5678'), '525512345678', 'said without a prefix, in a sentence');
eq(readInternationalPhone('my account 56167149 and 52 55 1234 5678'), '', 'two numbers: not one foreign number');
// Typed answers (written): only a complete visible address is an email; nothing is joined (owner 2026-12-11).
eq(readEmail('(657)705- 5530 lanuzamaria733@gmail.com', { written: true }), 'lanuzamaria733@gmail.com', 'prod 12-10 WhatsApp: the typed address');
eq(readEmail('juan at gmail dot com', { written: true }), '', 'typed words are not joined into an address');
// An accent is dropped, never read as the start of the address (prod 2026-12-11: "…Santamaría86@gmail.com" was read as "a86@gmail.com").
eq(readEmail('AmilcarSantamaría86@gmail.com', { written: true }), 'amilcarsantamaria86@gmail.com', 'an accented name is the whole address');
eq(readEmail('mi correo es josé.pérez@gmail.com', { written: true }), 'jose.perez@gmail.com', 'accents inside the name');
eq(readEmail('Ángel22@hotmail.com', { literal: true }), 'angel22@hotmail.com', 'an accent on the first letter (literal mode too)');
eq(readEmail('Maria jose@example.com', { written: true }), 'jose@example.com', 'typed: the visible address as written');
eq(readEmail('Maria jose@example.com'), 'mariajose@example.com', 'spoken (the default): pieces are still joined');
// An account number given with its suffix is the account; the suffix never makes it a phone number (two callers, 2026-12-28 and 2027-01-01).
const SHAPE = '^5\\d{6,7}$';
for (const said of ['La cuenta, número de la cuenta es 5 4 1 3 0 0 2 4 diagonal 80.', 'my account number is 54130024 slash 80', '54130024/80', '54130024-80', '54130024 - 80', 'cuenta 54130024 -80', '5 4 1 3 0 0 2 4 . diagonal. 8 0.']) {
   eq(readIdentifier(said, SHAPE), { kind: 'account', value: '54130024' }, `the account, without its suffix: ${said}`);
   eq(readPhone(said), '', `not a phone number: ${said}`);
}
eq(readIdentifier('576-7257', SHAPE), { kind: 'account', value: '5767257' }, 'a hyphen inside the account number is not a suffix');
for (const [said, phone] of [['5413002480', '5413002480'], ['541-300-2480', '5413002480'], ['562 555 01-47', '5625550147'], ['1-818-555-0147', '8185550147'], ['(562) 555-0147', '5625550147']]) {
   eq(readIdentifier(said, SHAPE), { kind: 'phone', value: phone }, `still a phone number: ${said}`);
}
// Digits are never put together across words, amounts, dates or broken-off tries (owner 2027-01-02): none of these holds a contact.
for (const said of ['$5,770.05.', '$5,000 off? You do not need to spend no $5,000?', '15 to 25 miles an hour, 50 up, around 45, 15 miles an hour.', '31, 24. ¿31, 0 3 0 0?', '56. Remember 56? 2079.', '54, ¿por qué está en 1612.17?', 'Mi fecha de nacimiento es 1997, 7, 9 de septiembre de 1997.', 'el área 7 60, el teléfono 5 7 7 0 1 0 7', '9 5 2 1 3. 895213.', '5 41. 3 0 0 2 4 80 0 7 5 6.', 'La orden 8000000777 es de otra tienda', '76, 76, 53. 76, 53, 12.', '5 4. 5 4 1 3 7 4 6 3 7 4 6 3']) {
   eq(readIdentifier(said, SHAPE), null, `no contact in: ${said}`);
}
eq(readIdentifier('5 62 5 5 5 0 1 4 7, mi teléfono. Y el número de cuenta es 54, 13, 00 24.', SHAPE), { kind: 'account', value: '54130024' }, 'an account given beside a phone is the account');
eq(readIdentifier('54, 13 00, 24. 54, 13 00, 24.', SHAPE), { kind: 'account', value: '54130024' }, 'an account said twice is that account');
console.log(`contact: ${checks} checks passed`);
