// Only the server resolves identity. Do not send a student name or id.
(() => {
  'use strict';
  async function call(action, data = {}) {
    const ss = window.StudentSession;
    const profile = ss.profile;
    const token = profile && ss.withSession({}).session_token;
    if (!token) throw new Error('학생 로그인이 필요해요.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    let response, record;
    try {
      response = await fetch(window.SUPABASE_URL + '/rest/v1/rpc/learn_student', {
        method:'POST', cache:'no-store', signal:controller.signal,
        headers:{'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY,
                 Authorization:'Bearer '+window.SUPABASE_ANON_KEY},
        body:JSON.stringify({p_token:token,p_action:action,p_data:data})
      });
      record = await response.json();
    } catch {
      throw new Error('연결을 확인하고 다시 열어 주세요. 답안을 제출했다면 먼저 기록을 확인해 주세요.');
    } finally { clearTimeout(timer); }
    if (ss.profile?.id !== profile.id || ss.withSession({}).session_token !== token)
      throw new Error('계정이 바뀌었어요. 다시 로그인해 주세요.');
    if (!response.ok || !record) {
      if (record?.code === 'PT401') ss.expire();
      throw new Error(record?.code === 'P0001' || record?.code === 'PT401' ? record.message :
        '학습 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
    return record;
  }
  // Public practice is never a fallback for an expired student request.
  async function practice(action, data = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    let response, packet;
    try {
      response = await fetch(window.SUPABASE_URL + '/rest/v1/rpc/learn_literature_guest', {
        method:'POST', cache:'no-store', credentials:'omit', signal:controller.signal,
        headers:{'Content-Type':'application/json', apikey:window.SUPABASE_ANON_KEY,
                 Authorization:'Bearer '+window.SUPABASE_ANON_KEY},
        body:JSON.stringify({p_action:action,p_data:data})
      });
      packet = await response.json();
    } catch {
      throw new Error('연결을 확인하고 다시 시도해 주세요.');
    } finally { clearTimeout(timer); }
    if (!response.ok || !packet)
      throw new Error(packet?.code === 'P0001' ? packet.message : '문제를 불러오지 못했어요. 다시 시도해 주세요.');
    return packet;
  }
  window.LearnAPI = Object.freeze({call,practice});
})();
