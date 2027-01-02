const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {build, rate} = require('../quiz-model.js');

test('quiz catalogs match the student app', () => {
  function catalog(path, name) {
    const src = readFileSync(join(__dirname, '..', path), 'utf8');
    const start = src.indexOf('const ' + name + '=');
    assert.ok(start >= 0);
    return src.slice(start, src.indexOf(';', start)).replace(/\s+/g, ' ');
  }
  assert.equal(catalog('quiz-model.js','courses'), catalog('quick-study.js','courses'));
  for(const page of ['app.html','admin.html','admin-student-preview.html']) {
    const html = readFileSync(join(__dirname, '..', page), 'utf8');
    assert.match(html, /literature-catalog\.js[\s\S]+(?:quiz-model|learn)\.js/);
  }
});

const students = [
  {id:'a',name:'동명이인',classes:['반 A']},
  {id:'b',name:'동명이인',classes:['반 B']},
  {id:'c',name:'미응시'},
  {id:'d',name:'기존',archived_at:'2026-10-01'}
];
const units = [
  {kind:'quiz',id:'class',student_id:'a',title:'단원 평가',total:2},
  {kind:'quiz',id:'class',student_id:'b',title:'단원 평가',total:2},
  {kind:'personal',id:'private',student_id:'b',title:'문법',subject:'개별 과정',total:3},
  {kind:'sound',id:'sound-1',title:'음운 변동 Lv.1',level:1,total:12},
  {kind:'idiom',id:'idiom-1',title:'',level:1,total:12},
  {kind:'spelling',id:'spelling-2',title:'2단계',level:2,total:10},
  {kind:'spelling',id:'spelling-1',title:'Lv.1',level:1,total:10},
  {kind:'literature',id:'lit2',title:'문학개념어 체화서 · 1강 · 점층 · 2회',total:3},
  {kind:'literature',id:'lit1',title:'문학개념어 · 2강 · 반복 · 1회',total:4},
  {kind:'literature',id:'new',title:'새 주제',total:2}
];
const results = [
  {student_id:'a',unit_id:'spelling-1',attempted:2,known:0,wrong:1,wrong_nos:[1],last_at:'2027-01-02T01:00:00+09:00'},
  {student_id:'a',unit_id:'lit1',attempted:4,known:4,first_correct:2,wrong:1,wrong_nos:[3],initial_wrong_nos:[1,3],
   retries:3,recovered:1,bookmark_reviews:2,last_at:'2027-01-01T17:00:00Z'},
  {student_id:'a',unit_id:'class',attempted:2,known:2,first_correct:1,wrong:1,wrong_nos:[2]},
  {student_id:'b',unit_id:'private',attempted:1,known:1,first_correct:0,wrong:1,wrong_nos:[3]},
  {student_id:'c',unit_id:'private',attempted:1,known:1,first_correct:1,wrong:0}
];

test('summary respects enrollment, private access and student IDs', () => {
  const payload = {students,units,results};
  const original = structuredClone(payload);
  const rows = build(payload);
  const [a,b,c] = rows;
  assert.equal(rows.length,3);
  assert.deepEqual(a.classes,['반 A']);
  assert.deepEqual(a.subjects.map(x=>x.title),['문학 개념어','한글 맞춤법','사자성어','음운 변동','수업 퀴즈']);
  assert.deepEqual([a.total,a.attempted,a.known,a.first_correct,a.wrong],[55,8,6,3,3]);
  assert.deepEqual([a.retries,a.recovered,a.bookmark_reviews],[3,1,2]);
  assert.equal(a.last_at,'2027-01-01T17:00:00.000Z');
  assert.deepEqual([b.total,b.attempted,b.subjects.at(-1).title],[58,1,'개별 과정']);
  assert.deepEqual([c.total,c.attempted,c.last_at,c.subjects.length],[53,0,null,4]);
  assert.deepEqual(payload,original);
});

test('legacy picks are excluded from first accuracy, not from progress', () => {
  const [a] = build({students,units,results});
  const spelling = a.subjects[1];
  assert.equal(rate(spelling.first_correct,spelling.known),'—');
  assert.equal(rate(spelling.attempted,spelling.total),'10%');
  assert.equal(rate(a.first_correct,a.known),'50%');
  assert.equal(rate(0,5),'0%');
  assert.equal(rate(2,3),'67%');
});

test('retired lessons remain isolated from active progress and other students', () => {
  const archive = [{student_id:'a',title:'이전 과정',total:5,correct:4}];
  const [a,b] = build({students,units,results,archive});
  assert.deepEqual(a.archive,archive);
  assert.deepEqual(b.archive,[]);
  assert.deepEqual([a.total,a.attempted],[55,8]);
});

test('rounds match app order and all future topics remain available', () => {
  const [a] = build({students,units:[...units,{kind:'future',id:'new-one',level:1,title:'새 단원',total:8}],results});
  const [lit,spell,idiom,sound] = a.subjects;
  assert.deepEqual(lit.groups.map(x=>x.title),['강조법','새 주제']);
  assert.deepEqual(lit.groups[0].units.map(x=>x.title),['1회 · 반복','2회 · 점층']);
  assert.deepEqual(lit.groups[0].units[0].initial_wrong_nos,[1,3]);
  assert.deepEqual(lit.groups[0].units[0].wrong_nos,[3]);
  assert.deepEqual(spell.groups[0].units.map(x=>x.title),['Lv.1 · 자주 헷갈리는 말','Lv.2 · 대화할 때 쓰는 표현']);
  assert.equal(idiom.groups[0].units[0].title,'Lv.1 · 일상 속 기본 표현');
  assert.equal(sound.groups[0].units[0].title,'Lv.1 · 변동의 종류');
  assert.equal(a.subjects.at(-1).kind,'future');
  assert.equal(a.total,63);
});
