const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const js=['learn-reader.js','learn.js'].map(name=>readFileSync(join(__dirname,'..',name),'utf8')).join('\n');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
// Student-only API fixture. Neither the question bank nor a sign-in shortcut
// is needed in the shipped app to test the quiz and gift screens.
function literatureAPI(){
 const key=[
  {prompt:'운동장은 거울이다.',options:['직유법','은유법','설의법','반어법'],answer:2,explanation:'거울에 빗댔어요.'},
  {prompt:'창문이 하품하며 내게 말을 걸었다.',options:['의인법','역설법','점층법','대구법'],answer:1,explanation:'사람의 행동을 해요.'},
  {prompt:'노란 피아노 소리',options:['시각에서 청각으로','촉각에서 시각으로','청각에서 시각으로','청각에서 후각으로'],answer:3,explanation:'청각의 시각화예요.'}
 ];
 let first,remaining=[],revision=0;
 function dashboard(){
  const correct=first?.filter(q=>q.answer===q.picked).length;
  const result=first?{correct,total:key.length,score:Math.round(correct/key.length*100)}:null;
  return {items:[],classes:[],feedback:[],xp:19,level:4,thresholds:[0,5,10,15,20,25,30,35,40,45],
   gifts:[],pinball_balls:first?key.length:0,
   literature:[{id:'warmup',kind:'literature',title:'비유와 감각적 심상',count:key.length,basic:true,result,remaining:remaining.length,revision}]};
 }
 return async (action,body)=>{
  if(action==='dashboard')return dashboard();
  assert.equal(body.id,'warmup');
  if(action==='lit_open')return {questions:first||key.map(({prompt,options})=>({prompt,options}))};
  if(action==='lit_submit'){
   assert.equal(first,undefined);
   assert.equal(body.answers.length,key.length);
   first=key.map((q,j)=>({...q,picked:body.answers[j]}));
   remaining=first.map((q,j)=>({...q,number:j+1})).filter(q=>q.picked!==q.answer);
   return dashboard();
  }
  assert.ok(remaining.length);
  if(action==='lit_retry_open')return {revision,questions:remaining.map(({number,prompt,options})=>({number,prompt,options}))};
  assert.equal(action,'lit_retry_submit');
  assert.equal(body.revision,revision);
  assert.equal(body.answers.length,remaining.length);
  const questions=remaining.map((q,j)=>({...q,picked:body.answers[j]}));
  remaining=questions.filter(q=>q.picked!==q.answer);
  revision++;
  return {...dashboard(),retry_result:{questions,correct:questions.length-remaining.length,total:questions.length}};
 };
}
async function app(hash,call=literatureAPI(),{search='',practice,QuickStudy,Pinball,account={id:'account',name:'연습'}}={}){
 const nodes=new Map(), events={};
 function el(id){
  if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',close(){this.open=false},showModal(){this.open=true},querySelectorAll(){return []},focus(){},setAttribute(){},removeAttribute(){},addEventListener(){},insertAdjacentHTML(){}});
  return nodes.get(id);
 }
 const location={hash,search,pathname:'/app',origin:'https://example.test'},listen=(name,f)=>events[name]=f;
 const history={replaceState(_state,_title,url){
  const next=new URL(url,'https://example.test/app'+location.search);
  location.hash=next.hash;location.search=next.search;
 }};
 const document={getElementById:el,addEventListener:listen,body:{classList:{add(){}}}};
 let session;
 vm.runInNewContext(js,{window:{addEventListener:listen,scrollTo(){},history,QuickStudy,Pinball},document,location,history,URLSearchParams,Intl,
   LearnAPI:{call,practice},StudentSession:{mount(opts){session=opts;opts.onChange(account)},logout:()=>session.onChange(null)},setTimeout:()=>0,clearTimeout(){}});
 await tick();
 return {
  el,location,session,
  async signIn(student){session.onChange(student);await tick()},
  html:()=>el('content').innerHTML,body:()=>el('body').innerHTML,dialog:()=>el('modal').innerHTML,
  async jump(hash){location.hash=hash;events.hashchange();await tick()},
  graded:data=>events.message({origin:location.origin,source:el('gradeFrame').contentWindow,data:{type:'grading-refresh',...data}}),
  click:(click,id='')=>events.click({target:{closest:()=>({dataset:{click,id}})}}),
  answer:(answers,start=0)=>answers.forEach((v,j)=>events.change({target:{name:'answer'+(j+start),form:{id:'attempt'},value:String(v)}})),
  send:()=>events.submit({preventDefault(){},target:{id:'attempt'}})
 };
}
test('Private student routes remain protected, regardless of preview query parameters',async()=>{
 for(const [search,hash] of [['','#literature/bookmarks'],['?demo=1','#grading'],['?demo=1&preview=1','#me'],['?demo=1','#literature/warmup/retry'],['?demo=1','#pinball']]){
  const calls=[],api=literatureAPI();
  const a=await app(hash,(action,body)=>{calls.push(action);return api(action,body)},{search,account:null});
  assert.equal(a.session?.required,true);
  assert.equal(a.el('login').hidden,false);
  assert.equal(a.el('content').hidden,true);
  assert.equal(a.el('nav').hidden,true);
  for(const dest of ['#home','#me','#literature/warmup','#ask','#scores','#book','#literature/bookmarks','#pinball']){
   await a.jump(dest);
   assert.equal(a.html(),'');
  }
  assert.deepEqual(calls,[]);
  await a.jump('#login-literature');
  await a.signIn({id:'first',name:'학생 하나'});
  assert.deepEqual(calls,['dashboard']);
  assert.match(a.html(),/비유와 감각적 심상/);
  assert.equal(a.el('login').hidden,true);
 }
});
test('Profile offers only ordinary sign-out',async()=>{
 const a=await app('#me');
 assert.equal(a.html().match(/로그아웃/g)?.length,1);
 assert.match(a.html(),/data-click="logout"/);
 await a.click('logout');
 assert.equal(a.el('login').hidden,false);
 assert.equal(a.el('modal').open,false);
});
test('Signing out closes the open dialog, clears drafts and hides a previous student’s work',async()=>{
 const a=await app('#literature/warmup');
 a.answer([2,1,3]);a.send();
 assert.equal(a.el('modal').open,true);
 await a.click('logout');
 assert.equal(a.el('modal').open,false);
 assert.equal(a.dialog(),'');
 assert.equal(a.el('nav').innerHTML,'');
 assert.equal(a.el('login').hidden,false);
 assert.equal(a.el('content').hidden,true);
 assert.equal(a.html(),'');
 await a.jump('#literature/warmup');
 assert.equal(a.html(),'');
 await a.signIn({id:'second',name:'학생 둘'});
 assert.match(a.body(),/운동장은 거울/);
 assert.doesNotMatch(a.body(),/checked/);
 await a.jump('#me');
 assert.match(a.html(),/학생 둘/);
 assert.doesNotMatch(a.html(),/연습 학생/);
});
test('A late dashboard response cannot replace the next student’s view',async()=>{
 let release;
 const delayed=new Promise(resolve=>{release=resolve});
 const api=literatureAPI();
 let calls=0;
 const a=await app('#literature',action=>++calls===1?delayed:api(action));
 await a.click('logout');
 await a.signIn({id:'other',name:'학생 둘'});
 assert.match(a.html(),/비유와 감각적 심상/);
 const old=await api('dashboard');
 old.literature[0].title='이전 계정의 기록';
 release(old);await tick();
 assert.match(a.html(),/비유와 감각적 심상/);
 assert.doesNotMatch(a.html(),/이전 계정의 기록/);
});
test('Login only offers sign-in and plain confirmation number help',()=>{
 const html=readFileSync(join(__dirname,'../app.html'),'utf8');
 const login=html.match(/<section class="login"[^>]*>([\s\S]*?)<\/section>/)[1];
 assert.match(login,/id="studentSession"/);
 assert.match(login,/<p class="pin-help">확인 번호를 모른다면 선생님께 문의해주세요\.<\/p>/);
 assert.doesNotMatch(login,/<a\b|#literature|#idiom|#sound/);
});
test('Album and stage details hide locked images and names until unlocked',async()=>{
 const a=await app('#me');
 assert.equal(a.html().match(/data-click="stage"/g).length,10);
 const names=['1','2','3','4','5','official','6','pearl','hatchling','embrace'];
 for(let j=1;j<=10;j++){
  const asset='scholar-'+names[j-1]+'.webp';
  assert.ok(existsSync(join(__dirname,'../brand',asset)));
  assert.equal(a.html().includes('/brand/'+asset),j<=4);
  a.click('stage',String(j));
  assert.equal(a.dialog().includes('/brand/'+asset),j<=4);
  if(j>4){
   assert.doesNotMatch(a.dialog(),/<img|청룡|갓을 쓴/);
   assert.match(a.dialog(),/>\?<\/b>/);
   assert.ok(a.dialog().includes('누적 '+(j-1)*5+'P'));
  }
 }
 assert.doesNotMatch(a.html(),/\[object Object\]|baekho-|undefined/);
 assert.doesNotMatch(a.html(),/청룡|갓을 쓴|미리보기/);
 assert.equal(a.html().match(/class="mystery"/g).length,6);
 const api=literatureAPI();
 const max=await app('#me',async()=>({...await api('dashboard'),level:10,xp:45}));
 assert.doesNotMatch(max.html(),/class="mystery"/);
 for(const name of names)assert.ok(max.html().includes('/brand/scholar-'+name+'.webp'));
 max.click('stage','10');
 assert.match(max.dialog(),/청룡과 백호/);
 assert.match(a.html(),/4 \/ 10/);
 await a.jump('#shop');
 assert.match(a.html(),/다음 선물은 Lv. 5/);
 assert.doesNotMatch(a.html(),/상점|상품|신청|차감|교환|수령 대기/);
});
test('Signed-in literature pays balls, then only a server-confirmed pinball play changes levels and gifts',async()=>{
 let game,closed=0,played;
 const Pinball={mount(_root,opts){game=opts;return ()=>closed++}};
 const api=literatureAPI(),request={request_id:'12345678-1234-4123-8123-123456789012',count:1};
 const a=await app('#home',async(action,body)=>{
  if(action==='pinball_play'){
   played=JSON.parse(JSON.stringify(body));
   return {slots:[8],points:1,growth:{xp:20,level:5,pinball_balls:2,thresholds:game.data.thresholds,
     gifts:[{level:5,earned_at:'2026-12-28'}]}};
  }
  return api(action,body);
 },{Pinball});
 assert.match(a.html(),/문학 퀴즈/);
 assert.match(a.html(),/href="#plinko"/);
 await a.jump('#literature');
 assert.match(a.html(),/비유와 감각적 심상/);
 await a.jump('#literature/warmup');
 assert.equal(a.body().match(/fieldset class/g).length,3);
 assert.doesNotMatch(a.body(),/해설|정답|반 등수/);
 a.answer([2,1,3]);a.send();
 assert.match(a.dialog(),/제출할까요/);
 await a.click('submit','warmup');
 assert.equal(a.el('modal').open,false);
 assert.equal(a.el('toast').textContent,'플링코 공 3개 획득');
 assert.match(a.html(),/3문항 중 3개 정답/);
 assert.match(a.body(),/청각의 시각화/);
 assert.doesNotMatch(a.html(),/반 등수|반 평균/);
 await a.jump('#me');
 assert.match(a.html(),/누적 19P/);
 assert.doesNotMatch(a.html(),/갓을 쓴 백호/);
 await a.jump('#plinko');
 assert.equal(game.data.pinball_balls,3);
 assert.equal(game.data.level,4);
 assert.equal(played,undefined);
 const result=await game.play(request);
 assert.deepEqual(played,request);
 assert.equal(result.slots[0],8);
 assert.equal(result.points,1);
 assert.equal(a.el('modal').open,false);
 assert.doesNotMatch(a.dialog(),/레벨 업!|백호/);
 await a.jump('#gifts');assert.match(a.html(),/받을 선물 1개/);
 assert.equal(closed,1);
 await a.jump('#literature/warmup');assert.doesNotMatch(a.body(),/제출하고/);
 await a.jump('#scores');assert.doesNotMatch(a.html(),/비유와 감각적 심상/);
 await a.jump('#me');assert.match(a.html(),/누적 20P/);
 a.click('stage','5');assert.match(a.dialog(),/갓을 쓴 백호/);
});
test('An in-flight pinball result cannot change the next student’s balance or open a dialog',async()=>{
 let game,release,closed=0;
 const Pinball={mount(_root,opts){game=opts;return ()=>closed++}};
 const start=await literatureAPI()('dashboard');
 const a=await app('#pinball',action=>{
  if(action==='dashboard')return {...start,pinball_balls:1};
  assert.equal(action,'pinball_play');
  return new Promise(resolve=>{release=resolve});
 },{Pinball});
 const play=game.play({request_id:'22345678-1234-4123-8123-123456789012',count:1});
 await tick();
 await a.click('logout');
 assert.equal(closed,1);
 assert.equal(a.html(),'');
 await a.jump('#me');await a.signIn({id:'second',name:'학생 둘'});
 release({slots:[4],points:10,growth:{level:6,xp:29,thresholds:start.thresholds,pinball_balls:0,gifts:[]}});
 await Promise.allSettled([play]);
 await a.jump('#me');
 assert.match(a.html(),/학생 둘/);
 assert.match(a.html(),/누적 19P/);
 assert.equal(a.el('modal').open,false);
 await a.jump('#pinball');
 assert.equal(game.data.pinball_balls,1);
});
test('Literature retries present only unresolved mistakes, preserve first results and pay just once',async()=>{
 const a=await app('#literature/warmup');
 const retry='#literature/warmup/retry';
 const page=()=>a.html()+(a.html().includes('id="body"')?a.body():'');
 const submit=async answers=>{
  a.answer(answers);a.send();
  await a.click('submit','warmup');
 };
 const checkRetryForm=n=>{
  assert.match(a.body(),/<form id="attempt"/);
  assert.equal((a.body().match(/<fieldset /g)||[]).length,n);
  assert.doesNotMatch(a.body(),/운동장은 거울|checked|해설|내 답|정답/);
  assert.match(a.body(),/노란 피아노 소리/);
 };
 await submit([2,2,4]);
 assert.equal(a.el('toast').textContent,'플링코 공 3개 획득');
 a.click('close');
 assert.match(a.html(),/3문항 중 1개 정답/);
 assert.match(page(),/오답 다시 풀기/);
 assert.ok(page().includes('href="'+retry+'"'));
 await a.jump('#literature');
 assert.ok(a.html().includes('href="'+retry+'"'));
 await a.jump(retry);
 checkRetryForm(2);
 assert.match(a.body(),/창문이 하품/);
 await submit([1,4]);
 assert.equal(a.location.hash,'#literature/warmup/correction');
 assert.match(page(),/오답 다시 풀기/);
 assert.ok(page().includes('href="'+retry+'"'));
 await a.jump('#literature');
 assert.ok(a.html().includes('href="'+retry+'"'));
 await a.jump(retry);
 checkRetryForm(1);
 assert.doesNotMatch(a.body(),/창문이 하품/);
 await submit([3]);
 assert.equal(a.el('toast').textContent,'복습 결과를 저장했어요.');
 assert.doesNotMatch(page(),/오답 다시 풀기|warmup\/retry/);
 await a.jump('#literature');
 assert.doesNotMatch(a.html(),/warmup\/retry/);
 await a.jump('#literature/warmup');
 assert.match(a.html(),/3문항 중 1개 정답/);
 assert.deepEqual([...a.body().matchAll(/value="(\d+)" checked/g)].map(m=>Number(m[1])),[2,2,4]);
 assert.doesNotMatch(page(),/오답 다시 풀기|warmup\/retry/);
 await a.jump(retry);
 assert.doesNotMatch(page(),/<form id="attempt"|제출하고 채점하기/);
 await a.jump('#me');
 assert.match(a.html(),/누적 19P/);
 await a.jump('#gifts');
 assert.match(a.html(),/다음 선물은 Lv. 5/);
});
test('A perfect first submission stays complete even when the retry URL is opened directly',async()=>{
 const a=await app('#literature/warmup');
 a.answer([2,1,3]);a.send();await a.click('submit','warmup');
 assert.doesNotMatch(a.html(),/warmup\/retry/);
 await a.jump('#literature');
 assert.doesNotMatch(a.html(),/warmup\/retry/);
 await a.jump('#literature/warmup/retry');
 assert.doesNotMatch(a.html()+a.body(),/<form id="attempt"|제출하고 채점하기|불러오지 못했어요/);
});
test('A returning student sees outstanding mistakes before fresh sets and submits the server revision',async()=>{
 const calls=[];
 let remaining=1;
 const a=await app('#literature',async(action,d)=>{
  calls.push([action,JSON.parse(JSON.stringify(d||{}))]);
  const row={number:2,prompt:'두 번째 문제',options:['가','나']};
  if(action==='lit_retry_open')return {revision:3,questions:[row]};
  if(action==='lit_retry_submit')remaining=0;
  return {items:[],classes:[],feedback:[],gifts:[],xp:1,thresholds:[0,2,3,4,5,6,7,8,9,10],level:1,
   literature:[
    {id:'first',kind:'literature',title:'첫 주제',basic:true,count:3,result:null},
    {id:'later',kind:'literature',title:'둘째 주제',basic:false,count:3,result:{correct:1,total:3,score:33},revision:remaining?3:4,remaining}],
   ...(!remaining?{retry_result:{correct:1,total:1,questions:[{...row,answer:2,picked:2,explanation:'근거'}]}}:{})};
 });
 assert.match(a.html(),/2 \/ 6문항 완료/);
 assert.match(a.html().split('</section>')[0],/href="#literature\/later\/retry"/);
 await a.jump('#literature/later/retry');
 assert.match(a.body(),/두 번째 문제/);
 a.answer([2]);a.send();await a.click('submit','later');
 assert.deepEqual(calls.at(-1),['lit_retry_submit',{id:'later',answers:[2],revision:3}]);
 assert.match(a.html(),/이번 복습 1문항 중 1개 정답/);
 assert.match(a.html(),/근거/);
 await a.jump('#literature');
 assert.match(a.html(),/3 \/ 6문항 완료/);
 assert.match(a.html().split('</section>')[0],/href="#literature\/first"/);
 assert.doesNotMatch(a.html(),/later\/retry/);
});
test('Real study uses server credit totals, sends only attempted choices, keeps drafts and displays the cap',async()=>{
 const calls=[];
 let submitted=false;
 const a=await app('#literature/abc',async(action,d)=>{
  calls.push([action,JSON.parse(JSON.stringify(d||{}))]);
  if(action==='lit_open')return {questions:[{prompt:'<시>',options:['가','나'],...(submitted?{answer:1,picked:2,explanation:'근거'}:{})}]};
  if(action==='lit_submit')submitted=true;
  return {items:[],classes:[],feedback:[],gifts:submitted?[{level:10,earned_at:'2026-12-28'}]:[],
   xp:submitted?105:99,thresholds:[0,3,6,13,21,36,50,75,80,100],level:submitted?10:9,
   literature:[{id:'abc',kind:'literature',title:'단서',count:1,result:submitted?{correct:0,total:1,score:0}:null}]};
 });
 assert.match(a.body(),/&lt;시&gt;/);
 a.answer([2]);await a.jump('#literature');await a.jump('#literature/abc');
 assert.match(a.body(),/value="2" checked/);
 a.send();await a.click('submit','abc');
 assert.deepEqual(calls.find(c=>c[0]==='lit_submit'),['lit_submit',{id:'abc',answers:[2]}]);
 assert.equal(a.el('modal').open,false);assert.doesNotMatch(a.dialog(),/백호|레벨 업!/);
 assert.match(a.body(),/근거/);
 await a.jump('#me');
 assert.match(a.html(),/최고 레벨/);assert.match(a.html(),/누적 105P/);
 assert.doesNotMatch(a.html(),/undefined|NaN|Lv. 11/);
 await a.jump('#gifts');assert.match(a.html(),/수령 대기/);assert.doesNotMatch(a.html(),/Lv. 11/);
});

test('Assigned homework grants 30 balls per submission while leaving the answer sheet and level alone',async()=>{
 let graded=false,game;
 const Pinball={mount(_root,opts){game=opts}};
 const initial=await literatureAPI()('dashboard');
 const hw={id:'hw',kind:'homework',title:'과제',set_code:'hw',date:'2026-12-29',count:45};
 const a=await app('#grading/hw',async action=>{
  assert.equal(action,'dashboard');
  return {...initial,pinball_balls:graded?30:0,items:[{...hw,result:graded?
   {score:80,total:45,correct:36,submitted_at:hw.date}:null}]};
 },{Pinball});
 a.el('gradeFrame').contentWindow={canLeaveGrading:()=>true};
 graded=true;
 await a.graded({set_code:'hw'});
 assert.equal(a.el('modal').open,false);
 assert.match(a.html(),/id="gradeFrame"/);
 assert.equal(a.el('toast').textContent,'플링코 공 30개 획득');
 await a.jump('#pinball');
 assert.equal(game.data.pinball_balls,30);
 assert.equal(game.data.level,4);
 assert.equal(game.data.xp,19);
});
test('Grading and asking questions stay inside the signed-in app, including deep links',async()=>{
 const a=await app('#grading/Ab%2FC',literatureAPI(),{account:null});
 assert.equal(a.location.hash,'#grading/Ab%2FC');
 assert.doesNotMatch(a.html(),/iframe/);
 await a.signIn({id:'new',name:'학생'});
 assert.match(a.html(),/src="\/homework\?embedded=1&amp;set=Ab%2FC"/);
 const frame=a.el('gradeFrame');
 frame.contentWindow={canLeaveGrading:()=>false};
 await a.jump('#book');
 assert.equal(a.location.hash,'#grading/Ab%2FC');
 frame.contentWindow.canLeaveGrading=()=>true;
 await a.jump('#book');
 assert.match(a.html(),/href="#grading"/);
 await a.jump('#ask');
 assert.match(a.html(),/embedded=1#askFold/);
 await a.click('logout');
 assert.equal(a.html(),'');
 await a.jump('#grading');
 assert.equal(a.html(),'');
});

test('Two rounds share one topic while prior answers and the second round remain separate',async()=>{
 const a=await app('#literature',async action=>{
  if(action==='lit_open')return {questions:[
   {prompt:'먼저 읽어 보세요.',options:['가','나'],answer:1,picked:1,explanation:'첫 문단\n\n둘째 문단\n\n<마지막 문단>'}
  ]};
  const result={correct:3,total:3,score:100};
  return {items:[],classes:[],feedback:[],gifts:[],xp:1,thresholds:[0,5,10,15,20,25,30,35,40,45],level:1,
   literature:[
    {id:'first',kind:'literature',title:'문학의 갈래 · 1회',basic:true,count:3,result,remaining:0},
    {id:'new',kind:'literature',title:'문학의 갈래 · 2회',basic:true,count:3,result:null},
    {id:'compare1',kind:'literature',title:'직유와 은유 · 1회',basic:false,count:3,result:null},
    {id:'compare2',kind:'literature',title:'직유와 은유 · 2회',basic:false,count:3,result:null}
   ]};
 });
 assert.match(a.html(),/3 \/ 12문항 완료/);
 assert.match(a.html(),/<summary>첫 풀이 기록과 해설 · 1세트<\/summary>/);
 assert.match(a.html(),/href="#literature\/first"/);
 assert.match(a.html(),/href="#literature\/new"/);
 assert.match(a.html(),/총 6문항 · 3문항 남음/);
 assert.match(a.html(),/2회 풀기/);
 assert.match(a.html(),/총 6문항 · 3문항씩/);
 assert.match(a.html(),/href="#literature\/compare1"/);
 assert.doesNotMatch(a.html(),/href="#literature\/compare2"/);
 await a.jump('#literature/first');
 assert.match(a.body(),/<p>첫 문단<\/p><p>둘째 문단<\/p><p>&lt;마지막 문단&gt;<\/p>/);
 assert.doesNotMatch(a.body(),/제출하고 채점하기/);
 await a.jump('#gifts');
 assert.match(a.html(),/레벨이 오를 때마다 수업 시간에 선물 증정 🎁/);
});
test('Textbook reader preserves text and shows one question, even on a shared extract',async()=>{
 const entry={id:'book1',title:'문학개념어 · 1강 · 단원 · 1회',kind:'literature',count:3};
 const stub={w:240,h:60,src:'data:image/png;base64,AA=='};
 const pages={a:{...stub,text:'　春夜 ⟦月⟧\n\n  落花 & <script>X</script>'},b:{text:'第二\n- 甲, 「乙」 -'},c:{text:'㉠ ⟦장면⟧'},d:{text:'개념 내용'}};
 const questions=['a','a','b'].map((k,j)=>({sheet:j===2?['a',k]:[k],prompt:'79쪽 · Q'+(j+1)+' ①\n선지 '+(j+1),options:['O','X']}));
 const calls=[];
 let done=false,retried=false;
 const a=await app('#literature',async(action,opts)=>{
  calls.push([action,JSON.parse(JSON.stringify(opts))]);
  const keys=questions.map((q,j)=>({...q,picked:1,answer:j===1?2:1,notes:['c'],concept:['d'],reference:'개념 정리 · 180–181쪽',explanation:'단원 해설 · 220쪽'}));
  if(action==='lit_open')return {questions:done?keys:questions,plates:pages};
  if(action==='lit_retry_open')return {questions:[{...questions[1],number:2}],plates:pages,revision:0};
  if(action==='lit_retry_submit')retried=true;
  if(action==='lit_submit')done=true;
  return {items:[],classes:[],feedback:[],gifts:[],xp:0,pinball_balls:done?3:0,level:1,thresholds:[0,5,10,15,20,25,30,35,40,45],
    literature:[{...entry,result:done?{correct:2,total:3,score:67}:null,remaining:done&&!retried?1:0},
    {...entry,id:'b2',title:'문학개념어 체화서 · DAY 01 · 단원 · 1회'},
    {...entry,id:'old',title:'이전 세트',result:{correct:1,total:3},remaining:0}],
    ...(retried?{retry_result:{questions:[{...keys[1],number:2,picked:2}],plates:pages,total:1,correct:1}}:{})};
 });
 assert.match(a.html(),/이전 퀴즈 기록/);
 assert.match(a.html(),/0 \/ 6문항/);
 assert.doesNotMatch(a.html(),/체화서|DAY 01|교재 선택|첫 제출/);
 assert.ok(a.html().includes('<strong>평가원 기출문제</strong>로 공부하는 <strong>문학 개념어</strong>'));
 assert.match(a.html(),/2회 · 3문항/);
 assert.ok(a.html().includes('href="#literature/bookmarks"'));
 await a.jump('#literature/book1');
 assert.doesNotMatch(a.html(),/체화서|DAY 01|첫 제출/);
 assert.equal((a.body().match(/ox-copy ox-source/g)||[]).length,1);
 assert.match(a.body(),/　春夜 <u>月<\/u><\/span>\n<span class="ox-line"><\/span>\n<span class="ox-line">  落花 &amp; &lt;script&gt;X&lt;\/script&gt;/);
 assert.match(a.body(),/Q1 ①/);assert.doesNotMatch(a.body(),/쪽/);
 assert.match(a.body(),/문제 1 \/ 3/);assert.match(a.body(),/다음 문제/);
 assert.match(a.body(),/선지 1/);assert.doesNotMatch(a.body(),/선지 2|선지 3|단원 해설|개념 정리|다음 지문|<img|<script|<canvas/);
 await a.click('expand-page');
 assert.match(a.dialog(),/春夜/);assert.doesNotMatch(a.dialog(),/<script|<img/);
 a.answer([1]);await a.click('passage','1');
 assert.equal(a.el('jump0').className,'filled');assert.equal(a.el('jump1').className,'');
 assert.match(a.body(),/선지 2/);assert.match(a.body(),/春夜/);
 assert.doesNotMatch(a.body(),/선지 1|선지 3/);
 await a.jump('#literature');await a.jump('#literature/book1');
 assert.match(a.body(),/문제 2 \/ 3/);
 await a.click('passage','2');
 assert.match(a.body(),/선지 3/);assert.match(a.body(),/第二/);
 assert.match(a.body(),/ox-byline">- 甲, 「乙」 -/);
 assert.equal((a.body().match(/ox-copy ox-source/g)||[]).length,2);
 a.answer([1],2);a.send();
 assert.match(a.body(),/문제 2 \/ 3/);
 assert.equal(a.el('toast').textContent,'아직 답하지 않은 문항이 있어요.');
 a.answer([1],1);await a.click('passage','0');
 assert.equal((a.body().match(/ checked/g)||[]).length,1);
 await a.click('passage','2');a.send();await a.click('submit','book1');
 assert.deepEqual(calls.find(c=>c[0]==='lit_submit')[1],{id:'book1',answers:[1,1,1],reader:'ox1'});
 assert.match(a.body(),/단원 해설/);assert.match(a.body(),/개념 정리/);assert.doesNotMatch(a.body(),/쪽/);
 assert.match(a.body(),/㉠ <u>장면<\/u>/);assert.match(a.body(),/개념 내용/);
 assert.doesNotMatch(a.body(),/선지 2|선지 3|<img|<canvas/);
 await a.click('expand-notes');assert.match(a.dialog(),/㉠ <u>장면<\/u>/);
 await a.click('expand-concept');assert.match(a.dialog(),/개념 내용/);
 await a.click('passage','1');
 assert.match(a.body(),/선지 2/);assert.match(a.body(),/class="tag wrong"/);
 await a.jump('#literature/book1/retry');
 assert.match(a.body(),/선지 2/);assert.doesNotMatch(a.body(),/선지 1|단원 해설/);
 a.answer([2]);a.send();await a.click('submit','book1');
 assert.match(a.html(),/이번 복습 1문항 중 1개 정답/);
 assert.match(a.body(),/단원 해설/);
 assert.deepEqual(calls.find(c=>c[0]==='lit_retry_submit')[1],{id:'book1',answers:[2],revision:0,reader:'ox1'});
 await a.jump('#literature');
 assert.match(a.html(),/3 \/ 6문항/);assert.doesNotMatch(a.html(),/다시 풀 오답/);
});
test('A bookmark follows its original question through grading, review, repeat and removal',async()=>{
 const entry={id:'book1',title:'문학개념어 체화서 · DAY 01 · 단원 · 1회',kind:'literature',count:2};
 const plates={a:{w:240,h:60,src:'data:image/png;base64,AA=='}};
 const questions=[1,2].map(n=>({sheet:['a'],prompt:'8쪽 · Q'+n+'\n선지 '+n,options:['O','X']}));
 let saved=false,done=false,reviews=0;
 const marks=()=>saved?[{id:entry.id,number:2,reviews,prompt:questions[1].prompt,reviewed_at:reviews?new Date().toISOString():null}]:[];
 const state=()=>({items:[],classes:[],feedback:[],gifts:[],xp:0,pinball_balls:done?(reviews?3:2):0,level:1,
   thresholds:[0,60,180,360,600,900,1260,1680,2160,2700],bookmarks:marks(),
   literature:[{...entry,result:done?{correct:1,total:2,score:50}:null,remaining:done&&!reviews?1:0}]});
 const graded=questions.map((q,j)=>({...q,picked:1,answer:j+1,notes:['a'],concept:['a'],reference:'개념',explanation:'해설 내용'}));
 const a=await app('#literature/book1',async(action,body)=>{
  if(action==='dashboard')return state();
  assert.equal(body.id,entry.id);
  if(action==='lit_open')return {questions:done?graded:questions,plates};
  if(action==='lit_submit'){done=true;return state()}
  assert.equal(body.number,2);
  if(action==='lit_mark'){saved=body.saved;return {bookmarks:marks()}}
  assert.ok(saved&&done);
  assert.equal(body.reader,'ox1');
  if(action==='lit_book_open')return {revision:reviews,questions:[{...questions[1],number:2}],plates};
  assert.equal(action,'lit_book_submit');
  assert.equal(body.revision,reviews++);
  assert.equal(body.pick,2);
  return {...state(),bookmark_result:{questions:[{...graded[1],picked:2,number:2}],plates,credited:reviews===1}};
 });
 await a.click('passage','1');
 assert.match(a.body(),/data-id="book1\/2"/);
 await a.click('mark','book1/2');
 await a.jump('#literature/bookmarks');
 assert.match(a.html(),/회차 먼저 풀기/);assert.match(a.html(),/Q2/);assert.doesNotMatch(a.html(),/8쪽/);
 assert.doesNotMatch(a.html(),/북마크 복습하기/);
 await a.jump('#literature/book1');
 assert.match(a.body(),/선지 2/);
 assert.match(a.body(),/ox-paper ox-source/); // Legacy input only.
 a.answer([1],1);await a.click('passage','0');a.answer([1]);await a.click('passage','1');
 a.send();await a.click('submit','book1');
 assert.equal(a.el('toast').textContent,'플링코 공 2개 획득');
 await a.click('passage','1');
 assert.match(a.body(),/data-id="book1\/2"[^>]+aria-pressed="true"/);
 for(let round=1;round<=2;round++){
  await a.jump('#literature/bookmarks');
  assert.match(a.html(),/href="#literature\/bookmarks\/book1\/2"/);
  if(round===2)assert.match(a.html(),/오늘 복습 완료/);
  await a.jump('#literature/bookmarks/book1/2');
  assert.match(a.body(),/선지 2/);
  assert.doesNotMatch(a.body(),/선지 1|해설 내용/);
  a.answer([2]);await a.send();
  assert.match(a.html(),/누적 0P/);
  assert.match(a.body(),/해설 내용/);
  assert.equal(a.el('toast').textContent,round===1?'플링코 공 1개 획득':'복습을 마쳤어요.');
 }
 await a.click('mark','book1/2');
 assert.match(a.html(),/저장한 문항이 없어요/);
 await a.jump('#literature');
 assert.match(a.html(),/2 \/ 2문항/);
});
test('In-class assessments stay out of student navigation, tasks and scores while homework and literature remain',async()=>{
 const d=await literatureAPI()('dashboard');
 const exam={date:'2026-12-29',class_id:'c',title:'Hidden activity',count:1};
 d.classes=[{id:'c',name:'연습반'}];
 d.items=['test','quiz','offline'].flatMap(kind=>[
   {...exam,kind,id:kind},
   {...exam,kind,id:kind+'-done',result:{score:95,submitted_at:exam.date}}
 ]);
 d.items.push({...exam,id:'hw',title:'배정 과제',kind:'homework',set_code:'hw'},
  {...exam,id:'prior',title:'제출한 과제',kind:'homework',set_code:'prior',result:{score:90,submitted_at:exam.date}});
 const calls=[];
 const a=await app('#home',async action=>{calls.push(action);return d});
 assert.match(a.html(),/배정 과제/);
 assert.match(a.html(),/제출한 과제/);
 assert.match(a.html(),/href="#literature"/);
 assert.match(a.html(),/href="#grading"/);
 for (const route of ['#home','#scores','#all','#test','#quiz','#item/quiz','#item/test-done','#item/offline']){
  await a.jump(route);
  assert.doesNotMatch(a.html()+a.el('nav').innerHTML,/테스트|복습 퀴즈|Hidden activity|#test|#quiz/);
  if(route==='#scores')assert.match(a.html(),/제출한 과제/);
  if(route==='#test'||route==='#quiz')assert.equal(a.location.hash,'#home');
 }
 assert.deepEqual(calls,['dashboard']);
 assert.equal(d.items.length,8);
});

test('The student greeting uses the signed-in name and gives pending homework priority',async()=>{
 const a=await app('#home');
 assert.match(a.html(),/연습 학생,<br>국어 1등급을 향하여!/);
 const d=await literatureAPI()('dashboard');
 d.items=[{id:'hw',kind:'homework',set_code:'hw',title:'배정 과제',date:'2026-12-29',count:1}];
 const b=await app('#home',async()=>d);
 assert.match(b.html(),/1개<\/span> 남았어요/);
 assert.doesNotMatch(b.html(),/국어 1등급을 향하여!/);
});

function publicBook(){
 const id='11111111-1111-1111-1111-111111111111';
 const requests=[];
 const practice=async(action,body)=>{
  requests.push(action);
  if(action==='list')return {literature:[{id,title:'문학개념어 · 0강 · 화자, 청자, 대상 · 1회',kind:'literature',count:2}]};
  assert.equal(body.id,id);
  const questions=[1,2].map(number=>({number,prompt:number+'\nOX',sheet:['s'],options:['O','X']}));
  const plates={s:{text:'지문'}};
  if(action==='open')return {questions,plates};
  assert.equal(action,'check');
  return {questions:questions.map((q,j)=>({...q,answer:1,picked:body.answers[j],notes:['n'],explanation:'해설'})),
   plates:{...plates,n:{text:'해설 본문'}}};
 };
 return {practice,requests,hash:'#literature/'+id};
}
test('Guests can solve a real set, review and retry mistakes without calling the student API',async()=>{
 const {practice,hash,requests}=publicBook();
 const student=[];
 const a=await app('#literature',action=>student.push(action),{account:null,practice});
 assert.equal(a.el('login').hidden,true);
 assert.match(a.html(),/0 \/ 2문항/);
 assert.doesNotMatch(a.html(),/북마크/);
 await a.jump(hash);
 assert.doesNotMatch(a.body(),/해설 본문|북마크/);
 a.answer([2,1]);a.send();await tick();
 assert.match(a.body(),/해설 본문/);
 assert.match(a.html(),/2문항 중 1문항 정답/);
 await a.jump(hash+'/retry');
 assert.match(a.body(),/문제 1 \/ 1/);
 a.answer([1]);a.send();await tick();
 assert.match(a.html(),/1문항 중 1문항 정답/);
 await a.jump('#literature');
 assert.match(a.html(),/2 \/ 2문항/);
 assert.deepEqual(requests,['list','open','check']);
 await a.jump('#login-literature');
 assert.equal(a.el('login').hidden,false);
 await a.jump('#literature');
 assert.match(a.html(),/0 \/ 2문항/);
 assert.deepEqual(student,[]);
});
test('Late guest answer reviews cannot enter a signed-in session',async()=>{
 const {practice,hash}=publicBook();
 let finish;
 const delay=new Promise(resolve=>finish=resolve);
 const actions=[],api=literatureAPI();
 const a=await app(hash,(action,body)=>{actions.push(action);return api(action,body)},{
   account:null,practice:async(action,body)=>{if(action==='check')await delay;return practice(action,body)}
 });
 a.answer([1,1]);a.send();
 await a.jump('#login-literature');
 await a.signIn({name:'학생',id:'user'});
 assert.equal(a.location.hash,'#literature');
 const signedIn=a.html();
 assert.match(signedIn,/비유와 감각적 심상/);
 finish();await tick();
 assert.equal(a.html(),signedIn);
 assert.deepEqual(actions,['dashboard']);
 assert.doesNotMatch(a.body(),/해설 본문/);
});
test('Guest network errors preserve selections for a retry with no authenticated submission',async()=>{
 const {practice,hash}=publicBook();
 let fail=true;
 const actions=[];
 const a=await app(hash,action=>actions.push(action),{account:null,practice:async(action,body)=>{
  if(action==='check'&&fail){fail=false;throw Error('연결 오류')}
  return practice(action,body);
 }});
 a.answer([1,1]);a.send();await tick();
 assert.equal(a.el('toast').textContent,'연결 오류');
 assert.equal(a.el('attempt').inert,false);
 a.send();await tick();
 assert.match(a.html(),/2문항 중 2문항 정답/);
 assert.deepEqual(actions,[]);
});

test('Compact practice keeps previous answers and permits enlarging the text after grading',async()=>{
 const {practice,hash}=publicBook();
 const a=await app(hash,()=>assert.fail('private API called'),{account:null,practice});
 assert.match(a.body(),/class="quick-head"/);
 assert.match(a.body(),/class="answer-row"/);
 a.answer([2]);await a.click('passage','1');
 assert.match(a.body(),/class="quick-count"[^>]*>2 \/ 2/);
 await a.click('passage','0');assert.match(a.body(),/value="2" checked/);
 a.answer([1],1);a.send();await tick();
 assert.doesNotMatch(a.body(),/class="quick-head"/);
 assert.match(a.body(),/작품 다시 보기/);
 await a.click('expand-page');
 assert.match(a.dialog(),/지문/);
});

test('Every level still costs more and level 6 still starts at 330 points',()=>{
 const source=readFileSync(join(__dirname,'../server/study-growth.sql'),'utf8');
 const levels=source.match(/select array\[([\d,]+)\]/)[1].split(',').map(Number);
 assert.equal(levels.length,10);assert.equal(levels[0],0);
 const costs=levels.slice(1).map((n,i)=>n-levels[i]);
 assert.ok(costs.every((n,i)=>n>0&&(!i||n>costs[i-1])));
 const level=xp=>levels.filter(x=>x<=xp).length;
 assert.equal(levels[5],330);
 assert.equal(level(258),5);
 assert.equal(level(329),5);
 assert.equal(level(330),6);
 assert.equal(level(30),2);
 assert.equal(level(1200),10);
 assert.match(readFileSync(join(__dirname,'../server/compact-literature.sql'),'utf8'),/where t\.active\)/);
});
test('Drills preserve the server ball count across retries without levelling up on submission',async()=>{
 let study,game;
 const thresholds=[0,20,60,120,210,330,480,660,900,1200];
 const QuickStudy={mount(_root,opts){study=opts}};
 const Pinball={mount(_root,opts){game=opts}};
 const a=await app('#sound',async action=>action==='dashboard'
   ? {items:[],classes:[],feedback:[],gifts:[],xp:329,level:5,pinball_balls:0,thresholds,literature:[]}
   : {ok:true,correct:true,growth:{xp:329,level:5,pinball_balls:1,thresholds,gifts:[]}},{QuickStudy,Pinball});
 await study.call('quick_answer',{});
 await study.call('quick_answer',{});
 await a.jump('#pinball');
 assert.equal(game.data.pinball_balls,1);
 await a.jump('#me');
 assert.match(a.html(),/누적 329P/);
 assert.match(a.html(),/다음 레벨까지 1P/);
 assert.doesNotMatch(a.html(),/수령 대기 1개/);
});

test('Assigned work opens the right retry while first scores and KST dates remain independent',async()=>{
 const d=await literatureAPI()('dashboard');
 d.classes=[{id:'1',name:'첫 반'},{id:'2',name:'두 번째 반'}];
 const r={score:60,correct:3,total:5,submitted_at:'2026-12-20T17:00:00Z',participants:3,rank:2,average:65,highest:88};
 const hw={id:'Ab/C',set_code:'Ab/C',title:'방학 과제',class_id:'2',date:'2026-12-15',count:5,kind:'homework',
  result:r,review:{remaining:1,total:2,correct:1,retry:true,submitted_at:'2026-12-24',id:'link'}};
 d.items=[hw,{...hw,title:'첫 반 과제',id:'G',class_id:'1',set_code:'G',result:{...r,submitted_at:'2026-12-24'},review:{remaining:0}}];
 const a=await app('#book/retry',async()=>d);
 assert.match(a.html(),/오답 1개/);
 assert.doesNotMatch(a.html(),/첫 반 과제/);
 await a.jump('#item/Ab%2FC');
 assert.match(a.html(),/#grading\/Ab%2FC\/retry/);
 assert.match(a.html(),/2문항 중 1개 정답/);
 assert.match(a.html(),/60<em>점/);
 await a.jump('#grading/Ab%2FC/retry');
 assert.match(a.html(),/set=Ab%2FC&amp;retry=1/);
 await a.jump('#scores/Ab%2FC');
 assert.match(a.html(),/value="2" selected/);
 assert.match(a.html(),/12\/21/);
 assert.doesNotMatch(a.html(),/12\/15|첫 반 과제/);
 await a.jump('#book');
 await a.click('filter','done');
 assert.doesNotMatch(a.html(),/방학 과제/);
 assert.match(a.html(),/첫 반 과제/);
});

test('Submission detail preserves nonconsecutive question numbers, never guesses legacy numbers',async()=>{
 const d=await literatureAPI()('dashboard');
 const row={id:'one',submitted_at:'2026-12-28',title:'<개인 연습>',intent:'practice',answers:[3,2],wrong:[31],correct:1,total:2,asked:[31]};
 const a=await app('#history',async(action,body)=>{
  if(action==='dashboard')return d;
  if(action==='work_history')return {rows:[row]};
  assert.equal(action,'work_detail');
  return body.id==='one'?{...row,numbers:[11,31]}:row;
 });
 assert.match(a.html(),/href="#record\/one\/0\/"/);
 assert.match(a.html(),/&lt;개인 연습&gt;/);
 await a.jump('#record/one');
 assert.match(a.html(),/#ask\/one\/31/);
 assert.match(a.html(),/추가 질문/);
 assert.match(a.html(),/31번<\/strong><span>내 답 2/);
 await a.jump('#ask/one/31');
 assert.match(a.html(),/submission=one&amp;question=31#askFold/);
 await a.jump('#record/old');
 assert.match(a.html(),/입력 순서 · 3 · 2/);
 assert.doesNotMatch(a.html(),/#ask\/one|1번<\/strong>/);
});
test('Late private submission records are discarded on logout',async()=>{
 const d=await literatureAPI()('dashboard');
 let respond;
 const a=await app('#history',action=>action==='dashboard'?d:new Promise(resolve=>respond=resolve));
 await a.click('logout');
 respond({rows:[{id:'x',title:'이전 학생 답안',submitted_at:'2026-12-24'}]});
 await tick();
 assert.equal(a.html(),'');
});

test('Literature line wrapping preserves the title, part numbers and literal characters',()=>{
 const window={};
 vm.runInNewContext(readFileSync(join(__dirname,'..','learn-reader.js'),'utf8'),{window,document:{addEventListener(){}}});
 const draw=window.TextbookReader.textHTML;
 assert.match(draw('〈3〉',true),/ox-part">〈3〉/);
 assert.match(draw('- 가 원작, 나 외 각색, 「제목이 긴 작품」 -',true),/ox-work">「제목이 긴 작품」 -<\/span>/);
 assert.match(draw('서로 다른 두 행을 한 행으로 이어 쓰지 않도록 한다.\n⟦시어⟧',true),/ox-balance">[^<]+<\/span>\n<span class="ox-line"><u>시어<\/u>/);
});

test('Concept review leads with a short note, switches topics and zooms just the selected lesson',async()=>{
 const entry={id:'book1',title:'문학개념어 · 1강 · 단원 · 1회',kind:'literature',count:1,result:{correct:1,total:1,score:100}};
 const plates={a:{text:'작품'},b:{text:'해설'},c:{text:'핵심 개념 · 갈래\n짧은 설명'},d:{text:'더 알아보기 · 첫째\n첫 번째 자료'},e:{text:'더 알아보기 · 둘째\n두 번째 <자료>'}};
 const question={sheet:['a'],options:['O','X'],prompt:'Q1\n질문',notes:['b'],picked:1,answer:1,reference:'개념 정리',concept:['c','d','e'],explanation:'해설'};
 const a=await app('#literature',async action=>action==='lit_open'?{questions:[question],plates}:
  {items:[],classes:[],feedback:[],gifts:[],xp:1,level:1,thresholds:[0,5,10],literature:[entry]});
 await a.jump('#literature/book1');
 assert.match(a.body(),/짧은 설명[\s\S]*<details class="ox-extra">[\s\S]*첫 번째 자료/);
 assert.doesNotMatch(a.body(),/두 번째/);
 await a.click('expand-concept');
 assert.match(a.dialog(),/짧은 설명/);assert.doesNotMatch(a.dialog(),/첫 번째 자료/);
 a.el('oxTopic').value='2';await a.click('expand-topic');
 assert.match(a.dialog(),/두 번째 &lt;자료&gt;/);assert.doesNotMatch(a.dialog(),/첫 번째 자료|짧은 설명/);
});

test('Homework and points are separate conditions at level 1. Earlier unlocks remain visible',async()=>{
 const base=await literatureAPI()('dashboard');
 const state={...base,level:1,xp:620,level2_homeworks:2,level2_required:3,
  thresholds:[0,600,1430,2490,3780,5300,7050,9030,11240,13680],pinball_balls:0};
 const a=await app('#home',async()=>({...state}));
 assert.match(a.html(),/공 0개/);
 assert.doesNotMatch(a.html(),/연습하기|다음 레벨까지 0P/);
 assert.match(a.html(),/과제 제출 2 \/ 3개/);
 assert.match(a.html(),/600P 달성/);
 await a.jump('#me');
 a.click('stage','2');
 assert.match(a.dialog(),/배정 과제 3개 제출과 누적 600P/);
 assert.doesNotMatch(a.dialog(),/scholar-2/);
 const before=await app('#me',async()=>({...state,level:2,xp:30,level2_homeworks:1}));
 assert.doesNotMatch(before.html(),/과제 제출 1 \/ 3개/);
 assert.match(before.html(),/다음 레벨까지 1400P/);
 assert.match(before.html(),/scholar-2/);
});
