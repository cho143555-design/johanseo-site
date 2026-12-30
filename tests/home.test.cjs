const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ColumnModel=require('../column-model.js');
const read=file=>fs.readFileSync(require('node:path').join(__dirname,'..',file),'utf8');
const html=read('index.html');
test('Home fallback is navigable, with all anchor destinations and no duplicated IDs',()=>{
 const ids=Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const m of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.equal((html.match(/class="story"/g)||[]).length,3);
 assert.ok(html.includes('/profile.webp?v=0e3e853d1da0'));
 assert.equal((html.match(/https:\/\/pf.kakao.com\/_xfxbxgfX\/chat/g)||[]).length,2);
});
function run(preview){
 const parent={},listeners={},api=[],nodes={};
 const node=id=>nodes[id]??={id,style:{},hidden:false,innerHTML:'',textContent:'',attrs:{},
   getAttribute(k){return this.attrs[k]},setAttribute(k,v){this.attrs[k]=v},
   querySelectorAll(){return []},querySelector(){return null},addEventListener(k,f){listeners[id+':'+k]=f}};
 node('verifyOpen').outerHTML=html.match(/<button [^>]*id="verifyOpen"[\s\S]*?<\/button>/)[0];
 for(const id of ['schoolLabel','schoolTitle'])node(id).innerHTML=html.split('id="'+id+'">')[1].split('</')[0];
 node('credentials').innerHTML=html.match(/<ul id="credentials"[^>]*>([\s\S]*?)<\/ul>/)[1];
 node('photo').attrs.src='/profile.webp?v=0e3e853d1da0';
 const liveIds=new Set(Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]));
 const document={getElementById:id=>liveIds.has(id)?node(id):null,addEventListener:(k,f)=>listeners[k]=f};
 const location={origin:'https://johanseo.com',hash:'',search:preview?'?preview=1':''};
 const window={parent,ColumnModel,addEventListener:(k,f)=>listeners[k]=f,SUPABASE_URL:'https://content.invalid',SUPABASE_ANON_KEY:'test'};
 window.top=preview?parent:window;
 const fetch=(url,options)=>{api.push({url,options});return Promise.resolve({ok:true,json:async()=>[{key:'hero',content:'제목: 저장된 제목'}]})};
 vm.runInNewContext(read('home.js'),{window,document,location,URLSearchParams,fetch,setTimeout,clearTimeout,AbortController});
 return {node,api,listeners,location,parent};
}
test('Preview trusts only the same-origin parent, escapes fields, and never sends click statistics',async()=>{
 const {listeners,api,node,parent,location}=run(true);
 const data={type:'jhs-preview',data:{hero:'제목: 편집 중인 **제목**',teacher:'이름: 선생님',portrait:'{"src":"https://untrusted.invalid/"}',lessons:'# 상세안내\n<img src=x>',faq:'Q: 질문\n<script>example</script>'}};
 listeners.message({source:parent,origin:'https://untrusted.invalid',data});
 listeners.message({source:{},origin:location.origin,data});
 assert.equal(node('headline').innerHTML,'');
 listeners.message({source:parent,origin:location.origin,data});
 await new Promise(r=>setImmediate(r));
 assert.equal(node('headline').innerHTML,'편집 중인<br><strong>제목</strong>');
 assert.ok(!node('questions').innerHTML.includes('<script>'));
 assert.ok(!node('lessons').innerHTML.includes('<img'));
 assert.ok(!node('photo').src?.startsWith('https://untrusted'));
 let stopped=false;
 listeners.click({target:{closest:()=>({dataset:{event:'student_open'}})},preventDefault(){stopped=true}});
 assert.ok(stopped);assert.equal(api.length,1);
});
test('Public view reads saved copy and click body contains just the event name',async()=>{
 const {listeners,node,api}=run(false);
 await new Promise(r=>setImmediate(r));
 assert.equal(node('headline').innerHTML,'저장된 제목');
 assert.equal(listeners.message,undefined);
 listeners.click({target:{closest:()=>({dataset:{event:'consult_hero'}})}});
 assert.deepEqual(JSON.parse(api.at(-1).options.body),{p_event:'consult_hero'});
 assert.equal(api.at(-1).options.referrerPolicy,'no-referrer');
});
test('Course rows stay informational, removing the preview also removes its handlers',()=>{
 const section=html.slice(html.indexOf('id="curriculum"'),html.indexOf('id="teacher"'));
 assert.match(section,/id="courseHeading">수업 안내<\/h2>\s*<a href="\/seosan">서산 국어 수업/);
 const courses=section.slice(section.indexOf('class="courses"'));
 assert.equal((courses.match(/<article>/g)||[]).length,2);
 assert.doesNotMatch(courses,/<a\s|<button|<input|미리보기/);
 for(const file of ['index.html','home.js','home.css']) assert.doesNotMatch(read(file),/시험\s*범위로\s*상담하기|문학\s*수업\s*미리보기|sampleJump|sampleTitle|id="sample"|#sample\b|\.sample\b|negativeText|positiveText/);
 assert.ok(read('columns.html').includes('문학 시간 단축'));
});
test('Home has one student entry in the header and keeps task shortcuts in the app',()=>{
 const menu=html.split('<header>')[1].split('</header>')[0];
 assert.equal((menu.match(/<a /g)||[]).length,2); // Logo and student app.
 assert.match(menu,/href="\/app" data-event="student_open">학생 앱/);
 assert.doesNotMatch(menu,/수업 안내/);
 assert.doesNotMatch(html,/quick-study|학생 바로가기|href="\/app#(?:grading|ask|scores)"/);
 assert.doesNotMatch(html.split('<body')[1],/네이버 블로그|blog\.naver\.com|guide-links/);
});
test('Column introduction is optional and the article list stays outside the disclosure',()=>{
 const archive=read('columns.html');
 assert.match(archive,/<details class="foreword">\s*<summary>칼럼을 읽기 전에<\/summary>\s*<div class="intro" id="intro">[\s\S]*?<\/details>\s*<\/div>\s*<\/div>\s*<div class="wrap library">/);
});
test('The full portrait and wordmark stay on the page without a separate results panel',()=>{
 const page=html.replace(/<dialog id="credentialsDialog"[\s\S]*?<\/dialog>/,'');
 const images=[...page.matchAll(/<img [^>]*src="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(images,['/profile.webp?v=0e3e853d1da0']);
 const css=read('home.css');
 assert.match(css,/\.portrait img\{[^}]*object-fit:contain/);
 assert.doesNotMatch(css,/object-fit:cover|clip-path|mask-image/);
 assert.equal((html.match(/<span>조한서<\/span> <b>국어<\/b>/g)||[]).length,2);
 for (const file of ['index.html','home.css','home.js']) assert.doesNotMatch(file==='index.html'?page:read(file),/monogram|korean-awards|교과우수상|awardDialog|awardOpen|id="records"|record-grid|백분위|표준점수/);
});
test('Home actions open the student page and contact channel',()=>{
 const hero=html.split('<section class="hero"')[1].split('</section>')[0];
 assert.match(hero,/href="\/app" data-event="student_open"><span>학생 페이지 둘러보기<\/span>/);
 assert.doesNotMatch(hero,/문학 문제 풀기|#literature/);
 assert.doesNotMatch(html,/\/app-demo|학생 앱은 이름과 확인번호로 로그인해야/);
});
test('Compact footer distinguishes student records from anonymous usage counts',()=>{
 const notice=html.match(/<details id="privacy">([\s\S]*?)<\/details>/)?.[1];
 assert.ok(notice);
 const copy=Array.from(notice.matchAll(/<p>(.*?)<\/p>/g),match=>match[1]).join(' ');
 assert.match(copy,/채점과 피드백.*저장/);
 assert.match(copy,/로그인 없이 풀면 기록이 남지 않습니다/);
 assert.match(copy,/조회 수와 클릭 수만.*이름과 답안은 제외/);
 assert.match(copy,/기록 확인·수정·삭제.*카카오톡/);
 assert.ok(copy.length<=160);
});
test('Study describes support without duplicate action buttons',async()=>{
 assert.doesNotMatch(html,/평가원 기출을 풀고|모의고사를 복기할 때는|학교 수업에서 강조한 내용을|헷갈리는 개념은 변형 문제로|주간 테스트로 이해도를 확인하고|답을 입력하고 바로 채점해요|배정된 과제를 열거나|비어 있는 답을 확인한 뒤/);
 assert.match(html,/매주 복습 테스트로 이해도를 점검하고,<br>막히는 부분은 수시로 질문</);
 const study=html.slice(html.indexOf('id="study"'),html.indexOf('id="evidence"'));
 assert.doesNotMatch(study,/<a |student-links|과제 채점|질문하기|성적 확인/);
 assert.doesNotMatch(study,/id="steps"|채점 결과|<button/);
 assert.match(read('columns.html'),/href="\/app#grading">과제 채점</);
 for (const page of [html,read('columns.html')]) assert.doesNotMatch(page,/href="\/?(?:homework|grade|notebox)\b|오답 복습/);
 assert.ok(!read('home.js').includes("$('steps')"));
 const {node}=run(false);
 await new Promise(r=>setImmediate(r));
 for(const id of ['examBody','schoolBody']) assert.equal(node(id).hidden,true);
});
test('Homepage default links match the dynamic recommendation order and omit the final mock exam post',()=>{
 const stories=Array.from(html.matchAll(/class="story" href="([^"]+)"/g),m=>m[1]);
 assert.deepEqual(stories,[10,1,12].map(n=>ColumnModel.legacy('#article-'+n)));
 assert.doesNotMatch(html,/사설 모의고사|D-100/);
 assert.ok(read('columns.html').includes('사설 모의고사'));
});
test('Editor previews still update the masthead, courses, columns and FAQ after layout changes',async()=>{
 const {listeners,location,parent,node}=run(true);
 const data={teacher:'이름: 조한서\n이력: 경력\n설명: **문학** — 더 이상 헷갈리지 않는 문학.',courses:'수능: 독서\n내신: 문학',columns:'제목: 문학 시간 단축\n\n발문',faq:'Q: 질문\n답변'};
 listeners.message({source:parent,origin:location.origin,data:{type:'jhs-preview',data}});
 await new Promise(r=>setImmediate(r));
 assert.equal(node('name').textContent,'조한서 선생님');
 assert.equal(node('photo').alt,'조한서 선생님');
 assert.equal(node('subjects').innerHTML,'<p><b>문학</b><span>더 이상 헷갈리지 않는 문학.</span></p>');
 assert.match(node('credentials').innerHTML,/경력/);
 assert.match(node('examBody').innerHTML,/독서/);
 assert.match(node('schoolBody').innerHTML,/문학/);
 assert.match(node('featured').innerHTML,/문학 시간 단축/);
 assert.match(node('questions').innerHTML,/답변/);
});

test('Home keeps a plain wordmark, a single eyebrow and the original contact destination',()=>{
 for (const file of ['index.html','home.css','home.js']) assert.doesNotMatch(read(file),/heroName|\.brand b::?(before|after)/);
 assert.match(html,/<p class="byline" id="eyebrow">수능 · 내신 국어<\/p>/);
 assert.match(html,/href="https:\/\/pf\.kakao\.com\/_xfxbxgfX\/chat" data-event="consult_hero"[^>]*>상담 문의<svg/);
 const subjects=[...html.matchAll(/<p><b>(문학|문법|독서)<\/b><span>(.*?)<\/span><\/p>/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(subjects,[['문학','더 이상 헷갈리지 않는 문학.'],['문법','단순 암기가 아닌 이해로.'],['독서','본질적 피지컬 훈련 중심.']]);
});

test('Columns and FAQs are closed by default with working native summaries and an archive link inside',()=>{
 const section=html.match(/<details class="fold" id="column">([\s\S]*?)<\/details>/);
 assert.ok(section);
 assert.match(section[1].trim(),/^<summary><h2>수능 국어 칼럼/);
 assert.match(section[1],/href="\/columns">전체 칼럼/);
 assert.equal((section[1].match(/class="story"/g)||[]).length,3);
 assert.doesNotMatch(section[1],/<p>/);
 assert.match(html,/<details class="fold" id="faq">\s*<summary><h2>자주 묻는 질문/);
});
test('Only the masthead uses a color sweep and the decorative edge stays separate from the portrait',()=>{
 const css=read('home.css');
 const sweeps=Array.from(css.matchAll(/([^{}]+)\{[^{}]*gradient\(/g),m=>m[1].trim().split('\n').at(-1));
 assert.deepEqual(sweeps,['.hero']);
 assert.match(css,/--field:radial-gradient\([^;]*var\(--night\)/);
 assert.match(css,/\.intro\{[^}]*background:var\(--field\)/);
 assert.doesNotMatch(css,/conic-gradient|\.stage::?(before|after)|text-shadow|box-shadow|background-clip:\s*text/);
 assert.match(html,/<svg class="fold-edge" aria-hidden="true"[^>]*>[\s\S]*?<\/svg>\s*<img id="photo"/);
 assert.match(css,/\.btn\{[^}]*background:var\(--action\)/);
});
test('Preview refresh preserves an open column list and shows only the current title, with old anchors supported',async()=>{
 const {listeners,location,parent,node}=run(true);
 node('column').open=true;
 const data={columns:'제목: 시간이 부족한 이유\n\n시간 부족은 사실 실력 부족이야.',featured:'시간이-부족한-이유'};
 listeners.message({source:parent,origin:location.origin,data:{type:'jhs-preview',data}});
 await new Promise(r=>setImmediate(r));
 assert.equal(node('column').open,true);
 assert.match(node('featured').innerHTML,/시간이 부족한 이유/);
 assert.doesNotMatch(node('featured').innerHTML,/시간 부족은/);
 node('column').open=false;
 location.hash='#featured';
 listeners.hashchange();
 assert.equal(node('column').open,true);
 location.hash='#install';
 listeners.hashchange();
 assert.equal(node('faq').open,true);
 assert.equal(node('install').open,true);
});

test('Only the reviewed public copies are offered inside the closed document viewer',()=>{
 const viewer=html.match(/<dialog id="credentialsDialog"([^>]*)>([\s\S]*?)<\/dialog>/);
 assert.ok(viewer);
 assert.doesNotMatch(viewer[1],/\bopen\b/);
 assert.match(html,/<b>100점<\/b>까지<button [^>]*aria-controls="credentialsDialog"[^>]*>인증<svg/);
 assert.match(viewer[2],/id="showScore"[^>]*>수능 성적표<\/button>/);
 assert.match(viewer[2],/id="showAwards"[^>]*>생기부 수상 내역<\/button>/);
 const notes=viewer[2].split('id="awardsCaption"')[1].split('id="verifyZoom"')[0];
 assert.match(notes,/생기부 일부 발췌/);
 assert.match(notes,/국어 내신 1등을 밥 먹듯이 했으며, 국어 관련 탐구대회에서도 수상하였습니다/);
 assert.match(notes,/국어 내신, 수행평가, 세특, 교내대회 전부 도와드립니다/);
 assert.doesNotMatch(notes,/교과우수상 2회/);
 assert.match(viewer[2],/표준점수 142, 백분위 99, 1등급/);
 assert.match(viewer[2],/원점수가 표시되지 않습니다/);
 assert.match(viewer[2],/국어 교과우수상 2회/);
 const assets=[...viewer[2].matchAll(/<img [^>]*src="\/([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(assets,['brand/korean-csat-2026.webp','brand/korean-awards.webp']);
 const digests=assets.map(file=>{
   const bytes=fs.readFileSync(require('node:path').join(__dirname,'..',file));
   return require('node:crypto').createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 });
 assert.deepEqual(digests,['eb07219a05df16e50c8276e8657692ddfde3e984','8321322d0f444d8f28341b431fa891bbb1f2cf43']);
});
test('School-specific instruction comes first and regional expertise follows the lesson description',()=>{
 const school=html.split('id="schoolLabel"')[1].split('</article>')[0];
 assert.match(school,/^>내신 국어<\/p>\s*<h3 id="schoolTitle">학교별 출제 경향에 맞춘 수업<\/h3>/);
 assert.match(school,/학교 프린트와 필기를 분석하고,<br>실전 모의고사로 마무리\.[\s\S]*서산 지역, 특히 <strong>서령고 내신<\/strong>에 강합니다\./);
});
test('Saved profile and previous defaults keep the document button and a general course title after refresh',async()=>{
 const {listeners,location,parent,node}=run(true);
 const edit=data=>listeners.message({source:parent,origin:location.origin,data:{type:'jhs-preview',data}});
 edit({hero:'내신라벨: 내신 국어\n내신제목: 모든 경우의 수를 완벽히 대비.',teacher:'이력: 고1 노베이스에서 2026학년도 수능 국어 **100점**까지\n이력: 중앙대학교 국어국문학부'});
 await new Promise(r=>setImmediate(r));
 assert.equal(node('schoolLabel').innerHTML,'내신 국어');
 assert.equal(node('schoolTitle').innerHTML,'학교별 출제 경향에 맞춘 수업');
 edit({hero:'내신라벨: 내신 국어 · 서산 지역 전문\n내신제목: 서령고 내신에 특화된 수업'});
 assert.equal(node('schoolLabel').innerHTML,'내신 국어');
 assert.equal(node('schoolTitle').innerHTML,'학교별 출제 경향에 맞춘 수업');
 assert.equal(node('credentials').innerHTML.match(/id="verifyOpen"/g).length,1);
 assert.match(node('credentials').innerHTML,/class="score-line">2026학년도/);
 edit({hero:'내신라벨: 새 라벨\n내신제목: 새 수업',teacher:'이력: 새 이력'});
 assert.equal(node('schoolLabel').innerHTML,'새 라벨');
 assert.equal(node('schoolTitle').innerHTML,'새 수업');
 assert.doesNotMatch(node('credentials').innerHTML,/verifyOpen/);
});
test('Switching documents and reopening the modal reset scrolling and magnification',async()=>{
 const {listeners,node}=run(false);
 await new Promise(r=>setImmediate(r));
 const viewport=node('verifyViewport'),dialog=node('credentialsDialog');
 let zoomed=false;
 viewport.classList={toggle:(k,state)=>{zoomed=state},contains:()=>zoomed};
 viewport.clientWidth=320;
 viewport.clientHeight=200;
 node('scorePanel').offsetWidth=1420;
 node('scorePanel').offsetHeight=916;
 dialog.showModal=()=>{dialog.open=true};
 dialog.close=()=>{dialog.open=false};
 const open=()=>listeners['credentials:click']({target:{closest:()=>node('verifyOpen')},preventDefault(){}});
 open();
 assert.equal(dialog.open,true);
 assert.equal(node('scorePanel').hidden,false);
 listeners['verifyZoom:click']();
 assert.ok(zoomed && viewport.scrollLeft>0);
 listeners['showAwards:click']();
 assert.equal(zoomed,false);
 assert.equal(viewport.scrollLeft,0);
 assert.equal(node('awardsPanel').hidden,false);
 assert.equal(node('showAwards').attrs['aria-pressed'],'true');
 listeners['credentialsDialog:click']({target:dialog});
 assert.equal(dialog.open,false);
 open();
 assert.equal(node('scorePanel').hidden,false);
 assert.equal(node('awardsCaption').hidden,true);
});
