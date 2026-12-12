'use strict';
// Isolated Edge Function requests; no student records, network or service credentials.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=file=>fs.readFileSync(__dirname+'/../server/'+file,'utf8').replace(/^import .*;\n/gm,'');
const verifiedId=crypto.randomUUID(),otherId=crypto.randomUUID(),record=crypto.randomUUID();
const current='A',other='B',noPin='C';
const fakePin=String(crypto.getRandomValues(new Uint16Array(1))[0]%10000).padStart(4,'0');
const fixture=()=>{
  const tables={
    students:[{id:verifiedId,name:current,pin:fakePin,materials:['general','private'],archived_at:null},
      {id:otherId,name:other,pin:fakePin,archived_at:null},{id:crypto.randomUUID(),name:noPin,pin:null,archived_at:null}],
    student_sessions:[],student_signin_windows:[],assignment_targets:[{set_code:'a',student_name:current},{set_code:'b',student_name:other},{set_code:'c',student_name:noPin}],
    problem_sets:['a','b','c','d'].map(set_code=>({title:set_code,set_code,created_at:'2026-01-01',material:'general'})),
    student_material_access:[{material:'private',student_id:verifiedId}],
    answer_bank_index:[{material:'general'},{material:'private'}],review_notes:[],
    submissions:[{id:record,student_id:verifiedId,set_code:'a',answers:[2,3],wrong_questions:[7],score:1,total:2,label:'general a',
      wrong_detail:[{n:7,p:3,a:4}],study_scope:{material:'general',chapter:'I',section:'a',question_nos:[3,7],choice_count:4,plus_no:7},
      reasoning:{items:[{n:7,first_reason:'first'}]}}]
  };
  const db={
    from(name){
      const filters=[];
      let op='read',payload,head=false,bounds;
      const query={
        select(_,options){head=!!(options?.head);return this;},
        eq(k,v){filters.push(r=>r[k]===v);return this;},
        is(k,v){return this.eq(k,v);},
        in(k,v){filters.push(r=>v.includes(r[k]));return this;},
        gt(k,v){filters.push(r=>r[k]>v);return this;},
        lte(k,v){filters.push(r=>r[k]<=v);return this;},
        not(k,_,v){filters.push(r=>r[k]!==v);return this;},
        or(){filters.push(r=>!r.pin);return this;},
        order(){return this;},range(start,end){bounds=[start,end+1];return this;},
        maybeSingle(){return this.finish(true);},
        single(){return this.finish(true);},
        insert(p){op='insert';payload=p;return this;},
        update(p){op='update';payload=p;return this;},
        delete(){op='delete';return this;},
        finish(single){
          let list=tables[name].filter(row=>filters.every(f=>f(row)));
          if(bounds)list=list.slice(...bounds);
          if(op==='insert'){
            const key={
              student_sessions:['token_hash'],student_signin_windows:['bucket'],
              review_notes:['student_name','material','chapter','section','question_no']
            }[name];
            if(list.some(r=>key.every(k=>r[k]===payload[k])))return {error:{code:'23505'}};
            const row=structuredClone(payload);
            if(name==='review_notes')row.id=crypto.randomUUID();
            tables[name].push(row);
            list=[row];
          }
          if(op==='delete')tables[name]=tables[name].filter(row=>!list.includes(row));
          if(op==='update')list.forEach(row=>Object.assign(row,payload));
          return {data:head?null:structuredClone(single?(list[0]||null):list),count:list.length,error:null};
        },
        then(resolve){resolve(this.finish(false));}
      };
      return query;
    }
  };
  const secret=crypto.randomUUID();
  let handler;
  const ctx=vm.createContext({Deno:{env:{get:k=>k==='SUPABASE_SERVICE_ROLE_KEY'?secret:null},serve:fn=>{handler=fn;}},createClient:()=>db,
    crypto,TextEncoder,Response});
  vm.runInContext(source('session.js')+'\n'+source('notebox.ts'),ctx);
  const call=async (action,b={})=>{
    const response=await handler({method:'POST',json:async()=>({action,...b})});
    return {status:response.status,...await response.json()};
  };
  const login=async(student_name=current)=>call('login',{student_name,pin:fakePin});
  return {tables,auth:ctx.StudentSessionServer,db,call,login};
};

test('only authorized student gets private catalog, assignments and an expiring token',async()=>{
  const {login,call,tables}=fixture();
  assert.deepEqual((await call('catalog')).items.map(i=>i.material),['general']);
  assert.deepEqual((await call('public_sets')).sets.map(s=>s.set_code),['d']);
  assert.deepEqual((await call('guest_sets',{student_name:current})).sets,[]);
  assert.deepEqual((await call('guest_sets',{student_name:noPin})).sets.map(s=>s.set_code),['c']);
  const {session_token,profile}=await login();
  assert.ok(!Object.hasOwn(profile,'pin'));
  assert.equal(profile.assignments.length,1);
  assert.equal(profile.assignments[0].status,'retry');
  assert.equal(profile.assignments[0].retry_parent.submission_id,record);
  assert.deepEqual(profile.assignments[0].retry_parent.wrong_questions,[7]);
  assert.ok(!Object.hasOwn(profile.assignments[0].retry_parent,'wrong_detail'));
  assert.equal(profile.assignments[0].set_code,'a');
  assert.equal(profile.name,current);
  assert.notEqual(session_token,tables.student_sessions[0].token_hash);
  assert.deepEqual((await call('catalog',{session_token})).items.map(i=>i.material),['general','private']);
  tables.student_sessions[0].expires_at=new Date(0).toISOString();
  assert.equal((await call('profile',{session_token})).status,401);
});

test('verified submission binds saved answers and notes to the owner, preserving non-contiguous numbers',async()=>{
  const {call,login,tables}=fixture();
  const {session_token}=await login();
  const body={session_token,submission_id:record,question_no:7,was_correct:true,source_label:'ignored',picked_answer:1,correct_answer:1,note:'memo'};
  assert.equal((await call('save',body)).status,200);
  const [row]=tables.review_notes;
  assert.deepEqual([row.was_correct,row.correct_answer,row.picked_answer,row.source_label,row.choice_count,row.is_plus,row.reasoning],
    [false,4,3,'general a',4,true,'first']);
  assert.equal((await call('save',{...body,question_no:4})).status,400);
  const another=(await login(other)).session_token;
  assert.equal((await call('save',{...body,session_token:another})).status,404);
  assert.equal((await call('list',{session_token:another})).notes.length,0);
  assert.equal((await call('remove',{session_token:another,id:row.id})).status,404);
  assert.equal((await call('update',{session_token,id:row.id,resolved:true})).status,200);
  assert.equal(row.note,'memo');
  assert.equal((await call('update',{session_token,id:row.id,note:'updated'})).status,200);
  assert.equal(row.resolved,true);
  assert.equal((await call('update',{session_token,id:row.id,note:'x'.repeat(501)})).status,400);
  assert.equal((await call('remove',{session_token,id:row.id})).status,200);
  assert.equal(tables.review_notes.length,0);
});

test('personal submissions use verified identity, name-only support is limited, logout revokes the session',async()=>{
  const {auth,db,call,login}=fixture();
  const {session_token}=await login();
  const {student,verified}=await auth.authorize(db,{session_token},current);
  assert.equal(student.id,verifiedId);
  assert.equal(verified,true);
  await auth.checkAccess(db,student,verified,'private','a');
  await assert.rejects(auth.checkAccess(db,student,verified,'general','b'),e=>e.status===403);
  await assert.rejects(auth.authorize(db,{},current),e=>e.status===401);
  await assert.rejects(auth.authorize(db,{session_token},other),e=>e.status===401);
  const guest=await auth.authorize(db,{},noPin);
  assert.equal(guest.verified,false);
  await auth.checkAccess(db,guest.student,false,'general','c');
  await assert.rejects(auth.checkAccess(db,guest.student,false,'private',null),e=>e.status===403);
  await call('logout',{session_token});
  assert.equal((await call('list',{session_token})).status,401);
});

test('concurrent guesses cannot exceed six attempts per account, including at window rollover',async()=>{
  const {tables,login,call}=fixture();
  const wrong=String((Number(fakePin)+1)%10000).padStart(4,'0');
  const attack=async name=>Promise.all(Array.from({length:20},()=>call('login',{student_name:name,pin:wrong})));
  assert.ok((await attack('unknown')).every(r=>r.status===401));
  assert.deepEqual(tables.student_signin_windows,[]);
  for(let run=0;run<2;run++){
    const attempts=await attack(current);
    assert.equal(attempts.filter(r=>r.status===401).length,6);
    assert.equal(attempts.filter(r=>r.status===429).length,14);
    assert.equal((await login()).status,429);
    assert.equal((await login(other)).status,200);
    assert.equal(tables.student_signin_windows.length,1);
    assert.equal(tables.student_signin_windows[0].attempts,6);
    tables.student_signin_windows[0].started_at=new Date(Date.now()-601000).toISOString();
  }
  assert.equal((await login()).status,200);
  assert.equal(tables.student_signin_windows.length,0);
});

test('session is bound to current student identity, PIN and canonical expiry, not just its database row',async()=>{
  for(const change of ['name','pin','archive','expiry','owner']){
    const {tables,call,login}=fixture();
    const {session_token}=await login();
    assert.match(session_token,/^[a-f0-9]{128}$/);
    const row=tables.student_sessions[0];
    assert.match(row.token_hash,/^[a-f0-9]{64}$/);
    row.expires_at=row.expires_at.replace('Z','+00:00');
    assert.equal((await call('profile',{session_token})).status,200);
    if(change==='name')tables.students[0].name+='.';
    if(change==='pin')tables.students[0].pin=String((Number(fakePin)+1)%10000).padStart(4,'0');
    if(change==='archive')tables.students[0].archived_at=new Date().toISOString();
    if(change==='expiry')row.expires_at=new Date(Date.now()+86400000).toISOString();
    if(change==='owner')row.student_id=otherId;
    assert.equal((await call('profile',{session_token})).status,401,change);
    assert.equal(tables.student_sessions.length,0);
  }
});

test('expiry duration respects device opt-in and cleanup is limited to the signed-in account',async()=>{
  const {tables,call,login}=fixture();
  const start=Date.now();
  const first=await login();
  assert.ok(Math.abs(Date.parse(first.expires_at)-start-8*3600000)<5000);
  await login(other);
  for(const row of tables.student_sessions)row.expires_at=new Date(0).toISOString();
  const next=await call('login',{student_name:current,pin:fakePin,remember:true});
  assert.equal(next.status,200);
  assert.ok(Math.abs(Date.parse(next.expires_at)-start-7*86400000)<5000);
  assert.equal(tables.student_sessions.length,2);
  assert.ok(tables.student_sessions.some(r=>r.student_id===otherId));
  assert.equal((await call('profile',{session_token:first.session_token})).status,401);
});

test('duplicate saves cannot replace a memo and can fill an originally empty note',async()=>{
  const {call,login,tables}=fixture();
  const {session_token}=await login();
  const body={session_token,submission_id:record,question_no:7};
  const first=await call('save',body);
  assert.equal(first.status,200);
  assert.equal((await call('save',{...body,note:'retained'})).id,first.id);
  assert.equal((await call('save',body)).id,first.id);
  assert.equal((await call('save',{...body,note:'different'})).status,409);
  assert.equal(tables.review_notes.length,1);
  assert.equal(tables.review_notes[0].note,'retained');
});
