/** A spoken email the reply ranker writes from the caller's words (owner 2026-12-11): on a call the email parameter carries the
 * spoken-email instructions, and the address is used as the ranker wrote it when it is a whole address (the lookup confirms it,
 * and a miss reads it back in full). No network calls. */
import {contactArguments} from '../dist/helpers/contact.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contactGiven,contactNotFound} from '../dist/forms/identity-flows.js';
import {readEmail} from '../dist/helpers/contact.js';
import {validatePhone} from '../dist/helpers/validators.js';
// contactGiven runs as a flow expression, where these helpers are in scope by name
Object.assign(globalThis,{readEmail,validatePhone});
let checks=0;const check=(ok,name)=>{assert.ok(ok,name);checks++;console.log('PASS '+name);};
const given=(email,said)=>contactGiven({arguments:{email}},said.replace(/\D/g,''),said,{});
check(given('juancarlosaragon746@gmail.com','Juan Carlos Aragón arroba Gmail punto com. Juan Carlos Aragón 7 46 arroba Gmail punto com.')?.email==='juancarlosaragon746@gmail.com','the ranker\'s whole address is used as written (prod 12-08 voice: a corrected repeat)');
check(given('esteneyy13i@gmail.com','ESTENEYY13I. Gmail.')?.email==='esteneyy13i@gmail.com','a spelled name with the provider alone (prod 12-08 voice)');
check(given('maura@com','Maura arroba com.')===null && given('maura@yahoo','Maura arroba Yahoo.')===null,'an address that is not whole is not used');
check(contactNotFound(['email'],'email','r.pinkas@gmail.com',true)==='I could not find an account with the email r dot p i n k a s at g m a i l dot c o m.','not on file: the email is read back in full on a call');
check(contactNotFound(['email'],'email','ana@example.com',false,true)==='No encontré una cuenta con el correo ana@example.com.','not on file: the email is written in full in a text reply');
const flows=readFileSync(new URL('../flows/system.flows.json',import.meta.url),'utf8');
const emailRule=voice=>contactArguments(voice).find(p=>p.name==='email').description;
check(/parameters:contactArguments\(cargo\.voice\)/.test(flows) && /written as an email address/.test(emailRule(true)) && emailRule(false)==='The email address the caller gave, as said; empty if none.','the email parameter is spoken-email aware on a call only');
console.log(`identity contact ranked email: all ${checks} checks passed`);
