/** "Is 62 your sub account or your amount?" settles what 62 is: the input the answer rules out keeps no 62 it already holds; an
 * input holding another value keeps it. Any pair of inputs, both picks, by word and by key, English and Spanish. */
import assert from 'node:assert/strict';
import {WorkflowEngine} from '../dist/index.js';
import {FLOWS,formFlow,linkFormSchemas} from '../dist/forms/index.js';
import {STANDARD_FUNCTIONS} from '../dist/helpers/index.js';
const quiet={info(){},debug(){},warn(){},error(){}};let checks=0;
const sub={name:'sub',label:'sub account',label_es:'subcuenta',profile:{kind:'choice',choices:[{key:'62',words:['62']},{key:'70',words:['70']}]},question:'Sub account?',question_es:'¿Subcuenta?'};
const amount={name:'amount',field:'amount'};
const box=(name,label,label_es)=>({name,label,label_es,profile:{kind:'digits',min:2,max:2},question:`${label}?`,question_es:`¿${label_es}?`});
const color={name:'color',label:'color',label_es:'color',profile:{kind:'choice',choices:[{key:'red',words:['red','rojo']},{key:'blue',words:['blue','azul']}]},question:'Red or blue?',question_es:'¿Rojo o azul?'};
const PAIRS={'sub account / amount':[sub,amount],'two digit fields':[box('door','door','puerta'),box('mailbox','mailbox','buzón')],'sub account / digits':[sub,box('mailbox','mailbox','buzón')]};
for(const [title,pair] of Object.entries(PAIRS))for(const heldAt of [0,1])for(const pickAt of [0,1])for(const heldValue of ['62','70'])for(const language of ['en','es'])for(const byKey of [false,true]){
 const inputs=pair.map((i,n)=>({...i,confirm_against:[pair[1-n].name]})),form=formFlow({id:'paired',name:'Paired',inputs:[...inputs,color]});
 const e=new WorkflowEngine(quiet,async(_s,_u,_j,request)=>request?.task==='rank_reply'?'{"option":"answers"}':'{"flowName":"None"}',linkFormSchemas([...FLOWS,form]),[],STANDARD_FUNCTIONS,{},false,language);e.disableCommands();
 let s=e.initSession('user',crypto.randomUUID(),language);s.cargo.voice=byKey;
 const say=async(content,start)=>{s=JSON.parse(JSON.stringify(await e.updateActivity({role:'user',content,...(start?{start:{flow:'paired'}}:{})},JSON.parse(JSON.stringify(s)))));return s.response||'';};
 await say('start',true);const f=()=>s.cargo.forms[s.cargo.formTasks.paired];
 const held=pair[heldAt].name,other=pair[1-heldAt].name,picked=pair[pickAt].name;
 f().values[held]=heldValue;f().accepted[held]={revision:0,sequence:0,origin:'answer'};
 const asked=await say('62'),at=`${title}, ${held}=${heldValue} held, ${picked} picked, ${language}, ${byKey?'key':'word'}`;
 const names=pair.map(i=>language==='es'?(i.label_es||'monto'):(i.label||'amount')),order=names.map(n=>asked.toLowerCase().indexOf(n)).map((p,i)=>[p,i]).sort((x,y)=>x[0]-y[0]).map(x=>x[1]);
 assert.ok(names.every(n=>asked.toLowerCase().includes(n)),`${at}: asked which it is: ${asked}`);
 await say(byKey?String(order.indexOf(pickAt)+1):names[pickAt]);
 assert.equal(Number(f().values[picked]),62,`${at}: the pick is stored`);
 const ruledOut=pair[1-pickAt].name,left=f().values[ruledOut];
 if(ruledOut===held&&heldValue==='70')assert.equal(Number(left),70,`${at}: another value is kept`);
 else assert.ok(left===undefined||left===null||left==='',`${at}: the input ruled out holds no 62: ${left}`);
 void other;checks++;
}
console.log(`Form ambiguity release: all ${checks} combinations passed`);
