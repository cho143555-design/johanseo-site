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
test('student choices cannot mutate a loaded exercise or relabel it during a retry',()=>{
  const options = {...section}, ex = M.exercise(options,numbers);
  options.section='이전 과제';
  assert.equal(M.label(ex,false),'문학 · 현대시 · 세트');
  assert.match(M.label(ex,true),/문학 · 현대시 · 세트/);
  assert.equal(M.grade(ex,ex.rows,user,[1,2]).section,'세트');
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
test('unanswered positions are zero only on the wire, including on a wrong-only retry',()=>{
  const ex=M.exercise({...range,end_no:8});
  const draft=[null,2,null,null,1,null];
  const body=M.grade(ex,ex.rows,user,draft);
  assert.deepEqual(body.answers,[0,2,0,0,1,0]);
  assert.deepEqual(draft,[null,2,null,null,1,null]);
  const sent=M.prepare(body,null);
  assert.equal(M.prepare(M.grade(ex,ex.rows,user,draft),sent.pending).request.request_id,sent.request.request_id);
  const parent={wrong_questions:[3,5,6,8],submission_id:crypto.randomUUID()};
  const retry=M.grade(ex,M.activeRows(ex,parent),user,[1,null,4,null],parent);
  assert.deepEqual(retry.retry_questions,[3,5,6,8]);
  assert.deepEqual(retry.answers,[1,0,4,0]);
  const set=M.exercise(registered,numbers);
  assert.deepEqual(M.grade(set,set.rows,user,[null,4],null,{문학:3}).answers,[0,4]);
  assert.throws(()=>M.grade(set,set.rows,user,[0,null]),/한 개 이상/);
  assert.throws(()=>M.grade(set,set.rows,user,[null,5]),/선택한 답/);
  assert.throws(()=>M.grade(set,set.rows,user,[2]),/문항 번호/);
});
test('blank answers keep their place without requiring or sending any explanations',()=>{
  const context={window:{}};
  vm.runInNewContext(source('student-reasons.js'),context);
  const R=context.window.StudentReasons, ex=M.exercise(registered,numbers);
  const draft={3:{reason:'초안'},7:{reason:'근거'}}, answers=[null,2];
  const p=M.progress(ex.rows,answers,draft,true,false);
  assert.deepEqual(p,{answered:1,explained:1,total:2,first:0,reasonMissing:''});
  assert.equal(M.progress(ex.rows,answers,{},true,false).first,1);
  assert.equal(M.progress(ex.rows,answers,{},true,false).reasonMissing,'reason');
  assert.throws(()=>R.collect(ex.rows,{},null,answers),/7번/);
  const first=R.collect(ex.rows,draft,null,answers);
  assert.deepEqual(JSON.parse(JSON.stringify(first.items)),[{n:3,reason:null,mistake:null},{n:7,reason:'근거'}]);
  const body=M.grade(ex,ex.rows,user,answers,null,null,first);
  const parent={submission_id:crypto.randomUUID(),items:R.receipt(first.items,body.answers,null)};
  assert.equal(parent.items[0].first_answer,0);
  assert.throws(()=>R.collect(ex.rows,draft,parent,answers),/7번/);
  assert.equal(M.progress(ex.rows,answers,draft,true,true).reasonMissing,'mistake');
  const retry=R.collect(ex.rows,{7:{reason:'근거',mistake:'놓친 점'}},parent,answers);
  assert.equal(retry.items[0].mistake,null);
  assert.equal(retry.items[1].mistake,'놓친 점');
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
  for(const id of ['guideDetails','askFold','habitDetails','studentSession','hwProgress','wrongQuestions','correctNumbers']) assert.ok(ids.includes(id));
  assert.doesNotMatch(html+js,/student_names|nb_pin_|NAME_ONLY_MATERIALS|nameList|window\.fetch\s*=/);
  assert.match(html,/noindex/);
  assert.match(html,/<main [^>]*id="studentContent"[^>]*hidden/);
  assert.match(html,/<div id="studentSession" hidden/);
  assert.doesNotMatch(html+js,/guestName|guestSets|keepNote|keepSave|보관함|notebox|<nav[ >]|<footer[ >]/);
  assert.match(html,/href="\/app#scores" target="_top"/);
});
test('the same recorded times in a reordered mock form keep the original request ID',()=>{
  const body={student_name:user,answers:[1,2],part_times:{독서:10,문학:15}};
  const first=M.prepare(body,null);
  const retry=M.prepare({...body,part_times:{문학:15,독서:10}},first.pending);
  assert.equal(retry.request.request_id,first.request.request_id);
  const changed=M.prepare({...body,part_times:{문학:16,독서:10}},first.pending);
  assert.notEqual(changed.request.request_id,first.request.request_id);
});
