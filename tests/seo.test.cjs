const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const columns = require('../column-model.js');
const root = 'https://johanseo.com';
const home = read('index.html');
const guides = ['/seosan'];
const htmlFor = slug => slug === '/' ? home : read(slug.slice(1) + '.html');

test('Home remains region-neutral and links to the Seosan course guide', () => {
  const front = home.split('<section id="curriculum"')[0];
  assert.doesNotMatch(front, /서산|서령고|루틴하이/);
  for (const slug of guides) assert.ok(home.includes('href="' + slug + '"'));
  const page = htmlFor('/seosan');
  assert.match(page, /서산 루틴하이 입시학원 <time datetime="2027-01-23">1\/23 토요일 개강<\/time>/);
  assert.doesNotMatch(page, /출강 예정|21:00|24:00|21시부터/);
  assert.match(page, /<h1[^>]*>.*중·고등.*내신·수능 국어/);
  const band = page.split('class="school-band"')[1].split('</section>')[0];
  assert.match(band, /고등 내신 전문[\s\S]*?서산여고\s*·\s*서령고/);
  assert.doesNotMatch(page, /서일고|부석고|대산고|중앙고|교과우수상|korean-awards|popovertarget="awards"/);
  assert.match(band, /학교별 프린트·내신 정밀 분석/);
  assert.match(band, /매주 꼼꼼한 클리닉과 복습 테스트로/);
  assert.match(band, /학교 기출에 기반한 실전 모의고사/);
  assert.match(page, /popovertarget="scorecard"/);
  const [intro, csat] = page.split('<section id="course"');
  assert.doesNotMatch(intro, /EBS 연계|2026학년도 수능 국어/);
  assert.match(csat, /2026학년도 수능 국어/);
  assert.match(csat, /EBS 연계/);
});

test('Removed school-specific guide has no linked assets, navigation or sitemap entries', () => {
  for (const file of ['seoryeong.html', 'guide.css'])
    assert.equal(fs.existsSync(path.join(__dirname, '..', file)), false);
  for (const file of ['index.html', 'seosan.html', 'columns.html', 'sitemap.xml'])
    assert.doesNotMatch(read(file), /\/seoryeong\b|\/guide\.css\b/);
  assert.match(home, /<strong>서령고 내신<\/strong>/);
});

test('Seosan keeps just the student app in navigation and the phone number in the banner and footer', () => {
  const page = htmlFor('/seosan');
  const hero = page.split('<section class="hero"')[1].split('</section>')[0];
  assert.match(page, /href="\/home\.css[?"]/);
  assert.match(hero, /class="fold-edge"/);
  assert.match(hero, /<h1[^>]*>중·고등<br>내신·수능 국어<\/h1>/);
  const nav = page.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.equal((nav.match(/<a\b/g) || []).length, 1);
  assert.match(nav, /href="\/app">학생 앱/);
  assert.doesNotMatch(page, /kakao|문학 문제 풀기|\/app#|상담 문의/);
  assert.equal((hero.match(/<a\b/g) || []).length, 1);
  for (const area of [hero, page.split('<footer>')[1]]) {
    assert.match(area, /href="tel:01098099279"[^>]*>010-9809-9279<\/a>/);
  }
  assert.match(page, /<section id="school"[\s\S]*?id="school-title">내신 국어/);
});

test('Seosan links to the venue and describes study support without student shortcuts', () => {
  const page = htmlFor('/seosan');
  const map = 'https://map.naver.com/p/search/' + encodeURIComponent('충청남도 서산시 동서1로 197');
  for (const area of [page.split('<section id="school"')[0], page.split('<footer>')[1]]) {
    assert.ok(area.includes('href="' + map + '" target="_blank" rel="noopener noreferrer"'));
    assert.match(area, /서산시 동서1로 197, 2층/);
  }
  const manage = page.split('id="manage"')[1].split('</section>')[0];
  assert.match(manage, /복습 테스트[\s\S]+과제 관리[\s\S]+틀린 문제/);
  assert.doesNotMatch(manage, /<a\b|과제 채점|질문하기|성적 확인/);
});

test('Canonical URLs, sharing tags and JSON-LD point at each public page', () => {
  const titles = new Set();
  for(const slug of ['/', ...guides]) {
    const page = htmlFor(slug);
    const url = root + slug;
    assert.ok(page.includes('<link rel="canonical" href="' + url + '">'));
    assert.ok(page.includes('<meta property="og:url" content="' + url + '">'));
    assert.doesNotMatch(page, /noindex/);
    assert.equal((page.match(/<h1\b/g) || []).length, 1);
    const title = page.match(/<title>(.*?)<\/title>/)[1];
    titles.add(title);
    const graph = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]+?)<\/script>/)[1])['@graph'];
    assert.ok(graph.some(x => x['@type']==='WebPage' && x.url===url && x.name===title));
    assert.ok(graph.some(x => x['@id']===root+'/#teacher' && x.name==='조한서'));
    const ids = Array.from(page.matchAll(/\sid="([^"]+)"/g), m=>m[1]);
    assert.equal(ids.length, new Set(ids).size);
    for (const [,id] of page.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), id);
    if (slug==='/') continue;
    assert.match(page, /<meta name="description" content="서산여고·서령고 내신 국어 전문/);
    assert.doesNotMatch(page, /\/app-demo|학생 페이지 둘러보기|수업 예시|승객의 대기 시간|type="radio"/);
    assert.match(page, /href="\/columns">수능 국어 칼럼<svg/);
    assert.doesNotMatch(page, /<form\b|<script src=|과외 모집|수강 신청/);
    assert.ok(page.includes('href="/"'));
  }
  assert.equal(titles.size, guides.length + 1);
});

test('Public sitemap covers all bundled columns and guides without private app routes', () => {
  const actual = Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]);
  const articles = Array.from(read('columns.html').matchAll(/<summary>\s*<span class="num">(\d+)<\/span>/g), m=>columns.legacy('#article-'+Number(m[1])));
  assert.ok(articles.length>0);
  assert.deepEqual(actual.sort(), ['/',...guides,'/columns',...articles].map(p=>root+p).sort());
  assert.ok(read('robots.txt').includes('Sitemap: '+root+'/sitemap.xml'));
  for (const p of guides) for(const [,href] of htmlFor(p).matchAll(/href="(\/columns\?read=[^"]+)"/g)) assert.ok(actual.includes(root+href));
});

test('Previously shared school URLs point to the remaining course information',()=>{
 const rules=read('_redirects').trim().split('\n');
 for(const suffix of ['','/','.html'])assert.ok(rules.includes('/seoryeong'+suffix+' /seosan#school 301'));
 assert.match(read('seosan.html'),/id="school"/);
});
