/* A loaded answer sheet is immutable until the student explicitly changes assignments.
   All operations below use that selection, never values left in a hidden selector. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  if (!$('omr') && document.body?.classList?.contains('page-notebox')) return;
  const S = window.StudentSession, M = window.HomeworkModel, Reasons = window.StudentReasons;
  const hooks = [
    'studentSession','omr','chooseExercise','guestName','loadMessage','retryLoad','lookup','lookupMessage',
    'hwAssignments','hwAssignmentList','sectionOpen','setOpen','activeSelection','changeExercise','modeLabel',
    'restorePanel','restoreText','restoreDraft','deleteDraft','draftMessage','answerHelp','hwProgress',
    'jumpMissing','progressLabel','progressCount','submittedAnswers','answerReview','keepHeading',
    'keepTopic','keepNoteHelp','keepExtra','keepCorrectChips','keepAsk','questionScope','reasonReceipt'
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
    link.href = '/homework?refresh=' + Date.now();
    link.target = '_blank'; link.rel = 'noopener';
    link.textContent = '새 탭에서 채점 화면 열기';
    link.style.textDecoration = 'underline';
    notice.append(link);
    const host = $('studentContent') || document.body;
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
  const student = () => $('name').value.trim();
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
  let sheet = null, target = null, askingNo = null, version = 0, guestVersion = 0, catalogVersion = 0;
  let expanded = false, sending = false, saving = false, checked = false;
  let mode = 'range', asking = false;
  let linkedCode = location.search ? new URLSearchParams(location.search).get('set') : null;
  const allowed = material => !material || S.canShowMaterial(material);
  const savedNotes = new Set();
  const partsReady = Promise.resolve().then(loadMockParts).catch(() => {});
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
    if (mock && ASK_MOCK) $('askFold').open = true;
  }
  function goToHelp() {
    const id = location.hash.slice(1);
    if (!['askFold','guideDetails','habitDetails','installDetails'].includes(id)) return;
    const box = $(id);
    box.open = true;
    box.scrollIntoView({block:'start'});
  }
  window.addEventListener('hashchange',goToHelp);
  document.querySelectorAll('a[href="#guideDetails"]').forEach(a => a.addEventListener('click',() => {
    $('guideDetails').open = true;
  }));
  function loadHelp() {
    Promise.allSettled([loadGuide(),loadHabit(),loadPerfectMsgs(),loadSongs(),loadAskBox(),loadMockExamples()])
      .then(() => {
        questionMode(!!sheet?.result && sheet.mock && !sheet.parent);
        if (location.hash === '#habitDetails' && !sheet) goToHelp();
      });
  }
  const owner = name => profile?.id ? 'account:' + profile.id : 'guest:' + name;
  const draftKey = (name,ex) => 'hw-v3:' + JSON.stringify([owner(name),M.key(ex)]);
  const recentKey = name => 'hw-latest-v3:' + owner(name);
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
    const key = draftKey(s.name,s.ex);
    const saved = write(key,{answers:s.answers,reasons:s.reasons,times:s.times,mock:s.mock,parent:s.parent,pending:s.pending})
      && write(recentKey(s.name),{key,selection:s.selection,label:s.ex.label});
    if (!saved) inform('이 브라우저에서는 초안을 저장할 수 없어요. 채점 전까지 이 화면을 유지해 주세요.');
    return saved;
  }
  function forgetDraft(name,key) {
    write(key,null);
    if (read(recentKey(name))?.key === key) write(recentKey(name),null);
  }
  function resumePrompt() {
    const draft = student() && read(recentKey(student()));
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
    const previous = $('mSel').value, last = student() ? read('hw-recent:' + owner(student())) : null;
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
    $('setSelect').replaceChildren(new Option('과제를 선택해 주세요',''),
      ...sets.map(s => new Option(s.title || s.set_code,s.set_code)));
    display('tabs',!!sets.length,'flex');
    if (!sets.length && mode === 'set') modeView('range');
    const list = $('hwAssignmentList'); list.replaceChildren();
    $('hwAssignments').hidden = !!sheet || !visible.length;
    const priority = {pending:0,retry:1,submitted:2};
    visible.sort((a,b) => (priority[a.status] || 0) - (priority[b.status] || 0));
    const completed = element('details','hw-done');
    const done = visible.filter(a => a.status === 'submitted').length;
    completed.append(element('summary','', '제출 완료 ' + done + '개'));
    for (const item of visible) {
      const button = element('button','hw-assignment');
      button.type = 'button';
      button.dataset.status = item.status || 'pending';
      const caption = element('span','hw-assignment-title',item.title || item.set_code);
      const due = item.due_at && new Date(item.due_at);
      if (due && Number.isFinite(+due)) caption.append(element('small','',new Intl.DateTimeFormat('ko-KR',
        {timeZone:'Asia/Seoul',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(due) + '까지'));
      const status = {submitted:'제출 완료',retry:'오답 ' + (item.remaining || '') + '개',pending:'미제출'}[item.status] || '열기';
      button.append(caption,element('span','hw-badge',status));
      button.addEventListener('click',() => open(item));
      if (item.retry_parent?.wrong_questions?.length) {
        const row = element('div','hw-retry-assignment');
        const retry = element('button','btn ghost','오답만 풀기');
        retry.type = 'button'; retry.setAttribute('aria-label',item.title + ' 오답만 풀기');
        retry.addEventListener('click',() => open(item,false,true));
        button.setAttribute('aria-label',item.title + ' 전체 다시 풀기');
        row.append(button,retry); list.append(row);
      } else (item.status === 'submitted' ? completed : list).append(button);
    }
    if (done) list.append(completed);
  }
  async function guestLookup(restoring = false) {
    if (profile) return;
    const name = student(), v = ++guestVersion;
    if (!name) { $('name').focus(); set('lookupMessage','이름을 먼저 입력해 주세요.'); return; }
    $('lookup').disabled = true;
    try {
      const mine = await S.guestSets(name);
      if (guestVersion !== v || name !== student() || profile) return;
      assigned = mine || []; assignmentList();
      if (restoring) { set('lookupMessage',''); return; }
      set('lookupMessage',assigned.length ? '위에서 과제를 골라 주세요. 선생님께 확인번호를 받으면 로그인할 수 있어요.' :
        '표시할 과제가 없어요. 확인번호가 있으면 로그인해 주세요.');
      if (assigned.length) $('hwAssignments').scrollIntoView({block:'center'});
    } catch {
      if (guestVersion !== v) return;
      if (restoring) throw Error('과제 목록을 불러오지 못했어요. 초안은 그대로 있어요. 연결을 확인하고 다시 이어서 풀어 주세요.');
      set('lookupMessage',offline);
    } finally { $('lookup').disabled = false; }
  }
  async function inventory() {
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
    if (!catalog.length && sets.length) modeView('set');
    // Deep links identify an assignment, never a student. Resolve against the
    // authenticated roster once, and only after the normal picker is ready.
    if (linkedCode && !sheet && profile?.id && S.profile?.id === profile.id) {
      const selection = assigned.find(item => item.set_code === linkedCode && allowed(item.material));
      linkedCode = null;
      if (selection) await open(selection);
      else if ($('linkedHomeworkNotice')) {
        set('linkedHomeworkNotice','이 과제를 열 수 없어요. 내 과제 목록에서 다시 선택해 주세요.');
        $('linkedHomeworkNotice').hidden = false;
      }
    }
  }
  function changeProfile(next) {
    const same = profile && next && next.name === profile.name;
    const continuing = next && sheet && next.name === sheet.name;
    ++guestVersion;
    if (!same && !continuing && (profile || sheet || (next && student() !== next.name))) {
      storeDraft(); reset(); $('askText').value = ''; updateQuestion();
    }
    if (continuing && !same && hasWork(sheet)) forgetDraft(sheet.name,draftKey(sheet.name,sheet.ex));
    profile = next;
    if (continuing && !same) storeDraft();
    $('restorePanel').hidden = true; set('restoreText','');
    $('name').readOnly = !!next;
    $('name').value = next?.name || '';
    $('guestName').hidden = !!next;
    if ($('linkedHomeworkNotice')) $('linkedHomeworkNotice').hidden = true;
    if (linkedCode && !next && !sheet) S.prompt();
    $('mSel').replaceChildren();
    set('lookupMessage',''); expanded = false; assigned = next?.assignments || [];
    if (!same) { publicSets = []; catalog = []; }
    assignmentList();
    inventory().catch(() => {
      $('chooseExercise').disabled = false; set('loadMessage',offline); $('retryLoad').hidden = false;
    });
    if (continuing && !same) focus(sheet.result && target ? $('keepSave') : sheet.result ? $('result') : $('submitBtn'));
  }
  on('name',() => {
    ++guestVersion; assigned = []; assignmentList(); set('lookupMessage',''); resumePrompt();
  },'input');
  on('name',e => { if (e.key === 'Enter') guestLookup(); },'keydown');
  on('lookup',() => guestLookup());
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
    const last = read(recentKey(student()));
    if (last) return open(last.selection,true);
  });
  on('deleteDraft',() => {
    const name = student(), recent = read(recentKey(name));
    if (recent && confirm('저장된 미제출 초안을 삭제할까요?')) {
      forgetDraft(name,recent.key); resumePrompt();
    }
  });
  async function open(selection, resume = false, lastWrong = false) {
    if (sheet || sending || $('chooseExercise').disabled) return;
    error(''); inform('');
    const name = student();
    if (!name) { $('name').focus(); return error('이름을 입력해 주세요.'); }
    if (!selection) return error('과제를 먼저 선택해 주세요.');
    if (asking) return;
    if ($('askText').value.trim() && !confirm('작성 중인 질문을 선택한 과제에 연결할까요?')) return;
    const v = ++version;
    $('chooseExercise').disabled = true;
    set('loadMessage','문항을 확인하고 있어요.');
    try {
      if (selection.set_code) {
        if (resume && !profile && !sets.some(s => s.set_code === selection.set_code)) await guestLookup(true);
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
      const draft = read(draftKey(name,ex));
      // A registered set can load even when the separate textbook catalog is offline.
      // Keep timing fields from the draft so a retry sends the same answers and times.
      const mock = draft?.mock === true || Object.keys(draft?.times || {}).length > 0 ||
        catalog.some(row => row.material === material && row.category === '실전 모의고사');
      if (mock) await partsReady;
      if (version !== v || name !== student()) return;
      if (resume && !draft) throw Error('문항 구성이 달라졌어요. 과제를 다시 선택해 주세요.');
      if (draft && !resume && !confirm('이 과제에 미제출 초안이 있어요. 이어서 풀까요? 취소하면 과제 선택으로 돌아가요.')) return;
      const parent = draft ? draft.parent : lastWrong ? selection.retry_parent : null;
      if (lastWrong && !draft && !parent?.submission_id) throw Error('이전 제출을 불러오지 못했어요. 과제 목록을 다시 확인해 주세요.');
      const {retry_parent, ...selectionSnapshot} = selection;
      begin({name,ex,selection:selectionSnapshot,mock},parent,draft);
      if (parent && !draft) storeDraft();
    } catch (err) { if (version === v) error(requestError(err)); }
    finally { if (v === version) { $('chooseExercise').disabled = false; set('loadMessage',''); } }
  }
  function clearResult() {
    $('result').classList.remove('show');
    if ($('hwStanding')) {
      $('hwStanding').hidden = true;
      $('hwClassRank').replaceChildren();
    }
    $('submittedAnswers').open = false; $('answerReview').replaceChildren();
    $('keepForm').classList.remove('show');
    $('keepNote').value = ''; set('keepFormMsg','');
    $('keepExtra').open = false;
    target = null; askingNo = null; savedNotes.clear();
    $('askMsg').style.display = 'none';
    questionMode(false); error('');
  }
  function reset() {
    ++version; sheet = null; clearResult();
    $('omr').replaceChildren(); $('partGrid').replaceChildren();
    $('keepChips').replaceChildren(); $('keepCorrectChips').replaceChildren();
    set('studentSelection',''); set('scoreLabel',''); set('wrongList','');
    $('chooseExercise').disabled = false; $('chooseExercise').hidden = false;
    $('activeSelection').hidden = true; $('hwProgress').hidden = true;
    display('omrWrap',false); inform(''); step(1); updateQuestion();
    assignmentList(); resumePrompt();
  }
  function abandonExtras() {
    const hasText = $('askText').value.trim() || $('keepNote').value.trim();
    if (hasText && !confirm('보내지 않은 질문이나 저장하지 않은 메모를 지우고 이동할까요?')) return false;
    $('askText').value = ''; $('keepNote').value = '';
    return true;
  }
  on('changeExercise',() => {
    if (sending || saving || asking) return;
    if (hasWork(sheet)) {
      const saved = storeDraft();
      if (!confirm(saved ? '과제를 변경할까요? 이 탭에서 다시 열면 초안을 이어서 풀 수 있어요.' :
        '초안을 저장할 수 없어서 과제를 바꾸면 입력 내용이 사라져요. 그래도 변경할까요?')) return;
    }
    if (!abandonExtras()) return;
    reset(); $('chooseExercise').scrollIntoView({block:'start'});
  });
  function begin(base,parent,draft) {
    const {name,ex,selection,mock} = base;
    const rows = M.activeRows(ex,parent);
    const required = window.PpajakReasoningCore.isTarget(ex.material);
    const s = {name,ex,selection,mock,parent,rows,required,result:null,
      answers:draft?.answers || Array(rows.length).fill(null),reasons:draft?.reasons || {},
      times:draft?.times || {},pending:draft?.pending || null};
    if (s.answers.length !== rows.length) throw Error('저장한 답안과 현재 문항 수가 달라요.');
    sheet = s; checked = false; clearResult(); updateQuestion();
    linkedCode = null;
    if ($('linkedHomeworkNotice')) $('linkedHomeworkNotice').hidden = true;
    $('activeSelection').hidden = false;
    $('chooseExercise').hidden = true; $('restorePanel').hidden = true; $('hwAssignments').hidden = true;
    set('modeLabel',name + ' · ' + (parent ? '오답 재풀이' : '선택한 과제'));
    set('studentSelection',ex.label); set('progressLabel',ex.label);
    set('studentAnswerTitle',parent ? '오답 다시 풀기' : '답안 입력');
    set('answerHelp',required ? (parent ? '처음 판단에서 놓친 점과 지금 고른 답의 근거를 적어 주세요.' :
      '각 문항의 답을 고르고 선택한 근거를 짧게 적어 주세요.') :
      '각 문항의 답을 눌러 주세요. 다른 번호를 누르면 바꿀 수 있어요.');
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
      if (required) Reasons.fields(row,n,parent,s.reasons[n]);
      fragment.append(row);
    });
    omr.append(fragment);
    timesView(s);
    $('hwProgress').hidden = rows.length < 6 && !required;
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
    if (!checked) return;
    const blank = !row.querySelector('.bubble.on');
    const qno = row.querySelector('.qno');
    row.classList.toggle('is-missing',blank);
    if (blank) qno.dataset.status = '미입력'; else delete qno.dataset.status;
    row.querySelector('.bubbles').setAttribute('aria-label',(qno.textContent === '이감+' ? '이감 플러스 문항' : qno.textContent + '번 문항') + (blank ? ', 미입력' : ''));
    row.querySelectorAll('textarea').forEach(input => input.setAttribute('aria-invalid',String(!input.value.trim())));
  }
  function progress() {
    const {rows,answers,reasons,required,parent} = sheet;
    const p = M.progress(rows,answers,reasons,required,!!parent);
    const count = '답 ' + p.answered + '/' + p.total + (required ? ' · 근거 ' + p.explained + '/' + p.total : '');
    set('studentAnswerCount',count); set('progressCount',count);
    set('jumpMissing',p.first < 0 ? '채점으로' : '첫 빈칸');
    $('studentAnswerProgress').style.width = (required ? (p.answered + p.explained)/2 : p.answered) / p.total * 100 + '%';
    return p;
  }
  function jump() {
    const p = progress();
    if (p.first < 0) {
      const targetNode = sheet.mock && !sheet.parent ? $('partGrid').querySelector('input') : null;
      focus(targetNode || $('submitBtn')); return;
    }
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
    if (profile || S.profile) { storeDraft(); S.expire(); }
    S.prompt();
    throw Object.assign(Error('확인번호로 로그인한 뒤 다시 시도해 주세요.'),{needsLogin:true});
  }
  async function post(body) {
    const payload = S.withSession(body);
    // Never fall back to an anonymous submission after losing a signed-in session.
    if (profile && (!profile.id || S.profile?.id !== profile.id || !payload.session_token)) requireLogin();
    const res = await fetch(window.SUPABASE_URL + '/functions/v1/study-grade-v2',{
      method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer ' + window.SUPABASE_ANON_KEY},
      signal:window.AbortSignal?.timeout?.(35000),body:JSON.stringify(payload)
    });
    const result = await res.json().catch(() => null);
    if (res.status === 401) requireLogin();
    if (!res.ok || !result) throw Error(result?.error || offline);
    return result;
  }
  on('submitBtn',async () => {
    const s = sheet;
    if (!s || s.result || sending) return;
    error('');
    if (progress().first >= 0) {
      error('입력하지 않은 답이나 근거를 확인해 주세요.'); jump(); return;
    }
    const times = {};
    if (s.mock && !s.parent) {
      for (const field of $('partGrid').querySelectorAll('input')) {
        if (!field.checkValidity()) { field.reportValidity(); return; }
        if (+field.value > 0) times[field.dataset.nm] = +field.value;
      }
    }
    sending = true;
    const controls = [...$('omrWrap').querySelectorAll('button,textarea,input'),$('changeExercise')];
    controls.forEach(node => node.disabled = true);
    set('submitBtn','채점 중…');
    try {
      const thoughts = s.required ? Reasons.collect(s.rows,s.reasons,s.parent) : null;
      const body = M.grade(s.ex,s.rows,s.name,s.answers,s.parent,times,thoughts);
      const {request,pending} = M.prepare(body,s.pending);
      s.pending = pending; storeDraft();
      const response = await post(request);
      if (s !== sheet) return;
      if (!response.submission_id || !Array.isArray(response.wrong_questions) || response.total !== s.rows.length ||
          (s.required && !response.reasoning_saved)) throw Error('제출 결과를 확인하지 못했어요. 같은 답안으로 다시 시도해 주세요.');
      s.result = {...response,items:thoughts ? Reasons.receipt(thoughts.items,s.answers,s.parent) : []};
      s.pending = null;
      forgetDraft(s.name,draftKey(s.name,s.ex));
      write('hw-recent:' + owner(s.name),{material:s.ex.material,chapter:s.ex.chapter});
      showResult(s);
      showStanding(s);
      if (profile && (response.set_code || s.ex.set_code)) S.refresh().catch(() => {});
    } catch (err) {
      if (s === sheet) {
        error(requestError(err)); if (!err.needsLogin) $('err').scrollIntoView({block:'center'});
      }
    } finally {
      sending = false; controls.forEach(node => node.disabled = false);
      set('submitBtn','채점하기');
    }
  });
  // Ranking is a separate, read-only enhancement. A slow or failed lookup
  // must never prevent students from seeing their grade or trigger a resubmit.
  async function showStanding(s) {
    const code = s.result.set_code || s.ex.set_code;
    const id = profile?.id;
    const current = () => s === sheet && id && id === profile?.id && id === S.profile?.id;
    if (!current() || !code || !$('hwStanding') || !window.LearnAPI?.call) return;
    const area = $('hwClassRank');
    $('hwStanding').hidden = false;
    set('hwClassRank','반 등수를 확인하고 있어요.');
    try {
      const {items} = await window.LearnAPI.call('dashboard');
      if (!current()) return;
      area.replaceChildren();
      for (const item of items) {
        if (item.kind !== 'homework' || item.set_code !== code) continue;
        const {rank,participants} = item.result || {};
        if (!Number.isInteger(rank) || !Number.isInteger(participants) || rank < 1 || rank > participants) continue;
        const row = element('div','hw-ranking');
        row.append(element('small','',[item.class_name,'첫 제출 기준'].filter(Boolean).join(' · ')),
          element('strong','',(item.result.tied?'공동 ':'') + rank + '등'),' / 제출 ' + participants + '명');
        area.append(row);
      }
    } catch {
      if (current()) set('hwClassRank','제출은 완료됐어요. 등수는 내 성적에서 다시 확인해 주세요.');
    }
  }
  function showResult(s) {
    const {score,total,wrong_questions:wrong} = s.result;
    step(3); display('omrWrap',false); inform(''); $('hwProgress').hidden = true;
    $('scoreLabel').replaceChildren(String(score),element('span','',' / ' + total));
    set('studentWrongCount',wrong.length ? '오답 ' + wrong.length + '개' : '모두 정답');
    $('studentWrongCount').classList.toggle('is-perfect',!wrong.length);
    $('wrongList').replaceChildren();
    if (!wrong.length) $('wrongList').append(element('b','perfect-msg',pick(s.parent ? RETRY_PERFECT_MSGS : PERFECT_MSGS)));
    $('retryBtn').hidden = !wrong.length;
    $('reasonReceipt').hidden = !s.required;
    $('keepHeading').hidden = $('keepLead').hidden = !wrong.length;
    $('keepExtra').hidden = wrong.length === total;
    $('keepChips').replaceChildren(); $('keepCorrectChips').replaceChildren();
    for (const [i,{question_no:n,is_plus}] of s.rows.entries()) {
      const correct = !wrong.includes(n);
      const item = element('div',correct ? '' : 'review-wrong');
      const questionNo = is_plus ? '이감+' : n + '번';
      item.append(element('span','',questionNo),element('strong','',['①','②','③','④','⑤'][s.answers[i]-1]),
        element('span','',correct ? '정답' : '오답'));
      $('answerReview').append(item);
      const chip = element('button','keep-chip',is_plus ? '이감+' : String(n));
      chip.type = 'button'; chip.setAttribute('aria-pressed','false');
      chip.setAttribute('aria-label',(is_plus ? '이감+' : n + '번') + ' 메모 또는 질문');
      chip.addEventListener('click',() => selectQuestion(n,correct,chip));
      $(correct ? 'keepCorrectChips' : 'keepChips').append(chip);
    }
    if (!wrong.length) renderSong(); else display('songCard',false);
    updateQuestion(); questionMode(s.mock && !s.parent);
    $('result').classList.add('show');
    $('result').focus({preventScroll:true}); $('result').scrollIntoView({block:'start'});
  }
  function again(retry) {
    if (!sheet?.result || sending || saving || asking || !abandonExtras()) return;
    begin(sheet,retry ? sheet.result : null);
    if (retry) storeDraft();
  }
  on('retryBtn',() => again(true)); on('againBtn',() => again(false));
  function closeQuestion(force = false) {
    if (!force && (saving || ($('keepNote').value.trim() && !confirm('저장하지 않은 메모를 지울까요?')))) return false;
    if (target) {
      target.chip.classList.remove('on');
      target.chip.setAttribute('aria-pressed','false');
    }
    target = null; $('keepForm').classList.remove('show'); $('keepNote').value = '';
    return true;
  }
  function selectQuestion(n,correct,chip) {
    if (!sheet?.result || saving || target?.no === n || !closeQuestion()) return;
    target = {no:n,correct,chip};
    chip.classList.add('on'); chip.setAttribute('aria-pressed','true');
    const saved = savedNotes.has(n);
    set('keepTopic',chip.textContent + (chip.textContent === '이감+' ? '' : '번') + (correct ? ' · 맞았지만 헷갈렸던 문제' : ' · 오답'));
    $('keepSave').hidden = $('keepNote').hidden = $('keepNoteHelp').hidden = saved;
    set('keepFormMsg',saved ? '보관함에 담은 문항이에요.' : '');
    $('keepForm').classList.add('show');
    focus(saved ? $('keepAsk') : $('keepNote'));
  }
  on('keepCancel',() => closeQuestion());
  on('keepSave',async () => {
    const s = sheet, t = target;
    if (!s?.result || !t || saving || savedNotes.has(t.no)) return;
    if (!profile || profile.name !== s.name) {
      set('keepFormMsg','보관함에 담으려면 채점할 때 쓴 이름과 확인번호로 로그인해 주세요.');
      S.prompt(); return;
    }
    if ($('keepNote').value.length > 500) {
      set('keepFormMsg','메모를 500자 이내로 줄여 주세요.'); focus($('keepNote')); return;
    }
    saving = true;
    const controls = ['keepSave','keepNote','keepCancel','keepAsk','againBtn','retryBtn','changeExercise'];
    controls.forEach(id => $(id).disabled = true); set('keepSave','담는 중…');
    try {
      const payload = M.note(s.ex,s.rows,s.result,s.name,t.no,t.correct,!!s.parent,$('keepNote').value);
      const response = await S.call(payload);
      if (sheet !== s || target !== t) return;
      if (!response.ok) throw Error(response.data?.error || offline);
      savedNotes.add(t.no); t.chip.classList.add('done');
      closeQuestion(true); set('keepFormMsg','보관함에 담았어요.');
    } catch (err) {
      if (s === sheet) set('keepFormMsg',requestError(err));
    } finally {
      saving = false; controls.forEach(id => $(id).disabled = false); set('keepSave','보관함에 담기');
    }
  });
  function questionLabel() {
    if (!sheet) return '';
    return M.label(sheet.ex,!!sheet.parent) + (askingNo ? ' · ' + askingNo + '번' : '');
  }
  function updateQuestion() {
    set('questionScope',questionLabel());
    set('askCount',$('askText').value.length + ' / 1000');
  }
  on('keepAsk',() => {
    if (!target || asking) return;
    if (askingNo !== target.no && $('askText').value.trim() &&
        !confirm('작성 중인 질문을 이 문항에 연결할까요?')) return;
    askingNo = target.no; updateQuestion();
    $('askFold').open = true; focus($('askText'));
  });
  on('askText',updateQuestion,'input');
  on('askBtn',async () => {
    const name = sheet?.name || student(), question = $('askText').value.trim();
    if (asking) return;
    function message(text,ok = false) {
      $('askMsg').className = 'msg ' + (ok ? 'ok' : 'err');
      set('askMsg',text); display('askMsg',true);
    }
    if (!name) { message('이름을 먼저 입력해 주세요.'); $('name').focus(); return; }
    if (!question) return message('질문 내용을 입력해 주세요.');
    const s = sheet;
    asking = true;
    $('askBtn').disabled = $('askText').disabled = true;
    set('askBtn','보내는 중…');
    try {
      await post({type:'question',student_name:name,question,label:questionLabel(),
        submission_id:s?.result?.submission_id || null,question_no:askingNo});
      if (sheet !== s || student() !== name) return;
      $('askText').value = ''; askingNo = null; updateQuestion(); message(ASK_DONE,true);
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
      if (!sheet && !$('askText').value.trim()) loadHelp();
      // Never rebuild a live answer sheet or its time fields on resume.
    }
  });
  window.addEventListener('pagehide',storeDraft);
  window.addEventListener('beforeunload',e => {
    if (!storeDraft() || $('askText').value.trim() || $('keepNote').value.trim()) {
      e.preventDefault(); e.returnValue = '';
    }
  });
  async function start() {
    modeView('range'); goToHelp(); loadHelp();
    $('chooseExercise').disabled = true;
    await S.mount({onChange:changeProfile,onUnavailable:() => {
      $('chooseExercise').disabled = true;
      set('loadMessage','위에서 로그인 상태를 다시 확인해 주세요.');
    },onBeforeLogout:async () => {
      if (sending || saving || asking) return false;
      if (!storeDraft() && !confirm('답안 초안을 저장할 수 없어요. 그래도 로그아웃할까요?')) return false;
      return abandonExtras();
    }});
  }
  start().catch(err => {
    $('chooseExercise').disabled = false; set('loadMessage',requestError(err));
    $('retryLoad').hidden = false; on('retryLoad',() => location.reload());
  });
})();
