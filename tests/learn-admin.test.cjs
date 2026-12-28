const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const script=fs.readFileSync(require('node:path').join(__dirname,'../learn-admin.js'),'utf8');
const sample={students:[{name:'<학생>',id:'s1',has_pin:false,level:1},{name:'둘',id:'s2',has_pin:true,level:3}],classes:[],
homework:[{set_code:'A',title:'<과제>',student_ids:['s1','s2'],class_id:null},{set_code:'B',title:'누락된 배정',student_ids:[],class_id:null}],
activities:[],gifts:[
 {student_id:'s2',level:2,earned_at:'2026-12-24T21:00:00Z',delivered_at:null},
 {student_id:'s2',level:3,earned_at:'2026-12-25T21:00:00Z',delivered_at:null}
], feedback:[]};
function target(init={}){
 const listeners={};
 return {hidden:false,style:{},listeners,addEventListener(name,fn){(listeners[name]||=[]).push(fn)},send(name,payload={}){(listeners[name]||[]).forEach(fn=>fn(payload))},
 setAttribute(key,val){this[key]=val},removeAttribute(key){delete this[key]},getBoundingClientRect(){return {top:150}},scrollIntoView(){},...init}
}
function setup(){
 const calls=[], state=structuredClone(sample);
 let requestFail=false,confirmResult=true;
 const status=target(),panel=target(),fields={};
 const tools=target({innerHTML:'',querySelector(key){if(key==='#laQuestions')return null;return fields[key]||=target({focus(){}})},querySelectorAll(){return []}});
 const document=target({getElementById(key){return {'admin-learn':panel,learnNotice:status,learnTools:tools}[key]}});
 document.dispatchEvent=event=>document.send(event.type,event);
 const runtime=target({document,console,location:{hash:''},CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail}},confirm:()=>confirmResult,setPin(id,name){calls.push(['pin',id,name])},FormData:class {constructor(f){this.values=f.values}get(key){return this.values[key]}getAll(key){return this.values[key]||[]}},
 async adminRPC(name,{p_action:action,p_data:data}) {
   assert.equal(name,'learn_manage');
   calls.push([action,structuredClone(data)]);
   if(requestFail)throw Error('제출이 제한됐어요.');
   if(action==='class') state.classes.push({id:'classid',...data});
   else if(action==='link') state.homework[0].class_id=data.class_id;
   else if(action==='activity')state.activities.unshift({id:'a'+String(state.activities.length+1),count:data.questions?.length||0,results:[],active:true,...data});
   else if(action==='scores')state.activities.find(x=>x.id===data.id).results=data.results.map(r=>({...r,submitted_at:'2026-12-24T21:00:00Z'}));
   else if(action==='toggle')state.activities.find(x=>x.id===data.id).active=data.active;
   else if(action==='gift')state.gifts.find(x=>x.student_id===data.student_id && x.level===data.level).delivered_at=data.delivered?'2026-12-27T21:00:00Z':null;
   else if(action==='feedback')state.feedback.unshift({...data,id:'f1',created_at:'2026-12-24T21:00:00Z'});
   else if(action!=='dashboard') throw Error('unexpected call '+action);
   return structuredClone(state)
 }});
 runtime.window=runtime;
 vm.runInNewContext(script,runtime);
 const tick=()=>new Promise(res=>setImmediate(res));
 const click=async(act,id='')=>{const btn={dataset:{act,id},closest(){return null}};tools.send('click',{target:{closest:()=>btn}});await tick()};
 const change=async(id,value,name='')=>{tools.send('change',{target:{id,value,name}});await tick()};
 const submit=async (type,values,extra={})=>{const target={values,dataset:{form:type},reportValidity(){return true},querySelectorAll(key){return extra[key]||[]}};tools.send('submit',{target,preventDefault(){}});await tick()};
 return {state,calls,document,tools,panel,status,click,change,submit,tick,fail(v){requestFail=v},confirm(v){confirmResult=v}}
}
(async()=>{
const {state,calls,document,tools,panel,status,click,change,submit,tick,fail,confirm}=setup();
document.send('admin:page',{detail:'admin-learn'}); await tick();assert.equal(calls.length,0);
fail(true);document.send('admin:ready');await tick();
assert.equal(status.role,'alert');assert.match(status.textContent,/제출이 제한/);assert.match(tools.innerHTML,/다시 시도/);
fail(false);await click('refresh');
assert.match(tools.innerHTML,/새 반 만들기/);assert.match(tools.innerHTML,/&lt;학생&gt;/);assert.doesNotMatch(tools.innerHTML,/<학생>/);
await click('pin','s1');assert.deepEqual(calls.at(-1),['pin','s1','<학생>']);
let pick,groupEvent;document.addEventListener('admin:classes',e=>groupEvent=e.detail);document.addEventListener('admin:pick-class',e=>pick=e.detail);
await submit('class',{groupName:'수업반',student:['s1','s2']});
assert.deepEqual(calls.at(-1),['class',{name:'수업반',student_ids:['s1','s2']}]);assert.match(tools.innerHTML,/수업반/);
await click('tab','homework');assert.match(tools.innerHTML,/&lt;과제&gt;/);assert.doesNotMatch(tools.innerHTML,/누락된 배정/);
assert.equal(groupEvent.classes.length,1);await click('assign','custom');assert.equal(pick.id,'classid');assert.equal(pick.mode,'custom');await click('assign','book');assert.equal(pick.mode,'book');
state.homework_results=[{set_code:'A',class_id:'classid',student_id:'s1',rank:1,tied:true,correct:1,total:2,score:50},{set_code:'A',class_id:'elsewhere',student_id:'s2',rank:1,score:94}];
await click('link','A');assert.match(tools.innerHTML,/공동 1등/);assert.doesNotMatch(tools.innerHTML,/94점/);assert.deepEqual(calls.at(-1),['link',{set_code:'A',class_id:'classid'}]);assert.match(tools.innerHTML,/연결 해제/);
await click('unlink','A');assert.deepEqual(calls.at(-1),['link',{set_code:'A',class_id:null}]);
await click('tab','activity');assert.match(tools.innerHTML,/보기 추가/);
const q={querySelector(key){return {value:key.includes('prompt')?'문제':key.includes('explanation')?'풀이':'2'}},querySelectorAll(){return [{value:'가'},{value:'나'}]}};
await submit('activity',{title:'복습',date:'2026-12-28'},{'[data-question]':[q]});
assert.deepEqual(calls.at(-1),['activity',{kind:'quiz',class_id:'classid',title:'복습',date:'2026-12-28',questions:[{prompt:'문제',options:['가','나'],answer:2,explanation:'풀이'}]}]);
assert.match(tools.innerHTML,/시험 선택/);await click('toggle','a1');
assert.deepEqual(calls.at(-1),['toggle',{id:'a1',active:false}]);assert.match(tools.innerHTML,/다시 열기/);
await click('tab','activity');await change('','test','kind');await submit('activity',{title:'시험',date:'2026-12-28'},{'[data-question]':[q,q]});
assert.equal(calls.at(-1)[1].questions.length,2);
await click('tab','activity');await change('','offline','kind');await submit('activity',{title:'지필',date:'2026-12-28'});
assert.equal(calls.at(-1)[1].kind,'offline');assert.match(tools.innerHTML,/직접 채점/);
await submit('scores',{}, {'input[data-student]':[{dataset:{student:'s1'},value:'0',defaultValue:''},{dataset:{student:'s2'},value:'0',defaultValue:''}]});
assert.deepEqual(calls.at(-1),['scores',{id:'a3',results:[{student_id:'s1',score:0},{student_id:'s2',score:0}]}]);assert.match(tools.innerHTML,/공동 1등/);
await click('tab','feedback');await submit('feedback',{recipient:'s1',feedback:'좋아요 <img>'});assert.match(tools.innerHTML,/좋아요 &lt;img&gt;/);
state.classes.push({id:'g2',name:'반<2>',student_ids:['s2']},{id:'g3',name:'반 셋',student_ids:['s1']});
await click('refresh');await click('tab','gifts');
assert.match(tools.innerHTML,/레벨업 선물/);assert.doesNotMatch(tools.innerHTML,/상점|상품|차감|환급/);
assert.match(tools.innerHTML,/수업반 · 반&lt;2&gt;/);assert.match(tools.innerHTML,/학생별 레벨/);
assert.equal(tools.innerHTML.match(/data-act="deliver"/g).length,2);
await change('laGiftGroup','g3');assert.match(tools.innerHTML,/전달할 선물이 없어요/);assert.doesNotMatch(tools.innerHTML,/둘/);
await change('laGiftGroup','g2');assert.doesNotMatch(tools.innerHTML,/&lt;학생&gt;/);
const before=calls.length;
confirm(false);await click('deliver','s2/2');confirm(true);
await click('deliver','s2/4');await click('undo-gift','s2/2');assert.equal(calls.length,before);
await click('deliver','s2/2');
assert.deepEqual(calls.at(-1),['gift',{student_id:'s2',level:2,delivered:true}]);
assert.match(tools.innerHTML,/전달 대기 1건/);assert.match(tools.innerHTML,/value="g2" selected/);
assert.match(tools.innerHTML,/2026\. 12\. 28\..*전달/);assert.match(tools.innerHTML,/data-act="deliver" data-id="s2\/3"/);
await click('deliver','s2/2');assert.equal(calls.length,before+1);
await change('laGiftGroup','classid');assert.match(tools.innerHTML,/data-act="undo-gift" data-id="s2\/2"/);
await click('undo-gift','s2/2');assert.deepEqual(calls.at(-1),['gift',{student_id:'s2',level:2,delivered:false}]);
assert.match(tools.innerHTML,/전달 대기 2건/);assert.doesNotMatch(tools.innerHTML,/data-act="undo-gift"/);
document.send("admin:signout");assert.equal(tools.innerHTML,"");const oldCount=calls.length;document.send("admin:page",{detail:"admin-learn"});await tick();assert.equal(calls.length,oldCount);document.send("admin:ready");await tick();assert.equal(calls.length,oldCount+1);assert.match(tools.innerHTML,/반 관리/);
const fresh=setup();fresh.panel.hidden=true;fresh.document.send('admin:ready');await tick();assert.equal(fresh.calls.length,0);
fresh.panel.hidden=false;fresh.document.send('admin:page',{detail:'admin-learn'});await tick();
assert.deepEqual(fresh.calls,[['dashboard',{}]]);assert.doesNotMatch(fresh.tools.innerHTML,/수업반|간식|지필/);
await fresh.click('tab','gifts');await fresh.change('laGiftGroup','solo');await fresh.click('refresh');
assert.match(fresh.tools.innerHTML,/전달 대기 2건/);assert.match(fresh.tools.innerHTML,/반 미배정/);
console.log('All teacher flow tests passed. RPCs',calls.map(c=>c[0]).join(','));
})().catch(err=>{console.error(err);process.exitCode=1});
