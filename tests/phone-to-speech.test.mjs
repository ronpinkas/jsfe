// phoneToSpeech (owner 2026-11-29): a phone number a caller can follow on a call; written as usual otherwise.
import assert from 'node:assert/strict';
import {phoneToSpeech, STANDARD_FUNCTIONS} from '../dist/helpers/index.js';

assert.equal(phoneToSpeech('1-800-440-0544', 'en', true), 'one, eight hundred, four four zero, zero five four four');
assert.equal(phoneToSpeech('+18004400544', 'es', true), 'uno, ochocientos, cuatro cuatro cero, cero cinco cuatro cuatro');
assert.equal(phoneToSpeech('(213) 616-1467', 'en', true), 'two one three, six one six, one four six seven');
assert.equal(phoneToSpeech('+52 55 1234 5678', 'es', true), 'cinco dos, cinco cinco, uno dos tres cuatro, cinco seis siete ocho');
assert.equal(phoneToSpeech('1-800-440-0544', 'en', false), '1-800-440-0544');
assert.equal(phoneToSpeech('+18004400544', 'en', false), '1-800-440-0544');
assert.equal(phoneToSpeech('2136161467', 'en', false), '213-616-1467');
assert.equal(phoneToSpeech('+52 55 1234 5678', 'en', false), '+52 55 1234 5678');
assert.equal(phoneToSpeech('', 'en', true), '');
assert.equal(phoneToSpeech(undefined, 'en', false), '');
assert.equal(STANDARD_FUNCTIONS.phoneToSpeech, phoneToSpeech, 'flows call it by name');
console.log('phone-to-speech: 11 checks passed');
