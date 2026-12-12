/* Read-only period dashboard. Existing Supabase session and policies are reused. */
(function () {
  'use strict';
  const M = window.AdminStudyModel;
  const el = id => document.getElementById(id);
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = value => Number(value || 0).toLocaleString('ko-KR');
  const dateText = date => `${Number(date.slice(5,7))}.${Number(date.slice(8,10))}`;
  const weekdays = ['월','화','수','목','금','토','일'];
  const weekdayIndex = date => (new Date(`${date}T12:00:00+09:00`).getUTCDay() + 6) % 7;
  const weekday = date => weekdays[weekdayIndex(date)];
  const timeText = value => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul', hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
  let db, catalog = [], initialized = false, generation = 0, report, historyFilter = 'all', historyLimit = 30;

  async function allRows(table, columns, filter) {
    return M.readAll(() => {
      let q = db.from(table).select(columns,{count:'exact'});
      if (filter) q = filter(q);
      return q.order('created_at').order('id');
    });
  }

  async function assignments(client, name) {
    const [sets, targets, attempts] = await Promise.all([
      M.readAll(()=>client.from('problem_sets').select('*',{count:'exact'}).order('created_at',{ascending:false}).order('set_code')),
      M.readAll(()=>{
        let q=client.from('assignment_targets').select('set_code,student_name',{count:'exact'});
        if (name) q=q.eq('student_name', name);
        return q.order('set_code').order('student_name');
      }),
      M.readAll(()=>{
        let q=client.from('submissions').select('set_code,student_name,created_at,label,score,total',{count:'exact'});
        if (name) q=q.eq('student_name',name);
        return q.order('created_at').order('id');
      })
    ]);
    return { sets, rows:M.assignmentRows(sets,targets,attempts,name) };
  }

  function setStatus(text, error) {
    el('studyStatus').textContent = text;
    el('studyStatus').classList.toggle('error', !!error);
  }

  function setPreset(preset) {
    const dates = M.period(preset);
    el('studyStart').value = dates.start;
    el('studyEnd').value = dates.end;
    document.querySelectorAll('[data-period]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.period === preset)));
  }

  function clearReport() {
    generation++;
    report = null;
    el('studyResults').innerHTML = '';
    el('studyResults').removeAttribute('aria-busy');
    el('studyLoad').disabled = false;
    el('studyLoad').textContent = '조회';
  }

  async function load() {
    clearReport();
    const ticket = generation;
    const name = el('studyStudent').value;
    if (!name) { setStatus('학생을 선택하면 기간별 학습 기록을 볼 수 있어요.'); return; }
    const start = el('studyStart').value, end = el('studyEnd').value;
    let bounds;
    try { bounds = M.bounds(start,end); }
    catch (error) { setStatus(error.message,true); return; }
    el('studyLoad').disabled = true;
    el('studyLoad').textContent = '불러오는 중';
    el('studyResults').setAttribute('aria-busy','true');
    setStatus(`${name}의 ${dateText(start)}–${dateText(end)} 기록을 불러오고 있어요.`);
    const filter = q => q.eq('student_name',name).gte('created_at',bounds.startISO).lt('created_at',bounds.endISO);
    const results = await Promise.allSettled([
      allRows('submissions','id,student_name,label,set_code,score,total,wrong_questions,wrong_detail,part_times,reasoning,created_at',filter),
      allRows('questions','id,student_name,label,question,answered,created_at',filter),
      allRows('review_notes','id,student_name,source_label,material,chapter,section,question_no,note,resolved,created_at',filter),
      assignments(db, name)
    ]);
    if (ticket !== generation) return;
    el('studyLoad').disabled = false;
    el('studyLoad').textContent = '조회';
    el('studyResults').removeAttribute('aria-busy');
    if (results[0].status !== 'fulfilled') {
      setStatus('학습 기록을 불러오지 못했어요. 연결 상태를 확인한 뒤 다시 조회해 주세요.',true);
      return;
    }
    report = {name,start,end,summary:M.summarize(results[0].value,start,end),questions:results[1],notes:results[2],assigned:results[3]};
    historyFilter = 'all'; historyLimit = 30;

    render();
    const partial = results.slice(1).some(r => r.status === 'rejected');
    setStatus(partial ? '채점 기록을 불러왔어요. 불러오지 못한 보조 항목은 아래에 따로 표시했어요.' : `조회 완료 · 채점 ${num(report.summary.rows.length)}회 · 방금 조회한 기록 기준`);
  }

  function metric(title,value,unit,detail,accent) {
    return `<div class="study-metric${accent?' accent':''}"><dt>${title}</dt><dd>${value}<small>${unit}</small></dd><p>${detail}</p></div>`;
  }

  function schedule() {
    const {assigned,start,end}=report;
    if (assigned.status !== 'fulfilled') return null;
    return assigned.value.rows.filter(row=>row.date >= start && row.date <= end);
  }

  function taskLine(task) {
    const {set,status,submission,remaining}=task;
    const date=set.due_at ? dateText(task.date)+' '+timeText(set.due_at)+' 마감' : dateText(task.date)+' 등록 · 기한 없음';
    return `<div class="task-line"><span class="task-state ${submission?'done':status==='기한 지남'?'over':''}">${status}${submission&&remaining>0?` · 오답 ${remaining}개`:''}</span><span>${escape(set.title)}</span><small>${date}</small></div>`;
  }

  function assignedList() {
    const rows=schedule();
    if (!rows) return '<p class="study-empty">배정 내역을 불러오지 못했습니다. 다시 조회해 주세요.</p>';
    const done=rows.filter(r=>r.submission).length, check=rows.filter(r=>r.candidate).length;
    return `<section class="study-tasks"><div class="study-section-title"><h3>배정 과제</h3><p>${rows.length?'제출 '+done+' / '+rows.length:'이 기간에 배정된 과제가 없습니다.'}</p></div>${rows.length?`<details ${done===rows.length?'':'open'}><summary>미제출 ${rows.length-done-check}건${check?` · 확인 필요 ${check}건`:''} · 전체 보기</summary>${rows.map(taskLine).join('')}</details><p class="study-muted">마감일 기준이며 기한이 없으면 등록일 기준입니다. 과제 코드로 제출을 확인합니다. 같은 범위를 교재에서 직접 채점한 기록은 따로 표시합니다.</p>`:''}</section>`;
  }

  function renderCalendar(summary) {
    const today=M.kstDate(new Date()), rows=schedule()||[];
    const days=summary.daily;
    const selected=days.find(d=>d.date===today) || days.slice().reverse().find(d=>d.rows.length) || days[0];
    const cells=days.map(d=>{
      const count=rows.filter(r=>r.date===d.date).length;
      const label=[d.date,weekday(d.date)+'요일','일반 '+d.total+'문항','재풀이 '+d.retryCount+'회',count?'배정 '+count+'건':''].filter(Boolean).join(' · ');
      return `<button type="button" class="study-slot" style="grid-column:${weekdayIndex(d.date)+1}" aria-pressed="${d===selected}" aria-label="${label}" aria-controls="studyDayDetail" data-date="${d.date}"><time datetime="${d.date}">${dateText(d.date)}</time><strong>${d.total?num(d.total):d.retryCount?'재풀이':'—'}</strong>${count?`<small>배정 ${count}</small>`:''}</button>`;
    }).join('');
    return `<div class="study-calendar" id="studyWeek" role="group" aria-label="날짜별 채점과 배정">${weekdays.map(d=>`<span class="week-head">${d}</span>`).join('')}${cells}</div><div id="studyDayDetail" aria-live="polite"></div>`;
  }

  function selectDay(date) {
    const day=report.summary.daily.find(d=>d.date===date);
    if (!day) return;
    el('studyWeek').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.date===date)));
    const tasks=(schedule()||[]).filter(r=>r.date===date);
    el('studyDayDetail').innerHTML=`<strong>${dateText(date)} (${weekday(date)})</strong> · 일반 ${day.total}문항 · 재풀이 ${day.retryCount}회
      ${tasks.map(taskLine).join('')}
      ${day.rows.map(r=>`<details><summary>${timeText(r.created_at)} · ${escape(r.label||r.set_code)} · ${num(r.score)}/${num(r.total)}</summary>${renderAttempt(r,M.isRetry(r)?'재풀이':'일반 풀이')}</details>`).join('')}
      ${day.rows.length?'':'<p class="study-muted">채점 기록이 없습니다.</p>'}`;
  }
  function answerText(value) {
    return /^[1-5]$/.test(String(value)) ? ['①','②','③','④','⑤'][Number(value)-1] : escape(value == null?'기록 없음':value);
  }

  function reasoningDetails(row) {
    const items=row.reasoning?.items;
    if (!Array.isArray(items) || !items.length) return '';
    const reasoning=items.map(item=>{
      const lines=[['처음 근거',item.first_reason],['직전 근거',item.previous_reason!==item.first_reason?item.previous_reason:null],['잘못 생각한 점',item.mistake],[M.isRetry(row)?'바꾼 근거':'고른 근거',item.reason]];
      const text=lines.filter(([,value])=>value).map(([name,value])=>`<p><b>${name}</b> ${escape(value)}</p>`).join('');
      return `<div class="attempt-reason"><strong>${escape(item.n)}번 · ${answerText(item.p)} 선택</strong>${text}</div>`;
    }).join('');
    return `<details class="attempt-reason-list"><summary>풀이 근거 ${items.length}개</summary>${reasoning}</details>`;
  }

  function renderAttempt(row, label) {
    const detail = Array.isArray(row.wrong_detail) ? row.wrong_detail : [];
    const numbers = Array.isArray(row.wrong_questions) ? row.wrong_questions : detail.map(d=>d.n);
    const questions = [...new Set(numbers)];
    const total = row.total, score = row.score;
    const gradeKnown = Number.isFinite(total) && Number.isFinite(score) && total>=0 && score>=0 && score<=total;
    const emptyText = !gradeKnown?'채점 정보가 없어 오답 여부를 확인할 수 없어요.':total===0?'채점된 문항이 없어요.':score===total?'틀린 문제 없음':'틀린 문제 번호가 저장되어 있지 않아요.';
    return `<article class="homework-attempt"><div class="homework-attempt-heading"><strong>${label}</strong><span>${dateText(M.kstDate(row.created_at))} ${timeText(row.created_at)} · ${gradeKnown?`${num(score)}/${num(total)} 정답`:'채점 정보 없음'}</span></div>${questions.length?`<table class="homework-answers"><caption class="study-sr-only">${label} 오답 상세</caption><thead><tr><th scope="col">틀린 문제</th><th scope="col">고른 답</th><th scope="col">정답</th></tr></thead><tbody>${questions.map(n=>{const d=detail.find(item=>String(item.n)===String(n));return `<tr><th scope="row">${escape(n)}번</th><td class="homework-picked">${answerText(d?.p)}</td><td>${answerText(d?.a)}</td></tr>`;}).join('')}</tbody></table>`:`<p class="homework-no-wrong">${emptyText}</p>`}${reasoningDetails(row)}</article>`;
  }

  function renderHomework(summary) {
    const sections = M.homeworkOverview(summary.groups,catalog);
    if (!sections.length) return '<p class="study-empty">이 기간에 채점한 숙제가 없어요. 날짜를 바꿔서 확인해 보세요.</p>';
    return `<div class="homework-sections">${sections.map(section=>`<section class="homework-section"><div class="homework-section-heading"><p>${escape(section.material)}</p><h3>${escape(section.chapter || '세트별 기록')} <small>${section.sets.length}세트</small></h3></div><div class="homework-table-head" aria-hidden="true"><span>세트</span><span>처음 오답</span><span>이후 풀이</span><span></span></div>${section.sets.map(set=>{
      const firstIndex = set.first ? set.attempts.indexOf(set.first) : -1;
      const earlier = firstIndex>0 ? set.attempts.slice(0,firstIndex) : [];
      const later = set.first ? set.attempts.slice(firstIndex+1) : set.attempts;
      const latestCount = set.latestWrongCount;
      const afterLabel = !set.first ? '재풀이만 있음' : !later.length ? '—' : `${M.isRetry(set.latest)?'재풀이 후':'최근'} ${latestCount == null?'정보 없음':`${num(latestCount)}개`}`;
      const earlierHtml = earlier.length ? `<details class="homework-later"><summary>이 기간의 앞선 재풀이 ${earlier.length}회 보기</summary>${earlier.map((r,i)=>renderAttempt(r,`앞선 오답 재풀이 ${i+1}`)).join('')}</details>` : '';
      return `<details class="homework-set"><summary aria-label="${escape(section.chapter?section.chapter+' '+set.title:set.label)} · ${set.initialWrongCount == null?'처음 오답 기록 없음':`처음 ${set.initialWrongCount}개 틀림`} · ${afterLabel}"><span class="homework-set-title">${escape(set.title)}${set.first?`<small>${Number.isFinite(set.first.total)?num(set.first.total)+'문항':'문항 수 기록 없음'}</small>`:''}</span><span class="homework-wrong${set.initialWrongCount>0?' has-wrong':''}">${set.initialWrongCount==null?'—':`${num(set.initialWrongCount)}<small>개</small>`}</span><span class="homework-after${later.length && latestCount===0?' cleared':''}">${afterLabel}</span><span class="homework-caret" aria-hidden="true"></span></summary><div class="homework-set-body">${set.first?renderAttempt(set.first,'처음 풀이'):'<p class="homework-period-note">선택한 기간에는 일반 풀이 기록이 없어요. 아래는 재풀이 기록이에요.</p>'}${later.length?`${set.first?`<details class="homework-later"><summary>이후 풀이 ${later.length}회 보기</summary>`:''}${later.map((r,i)=>renderAttempt(r,`${M.isRetry(r)?'오답 재풀이':'다시 일반 풀이'}${later.length>1?' '+(i+1):''}`)).join('')}${set.first?'</details>':''}`:''}${earlierHtml}</div></details>`;
    }).join('')}</section>`).join('')}</div>`;
  }

  function renderNotes(result,kind) {
    const title = kind === 'questions' ? '질문·소감' : '기억해둘 문제';
    if (result.status !== 'fulfilled') return `<div class="study-small-panel"><h3>${title}</h3><p class="study-muted">불러오지 못했어요. 다시 조회해 주세요.</p></div>`;
    const rows = result.value.slice().reverse();
    const cards = rows.map(r => {
      const done = kind === 'questions' ? r.answered : r.resolved;
      const badge = kind === 'questions' ? (done?'답변 완료':'답변 확인 필요') : (done?'복습 완료':'복습 중');
      const label = kind === 'questions' ? r.label : `${r.source_label || [r.material,r.chapter,r.section].filter(Boolean).join(' ')} · ${r.question_no}번`;
      return `<article><span class="study-badge${done?'':' pending'}">${badge}</span><time class="study-muted">${dateText(M.kstDate(r.created_at))}</time><p>${escape(kind === 'questions'?r.question:r.note || '메모 없이 보관한 문항')}</p><p class="study-muted">${escape(label)}</p></article>`;
    });
    return `<div class="study-small-panel"><h3>${title} <span class="study-muted">${rows.length}건</span></h3><p class="study-muted">기간 안에 남긴 기록 · 처리 상태는 현재 기준</p>${cards.length?cards.slice(0,3).join(''):'<p class="study-muted" style="margin-top:12px">이 기간에 남긴 기록이 없어요.</p>'}${cards.length>3?`<details><summary>나머지 ${cards.length-3}건 보기</summary>${cards.slice(3).join('')}</details>`:''}</div>`;
  }

  function render() {
    const {name,start,end,summary:s} = report;
    const last = s.rows[s.rows.length-1];
    el('studyResults').innerHTML = `
      <div class="study-summary-head"><h2>${escape(name)}의 숙제 확인</h2><p>${escape(start.replaceAll('-','.'))} — ${escape(end.replaceAll('-','.'))}</p></div>
      ${assignedList()}
      <div class="study-section"><div class="study-section-title"><h3>날짜별 기록</h3><p>일반 풀이 문항 수 · 날짜를 눌러 상세 확인</p></div>${renderCalendar(s)}</div>
      <div class="homework-guide"><strong>${s.groups.length}개 세트</strong><span>세트를 누르면 틀린 문제와 고른 답이 펼쳐져요.</span></div>
      <p class="homework-basis">‘처음 오답’은 선택한 기간의 첫 일반 풀이 기준. 재풀이로 맞혀도 그대로 남아요.</p>
      ${renderHomework(s)}
      <details class="study-secondary"><summary><span>학습 현황도 보기</span><small>정답률 · 질문 · 보관함 · 풀이 내역</small></summary><div class="study-secondary-body">
      <dl class="study-metrics">
        ${metric('공부한 날',num(s.activeDays),'일',`선택한 ${s.daily.length}일 중 채점한 날`)}
        ${metric('일반 풀이',num(s.firstTotal),'문항',`일반 채점 ${num(s.firstCount)}회`)}
        ${metric('일반 풀이 정답률',s.accuracy == null?'—':s.accuracy,s.accuracy == null?'':'%',`${num(s.firstScore)} / ${num(s.firstTotal)}문항 정답`,true)}
        ${metric('오답 재풀이',num(s.retryCount),'회','일반 풀이 집계에서 제외')}
      </dl>
      <div class="study-insight">${last?`마지막 채점 <b>${dateText(M.kstDate(last.created_at))} ${timeText(last.created_at)}</b> · 세트별 최근 채점에 남은 오답 <b>${num(s.remainingWrong)}문항</b>${s.unknownWrongGroups?` · 오답 정보 없는 세트 ${s.unknownWrongGroups}개`:''}`:'선택한 기간에 제출된 채점 기록이 없어요. 다른 기간도 확인해 보세요.'}</div>

      <div class="study-section study-columns">${renderNotes(report.questions,'questions')}${renderNotes(report.notes,'notes')}</div>
      <div class="study-section"><div class="study-section-title"><h3>풀이 내역</h3><div class="study-filter" role="group" aria-label="풀이 종류"><button type="button" data-history="all" aria-pressed="true">전체 ${s.rows.length}</button><button type="button" data-history="first" aria-pressed="false">일반 풀이 ${s.firstCount}</button><button type="button" data-history="retry" aria-pressed="false">재풀이 ${s.retryCount}</button></div></div><p class="study-muted" style="margin-bottom:8px">내역을 누르면 틀린 문항과 입력된 풀이 시간을 볼 수 있어요.</p><div id="studyHistory"></div></div>
      <div class="study-footnote">일반 풀이 = ‘오답 재풀이’ 표시가 없는 일반 채점. 같은 범위를 다시 일반 채점하면 각각 포함돼요.<br>최근 오답은 선택한 기간 내 각 세트의 마지막 채점 기준이에요. 기간 밖 재풀이와 별도로 한 공부는 반영되지 않아요.<br>풀이 시간은 학생이 입력한 경우에만 표시해요. 채점 사이의 시간으로 공부 시간을 추정하지 않아요.</div></div></details>`;
    el('studyResults').querySelectorAll('[data-history]').forEach(button => button.addEventListener('click',()=>{
      historyFilter = button.dataset.history; historyLimit = 30;
      el('studyResults').querySelectorAll('[data-history]').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
      renderHistory();
    }));
    const week=el('studyWeek');
    week.addEventListener('click', event=>{
      const button=event.target.closest('[data-date]');
      if (button) selectDay(button.dataset.date);
    });
    const chosen=week.querySelector('[aria-pressed=true]');
    if (chosen) {
      selectDay(chosen.dataset.date);
      if (week.scrollHeight>week.clientHeight) week.scrollTop=chosen.offsetTop-week.clientHeight/2;
    }
    renderHistory();
  }

  function renderHistory() {
    const rows = report.summary.rows.filter(r=>historyFilter==='all' || (historyFilter==='retry')===M.isRetry(r)).slice().reverse();
    el('studyHistory').innerHTML = `<div class="study-history">${rows.slice(0,historyLimit).map(r=>{
      const retry = M.isRetry(r);
      const wrong = Array.isArray(r.wrong_questions)?r.wrong_questions:null;
      const detail = Array.isArray(r.wrong_detail)?r.wrong_detail:[];
      const times = Object.entries(r.part_times || {}).filter(([,v])=>Number(v)>0 && Number.isFinite(Number(v)));
      return `<details class="study-record"><summary><time datetime="${escape(r.created_at)}">${dateText(M.kstDate(r.created_at))} ${timeText(r.created_at)}</time><span class="study-record-title"><span class="study-badge${retry?' retry':''}">${retry?'재풀이':'일반 풀이'}</span>${escape(M.baseLabel(r))}</span><span class="study-record-score">${num(r.score)}/${num(r.total)}</span></summary><div class="study-record-body"><p>${!wrong?'오답 기록 없음':wrong.length?`틀린 문항: ${wrong.map(n=>`${escape(n)}번`).join(', ')}`:'틀린 문항 없음'}</p>${detail.length?`<p>${detail.map(d=>`${escape(d.n)}번: 선택 ${escape(d.p)} → 정답 ${escape(d.a)}`).join(' · ')}</p>`:''}<p>${times.length?`입력한 풀이 시간: ${times.map(([k,v])=>`${escape(k)} ${escape(v)}분`).join(' · ')}`:'풀이 시간 미입력'}</p></div></details>`;
    }).join('')}</div>${rows.length?'':'<p class="study-empty">해당하는 풀이 내역이 없어요.</p>'}${rows.length>historyLimit?`<button class="btn ghost study-more" id="studyMore" type="button">내역 더 보기 (${historyLimit}/${rows.length})</button>`:''}`;
    const more = el('studyMore');
    if (more) more.addEventListener('click',()=>{historyLimit+=30;renderHistory();});
  }

  async function latestPeriod() {
    const name=el('studyStudent').value;
    if (!name) return setStatus('학생을 먼저 선택해 주세요.',true);
    clearReport();
    const ticket=generation;
    setStatus('마지막 학습 기록을 찾고 있습니다.');
    const results=await Promise.allSettled(['submissions','questions','review_notes'].map(
      table=>db.from(table).select('created_at').eq('student_name',name).order('created_at',{ascending:false}).limit(1)));
    if (ticket!==generation) return;
    if (results.some(r=>r.status==='rejected'||r.value.error)) return setStatus('마지막 학습 날짜를 불러오지 못했습니다. 다시 시도해 주세요.',true);
    const days=results.map(r=>M.kstDate(r.value.data?.[0]?.created_at)).filter(Boolean).sort();
    if (!days.length) return setStatus('해당 학생의 채점, 질문, 보관함 기록이 없습니다.');
    const end=days.at(-1);
    el('studyStart').value=M.addDays(end,-29);
    el('studyEnd').value=end;
    document.querySelectorAll('[data-period]').forEach(button => button.setAttribute('aria-pressed','false'));
    return load();
  }
  function setStudents(rows) {
    const student=el('studyStudent'), remembered=student.value;
    const names = [...new Set(rows.map(r=>r.name).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ko'));
    const options = list=>list.map(name=>`<option value="${escape(name)}">${escape(name)}</option>`).join('');
    const active=new Set(rows.filter(r=>!r.archived_at).map(r=>r.name));
    const current=names.filter(name=>active.has(name)), past=names.filter(name=>!active.has(name));
    student.innerHTML='<option value="">학생 선택</option>'+(current.length?`<optgroup label="수업 중">${options(current)}</optgroup>`:'')+(past.length?`<optgroup label="이전 기록">${options(past)}</optgroup>`:'');
    if (names.includes(remembered)) student.value = remembered;
    else {
      clearReport();
      setStatus(names.length?'학생을 선택하면 배정 과제와 채점 기록을 함께 볼 수 있습니다.':'학생 명단에서 학생을 등록하거나 이전 학생 기록을 불러오세요.');
    }
  }
  function init(client, index, students) {
    db=client;
    catalog=index||[];
    setStudents(students);
    if (initialized) return;
    initialized=true;
    setPreset('week');
    el('studyForm').addEventListener('submit',event=>{event.preventDefault();load();});
    el('studyStudent').addEventListener('change',load);
    el('studyLatest').addEventListener('click',latestPeriod);
    ['studyStart','studyEnd'].forEach(id=>el(id).addEventListener('change',()=>{
      clearReport();
      document.querySelectorAll('[data-period]').forEach(button=>button.setAttribute('aria-pressed','false'));
      setStatus('조회 버튼을 누르면 선택한 기간의 기록을 불러옵니다.');
    }));
    document.querySelectorAll('[data-period]').forEach(button=>button.addEventListener('click',()=>{setPreset(button.dataset.period);load();}));
    try { localStorage.removeItem('admin_study_student'); } catch (_) {}
  }
  window.AdminStudyDashboard = {init, assignments, latestPeriod, setStudents, setCatalog(index){ catalog=index; }, refresh(){ if(initialized && el('studyStudent').value) return load(); }};
})();
