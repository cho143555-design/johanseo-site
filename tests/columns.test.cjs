const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../column-model.js');
const html = fs.readFileSync(path.join(__dirname,'../columns.html'),'utf8');
const titles = Array.from(html.matchAll(/<summary>\s*<span class="num">(\d+)<\/span>\s*<h3>([^<]+)<\/h3>/g), m=>[m[1],m[2]]);
const raw = titles.map(([number,title])=>'제목: '+number+'. '+title).join('\n');

test('Bundled public archive keeps all 15 articles and matches old home fragments',()=>{
  assert.equal(titles.length,15);
  assert.equal((html.match(/<div class="article-body">/g)||[]).length,15);
  const {items}=C.parse(raw);
  for (const item of items) {
    assert.equal(item.href,C.legacy('#article-'+Number(item.number)));
    assert.equal(new URL(item.href,'https://johanseo.com').searchParams.get('read'),item.slug);
  }
  assert.equal(C.legacy('#all-columns'),'/columns');
  assert.equal(C.legacy('#article-0'),'');
  assert.equal(C.legacy('#teacher'),'');
  assert.deepEqual(C.featured(items).map(x=>x.number),['10','01','12']);
  [11,12,14].forEach((n,i)=>assert.equal(C.legacy('#featured-'+(i+1)),items[n-1].href));
});
test('Reordering, renumbering and explicit addresses keep stable article URLs',()=>{
  const reordered = C.parse(raw.split('\n').reverse().join('\n')).items;
  assert.deepEqual(reordered.map(x=>x.href),C.parse(raw).items.reverse().map(x=>x.href));
  const [entry] = C.parse('제목: 2. 모의고사가 직후 15분').items;
  assert.equal(entry.href, C.legacy('#article-14'));
  assert.equal(C.parse('제목: 1. 모의고사 복기\n주소: 모의고사-직후-15분\n본문').items[0].href,entry.href);
  const duplicates = C.parse('제목: 감\n제목: 감\n제목: 감-2').items;
  assert.equal(new Set(duplicates.map(x=>x.href)).size,3);
});
test('Category and search intersect, with spacing, case and emphasis normalized',()=>{
  const {intro,items}=C.parse('안내\r\n\r\n범주: 시험장\r\n제목: 1. 시간\r\n**모의고사** 직후\r\n복기\r\n\r\n시험지 메모\r\n범주: 평소\r\n제목: 2. EBS 연계\r\n복기');
  assert.deepEqual(intro,['안내']);
  assert.deepEqual(items[0].paragraphs,['**모의고사** 직후\n복기','시험지 메모']);
  assert.equal(C.filter(items,'시험장','복기').length,1);
  assert.equal(C.filter(items,'','모 의 고 사 직후')[0].number,'01');
  assert.equal(C.filter(items,'','ebs')[0].number,'02');
  assert.equal(C.filter(items,'시험장','EBS').length,0);
  assert.equal(C.filter(items,'','  ').length,2);
  assert.equal(C.parse('').items.length,0);
});
test('Pinned articles use editorial order with titles and slugs, without duplicate results',()=>{
  const {items}=C.parse(raw);
  assert.deepEqual(C.featured(items,'모의고사-직후-15분\n사설 모의고사\n사설 모의고사').map(x=>x.number),['14','11']);
  assert.deepEqual(C.featured(items,['손가락 걸기','감']).map(x=>x.number),['04','09']);
});

test('Homepage teasers keep whole opening sentences and do not change the archive',()=>{
  const lead='매일, 가능하면 아침에 하기를 권해.';
  const items=C.parse('제목: 국어공부, 아침에 해야하나요?\n'+lead+" 먼저 '매일'부터.").items;
  assert.equal(C.featured(items)[0].excerpt,lead);
  assert.notEqual(items[0].excerpt,lead);
});
