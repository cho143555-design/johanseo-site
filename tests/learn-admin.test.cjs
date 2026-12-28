const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const script=fs.readFileSync(require('node:path').join(__dirname,'../learn-admin.js'),'utf8');
const sample={students:[{name:'<학생>',id:'s1',has_pin:false},{name:'둘',id:'s2',has_pin:true}],classes:[],
homework:[{set_code:'A',title:'<과제>',student_ids:['s1','s2'],class_id:null},{set_code:'B',title:'누락된 배정',student_ids:[],class_id:null}],
activities:[],prizes:[],claims:[{id:'claim1',student_id:'s2',cost:2,name:'<상품>',created_at:'2026-12-24T21:00:00Z',status:'pending'}], feedback:[]};
function target(init={}){
 const listeners={};
 return {hidden:false,style:{},listeners,addEventListener(name,fn){(listeners[name]||=[]).push(fn)},send(name,payload={}){(listeners[name]||[]).forEach(fn=>fn(payload))},
 setAttribute(key,val){this[key]=val},removeAttribute(key){delete this[key]},getBoundingClientRect(){return {top:150}},scrollIntoView(){},...init}
}
function setup(){
 const calls=[], errors=[], statuses={}, state=structuredClone(sample);
 let requestFail=false;
 const status=target(),panel=target(),fields={};
 const tools=target({innerHTML:'',querySelector(key){if(key==='#laQuestions')return null;return fields[key]||=target({focus(){}})},querySelectorAll(){return []}});
 const document=target({getElementById(key){return {'admin-learn':panel,learnNotice:status,learnTools:tools}[key]}});
 document.dispatchEvent=event=>document.send(event.type,event);
 const runtime=target({document,console,location:{hash:''},CustomEvent:class {constructor(type,{detail}){this.type=type;this.detail=detail}},confirm:()=>true,setPin(id,name){calls.push(['pin',id,name])},FormData:class {constructor(f){this.values=f.values}get(key){return this.values[key]}getAll(key){return this.values[key]||[]}},
 async adminRPC(name,{p_action:action,p_data:data}) {
   assert.equal(name,'learn_manage');
   calls.push([action,structuredClone(data)]);
   if(requestFail)throw Error('제출이 제한됐어요.');
   if(action==='class') state.classes.push({id:'classid',...data});
   else if(action==='link') state.homework[0].class_id=data.class_id;
   else if(action==='activity')state.activities.unshift({id:'a'+String(state.activities.length+1),count:data.questions?.length||0,results:[],active:true,...data});
   else if(action==='scores')state.activities.find(x=>x.id===data.id).results=data.results.map(r=>({...r,submitted_at:'2026-12-24T21:00:00Z'}));
   else if(action==='toggle')state.activities.find(x=>x.id===data.id).active=data.active;
   else if(action==='prize')state.prizes.push({...data,id:'p1',active:true});
   else if(action==='toggle_prize')state.prizes.find(x=>x.id===data.id).active=data.active;
   else if(action==='resolve')state.claims.find(x=>x.id===data.id).status=data.status;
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
 return {state,calls,document,tools,panel,status,click,change,submit,tick,fail(v){requestFail=v}}
}
(async()=>{
const {state,calls,document,tools,panel,status,click,change,submit,tick,fail}=setup();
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
await click('tab','prizes');await submit('prize',{prize:'간식',cost:'1'});assert.match(tools.innerHTML,/간식/);assert.match(tools.innerHTML,/&lt;상품&gt;/);
await click('toggle-prize','p1');assert.deepEqual(calls.at(-1),['toggle_prize',{id:'p1',active:false}]);assert.match(tools.innerHTML,/다시 공개/);
await click('reject','claim1');assert.deepEqual(calls.at(-1),['resolve',{id:'claim1',status:'rejected'}]);assert.match(tools.innerHTML,/반려 · 환급/);
document.send("admin:signout");assert.equal(tools.innerHTML,"");const oldCount=calls.length;document.send("admin:page",{detail:"admin-learn"});await tick();assert.equal(calls.length,oldCount);document.send("admin:ready");await tick();assert.equal(calls.length,oldCount+1);assert.match(tools.innerHTML,/반 관리/);
const fresh=setup();fresh.panel.hidden=true;fresh.document.send('admin:ready');await tick();assert.equal(fresh.calls.length,0);
fresh.panel.hidden=false;fresh.document.send('admin:page',{detail:'admin-learn'});await tick();
assert.deepEqual(fresh.calls,[['dashboard',{}]]);assert.doesNotMatch(fresh.tools.innerHTML,/수업반|간식|지필/);
console.log('All teacher flow tests passed. RPCs',calls.map(c=>c[0]).join(','));
})().catch(err=>{console.error(err);process.exitCode=1});
