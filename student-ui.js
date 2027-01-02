/* A loaded answer sheet is immutable until the student explicitly changes assignments.
   All operations below use that selection, never values left in a hidden selector. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (window.self === window.top || window.frameElement?.id !== 'gradeFrame' ||
      new URLSearchParams(location.search).get('embedded') !== '1') return;
  const notify = (type,detail = {}) => window.parent.postMessage({type,...detail},location.origin);
  const S = window.StudentSession, M = window.HomeworkModel, Reasons = window.StudentReasons;
  const hooks = [
    'studentContent','studentSession','omr','chooseExercise','loadMessage','retryLoad',
    'hwAssignments','hwAssignmentList','sectionOpen','setOpen','activeSelection','changeExercise','modeLabel',
    'restorePanel','restoreText','restoreDraft','deleteDraft','draftMessage','answerHelp','hwProgress',
    'jumpMissing','progressLabel','progressCount','askNumbers','wrongQuestions',
    'correctQuestions','correctNumbers','clearQuestion','questionScope','reasonReceipt','goFeedback',
    'officialSubmit','confirmName','confirmTitle','confirmOfficial','confirmNotice','submitScope','scoreLink'
  ];
  if (!S?.mount || !S.catalog || !S.withSession || !M?.exercise || !Reasons?.fields ||
      !window.PpajakReasoningCore?.isTarget || hooks.some(id => !$(id)) || typeof loadMockParts !== 'function') {
    // An older document may already have its own live form. Leave its inputs,
    // submit handlers and session drafts untouched; never reload it automatically.
    if (document.getElementById('homeworkRefreshNotice')) return;
    const notice = document.createElement('p');
    notice.id = 'homeworkRefreshNotice';
    notice.className = 'msg err';
    notice.setAttribute('role','alert');
    notice.textContent = '채점 화면을 다시 불러와야 해요. 입력 중인 답이 있다면 이 화면은 그대로 두고 새 탭에서 확인해 주세요. ';
    const link = document.createElement('a');
    link.href = '/app#grading';
    link.target = '_blank'; link.rel = 'noopener';
    link.textContent = '새 탭에서 채점 화면 열기';
    link.style.textDecoration = 'underline';
    notice.append(link);
    const host = document.body;
    host.prepend(notice);
    return;
  }
  const display = (id, on, value = '') => { $(id).style.display = on ? value : 'none'; };
  const set = (id,text) => { $(id).textContent = text || ''; };
  const on = (id, fn, evt = 'click') => $(id).addEventListener(evt,fn);
  const error = message => { set('err',message); display('err',!!message); };
  const inform = message => { set('draftMessage',message); $('draftMessage').hidden = !message; };
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };
  const student = () => profile?.name || '';
  const focus = node => {
    node.focus({preventScroll:true});
    node.scrollIntoView({block:'center'});
  };
  const step = n => document.querySelectorAll('[data-student-step]').forEach(node => {
    if (Number(node.dataset.studentStep) === n) node.setAttribute('aria-current','step');
    else node.removeAttribute('aria-current');
  });
  const offline = '연결을 확인하고 다시 시도해 주세요.';
  const requestError = err => err instanceof TypeError || err?.name === 'AbortError' || err?.name === 'TimeoutError' ? offline : (err?.message || offline);
  let profile = null, catalog = [], publicSets = [], assigned = [], sets = [];
  let sheet = null, selectedChip = null, askingNo = null, version = 0, catalogVersion = 0;
  let expanded = false, sending = false, checked = false;
  let mode = 'range', asking = false;
  const query = new URLSearchParams(location.search);
  const questionOnly = location.hash === '#askFold';
  let linkedCode = questionOnly ? null : query.get('set');
  let historyQuestion = null;
  const linkedRetry = query.get('retry') === '1';
  const allowed = material => !material || S.canShowMaterial(material);
  let partsReady;
  const originalPrompt = {
    title:$('askTitle').textContent, fold:$('askFoldTitle').textContent,
    leads:$('askLeadBox').innerHTML, placeholder:$('askText').placeholder, done:ASK_DONE
  };
  function questionMode(mock) {
    set('askTitle',originalPrompt.title); set('askFoldTitle',originalPrompt.fold);
    $('askLeadBox').innerHTML = originalPrompt.leads;
    $('askText').placeholder = originalPrompt.placeholder;
    ASK_DONE = originalPrompt.done;
    applyAskBox(mock && ASK_MOCK ? ASK_MOCK : ASK_NORMAL);
    renderMockExamples(mock);
    if (mock && ASK_MOCK && !sheet?.result?.wrong_questions?.length) $('askFold').open = true;
  }
  function goToHelp() {
    const id = location.hash.slice(1);
    if (!profile || !['askFold','guideDetails','habitDetails'].includes(id)) return;
    const box = $(id);
    box.open = true;
    box.scrollIntoView({block:'start'});
  }
  window.addEventListener('hashchange',goToHelp);
  on('goFeedback',() => {
    $('guideDetails').open = true;
    $('guideDetails').scrollIntoView({block:'start'});
  });
  function loadHelp() {
    if (questionOnly) {
      loadAskBox().catch(() => {});
      return;
    }
    Promise.allSettled([loadGuide(),loadHabit(),loadPerfectMsgs(),loadAskBox(),loadMockExamples()])
      .then(() => {
        questionMode(!!sheet?.result && sheet.mock && !sheet.parent);
        if (location.hash === '#habitDetails' && !sheet) goToHelp();
      });
  }
  const owner = () => 'account:' + profile.id;
  // Full work and each wrong-only attempt must never overwrite one another.
  const draftKey = (ex,parent,practice) => 'hw-v3:' + JSON.stringify(
    [owner(),M.key(ex),practice ? 'practice' : 'assigned',parent?.submission_id || null]);
  const legacyKey = ex => 'hw-v3:' + JSON.stringify([owner(),M.key(ex)]);
  const recentKey = () => 'hw-latest-v3:' + owner();
  const read = key => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
  const write = (key,data) => {
    try {
      if (data == null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key,JSON.stringify(data));
      return true;
    } catch { return false; }
  };
  function hasWork(s) {
    return !!s && !s.result && (s.answers.some(Number.isInteger) || Object.keys(s.reasons).length ||
      Object.values(s.times).some(v => v !== '') || s.parent || s.pending);
  }
  function storeDraft() {
    const s = sheet;
    if (!hasWork(s)) return true;
    const key = draftKey(s.ex,s.parent,s.practice);
    const saved = write(key,{answers:s.answers,reasons:s.reasons,times:s.times,mock:s.mock,
      parent:s.parent,pending:s.pending,practice:s.practice})
      && write(recentKey(),{key,selection:s.selection,label:s.mode + ' · ' + s.ex.label});
    if (!saved) inform('이 브라우저에서는 초안을 저장할 수 없어요. 채점 전까지 이 화면을 유지해 주세요.');
    return saved;
  }
  function forgetDraft(key) {
    write(key,null);
    if (read(recentKey())?.key === key) write(recentKey(),null);
  }
  function resumePrompt() {
    const draft = student() && read(recentKey());
    $('restorePanel').hidden = !!sheet || !draft || !read(draft.key);
    if (!$('restorePanel').hidden) set('restoreText',draft.label + ' · 미제출 초안');
  }
  function modeView(next) {
    mode = next;
    const range = mode === 'range';
    display('rangeView',range,'block'); display('setView',!range,'block');
    $('setOpen').hidden = range;
    for (const id of ['tabRange','tabSet']) {
      const active = range === (id === 'tabRange');
      $(id).classList.toggle('on',active);
      $(id).setAttribute('aria-pressed',String(active));
    }
    error('');
  }
  const bookRows = () => catalog.filter(row => row.material === $('mSel').value);
  const chapterRows = () => bookRows().filter(row => row.chapter === $('cSel').value);
  function chapterView() {
    const entries = chapterRows(), parts = entries.filter(r => r.section).sort((a,b) =>
      a.section.localeCompare(b.section,'ko',{numeric:true}));
    const range = entries.find(r => !r.section);
    $('startNo').value = ''; $('endNo').value = '';
    display('rangeInputs',!!range,'block'); display('sectionPick',!!parts.length,'block');
    set('rangeHint',range ? '이 단원 ' + p3(range.min_no) + '–' + p3(range.max_no) + '번' : '');
    $('secSel').replaceChildren(new Option('지문 세트를 선택해 주세요',''),
      ...parts.map(r => new Option(r.section + ' (' + r.q_count + '문항' + (r.has_plus ? ', 이감+ 포함' : '') + ')',r.section)));
    error('');
  }
  const chapterPriority = name => CH_ORDER.includes(name) ? CH_ORDER.indexOf(name) : 999;
  function chapters(preferred) {
    const names = [...new Set(bookRows().map(r => r.chapter))].sort((a,b) =>
      chapterPriority(a) - chapterPriority(b) || a.localeCompare(b,'ko',{numeric:true}));
    $('cSel').replaceChildren(...names.map(c => new Option(c,c)));
    if (names.includes(preferred)) $('cSel').value = preferred;
    chapterView();
  }
  function materials() {
    const available = [...new Set(catalog.filter(r => allowed(r.material)).map(r => r.material))].sort();
    const mine = (profile?.materials || []).filter(m => available.includes(m));
    const choices = mine.length && !expanded ? mine : available;
    const previous = $('mSel').value, last = student() ? read('hw-recent:' + owner()) : null;
    $('mSel').replaceChildren();
    const mock = new Set(catalog.filter(r => r.category === '실전 모의고사').map(r => r.material));
    for (const [group, items] of [['교재',choices.filter(m => !mock.has(m))],['실전 모의고사',choices.filter(m => mock.has(m))]]) {
      if (!items.length) continue;
      const block = element('optgroup'); block.label = group;
      block.append(...items.map(m => new Option(m,m)));
      $('mSel').append(block);
    }
    if (choices.includes(previous)) $('mSel').value = previous;
    else if (choices.includes(last?.material)) $('mSel').value = last.material;
    const scope = $('matScope'); scope.replaceChildren(); display('matScope',!!mine.length);
    if (mine.length) {
      const toggle = element('button','hw-link',expanded ? '내 교재만 보기' : '다른 교재 찾기');
      toggle.type = 'button';
      toggle.addEventListener('click',() => { expanded = !expanded; materials(); });
      scope.append(expanded ? '전체 교재 · ' : '내 교재 · ',toggle);
    }
    chapters($('mSel').value === last?.material ? last.chapter : null);
  }
  function assignmentList() {
    const visible = assigned.filter(r => allowed(r.material));
    sets = [...new Map([...publicSets,...visible].filter(r => allowed(r.material)).map(r => [r.set_code,r])).values()];
    const practice = sets.filter(item => !visible.some(row => row.set_code === item.set_code));
    $('setSelect').replaceChildren(new Option('연습 세트를 선택해 주세요',''),
      ...practice.map(s => new Option(s.title || s.set_code,s.set_code)));
    display('tabs',!!practice.length,'flex');
    if (!practice.length && mode === 'set') modeView('range');
    const list = $('hwAssignmentList'); list.replaceChildren();
    $('hwAssignments').hidden = !!sheet || !visible.length;
    const priority = {pending:0,retry:1,submitted:2};
    const isLate = item => !!item.due_at && Date.parse(item.due_at) < Date.now();
    visible.sort((a,b) => (priority[a.status] || 0) - (priority[b.status] || 0)
      || isLate(a) - isLate(b) || (Date.parse(a.due_at) || Infinity) - (Date.parse(b.due_at) || Infinity));
    const completed = element('details','hw-done');
    const done = visible.filter(a => a.status === 'submitted').length;
    completed.append(element('summary','', '제출 완료 ' + done + '개'));
    for (const item of visible) {
      const button = element('button','hw-assignment');
      button.type = 'button';
      button.dataset.status = item.status || 'pending';
      const caption = element('span','hw-assignment-title',item.title || item.set_code);
      const due = item.due_at && new Date(item.due_at);
      if (item.status === 'submitted' || item.status === 'retry') caption.append(element('small','','전체 개인 연습'));
      else if (due && Number.isFinite(+due)) caption.append(element('small','',isLate(item)
        ? '기한 지남 · 지금도 제출 가능' : new Intl.DateTimeFormat('ko-KR',
        {timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(due) + '까지'));
      const status = {submitted:'제출 완료',retry:'오답 ' + (item.remaining || item.retry_parent?.wrong_questions?.length || 0) + '개',pending:'미제출'}[item.status] || '미제출';
      button.append(caption,element('span','hw-badge',status));
      button.addEventListener('click',() => open(item));
      if (item.retry_parent?.wrong_questions?.length) {
        const row = element('div','hw-retry-assignment');
        const retry = element('button','btn','오답만 풀기');
        retry.type = 'button'; retry.setAttribute('aria-label',item.title + ' 오답만 풀기');
        retry.addEventListener('click',() => open(item,false,true));
        button.setAttribute('aria-label',item.title + ' 전체 개인 연습');
        row.append(button,retry); list.append(row);
      } else (item.status === 'submitted' ? completed : list).append(button);
    }
    if (done) list.append(completed);
  }
  async function inventory() {
    if (!profile || S.profile?.id !== profile.id) return;
    const v = ++catalogVersion;
    $('chooseExercise').disabled = true;
    set('loadMessage','교재를 불러오는 중이에요.'); $('retryLoad').hidden = true;
    const [bookResponse,setResponse] = await Promise.allSettled([S.catalog(),S.publicSets()]);
    if (v !== catalogVersion) return;
    const books = bookResponse.value;
    catalog = Array.isArray(books?.data) && !books.error ? books.data : [];
    publicSets = Array.isArray(setResponse.value) ? setResponse.value : [];
    materials(); assignmentList(); resumePrompt();
    const issues = [];
    if (!catalog.length) issues.push('교재 목록을 불러오지 못했어요.');
    if (setResponse.status === 'rejected') issues.push('등록된 과제를 불러오지 못했어요.');
    set('loadMessage',issues.join(' ')); $('retryLoad').hidden = !issues.length;
    $('chooseExercise').disabled = false;
    if (!catalog.length && sets.some(item => !assigned.some(row => row.set_code === item.set_code))) modeView('set');
    // Deep links identify an assignment, never a student. Resolve against the
    // authenticated roster once, and only after the normal picker is ready.
    if (linkedCode && !sheet && profile?.id && S.profile?.id === profile.id) {
      const selection = assigned.find(item => item.set_code === linkedCode && allowed(item.material));
      linkedCode = null;
      if (selection) await open(selection,false,linkedRetry);
      else if ($('linkedHomeworkNotice')) {
        set('linkedHomeworkNotice','이 과제를 열 수 없어요. 내 과제 목록에서 다시 선택해 주세요.');
        $('linkedHomeworkNotice').hidden = false;
      }
    }
  }
  function changeProfile(next) {
    const authorized = next?.id && next.name && next.id === S.profile?.id;
    const same = authorized && profile?.id === next.id && profile.name === next.name;
    ++catalogVersion;
    if (!same) {
      if ($('officialSubmit').open) $('officialSubmit').close('cancel');
      historyQuestion = null;
      if (profile) storeDraft();
      profile = null;
      publicSets = []; catalog = []; assigned = []; expanded = false;
      $('studentContent').hidden = true;
      $('askText').value = ''; $('askFold').open = false;
      $('mSel').replaceChildren(); $('cSel').replaceChildren(); $('secSel').replaceChildren();
      $('startNo').value = $('endNo').value = '';
      set('modeLabel',''); set('progressLabel',''); set('studentWrongCount',''); set('askMsg','');
      reset();
    }
    $('chooseExercise').disabled = true;
    if (!authorized) {
      notify('grading-login-required');
      return;
    }
    profile = next;
    assigned = next.assignments || [];
    if (!same) {
      $('linkedHomeworkNotice').hidden = true;
      $('studentContent').classList.toggle('question-only',questionOnly);
      $('studentContent').hidden = false;
      loadHelp();
      notify('grading-ready');
      if (questionOnly) {
        const id = query.get('submission'), number = Number(query.get('question'));
        if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) && Number.isSafeInteger(number) && number > 0) {
          const assignment = assigned.find(item => item.set_code === query.get('set') && allowed(item.material));
          historyQuestion = {id,label:assignment?.title || '제출한 답안'};
          askingNo = number;
          updateQuestion();
        }
        $('askFold').open = true;
        return;
      }
      partsReady = Promise.resolve().then(loadMockParts).catch(() => {});
      goToHelp();
    }
    if (questionOnly) return;
    assignmentList();
    inventory().catch(() => {
      if (profile !== next) return;
      $('chooseExercise').disabled = false; set('loadMessage',offline); $('retryLoad').hidden = false;
    });
  }
  on('retryLoad',() => inventory().catch(() => location.reload()));
  on('mSel',() => chapters(),'change'); on('cSel',chapterView,'change');
  on('tabRange',() => modeView('range')); on('tabSet',() => modeView('set'));
  on('setOpen',() => open(sets.find(s => s.set_code === $('setSelect').value)));
  on('sectionOpen',() => {
    const item = chapterRows().find(r => r.section && r.section === $('secSel').value);
    open(item && {...item,question_count:item.q_count});
  });
  on('loadBtn',() => open({material:$('mSel').value,chapter:$('cSel').value,
    start_no:$('startNo').value,end_no:$('endNo').value}));
  on('restoreDraft',() => {
    if (!profile) return;
    const last = read(recentKey());
    if (last) return open(last.selection,true);
  });
  on('deleteDraft',() => {
    if (!profile) return;
    const recent = read(recentKey());
    if (recent && confirm('저장된 미제출 초안을 삭제할까요?')) {
      forgetDraft(recent.key); resumePrompt();
    }
  });
  async function open(selection, resume = false, lastWrong = false) {
    if (sheet || sending || $('chooseExercise').disabled) return;
    error(''); inform('');
    const name = student();
    if (!name || S.profile?.id !== profile.id) return;
    if (!selection) return error('과제를 먼저 선택해 주세요.');
    if (asking) return;
    if ($('askText').value.trim() && !confirm('작성 중인 질문을 선택한 과제에 연결할까요?')) return;
    const v = ++version;
    $('chooseExercise').disabled = true;
    set('loadMessage','문항을 확인하고 있어요.');
    try {
      if (selection.set_code) {
        selection = sets.find(s => s.set_code === selection.set_code);
        if (!selection) throw Error('등록 과제가 없어요. 과제 목록을 다시 확인해 주세요.');
      }
      const {material,chapter,section,set_code} = selection;
      if (!allowed(material)) throw Error('교재를 다시 선택해 주세요.');
      const meta = catalog.find(row => row.material === material && row.chapter === chapter &&
        (row.section || '') === (section || ''));
      if (!set_code && !meta) throw Error('교재와 단원을 다시 선택해 주세요.');
      let numbers;
      if (section) {
        const reply = await S.numbers(material,chapter,section);
        if (reply.error) throw Error('문항 번호를 불러오지 못했어요. 다시 시도해 주세요.');
        numbers = reply.data;
        if (!set_code) selection = {...selection,question_count:meta.q_count};
      }
      const ex = M.exercise(selection,numbers,meta);
      if (version !== v || name !== student()) return;
      const assignedSet = set_code && assigned.find(row => row.set_code === set_code);
      const completed = ['retry','submitted'].includes(assignedSet?.status) || !!assignedSet?.retry_parent;
      const latest = assignedSet?.retry_parent;
      if (lastWrong && (!latest?.submission_id || !latest.wrong_questions?.length))
        throw Error('지금 다시 풀 오답이 없어요.');
      const recent = resume && read(recentKey());
      const saved = recent && read(recent.key);
      const wantedParent = resume ? saved?.parent : lastWrong ? latest : null;
      const practice = !assignedSet || (resume && saved?.practice === true) || (completed && !wantedParent);
      const key = draftKey(ex,wantedParent,practice);
      const oldKey = legacyKey(ex);
      const legacy = read(oldKey);
      const matchesOld = legacy && legacy.parent?.submission_id === wantedParent?.submission_id &&
        (!completed || (wantedParent && wantedParent.submission_id === latest?.submission_id));
      const draft = resume ? (recent?.key === key || (recent?.key === oldKey && matchesOld) ? saved : null)
        : read(key) || (matchesOld ? legacy : null);
      if (!practice && wantedParent && wantedParent.submission_id !== latest?.submission_id)
        throw Error('더 최근에 제출한 답안이 있어요. 목록에서 오답만 풀기를 선택해 주세요.');
      if (resume && !draft) throw Error('제출 이력이나 문항 구성이 달라졌어요. 목록에서 최근 과제를 열어 주세요.');
      // A registered set can load even when the separate textbook catalog is offline.
      // Keep timing fields from the draft so a retry sends the same answers and times.
      const mock = draft?.mock === true || Object.keys(draft?.times || {}).length > 0 ||
        catalog.some(row => row.material === material && row.category === '실전 모의고사');
      if (mock) await partsReady;
      if (version !== v || name !== student()) return;
      if (draft && !resume && !confirm('미제출 초안이 있어요. 이어서 풀까요? 취소하면 목록으로 돌아가요.')) return;
      const parent = practice ? wantedParent : wantedParent ? latest : null;
      const {retry_parent, ...selectionSnapshot} = selection;
      begin({name,ex,selection:selectionSnapshot,mock,practice},parent,draft);
      if (draft && (draft === legacy || recent?.key === oldKey) && storeDraft()) forgetDraft(oldKey);
      if (parent && !draft) storeDraft();
    } catch (err) { if (version === v) { error(requestError(err)); $('err').scrollIntoView({block:'center'}); } }
    finally { if (v === version) { $('chooseExercise').disabled = false; set('loadMessage',''); } }
  }
  function clearResult() {
    $('result').classList.remove('show');
    if ($('hwStanding')) {
      $('hwStanding').hidden = true;
      $('hwClassRank').replaceChildren();
    }
    $('askNumbers').hidden = true;
    $('correctQuestions').open = false;
    $('wrongQuestions').replaceChildren(); $('correctNumbers').replaceChildren();
    selectedChip = null; askingNo = null;
    $('askMsg').style.display = 'none';
    questionMode(false); error('');
  }
  function reset() {
    ++version; sheet = null; clearResult();
    $('omr').replaceChildren(); $('partGrid').replaceChildren();
    set('studentSelection',''); set('scoreLabel',''); set('wrongList','');
    $('chooseExercise').disabled = false; $('chooseExercise').hidden = false;
    $('activeSelection').hidden = true; $('hwProgress').hidden = true;
    display('omrWrap',false); inform(''); step(1); updateQuestion();
    assignmentList(); resumePrompt();
  }
  function abandonExtras() {
    if ($('askText').value.trim() && !confirm('보내지 않은 질문을 지우고 이동할까요?')) return false;
    $('askText').value = '';
    return true;
  }
  // The parent app checks this before replacing the iframe on hash navigation.
  window.canLeaveGrading = () => {
    if (sending || asking) return false;
    if (!storeDraft() && !confirm('답안 초안을 저장할 수 없어요. 그래도 이동할까요?')) return false;
    return abandonExtras();
  };
  on('changeExercise',() => {
    if (sending || asking) return;
    if (hasWork(sheet)) {
      const saved = storeDraft();
      if (!confirm(saved ? '과제를 변경할까요? 이 탭에서 다시 열면 초안을 이어서 풀 수 있어요.' :
        '초안을 저장할 수 없어서 과제를 바꾸면 입력 내용이 사라져요. 그래도 변경할까요?')) return;
    }
    if (!abandonExtras()) return;
    reset();
    $('studentContent').scrollIntoView({block:'start'});
  });
  function begin(base,parent,draft) {
    const {name,ex,selection,mock,practice} = base;
    const rows = M.activeRows(ex,parent);
    const required = window.PpajakReasoningCore.isTarget(ex.material);
    const mode = practice ? (parent ? '개인 연습 · 오답 복습' : '개인 연습') :
      (parent ? '배정 과제 · 오답 복습' : '배정 과제 · 첫 제출');
    const s = {name,ex,selection,mock,practice,mode,parent,rows,required,result:null,
      answers:draft?.answers || Array(rows.length).fill(null),reasons:draft?.reasons || {},
      times:draft?.times || {},pending:draft?.pending || null};
    if (s.answers.length !== rows.length) throw Error('저장한 답안과 현재 문항 수가 달라요.');
    sheet = s; checked = false; clearResult(); updateQuestion();
    linkedCode = null;
    if ($('linkedHomeworkNotice')) $('linkedHomeworkNotice').hidden = true;
    $('activeSelection').hidden = false;
    $('chooseExercise').hidden = true; $('restorePanel').hidden = true; $('hwAssignments').hidden = true;
    set('modeLabel',s.mode);
    s.scope = practice ? '개인 연습은 과제 제출과 반 성적에 반영되지 않아요.' :
      parent ? '오답 복습은 첫 제출 점수에 영향을 주지 않아요.' : '첫 제출 점수가 성적에 반영돼요.';
    set('submitBtn',parent ? '오답 복습 채점하기' : practice ? '개인 연습 채점하기' : '과제 제출하고 채점하기');
    set('studentSelection',ex.label); set('progressLabel',ex.label);
    set('studentAnswerTitle',parent ? '틀린 문제 다시 풀기' : '답안 입력');
    $('answerHelp').hidden = !required;
    set('answerHelp',parent ? '답을 고른 문항만 처음에 놓친 점과 지금 고른 답의 근거를 적어 주세요.' :
      '답을 고른 문항만 선택한 근거를 짧게 적어 주세요.');
    const omr = $('omr');
    omr.replaceChildren();
    const fragment = document.createDocumentFragment();
    rows.forEach(({question_no:n,is_plus},i) => {
      const row = element('div','omr-row'), number = is_plus ? '이감+' : String(n);
      row.dataset.index = i;
      const qno = element('div','qno',number);
      qno.setAttribute('aria-hidden','true');
      const group = element('div','bubbles');
      const spoken = is_plus ? '이감 플러스 문항' : number + '번 문항';
      group.setAttribute('role','group'); group.setAttribute('aria-label',spoken);
      for (let c=1;c<=ex.choices;c++) {
        const selected = s.answers[i] === c;
        const btn = element('button',selected ? 'bubble on' : 'bubble',String(c));
        btn.type = 'button'; btn.dataset.c = c;
        btn.setAttribute('aria-pressed',String(selected));
        btn.setAttribute('aria-label',spoken + ' ' + c + '번 답');
        group.append(btn);
      }
      row.append(qno,group);
      // A new attempt gets only the retry flag and its own unfinished draft.
      // The saved first answer remains available for the teacher's report.
      if (required) {
        Reasons.fields(row,n,!!parent,s.reasons[n]);
        markMissing(row);
      }
      fragment.append(row);
    });
    omr.append(fragment);
    timesView(s);
    $('hwProgress').hidden = false;
    display('omrWrap',true,'block');
    inform(draft ? '이 탭에 저장한 미제출 초안을 불러왔어요.' : '');
    step(2); progress(); $('studentAnswerTitle').focus({preventScroll:true});
    $('activeSelection').scrollIntoView({block:'start'});
  }
  function timesView(s) {
    const show = s.mock && !s.parent;
    display('partWrap',show);
    $('partGrid').replaceChildren();
    if (!show) return;
    const names = [...new Set([...MOCK_PARTS,...Object.keys(s.times)])];
    for (const name of names) {
      const row = element('div','part-row');
      const input = element('input','part-min'); input.type = 'number';
      input.min = '0'; input.max = '300'; input.step = '0.1'; input.inputMode = 'decimal';
      input.value = s.times[name] || ''; input.dataset.nm = name;
      input.setAttribute('aria-label',name + ' 풀이 시간(분)');
      row.append(element('span','nm',name),input,element('span','un','분'));
      $('partGrid').append(row);
    }
    sumTimes();
  }
  function sumTimes() {
    const total = Object.values(sheet.times).reduce((sum,value) => sum + (Number(value) || 0),0);
    set('partSum',total ? '합계 ' + Math.round(total*10)/10 + '분' : '');
  }
  function markMissing(row) {
    const blank = !row.querySelector('.bubble.on');
    row.querySelectorAll('textarea').forEach(input => {
      input.required = !blank;
      if (checked) input.setAttribute('aria-invalid',String(!blank && !input.value.trim()));
    });
    if (!checked) return;
    const qno = row.querySelector('.qno');
    row.classList.toggle('is-missing',blank);
    if (blank) qno.dataset.status = '미입력'; else delete qno.dataset.status;
    row.querySelector('.bubbles').setAttribute('aria-label',(qno.textContent === '이감+' ? '이감 플러스 문항' : qno.textContent + '번 문항') + (blank ? ', 미입력' : ''));
  }
  function progress() {
    const {rows,answers,reasons,required,parent} = sheet;
    const p = M.progress(rows,answers,reasons,required,!!parent);
    const count = '답 ' + p.answered + '/' + p.total + (required ? ' · 근거 ' + p.explained + '/' + p.answered : '');
    set('progressCount',count);
    const blanks = p.total - p.answered;
    set('submitScope',(blanks ? '빈칸 ' + blanks + '개는 오답으로 처리돼요. ' : '') + sheet.scope);
    set('jumpMissing',p.first < 0 ? '채점으로' : (rows[p.first].is_plus ? '이감+' : rows[p.first].question_no + '번') + (p.reasonMissing ? ' 근거' : ' 빈칸'));
    $('studentAnswerProgress').style.width = (required ? (p.answered + p.explained)/2 : p.answered) / p.total * 100 + '%';
    return p;
  }
  function jump() {
    const p = progress();
    if (p.first < 0) { focus($('submitBtn')); return; }
    checked = true;
    const rows = $('omr').children;
    for (const row of rows) markMissing(row);
    focus(rows[p.first].querySelector(p.reasonMissing ? '[data-reason-field="' + p.reasonMissing + '"]' : '.bubble'));
  }
  on('jumpMissing',jump);
  on('omr',event => {
    const btn = event.target.closest('.bubble');
    if (!btn || sending || !sheet || sheet.result) return;
    const row = btn.closest('.omr-row'), i = +row.dataset.index;
    sheet.answers[i] = +btn.dataset.c;
    for (const other of btn.parentNode.children) {
      other.classList.toggle('on',btn === other);
      other.setAttribute('aria-pressed',String(btn === other));
    }
    markMissing(row); progress(); error(''); storeDraft();
  });
  on('omr',event => {
    const input = event.target, kind = input.dataset.reasonField;
    if (!kind || !sheet || sheet.result || sending) return;
    const row = input.closest('.omr-row');
    const n = sheet.rows[+row.dataset.index].question_no;
    sheet.reasons[n] ||= {}; sheet.reasons[n][kind] = input.value;
    markMissing(row); progress(); error(''); storeDraft();
  },'input');
  on('partGrid',event => {
    if (!sheet || sheet.result || sending) return;
    sheet.times[event.target.dataset.nm] = event.target.value;
    sumTimes(); storeDraft();
  },'input');
  function requireLogin() {
    if (profile) { storeDraft(); S.expire(); }
    else notify('grading-login-required');
    throw Object.assign(Error('다시 로그인해 주세요.'),{needsLogin:true});
  }
  async function post(body) {
    const account = profile?.id;
    if (!account || account !== S.profile?.id || student() !== body.student_name) requireLogin();
    const payload = S.withSession(body);
    if (!payload.session_token) requireLogin();
    const res = await fetch(window.SUPABASE_URL + '/functions/v1/study-grade-v2',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer ' + window.SUPABASE_ANON_KEY},
      signal:window.AbortSignal?.timeout?.(35000),body:JSON.stringify(payload)
    });
    const result = await res.json().catch(() => null);
    if (profile?.id !== account || S.profile?.id !== account) throw Error('로그인한 학생이 바뀌었어요.');
    if (res.status === 401) requireLogin();
    if (!res.ok || !result) throw Object.assign(Error(result?.error || offline),{status:res.status});
    return result;
  }
  const firstNotice = $('confirmNotice').textContent;
  function confirmGrade(s, blanks) {
    const dialog = $('officialSubmit');
    const first = !s.practice && !s.parent;
    const title = first ? '과제를 제출할까요?' : '이대로 채점할까요?';
    const caption = blanks ? '빈칸 ' + blanks + '개는 오답으로 처리돼요.' : s.ex.label + ' · ' + s.rows.length + '문항';
    const notice = first ? firstNotice : s.scope;
    set('confirmTitle',title);
    set('confirmName',caption);
    set('confirmNotice',notice);
    set('confirmOfficial',first ? '제출하기' : '채점하기');
    if (typeof dialog.showModal !== 'function')
      return confirm(caption + '\n' + notice + '\n' + title);
    return new Promise(resolve => {
      dialog.returnValue = 'cancel';
      dialog.addEventListener('close',() => resolve(dialog.returnValue === 'send'),{once:true});
      dialog.showModal();
    });
  }
  on('submitBtn',async () => {
    const s = sheet;
    if (!s || s.result || sending) return;
    error('');
    const p = progress();
    if (!p.answered) { error('답을 한 개 이상 선택해 주세요.'); return; }
    if (p.reasonMissing) {
      error('답을 고른 문항의 풀이 근거를 확인해 주세요.'); jump(); return;
    }
    const blanks = p.total - p.answered;
    const times = {};
    if (s.mock && !s.parent) {
      for (const field of $('partGrid').querySelectorAll('input')) {
        if (!field.checkValidity()) { field.reportValidity(); return; }
        if (+field.value > 0) times[field.dataset.nm] = +field.value;
      }
    }
    sending = true;
    const action = $('submitBtn').textContent;
    const controls = [...$('omrWrap').querySelectorAll('button,textarea,input'),$('changeExercise')];
    controls.forEach(node => node.disabled = true);
    try {
      if ((blanks || (!s.practice && !s.parent)) && !(await confirmGrade(s,blanks))) return;
      if (s !== sheet) return;
      set('submitBtn','채점 중…');
      const thoughts = s.required ? Reasons.collect(s.rows,s.reasons,s.parent,s.answers) : null;
      const body = M.grade(s.ex,s.rows,s.name,s.answers,s.parent,times,thoughts);
      const {request,pending} = M.prepare(body,s.pending);
      s.pending = pending; storeDraft();
      const response = await post({...request,practice:s.practice});
      if (s !== sheet) return;
      if (!response.submission_id || !Array.isArray(response.wrong_questions) || response.total !== s.rows.length ||
          (response.practice != null && response.practice !== s.practice) ||
          (s.required && !response.reasoning_saved)) throw Error('제출 결과를 확인하지 못했어요. 같은 답안으로 다시 시도해 주세요.');
      s.result = {...response,items:thoughts ? Reasons.receipt(thoughts.items,body.answers,s.parent) : []};
      s.pending = null;
      // A successful receipt is authoritative even if the separate profile
      // refresh is slow. Never offer the same first submission again meanwhile.
      if (!s.practice && response.set_code === s.ex.set_code) {
        const {submission_id,wrong_questions,items} = s.result;
        const remaining = wrong_questions.length;
        assigned = assigned.map(item => item.set_code !== response.set_code ? item : {
          ...item,remaining,status:remaining ? 'retry' : 'submitted',
          retry_parent:remaining ? {submission_id,wrong_questions,items} : null
        });
      }
      forgetDraft(draftKey(s.ex,s.parent,s.practice));
      write('hw-recent:' + owner(),{material:s.ex.material,chapter:s.ex.chapter});
      showResult(s);
      notify('grading-refresh',{practice:s.practice,set_code:s.practice ? null : response.set_code,
        submission_id:response.submission_id});
      if (!s.parent && !s.result.wrong_questions.length) showStanding(s);
      if (profile && !s.practice && response.set_code) S.refresh().catch(() => {});
    } catch (err) {
      if (s === sheet) {
        error(requestError(err));
        if (err.status === 409 && profile) {
          const link = element('a','hw-history','제출 기록 확인 →');
          link.href = '/app#history' + (!s.practice && s.ex.set_code ? '/' + encodeURIComponent(s.ex.set_code) : '');
          link.target = '_top';
          $('err').append(link);
          S.refresh().catch(() => {});
        }
        if (!err.needsLogin) $('err').scrollIntoView({block:'center'});
      }
    } finally {
      sending = false; controls.forEach(node => node.disabled = false);
      set('submitBtn',action);
    }
  });
  // Ranking is a separate, read-only enhancement. A slow or failed lookup
  // must never prevent students from seeing their grade or trigger a resubmit.
  async function showStanding(s) {
    const code = !s.practice && s.result.set_code;
    const id = profile?.id;
    const current = () => s === sheet && id && id === profile?.id && id === S.profile?.id;
    if (!current() || !code || !$('hwStanding') || !window.LearnAPI?.call) return;
    const area = $('hwClassRank');
    $('scoreLink').href = '/app#scores/' + encodeURIComponent(code);
    $('hwStanding').hidden = false;
    set('hwClassRank','반 등수를 확인하고 있어요.');
    try {
      const {items} = await window.LearnAPI.call('dashboard');
      if (!current()) return;
      area.replaceChildren();
      for (const item of items) {
        if (item.kind !== 'homework' || item.set_code !== code) continue;
        const {rank,participants,score} = item.result || {};
        const ranked = Number.isInteger(rank) && Number.isInteger(participants) && rank > 0 && rank <= participants;
        if (!ranked && !Number.isFinite(score)) continue;
        const row = element('div','hw-ranking');
        row.append(element('small','',[item.class_name,'첫 제출 기준'].filter(Boolean).join(' · ')));
        if (Number.isFinite(score)) row.append(element('strong','',score + '점'));
        if (ranked) row.append(element('strong','',(item.result.tied?'공동 ':'') + rank + '등'),' / 제출 ' + participants + '명');
        area.append(row);
      }
      if (!area.children.length) set('hwClassRank','첫 제출 성적은 내 성적에서 확인해 주세요.');
    } catch {
      if (current()) set('hwClassRank','제출은 완료됐어요. 등수는 내 성적에서 다시 확인해 주세요.');
    }
  }
  function showResult(s) {
    const {score,total,wrong_questions:wrong} = s.result;
    step(3); display('omrWrap',false); inform(''); $('hwProgress').hidden = true;
    set('modeLabel',s.mode + ' 완료');
    set('resultTitle',s.parent ? '이번 복습 정답 수' : s.practice ? '개인 연습 정답 수' : '첫 제출 정답 수');
    $('scoreLabel').replaceChildren(String(score),element('span','',' / ' + total));
    set('studentWrongCount',wrong.length ? '오답 ' + wrong.length + '개' : '모두 정답');
    $('studentWrongCount').classList.toggle('is-perfect',!wrong.length);
    $('wrongList').replaceChildren();
    if (!wrong.length) $('wrongList').append(element('b','perfect-msg',pick(s.parent ? RETRY_PERFECT_MSGS : PERFECT_MSGS)));
    else {
      const missed = s.rows.filter(r => wrong.includes(r.question_no)).map(r => r.is_plus ? '이감+' : r.question_no + '번');
      const rest = missed.length > 5 ? ' 외 ' + (missed.length - 5) + '개' : '';
      set('wrongList','오답 · ' + missed.slice(0,5).join(', ') + rest);
    }
    $('retryBtn').hidden = !wrong.length;
    $('againBtn').hidden = !!wrong.length;
    $('reasonReceipt').hidden = !s.required || !!wrong.length;
    $('askNumbers').hidden = false;
    if (wrong.length && !$('askText').value.trim()) $('askFold').open = false;
    $('correctQuestions').hidden = wrong.length === total;
    $('correctQuestions').open = !wrong.length;
    for (const {question_no:n,is_plus} of s.rows) {
      const correct = !wrong.includes(n);
      const chip = element('button','question-number',is_plus ? '이감+' : String(n));
      chip.type = 'button'; chip.setAttribute('aria-pressed','false');
      chip.setAttribute('aria-label',(is_plus ? '이감+' : n + '번') + ' 질문하기');
      chip.addEventListener('click',() => selectQuestion(n,chip));
      $(correct ? 'correctNumbers' : 'wrongQuestions').append(chip);
    }
    updateQuestion(); questionMode(s.mock && !s.parent);
    $('result').classList.add('show');
    $('result').focus({preventScroll:true}); $('result').scrollIntoView({block:'start'});
  }
  function again(retry) {
    if (!sheet?.result || sending || asking || !abandonExtras()) return;
    const parent = retry ? sheet.result : null;
    const practice = sheet.practice || !retry;
    const draft = read(draftKey(sheet.ex,parent,practice));
    if (draft && !confirm('미제출 초안이 있어요. 이어서 풀까요?')) return;
    begin({...sheet,practice},parent,draft);
    if (retry && !draft) storeDraft();
  }
  on('retryBtn',() => again(true)); on('againBtn',() => again(false));
  function selectQuestion(number,chip) {
    if ((!sheet?.result && !historyQuestion) || asking) return;
    if (number && askingNo !== number && $('askText').value.trim() &&
        !confirm('작성 중인 질문을 이 문항에 연결할까요?')) return;
    selectedChip?.setAttribute('aria-pressed','false');
    selectedChip = chip;
    selectedChip?.setAttribute('aria-pressed','true');
    askingNo = number;
    if (!number) historyQuestion = null;
    $('askMsg').style.display = 'none';
    updateQuestion();
    $('askFold').open = true; focus($('askText'));
  }
  on('clearQuestion',() => selectQuestion(null,null));
  function questionLabel() {
    if (historyQuestion && askingNo) return historyQuestion.label + ' · ' + askingNo + '번';
    if (!sheet) return '';
    return M.label(sheet.ex,!!sheet.parent) + (askingNo ? ' · ' + askingNo + '번' : '');
  }
  function updateQuestion() {
    $('clearQuestion').hidden = !askingNo;
    set('questionScope',questionLabel());
    set('askCount',$('askText').value.length + ' / 1000');
  }
  on('askText',updateQuestion,'input');
  on('askBtn',async () => {
    const name = sheet?.name || student(), question = $('askText').value.trim();
    if (asking) return;
    function message(text,ok = false) {
      $('askMsg').className = 'msg ' + (ok ? 'ok' : 'err');
      set('askMsg',text); display('askMsg',true);
    }
    if (!name || !profile) return;
    if (!question) return message('질문 내용을 입력해 주세요.');
    const s = sheet;
    asking = true;
    $('askBtn').disabled = $('askText').disabled = true;
    set('askBtn','보내는 중…');
    try {
      await post({type:'question',student_name:name,question,label:questionLabel(),
        submission_id:askingNo ? (s?.result?.submission_id || historyQuestion?.id || null) : null,question_no:askingNo});
      if (sheet !== s || student() !== name) return;
      selectedChip?.setAttribute('aria-pressed','false'); selectedChip = null;
      $('askText').value = ''; askingNo = null; historyQuestion = null; updateQuestion(); message(ASK_DONE,true);
    } catch (err) {
      if (sheet === s) message(requestError(err));
    } finally {
      asking = false; $('askBtn').disabled = $('askText').disabled = false; set('askBtn','질문 보내기');
    }
  });
  let hiddenSince = 0;
  document.addEventListener('visibilitychange',() => {
    if (document.hidden) { hiddenSince = Date.now(); storeDraft(); }
    else if (hiddenSince && Date.now()-hiddenSince >= 60000) {
      hiddenSince = 0;
      if (profile && !sheet && !$('askText').value.trim()) loadHelp();
      // Never rebuild a live answer sheet or its time fields on resume.
    }
  });
  window.addEventListener('pagehide',storeDraft);
  window.addEventListener('beforeunload',e => {
    if (!storeDraft() || $('askText').value.trim()) {
      e.preventDefault(); e.returnValue = '';
    }
  });
  async function start() {
    modeView('range');
    $('studentContent').hidden = true;
    $('chooseExercise').disabled = true;
    await S.mount({required:true,onChange:changeProfile,
      onUnavailable:() => changeProfile(null),onBeforeLogout:window.canLeaveGrading});
  }
  start().catch(() => changeProfile(null));
})();
