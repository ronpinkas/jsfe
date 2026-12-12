// A form choice declared route:'new_request' reaches the reply ranker with its route, so its pick leaves as a new request
// (owner 2026-12-12; prod CA9131b623 "I don't have a product number … the twin bed, cheapest one" at the store-product
// question was asked again three times and transferred). The Shopify product and variant questions offer such a choice.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {FLOWS} from '../dist/forms/index.js';
let checks=0;const ok=(v,label)=>{assert.ok(v,label);checks++;};
const reader=FLOWS.find((f)=>f.id==='read-form-choice');
const ranked=reader.steps.find((s)=>s.id==='choice_ranked');
const choices=[{key:'1',label:'one'},{key:'other_product',label:'another product',route:'new_request'}];
const run=new Function('choices','firm','others',`return ${ranked.value};`);
const out=run(choices,'',[]);
ok(out.find((c)=>c.key==='other_product')?.route==='new_request','a declared route reaches the ranker');
ok(out.find((c)=>c.key==='1')?.route===undefined,'a choice without a route has none (unchanged)');
const shopify=JSON.parse(fs.readFileSync(new URL('../flows/shopify.flows.json',import.meta.url),'utf8'));
const text=JSON.stringify(shopify);
ok((text.match(/key:'other_product'[^}]*route:'new_request'/g)||[]).length===2,'the product and variant questions each offer other_product as a new request');
console.log(`form-choice-route: ${checks} checks PASS`);
