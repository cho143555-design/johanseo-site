/* Teacher-only companion to the class app. The RPC also checks admin_access. */
(() => {
  'use strict';
  const panel = document.getElementById('admin-learn');
  const tools = document.getElementById('learnTools');
  const status = document.getElementById('learnNotice');
  if (!panel || !tools || !status) return;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
  const dateKST = value => new Intl.DateTimeFormat('ko-KR', {
    timeZone:'Asia/Seoul', dateStyle:'medium', timeStyle:'short'
  }).format(new Date(value));
  const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date());
  const tabs = {classes:'반 관리', homework:'과제', activity:'출제', results:'성적', feedback:'피드백', gifts:'선물'};
  const kinds = {quiz:'복습 퀴즈', test:'레벨테스트', offline:'레벨테스트 · 직접 입력'};
  const command = (action, text, id='', variant='') => `<button type="button" class="admin-action ${variant}" data-act="${action}" data-id="${esc(id)}">${esc(text)}</button>`;
  const submit = text => `<div class="la-buttons"><button type="submit" class="admin-action la-main">${esc(text)}</button></div>`;
  const option = (id, text, checked) => `<option value="${esc(id)}"${checked?' selected':''}>${esc(text)}</option>`;
  const empty = text => `<p class="la-empty">${esc(text)}</p>`;
  const member = id => data.students.find(s => s.id === id);
  const studentName = id => member(id)?.name || '수업 종료 학생';
  const current = () => data.classes.find(c => c.id === groupId);
  const lessons = () => data.activities.filter(item => item.class_id === groupId);
  const lesson = () => lessons().find(a => a.id === lessonId) || lessons()[0];
  let ready = false, busy = false, dirty = false, session = 0;
  let data, groupId, previousGroup, lessonId, tab = 'classes', kind = 'quiz', qSerial = 0;
  let giftGroup = '';
  const canLeave = () => !dirty || confirm('저장하지 않은 입력 내용이 사라집니다. 이동할까요?');

  function notice(text = '', error = false) {
    status.setAttribute('role', error ? 'alert' : 'status');
    status.textContent = text;
    if (text && !panel.hidden && (status.getBoundingClientRect().top < 100 || error))
      panel.scrollIntoView({block:'start'});
  }
  async function run(action = 'dashboard', payload = {}, message = '', done) {
    if (busy || !ready) return;
    const ticket = session;
    busy = true;
    tools.inert = true;
    tools.setAttribute('aria-busy','true');
    notice(action === 'dashboard' ? '수업 정보를 불러오는 중입니다.' : '저장 중입니다.');
    try {
      const next = await window.adminRPC('learn_manage', {p_action:action, p_data:payload});
      if (session!==ticket) return;
      if (!next || !['students','classes','activities','homework','gifts'].every(k=>Array.isArray(next[k])))
        throw new Error('수업 정보를 읽지 못했습니다. 새로고침해 주세요.');
      const prev = data;
      data = next;
      document.dispatchEvent(new CustomEvent('admin:classes',{detail:{classes:data.classes,students:data.students}}));
      done?.(prev, next);
      if (!current()) groupId = data.classes[0]?.id || '';
      if (!groupId && !['gifts','feedback'].includes(tab)) tab = 'classes';
      if (giftGroup && giftGroup!=='solo' && !data.classes.some(c=>c.id===giftGroup)) giftGroup = '';
      render();
      notice(message);
    } catch (error) {
      if (session!==ticket) return;
      const fallback = action === 'dashboard' ? '수업 정보를 불러올 수 없습니다. 다시 시도해 주세요.' :
        '저장 결과를 확인하지 못했습니다. 새로고침 후 목록을 확인해 주세요.';
      notice(/[가-힣]/.test(error.message) ? error.message : fallback, true);
      if (!data) tools.innerHTML = command('refresh','다시 시도');
    } finally {
      if (session===ticket) {
        tools.inert = false;
        tools.removeAttribute('aria-busy');
        busy = false;
      }
    }
  }

  function render() {
    dirty = false;
    const selected = current();
    const active = new Set(data.students.map(s=>s.id));
    const waiting = data.gifts.filter(g=>!g.delivered_at && active.has(g.student_id)).length;
    const show = {classes:classesView, homework:homeworkView, activity:activityView, results:resultsView, feedback:feedbackView, gifts:giftsView};
    const common = tab==='feedback' || tab==='gifts';
    tools.innerHTML = `<div class="la-subnav" role="group" aria-label="수업 앱 관리">
      ${Object.entries(tabs).map(([k,v])=>`<button type="button" data-act="tab" data-id="${k}" aria-pressed="${k===tab}">${v}${k==='gifts'&&waiting&&tab!=='gifts'?`<span class="la-pill wait" aria-label="전달 대기 ${waiting}건">${waiting}</span>`:''}</button>`).join('')}
      </div>
      <div class="la-bar">
      ${common ? (tab==='gifts'?`<select id="laGiftGroup" aria-label="선물 전달 반">
        ${option('','전체 학생',!giftGroup)}${data.classes.map(c=>option(c.id,c.name,c.id===giftGroup)).join('')}
        ${option('solo','반 미배정',giftGroup==='solo')}</select>`:'<strong>학생별 피드백</strong>') : `
      <select id="laClass" aria-label="수업 반">${data.classes.map(c=>option(c.id, c.name+' · '+c.student_ids.length+'명', c.id===groupId)).join('')}
      ${!selected ? option('','새 반',true):''}</select>
      ${selected?command('new-class','+ 새 반'):''}`}
      ${command('refresh','새로고침')}</div>
      ${selected || tab==='classes' || common ? show[tab]() :
        `<div class="la-box">${empty('먼저 반을 만들고 학생을 선택해 주세요.')}<div class="la-buttons">${command('new-class','반 만들기','','la-main')}</div></div>`}`;
    syncEditor();
  }

  function pinButton(s) {
    return `<button class="la-link" type="button" data-act="pin" data-id="${esc(s.id)}" aria-label="${esc(s.name)} 확인번호 ${s.has_pin?'변경':'설정'}">${s.has_pin?'번호 변경':'번호 설정'}</button>`;
  }

  function classesView() {
    const c = current();
    return `<form data-form="class" class="la-box">
      <div class="la-bar"><h3>${c?'반 정보':'새 반 만들기'}</h3><a href="#stuName">학생 명단 관리 ↗</a></div>
      <p class="la-note">과제와 레벨테스트, 복습 퀴즈의 등수는 이 반에서 같은 학습을 제출한 학생끼리만 계산해요. 다른 반에도 속한 학생은 반마다 등수를 따로 받아요.</p>
      <label class="la-field">반 이름<input name="groupName" maxlength="60" required value="${esc(c?.name)}" autocomplete="off"></label>
      <div><div class="la-bar"><h4>수강생 <span class="la-pill" id="laCount">${c?.student_ids.length||0}명</span></h4>
      ${data.students.length?command('all','전체 선택·해제'):''}</div>
      <p class="la-note">학생은 이름과 네 자리 확인번호로 로그인해요. ‘번호 설정’을 눌러 학생별로 정한 뒤 본인에게만 알려 주세요.</p></div>
      ${data.students.length?`<div class="la-members">${data.students.map(s=>`<div class="la-person">
      <label class="la-check"><input name="student" type="checkbox" value="${esc(s.id)}" ${c?.student_ids.includes(s.id)?'checked':''}>${esc(s.name)}</label>
      ${pinButton(s)}</div>`).join('')}</div>`:'<p class="la-empty">먼저 학생 명단에 수강생을 등록해 주세요.</p>'}
      <div class="la-buttons">
      ${c&&c.student_ids.length?command('tab','이 반에 과제 내기','homework'):''}
      ${!c&&data.classes.length?command('cancel-class','취소'):''}
      <button class="admin-action la-main" type="submit">${c?'변경사항 저장':'반 만들기'}</button></div>
      </form>`;
  }

  function homeworkView() {
    const c = current();
    const eligible = data.homework.filter(h=>!h.class_id && h.student_ids.length && h.student_ids.every(id=>c.student_ids.includes(id)));
    const linked = data.homework.filter(h=>h.class_id===c.id);
    const results = new Map();
    for (const r of data.homework_results||[]) {
      if (r.class_id!==c.id || !c.student_ids.includes(r.student_id)) continue;
      if (!results.has(r.set_code)) results.set(r.set_code,[]);
      results.get(r.set_code).push(r);
    }
    const board = h=>{
      const enrolled=h.student_ids.filter(id=>c.student_ids.includes(id));
      const rows=(results.get(h.set_code)||[]).filter(r=>enrolled.includes(r.student_id));
      const missing=enrolled.filter(id=>!rows.some(r=>r.student_id===id));
      return `<details class="la-board"><summary>반 등수 <span>${rows.length} / ${enrolled.length}명 제출</span></summary>
        ${rows.map(r=>`<div class="la-row"><div class="la-wide"><span class="la-rank">${r.tied?'공동 ':''}${esc(r.rank)}등</span> ${esc(studentName(r.student_id))}</div>
        <small>${esc(r.correct)} / ${esc(r.total)}문항</small><strong>${esc(r.score)}점</strong></div>`).join('')}
        ${missing.length?`<p class="la-note">순위 미반영 · ${missing.map(id=>esc(studentName(id))).join(' · ')}</p>`:''}
        ${!enrolled.length?empty('현재 이 반에 속한 배정 학생이 없어요.'):''}
      </details>`;
    };
    const showSet = (h,connected) => `<div class="la-set"><div class="la-row"><div class="la-wide"><strong>${esc(h.title)}</strong>
      <small>${h.student_ids.filter(id=>c.student_ids.includes(id)).map(id=>esc(studentName(id))).join(' · ')}</small></div>
      ${connected?`<a href="#admin-compare" data-compare-set="${esc(h.set_code)}">문항별 비교</a>`:''}
      ${command(connected?'unlink':'link',connected?'연결 해제':'반에 연결',h.set_code,connected?'':'la-main')}</div>
      ${connected?board(h):''}</div>`;
    return `<div class="la-box">
      <div class="la-bar"><h3>${esc(c.name)} · ${c.student_ids.length}명</h3>
      ${c.student_ids.length?`<div class="la-buttons">${command('assign','교재 과제','book','la-main')}${command('assign','직접 만든 과제','custom')}</div>`:command('tab','학생 선택','classes')}</div>
      <p class="la-note">반을 선택해 내면 현재 수강생 전원에게 배정돼요. 같은 문제를 다른 반에도 낼 때는 반을 바꿔 한 번 더 등록해 주세요.</p>
      </div><div class="la-box"><div class="la-bar"><h3>반 과제 <span class="la-pill">${linked.length}</span></h3>
      <a href="#setList">전체 제출 현황 ↗</a></div>
      <p class="la-note">이 반에서 로그인하고 전 범위를 제출한 학생끼리 첫 점수로 비교해요. 학생은 자기 등수만 볼 수 있어요.</p>
      ${linked.length?`<div>${linked.map(h=>showSet(h,true)).join('')}</div>`:empty('아직 이 반에 연결한 과제가 없어요.')}
      </div><div class="la-box"><h3>기존 과제 연결</h3>
      <p class="la-note">배정 학생이 모두 이 반에 속하면 연결할 수 있어요. 기존 과제의 대상은 그대로 유지돼요.</p>
      ${eligible.length?`<div>${eligible.map(h=>showSet(h,false)).join('')}</div>`:empty('연결할 수 있는 기존 과제가 없어요.')}</div>`;
  }

  function choice(index,n) {
    return `<div class="la-choice"><label><input name="answer${index}" type="radio" value="${n}" aria-label="${n}번을 정답으로 선택" required>${n}</label>
      <input type="text" name="choice" required maxlength="500" autocomplete="off" aria-label="${n}번 보기" placeholder="${n}번 보기"></div>`;
  }
  function question(n) {
    const id = ++qSerial;
    return `<fieldset class="la-question" data-question="${id}" aria-label="${n}번 문항">
        <div class="la-stack">
        <div class="la-bar"><h4>${n}번 문항</h4>${command('delete-question','문항 삭제','','warn')}</div>
        <label class="la-field">문제<textarea name="prompt" required maxlength="2000" rows="2"></textarea></label>
        <div class="la-choices">${[1,2,3,4,5].map(i=>choice(id,i)).join('')}</div>
        <div class="la-bar"><small>왼쪽 원을 눌러 정답을 선택하세요.</small>
          <div class="la-buttons">${command('less','보기 줄이기')}${command('more','보기 추가')}</div></div>
        <label class="la-field">해설 · 선택<textarea name="explanation" maxlength="2000" rows="2" placeholder="채점 후 학생에게 보여 줄 풀이를 적어 주세요."></textarea></label>
        </div></fieldset>`;
  }
  function activityView() {
    if (!current().student_ids.length) return `<div class="la-box">${empty('반 관리에서 수강생을 먼저 선택해 주세요.')}${command('tab','반 관리','classes')}</div>`;
    return `<form data-form="activity" class="la-box">
      <div class="la-bar"><h3>수업별 출제</h3><small>${esc(current().name)} · ${current().student_ids.length}명</small></div>
      <div class="la-fields">
      <label class="la-field">유형<select name="kind">${Object.entries(kinds).map(([id,title])=>option(id,title,kind===id)).join('')}</select></label>
      <label class="la-field">수업일<input type="date" name="date" value="${today()}" required></label>
      </div>
      <label class="la-field">제목<input name="title" maxlength="120" required autocomplete="off"></label>
      <div id="laOnline" class="la-stack">
        <div class="la-stack" id="laQuestions">${question(1)}</div>
        ${command('add-question','+ 문항 추가')}
      </div>
      <p id="laOffline" class="la-tip">시험을 만든 뒤 성적 화면에서 학생별 점수를 직접 입력하세요. 결시생은 빈칸으로 두면 돼요.</p>
      <div class="la-bar"><small id="laPublishNote"></small><button type="submit" class="admin-action la-main" id="laPublish">출제하기</button></div>
      </form>`;
  }
  function syncEditor() {
    const container = tools.querySelector('#laQuestions');
    if (!container) return;
    const online = kind !== 'offline';
    tools.querySelector('#laOnline').hidden = !online;
    tools.querySelector('#laOffline').hidden = online;
    const questions = [...container.querySelectorAll('[data-question]')];
    questions.forEach((block,i) => {
      block.disabled = !online;
      block.querySelector('h4').textContent = (i+1)+'번 문항';
      block.setAttribute('aria-label',(i+1)+'번 문항');
      block.querySelector('[data-act="delete-question"]').hidden = questions.length===1;
      const count = block.querySelectorAll('.la-choice').length;
      block.querySelector('[data-act="less"]').disabled = count<=2;
      block.querySelector('[data-act="more"]').disabled = count>=5;
    });
    tools.querySelector('[data-act="add-question"]').disabled = questions.length>=45;
    tools.querySelector('#laPublishNote').textContent = online ? questions.length+'문항 · 출제 즉시 학생에게 공개돼요.' : '100점 만점 · 학생별 직접 입력';
    tools.querySelector('#laPublish').textContent = online?'출제하기':'시험 만들고 점수 입력';
  }
  function questionData(form) {
    return [...form.querySelectorAll('[data-question]')].map(block=>({
      prompt:block.querySelector('[name="prompt"]').value.trim(),
      options:[...block.querySelectorAll('[name="choice"]')].map(el=>el.value.trim()),
      answer:Number(block.querySelector('input[type="radio"]:checked').value),
      explanation:block.querySelector('[name="explanation"]').value.trim()
    }));
  }
  function resultsView() {
    const a = lesson();
    if (!a) return `<div class="la-box">${empty('아직 이 반에 출제한 퀴즈나 레벨테스트가 없어요.')}${command('tab','출제하기','activity')}</div>`;
    const ids = current().student_ids.filter(id=>member(id));
    const enrolled = new Set(ids);
    const ranked = a.results.filter(r=>enrolled.has(r.student_id)).sort((x,y)=>y.score-x.score);
    const earlier = a.results.filter(r=>!enrolled.has(r.student_id));
    const earned = r => r.total>0 && r.correct!=null ? 100*r.correct/r.total : Number(r.score);
    const average = ranked.length ? Math.round(10*ranked.reduce((sum,r)=>sum+earned(r),0)/ranked.length)/10 : null;
    const scores = new Map(ranked.map(r=>[r.student_id,r.score]));
    const missing = ids.filter(id=>!scores.has(id));
    const manual = a.kind==='offline';
    const header = `<label class="la-field">시험 선택<select id="laResult">${lessons().map(item=>
      option(item.id, item.date+' · '+kinds[item.kind]+' · '+item.title, item.id===a.id)).join('')}</select></label>
      <div class="la-bar"><div class="la-wide"><h3>${esc(a.title)} <span class="la-pill ${a.active?'done':''}">${a.active?'진행 중':'마감'}</span></h3>
      <small>${esc(a.date)} · ${kinds[a.kind]}${manual?'':' · '+esc(a.count)+'문항'}</small></div>
      ${command('toggle',a.active?'마감하기':'다시 열기', a.id)}</div>`;
    const entries = manual && a.active && ids.length ? `<form class="la-box" data-form="scores">
      <div><h3>직접 채점한 점수</h3><p class="la-note">0~100 사이의 정수로 입력해 주세요. 빈칸은 저장하지 않고 기존 점수도 지우지 않아요.</p></div>
      <div class="la-fields">${ids.map(id=>`<label class="la-score">${esc(studentName(id))}<input type="number" data-student="${esc(id)}" min="0" max="100" step="1" inputmode="numeric" value="${esc(scores.get(id))}" placeholder="미입력"></label>`).join('')}</div>
      ${submit('점수 저장')}</form>`:'';
    const rows = ranked.map((r,i)=>{
      const rank = ranked.findIndex(x=>x.score===r.score)+1;
      const tied = rank<i+1 || ranked[i+1]?.score===r.score;
      return `<div class="la-row"><div class="la-wide"><span class="la-rank">${tied?'공동 ':''}${rank}등</span> ${esc(studentName(r.student_id))}</div>
        ${r.submitted_at?`<small>${esc(dateKST(r.submitted_at))}</small>`:''}
        ${!manual && r.total>0 && r.correct!=null?`<small>${esc(r.correct)} / ${esc(r.total)}문항</small>`:''}
        <strong class="la-num">${esc(r.score)}점</strong></div>`;
    }).join('');
    return `<div class="la-box">${header}</div>${entries}<div class="la-box">
      <div class="la-bar"><h3>성적순 <span class="la-pill">${ranked.length}명</span></h3>
      ${ranked.length?`<strong class="la-num">평균 ${average}점</strong>`:''}</div>
      ${rows?`<div>${rows}</div>`:empty('기록된 성적이 없어요.')}
      ${missing.length?`<p class="la-note">${manual?'미입력':'미제출'} · ${missing.map(id=>esc(studentName(id))).join(', ')}</p>`:''}
      ${earlier.length?`<p class="la-note">이전 수강생 · 순위 제외<br>${earlier.map(r=>esc(studentName(r.student_id))+' '+esc(r.score)+'점').join(' · ')}</p>`:''}</div>`;
  }

  function feedbackView() {
    const messages = data.feedback || [];
    return `<form data-form="feedback" class="la-box">
      <div><h3>개인 피드백 작성</h3><p class="la-note">선택한 학생이 앱에서 로그인한 뒤 볼 수 있어요.</p></div>
      <label class="la-field">받는 학생<select name="recipient" required>${option('','학생 선택',true)}
        ${data.students.map(s=>option(s.id,s.name+(s.has_pin?'':' · 확인번호 미설정'))).join('')}</select></label>
      <label class="la-field">피드백 · 최대 500자<textarea name="feedback" maxlength="500" rows="4" required></textarea></label>
      ${submit('피드백 등록')}
    </form>
    <div class="la-box"><h3>최근 피드백</h3>
      ${messages.length?`<div>${messages.map(m=>`<div class="la-feedback">
        <div class="la-bar"><strong>${esc(studentName(m.student_id))}</strong><small>${esc(dateKST(m.created_at))}</small></div>
        <p>${esc(m.body)}</p></div>`).join('')}</div>`:empty('등록한 피드백이 없어요.')}</div>`;
  }

  // A student can belong to several classes. Each level still earns only one gift.
  const giftKey = g => g.student_id + '/' + g.level;
  function giftsView() {
    const names = new Map(data.students.map(s=>[s.id,s.name]));
    const groups = new Map(data.students.map(s=>[s.id,[]]));
    for (const c of data.classes) {
      for (const id of c.student_ids) groups.get(id)?.push(c);
    }
    const visible = id => groups.has(id) && (!giftGroup || (giftGroup==='solo' ?
      !groups.get(id).length : groups.get(id).some(c=>c.id===giftGroup)));
    const students = data.students.filter(s=>visible(s.id));
    const gifts = data.gifts.filter(g=>visible(g.student_id));
    const pending = gifts.filter(g=>!g.delivered_at).sort((a,b)=>Date.parse(a.earned_at)-Date.parse(b.earned_at) || a.level-b.level);
    const history = gifts.filter(g=>g.delivered_at).sort((a,b)=>Date.parse(b.delivered_at)-Date.parse(a.delivered_at));
    const classNames = id => groups.get(id).map(c=>esc(c.name)).join(' · ') || '반 미배정';
    const row = g => {
      const done = !!g.delivered_at;
      const student = esc(names.get(g.student_id));
      const level = esc(g.level);
      const label = done ? '기록 취소' : '전달 완료';
      return `<div class="la-gift"><div><strong>${student}</strong> <span class="la-pill ${done?'done':''}">Lv. ${level}</span>
        <small>${classNames(g.student_id)}</small><small>${esc(dateKST(g.delivered_at||g.earned_at))} ${done?'전달':'달성'}</small></div>
        <button type="button" class="admin-action ${done?'':'la-main'}" data-act="${done?'undo-gift':'deliver'}" data-id="${esc(giftKey(g))}"
          aria-label="${student} 학생 Lv. ${level} 선물 ${label}">${label}</button></div>`;
    };
    return `<div class="la-box">
      <div><h3>레벨업 선물 <span class="la-pill wait">전달 대기 ${pending.length}건</span></h3>
      <p class="la-note">수업 시간에 선물을 건넨 뒤 ‘전달 완료’를 눌러 주세요. 여러 반을 듣는 학생도 레벨마다 한 번씩 받아요.</p></div>
      ${pending.length?`<div>${pending.map(row).join('')}</div>`:empty('전달할 선물이 없어요.')}
      </div>
      <details class="la-box la-gift-list"><summary>전달 기록 <span class="la-pill done">${history.length}건</span></summary>
      ${history.length?`<div>${history.map(row).join('')}</div>`:empty('아직 전달한 선물이 없어요.')}</details>
      <details class="la-box la-gift-list"><summary>학생별 레벨 <span class="la-pill">${students.length}명</span></summary>
      ${students.length?`<div>${students.map(s=>`<div class="la-row"><div class="la-wide"><strong>${esc(s.name)}</strong>
        <small>${classNames(s.id)}</small></div><span class="la-rank">Lv. ${esc(s.level)}</span></div>`).join('')}</div>`:empty('해당 학생이 없어요.')}</details>`;
  }

  function redraw() {
    notice();
    render();
  }
  function countStudents() {
    tools.querySelector('#laCount').textContent = tools.querySelectorAll('[name="student"]:checked').length+'명';
  }
  tools.addEventListener('input', event=>{
    if (event.target.closest('form')) dirty = true;
    if (event.target.name === 'student') countStudents();
    if (event.target.setCustomValidity) event.target.setCustomValidity('');
  });
  tools.addEventListener('change', event=>{
    const el = event.target;
    if (el.id === 'laClass') {
      if (!canLeave()) {el.value = groupId;return;}
      groupId = el.value;
      lessonId = '';
      redraw();
    }
    if (el.id === 'laGiftGroup') {
      giftGroup = el.value;
      redraw();
      tools.querySelector('#laGiftGroup').focus({preventScroll:true});
    }
    if (el.id === 'laResult') {
      if (!canLeave()) {el.value = lesson().id;return;}
      lessonId = el.value;
      redraw();
    }
    if (el.name === 'kind') {
      kind = el.value;
      syncEditor();
    }
  });
  tools.addEventListener('click', event=>{
    const btn = event.target.closest('button[data-act]');
    if (!btn || busy || !ready || btn.disabled) return;
    const {act,id} = btn.dataset;
    if (act === 'pin') return window.setPin(id,studentName(id));
    if (act === 'all') {
      const boxes = [...tools.querySelectorAll('[name="student"]')];
      const set = !boxes.every(e=>e.checked);
      boxes.forEach(e=>{e.checked=set;});
      dirty = true;
      countStudents();
      return;
    }
    if (act === 'add-question') {
      const container = tools.querySelector('#laQuestions');
      if (container.children.length>=45) return;
      container.insertAdjacentHTML('beforeend',question(container.children.length+1));
      syncEditor();
      container.lastElementChild.querySelector('textarea').focus();
      dirty = true;
      return;
    }
    const block = btn.closest('[data-question]');
    if (block) {
      const choices = block.querySelector('.la-choices');
      if (act === 'delete-question' && block.parentElement.children.length>1) {
        if (!confirm('이 문항을 삭제할까요?')) return;
        block.remove();
      }
      if (act === 'more' && choices.children.length<5) {
        choices.insertAdjacentHTML('beforeend',choice(block.dataset.question,choices.children.length+1));
        choices.lastElementChild.querySelector('[name="choice"]').focus();
      }
      if (act === 'less' && choices.children.length>2) {
        const last = choices.lastElementChild;
        if (last.querySelector('[name="choice"]').value && !confirm('마지막 보기를 삭제할까요?')) return;
        last.remove();
      }
      dirty = true;
      syncEditor();
      return;
    }
    if (act==='tab' && id===tab) return;
    if (!canLeave()) return;
    if (act==='refresh') return run();
    if (act==='assign' && current()?.student_ids.length && ['book','custom'].includes(id)) {
      document.dispatchEvent(new CustomEvent('admin:pick-class',{detail:{id:groupId,mode:id}}));
      location.hash=id==='book'?'bkMaterial':'setCode';
      return;
    }
    if (act==='tab') {
      if (!current() && data.classes.length) groupId = previousGroup || data.classes[0].id;
      if (id==='gifts') giftGroup = '';
      tab = id;
      redraw();
      tools.querySelector('.la-subnav [aria-pressed=true]').focus({preventScroll:true});
      return;
    }
    if (act==='new-class' || act==='cancel-class') {
      if (act==='new-class') {previousGroup = groupId; groupId='';}
      else groupId = previousGroup || data.classes[0]?.id || '';
      tab = 'classes';
      redraw();
      tools.querySelector('[name="groupName"]').focus();
      return;
    }
    if (act==='link' || act==='unlink') {
      const link = act==='link';
      if (!link && !confirm('반 순위 연결을 해제할까요? 과제 배정은 유지됩니다.')) return;
      return run('link',{set_code:id,class_id:link?groupId:null},link?'과제를 이 반에 연결했어요.':'과제 연결을 해제했어요.');
    }
    if (act==='toggle') {
      const active = !lesson().active;
      if (!active && !confirm('마감하면 새 제출과 점수 입력이 중지돼요. 마감할까요?')) return;
      return run('toggle',{id,active},active?'다시 열었어요.':'마감했어요.');
    }
    if (act==='deliver' || act==='undo-gift') {
      if (tab!=='gifts') return;
      const delivered = act==='deliver';
      const g = data.gifts.find(entry=>giftKey(entry)===id);
      if (!g || !member(g.student_id) || !!g.delivered_at===delivered) return;
      const name = studentName(g.student_id)+' 학생의 Lv. '+g.level+' 선물';
      if (!confirm(name+(delivered?'을 전달 완료로 기록할까요?':'을 다시 전달 대기로 옮길까요?'))) return;
      return run('gift',{student_id:g.student_id,level:g.level,delivered},
        name+(delivered?'을 전달 완료로 기록했어요.':'을 전달 대기로 옮겼어요.'));
    }
  });
  tools.addEventListener('submit', event=>{
    event.preventDefault();
    const form = event.target;
    if (busy || !ready || !data || !form.reportValidity()) return;
    for (const input of form.querySelectorAll('input[required]:enabled,textarea[required]:enabled')) {
      if (!input.value.trim()) {
        input.setCustomValidity('공백만 입력할 수 없어요.');
        input.reportValidity();
        return;
      }
    }
    const fields = new FormData(form);
    const field = key => String(fields.get(key) || '').trim();
    switch (form.dataset.form) {
      case 'class': {
        const name = field('groupName'), student_ids = fields.getAll('student');
        const old = current();
        const removed = old?.student_ids.filter(id=>!student_ids.includes(id)) || [];
        if (removed.length && !confirm(removed.map(studentName).join(', ')+' 학생을 이 반에서 제외할까요?')) return;
        const changes = {name,student_ids};
        if (old) changes.id = old.id;
        return run('class',changes,old?'반 정보를 저장했어요.':'새 반을 만들었어요.', (prev,next)=>{
          if (!old) groupId = next.classes.find(c=>c.name===name && !prev.classes.some(p=>p.id===c.id))?.id;
        });
      }
      case 'activity': {
        const item = {class_id:groupId, kind, title:field('title'), date:field('date')};
        if (kind!=='offline') {
          item.questions = questionData(form);
          const dup = item.questions.findIndex(q=>new Set(q.options).size!==q.options.length);
          if (dup>=0) return notice((dup+1)+'번 문항에 같은 보기가 있어요. 중복된 보기를 고쳐 주세요.',true);
          if (!confirm(current().name+' 학생에게 ‘'+item.title+'’ '+item.questions.length+'문항을 공개할까요?')) return;
        }
        return run('activity',item,kind==='offline'?'시험을 만들었어요. 학생별 점수를 입력해 주세요.':'출제했어요. 학생이 제출하면 아래에 성적이 표시돼요.',(prev,next)=>{
          tab = 'results';
          lessonId = next.activities.find(a=>a.class_id===groupId && a.title===item.title && !prev.activities.some(p=>p.id===a.id))?.id;
        });
      }
      case 'scores': {
        const results = [...form.querySelectorAll('input[data-student]')].filter(input=>
          input.value!=='' && input.value!==input.defaultValue
        ).map(input=>({student_id:input.dataset.student, score:Number(input.value)}));
        if (!results.length) return notice('새로 입력하거나 변경한 점수가 없어요. 빈칸은 기존 점수를 유지해요.',true);
        if (!confirm(lesson().title+' 점수 '+results.length+'건을 반영할까요?')) return;
        return run('scores',{id:lesson().id, results},'점수를 저장했어요.');
      }
      case 'feedback': {
        const student_id=field('recipient');
        if (!confirm(studentName(student_id)+' 학생에게 피드백을 등록할까요?')) return;
        return run('feedback',{student_id,body:field('feedback')},'피드백을 등록했어요.');
      }
    }
  });

  document.addEventListener('admin:pin', ({detail})=>{
    if (!data || !detail) return;
    const person = member(detail.id);
    if (!person) return;
    person.has_pin=detail.has_pin;
    const button = [...tools.querySelectorAll('[data-act="pin"]')].find(b=>b.dataset.id===person.id);
    if (button) button.outerHTML = pinButton(person);
  });
  document.addEventListener('admin:ready',()=>{
    ready = true;
    if (!panel.hidden) run();
  });
  document.addEventListener('admin:signout',()=>{
    session++;
    data = groupId = previousGroup = lessonId = undefined;
    ready = dirty = busy = false;
    tab = 'classes';
    giftGroup = '';
    kind = 'quiz';
    tools.innerHTML = '';
    notice();
  });
  document.addEventListener('admin:page',({detail})=>{
    if (detail==='admin-learn' && ready && !dirty) run();
  });
  window.addEventListener('beforeunload',e=>{
    if (dirty && !busy && document.getElementById('adminView').style.display==='block') {
      e.preventDefault();
      e.returnValue = true;
    }
  });
})();
