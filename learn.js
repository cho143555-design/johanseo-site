(() => {
'use strict';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icons={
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
 notes:'M6 3h13v18H6q-2 0-2-2V5q0-2 2-2M4 19q0-2 2-2h13M9 8h6m-6 4h4',
 leave:'M11 3H4v18h7m-1-9h11m-4-4 4 4-4 4',
};
const icon=k=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`;
const pages={home:'홈',book:'과제',test:'테스트',scores:'성적',me:'나'};
const kinds={homework:'과제',test:'레벨테스트',offline:'레벨테스트',quiz:'복습 퀴즈'};
const kindIcon={homework:'book',test:'test',offline:'test',quiz:'pen'};
const demo=new URLSearchParams(location.search).get('demo')==='1';
const day=x=>new Intl.DateTimeFormat('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'}).formatToParts(new Date(x)).filter(y=>y.type!=='literal').map(y=>y.value).join('/');
const due=x=>day(x)+' '+new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(x));
const person=n=>`<img class="portrait" src="/brand/scholar-${n}.webp" alt="" fetchpriority="high">`;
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
let data,user,version=0,loading=false,task=null,filter='all',series='test',selected=null,scoreGroup=null,timer;
const tickets=new Map(),drafts=new Map();
const lv=()=>Math.min(6,1+Math.floor(data.xp/5));
const ordered=()=>data.items.filter(i=>i.result).sort((a,b)=>Date.parse(b.result.submitted_at||b.date)-Date.parse(a.result.submitted_at||a.date));
const pending=()=>data.items.filter(i=>!i.result&&i.kind!=='offline').sort((a,b)=> (a.due_at||'z').localeCompare(b.due_at||'z')||b.date.localeCompare(a.date));
const group=i=>kindIcon[i.kind];
const getItem=id=>data.items.find(i=>String(i.id)===String(id));
// Each graph uses one server-authorized class. Keep personal work separate even
// if a class has a similar name. The student never receives classmates' records.
function dashboard(payload){
 const roster=new Map(payload.classes.map(c=>[c.id,c.name]));
 const items=payload.items.map(i=>{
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
 modal.innerHTML=`<div class="dialog-top"><h2 id="modalTitle">${esc(title)}</h2><button class="i-btn" aria-label="닫기" data-click="close">${icon('close')}</button></div>${body}${extra}`;
 modal.showModal();
}
function shell(tab){
 $('brand').href='#home';
 $('actions').innerHTML=(demo?'<a class="demo-label center" href="/app">체험 종료</a>':'')+`<button aria-label="새로고침" class="i-btn" data-click="refresh">${icon('refresh')}</button>`;
 $('nav').hidden=false;
 $('nav').innerHTML=Object.entries(pages).map(([k,label])=>`<a href="#${k}" ${tab===k?'aria-current="page"':''}>${icon(k)}${label}</a>`).join('');
}
function panelTitle(title,right=''){return `<div class="row panel-title"><h2>${title}</h2>${right}</div>`}
function empty(iconName,name,hint){return `<div class="empty"><span class="bubble">${icon(iconName)}</span><strong>${name}</strong><small>${hint}</small></div>`}
function taskRow(i){
 const r=i.result;
 return `<a href="${toItem(i)}" class="task"><span class="bubble ${i.kind}">${icon(kindIcon[i.kind])}</span><span class="grow"><small>${subject(i)}</small><strong>${esc(i.title)}</strong>${!r&&i.due_at?`<small class="deadline">${due(i.due_at)} 마감</small>`:''}</span>
 <span class="trailing">${r?`<strong>${esc(r.score)}점</strong>${r.rank?`<small>${r.tied?'공동 ':''}${r.rank}등 / ${r.participants}명</small>`:`<small>${day(r.submitted_at||i.date)}</small>`}`:i.kind==='offline'?'입력 대기':esc(i.count)+'문항'}</span>${icon('next')}</a>`
}
function rankLine(r,summary=false){
 return r.rank?`<strong>${r.tied?'<em>공동 </em>':''}${r.rank}<em>등</em></strong><span>반 등수${summary?' · '+r.participants+'명 중':''}</span>`:'<strong>—</strong><span>반 등수 없음</span>';
}
function home(){
 const todo=pending(),last=ordered()[0],n=lv();
 const shortcuts=[['book','과제','#book'],['test','레벨테스트','#test'],['pen','복습 퀴즈','#quiz'],['notes','오답 보관함',demo?'#notes':'/notebox'],['gift','상품','#shop']];
 return `<h1 class="sr">학습 홈</h1><div class="home-grid">
 <div class="hero scenic">${land}${person(n)}<a class="level" href="#me">${icon('star')} Lv. ${n} ${icon('next')}</a>
 <h2>${esc(user.name)} 학생,<br>${todo.length?`<span>${todo.length}개</span> 남았어요`:'오늘도 반가워요'}</h2>
 <a href="${todo.length?toItem(todo[0]):'#scores'}" class="btn">${todo.length?'학습 시작':'성적 보기'} ${icon('arrow')}</a></div>
 <div class="shortcuts">${shortcuts.map(([k,label,url])=>`<a href="${url}"><span class="bubble">${icon(k)}</span>${label}</a>`).join('')}</div>
 <section class="panel pending">${panelTitle('할 일 <span class="count">'+todo.length+'</span>',link('#all','전체 보기'))}
 ${todo.slice(0,4).map(taskRow).join('')||empty('check','남은 학습이 없어요','다 풀었어요. 틀린 문제를 정리해 볼까요?')}</section>
 <section class="panel latest">${panelTitle('최근 성적',link('#scores','성적 추이'))}
 ${last?`<a href="${toItem(last)}" class="latest-score"><small>${subject(last)} · ${day(last.result.submitted_at||last.date)}</small><h3>${esc(last.title)}</h3><div class="stats"><div><strong>${last.result.score}<em>점</em></strong><span>내 점수</span></div><div>${rankLine(last.result,true)}</div></div></a>`:empty('scores','첫 성적을 기다리고 있어요','제출을 마치면 이곳에서 확인할 수 있어요.')}</section>
 <div class="side">${feedback()}<a class="panel level-link" href="#me">${progress()}<span class="row"><span class="line">${icon('gift')} 사용 가능한 상점</span><strong class="line">${data.balance}점 ${icon('next')}</strong></span></a></div></div>`;
}
function feedback(){
 const f=data.feedback?.[0];
 if(!f)return '';
 return `<section class="panel feedback"><div class="row"><h2>선생님 피드백</h2>${data.feedback.length>1?'<button class="link" data-click="feedback">지난 피드백 '+icon('next')+'</button>':'<small>'+day(f.created_at)+'</small>'}</div>
 <p>${esc(f.body)}</p></section>`;
}
function progress(){
 const n=lv();
 return `<div class="xp"><div class="row"><strong>Lv. ${n} <span>${n===6?'최고 레벨':'다음 레벨까지 '+(n*5-data.xp)+'점'}</span></strong><span>${data.xp}${n===6?'점':' / '+n*5}</span></div><progress aria-label="레벨 성장" max="${n===6?25:n*5}" value="${Math.min(data.xp,25)}"></progress></div>`;
}
function list(tab){
 const name={book:'과제',test:'레벨테스트',quiz:'복습 퀴즈',all:'전체 학습'}[tab];
 const all=[...pending(),...data.items.filter(i=>i.kind==='offline'&&!i.result),...ordered()].filter(i=>tab==='all'||(tab==='quiz'?'pen':tab)===group(i));
 const rows=all.filter(i=>filter==='all'||(filter==='done')===!!i.result);
 return `<div class="narrow"><div class="row"><h1>${name}</h1>${tab==='book'&&!demo?link('/homework','직접 채점'):tab==='test'?link('#quiz','복습 퀴즈'):tab==='quiz'?link('#test','레벨테스트'):''}</div>
 ${tabs('filter',filter,{all:'전체',todo:'미완료',done:'완료'})}<section class="panel">${rows.map(taskRow).join('')||empty('book','표시할 학습이 없어요',filter==='todo'?'진행할 과제가 남아 있지 않아요.':'배정된 학습과 제출 결과를 여기에서 볼 수 있어요.')}</section></div>`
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
function graph(items,focus){
 const x=i=>items.length===1?166:24+282*i/(items.length-1);
 const y=v=>138-v*1.07;
 const draw=(k,c,dash='')=>items.map((item,i)=>{
  const v=item.result[k],prev=items[i-1]?.result[k];
  if(v==null)return '';
  return `${prev==null?'':`<path d="M${x(i-1)} ${y(prev)}L${x(i)} ${y(v)}" stroke="${c}" stroke-width="${k==='score'?3.5:1.8}" stroke-dasharray="${dash}"/>`}<circle cx="${x(i)}" cy="${y(v)}" r="${k==='score'?5.5:3}" fill="${c}" stroke="white" stroke-width="1.4"/>`;
 }).join('');
 return `<figure class="chart"><svg viewBox="0 0 330 159" role="img" aria-label="${esc(items.map(i=>day(i.date)+' 내 점수 '+i.result.score+'점').join(', '))}">
 ${[0,25,50,75,100].map(v=>`<path d="M10 ${y(v)}H320" stroke="#e5ebf4"/>`).join('')}
 <rect x="${x(items.indexOf(focus))-19}" y="5" width="38" height="148" rx="11" fill="#3778ed" opacity=".08"/>
 ${draw('highest','#394966')+draw('average','#97a7bd','3 4')+draw('score','#306ee4')}
 ${items.map(({result:r},i)=>`<text x="${x(i)}" y="${y(r.score)-11}" text-anchor="middle" fill="#2556b8" font-size="13" font-weight="750" paint-order="stroke" stroke="white" stroke-width="4">${r.score}</text>`).join('')}</svg>
 <div class="axis">${items.map((item)=>`<button data-click="select" data-id="${esc(item.id)}" aria-label="${esc(item.title)}" aria-pressed="${item===focus}">${day(item.date)}</button>`).join('')}</div>
 <figcaption class="center"><span>내 점수</span>${focus.class_id&&items.some(i=>i.result.average!=null)?'<span>반 평균</span><span>최고점</span>':''}</figcaption></figure>`;
}
function scores(){
 const choices=[...data.classes],results=ordered();
 if(data.items.some(i=>!i.class_id))choices.push({id:'',name:'개인 과제'});
 if(!choices.some(c=>c.id===scoreGroup)){
  scoreGroup=results[0]?.class_id??choices[0]?.id??null;
  if(results.length)followScore(results[0]);
 }
 if(scoreGroup==='')series='book';
 const all=results.filter(i=>i.class_id===scoreGroup&&group(i)===series),items=all.slice(0,6).reverse(),focus=items.find(i=>String(i.id)===selected)||all[0];
 const picker=choices.length>1?
  `<select id="scoreClass" aria-label="성적을 볼 반">${choices.map(c=>`<option value="${esc(c.id)}" ${c.id===scoreGroup?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`:
  choices.length?`<span class="scope-name">${esc(choices[0].name)}</span>`:'';
 return `<div class="narrow"><div class="row score-title"><h1>내 성적</h1>${picker}</div>${scoreGroup===''?'':tabs('series',series,{book:'과제',test:'레벨테스트',pen:'복습 퀴즈'})}
 ${items.length?`<section class="panel"><div class="row"><h2>성적 변화</h2><small>최근 ${items.length}회</small></div>
 ${graph(items,focus)}<a class="row chart-task" href="${toItem(focus)}"><strong>${esc(focus.title)}</strong>${icon('next')}</a>${stats(focus)}</section>
 <section class="panel">${panelTitle('성적 기록')}${all.map(taskRow).join('')}</section>`:`<section class="panel">${empty('scores','아직 성적이 없어요','첫 학습을 마치면 점수와 등수를 확인할 수 있어요.')}</section>`}
 </div>`;
}
function me(){
 const n=lv();
 return `<div class="narrow"><div class="hero scenic">${land}${person(n)}<span class="level">${icon('star')} Lv. ${n}</span><h1>${esc(user.name)} 학생</h1>
 <p>${esc(data.classes.map(c=>c.name).join(' · ')||'조한서 국어')}</p></div>
 <section class="panel growth">${progress()}<p class="fine">학습 하나를 마칠 때마다 상점 1점, 5점마다 레벨이 올라요. 상품을 골라도 레벨은 유지돼요.</p>
 <a href="#shop" class="row prize-link"><span class="line">${icon('gift')} 상품 고르기</span><strong class="line">${data.balance}점 ${icon('next')}</strong></a></section>
 <section class="panel">${panelTitle('성장 앨범','<small>'+n+' / 6</small>')}<div class="album">${Array.from({length:6},(_,j)=>`<div class="${j+1===n?'active':''}"><span>${j<n?person(j+1):icon('lock')}</span>Lv. ${j+1}</div>`).join('')}</div></section>
 <section class="panel links"><a href="${demo?'#notes':'/notebox'}" class="row"><span class="line">${icon('notes')} 오답 보관함</span>${icon('next')}</a>
 <button class="row" data-click="logout"><span class="line">${icon('leave')} ${demo?'체험 종료':'로그아웃'}</span>${icon('next')}</button></section></div>`;
}
function shop(){
 return `<div class="narrow"><div class="line"><a class="i-btn" href="#me" aria-label="나로 이동">${icon('back')}</a><h1>상품 고르기</h1></div>
 <div class="panel balance row"><span>사용 가능한 상점</span><strong>${data.balance}점</strong></div>
 <section class="panel"><h2>교환할 상품</h2>
 ${data.prizes.map(p=>`<div class="task"><span class="bubble">${icon('gift')}</span><div class="grow"><strong>${esc(p.name)}</strong><small>${p.cost}점</small></div><button class="btn soft" data-click="choose" data-id="${esc(p.id)}" ${data.balance<p.cost?'disabled':''}>${data.balance<p.cost?(p.cost-data.balance)+'점 부족':'선택'}</button></div>`).join('')||empty('gift','아직 준비된 상품이 없어요','선생님이 등록하면 여기에 표시돼요.')}
 <p class="fine">신청하면 상점이 차감돼요. 선생님이 반려하면 상점이 돌아와요.</p></section>
 <section class="panel"><h2>신청 내역</h2>${data.claims.map(p=>`<div class="task"><div class="grow"><strong>${esc(p.name)}</strong><small>${day(p.created_at)} · ${p.cost}점</small></div><span class="tag">${({pending:'승인 대기',approved:'승인 완료',rejected:'반려 · 환급'})[p.status]}</span></div>`).join('')||'<p class="fine">신청한 상품이 없어요.</p>'}</section></div>`;
}
function question(q,j,review){
 return `<fieldset class="panel q"><legend class="sr">${j+1}번</legend><div class="row"><strong>${j+1}번</strong>${review?`<span class="tag ${q.answer===q.picked?'right':'wrong'}">${q.answer===q.picked?'정답':'오답'}</span>`:''}</div>
 <p>${esc(q.prompt)}</p>
 ${q.options.map((o,k)=>{
  const pick=(review?q.picked:task.answers[j])===k+1,isCorrect=review&&q.answer===k+1;
  return `<label class="opt ${isCorrect?'right':review&&pick?'wrong':''}"><input type="radio" name="answer${j}" value="${k+1}" ${pick?'checked':''} ${review?'disabled':'required'}><span>${k+1}</span><b>${esc(o)}</b>${review&&(pick||isCorrect)?`<small>${isCorrect?(pick?'내 답 · 정답':'정답'):'내 답'}</small>`:''}</label>`;
 }).join('')}
 ${review&&q.explanation?`<aside><strong>해설</strong><p>${esc(q.explanation)}</p></aside>`:''}</fieldset>`;
}
async function detail(i,stamp){
 const r=i.result;
 const head=`<div class="line crumb"><a class="i-btn" aria-label="목록" href="#${r?'scores':i.kind==='quiz'?'quiz':group(i)}">${icon('back')}</a><strong>${subject(i)}</strong></div><h1>${esc(i.title)}</h1>
 <p class="subtitle">${day(i.date)}${i.count?' · '+i.count+'문항':''}${i.due_at?' · '+due(i.due_at)+' 마감':''}</p>
 ${r?`<section class="panel"><div class="row"><h2>채점 결과</h2>${i.kind!=='offline'&&r.correct!=null&&r.total?`<small>${r.total}문항 중 ${r.correct}개 정답</small>`:''}</div>${stats(i)}<a href="#scores" class="link">성적 변화 보기 ${icon('next')}</a></section>`:''}`;
 content.innerHTML=`<div class="narrow">${head}<div id="body"></div></div>`;
 if(i.kind==='offline'){if(!r)$('body').innerHTML='<p class="panel">선생님이 성적을 입력하면 여기에서 확인할 수 있어요.</p>';return}
 if(i.kind==='homework'&&!demo){
  const url='/homework?set='+encodeURIComponent(i.set_code);
  $('body').innerHTML=`<a class="btn full" href="${url}">${r?'과제 다시 열기':'답안 입력'} ${icon('arrow')}</a>`;return;
 }
 if(demo&&r&&!i.review){$('body').innerHTML='<p class="fine">체험용 성적이에요. 할 일에서 직접 문제를 풀 수 있어요.</p>';return}
 $('body').innerHTML='<p class="panel" role="status">문제를 불러오고 있어요.</p>';
 const {questions}=await call('open',{id:i.id});
 if(stamp!==version)return;
 if(!r){
  if(!drafts.has(i.id)||drafts.get(i.id).answers.length!==questions.length)drafts.set(i.id,{id:i.id,answers:Array(questions.length).fill(null)});
  task=drafts.get(i.id);
 }
 const parts=questions.map((q,j)=>question(q,j,!!r)).join('');
 $('body').innerHTML=r?`<h2 class="review">풀이와 해설</h2>${parts}`:`<form id="attempt">${parts}
 <div class="submit"><p class="fine" id="progress" aria-live="polite"></p><button class="btn full">제출하고 채점하기 ${icon('arrow')}</button></div></form>`;
 if(!r)updateCount();
}
function updateCount(){
 $('progress').textContent=task.answers.filter(Boolean).length+' / '+task.answers.length+'문항 선택 · 제출 후에는 답을 바꿀 수 없어요.';
}

function demoState(){
 const classes=[{id:'sample',name:'예시반'}],items=[];
 const date=days=>new Date(Date.now()+9*3600e3-days*864e5).toISOString().slice(0,10);
 const topic={homework:'독서 실전',test:'주간 레벨테스트',quiz:'문법 복습'};
 for(const [kind,marks] of Object.entries({test:[64,72,68,76,80],homework:[68,76,80,84,88],quiz:[60,80,80,100,100]})){
  marks.forEach((score,j)=>{
   const d=(5-j)*7+({homework:2,test:0,quiz:1})[kind],total=kind==='quiz'?5:25,rank=score===100?1:score>=80?2:3;
   items.push({id:kind+j,kind,title:topic[kind]+' '+(j+1)+'회',class_id:classes[0].id,class_name:classes[0].name,date:date(d),count:total,result:{score,correct:total*score/100,total,rank,participants:6,average:kind==='quiz'?[56.7,66.7,70,73.3,80][j]:[68,72,72,76,78][j],highest:kind==='quiz'?100:Math.max(score,[84,88,92,92,100][j]),submitted_at:date(d)}});
  });
 }
 for(let j=0;j<4;j++){
  const d=date(42+j*7);
  items.push({id:'written'+j,kind:'offline',title:'수업 진단 '+(4-j)+'회',class_id:classes[0].id,class_name:classes[0].name,date:d,count:0,
    result:{score:64-j*2,correct:64-j*2,total:100,rank:4,participants:6,average:66,highest:92,submitted_at:d}});
 }
 items.unshift(...['quiz','homework','test'].map((kind,j)=>({id:'sample'+j,kind,title:['음운의 변동','문장의 짜임','주간 레벨테스트 6회'][j],class_id:classes[0].id,class_name:classes[0].name,date:date(0),count:2,result:null})));
 return {items,classes,feedback:[{body:'이번엔 지문에서 근거를 정확히 찾았어요. 헷갈린 두 선지는 어느 표현에서 뜻이 달라지는지 표시해 보세요.',created_at:date(0)},{body:'모의고사를 풀면서 문학과 독서에 각각 얼마나 시간을 썼는지 적어 보세요.',created_at:date(7)}],xp:19,balance:19,prizes:[{id:'a',name:'간식 교환권',cost:5},{id:'b',name:'문구 세트',cost:10},{id:'c',name:'서점 상품권',cost:20}],claims:[]}
}
const samples={
 quiz:[['‘국물’의 표준 발음은 무엇인가요?',['[국물]','[궁물]','[군물]','[굼물]'],2,'받침 ㄱ이 비음 ㅁ 앞에서 ㅇ으로 바뀌는 비음화가 일어나요.'],['‘신라’를 [실라]로 발음할 때 나타나는 현상은?',['비음화','유음화','구개음화','된소리되기'],2,'ㄴ이 뒤의 ㄹ에 영향을 받아 ㄹ로 바뀌어요.']],
 homework:[['다음 중 홑문장은?',['바람이 분다.','눈이 오고 길이 언다.','하늘이 맑아서 좋다.'],1,'‘바람이 분다’에는 주어와 서술어의 관계가 한 번만 나타나요.'],['‘나는 비가 오기를 기다렸다.’에 포함된 안긴문장의 종류는?',['관형절','부사절','명사절'],3,'‘비가 오기’는 명사형 어미 ‘-기’가 붙은 명사절이에요.']],
 test:[['다음 중 자립 형태소는?',['-었-','나무','-다','을'],2,'‘나무’는 다른 형태소와 결합하지 않고도 독립적으로 쓸 수 있어요.'],['다음 중 합성어는?',['맨손','풋사과','밤낮','덧신'],3,'‘밤’과 ‘낮’은 둘 다 어근이에요. 다른 세 단어는 접두사가 붙은 파생어예요.']]
};
async function call(action,body={}){
 if(!demo)return LearnAPI.call(action,body);
 const i=getItem(body.id);
 if(action==='open')return {questions:i.review||samples[i.kind].map(([prompt,options])=>({prompt,options}))};
 if(action==='submit'&&!i.result){
  i.review=samples[i.kind].map(([prompt,options,answer,explanation],j)=>({prompt,options,answer,explanation,picked:body.answers[j]}));
  const correct=i.review.filter(q=>q.answer===q.picked).length,score=correct*50;
  i.result={score,correct,total:2,rank:[5,3,1][correct],tied:true,participants:6,average:Math.round((300+score)/6),highest:100,submitted_at:new Date().toISOString()};
  data.xp++;data.balance++;
 }
 if(action==='claim'){
  const p=data.prizes.find(p=>p.id===body.id);
  if(p&&data.balance>=p.cost){data.claims.unshift({...p,status:'pending',created_at:new Date().toISOString()});data.balance-=p.cost}
 }
 return data;
}
function problem(err){
 content.innerHTML=`<section class="panel narrow"><h2>불러오지 못했어요</h2><p class="subtitle">${esc(err.message||'잠시 후 다시 시도해 주세요.')}</p><div class="line"><button class="btn" data-click="refresh">다시 시도</button><button class="btn soft" data-click="logout">${demo?'예시 종료':'로그아웃'}</button></div></section>`;
}
async function render(scroll=true){
 const stamp=++version;
 if(!user||!data)return;
 modal.close();
 const [page,arg]=route();
 const item=page==='item'&&getItem(decodeURIComponentSafe(arg));
 const tab=item?(item.result?'scores':group(item)==='pen'?'test':group(item)):({quiz:'test',shop:'me',all:'home',notes:'home'})[page]||page||'home';
 shell(tab);
 if(scroll){window.scrollTo(0,0);$('screen').focus({preventScroll:true})}
 if(item?.result)followScore(item);
 else if(page==='home'||!page){selected=null;followScore(ordered()[0])}
 else if(page!=='scores')selected=null;
 document.title=(demo?'예시 · ':'')+(pages[tab]||'홈')+' · 조한서 국어';
 try{
  if(item)await detail(item,stamp);
  else if(['book','quiz','test','all'].includes(page))content.innerHTML=list(page);
  else if(page==='scores')content.innerHTML=scores();
  else if(page==='me')content.innerHTML=me();
  else if(page==='shop')content.innerHTML=shop();
  else if(page==='notes'&&demo)content.innerHTML=`<div class="narrow"><h1>오답 보관함</h1><p class="subtitle">예시에서 직접 틀린 문제만 모아 보여요.</p>${data.items.filter(i=>i.review?.some(q=>q.answer!==q.picked)).map(taskRow).join('')||empty('notes','저장된 오답이 없어요','과제나 퀴즈를 풀어 보세요.')}</div>`;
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
  if(start)followScore(ordered()[0]);
  await render(start);
  if(!start)flash('최신 기록을 확인했어요.');
 }catch(e){if(user===account)problem(e)}
 finally{loading=false}
}
function change(account){
 version++;
 user=account;data=null;task=null;loading=false;modal.close();tickets.clear();drafts.clear();filter='all';selected=null;scoreGroup=null;series='test';
 content.hidden=!user;$('login').hidden=!!user;content.innerHTML='';$('toast').hidden=true;
 if(!user){
  $('nav').hidden=true;$('actions').innerHTML='<a class="link" href="/">홈페이지 '+icon('arrow')+'</a>';$('brand').href='/';
  if($('studentSessionName'))$('studentSessionName').placeholder='등록한 이름';
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  document.title='학생 로그인 · 조한서 국어';return;
 }
 shell('home');
 refresh(true);
}
function confirmSubmit(label,msg,action,id,submit){
 message(label,`<p>${esc(msg)}</p><p class="fine" role="alert" id="notice"></p>`,`<div class="line buttons"><button class="btn soft" data-click="close">취소</button><button class="btn" data-click="${action}" data-id="${esc(id)}">${submit}</button></div>`);
}
async function transact(action,id){
 if(loading)return;
 const account=user;
 loading=true;
 modal.querySelectorAll('button').forEach(b=>b.disabled=true);
 $('notice').textContent='처리하고 있어요.';
 try{
  if(action==='claim'&&!tickets.has(id))tickets.set(id,crypto.randomUUID());
  const before=lv();
  const result=await call(action,action==='submit'?{id,answers:task.answers}:{id,request_id:tickets.get(id)});
  if(user!==account)return;
  data=dashboard(result);
  if(action==='submit'){drafts.delete(id);task=null;}
  tickets.delete(id);
  await render(action==='submit');
  flash(action==='claim'?'상품을 신청했어요.':lv()>before?'레벨 업! Lv. '+lv()+' 달성':'제출이 완료됐어요.');
 }catch(e){
  if(user!==account)return;
  if($('notice'))$('notice').textContent=e.message||'다시 시도해 주세요.';
  modal.querySelectorAll('button').forEach(b=>b.disabled=false);
 }finally{loading=false}
}
window.addEventListener('hashchange',()=>{filter='all';render()});
window.addEventListener('pageshow',e=>{if(e.persisted&&user&&!demo)refresh()});
document.addEventListener('change',e=>{
 if(e.target.id==='scoreClass'){
  scoreGroup=e.target.value;selected=null;
  const current=ordered().filter(i=>i.class_id===scoreGroup);
  if(scoreGroup==='')series='book';
  else if(!current.some(i=>group(i)===series))series=current.length?group(current[0]):'test';
  render(false).then(()=>$('scoreClass')?.focus({preventScroll:true}));
  return;
 }
 if(!task||e.target.form?.id!=='attempt')return;
 task.answers[Number(e.target.name.slice(6))]=Number(e.target.value);updateCount();
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='attempt')return;
 e.preventDefault();
 if(!task||!task.answers.every(Boolean))return;
 if(loading)return flash('갱신을 마치고 다시 시도해 주세요.');
 confirmSubmit('제출할까요?',demo?'예시 결과만 표시되며 실제로 제출되지 않아요.':'제출한 답은 수정할 수 없어요.','submit',task.id,'제출하기');
});
modal.addEventListener('cancel',e=>{if(loading)e.preventDefault()});
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-click]');
 if(!btn||btn.disabled)return;
 const {click,id}=btn.dataset;
 if(click==='logout')return demo?location.assign('/app'):StudentSession.logout();
 if(click==='close')return modal.close();
 if(click==='refresh')return refresh();
 if(click==='filter'){filter=id;return render(false)}
 if(click==='series'){series=id;selected=null;return render(false)}
 if(click==='select'){selected=id;return render(false)}
 if(click==='feedback')return message('선생님 피드백',data.feedback.map(f=>`<div class="dialog-note"><small>${day(f.created_at)}</small>${esc(f.body)}</div>`).join(''));
 if(click==='choose'){
  if(loading)return flash('갱신을 마치고 다시 시도해 주세요.');
  const p=data.prizes.find(v=>String(v.id)===id);
  return confirmSubmit('상품을 신청할까요?',p.name+' · 상점 '+p.cost+'점이 차감돼요.'+(demo?' 예시에서는 실제로 신청되지 않아요.':''),'claim',id,'신청하기');
 }
 if(click==='claim'||click==='submit')return transact(click,id);
});
if(demo){
 $('login').hidden=true;content.hidden=false;
 user={name:'예시'};data=dashboard(demoState());
 document.body.classList.add('demo');render();
}else{
 $('welcome').innerHTML=land+person(5)+'<div class="kicker">조한서 국어</div><h2>오늘의 공부가<br><span>한눈에 보여요.</span></h2>';
 $('demo').insertAdjacentHTML('beforeend',icon('arrow'));
 StudentSession.mount({required:true,onChange:change});
}
})();
