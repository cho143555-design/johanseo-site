(() => {
  'use strict';
  const root = document.getElementById('admin-personal');
  if (!root) return;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
  const kst = new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', dateStyle:'medium', timeStyle:'short'});
  const pick = i => ['①','②','③','④'][i] || '—';
  const tags = {all:'전체', correct:'맞힘', wrong:'오답', blank:'미풀이'};
  const status = q => !q.attempts ? 'blank' : q.solved ? 'correct' : 'wrong';
  let ready = false, generation = 0, report = null, section = '', filter = 'all';

  function clear() {
    generation++;
    report = null;
    section = '';
    filter = 'all';
    root.removeAttribute('aria-busy');
    root.replaceChildren();
  }
  const active = () => ready && !root.hidden && location.hash === '#admin-personal';
  const reload = text => '<button type="button" class="admin-action" data-personal-reload>'+text+'</button>';

  async function load() {
    if (!active()) return;
    const ticket = ++generation;
    report = null;
    root.setAttribute('aria-busy','true');
    root.innerHTML = '<p class="pr-note" role="status">학습 기록을 불러오고 있어요.</p>';
    try {
      const next = await window.adminRPC('learn_manage', {p_action:'personal_review', p_data:{}});
      if (ticket !== generation || !active()) return;
      if (!Array.isArray(next?.questions)) throw new Error();
      report = next;
      render();
    } catch {
      if (ticket !== generation || !active()) return;
      report = null;
      root.innerHTML = '<p class="pr-note" role="alert">기록을 불러오지 못했어요. '+reload('다시 시도')+'</p>';
    } finally {
      if (ticket === generation) root.removeAttribute('aria-busy');
    }
  }

  function render() {
    const {name, title, questions, level, xp, pinball_balls} = report;
    const topics = [...new Set(questions.map(q => q.section))];
    report.questions = topics.flatMap(t => questions.filter(q => q.section === t));
    report.questions.forEach((q,i) => q.number = i+1);
    if (!topics.includes(section)) section = '';
    const done = questions.filter(q => q.attempts).length;
    const correct = questions.filter(q => q.solved).length;
    root.innerHTML = `
      <div class="pr-heading">
        <h2>${esc(title)}</h2>${reload('새로고침')}
      </div>
      <div class="pr-card">
        <div class="pr-info">
          <strong>${esc(name)} <small>Lv. ${esc(level)}</small></strong>
          <span>누적 ${Number(xp).toLocaleString('ko-KR')}P · 공 ${Number(pinball_balls).toLocaleString('ko-KR')}개</span>
        </div>
        <div class="pr-info">
          <span>총 ${questions.length}문항 중 <b>${done}문항 풀이</b></span>
          <span>맞힘 ${correct} · 오답 ${done-correct}</span>
        </div>
        <progress aria-label="풀이 진행률" value="${done}" max="${questions.length || 1}"></progress>
      </div>
      <div class="pr-filters">
        <select aria-label="영역 선택">
          <option value="">전체 영역</option>
          ${topics.map(s => `<option value="${esc(s)}"${s===section?' selected':''}>${esc(s)}</option>`).join('')}
        </select>
        <div class="pr-status" role="group" aria-label="풀이 상태">
          ${Object.entries(tags).map(([key,label]) =>
            `<button type="button" data-personal-filter="${key}">${label} <span></span></button>`).join('')}
        </div>
      </div>
      <div class="pr-list"></div>`;
    renderRows();
  }

  function renderRows() {
    const group = report.questions.filter(q => !section || q.section === section);
    root.querySelectorAll('[data-personal-filter]').forEach(btn => {
      const key = btn.dataset.personalFilter;
      btn.setAttribute('aria-pressed', String(filter === key));
      btn.querySelector('span').textContent = key === 'all' ? group.length : group.filter(q => status(q) === key).length;
    });
    const rows = group.filter(q => filter === 'all' || status(q) === filter);
    root.querySelector('.pr-list').innerHTML = rows.map(row).join('') ||
      '<p class="pr-note" role="status">선택한 조건에 맞는 문항이 없어요.</p>';
  }

  function row(q) {
    const state = status(q);
    const label = q.solved && q.first_pick !== q.answer ? '복습 완료' : tags[state];
    const choices = q.choices.map((choice,i) => {
      const correct = i===q.answer, last = i===q.last_pick;
      const tag = correct ? '정답' : last ? '최근 선택' : '';
      const style = correct ? 'pr-key' : last ? 'pr-miss' : '';
      return `<li class="${style}"><b>${pick(i)}</b><span>${esc(choice)}</span>
        ${tag?`<strong>${tag}</strong>`:''}</li>`;
    }).join('');
    return `<details data-result="${state}">
      <summary>
        <span class="pr-id">${esc(q.number)}</span>
        <span class="pr-topic"><small>${esc(q.section)}</small><strong>${esc(q.concept)}</strong></span>
        <span class="pr-result">${label}</span>
        <span class="pr-response">최근 ${pick(q.last_pick)} · 정답 ${pick(q.answer)}</span>
      </summary>
      <div class="pr-body">
        <div class="pr-history">
          <span>첫 선택 <b>${pick(q.first_pick)}</b></span>
          <span>최근 선택 <b>${pick(q.last_pick)}</b></span>
          <span>정답 <b>${pick(q.answer)}</b></span>
          <span>시도 <b>${esc(q.attempts)}회</b></span>
          ${q.updated_at?`<time datetime="${esc(q.updated_at)}">${kst.format(new Date(q.updated_at))}</time>`:''}
        </div>
        ${q.lesson?`<p class="pr-lesson">${esc(q.lesson)}</p>`:''}
        <h3>${esc(q.question)}</h3>
        ${q.passage?`<p class="pr-passage">${esc(q.passage)}</p>`:''}
        <ol>${choices}</ol>
        <p class="pr-explanation"><strong>해설</strong> ${esc(q.explanation)}</p>
      </div>
    </details>`;
  }

  root.addEventListener('click', e => {
    if (!active()) return;
    if (e.target.closest('[data-personal-reload]')) return load();
    const btn = e.target.closest('[data-personal-filter]');
    if (btn && report) {
      filter = btn.dataset.personalFilter;
      renderRows();
    }
  });
  root.addEventListener('change', e => {
    if (active() && report && e.target.matches('.pr-filters select')) {
      section = e.target.value;
      renderRows();
    }
  });
  function sync() {
    if (!active()) clear();
    else if (!report && !root.hasAttribute('aria-busy')) load();
  }
  document.addEventListener('admin:ready', () => { ready = true; sync(); });
  document.addEventListener('admin:page', sync);
  document.addEventListener('admin:signout', () => { ready = false; clear(); });
  window.addEventListener('pagehide', clear);
  window.addEventListener('pageshow', e => { if (e.persisted) sync(); });
})();
