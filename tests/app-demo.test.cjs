const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
function example(){
  // Intentionally no network, session or storage globals.
  const window={};
  vm.runInNewContext(read('learn-example.js'),{window});
  return window.StudentExample.call;
}

test('Public preview is a separate document with no authentication, RPC or grading frame',()=>{
  const demo=read('app-demo.html'),app=read('app.html');
  assert.match(read('index.html'),/class="btn app-tour" href="\/app-demo"/);
  assert.match(app,/href="\/app-demo"/);
  assert.doesNotMatch(app,/learn-example/);
  assert.match(demo,/connect-src 'none'/);
  assert.match(demo,/frame-src 'none'/);
  assert.match(demo,/form-action 'none'/);
  assert.match(demo,/learn-example\.js[\s\S]*learn\.js/);
  assert.doesNotMatch(demo,/config\.js|student-session|learn-api|<iframe|<form|manifest\.json/);
  assert.doesNotMatch(read('learn-example.js'),/fetch\(|localStorage|sessionStorage|StudentSession|LearnAPI/);
});

test('Homework, rank and growth are simulated once and reset on a fresh page',async()=>{
  const call=example(),initial=await call('dashboard');
  const id=initial.items.find(i=>!i.result).id;
  const {questions}=await call('open',{id});
  assert.equal(questions.length,2);
  const result=await call('submit',{id,answers:[2,1]});
  const record=result.items.find(i=>i.id===id).result;
  assert.equal(record.score,100);
  assert.equal(record.rank,1);
  assert.equal(result.xp,initial.xp+30);
  assert.equal(result.level,initial.level+1);
  const repeated=await call('submit',{id,answers:[1,2]});
  assert.equal(repeated.xp,result.xp);
  assert.equal(repeated.items.find(i=>i.id===id).result.score,100);
  const fresh=await example()('dashboard');
  assert.equal(fresh.xp,initial.xp);
  assert.ok(!fresh.items.find(i=>i.id===id).result);
  await assert.rejects(call('open',{id:'unavailable'}));
});

test('Example OX mistakes and daily bookmark points stay within the tour',async()=>{
  const call=example(),initial=await call('dashboard');
  const id='voice';
  await call('lit_mark',{id,number:1,saved:true});
  const first=await call('lit_submit',{id,answers:[2,2]});
  assert.equal(first.xp,initial.xp+2);
  const retry=await call('lit_retry_open',{id});
  assert.equal(retry.questions.length,1);
  const done=await call('lit_retry_submit',{id,revision:retry.revision,answers:[1]});
  assert.equal(done.retry_result.correct,1);
  assert.equal(done.xp,first.xp);
  for(let n=0;n<2;n++){
    const {revision}=await call('lit_book_open',{id,number:1});
    const replay=await call('lit_book_submit',{id,number:1,pick:1,revision});
    assert.equal(replay.xp,done.xp+1);
    assert.equal(replay.bookmark_result.credited,n===0);
  }
  assert.equal((await example()('dashboard')).bookmarks.length,0);
});
