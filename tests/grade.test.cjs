'use strict';
// Local fixtures only. Grade handler runs with the actual session helper and a mock database.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const {randomBytes,createHash,createHmac}=require('node:crypto');
const uuid=()=>crypto.randomUUID();
const token=()=>randomBytes(32).toString('hex');
const hash=value=>createHash('sha256').update(value).digest('hex');
const source=file=>fs.readFileSync(__dirname+'/../server/'+file,'utf8').replace(/^import .*;\n/gm,'');
const general={material:'general',chapter:'part'};
const section={...general,section:'unit'};
const range={...general,start_no:5,end_no:6};
const targeted=require('../reasoning-core.js').BOOKS[0];

function fixture(webhook=()=>new Response()){
  const users=['student-A','student-B','student-C'].map((name,i)=>({
    id:uuid(),name,pin:i===2?null:'present',archived_at:null,session_token:token()
  }));
  const service=token(),expires_at=new Date(Date.now()+600000).toISOString();
  for(const u of users.slice(0,2)){
    const signature=createHmac('sha256',service)
      .update(JSON.stringify(['student-session-v1',u.session_token,u.id,u.name,u.pin,Date.parse(expires_at)]))
      .digest('hex');
    u.session_token+=signature;
  }
  const db={
    students:users,
    student_sessions:users.slice(0,2).map(u=>({student_id:u.id,token_hash:hash(u.session_token),expires_at})),
    student_material_access:[{material:'restricted',student_id:users[0].id}],
    assignment_targets:[],problem_sets:[],submissions:[],questions:[],answer_keys:[],
    answer_bank:['general','restricted',targeted].flatMap(material=>
      [5,6,7,8].map(question_no=>({...general,material,section:null,question_no,
        correct_answer:question_no===5?2:3,is_plus:false})).concat(
        [3,8].map(question_no=>({...section,material,question_no,correct_answer:4,is_plus:question_no===8}))))
  };
  let conflicts=0, barrier=null;
  function collide(){
    // Both requests must have read "no duplicate" before either may commit.
    const releases=[];
    barrier=()=>new Promise(resolve=>{
      releases.push(resolve);
      if(releases.length===2){barrier=null;releases.forEach(release=>release());}
    });
  }
  function assign(code,student=0,data={}){
    if(!db.problem_sets.some(s=>s.set_code===code))db.problem_sets.push({
      ...general,set_code:code,title:'assignment '+code,start_no:5,section:null,question_count:2,choice_count:5,...data
    });
    db.assignment_targets.push({student_name:users[student].name,set_code:code});
  }
  function from(table){
    let rows=db[table].slice(),one=false,write=null,deleting=false;
    assert.ok(rows,table);
    const chain={
      select(){return this;},eq(k,v){rows=rows.filter(r=>r[k]===v);return this;},
      is(k,v){return this.eq(k,v);},in(k,vs){rows=rows.filter(r=>vs.includes(r[k]));return this;},
      gte(k,v){rows=rows.filter(r=>r[k]>=v);return this;},lte(k,v){rows=rows.filter(r=>r[k]<=v);return this;},
      gt(k,v){rows=rows.filter(r=>r[k]>v);return this;},
      order(k){rows.sort((a,b)=>a[k]<b[k]?-1:a[k]>b[k]?1:0);return this;},
      single(){one=true;return this;},maybeSingle(){one=true;return this;},range(a,b){rows=rows.slice(a,b+1);return this;},
      insert(row){write=row;return this;},delete(){deleting=true;return this;},
      async then(resolve){
        if(deleting)db[table]=db[table].filter(r=>!rows.includes(r));
        if(write){
          if(barrier)await barrier();
          if(table==='submissions'&&db[table].some(r=>r.request_id===write.request_id)){
            conflicts++;
            return resolve({data:null,error:{code:'23505'}});
          }
          const saved=structuredClone(write);
          db[table].push(saved);
          return resolve({error:null,data:one?saved:null});
        }
        if(one)assert.ok(rows.length<=1);
        resolve({data:one?rows[0]||null:rows,error:null});
      }
    };
    return chain;
  }
  const notifications=[];
  function handler(file){
    let callback;
    const ctx=vm.createContext({
      Deno:{serve(fn){callback=fn;},env:{get:k=>k==='DISCORD_WEBHOOK_URL'?'https://example.invalid':k==='SUPABASE_SERVICE_ROLE_KEY'?service:undefined}},
      crypto,TextEncoder,Request,Response,AbortSignal,URL,setTimeout,
      fetch:async(url,opts)=>{notifications.push(JSON.parse(opts.body));return webhook(url,opts);},
      createClient:()=>({from})
    });
    vm.runInContext(['session.js','reasoning-core.js',file].map(source).join('\n'),ctx);
    return async body=>{
      const reply=await callback(new Request('https://example.invalid',{method:'POST',body:JSON.stringify(body)}));
      return {status:reply.status,data:await reply.json()};
    };
  }
  const who=(i=0)=>({student_name:users[i].name,...(i<2?{session_token:users[i].session_token}:{})});
  const attempt=(details={},i=0)=>({...who(i),...range,answers:[1,3],request_id:uuid(),...details});
  return {db,users,assign,who,attempt,grade:handler('grade.ts'),notifications,collide,conflicts:()=>conflicts};
}

test('grades and questions enforce student identity and deny private materials and foreign targets',async()=>{
  const {grade,attempt,who,assign,users,db,notifications}=fixture();
  assign('assigned',0);
  const anonymous={session_token:null};
  for(const extra of [{},{type:'question',question:'x'}]){
    assert.equal((await grade(attempt({...extra,...anonymous}))).status,401);
    assert.equal((await grade(attempt({...extra,student_name:users[1].name}))).status,401);
  }
  assert.equal((await grade(attempt({material:'restricted'},1))).status,403);
  assert.equal((await grade(attempt({set_code:'assigned'},1))).status,403);
  assert.equal((await grade(attempt({set_code:'assigned',...anonymous,student_name:'guest'}))).status,401);
  assert.equal((await grade(attempt({...anonymous,student_name:'guest',student_id:users[0].id}))).status,401);
  assign('no-pin',2);
  assert.equal((await grade(attempt({set_code:'no-pin'},2))).status,401);
  assert.equal((await grade({type:'question',question:'q',...who(2)})).status,401);
  assert.equal((await grade({type:'question',question:'q',student_name:'guest'})).status,401);
  assert.equal((await grade({})).status,401);
  assert.equal(db.submissions.length+db.questions.length+notifications.length,0);
  assert.equal((await grade(attempt({material:'restricted',student_id:users[1].id}))).status,200);
  assert.equal(db.submissions[0].student_id,users[0].id);
  db.students[0].archived_at=new Date().toISOString();
  assert.equal((await grade(attempt())).status,401);
});

test('concurrent duplicates commit once, returning a stable receipt with one private notification',async()=>{
  const {grade,attempt,who,users,db,notifications,conflicts,collide}=fixture();
  collide();
  const request=attempt({part_times:{part:5,another:3}});
  const [a,b]=await Promise.all([grade(request),grade(request)]);
  assert.equal(a.status,200);
  assert.deepEqual(a,b);
  assert.equal(conflicts(),1);
  assert.equal((await grade({...request,part_times:{another:3,part:5}})).data.submission_id,a.data.submission_id);
  for(const changed of [{answers:[2,3]},{start_no:6,end_no:7},{part_times:{part:4}},who(1)])
    assert.equal((await grade({...request,...changed})).status,409);
  assert.equal(db.submissions.length,1);
  assert.equal(db.submissions[0].student_id,users[0].id);
  assert.equal(db.submissions[0].request_id,request.request_id);
  assert.equal((await grade({...who(),type:'question',question:'private question',label:'private label'})).status,200);
  assert.equal(db.questions[0].student_id,users[0].id);
  assert.equal(notifications.length,2);
  for(const data of notifications){
    assert.match(data.content,/https:\/\/johanseo\.com\/admin/);
    assert.doesNotMatch(data.content,/student-A|private|general|정답|점수|part|1\/2/);
    assert.equal(data.embeds,undefined);
    assert.deepEqual(data.allowed_mentions.parse,[]);
  }
});

test('practice cannot turn into a ranked assignment, even when assigned ranges or sections match exactly',async()=>{
  const {grade,attempt,assign,db}=fixture();
  assign('range');assign('section',0,{section:'unit',start_no:null});
  for(const opts of [{},section,{practice:true},{...section,practice:true}]){
    const receipt=await grade(attempt(opts));
    assert.equal(receipt.status,200);
    assert.equal(receipt.data.set_code,null);
    assert.equal(receipt.data.practice,true);
  }
  assert.equal((await grade(attempt({practice:false}))).status,400);
  const original=await grade(attempt({set_code:'range',practice:false}));
  assert.equal(original.data.set_code,'range');
  assert.equal(original.data.practice,false);
  const retry=attempt({answers:[2],retry_questions:[5],parent_id:original.data.submission_id});
  assert.equal((await grade(retry)).status,400);
  assert.equal((await grade({...retry,set_code:'range'})).data.set_code,'range');
  assert.equal((await grade(attempt({practice:true,set_code:'range'}))).data.set_code,null);
  assign('same-range');
  assert.equal((await grade(attempt())).data.set_code,null);
  assert.equal((await grade(attempt({set_code:'section'}))).data.set_code,'section');
  db.assignment_targets=[];
  assert.equal((await grade(attempt({set_code:'section',practice:false}))).status,409);
  const practice=await grade(attempt({set_code:'section',practice:true}));
  assert.equal(practice.data.set_code,null);
  assert.equal(db.submissions.at(-1).study_scope.practice_code,'section');
});
test('questions bind only to an actual question in the requesting student’s exact attempt',async()=>{
 const {grade,who,db,attempt}=fixture();
 const {data:{submission_id}}=await grade(attempt());
 const q={type:'question',question:'왜 틀렸나요?',label:'wrong title',submission_id,question_no:5};
 assert.equal((await grade({...who(1),...q})).status,400);
 assert.equal((await grade({...who(),...q,question_no:42})).status,400);
 assert.equal((await grade({...who(),...q})).status,200);
 assert.equal(db.questions.length,1);
 assert.equal(db.questions[0].submission_id,submission_id);
 assert.equal(db.questions[0].question_no,5);
 assert.match(db.questions[0].label,/5번 · 내 답 1번/);
 assert.doesNotMatch(db.questions[0].label,/wrong title/);
 assert.equal((await grade({...who(),...q,question_no:null})).status,200);
 assert.equal(db.questions[1].submission_id,null);
});

test('reject invalid choices, unverified retry parents and wrong-question subsets',async()=>{
  const {grade,attempt,assign,db}=fixture();
  assign('manual',0,{chapter:null,start_no:null,choice_count:4});
  db.answer_keys=[1,2].map(question_no=>({set_code:'manual',question_no,correct_answer:1}));
  for(const bad of ['2',null,-1,6,2.5])assert.equal((await grade(attempt({answers:[1,bad]}))).status,400);
  assert.equal((await grade(attempt({answers:[0,0]}))).status,400);
  assert.equal((await grade(attempt({set_code:'manual',answers:[1,5]}))).status,400);
  assert.equal((await grade(attempt({request_id:'invalid'}))).status,400);
  assert.equal(db.submissions.length,0);
  assert.equal((await grade(attempt({set_code:'manual',answers:[1,4]}))).status,200);
  assert.equal(db.submissions[0].study_scope.choice_count,4);
  const initial=await grade(attempt({answers:[1,1]}));
  const retry={retry_questions:[5,6],parent_id:initial.data.submission_id};
  for(const invalid of [{parent_id:null},{parent_id:uuid()},{retry_questions:[5],answers:[2]},{retry_questions:[6,5]},{start_no:5,end_no:7}])
    assert.equal((await grade(attempt({...retry,...invalid}))).status,400);
  assert.equal((await grade(attempt(retry,1))).status,400);
  assert.equal((await grade(attempt(retry))).status,200);
});

test('non-contiguous assigned questions preserve reasons, plus metadata and grading details',async()=>{
  const {grade,attempt,assign,db,users,notifications}=fixture();
  assign('reason',0,{material:targeted,section:'unit',start_no:null});
  const body=attempt({set_code:'reason',practice:false,answers:[4,3]});
  body.reasoning={request_id:body.request_id,items:[{n:3,reason:'yes'},{n:8,reason:'initial'}]};
  const first=await grade(body);
  assert.equal(first.status,200);
  assert.equal(first.data.plus_no,8);
  assert.equal(first.data.set_code,'reason');
  assert.equal(db.submissions[0].student_id,users[0].id);
  assert.deepEqual(db.submissions[0].study_scope.question_nos,[3,8]);
  assert.deepEqual(db.submissions[0].wrong_detail,[{n:8,p:3,a:4}]);
  assert.equal(db.submissions[0].reasoning.items[1].first_reason,'initial');
  assert.equal(db.submissions[0].study_scope.plus_no,8);
  assert.equal(Object.hasOwn(first.data,'wrong_detail'),false);
  const retry=attempt({set_code:'reason',parent_id:first.data.submission_id,answers:[4],retry_questions:[8]});
  retry.reasoning={request_id:retry.request_id,parent_id:retry.parent_id,items:[{n:8,reason:'again',mistake:'missed'}]};
  const response=await grade(retry);
  assert.equal(response.status,200);
  assert.equal(response.data.score,1);
  assert.deepEqual(await grade(retry),response);
  assert.equal(db.submissions[1].reasoning.items[0].first_reason,'initial');
  assert.equal(notifications.length,2);
  assert.match(notifications[0].content,/03✅  08❌\n/);
  assert.match(notifications[1].content,/오답 재풀이/);
  assert.match(notifications[1].content,/\n\n08✅\n/);
  assert.doesNotMatch(JSON.stringify(notifications),/yes|initial|again|missed|first_reason|wrong_detail/);
});

test('assigned homework sends one complete, aligned Discord card with only verified summary data',async()=>{
  const {grade,assign,attempt,db,notifications,users,collide}=fixture();
  assign('code-private',0,{title:'모의고사 2회',chapter:null,start_no:null,question_count:45});
  db.answer_keys=Array.from({length:45},(_,i)=>({set_code:'code-private',question_no:i+1,correct_answer:2}));
  const answers=Array(45).fill(2);
  answers[0]=answers[22]=answers[44]=0;answers[4]=3;
  const request=attempt({set_code:'code-private',answers,score:45,label:'spoofed',part_times:{personal:15}});
  collide();
  const [a,b]=await Promise.all([grade(request),grade(request)]);
  assert.equal(a.status,200);
  assert.deepEqual(a,b);
  assert.equal(notifications.length,1);
  const [notice]=notifications;
  assert.deepEqual(notice.allowed_mentions,{parse:[]});
  assert.match(notice.content,/student-A.*과제 제출.*41\/45/);
  assert.equal(notice.embeds,undefined);
  assert.ok(notice.content.includes('모의고사 2회'));
  assert.ok(notice.content.endsWith('<https://johanseo.com/admin#subFilter>'));
  const summary=notice.content.split('\n')[2],grid=notice.content.split('\n').slice(4,-1).join('\n');
  assert.equal(summary,'✅ 정답 41　❌ 오답 1　⚪ 미응답 3');
  assert.equal(grid.split('\n').length,9);
  assert.deepEqual(grid.split(/\s+/),answers.map((n,i)=>String(i+1).padStart(2,'0')+(n===0?'⚪':n===2?'✅':'❌')));
  const raw=JSON.stringify(notice);
  for(const s of [request.request_id,users[0].session_token,users[0].id,a.data.submission_id,
                   'spoofed','code-private','personal','wrong_detail','answers','correct_answer'])
    assert.ok(!raw.includes(s));
  await grade(attempt({set_code:request.set_code,practice:true,answers}));
  assert.equal(notifications.length,2);
  assert.equal(notifications[1].embeds,undefined);
  assert.match(notifications[1].content,/student-A.*배정 범위 · 개인 연습.*41\/45/);
  assert.doesNotMatch(notifications[1].content,/과제 제출/);
});

test('book picker matches the exact 45-question homework, preserves practice status and original retry numbers',async()=>{
  const {grade,attempt,assign,db,notifications}=fixture();
  const details={material:'test book',chapter:'2회'};
  assign('hw-2',0,{...details,title:'배정한 모의고사',start_no:1,question_count:45});
  db.answer_bank=Array.from({length:45},(_,i)=>({...details,section:null,question_no:i+1,correct_answer:1}));
  const answers=Array(45).fill(1);
  answers.fill(0,5,27);
  for(const n of [5,35,40])answers[n-1]=2;
  const body=attempt({...details,start_no:1,end_no:45,practice:true,answers});
  const result=await grade(body);
  assert.equal(result.status,200);
  assert.equal(result.data.set_code,null);
  assert.equal(result.data.practice,true);
  assert.deepEqual(await grade(body),result);
  assert.equal(notifications.length,1);
  const {content}=notifications[0];
  assert.match(content,/student-A.*배정 범위 · 개인 연습.*20\/45/);
  assert.match(content,/배정한 모의고사/);
  assert.match(content,/정답 20.*오답 3.*미응답 22/);
  assert.equal(content.match(/\d+(?:✅|❌|⚪)/gu).length,45);
  assert.match(content,/05❌\n06⚪/);
  assert.match(content,/27⚪  28✅/);
  assert.match(content,/45✅/);
  assert.equal(db.submissions[0].study_scope.intent,'practice');
  const retry=attempt({...details,start_no:1,end_no:45,practice:true,
    retry_questions:result.data.wrong_questions,parent_id:result.data.submission_id,answers:Array(25).fill(1)});
  assert.equal((await grade(retry)).status,200);
  assert.match(notifications[1].content,/연습 재풀이.*25\/25/);
  assert.match(notifications[1].content,/27✅  35✅  40✅/);
  assert.doesNotMatch(notifications[1].content,/01✅|28✅/);
});

test('practice with another student’s assignment or a partial overlap stays generic, exact sections match',async()=>{
  const {grade,attempt,assign,notifications}=fixture();
  assign('range',1);
  assign('larger',0,{question_count:4});
  assign('shifted',0,{start_no:6});
  assign('section',0,{section:'unit',start_no:null});
  assert.equal((await grade(attempt({practice:true}))).status,200);
  assert.equal(notifications[0].content,'새 답안이 제출되었습니다.\nhttps://johanseo.com/admin');
  assert.equal((await grade(attempt({...section,practice:true,answers:[0,4]}))).status,200);
  assert.match(notifications[1].content,/03⚪  08✅/);
  assert.match(notifications[1].content,/개인 연습/);
});

test('200 large question numbers fit one embed with no mention or title injection',async()=>{
  const {grade,assign,attempt,db,notifications}=fixture();
  assign('long',0,{title:'@everyone\n'+'🌷'.repeat(300),chapter:null,start_no:null,question_count:200});
  db.answer_keys=Array.from({length:200},(_,i)=>({set_code:'long',question_no:1000000000+i,correct_answer:1}));
  assert.equal((await grade(attempt({set_code:'long',answers:Array(200).fill(1)}))).status,200);
  const card=notifications[0].embeds[0];
  assert.ok(card.description.length<=4096 && card.title.length<=256);
  assert.doesNotMatch(card.title,/@everyone|\n/);
  assert.equal(card.description.match(/\d+✅/g).length,200);
});

test('a declined webhook cannot undo grading and an explicit short rate limit is retried',async()=>{
  for(const status of [429,403,'timeout']){
    const calls=[];
    const {grade,attempt,assign,db}=fixture((url,opts)=>{
      calls.push([url.searchParams.get('wait'),opts.redirect]);
      if(status==='timeout')throw Error('timeout');
      return new Response(null,{status:calls.length===1?status:200,headers:{'Retry-After':'0.001'}});
    });
    assign('sample');
    const body=attempt({set_code:'sample'});
    const receipt=await grade(body);
    assert.equal(receipt.status,200);
    assert.deepEqual(await grade(body),receipt);
    assert.equal(db.submissions.length,1);
    assert.deepEqual(calls,Array(status===429?2:1).fill(['true','error']));
  }
});
