// A named plan carries its own amount (owner 2026-12-21). The word reader takes an exact choice's phrase inside the field's template
// ("Quiero pagar el monto vencido"), and an extracted amount marked absent (a said_only parameter does not take it) is one the
// caller's words do not hold in digits or words. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchInputs, readArgument } from '../dist/helpers/match-inputs.js';

const option = (template) => ({ form: 'f', name: 'option', profile: { kind: 'choice', whole_phrases: true, ...(template ? { template_words: ['pay', 'pagar'] } : {}), choices: [
   { key: 'past_due', phrases: ['vencido', 'lo vencido', 'monto vencido', 'past due'], neutral: true, exact: true },
   { key: 'due', phrases: ['lo pendiente', 'amount due', 'total'], neutral: true, exact: true },
   { key: 'due', keys: ['1'], phrases: ['yes', 'si'], exact: true, current_only: true },
   { key: 'monthly', phrases: ['mensualidad', 'monthly payment'], neutral: true, exact: true },
   { key: 'amount', phrases: ['monto', 'amount'], neutral: true, exact: true },
] } });
const amount = { form: 'f', name: 'amount', profile: { kind: 'amount', min: 0.5, money: { currency: 'USD', cardinals: true, intent: 'payment' } } };
const read = (text, template = true) => matchInputs(text, [option(template), amount], { form: 'f', name: 'option' }).hits.filter((h) => h.name === 'option').map((h) => h.value);

test('an exact choice is read inside the field\'s template', () => {
   for (const [text, want] of [['Quiero pagar el monto vencido.', 'past_due'], ['pagar lo vencido por favor', 'past_due'], ['Voy a pagar la mensualidad', 'monthly'], ['I want to pay the past due.', 'past_due'],
      ['I would like to pay my monthly payment please', 'monthly'], ['Quiero pagar lo pendiente', 'due'], ['lo vencido', 'past_due']]) assert.deepEqual(read(text), [want], text);
});
test('any other word, a number, a question or a negation leaves it to the ranker', () => {
   for (const text of ['No quiero pagar el monto vencido.', 'Ya pagué el monto vencido.', '¿Cuál es el monto vencido?', '¿Quiero pagar el monto vencido?', 'Quiero pagar 100 del monto vencido', 'Quiero pagar el monto vencido mañana',
      'Quiero pagar', 'Sí, quiero pagar', 'quiero pagar cien del monto vencido', 'pagar lo vencido y la mensualidad']) assert.deepEqual(read(text), [], text);
});
test('without template_words an exact choice is its phrase alone, as before', () => {
   assert.deepEqual(read('Quiero pagar el monto vencido.', false), []);
   assert.deepEqual(read('lo vencido', false), ['past_due']);
});
test('an extracted amount is absent only when the caller\'s words hold no such number', () => {
   const absent = (said, value) => readArgument(value, said, [amount], { form: 'f', name: 'amount' }, value).hits.map((h) => h.absent === true);
   for (const [said, value, want] of [['Quiero pagar el monto vencido.', '80.25', true], ['Quiero pagar todo lo que debo ahorita.', '80.25', true], ['Lo lo vencido, 157.', '157', false], ['Lo vencido, 157.', '157.95', false],
      ['Lo vencido, doscientos quince.', '215', false], ['el saldo 91 dólar con', '91', false], ['past due 300', '215', true],
      ['the past due, one fifty seven', '157', false], ['lo vencido, dos quince', '215', false], ['ciento cincuenta siete', '157', false], ['twelve hundred', '1200', false], ['one fifty seven ninety five', '157.95', false],
      ['157 con 95', '157.95', false], ['cincuenta centavos', '0.5', false], ['43, 4, 97', '43', true], ['one payment please', '1', true], ['un pago', '1', true]]) assert.deepEqual(absent(said, value), [want], `${said} ${value}`);
});
