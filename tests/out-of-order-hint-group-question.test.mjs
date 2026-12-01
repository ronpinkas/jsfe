import assert from 'node:assert/strict';
import {matchInputs} from '../dist/helpers/match-inputs.js';
// The whole-answer rule for an out-of-order hint (owner 2026-11-26) holds at a question asking several inputs at once too. Prod
// 2026-11-29 CA188731: at the payment offer (amount and option), "A ver, sí, quiero pagar 900." and "900 dólares quiero pagar."
// each got "add the words CÓDIGO DE SEGURIDAD" for the kept new card, so the reply ranker never read the amount.
const CVV={word:'SECURITY CODE',word_es:'CÓDIGO DE SEGURIDAD',message:'If {value} is the security code of the card, add the words {word}.',message_es:'Si {value} es el código de seguridad de la tarjeta, agregue las palabras {word}.'};
const fields=[
   {form:'pay',name:'amount',field:'amount',label:'amount',profile:{kind:'amount',min:0.01,marked:false,money:{currency:'USD',cardinals:true,intent:'payment'}},amount:true,confirm_out_of_order:{word:'DOLLARS',word_es:'DÓLARES',message:'If {value} is the amount to pay, add the word {word}.',say_digits:false}},
   {form:'pay',name:'option',field:'option',label:'payment option',profile:{kind:'choice',choices:[{key:'due',phrases:['due']},{key:'balance',phrases:['full balance']}]}},
   {form:'card',name:'card_cvv',field:'card_cvv',label:'security code',profile:{kind:'digits',min:3,max:4},confirm_out_of_order:CVV},
];
const group={form:'pay',names:['amount','option']};
let checks=0;
for (const sentence of ['A ver, sí, quiero pagar 900.','900 dólares quiero pagar.']) {
   const m=matchInputs(sentence,fields,group);
   assert.equal((m.clarify||[]).length,0,`${sentence}: no security code line at the offer [${JSON.stringify(m)}]`);
   assert.equal(m.hits.length,0,`${sentence}: nothing filled, the reply ranker reads it`);checks++;
}
// Unchanged: the whole answer keeps every line it had, and an amount the question asks is taken.
let m=matchInputs('900',fields,group);
assert.deepEqual(m.hits.map(h=>`${h.name}:${h.value}`),['amount:900'],JSON.stringify(m));checks++;
m=matchInputs('Quiero pagar 900 dólares.',fields,group);
assert.deepEqual(m.hits.map(h=>`${h.name}:${h.value}`),['amount:900'],JSON.stringify(m));checks++;
m=matchInputs('107',fields,{form:'pay',name:'option'});
assert.ok((m.clarify||[]).some(c=>c.name==='card_cvv'),`a whole number at a one-input question keeps the security code line [${JSON.stringify(m)}]`);checks++;
console.log(`Out-of-order hint at a group question: all ${checks} checks passed`);
