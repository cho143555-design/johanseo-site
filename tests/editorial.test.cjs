const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {editField,fieldValues,portrait,validate,blocks,writeBlock} = require('../editorial.js');
const C = require('../column-model.js');

test('guided fields keep legacy hero and teacher settings and extra keys intact',()=>{
  const source='윗줄: 상단\r\n제목: 첫째\r\n제목: 둘째\r\n기타:  기존값\r\n수능제목: 분류';
  assert.deepEqual(fieldValues(source,'제목'),['첫째','둘째']);
  const result=editField(source,'제목','초안\n둘째: **강조**');
  assert.equal(result,'윗줄: 상단\n제목: 초안\n제목: 둘째: **강조**\n기타:  기존값\n수능제목: 분류');
  assert.equal(validate('hero',result),'');
  assert.ok(validate('hero',editField(result,'제목','')));
  assert.equal(editField('이름: A','강점','B\nC'),'이름: A\n강점: B\n강점: C');
  assert.ok(validate('teacher','강점: B'));
  const courses=editField(editField('','수능','가\n나'),'내신','다');
  assert.equal(courses,'수능: 가\n수능: 나\n내신: 다');
  assert.equal(validate('courses',courses),'');
  assert.ok(validate('courses','내신라벨: 다'));
});

test('editing one column keeps its slug, category, intro, and neighboring articles',()=>{
  const intro='안내\n\n범주: 첫 묶음\n제목: 1. 가\n\n본문\n\n';
  const tail='범주: 둘째 묶음\n제목: 3. 다\n본문';
  const source=intro+'제목: 2. 나\n본문\n\n'+tail;
  const items=blocks(source,'columns');
  assert.equal(items.length,3);
  assert.equal(items[1].category,'첫 묶음');
  const updated=writeBlock(source,'columns',items[1],{title:'2. 나나',address:'주소: 나',body:'첫 문단\n\n두 번째'});
  assert.ok(updated.startsWith(intro));
  assert.ok(updated.endsWith(tail));
  assert.equal(blocks(updated,'columns')[1].address,'주소: 나');
  assert.equal(blocks(updated,'columns')[1].body,'첫 문단\n\n두 번째');
  const articles=C.parse(updated).items;
  assert.equal(articles[1].href,C.parse(source).items[1].href);
  assert.equal(validate('columns',updated,false,articles),'');
  assert.ok(validate('columns',updated+'\n제목: ',false,articles));
  assert.equal(validate('featured','다\n나',false,articles),'');
  assert.ok(validate('featured','가\n가',false,articles));
  assert.ok(validate('featured','없는-글',false,articles));
  assert.equal(writeBlock(source,'columns',items[1],null),intro+tail);
});

test('question and answer editing supports paragraphs and rejects orphan headings',()=>{
  const source='Q: 첫째\n문단\n\n둘째\n\nQ: 다음\n답';
  const [first]=blocks(source,'faq');
  assert.equal(first.body,'문단\n\n둘째');
  assert.equal(validate('faq',source),'');
  assert.ok(validate('faq',source+'\nQ: '));
  assert.ok(validate('faq',source+'\nQ: 답 없는 질문'));
  assert.equal(writeBlock(source,'faq',first,null),'Q: 다음\n답');
});

test('an empty evidence section is valid, publication requires explicit permission, phone and email are rejected',()=>{
  assert.equal(validate('evidence','',false),'');
  assert.ok(validate('evidence','테스트',false));
  assert.ok(validate('evidence','010-0000-0000',true));
  assert.ok(validate('evidence','a@example.net',true));
  assert.equal(validate('evidence','테스트',true),'');
});

test('portraits only allow the bundled image and recompressed local pixels',()=>{
  assert.equal(portrait('').position,10);
  assert.equal(portrait(JSON.stringify({src:portrait('').src,position:120})).position,100);
  assert.equal(portrait(JSON.stringify({src:'data:image/jpeg;base64,dGVzdA==',position:-1})).position,0);
  assert.equal(portrait(JSON.stringify({src:'data:image/webp;base64,dGVzdA==',position:5})).position,5);
  for (const src of ['data:image/svg+xml;base64,ab','javascript:alert()','https://example.com/image.png'])
    assert.ok(validate('portrait',JSON.stringify({src})));
});

test('preview frame sends only homepage values to the exact same origin; writes check for concurrent edits',()=>{
  const script=readFileSync(join(__dirname,'../editorial.js'),'utf8');
  assert.match(script,/if\(!entry\.public\) continue/);
  assert.match(script,/postMessage\(\{type:'jhs-preview',data\},location\.origin\)/);
  assert.match(script,/eq\('updated_at',current\.data\.updated_at\)/);
  assert.doesNotMatch(script,/\.innerHTML\s*=/);
  assert.match(script,/timeZone:'Asia\/Seoul'/);
  assert.match(script,/\.from\('editor_revisions'\)/);
  assert.match(script,/'admin:ready',initialize/);
});
