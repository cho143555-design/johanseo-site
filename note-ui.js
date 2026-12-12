/* The session client owns identity. Only unsaved, student-specific drafts live in this tab. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const buttons = [...document.querySelectorAll('[data-note-filter]')];
  const list = $('nbList');
  let owner = null, epoch = 0, filter = 'live', loading = false, loaded = false;
  const cards = new Map();
  const dirty = () => [...cards.values()].some(c => c.dirty());
  const writing = () => [...cards.values()].some(c => c.busy);
  const status = (message, bad = false) => {
    $('nbStatus').textContent = message;
    $('nbStatus').classList.toggle('failed', bad);
  };
  const source = note => {
    const label = String(note.source_label || '').trim();
    const origin = [note.material, note.chapter, note.section].filter(Boolean).join(' · ');
    if (!note.submission_id && note.section && origin && !label.includes(note.section)) return origin;
    return (label.includes('과제를 선택하세요') ? '' : label) || origin || '등록된 과제';
  };
  // A session timeout can close the editor even in browsers that block storage.
  // Keep those drafts in this page only, scoped to the verified student and note.
  const pendingDrafts = new Map();
  const draft = {
    read(key) {
      if (pendingDrafts.has(key)) return pendingDrafts.get(key);
      try { return sessionStorage.getItem(key); } catch { return null; }
    },
    set(key, value) {
      try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, value);
        pendingDrafts.delete(key);
        return true;
      } catch { pendingDrafts.set(key, value); return false; }
    }
  };
  async function call(payload) {
    let result;
    try { result = await StudentSession.call(payload); }
    catch { throw new Error('연결을 확인한 뒤 다시 시도해 주세요.'); }
    if (!result?.ok) throw new Error(result?.data?.error || '요청을 완료하지 못했어요. 다시 시도해 주세요.');
    return result.data;
  }
  function filters() {
    const material = $('nbMaterial').value, kind = $('nbKind').value;
    const query = $('nbSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const filtered = !!(material || kind || query.length);
    let visible = 0, done = 0, live = 0;
    for (const c of cards.values()) {
      const item = c.note;
      const text = [source(item), item.material, c.number, c.input.value].join(' ').toLowerCase();
      const match = (!material || material === item.material)
        && (!kind || kind === (item.was_correct ? 'unsure' : 'wrong'))
        && query.every(word => text.includes(word));
      if (match) item.resolved ? done++ : live++;
      c.row.hidden = !match || Boolean(item.resolved) !== (filter === 'done');
      if (!c.row.hidden) visible++;
    }
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.noteFilter === filter)));
    $('studentLiveCount').textContent = live;
    $('studentDoneCount').textContent = done;
    $('nbFilters').hidden = !cards.size;
    $('nbMatch').hidden = !filtered || !cards.size;
    $('nbMatches').textContent = '검색 결과 ' + visible + '문제';
    $('nbEmpty').hidden = !loaded || !!visible;
    if (visible || !loaded) return;
    const empty = !cards.size ? ['아직 담은 문제가 없어요.', '과제 채점 후 다시 풀고 싶은 문항을 골라 보세요.']
      : filtered ? ['조건에 맞는 문제가 없어요.', '다른 검색어를 쓰거나 필터를 초기화해 보세요.']
      : filter === 'live' ? ['다시 볼 문제를 모두 확인했어요.', '복습 완료에서 이전 문제를 다시 볼 수 있어요.']
      : ['아직 복습을 마친 문제가 없어요.', '다시 볼 문제에서 복습을 마친 뒤 복습 완료를 눌러 주세요.'];
    $('nbEmptyTitle').textContent = empty[0];
    $('nbEmptyHelp').textContent = empty[1];
    $('nbStart').hidden = !!cards.size;
  }
  function clearFilters() {
    $('nbMaterial').value = $('nbKind').value = $('nbSearch').value = '';
    filters();
  }
  function fillMaterials() {
    const current = $('nbMaterial').value;
    const materials = [...new Set([...cards.values()].map(c => c.note.material).filter(Boolean))];
    $('nbMaterial').replaceChildren(new Option('모든 교재', ''),
      ...materials.sort((a,b) => a.localeCompare(b, 'ko')).map(m => new Option(m, m)));
    if (materials.includes(current)) $('nbMaterial').value = current;
  }
  buttons.forEach(b => b.addEventListener('click', () => { filter = b.dataset.noteFilter; filters(); }));
  $('nbSearch').addEventListener('input', filters);
  $('nbMaterial').addEventListener('change', filters);
  $('nbKind').addEventListener('change', filters);
  $('nbReset').addEventListener('click', () => { clearFilters(); $('nbSearch').focus(); });

  // Practice stays local. It never records a second graded submission.
  function practice(c) {
    const { row, note, number } = c;
    const choices = row.querySelector('.nb-choices');
    const result = row.querySelector('.nb-ans');
    const instruction = row.querySelector('.nb-instruction');
    const answer = Number(note.correct_answer);
    const count = Number(note.choice_count) || 5;
    const checkable = Number.isInteger(answer) && answer >= 1 && answer <= count && [4,5].includes(count);
    const picked = Number(note.picked_answer);
    const add = (tag, parent, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    };
    choices.setAttribute('aria-label', number + ' 다시 고른 답');
    const reset = () => {
      result.replaceChildren();
      choices.replaceChildren();
      instruction.textContent = checkable
        ? '교재에서 문제를 다시 풀고 답을 골라 보세요.'
        : '교재에서 다시 풀어 본 뒤 해설과 비교해 보세요.';
      const check = add('button', choices, checkable ? '답 확인' : '이전 기록 보기');
      check.className = 'btn ghost nb-check';
      check.type = 'button';
      let selected = null;
      if (checkable) {
        check.disabled = true;
        for (let n = 1; n <= count; n++) {
          const option = document.createElement('button');
          option.type = 'button';
          option.className = 'bubble';
          option.textContent = String(n);
          option.setAttribute('aria-label', n + '번');
          option.setAttribute('aria-pressed', 'false');
          option.addEventListener('click', () => {
            selected = n;
            choices.querySelectorAll('.bubble').forEach(b => {
              b.setAttribute('aria-pressed', String(b === option));
              b.classList.toggle('on', b === option);
            });
            check.disabled = false;
          });
          choices.insertBefore(option, check);
        }
      }
      check.addEventListener('click', () => {
        if (checkable && !selected) return;
        choices.replaceChildren();
        instruction.textContent = checkable ? '복습 결과' : '이전 기록';
        if (checkable) {
          const correct = answer === selected;
          add('strong', result, correct ? '맞았어요.' : '다시 살펴보세요.').className = correct ? 'right' : 'wrong';
          add('span', result, '이번 답 ' + selected + '번  ·  정답 ' + answer + '번');
        }
        if (picked > 0) add('span', result, '지난번 선택 ' + picked + '번');
        else if (!checkable) add('span', result, note.was_correct ? '맞았지만 헷갈렸던 문제예요.' : '이 문제는 저장된 정답이 없어요.');
        if (note.reasoning) {
          add('b', result, '풀이 근거');
          add('p', result, note.reasoning);
        }
        const again = add('button', result, checkable ? '다시 풀기' : '기록 접기');
        again.type = 'button';
        again.className = 'nb-link';
        again.addEventListener('click', () => {
          row.querySelector('.nb-editor').open = false;
          reset();
          choices.querySelector('button').focus();
        });
        row.querySelector('.nb-editor').open = true;
        again.focus({preventScroll:true});
      });
    };
    reset();
    return reset;
  }

  function build(note) {
    const row = $('nbCard').content.firstElementChild.cloneNode(true);
    const find = q => row.querySelector(q);
    const id = String(note.id);
    const key = 'nb-draft:' + owner.id + ':' + id;
    const input = find('.nb-note');
    const number = note.is_plus ? '이감+' : note.question_no + '번';
    const save = find('.act-save'), toggle = find('.act-toggle'), del = find('.act-del');
    const undo = find('.act-undo'), remove = find('.act-remove'), confirm = find('.nb-confirm');
    const saved = () => String(note.note ?? '');
    const c = { row, input, note, number, busy:false, dirty:() => input.value !== saved() };
    const version = epoch;
    row.dataset.id = id;
    row.addEventListener('toggle', () => { if (!row.open && !c.busy) { confirm.hidden = true; find('.nb-body').hidden = false; } });
    find('.nb-no').textContent = number;
    find('.nb-src').textContent = source(note);
    find('.nb-type').textContent = note.was_correct ? '헷갈림' : '오답';
    find('.nb-type').classList.toggle('unsure', !!note.was_correct);
    input.setAttribute('aria-label', source(note) + ' ' + number + ' 복습 메모 (500자 이내)');
    input.value = draft.read(key) ?? saved();
    function memoState(message) {
      const changed = c.dirty();
      const backedUp = draft.set(key, changed ? input.value : null);
      find('.nb-draft').textContent = changed ? '저장 전' : '';
      find('.nb-length').textContent = input.value.length + ' / 500';
      find('.nb-save-state').textContent = changed
        ? backedUp ? '이 탭에 임시 저장됨' : '저장 전에는 이 화면을 닫지 마세요.'
        : (message || '');
      save.disabled = c.busy || !changed;
      row.classList.toggle('has-draft', changed);
    }
    memoState();
    if (c.dirty()) {
      row.open = true;
      find('.nb-editor').open = true;
    }
    input.addEventListener('input', () => memoState());
    const setState = () => {
      row.classList.toggle('resolved', !!note.resolved);
      toggle.textContent = note.resolved ? '다시 볼 문제로' : '복습 완료';
    };
    setState();
    const resetPractice = practice(c);
    const stageRemoval = show => {
      confirm.hidden = !show;
      find('.nb-body').hidden = show;
      find('.nb-confirm .nb-error').textContent = '';
      (show ? undo : del).focus();
    };
    del.addEventListener('click', () => stageRemoval(true));
    undo.addEventListener('click', () => stageRemoval(false));
    row.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !confirm.hidden && !c.busy) stageRemoval(false);
    });

    async function write(action) {
      if (version !== epoch || c.busy || loading) return;
      const error = find(confirm.hidden ? '.nb-body .nb-error' : '.nb-confirm .nb-error');
      error.textContent = '';
      status('');
      c.busy = true;
      input.readOnly = true;
      row.setAttribute('aria-busy','true');
      const activeButton = action === 'remove' ? remove : action === 'toggle' ? toggle : save;
      const buttonText = activeButton.textContent;
      activeButton.textContent = action === 'remove' ? '삭제 중…' : '저장 중…';
      [save, toggle, del, undo, remove].forEach(b => b.disabled = true);
      try {
        const visible = [...cards.values()].filter(card => !card.row.hidden);
        const index = visible.indexOf(c);
        if (action === 'remove') {
          await call({action:'remove', id});
          if (epoch !== version) return;
          draft.set(key, null);
          cards.delete(id);
          row.remove();
          fillMaterials();
          status(number + ' 문제와 메모를 삭제했어요.');
        } else {
          // A single update keeps the note and the review state consistent on retry.
          const patch = {action:'update', id};
          if (c.dirty()) patch.note = input.value;
          if (action === 'toggle') patch.resolved = !note.resolved;
          await call(patch);
          if (epoch !== version) return;
          if (patch.note !== undefined) {
            note.note = patch.note.trim();
            // A final IME composition event may arrive after the request started.
            if (input.value === patch.note) input.value = note.note;
            memoState('메모를 저장했어요.');
          }
          if (action === 'save') {
            filters();
            if (row.hidden) {
              status('메모를 저장했어요. 변경한 내용이 검색 조건과 달라 목록에서 숨겼어요.');
              $('nbSearch').focus();
            }
            return;
          }
          const resolved = note.resolved = patch.resolved;
          row.open = false;
          find('.nb-editor').open = false;
          resetPractice();
          status(number + (resolved ? ' 문제를 복습 완료로 옮겼어요.' : ' 문제를 다시 볼 문제로 옮겼어요.'));
        }
        filters();
        const next = index >= 0 && (visible[index + 1] || visible[index - 1]);
        const focusTarget = next && !next.row.hidden
          ? next.row.querySelector('summary') : buttons.find(b => b.dataset.noteFilter === filter);
        focusTarget.focus();
      } catch (e) {
        error.textContent = e.message || '변경하지 못했어요. 연결을 확인하고 다시 시도해 주세요.';
      } finally {
        c.busy = false;
        row.removeAttribute('aria-busy');
        input.readOnly = false;
        activeButton.textContent = buttonText;
        [toggle, del, undo, remove].forEach(b => b.disabled = false);
        save.disabled = !c.dirty();
        setState();
      }
    }
    save.addEventListener('click', () => write('save'));
    toggle.addEventListener('click', () => write('toggle'));
    remove.addEventListener('click', () => write('remove'));
    return c;
  }

  async function refresh() {
    if (!owner || loading) return;
    if (writing()) return status('저장이 끝나면 새로고침해 주세요.');
    const draftCard = [...cards.values()].find(c => c.dirty());
    if (draftCard) {
      filter = draftCard.note.resolved ? 'done' : 'live';
      clearFilters();
      draftCard.row.open = true;
      draftCard.row.querySelector('.nb-editor').open = true;
      draftCard.row.querySelector('.nb-confirm').hidden = true;
      draftCard.row.querySelector('.nb-body').hidden = false;
      draftCard.row.querySelector('.nb-body .nb-error').textContent = '새로고침 전에 작성 중인 메모를 저장해 주세요.';
      draftCard.input.focus();
      return;
    }
    const version = epoch;
    loading = true;
    $('nbReload').disabled = true;
    list.inert = true;
    status('문제를 불러오고 있어요.');
    try {
      const data = await call({action:'list'});
      if (epoch !== version) return;
      if (!Array.isArray(data?.notes)) throw new Error('문제를 불러오지 못했어요.');
      const fragment = document.createDocumentFragment();
      const next = new Map();
      for (const note of data.notes) {
        const card = build(note);
        next.set(String(note.id), card);
        fragment.append(card.row);
      }
      cards.clear();
      next.forEach((card, id) => cards.set(id, card));
      list.replaceChildren(fragment);
      loaded = true;
      fillMaterials();
      filters();
      status('');
    } catch (e) {
      if (epoch === version) status((e.message || '연결을 확인해 주세요.') + ' 위의 새로고침을 눌러 다시 시도해 주세요.', true);
    } finally {
      if (epoch === version) {
        list.inert = false;
        loading = false;
        $('nbReload').disabled = false;
      }
    }
  }
  $('nbReload').addEventListener('click', refresh);

  async function guide(version) {
    try {
      const request = await fetch(window.SUPABASE_URL + '/rest/v1/site_content?select=content&key=eq.notebox_guide', {
        headers:{apikey:window.SUPABASE_ANON_KEY, Authorization:'Bearer ' + window.SUPABASE_ANON_KEY}
      });
      if (!request.ok) return;
      const rows = await request.json();
      const text = rows?.[0]?.content?.trim();
      if (epoch !== version || !text) return;
      const box = $('nbGuide');
      box.replaceChildren();
      let hasTitle = false;
      for (const block of text.split(/\n\s*\n/)) {
        const lines = block.trim().split(/\r?\n/);
        if (lines[0] === '---') { box.append(document.createElement('hr')); continue; }
        if (!hasTitle && lines[0].startsWith('# ')) {
          $('nbGuideTitle').textContent = lines.shift().slice(2).replaceAll('**','');
          hasTitle = true;
        }
        for (const line of lines) {
          const heading = line.startsWith('# ');
          const el = document.createElement(heading ? 'h3' : 'p');
          const pieces = (heading ? line.slice(2) : line).split('**');
          pieces.forEach((piece,i) => {
            if (i % 2) { const b = document.createElement('b'); b.textContent = piece; el.append(b); }
            else el.append(piece);
          });
          box.append(el);
        }
      }
      $('nbGuideBox').hidden = !box.childElementCount;
    } catch { /* Optional guidance must not block review. */ }
  }

  function change(profile) {
    if (profile && owner && profile.id === owner.id) return;
    epoch++;
    owner = profile;
    filter = 'live';
    loaded = loading = false;
    list.replaceChildren();
    cards.clear();
    fillMaterials();
    clearFilters();
    status('');
    $('nbGuideBox').hidden = true;
    $('nbGuideBox').open = false;
    $('nbGuide').replaceChildren();
    $('nbGuideTitle').textContent = '보관함 이용 안내';
    $('nbView').hidden = !owner;
    $('nbInit').hidden = true;
    if (owner) { refresh(); guide(epoch); }
  }
  function beforeLogout() {
    if (writing()) {
      status('저장이 끝나면 로그아웃할 수 있어요.');
      return false;
    }
    if (dirty() && !window.confirm('로그아웃하면 아직 저장하지 않은 메모가 사라져요. 로그아웃할까요?')) return false;
    pendingDrafts.clear();
    return true;
  }
  window.addEventListener('beforeunload', e => {
    if (dirty() || writing()) { e.preventDefault(); e.returnValue = true; }
  });
  (async () => {
    try { await StudentSession.mount({required:true, onChange:change, onBeforeLogout:beforeLogout}); }
    catch {
      $('nbInit').hidden = false;
      $('nbInit').textContent = '보관함을 열지 못했어요. 연결을 확인하고 ';
      const retry = document.createElement('a');
      retry.href = '/notebox';
      retry.textContent = '다시 열어 주세요.';
      $('nbInit').append(retry);
    }
  })();
})();
