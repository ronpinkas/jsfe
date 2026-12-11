/** A spoken email the reply ranker writes from the caller's words (owner 2026-12-11): on a call the email parameter carries the
 * spoken-email instructions, and the address is kept only when each part of its name is in the caller's words, in order,
 * accents ignored. No network calls. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contactGiven} from '../dist/forms/identity-flows.js';
import {readEmail} from '../dist/helpers/contact.js';
import {validatePhone} from '../dist/helpers/validators.js';
// contactGiven runs as a flow expression, where these helpers are in scope by name
Object.assign(globalThis,{readEmail,validatePhone});
let checks=0;const check=(ok,name)=>{assert.ok(ok,name);checks++;console.log('PASS '+name);};
const given=(email,said)=>contactGiven({arguments:{email}},said.replace(/\D/g,''),said,{});
check(given('juancarlosaragon746@gmail.com','Juan Carlos Aragón 7 46 arroba Gmail punto com.')?.email==='juancarlosaragon746@gmail.com','an accented name is grounded (prod 12-08 voice)');
check(given('francis.reese06@gmail.com','Francis dot Reese 0 6 at Gmail dot com.')?.email==='francis.reese06@gmail.com','a spoken "dot" in the name is grounded by its parts');
check(given('esteneyy13i@gmail.com','ESTENEYY13I. Gmail.')?.email==='esteneyy13i@gmail.com','a spelled name with the provider alone is grounded (prod 12-08 voice)');
check(given('jkir patrick314@gmail.com','J k I r k p a t r I c k 3 1 4 at Gmail dot com.')===null,'a name the caller did not say is never kept');
check(given('reese.francis06@gmail.com','Francis dot Reese 0 6 at Gmail dot com.')===null,'parts out of the caller\'s order are never kept');
const flows=readFileSync(new URL('../flows/system.flows.json',import.meta.url),'utf8');
check(/cargo\.voice \? 'The email address the caller gave, written as an email address/.test(flows) && /as said; empty if none/.test(flows),'the email parameter is spoken-email aware on a call only');
console.log(`identity contact ranked email: all ${checks} checks passed`);
