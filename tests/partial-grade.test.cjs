const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');

// Run the actual HTTP handler against an isolated store. No live students or webhooks.
function setup(material='연습 교재',count=5,choice_count=5){
  const student={id:'fixture-user',name:'테스트'};
  const set={set_code:'sample',title:'연습 과제',material,chapter:'2회',section:null,start_no:1,question_count:count,choice_count};
  const tables={submissions:[],questions:[],problem_sets:[set],assignment_targets:[{student_name:student.name,set_code:set.set_code}],
    answer_bank:Array.from({length:count},(_,i)=>({material,chapter:set.chapter,section:null,question_no:i+1,correct_answer:i%choice_count+1}))};
  const db={from(table){
    let rows=tables[table];
    return {
      select(){return this},
      eq(k,x){rows=rows.filter(r=>r[k]===x);return this},
      is(k,x){return this.eq(k,x)},
      gte(k,x){rows=rows.filter(r=>r[k]>=x);return this},
      lte(k,x){rows=rows.filter(r=>r[k]<=x);return this},
      order(){return this},
      maybeSingle(){return {data:rows[0]||null}},
      then(resolve){resolve({data:rows})},
      insert(row){tables[table].push(structuredClone(row));return {error:null}}
    };
  }};
  let handler;
  const ctx=vm.createContext({crypto,Response,createClient:()=>db,
    Deno:{serve(fn){handler=fn},env:{get(){return undefined}}},
    StudentSessionServer:{identity:async()=>student,checkAccess:async()=>{},fail(status,message){throw Object.assign(Error(message),{status})},result:r=>r.data}});
  vm.runInContext(read('server/reasoning-core.js'),ctx);
  vm.runInContext(read('server/grade.ts').replace(/^import .*$/gm,''),ctx);
  async function post(answers,other={}){
    const body={answers,student_name:student.name,set_code:set.set_code,practice:false,...other};
    const res=await handler({method:'POST',json:async()=>body});
    return {status:res.status,...await res.json()};
  }
  return {tables,post};
}
test('45 questions keep positions and the original denominator across partial retries and duplicate requests',async()=>{
  const {post,tables}=setup('연습 교재',45);
  const answers=tables.answer_bank.map(r=>r.correct_answer);
  for(const n of [1,23,45])answers[n-1]=0;
  answers[6]=1;
  const request_id=crypto.randomUUID();
  const first=await post(answers,{request_id});
  assert.equal(first.status,200);
  assert.equal(first.score,41);assert.equal(first.total,45);
  assert.deepEqual(first.wrong_questions,[1,7,23,45]);
  assert.deepEqual(tables.submissions[0].answers,answers);
  assert.deepEqual(tables.submissions[0].wrong_detail.map(w=>w.p),[0,1,0,0]);
  assert.equal(first.wrong_detail,undefined);
  assert.deepEqual(await post(answers,{request_id}),first);
  assert.equal(tables.submissions.length,1);
  const ask=await post([],{type:'question',question:'질문',question_no:23,submission_id:first.submission_id});
  assert.equal(ask.status,200);
  assert.match(tables.questions[0].label,/23번 · 미응답/);
  const retry=await post([1,2,0,5],{parent_id:first.submission_id,retry_questions:first.wrong_questions});
  assert.equal(retry.score,3);assert.equal(retry.total,4);assert.deepEqual(retry.wrong_questions,[23]);
  const last=await post([3],{parent_id:retry.submission_id,retry_questions:[23]});
  assert.deepEqual(last.wrong_questions,[]);assert.equal(last.score,1);
});
test('empty sheets, missing positions and invalid choices still fail and fully answered sheets work',async()=>{
  const {post,tables}=setup('연습 교재',3,4);
  for(const bad of [[],[0,0,0],[1,2],[1,0,3,4],[1,null,2],[1,'0',2],[1,-1,2],[1,5,2],[1,0.5,2]]){
    assert.equal((await post(bad)).status,400);
  }
  assert.equal(tables.submissions.length,0);
  assert.equal((await post([1,2,3])).score,3);
});
test('skipped questions have no fabricated evidence and marked questions still require a reason',async()=>{
  assert.equal(read('server/reasoning-core.js'),read('reasoning-core.js'));
  const {post,tables}=setup('2027 빠작 중학 문학 독해 2',3);
  const reasoning={request_id:crypto.randomUUID(),items:[{n:1,reason:'근거'},{n:2},{n:3}]};
  assert.equal((await post([1,0,2],{reasoning})).status,400);
  reasoning.items[2].reason='다른 근거';
  const first=await post([1,0,2],{reasoning});
  assert.equal(first.status,200);assert.equal(first.reasoning_saved,true);
  assert.deepEqual(first.wrong_questions,[2,3]);
  assert.equal(tables.submissions[0].reasoning.items[1].reason,null);
  const next={request_id:crypto.randomUUID(),parent_id:first.submission_id,items:[{n:2,reason:'다시 풀이',mistake:'시간 부족'},{n:3}]};
  const retry=await post([2,0],{reasoning:next,retry_questions:[2,3]});
  assert.deepEqual(retry.wrong_questions,[3]);
  assert.equal(tables.submissions[1].reasoning.items[0].first_answer,0);
  assert.equal(tables.submissions[1].reasoning.items[1].mistake,null);
});
