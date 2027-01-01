const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const src=readFileSync(join(__dirname,'..','quick-study.js'),'utf8');
const tick=()=>new Promise(r=>setImmediate(r));

function setup(opts){
 const window={scrollTo(){}};
 const root={dataset:{},innerHTML:'',addEventListener(name,cb){this.click=cb},removeEventListener(){this.click=null},
  contains(){return true},querySelector(){return null},remove(){this.removed=true}};
 const document={createElement:()=>root};
 vm.runInNewContext(src,{window,document});
 const unmount=window.QuickStudy.mount({replaceChildren(node){assert.equal(node,root)}},opts);
 return {unmount,root,html:()=>root.innerHTML,async click(qs,data={}){
  return root.click({target:{closest:()=>({dataset:{qs,...data}})}});
 }};
}
const context={window:{}};
vm.runInNewContext(src.replace('window.QuickStudy=','window.bank=bank;window.QuickStudy='),context);
const bank=JSON.parse(JSON.stringify(context.window.bank));
test('Idiom and sound courses retain three levels of unique, explained, four-choice questions',()=>{
 assert.deepEqual(Object.keys(bank),['idiom','sound','spelling']);
 for(const kind of ['idiom','sound']){
  const levels=bank[kind];
  assert.equal(levels.length,3);
  assert.equal(new Set(levels.flat().map(q=>q[0])).size,36);
  for(const rows of levels){
   assert.equal(rows.length,12);
   for(const [cue,stem,options,key,note] of rows){
    if(kind==='idiom')assert.match(stem,/^\p{Script=Han}{4}$/u);
    assert.equal(options.length,4);
    assert.equal(new Set(options).size,4);
    assert.ok(options.includes(options[key-1]));
    assert.ok(cue.length&&stem.length&&note.length>20);
   }
  }
 }
 assert.equal(bank.idiom[1][0][0],'오리무중');
 for(const word of ['표리일체','표리부동','각골난망','혼연일체','단사표음','단표누항'])assert.ok(bank.idiom[2].some(q=>q[0]===word));
 assert.doesNotMatch(src,/sessionStorage|localStorage|fetch\(|document\.cookie|learn_student/);
});
test('Guest quizzes allow only incorrect questions to be reviewed, with no server activity',async()=>{
 let calls=0;
 const a=setup({kind:'idiom',signed:false,call(){calls++}});
 assert.match(a.html(),/#literature/);
 await a.click('start',{lv:'2'});
 for(const [j,q] of bank.idiom[1].entries()){
  assert.ok(a.html().includes(q[0]));
  assert.doesNotMatch(a.html(),/qs-reason/);
  await a.click('pick',{pick:String(j?q[3]:q[3]%4+1)});
  assert.ok(a.html().includes(q[4]));
  await a.click('next');
 }
 assert.match(a.html(),/12문항 중 11문항/);
 await a.click('retry');
 assert.match(a.html(),/오리무중/);
 assert.match(a.html(),/1 \/ 1/);
 await a.click('pick',{pick:String(bank.idiom[1][0][3])});
 await a.click('next');
 await a.click('list');
 assert.match(a.html(),/정답 12 \/ 36/);
 assert.doesNotMatch(a.html(),/오답 \d+문항/);
 assert.equal(calls,0);
});
test('Signed study sends canonical answer numbers, retries failed writes and ignores duplicate taps',async()=>{
 const log=[];
 const a=setup({kind:'sound',signed:true,call:async(action,body)=>{
  log.push([action,{...body}]);
  if(action==='quick_progress')return {items:[{id:'sound-1-01',correct:true},{id:'idiom-1-01',correct:true}]};
  if(log.length===2)throw Error('offline');
  return {ok:true,correct:true};
 }});
 await tick();
 assert.match(a.html(),/정답 1 \/ 36/);
 await a.click('start',{lv:'1'});
 const pick=bank.sound[0][1][3];
 const first=a.click('pick',{pick:String(pick)});
 await a.click('pick',{pick:String(pick)});
 await first;
 assert.equal(log.length,2);
 assert.match(a.html(),/저장되지 않았어요/);
 await a.click('save');
 assert.deepEqual(log[0],['quick_progress',{kind:'sound'}]);
 assert.deepEqual(log[2],['quick_answer',{kind:'sound',id:'sound-1-02',pick}]);
 assert.deepEqual(log[1],log[2]);
 await a.click('list');
 assert.match(a.html(),/정답 2 \/ 36/);
});
test('A stale account response cannot overwrite the new screen',async()=>{
 let resolve;
 const a=setup({kind:'idiom',signed:true,call:()=>new Promise(r=>resolve=r)});
 a.unmount();
 const initial=a.html();
 resolve({items:[]});
 await tick();
 assert.equal(a.html(),initial);
 assert.ok(a.root.removed);
 assert.equal(a.root.click,null);
});
test('A successful write preserves the feedback element and enables the next action',async()=>{
 let finish;
 const a=setup({kind:'idiom',signed:true,call:async(action)=>{
  if(action==='quick_progress')return {items:[]};
  return new Promise(resolve=>{finish=resolve});
 }});
 await tick();
 await a.click('start',{lv:'1'});
 const pending=a.click('pick',{pick:String(bank.idiom[0][0][3])});
 assert.match(a.html(),/저장 중/);
 const original=a.html();
 const footer={};
 a.root.querySelector=selector=>selector==='.qs-foot'?footer:null;
 finish({ok:true,correct:true});
 await pending;
 assert.equal(a.html(),original);
 assert.match(footer.innerHTML,/다음 문제/);
 await a.click('next');
 assert.match(a.html(),/작심삼일/);
});

test('100 spelling questions match the server keys and use two distinct choices in context',()=>{
 const sql=readFileSync(join(__dirname,'..','server','spelling-and-plinko.sql'),'utf8');
 const keys=new Map([...sql.matchAll(/\('(spelling-\d+-\d\d)',([12])\)/g)].map(m=>[m[1],+m[2]]));
 assert.equal(keys.size,100);
 assert.equal(bank.spelling.length,10);
 const cues=new Set(), answers=new Set();
 for(const [i,rows] of bank.spelling.entries()){
  assert.equal(rows.length,10);
  for(const [j,[cue,stem,options,key,note]] of rows.entries()){
   assert.equal(cue.split('___').length,2);
   assert.ok(stem.length&&note.length>20);
   assert.equal(options.length,2);
   assert.equal(new Set(options).size,2);
   assert.equal(keys.get('spelling-'+(i+1)+'-'+String(j+1).padStart(2,'0')),key);
   cues.add(cue);
   answers.add(options[key-1]);
  }
 }
 assert.equal(cues.size,100);
 for(const word of ['든지','던지','되','돼','일일이','결제','결재','지양','지향']){
  assert.ok([...answers].some(a=>a.includes(word)),word);
 }
});
