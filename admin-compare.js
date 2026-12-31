/* Teacher-only comparison. Official results follow the class ranking snapshot.
 * A matching practice is marked separately and never changes a submission. */
(function () {
  'use strict';
  const consecutive = (start, count) => Array.from({length:count}, (_, i) => start + i);
  const validNumbers = (ns, count) => Array.isArray(ns) && ns.length === count &&
    ns.every(n => Number.isSafeInteger(n) && n > 0) && new Set(ns).size === count;

  function sameQuestions(ns, numbers) {
    return validNumbers(ns, numbers.length) && ns.every((n,i) => n === numbers[i]);
  }

  const choice = (value, count) => Number.isInteger(value) && value >= 1 && value <= count ? value : null;

  function matchesPractice(row, set, numbers) {
    const s = row.study_scope;
    return row.set_code == null && s?.intent === 'practice' && s.set_code == null && s.parent_id == null &&
      !!set.material && !!set.chapter && s.material === set.material && s.chapter === set.chapter &&
      (s.section ?? null) === (set.section ?? null) &&
      (set.section || (s.start_no === set.start_no && s.end_no === numbers.at(-1))) &&
      sameQuestions(s.question_nos, numbers) && Date.parse(row.created_at) >= Date.parse(set.created_at);
  }

  // Compare the stored wrong numbers with the stored score, never with a later answer key.
  function marks(row, numbers) {
    const ns = row.study_scope?.question_nos;
    const wrong = row.wrong_questions;
    if ((ns != null && !sameQuestions(ns, numbers)) ||
        !Number.isInteger(row.score) || row.total !== numbers.length ||
        !validNumbers(wrong, numbers.length - row.score) || wrong.some(n => !numbers.includes(n))) return null;
    const missed = new Set(wrong);
    const answers = row.answers;
    if (answers != null && (!Array.isArray(answers) || answers.length !== numbers.length)) return null;
    return numbers.map((n,i) => {
      if (answers && (answers[i] == null || answers[i] === 0 || answers[i] === '')) {
        return missed.has(n) ? 'blank' : 'unknown';
      }
      return missed.has(n) ? 'wrong' : 'correct';
    });
  }

  function compare(group, task, students, ranked, set, numbers, attempts, keys = []) {
    if (task.class_id !== group.id || set.set_code !== task.set_code ||
        !set.question_count || !validNumbers(numbers, set.question_count)) throw new Error('invalid scope');
    const names = new Map(students.map(s => [s.id, s.name]));
    const count = set.choice_count === 4 ? 4 : 5;
    const keyByNumber = new Map();
    for (const {question_no:n, correct_answer:answer} of keys) {
      keyByNumber.set(n, keyByNumber.has(n) ? null : choice(answer,count));
    }
    const targets = new Set(task.student_ids);
    const official = new Map(ranked.filter(r => r.class_id === group.id && r.set_code === task.set_code)
      .map(r => [r.student_id, r]));
    const rows = group.student_ids.map(id => {
      const base = {name:names.get(id), states:numbers.map(() => 'none')};
      if (!base.name) throw new Error('roster changed');
      if (!targets.has(id)) return {...base, source:'other'};
      const result = official.get(id);
      // The query orders attempts by created_at, then id, including for tied timestamps.
      const row = attempts.find(r => r.student_id === id && r.total === numbers.length &&
        r.study_scope?.parent_id == null && (result
          ? r.set_code === task.set_code && r.created_at === result.submitted_at &&
            r.score === result.correct && r.total === result.total
          : matchesPractice(r, set, numbers)));
      if (!result && !row) return {...base, source:'missing'};
      const states = row && marks(row, numbers);
      if (!states) return {...base, source:'unavailable', states:numbers.map(() => 'unknown')};
      const details = new Map();
      if (Array.isArray(row.wrong_detail)) {
        for (const item of row.wrong_detail) if (item) details.set(item.n,item);
      }
      const picks = numbers.map((n,i) => choice(row.answers ? row.answers[i] : details.get(n)?.p,count));
      const gradedKeys = numbers.map((n,i) => states[i] === 'correct' ? picks[i] : choice(details.get(n)?.a,count));
      return {name:base.name, source:result ? 'official' : 'practice', states, score:row.score, picks, gradedKeys};
    });
    const questions = numbers.map((n,i) => {
      const answer = keyByNumber.get(n) ?? null;
      const changed = answer != null && rows.some(r => (r.gradedKeys?.[i] != null && r.gradedKeys[i] !== answer) ||
        (r.states[i] === 'wrong' && r.picks[i] === answer));
      return {n, i, answer, changed, misses:rows.filter(r => r.states[i] === 'wrong' || r.states[i] === 'blank').length};
    });
    return {rows, questions};
  }

  async function loadReport(client, data, group, task) {
    const {data:set, error} = await client.from('problem_sets')
      .select('set_code,material,chapter,section,start_no,question_count,choice_count,created_at')
      .eq('set_code', task.set_code).single();
    if (error || !set) throw new Error('missing assignment');
    const read = window.AdminStudyModel.readAll;
    const ranked = data.homework_results.filter(r => r.class_id === group.id && r.set_code === task.set_code);
    const assigned = group.student_ids.filter(id => task.student_ids.includes(id));
    const submitted = new Set(ranked.map(r => r.student_id));
    const batches = [];
    const fields = 'student_id,set_code,created_at,total,score,wrong_questions,wrong_detail,answers,study_scope';
    for (const practice of [false,true]) {
      if (practice && (!set.chapter || !set.material || !(set.start_no || set.section))) continue;
      const ids = assigned.filter(id => practice ? !submitted.has(id) : submitted.has(id));
      // Bound the URL length for larger classes. Only request students in this assignment.
      for (let i=0; i<ids.length; i+=32) {
        batches.push(read(() => {
          let q = client.from('submissions').select(fields,{count:'exact'})
            .in('student_id', ids.slice(i,i+32)).eq('total',set.question_count).gte('created_at',set.created_at);
          if (practice) {
            q = q.is('set_code',null).contains('study_scope',{intent:'practice',material:set.material,chapter:set.chapter,
              ...(set.section ? {section:set.section} : {start_no:set.start_no})});
          } else q = q.eq('set_code',set.set_code);
          return q.order('created_at').order('id');
        }));
      }
    }
    // Mirror grading: passage sets can have gaps, range tasks use book numbers,
    // and teacher-authored assignments have a key specific to the set code.
    const keyRequest = read(() => {
      const fields = 'question_no,correct_answer';
      if (!set.section && !(set.chapter && set.start_no)) {
        return client.from('answer_keys').select(fields,{count:'exact'}).eq('set_code',set.set_code).order('question_no');
      }
      const q = client.from('answer_bank').select(fields,{count:'exact'})
        .eq('material',set.material).eq('chapter',set.chapter);
      return (set.section ? q.eq('section',set.section) : q.is('section',null)
        .gte('question_no',set.start_no).lte('question_no',set.start_no + set.question_count - 1)).order('question_no');
    });
    const [keys, ...attempts] = await Promise.all([keyRequest, ...batches]);
    const numbers = set.section ? keys.map(k => k.question_no) : consecutive(set.start_no ?? 1, set.question_count);
    return compare(group, task, data.students, ranked, set, numbers, attempts.flat(), keys);
  }

  const sources = {official:'과제 제출', practice:'개인 연습', missing:'미제출', other:'미배정', unavailable:'확인 필요'};
  const symbols = {correct:['○','정답'], wrong:['×','오답'], blank:['△','미응답'], none:['—','기록 없음'], unknown:['?','확인 필요']};
  const labels = {all:'전체', wrong:'오답', common:'2명 이상 오답'};
  const escape = value => String(value).replace(/[&<>"']/g, c =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

  function init(client) {
    const el = id => document.getElementById(id);
    const panel = el('admin-compare');
    if (!panel) return;
    const groupPicker = el('compareClass'), taskPicker = el('compareTask');
    const body = el('compareBody'), filters = el('compareFilters'), report = el('compareReport');
    const status = el('compareStatus'), summary = el('compareSummary'), note = el('compareNote');
    let ready = false, version = 0, requested = '', data, result, filter = 'all';
    const active = () => ready && !panel.hidden;
    const clear = (text = '') => {
      result = null;
      report.hidden = true;
      body.replaceChildren();
      summary.replaceChildren();
      note.textContent = '';
      filters.replaceChildren();
      status.textContent = text;
    };
    const filtered = key => result.questions.filter(q => q.misses >= ({all:0,wrong:1,common:2})[key]);

    function draw() {
      if (!result || !active()) return;
      const questions = filtered(filter);
      for (const b of filters.children) b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
      const width = body.clientWidth;
      const columns = width >= 680 ? 15 : width >= 440 ? 10 : width >= 284 ? 9 : width >= 246 ? 7 : 5;
      const tables = [];
      for (let i=0; i<questions.length; i+=columns) {
        const block = questions.slice(i,i+columns);
        const headings = block.map(q => `<th scope="col">${q.n}</th>`).join('');
        const answers = block.map(q => {
          const title = q.n + '번 정답 ' + (q.answer ?? '확인 필요') + (q.changed ? ' · 채점 기록과 다름' : '');
          return `<td title="${title}" aria-label="${title}">${q.answer ?? '?'}${q.changed?'<sup>*</sup>':''}</td>`;
        }).join('');
        const rows = result.rows.map(r => {
          const cells = block.map(q => {
            const state = r.states[q.i], [symbol, text] = symbols[state];
            const pick = r.picks?.[q.i];
            const graded = state === 'correct' || state === 'wrong';
            const label = state === 'none' ? sources[r.source] : text;
            const title = escape(`${r.name} · ${q.n}번 · ${label}` + (graded ? ` · 선택 ${pick ?? '확인 필요'}` : '') +
              (q.answer ? ` · 정답 ${q.answer}` : ''));
            const cell = graded ? `<span class="compare-pick">${pick ?? '?'}</span><span class="compare-mark">${symbol}</span>` : symbol;
            return `<td data-state="${state}" title="${title}" aria-label="${title}">${cell}</td>`;
          }).join('');
          return `<tr><th scope="row">${escape(r.name)}</th>${cells}</tr>`;
        }).join('');
        tables.push(`<table style="--share:${block.length / columns}" aria-label="${block[0].n}번부터 ${block.at(-1).n}번까지">
          <thead><tr><th scope="col">문항</th>${headings}</tr></thead>
          <tbody><tr class="compare-key"><th scope="row">정답</th>${answers}</tr>${rows}</tbody></table>`);
      }
      body.innerHTML = tables.join('') || `<p>${filter==='common'?'두 명 이상이 틀린 문항이 없습니다.':'오답이 없습니다.'}</p>`;
    }

    function display() {
      const {rows,questions} = result;
      summary.innerHTML = rows.map(r => `<div data-source="${r.source}"><strong>${escape(r.name)}</strong>
        ${r.score == null?'':`<span>${r.score} / ${questions.length}</span>`}<small>${sources[r.source]}</small></div>`).join('');
      const notes = [];
      if (rows.some(r=>r.source==='official')) notes.push('과제는 반 등수에 반영된 첫 전체 제출 기준입니다.');
      if (rows.some(r=>r.source==='practice')) notes.push('개인 연습은 과제 배정 후 같은 범위를 처음 푼 기록으로, 과제 제출과 등수에 반영되지 않습니다.');
      if (rows.some(r=>r.states.includes('blank'))) notes.push('△ 미응답은 오답에 포함됩니다.');
      if (questions.some(q=>q.changed)) notes.push('* 현재 정답과 채점 기록이 다릅니다. ○·×는 저장된 채점 결과입니다.');
      if (questions.some(q=>!q.answer) || rows.some(r=>r.states.some((s,i)=>s==='unknown' ||
        ((s==='wrong'||s==='correct') && !r.picks[i])))) notes.push('? 표시된 답은 확인할 수 없습니다.');
      note.textContent = notes.join(' ');
      filter = 'all';
      filters.innerHTML = Object.entries(labels).map(([k,label]) => {
        const n=filtered(k).length;
        return `<button type="button" data-filter="${k}" ${n?'':'disabled'}>${label} <b>${n}</b></button>`;
      }).join('');
      status.textContent = '';
      report.hidden = false;
      draw();
    }

    async function selectTask() {
      const ticket = ++version;
      const group = data?.classes.find(c => c.id === groupPicker.value);
      const task = data?.homework.find(h => h.class_id === group?.id && h.set_code === taskPicker.value);
      if (!group || !task || !active()) return clear('이 반에 연결된 과제가 없습니다.');
      if (!group.student_ids.length) return clear('이 반에 등록된 학생이 없습니다.');
      clear('문항별 결과를 불러오는 중입니다.');
      try {
        const next = await loadReport(client, data, group, task);
        if (ticket !== version || !active()) return;
        result = next;
        display();
      } catch {
        if (ticket === version) clear('채점 기록을 확인하지 못했습니다. 새로고침해 주세요.');
      }
    }

    function selectGroup(code) {
      const tasks = data.homework.filter(h => h.class_id === groupPicker.value);
      taskPicker.replaceChildren(...tasks.map(h => {
        const same = tasks.some(o => o.title === h.title && o.set_code !== h.set_code);
        return new Option(h.title + (same ? ' · ' + h.set_code : ''), h.set_code);
      }));
      taskPicker.disabled = !tasks.length;
      if (tasks.some(h => h.set_code === code)) taskPicker.value = code;
      if (!tasks.length) taskPicker.add(new Option('연결된 과제 없음',''));
      selectTask();
    }

    async function refresh() {
      if (!active()) return;
      const ticket = ++version;
      const lastClass = groupPicker.value;
      const code = requested || taskPicker.value;
      const direct = !!requested;
      groupPicker.disabled = taskPicker.disabled = true;
      clear('반과 과제 목록을 불러오는 중입니다.');
      try {
        const next = await window.adminRPC('learn_manage',{p_action:'dashboard',p_data:{}});
        if (ticket !== version || !active()) return;
        const linked = next.homework.filter(h => h.class_id);
        const selected = direct ? linked.find(h => h.set_code === code)?.class_id : lastClass;
        data = next;
        groupPicker.replaceChildren(...data.classes.map(c=>new Option(c.name,c.id)));
        taskPicker.replaceChildren();
        groupPicker.disabled = !data.classes.length;
        if (!data.classes.length) return clear('수업 앱에서 먼저 반을 만들어 주세요.');
        if (data.classes.some(c=>c.id===selected)) groupPicker.value = selected;
        else if (linked.length) groupPicker.value = linked[0].class_id;
        requested = '';
        if (direct && !selected) return clear('반 연결이 변경된 과제입니다. 새로고침해 주세요.');
        selectGroup(code);
      } catch {
        if (ticket === version) clear('반 정보를 읽지 못했습니다. 새로고침해 주세요.');
      }
    }

    groupPicker.addEventListener('change', () => selectGroup());
    taskPicker.addEventListener('change', selectTask);
    el('compareReload').addEventListener('click',refresh);
    filters.addEventListener('click',e=>{
      const b = e.target.closest('button[data-filter]');
      if (b && result) {filter = b.dataset.filter; draw();}
    });
    let previousWidth;
    const resize = () => {
      if (body.clientWidth === previousWidth) return;
      previousWidth = body.clientWidth;
      draw();
    };
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(resize).observe(body);
    else window.addEventListener('resize',resize);
    document.addEventListener('click',e=>{
      const link = e.target.closest('a[data-compare-set]');
      if (link && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) requested = link.dataset.compareSet;
    });
    document.addEventListener('admin:ready',()=>{ready=true;refresh();});
    document.addEventListener('admin:page',({detail})=>{
      if (detail === panel.id) refresh();
      else { version++; data = null; clear(); }
    });
    document.addEventListener('admin:signout',()=>{
      version++; ready=false; data=null; requested='';
      groupPicker.replaceChildren();
      taskPicker.replaceChildren();
      clear();
    });
  }

  if (typeof module === 'object' && module.exports) module.exports = {compare,loadReport};
  else window.AdminCompare = {init};
})();
