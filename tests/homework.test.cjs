const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const M = require('../hw-model.js');
const source = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const numbers = [{question_no:3},{question_no:7,is_plus:true}];
const section = {material:'문학',chapter:'현대시',section:'세트',question_count:2};
const registered = {...section,set_code:'fixture',title:'등록 과제',choice_count:4};
const range = {material:'문학',chapter:'현대시',start_no:'3',end_no:'5'};
const user = '모의 사용자';
test('only real, ordered, complete section numbers are accepted',()=>{
  for (const rows of [null,[],numbers.slice(0,1),[...numbers].reverse(),[numbers[0],numbers[0]]])
    assert.throws(()=>M.exercise(section,rows),/문항 번호/);
  assert.deepEqual(M.exercise(section,numbers).rows.map(r=>r.question_no),[3,7]);
});
test('registered mock keeps its material, title, section, choices, time and true IDs',()=>{
  const ex = M.exercise(registered,numbers);
  assert.equal(ex.material,'문학'); assert.equal(ex.label,'등록 과제');
  assert.equal(ex.section,'세트'); assert.equal(ex.choices,4);
  assert.deepEqual(M.grade(ex,ex.rows,user,[1,2],null,{독서:15}),
    {student_name:user,answers:[1,2],set_code:'fixture',part_times:{독서:15}});
  assert.equal(ex.rows[1].is_plus,true);
});
test('invalid and out-of-range forms fail before rendering a sheet',()=>{
  for (const extra of [{start_no:''},{start_no:0},{start_no:1.3},{start_no:5,end_no:3},{end_no:203}])
    assert.throws(()=>M.exercise({...range,...extra}));
  assert.throws(()=>M.exercise(range,null,{min_no:4,max_no:5}));
  assert.deepEqual(M.exercise(range).rows.map(row=>row.question_no),[3,4,5]);
  assert.equal(M.range(1,200).length,200);
});
test('student choices cannot mutate a loaded exercise or use another assignment for a note',()=>{
  const options = {...section}, ex = M.exercise(options,numbers);
  options.section='이전 과제';
  assert.equal(M.label(ex,false),'문학 · 현대시 · 세트');
  const result={submission_id:'fixture',wrong_questions:[7]};
  const note=M.note(ex,ex.rows,result,user,3,true,false,' 메모 ');
  assert.equal(note.source_label,ex.label); assert.equal(note.submission_id,'fixture');
  assert.equal(note.note,'메모'); assert.equal(note.was_correct,true);
  for(const [n,correct] of [[2,true],[3,false],[7,true],[0,true],[3.1,true]])
    assert.throws(()=>M.note(ex,ex.rows,result,user,n,correct,false,''));
});
test('progress includes both mandatory reasons and first absent field, including retry',()=>{
  const rows=M.exercise(section,numbers).rows;
  const reasons={3:{reason:'근거'},7:{reason:'  '}};
  const p=M.progress(rows,[1,2],reasons,true,false);
  assert.deepEqual(p,{answered:2,explained:1,total:2,first:1,reasonMissing:'reason'});
  assert.equal(M.progress(rows,[1,null],reasons,false,false).first,1);
  assert.equal(M.progress(rows,[1,2],reasons,true,true).reasonMissing,'mistake');
  assert.equal(M.progress(rows,[1,2],reasons,false,false).first,-1);
});
test('retry only includes the last wrong questions, preserves labels and omits mock times',()=>{
  const ex=M.exercise(section,numbers), parent={wrong_questions:[7],submission_id:crypto.randomUUID()};
  const active=M.activeRows(ex,parent);
  assert.deepEqual(active.map(r=>r.question_no),[7]);
  assert.throws(()=>M.activeRows(ex,{wrong_questions:[1]}));
  const body=M.grade(ex,active,user,[2],parent,{독서:3});
  assert.deepEqual(body.retry_questions,[7]); assert.equal(body.part_times,undefined);
  assert.equal(body.parent_id,parent.submission_id);
  assert.throws(()=>M.grade(ex,active,user,[2],{submission_id:'bad'}));
  assert.throws(()=>M.grade(ex,active,user,[2],parent,null,{parent_id:crypto.randomUUID()}));
  assert.match(M.label(ex,true),/오답 재풀이/);
});
test('request IDs are stable for a network retry and rotate for changes and fresh attempts',()=>{
  let i=0;const uuid=()=>String(++i);
  for(const reasoning of [null,{items:[{n:3,reason:'근거'}]}]) {
    const body={student_name:user,answers:[2],reasoning};
    const first=M.prepare(body,null,uuid);
    const repeated=M.prepare(body,JSON.parse(JSON.stringify(first.pending)),uuid);
    assert.equal(repeated.request.request_id,first.request.request_id);
    if(reasoning)assert.equal(repeated.request.reasoning.request_id,first.request.request_id);
    assert.notEqual(M.prepare({...body,answers:[4]},first.pending,uuid).request.request_id,first.request.request_id);
    assert.notEqual(M.prepare(body,null,uuid).request.request_id,first.request.request_id);
  }
});
test('reasoning keeps initial and previous attempts without changing the global fetch function',()=>{
  const context={window:{}};
  vm.runInNewContext(source('student-reasons.js'),context);
  const R=context.window.StudentReasons;
  const rows=[{question_no:7}];
  assert.throws(()=>R.collect(rows,{},null));
  const first=R.collect(rows,{7:{reason:'첫 판단'}},null);
  const parent={submission_id:'first',items:R.receipt(first.items,[1],null)};
  assert.throws(()=>R.collect(rows,{7:{reason:'재판단'}},parent));
  const retry=R.collect(rows,{7:{reason:'재판단',mistake:'놓친 부분'}},parent);
  const receipt=R.receipt(retry.items,[3],parent);
  assert.equal(receipt[0].first_answer,1);assert.equal(receipt[0].first_reason,'첫 판단');
  assert.equal(receipt[0].p,3); assert.equal(retry.parent_id,'first');
  assert.equal(context.window.fetch,undefined);
});
test('homework page script, element hooks and help destinations remain consistent',()=>{
  const html=source('homework.html'), js=source('student-ui.js');
  for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(match[1]);
  new vm.Script(js);
  const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(ids.length,new Set(ids).size);
  for(const match of js.matchAll(/(?:on|set|display|[$])\('([\w-]+)'/g)) assert.ok(ids.includes(match[1]),match[1]);
  for(const id of ['guideDetails','askFold','habitDetails','installDetails','studentSession','hwProgress']) assert.ok(ids.includes(id));
  assert.doesNotMatch(html+js,/student_names|nb_pin_|NAME_ONLY_MATERIALS|nameList|window\.fetch\s*=/);
  assert.match(html,/noindex/);
});
test('the same recorded times in a reordered mock form keep the original request ID',()=>{
  const body={student_name:user,answers:[1,2],part_times:{독서:10,문학:15}};
  const first=M.prepare(body,null);
  const retry=M.prepare({...body,part_times:{문학:15,독서:10}},first.pending);
  assert.equal(retry.request.request_id,first.request.request_id);
  const changed=M.prepare({...body,part_times:{문학:16,독서:10}},first.pending);
  assert.notEqual(changed.request.request_id,first.request.request_id);
});
