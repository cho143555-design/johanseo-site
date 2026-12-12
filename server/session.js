// Shared by the two Edge Functions. Only the server reads student_sessions.
(() => {
  const fail = (status, message) => { throw Object.assign(new Error(message), {status}); };
  const loginRequired = () => fail(401, '이름과 확인번호로 로그인한 뒤 다시 시도해 주세요.');
  const result = ({data, error}) => {
    if (error) fail(503, '정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    return data;
  };
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  const digest = async raw => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))));
  const tokenPattern = /^[a-f0-9]{128}$/;
  const utf8 = value => new TextEncoder().encode(value);
  const unhex = value => Uint8Array.from(value.match(/../g),part=>parseInt(part,16));
  const badLogin = () => fail(401,'이름과 확인번호를 확인해 주세요. 번호가 없다면 선생님께 요청해 주세요.');
  const tooMany = () => fail(429,'입력 횟수를 초과했습니다. 10분 뒤 다시 시도해 주세요.');
  let signingKey;
  function key() {
    const secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!secret) fail(503,'로그인을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.');
    signingKey ||= crypto.subtle.importKey('raw',utf8(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
    return signingKey;
  }
  // The browser sees only a random nonce and its MAC. Length-safe JSON, a domain tag
  // and a server-only key bind the session to the current account without revealing its PIN.
  const binding = (nonce,student,expires_at) => utf8(JSON.stringify([
    'student-session-v1',nonce,student.id,student.name,String(student.pin),Date.parse(expires_at)
  ]));
  async function reserveAttempt(db,bucket) {
    // The primary key arbitrates a new window. Conditional PATCH atomically claims
    // each later attempt, including the first one after a window rolls over.
    for(let tries=0;tries<10;tries++){
      const prior=result(await db.from('student_signin_windows').select('started_at,attempts')
        .eq('bucket',bucket).maybeSingle());
      const now=Date.now();
      const fresh=!prior || now-Date.parse(prior.started_at)>=10*60*1000;
      if(!fresh && prior.attempts>=6)tooMany();
      const next={started_at:fresh?new Date(now).toISOString():prior.started_at,attempts:fresh?1:prior.attempts+1};
      if(!prior){
        const inserted=await db.from('student_signin_windows').insert({bucket,...next});
        if(inserted.error?.code==='23505')continue;
        result(inserted);
        return next;
      }
      const updated=result(await db.from('student_signin_windows').update(next).eq('bucket',bucket)
        .eq('started_at',prior.started_at).eq('attempts',prior.attempts).select('bucket').maybeSingle());
      if(updated)return next;
    }
    tooMany();
  }
  async function login(db, body) {
    const name = typeof body.student_name==='string'?body.student_name.trim():'';
    const pin = typeof body.pin==='string'?body.pin.trim():'';
    if (!name || name.length > 40 || !/^[0-9]{4}$/.test(pin)) fail(400,'이름과 네 자리 확인번호를 입력해 주세요.');
    const student=result(await db.from('students').select('id,name,pin').eq('name',name).is('archived_at',null).maybeSingle());
    // Unknown names have no PIN to test, no shared lockout and no growing table of guesses.
    if(!student || !student.pin)badLogin();
    const attempt=await reserveAttempt(db,student.id);
    if(String(student.pin)!==pin)badLogin();
    const now=Date.now();
    const expires_at=new Date(now+(body.remember===true?168:8)*3600000).toISOString();
    const nonce=hex(crypto.getRandomValues(new Uint8Array(32)));
    const signature=await crypto.subtle.sign('HMAC',await key(),binding(nonce,student,expires_at));
    const session_token=nonce+hex(new Uint8Array(signature));
    // Never clear another request's later failures or another student's old sessions.
    result(await db.from('student_signin_windows').delete().eq('bucket',student.id)
      .eq('started_at',attempt.started_at).eq('attempts',attempt.attempts));
    result(await db.from('student_sessions').delete().eq('student_id',student.id).lte('expires_at',new Date(now).toISOString()));
    result(await db.from('student_sessions').insert({token_hash:await digest(session_token),student_id:student.id,expires_at}));
    // The login handler runs identity() before returning any credentials to the client.
    return {session_token,expires_at};
  }
  async function logout(db, token) {
    if (typeof token==='string' && tokenPattern.test(token)) {
      result(await db.from('student_sessions').delete().eq('token_hash',await digest(token)));
    }
  }
  async function identity(db, token) {
    if (typeof token !== 'string' || !tokenPattern.test(token)) loginRequired();
    const active = result(await db.from('student_sessions').select('student_id,expires_at')
      .eq('token_hash',await digest(token)).gt('expires_at',new Date().toISOString()).maybeSingle());
    if (!active) loginRequired();
    const student = result(await db.from('students').select('id,name,materials,pin')
      .eq('id',active.student_id).is('archived_at',null).maybeSingle());
    if (!student?.pin || !await crypto.subtle.verify('HMAC',await key(),unhex(token.slice(64)),
      binding(token.slice(0,64),student,active.expires_at))) {
      await logout(db,token);
      loginRequired();
    }
    return {id:student.id,name:student.name,materials:student.materials||[]};
  }
  async function authorize(db, body, name) {
    if (typeof name !== 'string' || !name.trim() || name.length>40) fail(400, '이름을 확인해 주세요.');
    if (body.session_token) {
      const student = await identity(db, body.session_token);
      if (student.name !== name) loginRequired();
      return {student,verified:true};
    }
    const row = result(await db.from('students').select('id,name,pin,archived_at').eq('name',name).maybeSingle());
    if (row?.pin || row?.archived_at) loginRequired();
    return {student:row ? {id:row.id,name:row.name,materials:[]} : null, verified:false};
  }
  const deny = () => fail(403, '이 과제를 이용할 수 없습니다. 선생님께 배정 여부를 확인해 주세요.');
  async function checkAccess(db, student, verified, material, setCode) {
    // Existing students without a PIN can submit an explicitly assigned set by exact name.
    // A private textbook, unlike a class assignment, always requires authentication.
    const [rule,targets] = await Promise.all([
      material ? db.from('student_material_access').select('student_id').eq('material',material).maybeSingle() : {data:null},
      setCode ? db.from('assignment_targets').select('student_name').eq('set_code',setCode) : {data:[]}
    ]);
    const guard = result(rule), assigned = result(targets);
    if (guard && (!verified || !student || guard.student_id !== student.id)) deny();
    if (assigned.length && !assigned.some(t => t.student_name === student?.name)) deny();
  }
  globalThis.StudentSessionServer = {fail, result, login, logout, identity, authorize, checkAccess};
})();
