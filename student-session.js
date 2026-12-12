// Student authentication is separate from the teacher's Supabase session.
// Account identity is accepted only after a successful response from the server.
(() => {
  'use strict';
  const KEY='jhs-student-session-v1';
  const byId=id=>document.getElementById(id);
  let account=null, credentials=null, config={}, expiryTimer, generation=0, root, catalogNames=null;
  function store(storage,key,value) {
    try { if(value)window[storage].setItem(key,JSON.stringify(value));else window[storage].removeItem(key); }
    catch { /* Sessions continue in memory if storage is disabled. */ }
  }
  function read(type) {
    try {
      const item=JSON.parse(window[type].getItem(KEY));
      if(typeof item?.token==='string' && item.token && item.deadline>Date.now())return item;
      if(item)store(type,KEY,null);
    } catch { /* No stored credentials. */ }
    return null;
  }
  function purge(storage,prefix) {
    try { const area=window[storage];for(let i=area.length-1;i>=0;i--){const key=area.key(i);if(key?.startsWith(prefix))area.removeItem(key);} }
    catch { /* Browser storage unavailable. */ }
  }
  purge('localStorage','nb_pin_');
  const styles=document.createElement('style');
  styles.textContent=`
    #studentSession {margin:0 0 1.2rem;scroll-margin-top:6rem;font-size:.9rem;color:#172638}
    #studentSession .ss-shell {padding:1rem 1.25rem;background:white;border:1px solid #dbe2e9;border-radius:1rem}
    #studentSession .ss-line {display:flex;gap:.8rem;align-items:center;justify-content:space-between}
    #studentSession .ss-line strong {font-size:1rem;letter-spacing:-.025em;font-weight:700;overflow-wrap:anywhere}
    #studentSession .ss-sub {font-size:.875rem;line-height:1.6;color:#536378;margin:.2rem 0 0;word-break:keep-all;overflow-wrap:anywhere}
    #studentSession button {cursor:pointer;border:1px solid #b9c7dc;background:white;color:#214384;min-height:2.75rem;border-radius:.55rem;font-weight:650;padding:.45rem .9rem;font-size:.9rem;flex:none}
    #studentSession button.ss-signin {background:#203652;border-color:#203652;color:white}
    #studentSession button:disabled {opacity:.6;cursor:wait}
    #studentSession .ss-fields {display:grid;gap:.8rem;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;align-items:end;margin-top:1rem}
    #studentSession .ss-fields label {font-weight:600;font-size:.875rem}
    #studentSession .ss-fields input {box-sizing:border-box;display:block;width:100%;margin-top:.36rem;min-height:3rem;font-size:1rem;border:1px solid #96a5b7;border-radius:.5rem;background:white;color:#172638;padding:.55rem .75rem}
    #studentSession .ss-fields button {min-height:3rem}
    #studentSession .ss-remember {display:flex;align-items:center;gap:.5rem;margin-top:.65rem;min-height:2rem;color:#475976;font-size:.85rem;cursor:pointer}
    #studentSession .ss-remember input {width:1rem;height:1rem;accent-color:#3159bf;flex:none}
    #studentSession .ss-error:not(:empty) {margin-top:.6rem;color:#a22c2a;font-size:.88rem;line-height:1.5}
    #studentSession :is(input,button):focus-visible {outline:3px solid #567fed;outline-offset:3px}
    @media(max-width:560px){
      #studentSession .ss-shell{padding:.95rem 1rem}
      #studentSession .ss-fields {grid-template-columns:repeat(2,minmax(0,1fr));gap:.65rem}
      #studentSession .ss-fields button {grid-column:1/-1}
      #studentSession .ss-sub{font-size:.825rem}
    }`;
  document.head.append(styles);
  const unavailable='저장된 로그인 상태를 확인할 수 없어요. 연결을 확인한 뒤 다시 시도해 주세요.';
  function withSession(body) {
    // A stored token does not identify a student until profile validation succeeds.
    if(credentials&&!account&&body.action!=='profile')throw new Error(unavailable);
    return credentials?{...body,session_token:credentials.token}:{...body};
  }
  async function send(body) {
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),16000);
    try {
      const res=await fetch(window.SUPABASE_URL+'/functions/v1/study-notes-v2',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+window.SUPABASE_ANON_KEY,apikey:window.SUPABASE_ANON_KEY},
        body:JSON.stringify(body),cache:'no-store',signal:ctrl.signal
      });
      const data=await res.json();
      return {ok:res.ok && data.ok===true,status:res.status,data};
    }catch{return {ok:false,status:0,data:{error:'연결 상태를 확인한 뒤 다시 시도해 주세요.'}};}
    finally{clearTimeout(timer);}
  }
  async function call(body) {
    if(credentials&&!account&&body.action!=='profile')return {ok:false,status:0,data:{error:unavailable}};
    const ticket=generation,request=withSession(body);
    const response=await send(request);
    if(generation!==ticket)return {ok:false,status:409,data:{error:'사용자가 변경되었습니다. 다시 시도해 주세요.'}};
    if(response.status===401&&request.session_token)expire();
    return response;
  }
  function notify() {
    try { Promise.resolve(config.onChange?.(account)).catch(()=>message('정보를 불러오지 못했습니다. 다시 열어 주세요.')); }
    catch{ message('화면을 준비하지 못했습니다. 다시 열어 주세요.'); }
  }
  function message(text) {const box=byId('studentSessionStatus');if(box)box.textContent=text;}
  function schedule() {
    clearTimeout(expiryTimer);
    if(credentials)expiryTimer=setTimeout(expire,Math.max(0,credentials.deadline-Date.now()));
  }
  function expire(notice='로그인이 만료됐습니다. 다시 로그인해 주세요.') {
    generation++;
    for(const type of ['sessionStorage','localStorage']){
      if(credentials&&read(type)?.token===credentials.token)store(type,KEY,null);
    }
    credentials=null;account=null;catalogNames=null;
    schedule();render();message(notice);notify();
  }
  async function logout() {
    if(config.onBeforeLogout && await config.onBeforeLogout()===false)return;
    const old=credentials;
    purge('sessionStorage','nb-draft:');
    expire('');
    if(old){
      const r=await send({action:'logout',session_token:old.token});
      if(!r.ok&&!account)message('이 기기에서 로그아웃했습니다. 인터넷 연결 문제로 서버의 접속 종료를 확인하지 못했습니다.');
    }
  }
  function prompt() {
    const form=byId('studentSessionForm');
    if(!form)return;
    form.hidden=false;
    const toggle=byId('studentSessionToggle');
    if(toggle){toggle.setAttribute('aria-expanded','true');toggle.textContent='접기';}
    const input=byId('studentSessionName');
    input.value=byId('name')?.value?.trim()||input.value;
    root.scrollIntoView({block:'nearest'});
    (input.value?byId('studentSessionPin'):input).focus();
  }
  async function login(event) {
    event.preventDefault();
    const ticket=++generation;
    const pin=byId('studentSessionPin'),submit=byId('studentSessionSubmit'),remember=byId('studentSessionRemember').checked;
    const name=byId('studentSessionName').value.trim();
    if(!name || !/^[0-9]{4}$/.test(pin.value)){message('이름과 네 자리 확인번호를 입력해 주세요.');return;}
    submit.disabled=true;submit.textContent='확인 중…';message('');
    const action=send({action:'login',student_name:name,pin:pin.value,remember});
    pin.value='';
    const {ok,data}=await action;
    if(ticket!==generation)return;
    submit.disabled=false;submit.textContent='로그인';
    if(!ok||!data.profile||!data.session_token){message(data.error||'다시 로그인해 주세요.');pin.focus();return;}
    credentials={token:data.session_token,deadline:Date.parse(data.expires_at)};
    store('localStorage',KEY,remember?credentials:null);
    store('sessionStorage',KEY,remember?null:credentials);
    account=data.profile;catalogNames=null;schedule();render();notify();
  }
  function render() {
    if(!root)return;
    root.innerHTML='<div class="ss-shell"><div class="ss-line"><div><strong id="studentSessionTitle"></strong><p class="ss-sub" id="studentSessionSub"></p></div></div><p id="studentSessionStatus" class="ss-error" role="status"></p></div>';
    const line=root.querySelector('.ss-line'),title=byId('studentSessionTitle'),sub=byId('studentSessionSub');
    const button=document.createElement('button');button.type='button';
    if(account){
      title.textContent=account.name+' 학생';
      sub.textContent='로그인 중';
      button.textContent='로그아웃';button.addEventListener('click',logout);line.append(button);
      return;
    }
    if(credentials) {
      // Keep the saved session on transient errors. Do not expose a guest picker or
      // start a second, anonymous request while the student is trying to reconnect.
      title.textContent='로그인 확인 필요';
      sub.textContent=unavailable;
      button.textContent='다시 확인';
      button.addEventListener('click',async()=>{
        button.disabled=true;button.textContent='확인 중…';
        try { await refresh(); }
        finally { button.disabled=false;button.textContent='다시 확인'; }
      });
      line.append(button);
      const signOut=document.createElement('button');
      signOut.type='button';signOut.textContent='이 기기에서 로그아웃';
      signOut.addEventListener('click',logout);
      root.querySelector('.ss-shell').append(signOut);
      return;
    }
    title.textContent=config.required?'보관함 로그인':'학생 로그인';
    sub.textContent=config.required?'보관함을 열려면 확인번호가 필요해요. 아직 받지 않았다면 선생님께 요청해 주세요.':'확인번호가 있으면 로그인해서 내 과제와 보관함을 확인하세요.';
    line.insertAdjacentHTML('afterend',`<form id="studentSessionForm" autocomplete="off">
      <div class="ss-fields">
        <label>이름<input id="studentSessionName" type="text" maxlength="40" autocomplete="off" required /></label>
        <label>확인번호<input id="studentSessionPin" type="password" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}" placeholder="숫자 4자리" required /></label>
        <button type="submit" class="ss-signin" id="studentSessionSubmit">로그인</button>
      </div>
      <label class="ss-remember"><input type="checkbox" id="studentSessionRemember" /> 내 기기에서만 7일간 로그인 유지</label>
    </form>`);
    const form=byId('studentSessionForm');
    form.hidden=!config.required;form.addEventListener('submit',login);
    if(!config.required){
      button.id='studentSessionToggle';button.textContent='로그인';button.setAttribute('aria-expanded','false');
      button.setAttribute('aria-controls','studentSessionForm');line.append(button);
      button.addEventListener('click',()=>{
        if(form.hidden)return prompt();
        form.hidden=true;button.setAttribute('aria-expanded','false');button.textContent='로그인';
        byId('studentSessionPin').value='';message('');
      });
    }
  }
  async function refresh() {
    if(!credentials)return null;
    const ticket=generation;
    const {ok,data}=await call({action:'profile'});
    if(ticket!==generation)return account;
    if(!ok||!data?.profile?.id||!data.profile.name) {
      if(!account){
        render();
        config.onUnavailable?.();
        if(byId('nbInit'))byId('nbInit').hidden=true;
      } else message(data?.error||'로그인 상태를 확인하지 못했습니다.');
      return account;
    }
    account=data.profile;schedule();render();notify();
    return account;
  }
  async function mount(options={}) {
    config=options;root=byId('studentSession');
    credentials=read('sessionStorage')||read('localStorage');
    if(credentials){schedule();if(root)root.textContent='로그인 상태를 확인하고 있어요.';return refresh();}
    render();notify();return null;
  }
  window.addEventListener('storage',e=>{
    if(e.key===KEY && credentials && !read('sessionStorage') && read('localStorage')?.token!==credentials.token)
      expire('다른 탭에서 로그인 상태가 바뀌었습니다.');
  });
  window.addEventListener('pageshow',e=>{
    if(!e.persisted)return;
    const stored=read('sessionStorage')||read('localStorage');
    if(credentials && credentials.token!==stored?.token){expire('로그인 상태가 바뀌었습니다. 다시 로그인해 주세요.');return;}
    if(stored){credentials=stored;refresh();}
  });
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&credentials&&Date.now()>=credentials.deadline)expire();
  });
  async function choices(body){
    const r=await call(body);
    if(!r.ok)throw new Error(r.data.error||'과제를 불러오지 못했습니다.');
    return r.data.sets;
  }
  async function items(body) {
    const r=await call(body);
    return r.ok?{data:r.data.items,error:null}:{data:null,error:new Error(r.data.error||'교재를 불러오지 못했습니다.')};
  }
  async function catalog() {
    const res=await items({action:'catalog'});
    if(res.data)catalogNames=new Set(res.data.map(i=>i.material));
    return res;
  }
  window.StudentSession={
    mount,call,prompt,expire,logout,refresh,withSession,catalog,
    get profile(){return account;},
    canShowMaterial:m=>!m||!catalogNames||catalogNames.has(m)||account?.assignments?.some(set=>set.material===m)||m==='자작',
    numbers:(material,chapter,section)=>items({action:'numbers',material,chapter,section}),
    publicSets:()=>choices({action:'public_sets'}),guestSets:student_name=>choices({action:'guest_sets',student_name})
  };
})();
