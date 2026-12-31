'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {compare} = require('../admin-compare.js');
const group = {id:'a',student_ids:['one','two']};
const task = {set_code:'task',class_id:'a',student_ids:['one','two']};
const students = ['one','two','three'].map(id=>({id,name:id}));
const set = {set_code:'task',material:'book',chapter:'unit',start_no:21,question_count:4,created_at:'2026-12-01T09:00:00Z'};
const numbers = [21,22,23,24];
const stamp = '2026-12-01T11:00:00.123456Z';
const rank = {set_code:'task',class_id:'a',student_id:'one',correct:2,total:4,submitted_at:stamp};
const attempt = {student_id:'one',set_code:'task',created_at:stamp,score:2,total:4,wrong_questions:[22,24],
  answers:[1,4,3,2],study_scope:{question_nos:numbers,intent:'assigned',parent_id:null}};
const practice = {...attempt,student_id:'two',set_code:null,score:3,wrong_questions:[24],
  study_scope:{intent:'practice',material:'book',chapter:'unit',start_no:21,end_no:24,question_nos:numbers,set_code:null}};
const run = (attempts, ranked=[rank])=>compare(group,task,students,ranked,set,numbers,attempts);

test('Use actual book numbers, the ranked first full result, and distinct students for common misses',()=>{
  const result=run([{...attempt,student_id:'three'}, {...attempt,score:4,wrong_questions:[]},attempt,practice,
    {...practice,wrong_questions:[21],created_at:'2026-12-02T13:00:00Z'}]);
  assert.deepEqual(result.rows.map(r=>r.source),['official','practice']);
  assert.deepEqual(result.rows[0].states,['correct','wrong','correct','wrong']);
  assert.deepEqual(result.questions.map(q=>[q.n,q.misses]),[[21,0],[22,1],[23,0],[24,2]]);
});
test('A later official submission supersedes earlier matching practice, with no change to the score',()=>{
  const result=run([practice,attempt,{...attempt,student_id:'two'}],[rank,{...rank,student_id:'two'}]);
  assert.equal(result.rows[1].source,'official');
  assert.equal(result.rows[1].score,2);
});
test('No inference from partial, older, different material, duplicate, other set or retry records',()=>{
  const variants=[
    {created_at:'2026-11-30T11:00:00Z'}, {total:3}, {set_code:'task2'},
    ...[{material:'other'},{chapter:'other'},{section:'A'},{set_code:'other'},{intent:'assigned'},
      {start_no:20},{end_no:25},{parent_id:'root'},{question_nos:[21,22,23,23]}]
      .map(mod=>({study_scope:{...practice.study_scope,...mod}}))
  ];
  const result=run(variants.map(mod=>({...practice,...mod})),[{...rank,class_id:'b'}]);
  assert.deepEqual(result.rows.map(r=>r.source),['missing','missing']);
  assert.ok(result.questions.every(q=>q.misses===0));
});
test('Unknown records never become correct answers and unanswered items remain visible',()=>{
  for(const mod of [{wrong_questions:null},{wrong_questions:[24,24]},{wrong_questions:[2,4]},
    {created_at:'2026-12-01T11:00:00.123457Z'},{set_code:'new'},{study_scope:{parent_id:'x'}}]){
    const result=run([{...attempt,...mod},{...practice,student_id:'one'}]);
    assert.equal(result.rows[0].source,'unavailable');
    assert.ok(result.rows[0].states.every(s=>s==='unknown'));
  }
  assert.deepEqual(run([{...attempt,answers:[1,null,3,2]}]).rows[0].states,['correct','blank','correct','wrong']);
});
test('Membership and assignment filters exclude other classes and distinguish missing from unassigned',()=>{
  const result=compare({...group,student_ids:['one','three']},task,students,[rank],set,numbers,[attempt,practice]);
  assert.deepEqual(result.rows.map(r=>r.name),['one','three']);
  assert.equal(result.rows[1].source,'other');
  assert.throws(()=>compare({...group,id:'b'},task,students,[rank],set,numbers,[attempt]));
});
test('Nonconsecutive section numbers and a perfect score are kept intact',()=>{
  const ns=[5,8,10,12], section={...set,section:'poem',start_no:null};
  const r=compare(group,task,students,[{...rank,correct:4}],section,ns,
    [{...attempt,score:4,wrong_questions:[],study_scope:{question_nos:ns}},
     {...practice,wrong_questions:[12],study_scope:{...practice.study_scope,section:'poem',question_nos:ns,start_no:null,end_no:null}}]);
  assert.deepEqual(r.questions.map(q=>q.misses),[0,0,0,1]);
  assert.equal(r.rows[0].score,4);
});

test('Each answer follows its question number, while picks follow the original submission order',()=>{
  const keys = [1,2,3,5].map((correct_answer,i)=>({question_no:numbers[i],correct_answer})).reverse();
  const second = {...practice,answers:[1,2,3,4],wrong_detail:[{n:24,p:4,a:5}]};
  const r=compare(group,task,students,[rank],set,numbers,[attempt,second],keys);
  assert.deepEqual(r.questions.map(q=>q.answer),[1,2,3,5]);
  assert.deepEqual(r.rows.map(s=>s.picks),[[1,4,3,2],[1,2,3,4]]);
  assert.deepEqual(r.questions.filter(q=>q.misses>0).map(q=>[q.n,q.answer,...r.rows.map(s=>s.picks[q.i])]),
    [[22,2,4,2],[24,5,2,4]]);
  assert.equal(r.questions.some(q=>q.changed),false);
});

test('Corrected keys do not rewrite historical marks, missing answers and absent students stay distinct',()=>{
  const row={...attempt,answers:[1,null,3,2],wrong_detail:[{n:24,p:2,a:4}]};
  const keys=[2,3,3,5].map((correct_answer,i)=>({question_no:numbers[i],correct_answer}));
  const r=compare(group,task,students,[rank],set,numbers,[row],keys);
  assert.deepEqual(r.questions.map(q=>q.changed),[true,false,false,true]);
  assert.deepEqual(r.rows[0].states,['correct','blank','correct','wrong']);
  assert.deepEqual(r.rows[0].picks,[1,null,3,2]);
  assert.equal(r.rows[1].source,'missing');
  assert.equal(r.rows[1].picks,undefined);
});

test('Passage gaps, missing keys, and old wrong-answer details never shift picks to adjacent items',()=>{
  const ns=[6,12,13,17];
  const item={...attempt,study_scope:{question_nos:ns},wrong_questions:[12,17],
    answers:null,wrong_detail:[{n:17,p:3,a:2},{n:12,p:4,a:1}]};
  const keys=[{question_no:6,correct_answer:2},{question_no:12,correct_answer:1},{question_no:17,correct_answer:2}];
  const r=compare(group,task,students,[rank],{...set,section:'section'},ns,[item],keys);
  assert.deepEqual(r.questions.map(q=>q.answer),[2,1,null,2]);
  assert.deepEqual(r.rows[0].picks,[null,4,null,3]);
});

test('Valid keys are shown even before submission and malformed choices are not printed',()=>{
  const keys=[2,5,3,1].map((correct_answer,i)=>({question_no:numbers[i],correct_answer}));
  keys.push({question_no:23,correct_answer:4});
  const r=compare(group,task,students,[],{...set,choice_count:4},numbers,[],keys);
  assert.deepEqual(r.questions.map(q=>q.answer),[2,null,null,1]);
  assert.ok(r.rows.every(s=>s.source==='missing'));
});

const {reviewGroups,sharedPick,questionTable} = require('../admin-compare.js');
test('Shared and individual misses partition the review, with real question numbers and distinct picks',()=>{
  const result=run([attempt,{...practice,wrong_questions:[21,24],score:2,answers:[3,2,3,5]}]);
  const {pair,wrong,groups}=reviewGroups(result);
  assert.equal(pair,true);
  assert.deepEqual(wrong.map(q=>q.n),[21,22,24]);
  assert.deepEqual(groups.map(g=>[g.key,...g.items.map(q=>q.n)]),[['common',24],['only0',22],['only1',21]]);
  assert.equal(sharedPick(result.rows,3),null);
  const html=questionTable(result.rows,groups[0]);
  assert.match(html,/data-number="24"/);
  assert.match(html,/data-student="0".*compare-pick">2</);
  assert.match(html,/data-student="1".*compare-pick">5</);
  assert.doesNotMatch(html,/colspan="2"/);
});
test('Only identical, known wrong choices get a single combined cell',()=>{
  const result=run([attempt,practice]);
  const {groups}=reviewGroups(result);
  assert.equal(sharedPick(result.rows,0),null);
  assert.equal(sharedPick(result.rows,3),2);
  assert.match(questionTable(result.rows,groups[0]),/data-student="both" colspan="2"/);
  assert.equal(sharedPick(run([{...attempt,answers:null},{...practice,answers:null}]).rows,3),null);
  assert.equal(sharedPick(run([{...attempt,answers:[1,4,3,null]},practice]).rows,3),null);
  assert.equal(sharedPick([...result.rows,result.rows[0]],3),null);
});
test('When submissions are incomplete, no student gets an exclusive-error label',()=>{
  for(const result of [run([attempt]),run([practice]),run([{...attempt,wrong_questions:null},practice])]){
    const review=reviewGroups(result);
    assert.equal(review.pair,false);
    assert.ok(!review.groups.some(g=>g.key.startsWith('only')));
    assert.equal(review.groups.flatMap(g=>g.items).length,review.wrong.length);
  }
  assert.deepEqual(reviewGroups(run([],[])).wrong,[]);
});
test('No pair-only comparisons in larger classes, and student names are escaped',()=>{
  const result=run([attempt,practice]);
  result.rows.push({name:'<name>',states:['correct','correct','correct','wrong'],picks:[1,2,3,2]});
  const review=reviewGroups(result);
  assert.equal(review.pair,false);
  const html=questionTable(result.rows,review.groups[0]);
  assert.match(html,/&lt;name&gt;/);
  assert.doesNotMatch(html,/<name>|data-student="both"|둘 다/);
});
