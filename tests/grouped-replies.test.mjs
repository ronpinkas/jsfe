import assert from 'node:assert/strict';
import {buildGroupedReply,decodeReplyRankLlm,decodeReplyRankSystemOne} from '../dist/host/index.js';
const options = ['yes','no','size_m','size_l','blue','__agent'].map(key=>({key,label:key}));
const req=buildGroupedReply('Yes, large blue. Can I exchange it?',[],'Medium red?',options,[
  {field:'size',label:'size',keys:['size_m','size_l']},{field:'color',label:'color',keys:['blue']}
]);
const picks={route:'answers',agreement:'yes',question:'ask',size:'size_l',color:'blue'};
const answers=Object.fromEntries(Object.entries(req.systemOne.questions).map(([id,q])=>[id,{probabilities:Object.fromEntries(Object.keys(q.criteria).map(k=>[k,k===picks[id]?1:0]))}]));
const expected={option:'answers',groups:picks};
assert.deepEqual(decodeReplyRankLlm(JSON.stringify(picks),req),expected);
const main=decodeReplyRankSystemOne(answers,req);
assert.deepEqual(main.groups,picks);
assert.equal(main.option,'answers');
assert.throws(()=>decodeReplyRankLlm(JSON.stringify({...picks,color:'size_m'}),req));
assert.throws(()=>decodeReplyRankLlm(JSON.stringify({...picks,agreement:undefined}),req));
assert.throws(()=>decodeReplyRankSystemOne({...answers,size:undefined},req));
assert.throws(()=>decodeReplyRankSystemOne({...answers,size:{probabilities:{size_m:1}}},req));
for(const [route,option] of [['abort','abort'],['agent','choice:__agent'],['new_request','new_request'],['irrelevant','irrelevant']]){
  assert.equal(decodeReplyRankLlm(JSON.stringify({...picks,route}),req).option,option);
}

// Equal top scores have no winner. The alternate must answer the whole request.
assert.throws(() => decodeReplyRankSystemOne({
  ...answers, color: { probabilities: { keep: 0.5, unclear: 0, blue: 0.5 } }
}, req));
assert.throws(() => decodeReplyRankLlm(JSON.stringify({ ...picks, unexpected: 'yes' }), req));
assert.throws(() => buildGroupedReply('yes', [], 'Size?', options, [
  { field: 'size', label: 'size', keys: ['size_m', 'size_l'] }
]));

// A form may declare another way of agreeing (owner 2027-01-01). Undeclared, the request is byte for byte the same.
const fields=[{field:'size',label:'size',keys:['size_m','size_l']},{field:'color',label:'color',keys:['blue']}];
const wished=buildGroupedReply('I want to order',[],'Medium red?',options,fields,{},{wish:{label:'Wants to go ahead.'}});
assert.deepEqual(Object.keys(wished.systemOne.questions.agreement.criteria),['yes','wish','no','keep']);
assert.deepEqual(Object.keys(req.systemOne.questions.agreement.criteria),['yes','no','keep']);
assert.equal(decodeReplyRankLlm(JSON.stringify({route:'answers',agreement:'wish',question:'keep',size:'unclear',color:'keep'}),wished).groups.agreement,'wish');
assert.throws(()=>buildGroupedReply('x',[],'Q?',options,fields,{},{yes:{label:'again'}}));
