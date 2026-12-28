const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync,existsSync}=require('node:fs');
const {join}=require('node:path');
const js=readFileSync(join(__dirname,'../learn.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function app(hash,call){
 const nodes=new Map(), events={};
 function el(id){
  if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',close(){this.open=false},showModal(){this.open=true},querySelectorAll(){return []},focus(){},addEventListener(){},insertAdjacentHTML(){}});
  return nodes.get(id);
 }
 const location={hash,search:call?'':'?demo=1'},listen=(name,f)=>events[name]=f;
 const history={replaceState(_state,_title,url){location.hash=new URL(url,'https://example.test/app').hash}};
 const document={getElementById:el,addEventListener:listen,body:{classList:{add(){}}}};
 vm.runInNewContext(js,{window:{addEventListener:listen,scrollTo(){},history},document,location,history,URLSearchParams,Intl,
   LearnAPI:{call},StudentSession:{mount:opts=>opts.onChange({id:'account',name:'연습'})},setTimeout:()=>0,clearTimeout(){}});
 await tick();
 return {
  el,location,
  html:()=>el('content').innerHTML,body:()=>el('body').innerHTML,dialog:()=>el('modal').innerHTML,
  async jump(hash){location.hash=hash;events.hashchange();await tick()},
  click:(click,id='')=>events.click({target:{closest:()=>({dataset:{click,id}})}}),
  answer:answers=>answers.forEach((v,j)=>events.change({target:{name:'answer'+j,form:{id:'attempt'},value:String(v)}})),
  send:()=>events.submit({preventDefault(){},target:{id:'attempt'}})
 };
}
test('Ten unique album images, previewing locked levels never awards them',async()=>{
 const a=await app('#me');
 assert.equal(a.html().match(/data-click="stage"/g).length,10);
 const names=['1','2','3','4','5','official','6','pearl','hatchling','embrace'];
 for(let j=1;j<=10;j++){
  const asset='scholar-'+names[j-1]+'.webp';
  assert.ok(existsSync(join(__dirname,'../brand',asset)));
  assert.ok(a.html().includes('/brand/'+asset));
  a.click('stage',String(j));
  assert.ok(a.dialog().includes('/brand/'+asset));
 }
 assert.doesNotMatch(a.html(),/\[object Object\]|baekho-|undefined/);
 assert.match(a.dialog(),/청룡과 백호/);
 assert.match(a.html(),/4 \/ 10/);
 await a.jump('#shop');
 assert.match(a.html(),/다음 선물은 Lv. 5/);
 assert.doesNotMatch(a.html(),/상점|상품|신청|차감|교환|수령 대기/);
});
test('Demo literature opens without a real account, review, gift and class-score isolation',async()=>{
 const a=await app('#home');
 assert.match(a.html(),/문학 퀴즈/);
 await a.jump('#literature');
 assert.match(a.html(),/비유와 감각적 심상/);
 await a.jump('#literature/warmup');
 assert.equal(a.body().match(/fieldset class/g).length,3);
 assert.doesNotMatch(a.body(),/해설|정답|반 등수/);
 a.answer([2,1,3]);a.send();
 assert.match(a.dialog(),/제출할까요/);
 await a.click('submit','warmup');
 assert.match(a.dialog(),/레벨 업!/);assert.match(a.dialog(),/갓을 쓴 백호/);
 assert.match(a.html(),/3문항 중 3개 정답/);
 assert.match(a.body(),/청각의 시각화/);
 assert.doesNotMatch(a.html(),/반 등수|반 평균/);
 await a.jump('#gifts');assert.match(a.html(),/받을 선물 1개/);
 await a.jump('#literature/warmup');assert.doesNotMatch(a.body(),/제출하고/);
 await a.jump('#scores');assert.doesNotMatch(a.html(),/비유와 감각적 심상/);
 await a.jump('#me');assert.match(a.html(),/누적 20P/);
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
 assert.match(a.html(),/누적 20P/);
 await a.jump('#gifts');
 assert.match(a.html(),/받을 선물 1개/);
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
 assert.match(a.dialog(),/청룡과 백호/);assert.match(a.body(),/근거/);
 await a.jump('#me');
 assert.match(a.html(),/최고 레벨/);assert.match(a.html(),/누적 105P/);
 assert.doesNotMatch(a.html(),/undefined|NaN|Lv. 11/);
 await a.jump('#gifts');assert.match(a.html(),/수령 대기/);assert.doesNotMatch(a.html(),/Lv. 11/);
});
