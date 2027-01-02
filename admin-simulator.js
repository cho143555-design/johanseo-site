// A fresh, opaque-origin frame receives only synthetic starting values.
(() => {
  'use strict';
  const panel = document.getElementById('admin-simulator');
  const admin = document.getElementById('adminView');
  if (!panel || !admin) return;

  const floors = [0,600,1430,2490,3780,5300,7050,9030,11240,13680];
  // Level, XP, assignments submitted, incorrect answers, balls.
  const scenarios = {
    level: ['레벨업 직전', [2,floors[2]-1,3,5,1], '공 1개를 발사하면 바로 Lv. 3이 돼요.'],
    jelly: ['원형 보너스', [2,floors[1],3,5,12], '공을 한 개씩 쏘면 초록색 공 +10개, 파란색 ×5, 빨간색 ×10 순으로 효과를 볼 수 있어요.'],
    submit: ['과제 제출', [1,floors[1],2,5,0], '세 번째 과제를 제출하면 공 30개를 받고 Lv. 2가 돼요.'],
    review: ['오답 복습', [2,floors[1],3,5,0], '틀린 문항을 다시 풀고 남은 오답 수를 확인하세요.'],
    scores: ['성적 추이', [3,floors[2],5,5,0], '회차를 바꿔 첫 점수와 반 등수를 비교하세요.'],
    bookmarks: ['문학 북마크', [2,floors[1],3,5,0], '저장한 문제를 열어 다시 풀어 보세요.'],
    gifts: ['선물과 앨범', [3,floors[2],3,5,0], '선물 기록과 나 탭의 백호 성장 앨범을 확인하세요.'],
    max: ['최고 레벨', [10,floors[9],50,0,5], '모든 백호를 모은 뒤의 성장 앨범을 확인하세요.'],
    pinball: ['플링코', [2,floors[1],3,5,100], '공 100개로 시작해요.'],
    quick: ['개념 연습', [1,0,0,0,0], '문제를 풀고 정답과 해설을 확인하세요.'],
    spelling: ['한글 맞춤법', [1,0,0,0,0], '한글 맞춤법 100문제를 10문제씩 풀어 보세요.'],
    home: ['학생 홈', [1,0,0,0,0], '학생 홈에서 각 메뉴를 직접 열어 보세요.']
  };
  const svg = path => '<svg width="18" height="18" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  const icons = {
    level:'M12 20V4m-7 7 7-7 7 7M4 20h16',
    jelly:'M12 3a9 9 0 1 1-9 9M12 7a5 5 0 1 1-5 5M4 7l.1-.1M7 4l.1-.1',
    submit:'M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M8 12l3 3 5-6',
    review:'M4 4v6h6M4 10a8.3 8.3 0 1 1 2 8M12 8v5l3 1',
    scores:'M4 20v-6m8 6V4m8 16V9',
    bookmarks:'M6 3h12v18l-6-4-6 4Z',
    gifts:'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C0 9 6-4 12 9c12 0 6-13 0 0',
    max:'M4 17 2 7l6 4 4-8 4 8 6-4-2 10ZM5 21h14',
    pinball:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M7 11a5 5 0 0 1 4-4',
    quick:'M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1ZM12 6v14',
    spelling:'M4 5h9M4 10h6M4 15h4M17 7l3 3-9 9-4 1 1-4Z',
    home:'M3 10 12 3l9 7v10h-6v-7H9v7H3Z'
  };
  const keys = ['level','xp','submitted','wrong','balls'];
  const entries = Object.entries(scenarios);
  const choice = ([id,[title]]) => '<button type="button" data-scene="'+id+'" aria-pressed="false">'+svg(icons[id])+title+'</button>';
  const compact = matchMedia('(max-width: 759px)');
  const find = selector => panel.querySelector(selector);
  panel.setAttribute('aria-labelledby','sim-title');
  panel.innerHTML = `
    <div class="admin-group-heading"><h2 id="sim-title">학생 화면 시뮬레이터</h2><p>가상 학생으로 체험해요. 실제 기록과 포인트는 바뀌지 않아요.</p></div>
    <div class="sim-layout">
      <div class="sim-controls">
        <div class="sim-picker">
          <div class="sim-desktop">
            <div class="sim-line"><h3>시작 화면</h3>${choice(entries.at(-1))}</div>
            <div class="sim-options">${entries.slice(0,-1).map(choice).join('')}</div>
          </div>
          <select class="sim-mobile" aria-label="시작 화면">${entries.map(([id,[title]])=>'<option value="'+id+'">'+title+'</option>').join('')}</select>
          <p class="sim-tip" aria-live="polite"></p>
        </div>
        <details class="sim-settings">
          <summary><strong>시작 조건</strong><span class="sim-summary"></span>${svg('m6 9 6 6 6-6')}</summary>
          <form autocomplete="off">
            <div class="sim-fields">
              <label>레벨<select name="level">${floors.map((_,i)=>'<option value="'+(i+1)+'">Lv. '+(i+1)+'</option>').join('')}</select></label>
              <label>누적 포인트 (P)<input type="number" inputmode="numeric" required min="0" max="99999" name="xp"></label>
              <label>보유 공<input type="number" inputmode="numeric" required min="0" max="200" name="balls"></label>
              <label>제출한 과제 수<input type="number" inputmode="numeric" required min="0" max="50" name="submitted"></label>
              <label>오답 수 (45문항)<input type="number" inputmode="numeric" required min="0" max="45" name="wrong"></label>
            </div>
            <p class="sim-next"></p>
            <div class="sim-buttons"><button type="button" class="sim-reset">기본값 복원</button><button type="submit">조건 적용</button></div>
          </form>
        </details>
      </div>
      <section class="sim-preview" aria-label="학생 앱 체험">
        <div class="sim-line sim-head">
          <strong class="sim-active"></strong>
          <button type="button" class="sim-repeat">${svg('M4 4v6h6M4 10a8.3 8.3 0 1 1 2 8')}다시 시작</button>
          <button type="button" class="sim-expand" aria-pressed="false"></button>
        </div>
        <div class="sim-device">
          <div class="sim-host"></div>
          <p class="sim-status" role="status"></p>
        </div>
      </section>
    </div>`;

  const form = find('form'), field = key=>form.elements.namedItem(key);
  const settings = find('.sim-settings'), picker = find('.sim-mobile');
  const host = find('.sim-host'), status = find('.sim-status');
  const preview = find('.sim-preview'), expand = find('.sim-expand');
  const controls = [...panel.querySelectorAll('[data-scene]')];
  let current = null, frame = null, timer = null, sent = false, signedOut = false;
  settings.open = !compact.matches;
  compact.addEventListener('change', () => { settings.open = !compact.matches; });

  function enlarged(on){
    preview.classList.toggle('sim-large',on);
    expand.setAttribute('aria-pressed',String(on));
    expand.innerHTML = on ? svg('M6 6l12 12M6 18 18 6')+'닫기'
      : svg('M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5')+'크게 보기';
    if(on){
      preview.setAttribute('role','dialog');
      preview.setAttribute('aria-modal','true');
    } else {
      preview.removeAttribute('role');
      preview.removeAttribute('aria-modal');
    }
  }
  enlarged(false);
  expand.onclick = ()=>enlarged(!preview.classList.contains('sim-large'));
  function closeLarge(){
    if(!preview.classList.contains('sim-large'))return;
    enlarged(false);
    expand.focus({preventScroll:true});
  }
  document.addEventListener('keydown',event=>{
    if(!preview.classList.contains('sim-large'))return;
    if(event.key==='Escape') closeLarge();
    if(event.key==='Tab' && event.shiftKey && document.activeElement===find('.sim-repeat')){
      event.preventDefault();
      (frame||expand).focus();
    }
  });
  document.addEventListener('focusin',event=>{
    if(preview.classList.contains('sim-large')&&!preview.contains(event.target))expand.focus();
  });

  function active(){
    return !signedOut && !admin.hidden && !panel.hidden && location.hash==='#admin-simulator'
      && admin.style.display==='block' && !panel.closest('[inert]');
  }
  function clear(){
    clearTimeout(timer);
    frame = null;
    sent = false;
    host.replaceChildren();
  }
  function load(){
    clear();
    if(!active())return;
    status.hidden=false;
    status.textContent='학생 화면을 준비하고 있어요.';
    frame=document.createElement('iframe');
    frame.title='가상 학생 앱';
    frame.setAttribute('sandbox','allow-scripts allow-forms');
    frame.src='/admin-student-preview?v=20270102blank1';
    host.append(frame);
    timer=setTimeout(()=>{status.textContent='화면을 불러오지 못했어요. 다시 시작을 눌러 주세요.';},15000);
  }
  window.addEventListener('message',event=>{
    if(!frame||event.source!==frame.contentWindow||event.origin!=='null'||!active())return;
    if(event.data?.type==='student-sim-escape')return closeLarge();
    if(event.data?.type==='student-sim-error'){
      clearTimeout(timer);
      status.textContent='화면을 준비하지 못했어요. 다시 시작을 눌러 주세요.';
      status.hidden=false;
      return;
    }
    if(event.data?.type!=='student-sim-ready'||sent)return;
    sent=true;
    clearTimeout(timer);
    // The sandbox has an opaque origin. Only the checked window receives
    // this in-memory configuration, with no session, account or record IDs.
    frame.contentWindow.postMessage({type:'student-sim-start',config:current},'*');
    status.hidden=true;
  });
  function requirements(){
    const level = Number(field('level').value), next = floors[level];
    find('.sim-next').textContent = next ? 'Lv. '+(level+1)+' 달성 조건 · '+(level===1?'과제 3개 제출 + ':'')+'누적 '+next+'P' : 'Lv. 10은 최고 레벨이에요.';
  }
  function run(mode, values){
    const [label,defaults,hint] = scenarios[mode];
    const config = {mode};
    keys.forEach((key,i)=>{
      config[key] = values ? values[i] : defaults[i];
      field(key).value=config[key];
    });
    current=config;
    requirements();
    picker.value=mode;
    controls.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.scene===mode)));
    find('.sim-summary').textContent='Lv. '+config.level+' · '+config.xp+'P · 공 '+config.balls+'개';
    find('.sim-active').textContent=label;
    find('.sim-tip').textContent=values&&values.some((v,i)=>v!==defaults[i])?
      '설정한 조건으로 시작해요. 기본값 복원으로 원래 상황을 다시 볼 수 있어요.':hint;
    if(compact.matches)settings.open=false;
    load();
  }
  picker.onchange=()=>run(picker.value);
  controls.forEach(button=>button.onclick=()=>run(button.dataset.scene));
  find('.sim-repeat').onclick=load;
  find('.sim-reset').onclick=()=>run(current.mode);
  field('level').onchange=()=>{
    const level=Number(field('level').value);
    field('xp').value=floors[level-1];
    if(level>1 && Number(field('submitted').value)<3)field('submitted').value=3;
    requirements();
  };
  form.onsubmit=event=>{
    event.preventDefault();
    if(form.reportValidity())run(current.mode,keys.map(name=>Number(field(name).value)));
  };
  function sync(){
    if(active()){
      if(!current)run('level');
      else if(!frame)load();
    }else{
      clear();
      enlarged(false);
    }
  }
  document.addEventListener('admin:page',sync);
  document.addEventListener('admin:signout',()=>{signedOut=true;current=null;sync();});
  const observer=new MutationObserver(sync);
  observer.observe(admin,{attributes:true,attributeFilter:['style','hidden']});
  observer.observe(panel,{attributes:true,attributeFilter:['hidden']});
  observer.observe(panel.parentElement,{attributes:true,attributeFilter:['inert']});
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',sync);
  sync();
})();
