(() => {
'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
 zoomIn:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6',
 bookmark:'M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1Z',
 home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 book:'M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15',
 test:'M8 5H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1h-3M8 3h8v4H8zM8 14l3 3 5-6',
 pen:'M19 14v5q0 2-2 2H5q-2 0-2-2V7q0-2 2-2h5M8 16l1-4L18 3a2 2 0 0 1 3 3l-9 9-4 1M16 5l3 3',
 scores:'M4 20v-7M12 20V4M20 20V9',
 star:'M12 2l3 6.5 7 1-5 5 1.2 7-6.2-3.3-6.2 3.3 1.2-7-5-5 7-1Z',
 me:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21c0-9 16-9 16 0Z',
 gift:'M2.5 8h19v4h-19zM4 12v9h16v-9M12 8v13m0-13Q10 2 7 3a2.6 2.6 0 0 0 1 5h8a2.6 2.6 0 0 0 1-5q-3-1-5 5Z',
 arrow:'M5 12h14m-6-6 6 6-6 6', next:'m9 5 7 7-7 7', back:'m15 5-7 7 7 7',
 close:'M6 6l12 12M18 6 6 18', check:'M4 12l5 5L20 6',
 refresh:'M21 4v6h-6M3 20v-6h6M4 9a8.3 8.3 0 0 1 17 1M20 15a8.3 8.3 0 0 1-17-1',
 lock:'M6 10h12v11H6zM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
 crown:'M3 6l5 5 4-8 4 8 5-5-2 11H5zm3 14h12',
 grade:'M10 3H4v18h16V10m-9 3 9-9-2-2-9 9-1 3 3-1M8 17h8',
 leave:'M11 3H4v18h7m-1-9h11m-4-4 4 4-4 4',
};
const icon=k=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`;
// Assessments are currently taken in class. Keep teacher records separate.
const showAssessments=false;
const pages={home:'홈',book:'과제',...(showAssessments?{test:'테스트'}:{}),scores:'성적',me:'나'};
const kinds={homework:'과제',test:'레벨테스트',offline:'레벨테스트',quiz:'복습 퀴즈'};
const kindIcon={homework:'book',test:'test',offline:'test',quiz:'pen'};
const day=x=>new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'}).formatToParts(new Date(x)).filter(y=>y.type!=='literal').map(y=>y.value).join('/');
const due=x=>day(x)+' '+new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(x));
const stages=[
 {art:'1',name:'책을 읽는 백호'},
 {art:'2',name:'목도리를 두른 백호'},
 {art:'3',name:'안경을 쓴 백호'},
 {art:'4',name:'서당에 간 백호'},
 {art:'5',name:'갓을 쓴 백호'},
 {art:'official',name:'벼슬을 얻은 백호'},
 {art:'6',name:'임금이 된 백호'},
 {art:'pearl',name:'여의주를 안은 백호'},
 {art:'hatchling',name:'아기 청룡을 만난 백호'},
 {art:'embrace',name:'서로 꼭 안은 청룡과 백호'}
];
function person(n,priority=false){
 const {art,name}=stages[n-1];
 return `<img class="portrait" src="/brand/scholar-${art}.webp" alt="${priority?name:''}" draggable="false" ${priority?'fetchpriority="high"':'decoding="async"'}>`;
}
const land=`<svg viewBox="0 0 520 280" preserveAspectRatio="none" aria-hidden="true" class="land">
 <path fill="#ffffff" opacity=".52" d="M220 280C240 104 289 20 414 17C480 16 521 54 542 85V280Z"/>
 <path fill="#b6cff0" d="M0 263Q96 216 143 234T286 198Q334 158 380 188T520 124V280H0Z"/>
 <path fill="#97bce8" d="M0 278Q51 270 103 273T238 229T350 231T520 188V280H0Z"/>
 <path fill="#759dd4" d="M188 280Q309 227 359 250T520 232V280Z"/>
 <g fill="#fff" opacity=".88"><path d="M266 71q0 13-12 15 12 1 12 15 1-14 12-15-11-2-12-15m205-27q0 10-9 12 9 2 9 12 1-10 9-12-8-2-9-12"/>
 <circle cx="237" cy="110" r="3"/><circle cx="495" cy="35" r="2.7"/></g></svg>`;
const toItem=i=>'#item/'+encodeURIComponent(i.id);
const link=(url,label)=>`<a class="link" href="${esc(url)}">${label} ${icon('next')}</a>`;
const route=()=>location.hash.slice(1).split('/');
const content=$('content'),modal=$('modal');
let data,user,version=0,loading=false,task=null,filter='all',series='book',selected=null,scoreGroup=null,timer;
const drafts=new Map();
const lv=()=>data.level;
const waiting=()=>data.gifts.filter(g=>!g.delivered_at).length;
const misses=i=>i.result?(i.remaining??i.result.total-i.result.correct):0;
const nextLit=()=>{
 const rows=bookRows();
 return rows.find(i=>misses(i)>0)||rows.find(i=>!i.result&&drafts.has(i.id))||rows.find(i=>!i.result);
};
const litURL=i=>'#literature/'+encodeURIComponent(i.id);
const practiceURL=i=>litURL(i)+(misses(i)?'/retry':'');
function litProgress(rows=bookRows()){
 const total=rows.reduce((n,i)=>n+i.count,0);
 const solved=rows.reduce((n,i)=>n+(i.result?i.count-misses(i):0),0);
 return solved+' / '+total;
}
const giftSummary=()=>waiting()?'수령 대기 '+waiting()+'개':'내역 보기';
const ordered=()=>data.items.filter(i=>i.result).sort((a,b)=>Date.parse(b.result.submitted_at||b.date)-Date.parse(a.result.submitted_at||a.date));
const pending=()=>data.items.filter(i=>!i.result&&i.kind!=='offline').sort((a,b)=> (a.due_at||'z').localeCompare(b.due_at||'z')||b.date.localeCompare(a.date));
const group=i=>kindIcon[i.kind];
const getItem=id=>data.items.find(i=>String(i.id)===String(id));
// Each graph uses one server-authorized class. Keep personal work separate even
// if a class has a similar name. The student never receives classmates' records.
function dashboard(payload){
 const roster=new Map(payload.classes.map(c=>[c.id,c.name]));
 const items=payload.items.filter(i=>showAssessments||i.kind==='homework').map(i=>{
  if(i.class_id && roster.has(i.class_id))return {...i,class_name:roster.get(i.class_id)};
  return {...i,class_id:'',class_name:null,result:i.result&&{...i.result,rank:null,participants:null,tied:false,average:null,highest:null}};
 });
 return {...payload,items};
}
function followScore(i){
 if(!i)return;
 series=group(i);scoreGroup=i.class_id;selected=String(i.id);
}
function subject(i){
 return i.class_name?kinds[i.kind]+' · '+esc(i.class_name):i.kind==='homework'?'개인 과제':kinds[i.kind];
}
function flash(msg){
 clearTimeout(timer);$('toast').textContent=msg;$('toast').hidden=false;
 timer=setTimeout(()=>$('toast').hidden=true,3700);
}
function message(title,body,extra=''){
 modal.className=body.includes('class="ox-zoom"')?'plate-view':'';
 modal.innerHTML=`<div class="dialog-top"><h2 id="modalTitle">${esc(title)}</h2><button class="i-btn" aria-label="닫기" data-click="close">${icon('close')}</button></div>${body}${extra}`;
 modal.showModal();
}
function shell(tab){
 $('brand').href='#home';
 $('actions').innerHTML=`<button aria-label="새로고침" class="i-btn" data-click="refresh">${icon('refresh')}</button>`;
 $('nav').hidden=false;
 const tabs=Object.entries(pages);
 if(data?.personal)tabs.splice(1,0,['personal',data.personal.title]);
 $('nav').innerHTML=tabs.map(([k,label])=>`<a href="#${k}" ${tab===k?'aria-current="page"':''}>${icon(k==='personal'?'test':k)}${esc(label)}</a>`).join('');
}
function panelTitle(title,right=''){return `<div class="row panel-title"><h2>${title}</h2>${right}</div>`}
function empty(iconName,name,hint){return `<div class="empty"><span class="bubble">${icon(iconName)}</span><strong>${name}</strong><small>${hint}</small></div>`}
const codeOf=i=>String(i.set_code??i.id);
const byCode=code=>data?.items.find(i=>i.kind==='homework'&&codeOf(i)===code);
const codeURL=i=>encodeURIComponent(codeOf(i));
const remaining=i=>i.result?Math.max(0,i.review?.remaining??((i.result.total||0)-(i.result.correct??i.result.total??0))):0;
const overdue=i=>!!i.due_at&&Date.parse(i.due_at)<Date.now();
const upcoming=()=>pending().filter(i=>!overdue(i));
const workQueue=()=>[...upcoming(),...ordered().filter(remaining),...pending().filter(overdue)];
const actionURL=i=>i.kind!=='homework'?toItem(i):!i.result?'#grading/'+codeURL(i):remaining(i)?'#grading/'+codeURL(i)+'/retry':toItem(i);
const deadline=i=>i.due_at?due(i.due_at)+(overdue(i)?' 기한 지남 · 제출 가능':' 마감'):'기한 없음';
const stampDate=t=>new Date(t).toLocaleDateString('ko-KR',{year:'numeric',timeZone:'Asia/Seoul'})+' '+due(t);
function taskRow(i,target=toItem(i)){
 const r=i.result,n=remaining(i);
 return `<a href="${target}" class="task work-row"><span class="bubble ${i.kind}">${icon(r?n?'refresh':'check':kindIcon[i.kind])}</span><span class="grow"><small>${subject(i)}</small><strong>${esc(i.title)}</strong>
 <small class="deadline ${!r&&overdue(i)?'late':''}">${r?day(r.submitted_at||i.date)+' 제출'+(r.rank?' · '+(r.tied?'공동 ':'')+r.rank+'등 / '+r.participants+'명':''):deadline(i)}</small></span>
 <span class="trailing">${r?`<strong>${esc(r.score)}점</strong><small class="${n?'retry-ink':'solved-ink'}">${n?'오답 '+n+'개':i.review?.retry?'복습 완료':'완료'}</small>`:`<strong>${esc(i.count)}문항</strong><small>미제출</small>`}</span>${icon('next')}</a>`;
}
function practiceRow(i){
 const n=remaining(i);
 if(!n||i.kind!=='homework')return taskRow(i);
 return `<a href="${actionURL(i)}" class="task retry-task">
 <span class="grow"><strong>${esc(i.title)}</strong><small>${subject(i)} · 오답 ${n}문항</small></span>
 <span class="btn">다시 풀기 ${icon('arrow')}</span></a>`;
}
function rankLine(r,summary=false){
 return r.rank?`<strong>${r.tied?'<em>공동 </em>':''}${r.rank}<em>등</em></strong><span>반 등수${summary?' · '+r.participants+'명 중':''}</span>`:'<strong>—</strong><span>반 등수 없음</span>';
}
function studyLinks(withLit=false){
 return `<nav aria-label="개념 연습" class="study-links">${withLit?`<a href="#literature">${icon('book')}문학 퀴즈</a>`:''}<a href="#spelling">${icon('grade')}한글 맞춤법</a><a href="#idiom">${icon('pen')}사자성어</a><a href="#sound">${icon('test')}음운 변동</a></nav>`;
}
function pinballLink(){
 if(!Number.isInteger(data?.pinball_balls))return '';
 const balls=data.pinball_balls;
 return `<a href="#plinko" class="pin-entry"><span aria-hidden="true" class="pin-orb"></span>
 <strong>플링코</strong><span class="pin-hint">${data.personal?'기본 개념 첫 정답마다 공 '+data.personal.balls+'개':'과제당 30개 · 퀴즈 문항당 1개'}</span>
 <b>공 ${balls}개</b>${icon('next')}</a>`;
}
function awardBalls(n){flash('플링코 공 '+n+'개 획득')}
function personalHome(){
 const p=data.personal;
 const title=esc(p.title);
 return `<h1 class="sr">학습 홈</h1><div class="narrow ps-home">
  <section class="hero scenic">${land}${person(lv(),true)}
   <a class="level" href="#me">${icon('star')} Lv. ${lv()} ${icon('next')}</a>
   <h2>${esc(user.name)}의<br><span>${title}</span></h2>
   <a class="btn" href="#personal">${p.attempted?'이어서 공부하기':'공부 시작하기'} ${icon('arrow')}</a>
  </section>
  <a href="#personal" class="panel ps-home-link"><div class="row"><h2>기본 개념</h2><strong>${p.solved} / ${p.total}문제 ${icon('next')}</strong></div>
    <progress aria-label="맞힌 문제" value="${p.solved}" max="${p.total}"></progress>
    <small>처음 맞히면 플링코 공 ${p.balls}개</small></a>
  ${pinballLink()}
  <section class="panel level-link"><a class="progress-link" href="#me">${progress()}</a>${giftLink()}</section>
  ${feedback()}<section class="panel study-entry">${panelTitle('다른 연습')}${studyLinks(true)}</section>
 </div>`;
}
function home(){
 if(data.personal)return personalHome();
 const todo=workQueue(),last=ordered()[0],n=lv(),first=todo[0],retry=todo.filter(remaining).length;
 const shortcuts=[['grade','과제 채점','#grading'],['refresh','오답 복습','#book/retry'],['pen','질문하기','#ask']];
 return `<h1 class="sr">학습 홈</h1><div class="home-grid">
 <div class="hero scenic">${land}${person(n,true)}<a class="level" href="#me">${icon('star')} Lv. ${n} ${icon('next')}</a>
 <h2>${esc(user.name)+' 학생,'}<br>${todo.length?`<span>${todo.length}개</span> 남았어요`:'국어 1등급을 향하여!'}</h2>
 <a href="${first?actionURL(first):nextLit()?'#literature':'#scores'}" class="btn">${first?first.result?'오답 다시 풀기':'답안 입력':nextLit()?'문학 퀴즈':'성적 보기'} ${icon('arrow')}</a></div>
 <div class="shortcuts">${shortcuts.map(([k,label,url])=>`<a href="${url}"><span class="bubble">${icon(k)}</span>${label}</a>`).join('')}</div>
 ${pinballLink()}
 <section class="panel pending">${panelTitle('할 일 <span class="count">'+todo.length+'</span>',link('#book','전체 과제'))}
 ${todo.length?`<p class="work-meta">미제출 ${todo.length-retry}건 · 오답 복습 ${retry}건</p>`+todo.slice(0,3).map(practiceRow).join(''):`<div class="work-clear">${icon('check')} 남은 과제와 오답이 없어요.</div>`}</section>
 <section class="panel latest">${panelTitle('최근 성적',link('#scores','성적 추이'))}
 ${last?`<a href="#scores/${codeURL(last)}" class="latest-score"><small>${subject(last)} · ${day(last.result.submitted_at||last.date)}</small><h3>${esc(last.title)}</h3><div class="stats"><div><strong>${last.result.score}<em>점</em></strong><span>첫 점수</span></div>${last.class_id?`<div>${rankLine(last.result,true)}</div>`:`<div><strong>${remaining(last)}<em>개</em></strong><span>남은 오답</span></div>`}</div></a>`:empty('scores','첫 성적을 기다리고 있어요','배정 과제를 제출하면 이곳에 표시돼요.')}</section>
 <section class="panel study-entry">${panelTitle('개념 연습')}${studyLinks(true)}</section>
 <div class="side">${feedback()}<section class="panel level-link"><a class="progress-link" href="#me">${progress()}</a>${giftLink()}</section></div></div>`;
}
function feedback(){
 const f=data.feedback?.[0];
 if(!f)return '';
 return `<section class="panel feedback"><div class="row"><h2>선생님 피드백</h2>${data.feedback.length>1?'<button class="link" data-click="feedback">지난 피드백 '+icon('next')+'</button>':'<small>'+day(f.created_at)+'</small>'}</div>
 <p>${esc(f.body)}</p></section>`;
}
function progress(){
 const n=lv(),next=data.thresholds[n],maxed=n===stages.length;
 // Cumulative XP includes every point already earned, even for students
 // whose level was unlocked under an earlier set of thresholds.
 const target=maxed?1:next,done=maxed?1:Math.min(data.xp,target);
 if(n===1&&data.level2_required){
  const required=data.level2_required,count=Math.min(required,data.level2_homeworks||0);
  return `<div class="xp"><div class="row"><strong>Lv. 1 <span>Lv. 2 달성 조건</span></strong><span>누적 ${data.xp}P</span></div>
   <div class="xp-goals"><div>과제 제출 ${count} / ${required}개<progress aria-label="과제 제출" max="${required}" value="${count}"></progress></div>
   <div>${done===target?target+'P 달성':done+' / '+target+'P'}<progress aria-label="누적 포인트" max="${target}" value="${done}"></progress></div></div></div>`;
 }
 return `<div class="xp"><div class="row"><strong>Lv. ${n} <span>${maxed?'최고 레벨':'다음 레벨까지 '+Math.max(0,next-data.xp)+'P'}</span></strong><span>누적 ${data.xp}P</span></div><progress aria-label="레벨 성장" max="${target}" value="${done}"></progress></div>`;
}
function giftLink(){
 return `<a href="#gifts" class="row gift-link"><span class="line">${icon('gift')} 레벨업 선물</span><strong class="line">${giftSummary()} ${icon('next')}</strong></a>`;
}
function list(tab){
 const all=[...workQueue(),...ordered().filter(i=>!remaining(i))].filter(i=>tab==='all'||(tab==='quiz'?'pen':tab)===group(i));
 const status=i=>!i.result?'todo':remaining(i)?'retry':'done';
 const rows=all.filter(i=>filter==='all'||filter===status(i));
 const labels={all:'전체',todo:'미제출',retry:'오답 복습',done:'완료'};
 const hints={all:'배정된 과제가 없어요.',todo:'미제출 과제가 없어요.',done:'완료한 과제가 없어요.'};
 if(filter==='retry')return `<div class="narrow work-list">
 <div class="line crumb"><a class="i-btn" aria-label="과제 목록" href="#book">${icon('back')}</a><h1>틀린 문제 다시 풀기</h1></div>
 <section class="panel retry-list">${rows.map(practiceRow).join('')||`<div class="work-clear">${icon('check')} 남은 오답이 없어요.</div>`}</section></div>`;
 const filters=Object.fromEntries(Object.entries(labels).map(([k,v])=>[k,v+' <b>'+(k==='all'?all:all.filter(i=>status(i)===k)).length+'</b>']));
 return `<div class="narrow work-list"><h1>과제</h1>
 ${tabs('filter',filter,filters)}<section class="panel">${rows.map(practiceRow).join('')||empty('book',hints[filter],'아래에서 교재를 골라 연습할 수 있어요.')}</section>
 <div class="work-foot">${link('#grading','교재 선택 · 개인 연습')}${link('#ask','질문하기')}</div></div>`;
}
function tabs(action,selected,options){
 return `<div class="switch">${Object.entries(options).map(([id,label])=>`<button aria-pressed="${selected===id}" data-click="${action}" data-id="${id}">${label}</button>`).join('')}</div>`;
}

function stats(i){
 const r=i.result;
 const card=(v,label,unit='점')=>`<div><strong>${v==null?'—':esc(v)+'<em>'+unit+'</em>'}</strong><span>${label}</span></div>`;
 if(!i.class_id)return `<div class="stats result">${card(r.score,'내 점수')}</div><p class="fine">개인 과제는 반 순위에 반영되지 않아요.</p>`;
 return `<div class="stats result">${card(r.score,'내 점수')}<div>${rankLine(r)}</div>${card(r.average,'반 평균')}${card(r.highest,'최고점')}</div>
 <p class="fine">${r.rank?((i.kind==='offline'?'반에서 채점한 '+r.participants+'명':'반에서 제출한 '+r.participants+'명의 첫 점수')+' 기준 · 동점은 공동 등수'+(r.average==null?'<br>평균과 최고점은 3명부터 보여요.':'')):'아직 반 등수가 없어요.'}</p>`;
}
const submitted=i=>i.result.submitted_at||i.date;
function graph(items,focus){
 const x=i=>30+320*(i+.5)/items.length;
 const y=v=>156-v*1.28;
 const line=(key,color,dash='')=>items.map(({result:r},i)=>{
  const v=r[key],prev=items[i-1]?.result[key];
  if(v==null)return '';
  return `${prev==null?'':`<path d="M${x(i-1)} ${y(prev)}L${x(i)} ${y(v)}" stroke="${color}" stroke-width="${key==='score'?3.4:1.8}" stroke-dasharray="${dash}" stroke-linecap="round"/>`}<circle cx="${x(i)}" cy="${y(v)}" r="${key==='score'?5:3}" fill="${color}" stroke="white" stroke-width="1.6"/>`;
 }).join('');
 const idx=items.indexOf(focus),points=items.map((v,i)=>x(i)+' '+y(v.result.score));
 return `<figure class="chart trend"><div class="plot">
 <svg viewBox="0 0 350 172" aria-hidden="true">
 <defs><linearGradient id="scoreWash" x2="0%" y2="100%"><stop stop-color="#3d78db" stop-opacity=".16"/><stop offset="1" stop-color="#3d78db" stop-opacity=".015"/></linearGradient></defs>
 ${[0,25,50,75,100].map(v=>`<text x="22" y="${y(v)+4}" font-size="12" fill="#62728b" text-anchor="end">${v}</text><path d="M30 ${y(v)}H350" stroke="#e5ebf4"/>`).join('')}
 <path d="M${x(0)} 156L${points.join('L')}L${x(items.length-1)} 156Z" fill="url(#scoreWash)"/>
 <rect x="${x(idx)-20}" y="3" width="40" height="161" rx="10" fill="#3778ed" opacity=".075"/>
 <circle cx="${x(idx)}" cy="${y(focus.result.score)}" r="9" fill="#bed7ff"/>
 ${line('highest','#384a69')+line('average','#7386a3','4 4')+line('score','#245aca')}
 ${items.map(({result:r},i)=>`<text x="${x(i)}" y="${y(r.score)-11}" text-anchor="middle" fill="#1c4ca9" font-size="15" font-weight="750" paint-order="stroke" stroke="white" stroke-width="4">${esc(r.score)}</text>`).join('')}</svg>
 <div class="date-keys">${items.map(item=>`<button data-click="select" data-id="${esc(item.id)}" aria-label="${day(submitted(item))} ${esc(item.title)} ${esc(item.result.score)}점" aria-pressed="${item===focus}"><span>${day(submitted(item))}</span></button>`).join('')}</div></div>
 <figcaption class="center"><span>내 점수</span>${focus.class_id&&items.some(i=>i.result.average!=null)?'<span>반 평균</span><span>최고점</span>':''}</figcaption></figure>`;
}
let trendStart=0,trendClass;
function scores(){
 const choices=[...data.classes],results=ordered();
 const details=i=>i.kind==='homework'?'#history/'+codeURL(i):toItem(i);
 if(data.items.some(i=>!i.class_id))choices.push({id:'',name:'개인 과제'});
 if(!choices.some(c=>c.id===scoreGroup)){
  scoreGroup=results[0]?.class_id??choices[0]?.id??null;
  if(results.length)followScore(results[0]);
 }
 if(scoreGroup==='')series='book';
 const all=results.filter(i=>i.class_id===scoreGroup&&group(i)===series),focus=all.find(i=>String(i.id)===selected)||all[0];
 const pos=all.indexOf(focus);
 if(trendClass!==scoreGroup||pos<trendStart||pos>=trendStart+5||trendStart+5>all.length){
  trendStart=Math.max(0,Math.min(pos-2,all.length-5));trendClass=scoreGroup;
 }
 const start=trendStart,items=all.slice(start,start+5).reverse();
 const picker=choices.length>1?
  `<select id="scoreClass" aria-label="성적을 볼 반">${choices.map(c=>`<option value="${esc(c.id)}" ${c.id===scoreGroup?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`:
  choices.length?`<span class="scope-name">${esc(choices[0].name)}</span>`:'';
 const delta=focus&&all[pos+1]?Math.round((focus.result.score-all[pos+1].result.score)*10)/10:null;
 return `<div class="narrow work-scores"><div class="row score-title"><h1>내 성적</h1>${picker}</div>
 ${items.length?`<section class="panel"><div class="row"><h2>첫 제출 점수</h2><small>${start?'선택한 과제 포함':'최근'} ${items.length}회</small></div>
 ${graph(items,focus)}<div aria-live="polite"><a class="row chart-task" href="${details(focus)}"><strong>${esc(focus.title)}</strong>${icon('next')}</a>
 <p class="work-meta">${due(submitted(focus))} 제출${delta==null?'':' · 직전 과제 대비 '+(delta>0?'+':'')+delta+'점'}</p>${stats(focus)}
 ${remaining(focus)?`<div class="result-links">${link(actionURL(focus),'틀린 문제 다시 풀기')}</div>`:''}</div></section>
 <section class="panel">${panelTitle('과제별 성적')}${all.map(i=>taskRow(i,details(i))).join('')}</section>`:`<section class="panel">${empty('scores','아직 성적이 없어요','배정 과제를 제출하면 첫 점수가 표시돼요.')}<div class="result-links">${link('#book','과제 열기')}</div></section>`}
 </div>`;
}
function literatureLink(){
 return `<a href="#literature" class="row lit-link"><span class="line">${icon('star')} 문학 개념어 퀴즈</span><span class="line">${litProgress()}문항 ${icon('next')}</span></a>`;
}
function assignment(i){
 const r=i.result,n=remaining(i);
 return `<div class="narrow assignment">
 <div class="line crumb"><a class="i-btn" aria-label="과제" href="#book">${icon('back')}</a><strong>${subject(i)}</strong></div><h1>${esc(i.title)}</h1>
 ${!r?`<p class="subtitle">${esc(i.count)}문항 · ${deadline(i)}</p>
 <a class="btn full" href="${actionURL(i)}">답안 입력 ${icon('arrow')}</a>`:n?
 `<p class="subtitle">남은 오답 ${n}문항</p><a class="btn full" href="${actionURL(i)}">틀린 문제 다시 풀기 ${icon('arrow')}</a>`:
 `<div class="panel work-clear">${icon('check')} ${i.review?.retry?'오답 복습을 마쳤어요.':'모두 맞혔어요.'}</div>`}</div>`;
}
const recordKind=r=>r.retry?'오답 복습':r.intent==='practice'?'개인 연습':r.set_code?'배정 과제':'이전 채점';
async function historyView(code,mode,stamp){
 const offset=/^\d{1,5}$/.test(mode)?Number(mode):0;
 const jump=o=>'#history/'+encodeURIComponent(code)+'/'+o;
 const back=byCode(code);
 content.innerHTML='<p class="panel narrow" role="status">제출 기록을 불러오고 있어요.</p>';
 const {rows}=await call('work_history',{code,offset});
 if(stamp!==version)return;
 content.innerHTML=`<div class="narrow"><div class="line crumb"><a class="i-btn" href="${code?'#history':'#me'}" aria-label="${code?'전체 기록':'나로 이동'}">${icon('back')}</a><h1>제출 기록</h1></div>
 ${back?`<a class="link" href="${toItem(back)}">${esc(back.title)} ${icon('next')}</a>`:''}
 <section class="panel">${rows.slice(0,20).map(r=>`<a class="task work-row" href="#record/${r.id}/${offset}/${encodeURIComponent(code)}"><span class="grow"><small>${recordKind(r)} · ${stampDate(r.submitted_at)}</small><strong>${esc(r.title||'채점 기록')}</strong></span><span class="trailing"><strong>${r.correct} / ${r.total}</strong><small>정답 수</small></span>${icon('next')}</a>`).join('')||empty('test','제출 기록이 없어요','답안을 제출하면 기록을 확인할 수 있어요.')}</section>
 <div class="work-foot">${offset?link(jump(Math.max(0,offset-20)),'더 최근 기록'):''}${rows.length>20?link(jump(offset+20),'이전 기록'):''}</div></div>`;
}
async function recordView(id,offset,stamp){
 content.innerHTML='<p class="panel narrow" role="status">답안을 불러오고 있어요.</p>';
 const r=await call('work_detail',{id});
 if(stamp!==version)return;
 const i=byCode(r.set_code),wrong=new Set(r.wrong||[]),answers=Array.isArray(r.answers)?r.answers:[],nums=r.numbers;
 const paired=Array.isArray(nums)&&nums.length===answers.length&&nums.length===r.total&&nums.every(n=>Number.isSafeInteger(n)&&n>0)&&new Set(nums).size===nums.length&&[...wrong].every(n=>nums.includes(n));
 const row=(answer,j)=>{
  const num=nums[j],bad=wrong.has(num);
  return `<div class="answer-entry ${bad?'missed':''}"><strong>${num}번</strong><span>${answer===0?'미응답':'내 답 '+esc(answer)}</span><b>${bad?'오답':'정답'}</b>${link('#ask/'+r.id+'/'+num+(i?'/'+codeURL(i):''),r.asked?.includes(num)?'추가 질문':'질문')}</div>`;
 };
 const back=offset===undefined?'#history'+(i?'/'+codeURL(i):''):'#history/'+encodeURIComponent(decodeURIComponentSafe(route()[3]||''))+'/'+encodeURIComponent(offset);
 content.innerHTML=`<div class="narrow"><div class="line crumb"><a class="i-btn" aria-label="제출 기록" href="${back}">${icon('back')}</a><strong>${recordKind(r)} · ${stampDate(r.submitted_at)}</strong></div><h1>${esc(r.title||'채점 기록')}</h1>
 <section class="panel"><div class="row"><h2>${r.total}문항 중 ${r.correct}개 정답</h2>${i?link(toItem(i),'과제 보기'):link('#ask','질문하기')}</div>
 ${i&&remaining(i)?`<a class="btn soft full" href="${actionURL(i)}">현재 남은 오답 ${remaining(i)}개 풀기</a>`:''}
 ${paired?`${answers.map((a,j)=>wrong.has(nums[j])?row(a,j):'').join('')}
 ${r.correct?`<details class="correct-list" ${wrong.size?'':'open'}><summary>맞힌 문제 ${r.correct}개</summary>${answers.map((a,j)=>wrong.has(nums[j])?'':row(a,j)).join('')}</details>`:''}`:`<p class="work-meta">문항별 답의 번호가 저장되지 않은 이전 기록이에요.</p><p>오답 번호 · ${[...wrong].map(esc).join(', ')||'없음'}</p><p class="work-meta">입력 순서 · ${answers.map(a=>a===0?'미응답':esc(a)).join(' · ')||'기록 없음'}</p>`}</section></div>`;
}
let cleanupStudy=null;
const isQuick=()=>/^#(idiom|sound|spelling)$/.test(location.hash);
function openQuick(){
 const [kind]=route();
 if(!user){
  showLogin();content.hidden=false;$('login').hidden=true;
  $('actions').innerHTML=`<a class="link practice-login" href="#login-${kind}">학생 로그인</a>`;
 }
 document.title=({spelling:'한글 맞춤법',sound:'음운 변동',idiom:'사자성어'})[kind]+' · 조한서 국어';
 if(!window.QuickStudy){
  content.innerHTML='<div class="panel narrow">문제를 불러오지 못했어요. 새로고침해 주세요.</div>';
  return;
 }
 const account=user;
 async function studyCall(action,body){
  const reply=await call(action,body);
  const g=reply.growth;
  if(action==='quick_answer'&&g&&account&&account===user&&data&&g.xp>=data.xp){
   data={...data,...g};
   if(!isQuick()&&['','home','me','gifts','shop'].includes(route()[0]))await render(false);
  }
  return reply;
 }
 cleanupStudy=window.QuickStudy.mount(content,{kind,signed:!!user,call:studyCall,rewardLink:pinballLink});
}
const mystery='<b class="mystery" aria-hidden="true">?</b>';
function me(){
 const n=lv();
 return `<div class="narrow"><div class="hero scenic">${land}${person(n,true)}<span class="level">${icon('star')} Lv. ${n}</span><h1>${esc(user.name)} 학생</h1>
 <p>${esc(data.classes.map(c=>c.name).join(' · ')||'조한서 국어')}</p></div>
 ${data.personal?`<section class="panel links"><a href="#personal" class="row"><span class="line">${icon('book')}${esc(data.personal.title)} 문제 풀기</span>${icon('next')}</a></section>`:''}
 <section class="panel links">
 <a href="#scores" class="row"><span class="line">${icon('scores')} 성적 변화</span>${icon('next')}</a>
 <a href="#history" class="row"><span class="line">${icon('test')} 제출 기록</span>${icon('next')}</a></section>
 ${pinballLink()}
 <section class="panel level-link">${progress()}${giftLink()}${literatureLink()}</section>
 <section class="panel collection">${panelTitle('백호 성장 앨범','<span class="tag">'+n+' / '+stages.length+'</span>')}
 <div class="album">${stages.map(({name},j)=>{
  const k=j+1,locked=k>n;
  const label=locked?'잠김':name+(k===n?' 현재 레벨':' 달성');
  return `<button type="button" data-click="stage" data-id="${k}" class="${k===n?'active':locked?'future':''}" aria-label="Lv. ${k} ${label}"><span>${locked?mystery+icon('lock'):person(k)}</span>Lv. ${k}</button>`;
 }).join('')}</div></section>
 <section class="panel links">
 <button class="row" data-click="logout"><span class="line">${icon('leave')} 로그아웃</span>${icon('next')}</button></section></div>`;
}
function showStage(k){
 if(!Number.isInteger(k)||k<1||k>stages.length)return;
 const n=lv(),locked=k>n;
 const label=k===n?'현재 레벨':'달성한 레벨';
 const goal=k===2&&data.level2_required?'서로 다른 배정 과제 '+data.level2_required+'개 제출과 누적 '+data.thresholds[k-1]+'P가 필요해요.':'누적 '+data.thresholds[k-1]+'P에 만나요.';
 const art=locked?
 `<div class="exhibit">${mystery}<strong>Lv. ${k}</strong><h3>잠김</h3><p>${esc(goal)}</p></div>`:
 `<div class="exhibit ${k===stages.length?'final':''}">${person(k)}<strong>Lv. ${k}</strong><h3>${stages[k-1].name}</h3>
 <p>${k===stages.length?'최고 레벨을 달성했어요.':label}</p></div>`;
 const nav=`<div class="row stage-nav"><button class="i-btn" aria-label="이전 레벨" data-click="stage" data-id="${k-1}" ${k===1?'disabled':''}>${icon('back')}</button><small>${k} / ${stages.length}</small><button class="i-btn" aria-label="다음 레벨" data-click="stage" data-id="${k+1}" ${k===stages.length?'disabled':''}>${icon('next')}</button></div>`;
 message('백호 성장 앨범',art,nav);
}
function gifts(){
 const n=lv();
 return `<div class="narrow"><div class="line"><a class="i-btn" href="#me" aria-label="나로 이동">${icon('back')}</a><h1>레벨업 선물</h1></div>
 <section class="panel gift-banner"><div class="line">${icon('gift')}<h2>${waiting()?'받을 선물 '+waiting()+'개':n===stages.length?'모든 선물을 받았어요':'다음 선물은 Lv. '+(n+1)}</h2></div>
 <p>수업시간에 선물 증정!</p>
 ${progress()}</section>
 <section class="panel"><h2>선물 기록</h2>
 ${data.gifts.map(g=>`<div class="task"><span class="medallion">${person(g.level)}</span><div class="grow"><strong>Lv. ${g.level} 달성</strong><small>${day(g.earned_at)} 달성${g.delivered_at?' · '+day(g.delivered_at)+' 수령':''}</small></div><span class="tag ${g.delivered_at?'right':''}">${g.delivered_at?'수령 완료':'수령 대기'}</span></div>`).join('')||empty('gift','아직 받은 선물이 없어요','문제를 풀고 플링코로 포인트를 모아 보세요.')}
 </section>${literatureLink()}</div>`;
}
// The original set ID and question number remain the grading keys. Interleave
// both sources by topic and use the same order in the syllabus and reader.
const isBook=i=>/^문학개념어(?: 체화서)? · /.test(i?.title||'');
let reading=null;
const oxOutline=[
 ['시의 구성 요소','화자, 청자, 대상','대화, 독백, 말을 건네는 방식','대화와 독백'],
 ['강조법','반복과 점층','반복','대비','점층'],
 ['변화법','설의와 연쇄','역설과 반어','설의, 영탄','도치, 연쇄','역설, 반어'],
 ['구체화','비유와 상징','비유, 상징','이미지'],
 ['시상 전개 방식','시상 전개 방식'],
 ['세계 인식','상황','객관적 상관물'],
 ['자아의 반응','극복과 성찰','지향과 비판','극복','성찰','지향','비판, 연민, 공감, 기대'],
 ['사건과 갈등','사건과 갈등'],
 ['정서와 태도','정서와 태도, 의지','정서와 태도','지향, 성찰','비판, 체념 및 도피'],
 ['시점','시점'],
 ['제시 방식과 인물','제시 방식, 인물'],
 ['문체와 표현','문체, 표현'],
 ['구성과 배경','구성, 배경'],
 ['극 문학과 시나리오','극, 시나리오','극 문학']
];
const oxIndexes=new WeakMap();
function oxIndex(rows=data.literature){
 if(oxIndexes.has(rows))return oxIndexes.get(rows);
 const topics=new Map(),groups=[],titles=new Map();
 for(const i of rows.filter(isBook)){
  const topic=i.title.split(' · ')[2]||i.title;
  if(!topics.has(topic))topics.set(topic,[]);
  topics.get(topic).push(i);
 }
 function add(name,topicsInOrder){
  const items=[];
  const chapter=String(groups.length+1).padStart(2,'0');
  for(const topic of topicsInOrder){
   for(const i of topics.get(topic)||[]){
    items.push(i);
    titles.set(i.id,{topic,chapter,round:items.length+'회'});
   }
   topics.delete(topic);
  }
  if(items.length)groups.push({chapter,name,items});
 }
 for(const [name,...topicsInOrder] of oxOutline)add(name,topicsInOrder);
 // Keep future topics visible before the outline is updated.
 for(const topic of topics.keys())add(topic,[topic]);
 const index={groups,titles,rows:groups.length?groups.flatMap(g=>g.items):rows};
 oxIndexes.set(rows,index);
 return index;
}
function bookRows(){return oxIndex().rows}
function bookTitle(i){
 return oxIndex().titles.get(i.id)||{topic:i.title.split(' · ')[2]||i.title,chapter:'',round:''};
}
function oxLibrary(){
 const rows=bookRows(),archive=data.literature.filter(i=>!isBook(i)&&i.result);
 const current=nextLit(),wrong=rows.filter(i=>misses(i)>0);
 function setLine(i,again=false){
  const {chapter,topic,round}=bookTitle(i);
  const action=again?'다시 풀기':i.result?'해설':drafts.has(i.id)?'이어 풀기':'풀기';
  return `<a class="task" href="${again?practiceURL(i):litURL(i)}"><span class="grow"><strong>${esc(topic)}</strong>
   <small>${again?chapter+'단원 · ':''}${esc(round)} · ${again?'오답 '+misses(i)+'문항':i.result?'첫 풀이 '+i.result.correct+'/'+i.count+(misses(i)?' · 남은 오답 '+misses(i):' · 완료'):i.count+'문항'}</small></span>
   <span class="trailing">${action}</span>${icon('next')}</a>`;
 }
 const list=oxIndex().groups.map(({chapter,name,items})=>
  `<details class="panel syllabus ox-chapter" ${items.includes(current)?'open':''}><summary><span>${chapter}</span>
   <b>${esc(name)}</b><small>${litProgress(items)}</small></summary>${items.map(i=>setLine(i)).join('')}</details>`).join('');
 const c=current&&bookTitle(current);
 return `<div class="narrow ox-library">
 <header><div class="line"><a class="i-btn" href="${guest?'/':'#home'}" aria-label="홈으로 이동">${icon('back')}</a><h1>문학 개념어 OX</h1></div>
 <p class="ox-intro"><strong>평가원 기출문제</strong>로 공부하는 <strong>문학 개념어</strong></p></header>
 <section class="hero scenic practice">${land}${person(3,true)}
 <span class="level">${icon('book')} ${litProgress(rows)}문항</span>
 <h2>${current?esc(c.topic):'모두 맞혔어요'}</h2>
 ${current?`<a class="btn" href="${practiceURL(current)}">${misses(current)?'오답 다시 풀기':drafts.has(current.id)?'이어서 풀기':esc(c.round)+' 시작하기'} ${icon('arrow')}</a>`:guest?'':link('#me','내 성장 보기')}</section>
 ${guest?'<p class="practice-hint">로그인하고 풀면 학습 기록이 남고 플링코 공을 받아요.</p>':`<a class="row ox-saved" href="#literature/bookmarks"><span class="line">${icon('bookmark')}북마크</span><span class="line">${data.bookmarks?.length||0}문항 ${icon('next')}</span></a>`}
 ${wrong.length?`<details class="panel syllabus"><summary>다시 풀 오답 · ${wrong.reduce((s,i)=>s+misses(i),0)}문항</summary>${wrong.map(i=>setLine(i,true)).join('')}</details>`:''}
 <section class="ox-chapters">${list}</section>${studyLinks()}
 ${archive.length?`<details class="panel syllabus"><summary>이전 퀴즈 기록 · ${archive.length}세트</summary>${archive.map(i=>`<a class="task" href="${litURL(i)}"><span class="grow">${esc(i.title)}</span><small>${i.result.correct} / ${i.count}</small>${icon('next')}</a>`).join('')}</details>`:''}
 </div>`;
}

const markHome='#literature/bookmarks';
const markURL=m=>markHome+'/'+encodeURIComponent(m.id)+'/'+m.number;
const findMark=(id,n)=>data.bookmarks?.find(m=>m.id===id&&m.number===n);
const markSet=m=>data.literature.find(i=>i.id===m.id);
const seoulDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const todayMark=m=>m.reviewed_at&&seoulDate.format(new Date(m.reviewed_at))===seoulDate.format(new Date());
function markButton(id,n){
 if(guest)return '';
 const saved=!!findMark(id,n);
 return `<button class="save-q" type="button" data-click="mark" data-id="${esc(id)}/${n}" aria-label="${n}번 문항 북마크" aria-pressed="${saved}">
 ${icon('bookmark')}<span>${saved?'저장됨':'북마크'}</span></button>`;
}
// Keep the source references for editorial use, away from student-facing labels.
function bookLabel(value){
 return String(value??'').replace(/^\d+쪽\s*·\s*/,'').replace(/\s*·\s*\d+(?:\s*[-–—~]\s*\d+)?쪽$/,'');
}
function savedList(){
 const rows=(data.bookmarks||[]).filter(m=>markSet(m));
 const ready=rows.filter(m=>markSet(m).result);
 const first=ready.find(m=>!todayMark(m))||ready[0];
 const entries=rows.map(m=>{
  const i=markSet(m),c=bookTitle(i);
  const [label,...parts]=m.prompt.split('\n');
  return `<div class="save-line"><a href="${i.result?markURL(m):litURL(i)}">
  <small>${esc(c.topic)} · ${esc(c.round)} · ${esc(bookLabel(label))}</small>
  <strong>${esc(parts.join(' '))}</strong>
  <span>${i.result?todayMark(m)?'오늘 복습 완료 · 다시 풀기':'다시 풀기':'회차 먼저 풀기'} ${icon('next')}</span>
  </a>${markButton(i.id,m.number)}</div>`;
 }).join('');
 return `<div class="narrow ox-library"><div class="line"><a class="i-btn" href="#literature" aria-label="문학 개념어 목록">${icon('back')}</a><h1>북마크</h1><span class="tag">${rows.length}문항</span></div>
 ${first?`<a class="btn full" href="${markURL(first)}">북마크 복습하기 ${icon('arrow')}</a>`:''}
 <section class="panel saved-list">${entries||empty('bookmark','저장한 문항이 없어요','풀면서 헷갈린 문항의 북마크를 눌러 두세요.')}</section>
 <a href="#literature" class="btn soft full">문학 개념어 목록</a></div>`;
}
let saving=false;
async function toggleMark(btn,key){
 if(saving||loading)return flash('저장을 마치고 다시 시도해 주세요.');
 const [id,num]=key.split('/'),number=Number(num),saved=!findMark(id,number);
 const account=user;
 saving=true;btn.disabled=true;
 try{
  const result=await call('lit_mark',{id,number,saved});
  if(user!==account)return;
  data.bookmarks=result.bookmarks;
  const [,arg,active,position]=route();
  if(route()[0]==='literature'&&arg==='bookmarks'&&!active)content.innerHTML=savedList();
  else if(arg==='bookmarks'&&active===id&&Number(position)===number&&!saved){
   history.replaceState(null,'',markHome);await render();
  }else{
   content.querySelectorAll?.('[data-click="mark"]').forEach(b=>{
    if(b.dataset.id===key){
     b.setAttribute('aria-pressed',String(saved));
     b.querySelector('span').textContent=saved?'저장됨':'북마크';
    }
   });
   if(route()[0]==='literature'&&!arg)content.innerHTML=literature();
  }
  flash(saved?'북마크에 저장했어요.':'북마크를 해제했어요.');
 }catch(err){if(user===account)flash(err.message||'북마크를 저장하지 못했어요.')}
 finally{if(user===account)saving=false;btn.disabled=false}
}
function markFrame(i,review){
 const c=bookTitle(i);
 return `<div class="narrow ox-reader"><div class="line crumb"><a class="i-btn" href="${markHome}" aria-label="북마크 목록">${icon('back')}</a><strong>북마크 복습 · ${esc(c.chapter)}단원 · ${esc(c.round)}</strong></div>
 <h1>${esc(c.topic)}</h1>${review?`<a href="#me" class="panel progress-link">${progress()}</a>`:''}<div id="body"><p class="panel" role="status">문제를 불러오고 있어요.</p></div></div>`;
}
async function openMark(id,n,stamp){
 const m=findMark(id,n),i=m&&markSet(m);
 if(!i?.result){
  history.replaceState(null,'',markHome);
  content.innerHTML=savedList();
  if(i)flash('해당 회차를 제출한 뒤 다시 풀 수 있어요.');
  return;
 }
 content.innerHTML=markFrame(i,false);
 const packet=await call('lit_book_open',{id,number:n,reader:'ox1'});
 if(stamp!==version)return;
 task={id,number:n,answers:[null],bookmark:true,revision:packet.revision};
 openReader(i,packet,false,m);
}
function afterMark(m){
 const ready=(data.bookmarks||[]).filter(x=>markSet(x)?.result);
 const idx=ready.findIndex(x=>x.id===m.id&&x.number===m.number);
 const more=ready.slice(idx+1);
 const next=more.find(x=>!todayMark(x))||ready.slice(0,idx).find(x=>!todayMark(x))||more[0];
 return next?`<a class="btn full" href="${markURL(next)}">다음 북마크 ${icon('next')}</a>`:
  `<a class="btn full" href="${markHome}">북마크 목록 ${icon('next')}</a>`;
}
async function submitMark(){
 if(loading||saving||!task?.bookmark)return;
 const account=user,stamp=version;
 const {id,number,revision,answers}=task;
 loading=true;
 const buttons=$('body').querySelectorAll('button,input');
 buttons.forEach(b=>b.disabled=true);
 try{
  const result=await call('lit_book_submit',{id,number,pick:answers[0],revision,reader:'ox1'});
  if(account!==user)return;
  const {bookmark_result:packet,...fresh}=result;
  data=dashboard(fresh);
  if(stamp!==version)return;
  task=null;
  const i=markSet({id});
  content.innerHTML=markFrame(i,true);
  openReader(i,packet,true,{id,number});
  $('pick-0').scrollIntoView?.({block:'center'});
  if(packet.credited)awardBalls(1);
  else flash('복습을 마쳤어요.');
 }catch(err){
  if(account===user&&stamp===version)flash(err.message||'복습 결과를 확인하지 못했어요.');
 }finally{
  if(user===account)loading=false;
  buttons.forEach(b=>b.disabled=false);
 }
}

function openReader(i,packet,review,bookmark=null){
 const {questions,plates}=packet;
 if(!questions.length||questions.some(q=>!q.sheet?.length||!q.sheet.every(key=>plates?.[key])))
  throw new Error('지문을 불러오지 못했어요. 다시 열어 주세요.');
 const index=review?0:Math.min(task.page||0,questions.length-1);
 reading={i,questions,plates,review,index,bookmark};
 showProblem(index,false);
}
function platesHTML(keys,label,style,zoom=false){
 return keys.map((key,j)=>{
  const p=reading.plates[key];
  if(window.TextbookReader.hasText(p)){
   return `<div class="ox-copy ${style}">${style==='ox-source'&&p.glosses?.length&&window.TextbookReader.glossaryHTML?window.TextbookReader.glossaryHTML(p.text,p.glosses):window.TextbookReader.textHTML(p.text,style==='ox-source')}</div>`;
  }
  // Compatibility with lessons served by the earlier version of the API.
  if(!p||!/^data:image\/(png|webp);base64,[A-Za-z0-9+/=]+$/.test(p.src))throw new Error('교재를 다시 불러와 주세요.');
  const img=`<img src="${esc(p.src)}" alt="${esc(label)} ${j+1}" width="${Number(p.w)}" height="${Number(p.h)}" decoding="async">`;
  return zoom?img:`<button class="ox-paper ${style}" type="button" data-click="enlarge" data-id="${esc(key)}" aria-label="${esc(label)} ${j+1}번째 이미지 확대">${img}</button>`;
 }).join('');
}
function zoomButton(section,label){
 return `<button type="button" class="link ox-expand" data-click="expand-${section}" aria-label="${label} 크게 보기">크게 보기 ${icon('next')}</button>`;
}
function oxChoice(q,j,buttons){
 const {review}=reading;
 const [sourceLabel,...lines]=q.prompt.split('\n');
 const label=bookLabel(sourceLabel),explanation=bookLabel(q.explanation);
 const ok=q.answer===q.picked;
 return `<fieldset class="ox-choice" id="pick-${j}" tabindex="-1" aria-describedby="statement-${j}"><legend class="sr">${esc(label)}</legend>
  <div class="row"><span class="ox-index">${esc(label)}</span>${review?`<span class="tag ${ok?'right':'wrong'}">${ok?'정답':'오답'}</span>`:''}${markButton(reading.i.id,Number(q.number)||j+1)}</div>
  <p id="statement-${j}">${window.TextbookReader.textHTML(lines.join('\n'))}</p>
  ${review?`<div class="ox-verdict">내 답 <b class="${ok?'right':'wrong'}">${esc(q.options[q.picked-1])}</b>정답 <b>${esc(q.options[q.answer-1])}</b></div>`:
  `<div class="answer-row"><div class="ox-choices">${q.options.map((o,k)=>`<label><input type="radio" name="answer${j}" value="${k+1}" ${task.answers[j]===k+1?'checked':''} required><span>${esc(o)}</span></label>`).join('')}</div>${buttons}</div>`}
  ${review?`<aside><div class="row"><h3>${esc(explanation)}</h3>${zoomButton('notes','해설')}</div>${platesHTML(q.notes,explanation,'ox-note')}</aside>`:''}
 </fieldset>`;
}
// Older saved lessons may still have one undivided concept or image.
function focusedConcept(q){
 return q.concept?.length>1 && reading.plates[q.concept[0]]?.text?.startsWith('핵심 개념 · ') &&
  q.concept.slice(1).every(key=>reading.plates[key]?.text?.startsWith('더 알아보기 · '));
}
function conceptBody(key){
 return window.TextbookReader.textHTML(reading.plates[key].text.split('\n').slice(1).join('\n'));
}
function conceptPanel(q,reference){
 const start=`<details class="ox-concept"><summary>${esc(reference)}</summary>`;
 if(!focusedConcept(q))return start+zoomButton('concept','개념 정리')+platesHTML(q.concept,reference,'ox-theory')+'</details>';
 const [core,...parts]=q.concept;
 const title=key=>esc(reading.plates[key].text.split('\n')[0].replace(/^(핵심 개념|더 알아보기) · /,''));
 const picker=parts.length===1?'':
   `<select id="oxTopic" aria-label="관련 개념 선택">${parts.map((key,j)=>`<option value="${j+1}">${title(key)}</option>`).join('')}</select>`;
 return start+`<div class="ox-focus">
  <div class="row"><strong>${title(core)}</strong>${zoomButton('concept','핵심 개념')}</div>
  <div class="ox-copy ox-theory">${conceptBody(core)}</div>
  <details class="ox-extra"><summary>${parts.length===1?'더 알아보기 · '+title(parts[0]):'관련 개념 더 보기 ('+parts.length+')'}</summary>
   ${picker}<div class="row">${zoomButton('topic','관련 개념')}</div>
   <div class="ox-copy ox-theory" id="oxSection" aria-live="polite">${conceptBody(parts[0])}</div>
  </details></div></details>`;
}
function showProblem(index,scroll=true){
 const {i,questions,review,bookmark}=reading;
 const q=questions[index];
 if(!q)return;
 reading.index=index;
 if(!review)task.page=index;
 const last=index===questions.length-1;
 const form=review?'div':'form id="attempt" novalidate';
 const reference=bookLabel(q.reference);
 const more=review&&q.concept?.length?conceptPanel(q,reference):'';
 const buttons=`<div class="ox-step">${index?`<button type="button" class="btn soft" data-click="passage" data-id="${index-1}" aria-label="이전 문제">${icon('back')}<span>이전</span></button>`:''}
 ${!last?`<button type="button" class="btn" data-click="passage" data-id="${index+1}">다음 문제 ${icon('next')}</button>`:bookmark?(review?afterMark(bookmark):`<button class="btn">채점하기 ${icon('check')}</button>`):review?litContinue(i):`<button class="btn">채점하기 ${icon('arrow')}</button>`}</div>`;
 const compact=review?'':`<div class="quick-head">
   <a class="i-btn" href="${bookmark?markHome:'#literature'}" aria-label="${bookmark?'북마크':'문학 퀴즈'} 목록">${icon('back')}</a>
   <h2 tabindex="-1" id="quickTitle">${esc(bookTitle(i).topic)}</h2>
   <span class="quick-count" aria-live="polite">${index+1} / ${questions.length}</span>
   <button type="button" class="i-btn" aria-label="작품 크게 보기" data-click="expand-page">${icon('zoomIn')}</button>
   ${markButton(i.id,Number(q.number)||index+1)}
  </div>`;
 $('body').innerHTML=`${compact}<div class="ox-tools"><div class="row"><strong tabindex="-1" id="passageHeading">${review?'풀이와 해설':'문제'} ${index+1} / ${questions.length}</strong>${review?'':`<small id="progress" aria-live="polite"></small>`}</div>
 <div class="ox-jumps" role="group" aria-label="문제 이동">${questions.map((item,k)=>`<button type="button" aria-label="${k+1}번째 문제${review?(item.picked===item.answer?', 정답':', 오답'):''}" data-click="passage" data-id="${k}" aria-pressed="${k===index}" id="jump${k}" class="${review?(item.picked===item.answer?'right':'wrong'):''}">${k+1}</button>`).join('')}</div></div>
 <div class="ox-spread"><section class="panel ox-text"><div class="row"><strong>작품 읽기</strong><button type="button" class="link ox-hop" data-click="to-choices">문제로 ↓</button>${zoomButton('page','작품')}</div>
 ${platesHTML(q.sheet,'지문','ox-source')}</section>
 <${form} class="panel ox-side"><button type="button" class="link ox-hop" data-click="${review?'expand-page':'to-passage'}">${review?'작품 다시 보기':'지문으로 ↑'}</button>${oxChoice(q,index,buttons)}${review?buttons:''}</${review?'div':'form'}></div>
 ${more}${review&&!bookmark?`<a class="btn soft full" href="#literature">목록으로</a>`:''}`;
 if(!review)updateCount();
 if(scroll){
  if(!review&&window.matchMedia?.('(max-width:940px)').matches){
   window.scrollTo(0,0);$('quickTitle').focus({preventScroll:true});return;
  }
  const target=$('passageHeading');
  target.focus({preventScroll:true});
  target.scrollIntoView?.({block:'start'});
 }
}
function zoomPlates(keys,label,style){
 if(!keys?.length)return;
 const text=keys.some(k=>window.TextbookReader.hasText(reading.plates[k]));
 message(label+' 크게 보기',`<div class="ox-zoom-tools"><button class="btn soft" data-click="zoom" data-id="-1" aria-label="축소">−</button>
 <button class="link" data-click="zoom" data-id="0">${text?'기본 크기':'너비 맞춤'}</button><button class="btn soft" data-click="zoom" data-id="1" aria-label="확대">＋</button></div>
 <div class="ox-zoom" tabindex="0"><div id="zoomPaper" style="${text?'font-size:125%':'width:150%'}">${platesHTML(keys,label,style,true)}</div></div>`);
}

function literatureTopics(rows){
 const topics=[];
 for(let k=0;k<rows.length;k++){
  const item=rows[k],name=item.title.replace(/ · 1회$/,'');
  const paired=name!==item.title&&rows[k+1]?.title===name+' · 2회';
  topics.push(paired?{title:name,sets:[item,rows[++k]]}:{title:item.title,sets:[item]});
 }
 return topics;
}
function literature(){
 if(data.literature.some(isBook))return oxLibrary();
 const rows=data.literature,done=rows.filter(i=>i.result),next=nextLit();
 const wrong=done.filter(i=>misses(i)>0),again=next&&misses(next)>0;
 const sections=[true,false].map(basic=>{
  const group=rows.filter(i=>!!i.basic===basic);
  const entries=literatureTopics(group).map(({title,sets},j)=>{
   const i=sets.find(item=>!item.result);
   if(!i)return '';
   const total=sets.reduce((n,item)=>n+item.count,0);
   const round=sets.indexOf(i)+1;
   const label=sets.length>1?round+'회 풀기':'풀기';
   const note=sets.length>1?('총 '+total+'문항 · '+(sets.some(v=>v.result)?i.count+'문항 남음':i.count+'문항씩')):i.count+'문항';
   return `<a class="task" href="${litURL(i)}"><span class="bubble">${String(j+1).padStart(2,'0')}</span>
    <span class="grow"><strong>${esc(title)}</strong><small>${note}</small></span><span class="trailing">${drafts.has(i.id)?'이어서 풀기':label}</span>${icon('next')}</a>`;
  }).filter(Boolean);
  if(!entries.length)return '';
  return `<section class="panel syllabus">${panelTitle(basic?'기초':'적용',`<small>남은 주제 ${entries.length}개</small>`)}${entries.join('')}</section>`;
 }).join('');
 return `<div class="narrow"><div class="line"><a class="i-btn" href="#home" aria-label="홈으로 이동">${icon('back')}</a><h1>문학 개념어 퀴즈</h1></div>
 <section class="hero scenic practice">${land}${person(3,true)}<span class="level">${icon('book')} ${litProgress()}문항 완료</span>
 <h2>${next?esc(next.title):rows.length?'모두 맞혔어요':'퀴즈 준비 중'}</h2>
 ${next?`<a class="btn" href="${practiceURL(next)}">${again?'오답 다시 풀기':done.length||drafts.has(next.id)?'이어서 풀기':'시작하기'} ${icon('arrow')}</a>`:link('#me','내 성장 보기')}</section>
 <div class="row practice-note"><p class="fine">맞힌 문제는 빠지고 오답만 다시 나와요.</p>${link('#me','누적 '+data.xp+'P')}</div>
 ${wrong.length?`<section class="panel syllabus">${panelTitle('다시 풀 오답',`<small>${wrong.reduce((n,i)=>n+misses(i),0)}문항</small>`)}
 ${wrong.map(i=>`<a class="task" href="${practiceURL(i)}"><span class="grow"><strong>${esc(i.title)}</strong><small>${i.basic?'기초':'적용'} · 오답 ${misses(i)}문항</small></span><span class="trailing">다시 풀기</span>${icon('next')}</a>`).join('')}</section>`:''}
 ${done.length?`<details class="panel syllabus"><summary>첫 풀이 기록과 해설 · ${done.length}세트</summary>
 ${done.map(i=>`<a class="task" href="${litURL(i)}"><span class="grow"><strong>${esc(i.title)}</strong><small>첫 풀이 ${i.result.correct} / ${i.result.total} · ${misses(i)?'오답 '+misses(i)+'문항 남음':i.revision?'복습 완료':'모두 정답'}</small></span><span class="trailing">해설</span>${icon('next')}</a>`).join('')}</details>`:''}
 ${sections}</div>`;
}
function litTitle(i){
 if(isBook(i)){
  const c=bookTitle(i);
  return `<div class="line crumb"><a class="i-btn" href="#literature" aria-label="문학 퀴즈 목록">${icon('back')}</a><strong>문학 개념어 · ${esc(c.chapter)}단원 · ${esc(c.round)}</strong></div><h1>${esc(c.topic)}</h1>`;
 }
 return `<div class="line crumb"><a class="i-btn" aria-label="문학 퀴즈 목록" href="#literature">${icon('back')}</a><strong>문학 개념어 퀴즈</strong></div><h1>${esc(i.title)}</h1>`;
}
function litContinue(i){
 const rows=bookRows();
 const next=misses(i)?i:rows.slice(rows.indexOf(i)+1).find(v=>!v.result)||nextLit();
 return next?`<a class="btn full" href="${practiceURL(next)}">${misses(next)?(next===i?'오답 다시 풀기':'다음 오답 풀기'):'다음 퀴즈'} ${icon('arrow')}</a>`:link('#literature','퀴즈 목록');
}
function literatureHead(i){
 const r=i.result;
 return litTitle(i)+(r?`<section class="panel lit-result"><p class="fine">첫 풀이${i.revision?misses(i)?' · 오답 '+misses(i)+'문항 남음':' · 복습 완료':''}</p>
 <div class="row"><h2>${r.total}문항 중 ${r.correct}개 정답</h2><span class="tag">${r.score}점</span></div>
 <a href="#me" class="progress-link">${progress()}</a>
 ${litContinue(i)}${data?.pinball_balls?pinballLink():''}</section>`:`<p class="subtitle">${i.count}문항</p>`);
}
function correction(i){
 const r=data.retry_result;
 if(!r||r.id!==i.id)return literature();
 return `<div class="narrow ${isBook(i)?'ox-reader':''}">${litTitle(i)}<section class="panel lit-result">
 <p class="fine">${misses(i)?'오답 '+misses(i)+'문항 남음':'복습 완료'}</p>
 <h2>이번 복습 ${r.total}문항 중 ${r.correct}개 정답</h2>
 ${litContinue(i)}${data?.pinball_balls?pinballLink():''}</section>
 ${isBook(i)?'<div id="body"></div>':r.questions.map((q,j)=>question(q,j,true)).join('')}
 <a class="btn full soft" href="#literature">문학 퀴즈 목록 ${icon('arrow')}</a></div>`;
}

function question(q,j,review){
 const number=Number(q.number)||j+1;
 return `<fieldset class="panel q"><legend class="sr">${number}번</legend><div class="row"><strong>${number}번</strong>${review?`<span class="tag ${q.answer===q.picked?'right':'wrong'}">${q.answer===q.picked?'정답':'오답'}</span>`:''}</div>
 <p>${esc(q.prompt)}</p>
 ${q.options.map((o,k)=>{
  const pick=(review?q.picked:task.answers[j])===k+1,isCorrect=review&&q.answer===k+1;
  return `<label class="opt ${isCorrect?'right':review&&pick?'wrong':''}"><input type="radio" name="answer${j}" value="${k+1}" ${pick?'checked':''} ${review?'disabled':'required'}><span>${k+1}</span><b>${esc(o)}</b>${review&&(pick||isCorrect)?`<small>${isCorrect?(pick?'내 답 · 정답':'정답'):'내 답'}</small>`:''}</label>`;
 }).join('')}
 ${review&&q.explanation?`<aside><strong>해설</strong>${q.explanation.split(/\r?\n\s*\n/).map(p=>`<p>${esc(p)}</p>`).join('')}</aside>`:''}</fieldset>`;
}
async function retryDetail(i,stamp){
 if(!misses(i)){content.innerHTML=literature();return}
 content.innerHTML=`<div class="narrow ${isBook(i)?'ox-reader':''}">${litTitle(i)}<div id="body"><p class="panel" role="status">오답을 불러오고 있어요.</p></div></div>`;
 let open;
 try{open=await call('lit_retry_open',isBook(i)?{id:i.id,reader:'ox1'}:{id:i.id})}
 catch(error){
  if(stamp!==version)return;
  const fresh=await call('dashboard');
  if(stamp!==version)return;
  data=dashboard(fresh);
  const latest=data.literature.find(v=>v.id===i.id);
  if(latest&&misses(latest))throw error;
  drafts.delete(i.id);
  history.replaceState(null,'','#literature');
  content.innerHTML=literature();
  return;
 }
 if(stamp!==version)return;
 i.remaining=open.questions.length;i.revision=open.revision;
 attempt(i,open.questions,open.revision,open.plates);
}
function attempt(i,questions,revision=null,plates=null){
 const retry=revision!==null,lit=i.kind==='literature';
 const draft=drafts.get(i.id);
 if(!draft||draft.revision!==revision||draft.answers.length!==questions.length){
  drafts.set(i.id,{id:i.id,lit,retry,revision,answers:Array(questions.length).fill(null)});
 }
 task=drafts.get(i.id);
 if(lit&&isBook(i))return openReader(i,{questions,plates},false);
 $('body').innerHTML=`${retry?`<p class="subtitle">오답 ${questions.length}문항 · 처음 풀었던 번호로 표시돼요.</p>`:''}<form id="attempt">${questions.map((q,j)=>question(q,j,false)).join('')}
 <div class="submit"><p class="fine" id="progress" aria-live="polite"></p><button class="btn full">제출하고 채점하기 ${icon('arrow')}</button></div></form>`;
 updateCount();
}
async function detail(i,stamp){
 if(i.kind==='homework'){content.innerHTML=assignment(i);return}
 const r=i.result,lit=i.kind==='literature';
 const head=lit?literatureHead(i):`<div class="line crumb"><a class="i-btn" aria-label="목록" href="#${r?'scores':i.kind==='quiz'?'quiz':group(i)}">${icon('back')}</a><strong>${subject(i)}</strong></div><h1>${esc(i.title)}</h1>
 <p class="subtitle">${day(i.date)}${i.count?' · '+i.count+'문항':''}${i.due_at?' · '+due(i.due_at)+' 마감':''}</p>
 ${r?`<section class="panel"><div class="row"><h2>채점 결과</h2>${i.kind!=='offline'&&r.correct!=null&&r.total?`<small>${r.total}문항 중 ${r.correct}개 정답</small>`:''}</div>${stats(i)}<a href="#scores" class="link">성적 변화 보기 ${icon('next')}</a></section>`:''}`;
 content.innerHTML=`<div class="narrow ${lit&&isBook(i)?'ox-reader':''}">${head}<div id="body"></div></div>`;
 if(i.kind==='offline'){if(!r)$('body').innerHTML='<p class="panel">선생님이 성적을 입력하면 여기에서 확인할 수 있어요.</p>';return}
 $('body').innerHTML='<p class="panel" role="status">문제를 불러오고 있어요.</p>';
 const {questions,plates}=await call(lit?'lit_open':'open',lit&&isBook(i)?{id:i.id,reader:'ox1'}:{id:i.id});
 if(stamp!==version)return;
 if(!r&&questions.some(q=>q.picked!=null)){
  // Submitted on a second device. Fetch that score before displaying the review.
  const fresh=await call('dashboard');
  if(stamp!==version)return;
  data=dashboard(fresh);drafts.delete(i.id);
  const updated=lit?data.literature.find(v=>v.id===i.id):getItem(i.id);
  if(!updated?.result)throw new Error('제출 기록을 새로 확인해 주세요.');
  return detail(updated,stamp);
 }
 if(!r)return attempt(i,questions,null,plates);
 if(lit&&isBook(i))return openReader(i,{questions,plates},true);
 const parts=questions.map((q,j)=>question(q,j,true)).join('');
 $('body').innerHTML=`<h2 class="review">풀이와 해설</h2>${parts}${lit?`<a href="#literature" class="btn full soft">문학 퀴즈 목록 ${icon('arrow')}</a>`:''}`;
}
function updateCount(){
 if(reading){
  $('progress').textContent=task.answers.filter(Boolean).length+' / '+task.answers.length+'문항 선택';
  reading.questions.forEach((q,j)=>$('jump'+j).className=task.answers[j]?'filled':'');
  return;
 }
 $('progress').textContent=task.answers.filter(Boolean).length+' / '+task.answers.length+'문항 선택 · '+(task.retry?'맞힌 문제는 복습에서 빠져요.':'제출 후에는 답을 바꿀 수 없어요.');
}

let gradingHash='',refreshAfterGrade=false;
function canLeave(){
 if(!gradingHash)return true;
 return $('gradeFrame')?.contentWindow?.canLeaveGrading?.()!==false;
}
function grading(code,ask,mode){
 // The sandbox has no live API or student session. Never embed /homework
 // there, even when the user follows a link deep into the simulator.
 if(window.StudentPreview){
  const account=user,stamp=version;
  return window.StudentPreview.grade(content,code,ask,mode,(reply,hash)=>{
   if(account!==user||stamp!==version)return;
   const prev=lv(),earned=reply.pinball_balls-data.pinball_balls;
   data=dashboard(reply);
   history.replaceState(null,'',hash);
   render().then(()=>{
    if(account!==user||version!==stamp+1)return;
    if(lv()>prev)window.Pinball?.celebrate?.(lv());
    if(earned>0)awardBalls(earned);
   });
  });
 }
 const ref=decodeURIComponentSafe(route()[3]||'');
 const related=ask&&code&&/^\d+$/.test(mode)?'&submission='+encodeURIComponent(code)+'&question='+encodeURIComponent(mode)+(ref&&byCode(ref)?'&set='+encodeURIComponent(ref):''):'';
 const retry=!ask&&mode==='retry';
 const target='/homework?embedded=1&v=20270102blank1'+(ask?related+'#askFold':code?'&set='+encodeURIComponent(code)+(retry?'&retry=1':''):'');
 gradingHash=location.hash;
 const heading=ask?'질문하기':retry?'틀린 문제 다시 풀기':'과제 채점';
 document.title=heading+' · 조한서 국어';
 content.innerHTML=`<section class="grading" aria-labelledby="gradingTitle">
 <div class="row grade-top"><div class="line"><a href="${related?'#record/'+encodeURIComponent(code):retry?'#book/retry':'#book'}" class="i-btn" aria-label="${related?'제출 기록':retry?'오답 목록':'과제 목록'}">${icon('back')}</a><h1 id="gradingTitle">${heading}</h1></div>
 ${retry?'':link(ask?'#grading':'#ask',ask?'과제 채점':'질문하기')}</div>
 <a id="gradePinball" class="pin-earned" href="#plinko" hidden></a>
 <div class="grade-pane"><p role="status" id="gradeStatus">학습 정보를 확인하고 있어요.</p>
 <iframe id="gradeFrame" title="${heading}" src="${esc(target)}"></iframe></div></section>`;
}
window.addEventListener('message',async e=>{
 const frame=$('gradeFrame');
 if(!user||!gradingHash||e.origin!==location.origin||!frame?.contentWindow||e.source!==frame.contentWindow)return;
 const type=e.data?.type;
 if(type==='grading-ready')$('gradeStatus').hidden=true;
 if(type==='grading-login-required'){
  // A failed connection must not sign out a valid user or reload in a loop.
  const active=user;
  try{
   await call('dashboard');
   if(user===active&&frame===$('gradeFrame')){
    gradingHash='';
    problem(new Error('과제 화면을 열지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.'));
   }
  }catch(err){
   if(user===active&&frame===$('gradeFrame')){gradingHash='';problem(err)}
  }
 }
 if(type==='grading-refresh'){
  // Refresh the score and earned balls without discarding the graded answer sheet.
  const owner=user;
  refreshAfterGrade=true;
  try{
   const fresh=await call('dashboard');
   if(user!==owner||frame!==$('gradeFrame'))return;
   const previous=data.pinball_balls,previousLevel=lv();
   data=dashboard(fresh);
   const graded=e.data.practice?null:byCode(e.data.set_code);
   if(graded?.result)followScore(graded);
   refreshAfterGrade=false;
   const earned=data.pinball_balls-previous;
   if(graded&&earned>0){
    if(lv()>previousLevel){
     window.Pinball?.celebrate?.(lv());
     flash('Lv. '+lv()+' 달성 · 플링코 공 '+earned+'개 획득');
    }
    else awardBalls(earned);
    const link=$('gradePinball');
    link.innerHTML='공 '+data.pinball_balls+'개로 플링코 하기 '+icon('next');
    link.hidden=false;
   }
  }catch{if(user===owner)flash('성적 화면에서 새로고침해 주세요.')}
 }
});
// Only real textbook sets are public. Answer sheets and reviews live for
// this visit only. They are discarded on leaving practice or changing users.
const practiceRoute=()=>/^#literature(?:\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:\/retry)?)?$/.test(location.hash);
let guest=null;
function showLogin(){
 guest=null;data=null;task=null;reading=null;drafts.clear();
 content.hidden=true;content.innerHTML='';$('login').hidden=false;
 $('nav').hidden=true;$('nav').innerHTML='';
 $('actions').innerHTML='<a class="link" href="/">홈페이지 '+icon('arrow')+'</a>';$('brand').href='/';
 if($('studentSessionName'))$('studentSessionName').placeholder='등록한 이름';
 document.title='학생 로그인 · 조한서 국어';
}
function practiceReview(i,packet){
 const correct=packet.questions.filter(q=>q.answer===q.picked).length;
 const action=misses(i)?`<a class="link" href="${practiceURL(i)}">오답 다시 풀기 ${icon('next')}</a>`:
    '<button type="button" class="link" data-click="again">다시 풀기</button>';
 content.innerHTML=`<div class="narrow ox-reader">${litTitle(i)}
  <div class="practice-summary"><strong>${packet.questions.length}문항 중 ${correct}문항 정답</strong>${action}</div>
  <div id="body"></div></div>`;
 openReader(i,packet,true);
}
async function practiceScreen(stamp){
 if(!practiceRoute())return showLogin();
 guest??=new Map();
 $('login').hidden=true;content.hidden=false;$('nav').hidden=true;$('nav').innerHTML='';
 $('brand').href='/';
 $('actions').innerHTML='<a class="link practice-login" href="#login-literature">학생 로그인</a>';
 document.title='문학 문제 풀기 · 조한서 국어';
 content.innerHTML='<p class="panel narrow" role="status">문제를 불러오고 있어요.</p>';
 try{
  if(!data){
   const list=await LearnAPI.practice('list');
   if(stamp!==version)return;
   if(!list.literature?.length)throw new Error('지금은 열 수 있는 문제가 없어요.');
   data=list;
  }
  const [,id,mode]=route(),i=data.literature.find(row=>row.id===id);
  if(!i){
   if(id)history.replaceState(null,'','#literature');
   content.innerHTML=oxLibrary();return;
  }
  const review=guest.get(id);
  if(review&&!(mode==='retry'&&misses(i)))return practiceReview(i,review);
  const packet=review||await LearnAPI.practice('open',{id});
  if(stamp!==version)return;
  if(!review&&mode)history.replaceState(null,'',litURL(i));
  const questions=review?packet.questions.filter(q=>q.picked!==q.answer):packet.questions;
  content.innerHTML=`<div class="narrow ox-reader">${litTitle(i)}<div id="body"></div></div>`;
  attempt(i,questions,review?'retry':null,packet.plates);
 }catch(error){
  if(stamp===version)content.innerHTML=`<section class="panel narrow"><h2>문제를 열지 못했어요</h2><p class="subtitle">${esc(error.message)}</p>
   <button class="btn" data-click="practice-refresh">다시 시도</button> ${link('#literature','목록으로')}</section>`;
 }
}
async function practiceCheck(){
 const current=task,stamp=version,{i,questions}=reading;
 if(current.checking)return;
 current.checking=true;
 const form=$('attempt');
 form?.setAttribute('aria-busy','true');
 if(form)form.inert=true;
 try{
  const answers=current.answers.slice();
  let packet;
  if(current.retry){
   // Recheck only the missed items using the previous, full answer review.
   const previous=guest.get(i.id);
   const picks=new Map(questions.map((q,k)=>[q.number,answers[k]]));
   packet={...previous,questions:previous.questions.map(q=>picks.has(q.number)?{...q,picked:picks.get(q.number)}:q)};
  }else{
   packet=await LearnAPI.practice('check',{id:i.id,answers});
   if(stamp!==version||current!==task)return;
  }
  const wrong=packet.questions.filter(q=>q.picked!==q.answer).length;
  i.result??={total:i.count,correct:i.count-wrong};
  i.remaining=wrong;
  guest.set(i.id,packet);drafts.delete(i.id);task=null;
  history.replaceState(null,'',litURL(i));
  const justReviewed=current.retry?packet.questions.filter(q=>questions.some(p=>p.number===q.number)):packet.questions;
  practiceReview(i,{...packet,questions:justReviewed});
  window.scrollTo(0,0);$('screen').focus({preventScroll:true});
 }catch(error){
  if(stamp===version)flash(error.message||'채점하지 못했어요. 다시 시도해 주세요.');
 }finally{
  current.checking=false;
  form?.removeAttribute('aria-busy');
  if(form)form.inert=false;
 }
}
const call=(action,body={})=>LearnAPI.call(action,body);
function problem(err){
 content.innerHTML=`<section class="panel narrow"><h2>불러오지 못했어요</h2><p class="subtitle">${esc(err.message||'잠시 후 다시 시도해 주세요.')}</p><div class="line"><button class="btn" data-click="refresh">다시 시도</button><button class="btn soft" data-click="logout">로그아웃</button></div></section>`;
}
function openPersonal(stamp){
 const account=user;
 document.title=data.personal.title;
 async function request(action,body){
  const result=await call(action,body);
  if(user!==account||!data?.personal)return;
  const g=result.growth, oldLevel=lv();
  if(g&&g.xp>=data.xp)data={...data,...g};
  if(result.personal&&result.personal.solved>=data.personal.solved)data.personal=result.personal;
  if(stamp!==version){
   if(g&&['','home','me','gifts'].includes(route()[0]))await render(false);
   return;
  }
  if(lv()>oldLevel)window.Pinball?.celebrate?.(lv());
  return result;
 }
 cleanupStudy=window.PersonalStudy.mount(content,{request});
}
function openPinball(stamp){
 if(!window.Pinball)throw new Error('플링코를 불러오지 못했어요. 앱을 새로고침해 주세요.');
 document.title='플링코';
 const account=user;
 async function play(request){
  const result=await call('pinball_play',request);
  if(account!==user||!data)throw new Error('계정이 바뀌었어요.');
  // A student may leave while the server commits. Retain confirmed progress,
  // and let a newer dashboard win if another play already completed.
  if(result.growth.xp>=data.xp){
   data={...data,...result.growth};
   if(stamp!==version&&['','home','me','pinball','plinko','gifts','shop'].includes(route()[0]))await render(false);
  }
  return result;
 }
 async function reload(){
  const fresh=await call('dashboard');
  if(account!==user||stamp!==version)throw new Error('화면이 바뀌었어요.');
  data=dashboard(fresh);
  return data;
 }
 cleanupStudy=window.Pinball.mount(content,{data,play,refresh:reload});
}
async function render(scroll=true){
 cleanupStudy?.();cleanupStudy=null;
 const stamp=++version;
 reading=null;
 modal.close();
 if(user===undefined)return;
 if(!user){
  modal.innerHTML='';$('toast').hidden=true;task=null;
  if(scroll)window.scrollTo(0,0);
  return isQuick()?openQuick():practiceScreen(stamp);
 }
 if(!data)return;
 if(!showAssessments&&['test','quiz'].includes(route()[0]))history.replaceState(null,'','#home');
 const [page,arg,mode]=route();
 if(page==='book')filter=['todo','retry','done'].includes(arg)?arg:'all';
 gradingHash='';
 task=null;
 const item=page==='literature'?data.literature.find(v=>v.id===arg):page==='item'&&getItem(decodeURIComponentSafe(arg));
 const tab=page==='literature'||isQuick()?'home':item?(item.kind==='homework'?'book':item.result?'scores':group(item)==='pen'?'test':group(item)):({personal:data.personal?'personal':'home',plinko:'home',pinball:'home',history:'me',record:'me',grading:'book',ask:'book',quiz:'test',shop:'me',gifts:'me',all:'home'})[page]||page||'home';
 shell(tab);
 if(scroll){window.scrollTo(0,0);$('screen').focus({preventScroll:true})}
 if(item?.result&&page!=='literature')followScore(item);
 else if(page==='home'||!page){selected=null;followScore(ordered()[0])}
 else if(page!=='scores')selected=null;
 document.title=(pages[tab]||'홈')+' · 조한서 국어';
 try{
  if(page==='grading'||page==='ask')grading(decodeURIComponentSafe(arg||''),page==='ask',mode);
  else if(page==='personal'&&data.personal)openPersonal(stamp);
  else if(page==='plinko'||page==='pinball')openPinball(stamp);
  else if(page==='history')await historyView(decodeURIComponentSafe(arg||''),mode,stamp);
  else if(page==='record')await recordView(arg,mode,stamp);
  else if(isQuick())openQuick();
  else if(page==='literature'&&arg==='bookmarks'){
   if(mode)await openMark(mode,Number(route()[3]),stamp);
   else content.innerHTML=savedList();
  }
  else if(page==='literature'&&item&&mode==='retry')await retryDetail(item,stamp);
  else if(page==='literature'&&item&&mode==='correction'){content.innerHTML=correction(item);if(isBook(item)&&data.retry_result?.id===item.id)openReader(item,data.retry_result,true)}
  else if(item)await detail(item,stamp);
  else if(['book','quiz','test','all'].includes(page))content.innerHTML=list(page);
  else if(page==='scores'){
   const focus=arg&&byCode(decodeURIComponentSafe(arg));
   if(focus?.result)followScore(focus);
   content.innerHTML=scores();
  }
  else if(page==='me')content.innerHTML=me();
  else if(page==='shop'||page==='gifts')content.innerHTML=gifts();
  else if(page==='literature')content.innerHTML=literature();
  else content.innerHTML=home();
 }catch(err){if(stamp===version)problem(err)}
}
function decodeURIComponentSafe(str){try{return decodeURIComponent(str)}catch{return ''}}
async function refresh(start=false){
 if(!user||loading)return;
 const account=user;
 loading=true;
 if(start)content.innerHTML='<p class="panel" role="status">학습 기록을 불러오고 있어요.</p>';
 else flash('학습 기록을 확인하고 있어요.');
 try{
  const result=await call('dashboard');
  if(user!==account)return;
  data=dashboard(result);
  if(start){
   followScore(ordered()[0]);
   // A previous session can leave the login screen on a school or profile tab.
   if(data.personal && ['','#me','#grading','#book','#scores'].includes(location.hash))
    history.replaceState(null,'','#personal');
  }
  await render(start);
  if(!start&&user===account)flash('최신 기록을 확인했어요.');
 }catch(e){if(user===account)problem(e)}
 finally{if(user===account)loading=false}
}
function change(account){
 cleanupStudy?.();cleanupStudy=null;
 const wasStudent=!!user;
 guest=null;
 version++;
 gradingHash='';refreshAfterGrade=false;
 reading=null;saving=false;user=account;data=null;task=null;loading=false;modal.close();modal.innerHTML='';drafts.clear();filter='all';selected=null;scoreGroup=null;series='book';
 content.hidden=!user;$('login').hidden=!!user;content.innerHTML='';$('toast').hidden=true;
 if(!user){
  if(wasStudent&&location.hash==='#me')history.replaceState(null,'',location.pathname+location.search);
  if(wasStudent&&isQuick())history.replaceState(null,'','#login-'+route()[0]);
  if(wasStudent&&practiceRoute())history.replaceState(null,'','#login-literature');
  if(practiceRoute()||isQuick())return render();
  showLogin();return;
 }
 if(/^#login-(literature|idiom|sound|spelling)$/.test(location.hash))history.replaceState(null,'',location.hash.replace('login-',''));
 shell('home');
 refresh(true);
}
function confirmSubmit(label,msg,action,id,submit){
 message(label,`<p>${esc(msg)}</p><p class="fine" role="alert" id="notice"></p>`,`<div class="line buttons"><button class="btn soft" data-click="close">취소</button><button class="btn" data-click="${action}" data-id="${esc(id)}">${submit}</button></div>`);
}
async function transact(id){
 if(loading||!task||String(task.id)!==id)return;
 const account=user;
 loading=true;
 modal.querySelectorAll('button').forEach(b=>b.disabled=true);
 $('notice').textContent='처리하고 있어요.';
 try{
  const balls=data.pinball_balls,stamp=version;
  const {retry,lit,answers,revision}=task;
  const result=retry?await call('lit_retry_submit',reading?{id,answers,revision,reader:'ox1'}:{id,answers,revision}):await call(lit?'lit_submit':'submit',reading?{id,answers,reader:'ox1'}:{id,answers});
  if(user!==account)return;
  data=dashboard(result);
  if(retry&&stamp===version){
   data.retry_result={...result.retry_result,id};
   history.replaceState(null,'',litURL({id})+'/correction');
  }
  drafts.delete(id);task=null;
  await render(stamp===version);
  if(user!==account||version!==stamp+1)return;
  const earned=data.pinball_balls-balls;
  if(retry)flash('복습 결과를 저장했어요.');
  else if(earned>0)awardBalls(earned);
  else flash('제출이 완료됐어요.');
 }catch(e){
  if(user!==account)return;
  if($('notice')&&modal.open)$('notice').textContent=e.message||'다시 시도해 주세요.';
  else flash(e.message||'다시 시도해 주세요.');
  modal.querySelectorAll('button').forEach(b=>b.disabled=false);
 }finally{if(user===account)loading=false}
}
window.addEventListener('hashchange',()=>{
 if(gradingHash&&!canLeave()){
  history.replaceState(null,'',gradingHash);return;
 }
 $('toast').hidden=true;
 filter='all';
 const sync=refreshAfterGrade;
 refreshAfterGrade=false;
 render();
 if(sync)refresh();
});
// Back/forward cache must not restore another visitor's answers.
window.addEventListener('pagehide',()=>{
 if(!guest&&!cleanupStudy&&!data?.personal)return;
 cleanupStudy?.();cleanupStudy=null;
 version++;modal.close();modal.innerHTML='';$('toast').hidden=true;showLogin();
});
window.addEventListener('pageshow',e=>{
 if(!e.persisted)return;
 if(user){$('login').hidden=true;content.hidden=false;refresh()}
 else if(practiceRoute()||isQuick())render();
});
document.addEventListener('change',e=>{
 if(e.target.id==='oxTopic' && reading?.review){
  const q=reading.questions[reading.index],j=Number(e.target.value);
  if(focusedConcept(q)&&j>0&&q.concept[j])$('oxSection').innerHTML=conceptBody(q.concept[j]);
  return;
 }
 if(e.target.id==='scoreClass'){
  history.replaceState(null,'','#scores');scoreGroup=e.target.value;selected=null;
  const current=ordered().filter(i=>i.class_id===scoreGroup);
  if(scoreGroup==='')series='book';
  else if(!current.some(i=>group(i)===series))series=current.length?group(current[0]):'book';
  render(false).then(()=>$('scoreClass')?.focus({preventScroll:true}));
  return;
 }
 if(!task||task.checking||e.target.form?.id!=='attempt')return;
 if(guest)$('toast').hidden=true;
 task.answers[Number(e.target.name.slice(6))]=Number(e.target.value);updateCount();
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='attempt')return;
 e.preventDefault();
 if(reading&&task&&!task.answers.every(Boolean)){
  const missing=task.answers.findIndex(v=>!v);
  showProblem(missing);
  if(!window.matchMedia?.('(max-width:940px)').matches)$('pick-'+missing).scrollIntoView?.({block:'center'});
  return flash('아직 답하지 않은 문항이 있어요.');
 }
 if(!task||!task.answers.every(Boolean))return;
 if(loading||saving)return flash('저장을 마치고 다시 시도해 주세요.');
 if(guest)return practiceCheck();
 if(task.bookmark)return submitMark();
 confirmSubmit('제출할까요?',task.retry?'맞힌 문제는 복습에서 빠져요.':'제출한 답은 수정할 수 없어요.','submit',task.id,'제출하기');
});
modal.addEventListener('cancel',e=>{if(loading)e.preventDefault()});
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-click]');
 if(!btn||btn.disabled)return;
 const {click,id}=btn.dataset;
 if(click==='mark'&&user)return toggleMark(btn,id);
 if(task?.checking)return;
 if(click==='passage'&&reading)return showProblem(Number(id));
 if(click==='to-choices'&&reading){
  const first=content.querySelector('.ox-side .ox-hop');
  first.focus({preventScroll:true});first.scrollIntoView({block:'start'});return;
 }
 if(click==='to-passage'&&reading){
  $('passageHeading').focus({preventScroll:true});$('passageHeading').scrollIntoView({block:'start'});return;
 }
 if(reading){
  const q=reading.questions[reading.index];
  if(click==='expand-page')return zoomPlates(q.sheet,'작품','ox-source');
  if(click==='expand-notes'&&reading.review)return zoomPlates(q.notes,'해설','ox-note');
  if(click==='expand-concept'&&reading.review)return zoomPlates(focusedConcept(q)?q.concept.slice(0,1):q.concept,'개념 정리','ox-theory');
  if(click==='expand-topic'&&reading.review&&focusedConcept(q)){
   const j=Number($('oxTopic')?.value)||1;
   if(q.concept[j])return zoomPlates([q.concept[j]],'관련 개념','ox-theory');
  }
  if(click==='enlarge')return zoomPlates([id],'교재','ox-source');
  if(click==='zoom'&&$('zoomPaper'))return window.TextbookReader.zoom($('zoomPaper'),Number(id));
 }
 if(click==='close'){modal.close();modal.innerHTML='';return}
 if(guest&&click==='practice-refresh')return render();
 if(guest&&click==='again'&&reading?.review){
  const {i}=reading;
  delete i.result;delete i.remaining;guest.delete(i.id);drafts.delete(i.id);
  return render();
 }
 if(!user)return;
 if(click==='logout')return StudentSession.logout();
 if(click==='refresh'&&saving)return flash('북마크를 저장하고 있어요.');
 if(click==='refresh'&&canLeave())return refresh();
 if(click==='filter'){
  filter=id;
  if(route()[0]==='book')history.replaceState(null,'',id==='all'?'#book':'#book/'+id);
  return render(false);
 }
 if(click==='series'){series=id;selected=null;return render(false)}
 if(click==='select'){
  const item=getItem(id);if(!item?.result)return;
  followScore(item);history.replaceState(null,'','#scores/'+codeURL(item));
  const key=document.activeElement?.matches?.('.date-keys button');
  // Keep the five chart positions stable while comparing adjacent dates.
  return render(false).then(()=>{
   if(key)content.querySelector?.('.date-keys [aria-pressed=true]')?.focus({preventScroll:true});
  });
 }
 if(click==='feedback')return message('선생님 피드백',data.feedback.map(f=>`<div class="dialog-note"><small>${day(f.created_at)}</small>${esc(f.body)}</div>`).join(''));
 if(click==='stage')return showStage(Number(id));
 if(click==='submit')return transact(id);
});
StudentSession.mount({required:true,onChange:change,onUnavailable:()=>change(null)});
})();
