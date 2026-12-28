'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const M = require('../admin-study-model.js');
const root=path.join(__dirname,'..');
const page=fs.readFileSync(path.join(root,'admin.html'),'utf8');
const inline=[...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');

test('admin script is valid and the protected editing panels are present once',()=>{
  new vm.Script(inline);
  for (const src of ['admin-nav.js','admin-reasons.js','admin-study.js','admin-study-model.js']) new vm.Script(fs.readFileSync(path.join(root,src),'utf8'));
  for (const id of ['loginForm','studyStudent','qList','csvBtn','bkDue','pinDialog','bulkText','keyPending','heroText','legacyNames']) {
    assert.equal(page.split('id="'+id+'"').length,2, id);
  }
  assert.match(page,/noindex/);
  assert.match(inline,/adminRPC\('admin_access'\)/);
  assert.match(inline,/adminRPC\("create_assignment"/);
  assert.doesNotMatch(inline,/\.ilike\("student_name"/);
  assert.doesNotMatch(inline,/from\("students"\)\.delete/);
  assert.match(page,/href="\/app#grading">학생 채점 화면/);
  assert.doesNotMatch(page,/pinClear|이름만으로|보관함|review_notes|notebox/i);
});

test('student login settings allow only individual four-digit PINs and preserve leading zeros',async()=>{
  const source=inline.slice(inline.indexOf('    window.setPin ='),inline.indexOf('    async function loadLessonsEditor()'));
  const inputs={
    pinDialog:{dataset:{},addEventListener(){},showModal(){},close(){}},
    pinClose:{addEventListener(){}},pinEntry:{focus(){}},pinTitle:{},pinErr:{},pinForm:{addEventListener(){}}
  };
  const updates=[],events=[];
  const sb={from(table){
    return {update({pin}){this.pin=pin;return this;},
      eq(column,id){updates.push([table,column,id,this.pin]);return this;},
      select(){return this;},single:async()=>({error:null})};
  }};
  const context={window:{},$:id=>inputs[id],sb,toast(){},loadStudents(){},
    document:{dispatchEvent(event){events.push(event);}},CustomEvent:class{constructor(name,{detail}){this.name=name;this.detail=detail;}}};
  vm.runInNewContext(source,context);
  context.window.setPin('first','가');
  for(const invalid of [null,'','123','12345','12ab']) await context.savePin(invalid);
  assert.equal(updates.length,0);
  await context.savePin('0123');
  context.window.setPin('second','나');
  await context.savePin('0001');
  assert.deepEqual(updates,[['students','id','first','0123'],['students','id','second','0001']]);
  assert.deepEqual(events.map(e=>[e.name,e.detail.id,e.detail.has_pin]),[['admin:pin','first',true],['admin:pin','second',true]]);
});

test('due times are interpreted as Korea time with explicit empty and invalid states',()=>{
  assert.equal(M.dueISO('2026-12-12T00:00'),'2026-12-11T15:00:00.000Z');
  assert.equal(M.dueISO(''),null);
  for (const bad of ['2026-02-30T00:00','2026-11-11T24:00','2026-11-11T11:60','2026-11-11']) assert.throws(()=>M.dueISO(bad));
});

const assignment = {set_code:'sample',created_at:'2026-12-09T10:00:00Z',due_at:'2026-12-10T15:00:00Z'};
const targets=['가','나','다','라'].map(student_name=>({set_code:'sample',student_name}));
const normal={student_name:'가',set_code:'sample',created_at:'2026-12-10T14:59:00Z',label:'테스트',total:10,score:9,wrong_questions:[1]};
const retry={...normal,label:'테스트 · 오답 재풀이',score:1,total:1,wrong_questions:[],created_at:'2026-12-10T15:05:00Z'};
test('assignment statuses separate missing, on time and late, ignoring retries and unrelated codes',()=>{
  const records=[{...normal,created_at:'2026-12-10T17:00:00Z'},normal,{...normal,student_name:'나',created_at:'2026-12-10T15:01:00Z'},
    {...retry,student_name:'다'},{...normal,student_name:'라',set_code:'another'}];
  const statuses=M.assignmentRows([assignment],targets,records,null,'2026-12-12T00:00:00+09:00');
  assert.deepEqual(Object.fromEntries(statuses.map(r=>[r.name,r.status])),{'가':'제출','나':'기한 후 제출','다':'기한 지남','라':'기한 지남'});
  assert.equal(statuses[0].date,'2026-12-11');
  const filtered=M.assignmentRows([{...assignment,due_at:null}],targets,records,'라');
  assert.equal(filtered.length,1);
  assert.equal(filtered[0].status,'미제출');
  assert.equal(filtered[0].date,'2026-12-09');
});

test('per-question denominator counts each first ordinary attempt once and distinguishes equal labels',()=>{
  const second={...normal,created_at:'2026-12-10T15:55:00Z',wrong_questions:[2,3]};
  const input=[retry,second,normal,{...normal,wrong_questions:[1,1,2],student_name:'다'},{...normal,wrong_questions:null,student_name:'라'},{...normal,set_code:'another'}];
  const groups=M.firstAttempts(input);
  assert.equal(groups.length,2);
  assert.equal(groups[0].count,2);
  assert.equal(groups[0].unknown,1);
  assert.deepEqual(groups[0].misses,[[1,2],[2,1]]);
  assert.equal(groups[1].count,1);
});

test('weighted accuracy excludes retries and never averages percentages',()=>{
  assert.equal(M.weightedAccuracy([normal,{...normal,total:2,score:0},retry]),75);
  assert.equal(M.weightedAccuracy([retry]),null);
});

test('server page cap does not truncate history or exports',async()=>{
  const records=Array.from({length:701},(_,i)=>i);
  const rows=await M.readAll(()=>({range:async (from,to)=>({data:records.slice(from,Math.min(to+1,from+100)),count:records.length})}));
  assert.deepEqual(rows,records);
  await assert.rejects(M.readAll(()=>({range:async()=>({data:[],count:4})})));
  await assert.rejects(M.readAll(()=>({range:async()=>({error:new Error('failure')})})));
});

test('CSV escapes Korean strings, embedded quotes and leading formula markers',()=>{
  assert.equal(M.csvField('가,"나"'),'"가,""나"""');
  assert.equal(M.csvField(' =1+1'),'"\' =1+1"');
  assert.equal(M.csvField(0),'"0"');
});

test('CSV and visible results use identical exact-name and KST date filters',()=>{
  const filters=inline.slice(inline.indexOf('    function submissionFilter()'),inline.indexOf('    $("csvBtn").addEventListener'));
  const values={subFilter:' 가 ',subFrom:'2026-12-11',subTo:'2026-12-12'};
  const traces=[];
  const db={from(){const trace=[];traces.push(trace);return {select(){return this},order(){return this},eq(...a){trace.push(['eq',...a]);return this},gte(...a){trace.push(['gte',...a]);return this},lt(...a){trace.push(['lt',...a]);return this}}}};
  vm.runInNewContext(filters+';submissionQuery(submissionFilter());submissionQuery(submissionFilter(),true);',{AM:M,$:id=>({value:values[id]}),sb:db});
  assert.deepEqual(traces[0],traces[1]);
  assert.deepEqual(traces[0],[['eq','student_name','가'],['gte','created_at','2026-12-10T15:00:00.000Z'],['lt','created_at','2026-12-12T15:00:00.000Z']]);
});


test('admin initialisation gates database reads on admin_access, masks confirmation number, and sends one atomic set request',async()=>{
  const byId=new Map();
  function stub(){
    return {
      style:{},dataset:{},hidden:false,disabled:false,value:'',innerHTML:'',textContent:'',options:[],
      listeners:{},classList:{add(){},toggle(){},remove(){}},validity:{valid:true},
      setAttribute(){},removeAttribute(){},replaceChildren(){},appendChild(){},append(){},closest(){return this;},
      querySelector(){return null;},querySelectorAll(){return [];},addEventListener(name,fn){this.listeners[name]=fn;}
    };
  }
  const $=id=>{if(!byId.has(id))byId.set(id,stub());return byId.get(id);};
  const document={...stub(),getElementById:$,createElement:stub,dispatchEvent(){}};
  let grant=false;
  const read=[],operations=[];
  const sample={id:'test',name:'<가>',pin:'1234',materials:[]};
  const client={
    auth:{onAuthStateChange(){}},
    rpc:async (name,args)=>{
      if(name==='admin_access')return {data:grant};
      operations.push({name,args});return {data:args.p_set.set_code};
    },
    from(table){
      read.push(table);
      const data={students:[sample],problem_sets:[assignment],assignment_targets:targets,submissions:[normal,retry],questions:[],site_content:[],answer_bank_index:[]}[table]||[];
      const result={data,count:data.length};
      for(const method of ['select','in','eq','not','gte','lt','order','range'])result[method]=()=>result;
      return result;
    }
  };
  const runtime=vm.createContext({
    document,
    setTimeout(){},clearTimeout(){},
    CustomEvent:class {},Option:class {},
    location:{hash:''},supabase:{createClient:()=>client},
    addEventListener(){},AdminNavigation:{refresh(){}},
    confirm:()=>true,
  });
  runtime.window=runtime;
  for(const filename of ['admin-study-model.js','admin-study.js','keys-model.js','keys-admin.js']) vm.runInContext(fs.readFileSync(path.join(root,filename),'utf8'),runtime);
  vm.runInContext(inline,runtime);
  await vm.runInContext('showAdmin()',runtime);
  assert.deepEqual(read,[]);
  assert.equal($('loginErr').style.display,'block');
  grant=true;
  await vm.runInContext('showAdmin()',runtime);
  assert.equal($('adminView').style.display,'block');
  assert.equal($('adminAlert').textContent,'');
  assert.equal($('sumStudents').textContent,'1명');
  assert.equal($('sumTodo').textContent,'3건');
  assert.equal($('sumQuestions').textContent,'0건');
  assert.match($('stuList').innerHTML,/&lt;가&gt;/);
  assert.doesNotMatch($('stuList').innerHTML,/1234/);
  assert.equal(read.filter(t=>t==='site_content').length,1);
  $('bkDue').value='2026-12-12T18:00';
  const ok=await vm.runInContext('saveAssignment({set_code:"sample"},["<가>"],[],"bkDue","bkMsg")',runtime);
  assert.equal(ok,true);
  assert.equal(operations.length,1);
  assert.equal(operations[0].name,'create_assignment');
  assert.equal(operations[0].args.p_set.due_at,'2026-12-12T09:00:00.000Z');
  $('studyStudent').value='가';
  $('studyStart').value='2026-12-07';
  $('studyEnd').value='2026-12-13';
  await runtime.AdminStudyDashboard.refresh();
  assert.match($('studyResults').innerHTML,/배정 과제/);
  assert.match($('studyResults').innerHTML,/날짜별 기록/);
  assert.match($('studyResults').innerHTML,/질문·소감/);
  await $('loadArchive').listeners.click();
  assert.ok(!read.includes('review_notes'));
});


test('a late retry does not change the deadline outcome and latest wrong count follows the retry',()=>{
  const row=M.assignmentRows([assignment],targets,[retry,normal],'가')[0];
  assert.equal(row.status,'제출');
  assert.equal(row.remaining,0);
  assert.equal(row.submission,normal);
});

test('each registration example validates alone and combining books is blocked',()=>{
  const model=require('../keys-model.js');
  const examples=[page.match(/id="bulkText" placeholder="([^"]+)"/)[1],...Array.from(page.matchAll(/<pre>(교재:[\s\S]+?)<\/pre>/g),m=>m[1])];
  assert.deepEqual(examples.map(example=>model.parseBulk(example).errors),[[],[],[]]);
  assert.ok(model.parseBulk(examples.join('\n')).errors.length);
});

test('textbook submission matching only the range remains pending and has an explicit review flag',()=>{
  const scope={...assignment,material:'교재',chapter:'단원',start_no:3,question_count:10};
  const detached={...normal,set_code:null,label:'교재 단원 003~012'};
  const result=attempts=>M.assignmentRows([scope],targets,attempts,'가')[0];
  assert.equal(result([detached]).candidate,true);
  assert.equal(result([detached]).submission,undefined);
  assert.equal(result([{...detached,created_at:'2026-12-01T01:00:00Z'}]).candidate,false);
  assert.equal(result([{...detached,total:3}]).candidate,false);
  assert.equal(result([detached,normal]).candidate,false);
});
