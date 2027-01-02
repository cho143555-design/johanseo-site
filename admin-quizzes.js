(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const panel = $('admin-quizzes'), results = $('quizResults'), status = $('quizStatus');
  const search = $('quizSearch'), classFilter = $('quizClass'), order = $('quizOrder');
  const refresh = $('quizRefresh'), model = window.QuizModel;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Asia/Seoul', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
  });
  const stamp = value => value ? date.format(new Date(value)).replaceAll('-', '.') : '';
  const recent = value => {
    if (!value) return '—';
    const full = stamp(value);
    const sameYear = full.slice(0,4) === stamp(new Date()).slice(0,4);
    return `<time datetime="${esc(value)}" title="${esc(full)}">${sameYear ? full.slice(5) : full.slice(2,10)}</time>`;
  };
  const accuracy = s => model.rate(s.first_correct, s.known) + (s.known < s.attempted ? '*' : '');
  const accuracyText = s => s.known ? `${s.first_correct}/${s.known} · ${accuracy(s)}` : s.attempted ? '기록 없음' : '—';
  const wrong = s => s.wrong ? `<b class="q-miss">${s.wrong}</b>` : s.attempted ? '0' : '—';
  const bar = s => `<progress value="${s.attempted}" max="${s.total || 1}" aria-label="진도 ${model.rate(s.attempted,s.total)}"></progress>`;
  const core = new Map([['literature','문학 개념어'],['spelling','한글 맞춤법'],['idiom','사자성어'],['sound','음운 변동']]);
  const extra = s => s.subjects.filter(c => !core.has(c.kind));
  let students = [], selected = '', kind = '', targetName = null, ready = false, entered = false, serial = 0;

  function cell(title, body, className = '') {
    return `<span class="q-cell ${className}"><span class="q-label">${esc(title)}</span><span>${body}</span></span>`;
  }
  function courseCell(c, label) {
    if (!c) return cell(label,'—','q-course q-unused');
    return cell(label,`<strong>${c.attempted}</strong><small> / ${c.total}</small>${bar(c)}`,
      `q-course ${c.attempted ? '' : 'q-unused'}`);
  }
  function overview(s, hasExtra) {
    const open = s.id === selected;
    const courses = [...core].map(([id,label]) => courseCell(s.subjects.find(c => c.kind === id),label)).join('');
    const other = extra(s);
    const combined = other.length && other.reduce((sum,c)=>({
      total:sum.total+c.total, attempted:sum.attempted+c.attempted
    }),{total:0,attempted:0});
    return `<div class="q-person${open?' q-open':''}">
      <button type="button" class="q-row" data-student="${esc(s.id)}" aria-expanded="${open}"${open?' aria-controls="quizDetail"':''}>
        <span class="q-name"><strong>${esc(s.name)}</strong>${s.classes.length?`<small>${esc(s.classes.join(' · '))}</small>`:''}</span>
        ${cell('누적 풀이',`<strong>${s.attempted}</strong><small> / ${s.total}</small>`,'q-total')}
        ${courses}${hasExtra ? courseCell(combined,'추가 퀴즈') : ''}
        ${cell('첫 정답률',accuracy(s),'q-acc')}
        ${cell('남은 오답',wrong(s),'q-wrong')}
        ${cell('최근 학습',recent(s.last_at),'q-date')}
        <span aria-hidden="true" class="q-arrow"></span>
      </button>
      ${open ? `<div id="quizDetail">${detail(s)}</div>`:''}
    </div>`;
  }
  function unit(c,u) {
    const numbers = list => list.map(n => esc(n)+'번').join(', ');
    const missed = u.wrong_nos.length ? `<b class="q-miss">남은 오답 ${numbers(u.wrong_nos)}</b>` : '';
    const before = u.initial_wrong_nos.length && u.initial_wrong_nos.join() !== u.wrong_nos.join()
      ? `<span>첫 오답 ${numbers(u.initial_wrong_nos)}</span>` : '';
    const info = [missed,before,u.recovered ? `<span>다시 맞힌 문항 ${u.recovered}개</span>`:'',
      u.retries ? `<span>${c.kind==='literature'?'오답 복습':'재풀이'} ${u.retries}회</span>`:'',
      u.bookmark_reviews?`<span>북마크 복습 ${u.bookmark_reviews}회</span>`:''].filter(Boolean).join('');
    return `<div class="q-unit${u.attempted?'':' q-empty'}">
      <span class="q-topic">${esc(u.title)}</span>
      <span>${u.attempted} / ${u.total}문항</span>
      <span>${u.attempted?'첫 정답률 '+accuracyText(u):'미풀이'}</span>
      <span>${stamp(u.last_at)}</span>
      ${info?`<div class="q-errors">${info}</div>`:''}
    </div>`;
  }
  function chapters(c) {
    return c.groups.map(g => {
      const list = g.units.map(u=>unit(c,u)).join('');
      if (c.kind !== 'literature') return list;
      return `<details class="q-chapter"${g.wrong?' open':''}>
        <summary><span>${esc(g.title)}</span><span>${g.attempted} / ${g.total}문항</span>
          <span>${g.attempted?'첫 정답률 '+accuracy(g):'미풀이'}</span>
          <span>${g.wrong ? `오답 ${wrong(g)}개` : g.attempted?'오답 없음':''}</span>
        </summary>${list}</details>`;
    }).join('');
  }
  function detail(s) {
    const active = s.subjects.find(x=>x.kind===kind) || s.subjects.find(x=>x.wrong) ||
      s.subjects.find(x=>x.attempted) || s.subjects[0];
    const history = s.archive.length ? `<details class="q-archive"><summary>종료된 퀴즈 기록 ${s.archive.length}건 · 진도에서 제외</summary>
      ${s.archive.map(r=>`<p>${esc(r.title)} · 첫 정답 ${+r.correct}/${+r.total} · ${stamp(r.last_at)}</p>`).join('')}</details>` : '';
    if (!active) return history || '배정된 퀴즈가 없어요.';
    return `<div class="q-summary">
        <strong>${esc(s.name)} · 전체 진도 ${model.rate(s.attempted,s.total)}</strong>
        <span>첫 정답 ${accuracyText(s)}</span><span>다시 맞힌 문항 ${s.recovered}개</span>
        ${s.last_at?`<span>최근 학습 ${stamp(s.last_at)}</span>`:''}
      </div>
      ${s.known<s.attempted?`<p class="q-legacy">* 첫 답이 남아 있지 않은 ${s.attempted-s.known}문항은 첫 정답률에서 제외했어요. 재풀이 횟수도 기록이 시작된 시점부터 표시해요.</p>`:''}
      <div class="q-tabs" role="group" aria-label="퀴즈 종류">
        ${s.subjects.map(c=>`<button type="button" data-kind="${esc(c.kind)}" aria-pressed="${c===active}">
          ${esc(c.title)} <b>${c.attempted}/${c.total}</b>${c.wrong?`<span class="q-flag">오답 ${c.wrong}</span>`:''}</button>`).join('')}
      </div>
      <div class="q-subhead"><strong>${esc(active.title)} · ${model.rate(active.attempted,active.total)}</strong>
        <span>첫 정답률 ${accuracyText(active)}</span><span>남은 오답 ${active.wrong}개</span>
        <span>다시 맞힌 문항 ${active.recovered}개</span>
        ${active.last_at?`<span>최근 ${stamp(active.last_at)}</span>`:''}
      </div>
      <div class="q-units">${chapters(active)}</div>
      ${history}
      <button class="admin-action q-close" type="button" data-close>상세 접기</button>`;
  }
  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const rows = students.filter(s => s.name.toLocaleLowerCase().includes(query) &&
      (!classFilter.value || s.classes.includes(classFilter.value)));
    rows.sort((a,b) => {
      const by = order.value;
      const diff = by === 'latest' ? (b.last_at||'').localeCompare(a.last_at||'') :
        by === 'name' ? 0 : b[by]-a[by];
      return diff || a.name.localeCompare(b.name, 'ko');
    });
    const active = rows.filter(s=>s.attempted).length;
    status.textContent = rows.length ? `수업 중 ${rows.length}명  ·  풀이 기록 ${active}명  ·  미시작 ${rows.length-active}명`
      : students.length?'조건에 맞는 학생이 없어요.':'수업 중인 학생이 없어요.';
    $('quizNote').hidden = !rows.length;
    const more = rows.some(s => extra(s).length);
    const heads = ['학생','누적 풀이',...core.values(),...(more?['추가 퀴즈']:[]),'첫 정답률','남은 오답','최근 학습'];
    results.classList.toggle('q-extra',more);
    results.innerHTML = rows.length ? `<div class="q-row q-head" aria-hidden="true">${heads.map(t=>`<span>${t}</span>`).join('')}</div>`+
      rows.map(s=>overview(s,more)).join('') : '';
  }
  function clear() {
    serial++;
    students = [];
    selected = kind = search.value = status.textContent = '';
    targetName = null;
    classFilter.replaceChildren(new Option('전체 반',''));
    order.selectedIndex = 0;
    refresh.disabled = false;
    results.replaceChildren();
    $('quizNote').hidden = true;
    results.removeAttribute('aria-busy');
  }
  async function load() {
    if (!ready || panel.hidden) return;
    const revision = ++serial;
    refresh.disabled = true;
    results.setAttribute('aria-busy','true');
    status.textContent = '퀴즈 기록을 불러오는 중…';
    try {
      const payload = await window.adminRPC('learn_manage',{p_action:'quiz_progress',p_data:{}});
      if (revision !== serial || !ready) return;
      students = model.build(payload);
      const names = [...new Set(students.flatMap(s=>s.classes))].sort((a,b)=>a.localeCompare(b,'ko'));
      const prior = classFilter.value;
      classFilter.replaceChildren(new Option('전체 반',''),...names.map(n=>new Option(n,n)));
      if (names.includes(prior)) classFilter.value = prior;
      if (targetName !== null) {
        classFilter.value = '';
        search.value = targetName;
        const match = students.filter(s=>s.name===targetName);
        selected = match.length===1 ? match[0].id : '';
        kind = '';
        targetName = null;
      }
      render();
    } catch (_) {
      if (revision !== serial) return;
      clear();
      status.textContent = '퀴즈 기록을 불러오지 못했어요. 새로고침을 눌러 다시 시도해 주세요.';
    } finally {
      if (revision === serial) {
        refresh.disabled = false;
        results.removeAttribute('aria-busy');
      }
    }
  }
  results.addEventListener('click', event=>{
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-kind')) {
      const s = students.find(x=>x.id===selected);
      if (!s) return;
      kind = button.dataset.kind;
      $('quizDetail').innerHTML = detail(s);
      [...results.querySelectorAll('[data-kind]')].find(el=>el.dataset.kind===kind)?.focus({preventScroll:true});
      return;
    }
    const id = button.dataset.student || selected;
    const closing = selected===id;
    selected = closing?'':id;
    kind = '';
    render();
    const anchor = [...results.querySelectorAll('[data-student]')].find(el=>el.dataset.student===id);
    anchor?.focus({preventScroll:true});
    if (!closing || button.hasAttribute('data-close')) anchor?.scrollIntoView({block:'start'});
  });
  const filter = () => { if (students.length) { selected = kind = ''; render(); } };
  search.addEventListener('input',filter);
  classFilter.addEventListener('change',filter);
  order.addEventListener('change',filter);
  refresh.addEventListener('click',load);
  $('studyQuizLink').addEventListener('click',()=>{targetName=$('studyStudent').value;});
  // Other admin extensions also refresh the navigation on startup.
  function sync() {
    if (!ready || panel.hidden) { entered=false; return; }
    if (entered) return;
    entered = true;
    load();
  }
  document.addEventListener('admin:page',sync);
  document.addEventListener('admin:ready',()=>{ready=true;sync();});
  document.addEventListener('admin:signout',()=>{ ready=entered=false;clear(); });
  window.addEventListener('pagehide',()=>{entered=false;clear();});
  window.addEventListener('pageshow',e=>{if(e.persisted) sync();});
})();
