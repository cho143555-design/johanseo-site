'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const catalog = require('../literature-catalog.js');
const guide = require('../literature-guide.js');
const model = require('../quiz-model.js');

// Previously these five sets had the same caption. No live questions or
// solutions are needed for checking the catalog and subset behavior.
const ids = [
  "fb5d873b-301c-5baf-915b-de22b965a651",
  "de72f4aa-2a40-4b35-938c-41e077924511",
  "2f95746d-89ef-4cc4-a1ab-6baecbd1ac98",
  "a8a2f863-18d0-46df-b823-1b8af968b2cd",
  "0623df28-a1b4-40e6-a68f-70febacd93b7"
];
const units = ids.map((id,i)=>({
  id, kind:'literature',title:'문학개념어 · '+i+'강 · 설의와 연쇄 · 1회',total:i<3?2:3,
}));
const definitions = [
  [['설의법'],['연쇄법']],
  [['설의법'],['영탄법']],
  [['영탄법','독백'],['도치법']],
  [['설의법','회상'],['설의법','시상'],['도치법']],
  [['설의법'],['영탄법','예찬'],['설의법','정서']]
];

test('a broad chapter, five accurate captions and the same rounds in the teacher report',()=>{
  const input = units.slice().reverse();
  const index = catalog.index(input);
  assert.equal(index.groups.length,1);
  assert.equal(index.groups[0].name,'말투와 문장 배열');
  assert.deepEqual(index.rows.map(x=>x.id),ids);
  const titles = ids.map(id=>index.titles.get(id).topic);
  assert.equal(new Set(titles).size,5);
  assert.doesNotMatch(titles[2],/설의|연쇄/);
  assert.match(titles[2],/영탄.*도치/);
  const [student] = model.build({students:[{id:'s'}],units:input,results:[]});
  const chapter = student.subjects[0].groups[0];
  assert.equal(chapter.title,index.groups[0].name);
  assert.deepEqual(chapter.units.map(u=>u.title),titles.map((t,i)=>(i+1)+'회 · '+t));
  assert.equal(student.total,12);
});

test('guides resolve by original question number on review, bookmarks and guest retries',()=>{
  for (const [i,questions] of definitions.entries()) {
    for (const [j,expected] of questions.entries()) {
      const initial = guide.forQuestion(ids[i],{},j+1);
      assert.deepEqual(initial.map(x=>x.name), expected);
      assert.ok(initial.every(x=>x.meaning && x.example));
      assert.deepEqual(initial, guide.forQuestion(ids[i],{number:j+1},1));
      assert.deepEqual(initial, guide.forQuestion(ids[i],{prompt:'Q'+(j+1)+'\n'},1));
      assert.deepEqual(initial, guide.forQuestion(ids[i],{number:j+1,answer:1,picked:2},1));
    }
  }
});

test('an unfamiliar set does not inherit a lesson from a similar title',()=>{
  const copy = {...units[0],id:'other'};
  assert.equal(catalog.index([copy]).rows[0],copy);
  assert.deepEqual(guide.forQuestion(copy.id,{number:1},1),[]);
  assert.deepEqual(guide.forQuestion(ids[0],{number:99},1),[]);
});
