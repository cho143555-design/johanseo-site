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
 const document={getElementById:el,addEventListener:listen,body:{classList:{add(){}}}};
 vm.runInNewContext(js,{window:{addEventListener:listen,scrollTo(){}},document,location,URLSearchParams,Intl,
   LearnAPI:{call},StudentSession:{mount:opts=>opts.onChange({id:'account',name:'연습'})},setTimeout:()=>0,clearTimeout(){}});
 await tick();
 return {
  el,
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
