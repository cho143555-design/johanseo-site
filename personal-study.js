// Course data lives only for the lifetime of the authorized view.
(() => {
 'use strict';
 const esc=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const arrow='<svg aria-hidden="true" viewBox="0 0 20 20" width="18" height="18"><path d="m7 4 6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';
 const num=i=>String(i).padStart(2,'0');
 const status=q=>q.solved?'맞힘':q.attempts?'다시 풀기':'미풀이';
 const wrong=q=>q.attempts&&!q.solved;
 function mount(root,{request}){
  let ended=false,summary,rows=[],sections=[],section='',missed=false,q,pick,packet,nonce,busy=false;
  const body=document.createElement('div');
  body.className='ps-wrap';root.replaceChildren(body);
  const nextAvailable=items=>items.find(r=>!r.attempts)||items.find(wrong)||items[0];
  const back='<button data-ps="list" class="ps-back">'+arrow+' 목차</button>';
  function focusTop(){
   window.scrollTo(0,0);
   body.querySelector('h1')?.focus({preventScroll:true});
  }
  function list(){
   q=packet=nonce=null;
   const count=rows.filter(wrong).length;
   if(!count)missed=false;
   const shown=rows.filter(r=>missed?wrong(r):r.section===section);
   const next=nextAvailable(shown);
   body.innerHTML=`<div class="ps-nav"><a class="ps-back" href="#home">${arrow} 홈</a><a href="#plinko">플링코 ${arrow}</a></div>
    <header class="ps-head">
     <div><small>기본 개념</small><h1 tabindex="-1">${esc(summary.title)}</h1>
     <p>${summary.total}문제 중 <b>${summary.solved}문제</b> 맞혔어요.</p></div>
     ${next?`<button data-ps="continue" class="btn">${missed?'오답 풀기':shown.every(r=>r.solved)?'다시 연습하기':shown.some(r=>r.attempts)?'이어서 풀기':'첫 문제 풀기'} ${arrow}</button>`:''}
     <progress aria-label="맞힌 문제" max="${summary.total}" value="${summary.solved}"></progress>
    </header>
    <div class="ps-sections" role="group" aria-label="영역 선택">
     ${sections.map((s,i)=>`<button data-ps="section" data-i="${i}" aria-pressed="${!missed&&section===s}">${esc(s)}</button>`).join('')}
    </div>
    <div class="ps-status"><h2>${missed?'오답 복습':esc(section)} <span>${shown.filter(r=>r.solved).length} / ${shown.length}</span></h2>
     <button data-ps="wrong" aria-pressed="${missed}" ${count?'':'disabled'}>${missed?'목차 보기':'오답 '+count+'개'}</button>
    </div>
    <div class="panel ps-cards">${shown.map(r=>`<button data-ps="open" data-id="${r.id}">
     <span>${num(r.number)}</span><strong>${esc(r.concept)}</strong><small class="${r.solved?'ps-ok':wrong(r)?'ps-miss':''}">${status(r)}</small>${arrow}</button>`).join('')}</div>`;
   focusTop();
  }
  function open(row){
   q=row;packet=pick=nonce=null;section=q.section;
   body.innerHTML=`<div class="ps-nav">${back}<span>${esc(q.section)} · ${num(q.number)} / ${rows.length}</span></div>
   <article class="panel ps-sheet">
    <div class="ps-note"><small>개념 ${num(q.number)}</small><h1 tabindex="-1">${esc(q.concept)}</h1><p>${esc(q.lesson)}</p></div>
    <h2 id="ps-prompt">${esc(q.question)}</h2>
    ${q.passage?`<p class="ps-passage">${esc(q.passage)}</p>`:''}
    <div class="ps-choices" role="group" aria-labelledby="ps-prompt">
     ${q.choices.map((s,i)=>`<button type="button" data-pick="${i}" aria-pressed="false"><span>${i+1}</span><b>${esc(s)}</b></button>`).join('')}
    </div>
    <div class="ps-bottom">
     <p class="ps-error" role="alert"></p>
     <button class="btn" data-ps="check" disabled>정답 확인</button>
     <small>${q.solved?'이미 보상을 받은 문제예요.':'처음 맞히면 플링코 공 '+summary.balls+'개'}</small>
    </div>
   </article>`;
   focusTop();
  }
  function showResult(){
   const {correct,answer,explanation,balls}=packet;
   for(const node of body.querySelectorAll('[data-pick]')){
    const i=Number(node.dataset.pick);
    node.disabled=true;
    if(i===answer||i===pick){
     node.classList.add(i===answer?'right':'wrong');
     const tag=document.createElement('em');
     tag.textContent=i===answer?'정답':'내 답';node.append(tag);
    }
   }
   const bottom=body.querySelector('.ps-bottom');
   bottom.innerHTML=`<section class="ps-result ${correct?'right':'wrong'}" role="status" tabindex="-1">
     <strong>${correct?'정답이에요!':'정답은 '+(answer+1)+'번이에요.'}</strong>
     ${balls?`<div class="ps-earned">공 +${balls}개 <a href="#plinko">플링코 ${arrow}</a></div>`:''}
     <p>${esc(explanation)}</p>
    </section>
    <div class="ps-row"><button class="btn ps-alt" data-ps="${correct?'list':'retry'}">${correct?'목차':'다시 풀기'}</button>
    <button class="btn" data-ps="next">${nextQuestion()?'다음 문제':'학습 마치기'} ${arrow}</button></div>`;
   const box=bottom.querySelector('.ps-result');
   box.focus({preventScroll:true});
   bottom.scrollIntoView({block:'end'});
  }
  function nextQuestion(){
   const tail=rows.slice(rows.indexOf(q)+1);
   if(missed)return tail.find(wrong)||rows.find(r=>r!==q&&wrong(r));
   return tail.find(r=>!r.solved)||rows.find(r=>r!==q&&!r.solved)||tail[0];
  }
  async function check(){
   if(!q||pick==null||packet||busy)return;
   const button=body.querySelector('[data-ps="check"]');
   busy=true;button.disabled=true;button.textContent='채점 중…';
   for(const node of body.querySelectorAll('[data-pick]'))node.disabled=true;
   try{
    nonce??=crypto.randomUUID();
    const result=await request('personal_answer',{id:q.id,pick,request_id:nonce});
    if(ended||!result)return;
    packet=result;summary=result.personal;
    q.attempts=result.attempts;q.last_pick=pick;q.solved=result.solved;
    showResult();
   }catch(err){
    if(ended)return;
    body.querySelector('.ps-error').textContent=err.message||'연결을 확인해 주세요.';
    button.disabled=false;button.textContent='다시 확인';
   }finally{busy=false}
  }
  async function load(){
   busy=true;body.innerHTML='<p class="panel" role="status">학습 기록을 불러오고 있어요.</p>';
   try{
    const r=await request('personal_list',{});
    if(ended||!r)return;
    summary=r.personal;rows=r.questions;sections=[...new Set(rows.map(r=>r.section))];
    // New cards can be appended to earlier sections. Only the visible order
    // changes, never the IDs used for submission, review and first rewards.
    rows=sections.flatMap(s=>rows.filter(q=>q.section===s));
    rows.forEach((q,i)=>q.number=i+1);
    section=nextAvailable(rows)?.section||'';
    list();
   }catch(e){
    if(!ended)body.innerHTML=`<div class="panel"><p role="alert">${esc(e.message)}</p><div class="ps-nav"><a href="#home">홈으로</a><button data-ps="reload">다시 시도</button></div></div>`;
   }finally{busy=false}
  }
  body.onclick=event=>{
   const b=event.target.closest('button');
   if(!b||b.disabled||busy||ended)return;
   const {ps,id,i}=b.dataset;
   if(b.hasAttribute('data-pick')){
    pick=Number(b.dataset.pick);
    body.querySelectorAll('[data-pick]').forEach(n=>n.setAttribute('aria-pressed',String(n===b)));
    body.querySelector('[data-ps="check"]').disabled=false;
   }else if(ps==='check')check();
   else if(ps==='list')list();
   else if(ps==='reload')load();
   else if(ps==='section'){section=sections[i];missed=false;list()}
   else if(ps==='wrong'){missed=!missed;list()}
   else if(ps==='open')open(rows.find(r=>r.id===Number(id)));
   else if(ps==='continue')open(nextAvailable(rows.filter(r=>missed?wrong(r):r.section===section)));
   else if(ps==='retry')open(q);
   else if(ps==='next'){const next=nextQuestion();if(next)open(next);else list()}
  };
  load();
  return ()=>{ended=true;body.onclick=null;body.replaceChildren();body.remove();rows=[];sections=[];summary=q=packet=null};
 }
 window.PersonalStudy=Object.freeze({mount});
})();
