const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const columns = require('../column-model.js');
const root = 'https://johanseo.com';
const home = read('index.html');
const guides = ['/seosan', '/seoryeong'];
const htmlFor = slug => slug === '/' ? home : read(slug.slice(1) + '.html');

test('Home remains region-neutral and links to both static guides', () => {
  const front = home.split('<section id="curriculum"')[0];
  assert.doesNotMatch(front, /서산|서령고|루틴하이/);
  for (const slug of guides) assert.ok(home.includes('href="' + slug + '"'));
  const page = htmlFor('/seosan');
  assert.match(page, /서산 루틴하이 입시학원 <time datetime="2027-01-23">1\/23 토요일 개강<\/time>/);
  assert.doesNotMatch(page, /출강 예정|21:00|24:00|21시부터/);
  assert.match(page, /<h1[^>]*>.*중·고등.*내신·수능 국어/);
  const band = page.split('class="school-band"')[1].split('</section>')[0];
  for (const name of ['서산여고','서령고','서일고','부석고','대산고','중앙고']) assert.ok(band.includes(name));
  assert.doesNotMatch(page, /서산중앙고|교과우수상|korean-awards|popovertarget="awards"/);
  assert.doesNotMatch(htmlFor('/seoryeong'), /교과우수상/);
  assert.match(page, /popovertarget="scorecard"/);
  const [intro, csat] = page.split('<section id="course"');
  assert.doesNotMatch(intro, /EBS 연계|2026학년도 수능 국어/);
  assert.match(csat, /2026학년도 수능 국어/);
  assert.match(csat, /EBS 연계/);
  assert.match(htmlFor('/seoryeong'), /학생 앱의 연습 문항/);
});

test('Seosan uses the home portrait and provides both actions above the courses', () => {
  const page = htmlFor('/seosan');
  const hero = page.split('<section class="hero"')[1].split('</section>')[0];
  assert.match(page, /href="\/home\.css[?"]/);
  assert.match(hero, /class="fold-edge"/);
  assert.match(hero, /<h1[^>]*>중·고등<br>내신·수능 국어<\/h1>/);
  assert.match(hero, /href="\/app-demo"/);
  assert.match(hero, /href="https:\/\/pf\.kakao\.com\/[^"]+\/chat"/);
  assert.match(page, /<nav[^>]*>[\s\S]*?href="\/app"/);
  assert.match(page, /<section id="school"[\s\S]*?href="\/seoryeong"/);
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
    if (slug === '/seoryeong') {
      assert.equal((page.match(/type="radio"/g)||[]).length, 2);
      assert.equal((page.match(/class="sr-only correct"/g)||[]).length, 1);
    } else {
      assert.doesNotMatch(page, /독서 수업 예시|승객의 대기 시간|type="radio"/);
      assert.match(page, /href="\/columns\?read=/);
    }
    assert.doesNotMatch(page, /<form\b|<script src=|과외 모집|수강 신청/);
    assert.ok(page.includes('href="'+guides.find(x=>x!==slug)+'"'));
  }
  assert.equal(titles.size, 3);
});

test('Public sitemap covers all bundled columns and guides without private app routes', () => {
  const actual = Array.from(read('sitemap.xml').matchAll(/<loc>(.*?)<\/loc>/g),m=>m[1]);
  const articles = Array.from(read('columns.html').matchAll(/<summary>\s*<span class="num">(\d+)<\/span>/g), m=>columns.legacy('#article-'+Number(m[1])));
  assert.ok(articles.length>0);
  assert.deepEqual(actual.sort(), ['/',...guides,'/columns',...articles].map(p=>root+p).sort());
  assert.ok(read('robots.txt').includes('Sitemap: '+root+'/sitemap.xml'));
  for (const p of guides) for(const [,href] of htmlFor(p).matchAll(/href="(\/columns\?read=[^"]+)"/g)) assert.ok(actual.includes(root+href));
});
