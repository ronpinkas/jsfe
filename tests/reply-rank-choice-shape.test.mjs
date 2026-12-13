// A list question (rank_shape 'choice', owner 2026-12-12) is asked as ONE native System One choice among its options plus
// `none`; each option's probability is its score under the same cuts. Without the shape, one noul per option (unchanged).
import assert from 'node:assert/strict';
import {buildReplyRank,decodeReplyRankSystemOne} from '../dist/host/index.js';
let checks=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
const choices=[{key:'1',label:'1: Sony DualSense Wireless Controller for PlayStation 5'},{key:'2',label:'2: Sony PlayStation 5 Slim Digital Edition Console'},{key:'__agent',label:'speak with a person (a live agent)'}];
const r=buildReplyRank('la consola',[],'Which listed product number?',choices,{shape:'choice'});
eq(Object.keys(r.systemOne.questions),['pick'],'one question');
eq(r.systemOne.questions.pick.type,'choice','a native choice');
eq(Object.keys(r.systemOne.questions.pick.criteria).includes('none'),true,'with none of the above');
const val=(o)=>r.systemOne.index.find((q)=>q.option===o).value;
const probs=(top,p)=>{const out={none:0};for(const q of r.systemOne.index)out[q.value]=0;out[val(top)]=p;return {pick:{choice:val(top),probabilities:out}};};
eq(decodeReplyRankSystemOne(probs('choice:2',0.74),r).option,'choice:2','a listed item picked');
eq(decodeReplyRankSystemOne({pick:{choice:'none',probabilities:{...Object.fromEntries(r.systemOne.index.map((q)=>[q.value,0.02])),none:0.8}}},r).fallback,true,'none: nothing clears, the default');
eq(decodeReplyRankSystemOne(probs('new_request',0.55),r).fallback,true,'a new request under its 0.6 cut is not taken');
assert.throws(()=>decodeReplyRankSystemOne({pick:{choice:'o0'}},r),/unanswered/);checks++;
const n=buildReplyRank('la consola',[],'Which listed product number?',choices);
eq(Object.values(n.systemOne.questions).every((q)=>q.type==='noul'),true,'without the shape: one noul per option (unchanged)');
console.log(`reply-rank-choice-shape: ${checks} checks PASS`);
