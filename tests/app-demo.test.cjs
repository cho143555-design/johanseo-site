const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');

test('The old preview now routes to real literature practice',()=>{
 const home=read('index.html');
 assert.match(home,/href="\/app" data-event="student_open"><span>학생 페이지 둘러보기<\/span>/);
 assert.doesNotMatch(home,/href="\/app-demo|learn-example|href="\/app#literature"/);
 for(const name of ['seosan.html','app.html']){
  const page=read(name);
  assert.doesNotMatch(page,/학생 페이지 둘러보기|href="\/app-demo|learn-example|href="(?:\/app)?#literature"/);
 }
 assert.match(read('learn.js'),/href="#literature"/);
 const legacy=read('app-demo.html');
 assert.match(legacy,/http-equiv="refresh" content="0; url=\/app#literature"/);
 assert.doesNotMatch(legacy,/script|form|iframe/);
 assert.doesNotMatch(read('learn.js'),/StudentExample|demoPage/);
});

test('Guest RPC has no access to student credentials and is never a fallback',async()=>{
 const requests=[];
 const window={SUPABASE_URL:'https://example.test',SUPABASE_ANON_KEY:'public',
   StudentSession:{profile:null,withSession(){throw Error('unexpected token request')}}};
 const fetch=async(url,opts)=>{
  requests.push({url,opts});
  return {ok:true,json:async()=>({literature:[]})};
 };
 vm.runInNewContext(read('learn-api.js'),{window,fetch,AbortController,setTimeout,clearTimeout});
 await assert.rejects(window.LearnAPI.call('dashboard'),/로그인/);
 assert.equal(requests.length,0);
 await window.LearnAPI.practice('list');
 assert.equal(requests.length,1);
 const [{url,opts}]=requests;
 assert.equal(url,'https://example.test/rest/v1/rpc/learn_literature_guest');
 assert.equal(opts.credentials,'omit');
 assert.equal(opts.cache,'no-store');
 assert.deepEqual(JSON.parse(opts.body),{p_action:'list',p_data:{}});
});

test('Only published, active OX sets can be read. Neither guest function modifies learner records',()=>{
 const sql=read('server/literature-guest.sql');
 const functions=sql.slice(sql.indexOf('create function'));
 assert.match(sql,/enable row level security/);
 assert.match(functions,/stable security definer set search_path=''/);
 assert.match(functions,/stable security invoker set search_path=''/);
 assert.equal((functions.match(/join learning.literature_sets/g)||[]).length,2);
 assert.equal((functions.match(/t\.active/g)||[]).length,2);
 assert.match(functions,/jsonb_array_length\(choices\)<>jsonb_array_length\(qs\)/);
 assert.doesNotMatch(functions,/\b(insert|update|delete|truncate|student_id|literature_attempts|literature_bookmarks|credits)\b/i);
});
