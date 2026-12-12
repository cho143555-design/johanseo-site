'use strict';
// Local fixtures only. Both Deno handlers run with the actual session helper and a shared mock database.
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

function fixture(){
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
    assignment_targets:[],problem_sets:[],submissions:[],questions:[],answer_keys:[],review_notes:[],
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
          if(table==='review_notes')saved.id=uuid();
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
      crypto,TextEncoder,Request,Response,AbortSignal,
      fetch:async(_,opts)=>{notifications.push(JSON.parse(opts.body));return new Response();},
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
  return {db,users,assign,who,attempt,grade:handler('grade.ts'),note:handler('notebox.ts'),notifications,collide,conflicts:()=>conflicts};
}

test('grades and questions enforce student identity and deny private materials and foreign targets',async()=>{
  const {grade,attempt,who,assign,users,db}=fixture();
  assign('assigned',0);
  const anonymous={session_token:null};
  for(const extra of [{},{type:'question',question:'x'}]){
    assert.equal((await grade(attempt({...extra,...anonymous}))).status,401);
    assert.equal((await grade(attempt({...extra,student_name:users[1].name}))).status,401);
  }
  assert.equal((await grade(attempt({material:'restricted'},1))).status,403);
  assert.equal((await grade(attempt({set_code:'assigned'},1))).status,403);
  assert.equal((await grade(attempt({set_code:'assigned',...anonymous,student_name:'guest'}))).status,403);
  assert.equal(db.submissions.length+db.questions.length,0);
  assert.equal((await grade(attempt({material:'restricted'}))).status,200);
  assert.equal((await grade(attempt({...anonymous,student_name:'guest',student_id:users[0].id}))).status,200);
  assert.equal(db.submissions[1].student_id,null);
  assign('no-pin',2);
  assert.equal((await grade(attempt({set_code:'no-pin'},2))).status,200);
  assert.equal(db.submissions[2].student_id,users[2].id);
  assert.equal((await grade({type:'question',question:'q',...who(2)})).status,200);
  assert.equal(db.questions[0].student_id,users[2].id);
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
    assert.deepEqual(data.allowed_mentions.parse,[]);
  }
});

test('textbook auto-link needs a unique exact student, chapter, section and full range match',async()=>{
  const {grade,attempt,assign,db}=fixture();
  assign('another-student',1);
  assign('another-chapter',0,{chapter:'different'});
  assign('another-material',0,{material:'different'});
  assign('another-range',0,{start_no:6});
  assign('partial',0,{question_count:1});
  assign('section',0,{section:'unit',start_no:null});
  assert.equal((await grade(attempt())).data.set_code,null);
  assign('range');
  const request=attempt();
  const original=await grade(request);
  assert.equal(original.data.set_code,'range');
  assert.equal((await grade(request)).data.submission_id,original.data.submission_id);
  const retry=attempt({answers:[2],retry_questions:[5],parent_id:original.data.submission_id});
  assert.equal((await grade(retry)).data.set_code,'range');
  assert.equal(db.submissions[2].study_scope.parent_id,original.data.submission_id);
  assert.equal(db.submissions[2].study_scope.end_no,6);
  assert.deepEqual(db.submissions[2].study_scope.question_nos,[5]);
  assign('same-range');
  assert.equal((await grade(attempt())).data.set_code,null);
  assert.equal((await grade(attempt({set_code:'range'}))).data.set_code,'range');
  assert.equal((await grade(attempt(section))).data.set_code,'section');
  assign('duplicate-section',0,{section:'unit',start_no:null});
  assert.equal((await grade(attempt(section))).data.set_code,null);
});

test('reject invalid choices, unverified retry parents and wrong-question subsets',async()=>{
  const {grade,attempt,assign,db}=fixture();
  assign('manual',0,{chapter:null,start_no:null,choice_count:4});
  db.answer_keys=[1,2].map(question_no=>({set_code:'manual',question_no,correct_answer:1}));
  for(const bad of ['2',null,-1,0,6,2.5])assert.equal((await grade(attempt({answers:[1,bad]}))).status,400);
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

test('non-contiguous assigned questions preserve reasons, plus metadata and server-verified note answers',async()=>{
  const {grade,note,attempt,assign,db,users}=fixture();
  assign('reason',0,{material:targeted,section:'unit',start_no:null});
  const body=attempt({...section,material:targeted,answers:[4,3]});
  body.reasoning={request_id:body.request_id,items:[{n:3,reason:'yes'},{n:8,reason:'initial'}]};
  const first=await grade(body);
  assert.equal(first.status,200);
  assert.equal(first.data.plus_no,8);
  assert.equal(first.data.set_code,'reason');
  assert.equal(db.submissions[0].student_id,users[0].id);
  assert.deepEqual(db.submissions[0].study_scope.question_nos,[3,8]);
  const saved=await note({action:'save',session_token:body.session_token,submission_id:first.data.submission_id,
    question_no:8,correct_answer:2,was_correct:true,note:'keep'});
  assert.equal(saved.status,200);
  const item=db.review_notes[0];
  assert.deepEqual([item.is_plus,item.was_correct,item.correct_answer,item.picked_answer,item.reasoning],[true,false,4,3,'initial']);
  const retry=attempt({set_code:'reason',parent_id:first.data.submission_id,answers:[4],retry_questions:[8]});
  retry.reasoning={request_id:retry.request_id,parent_id:retry.parent_id,items:[{n:8,reason:'again',mistake:'missed'}]};
  const response=await grade(retry);
  assert.equal(response.status,200);
  assert.equal(response.data.score,1);
  assert.deepEqual(await grade(retry),response);
  assert.equal(db.submissions[1].reasoning.items[0].first_reason,'initial');
});
