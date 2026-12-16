import assert from 'node:assert/strict';
import {matchInputs} from '../dist/helpers/match-inputs.js';
// The whole-answer rule for an out-of-order hint (owner 2026-11-26) holds at every question, whatever it asks (owner
// 2026-12-16). Prod 2026-12-15 CA6b59786d: at the charge confirmation (no input asked) "Quería pagar más 150 dólares." got
// "add the words CÓDIGO DE SEGURIDAD" and the reply ranker never read the amount; $91.18 was charged on the next "Sí".
const CVV={word:'SECURITY CODE',word_es:'CÓDIGO DE SEGURIDAD',message:'If {value} is the security code of the card, add the words {word}.',message_es:'Si {value} es el código de seguridad de la tarjeta, agregue las palabras {word}.'};
const fields=[
   {form:'pay',name:'amount',field:'amount',label:'amount',profile:{kind:'amount',min:0.01,marked:false,money:{currency:'USD',cardinals:true,intent:'payment'}},amount:true,confirm_out_of_order:{word:'DOLLARS',word_es:'DÓLARES',message:'If {value} is the amount to pay, add the word {word}.',say_digits:false}},
   {form:'card',name:'card_cvv',field:'card_cvv',label:'security code',profile:{kind:'digits',min:3,max:4},confirm_out_of_order:CVV},
];
let checks=0;
for (const current of [{form:'pay'},{},undefined]) {
   for (const sentence of ['Quería pagar más 150 dólares.','I wanted to pay 150 more.']) {
      const m=matchInputs(sentence,fields,current);
      assert.equal((m.clarify||[]).length,0,`${sentence} at ${JSON.stringify(current)}: no security code line [${JSON.stringify(m)}]`);
      assert.equal(m.hits.length,0,`${sentence}: nothing filled, the reply ranker reads it`);checks++;
   }
   // Unchanged: a whole number keeps its line where no question takes it.
   const m=matchInputs('150',fields,current);
   assert.ok((m.clarify||[]).some(c=>c.name==='card_cvv'),`"150" alone at ${JSON.stringify(current)} keeps the security code line [${JSON.stringify(m)}]`);checks++;
}
// "quería pagar" / "I wanted to pay" are the payment prefix's past tense: the amount asked is taken.
for (const [s,v] of [['Quería pagar 150 dólares.','150'],['Queria hacer un pago de 150 dólares.','150'],['I wanted to pay 150 dollars.','150'],['I wanted to make a payment of 150.','150']]) {
   const m=matchInputs(s,fields,{form:'pay',name:'amount'});
   assert.deepEqual(m.hits.map(h=>`${h.name}:${h.value}`),[`amount:${v}`],`${s} [${JSON.stringify(m)}]`);checks++;
}
// "más" is not the prefix: "pagar más 150" is no whole amount answer (more by 150, or 150 in all, is the ranker's to read).
const m=matchInputs('Quería pagar más 150 dólares.',fields,{form:'pay',name:'amount'});
assert.equal(m.hits.filter(h=>h.name==='amount').length,0,`"más 150" is not read as the amount [${JSON.stringify(m)}]`);checks++;
console.log(`Out-of-order hint at any question: all ${checks} checks passed`);
