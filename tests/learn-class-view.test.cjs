const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const js = readFileSync(join(__dirname, '../learn.js'), 'utf8');

async function view(payload){
 const nodes = new Map(), events = {};
 const el = id=>{
  if(!nodes.has(id))nodes.set(id, {id,innerHTML:'',close(){},focus(){},addEventListener(){},insertAdjacentHTML(){}});
  return nodes.get(id);
 };
 const location={hash:'#scores',search:''};
 const listen = (name,handler)=>{events[name]=handler;};
 const window={addEventListener:listen,scrollTo(){}};
 const document={getElementById:el,addEventListener:listen,body:{classList:{add(){}}}};
 vm.runInNewContext(js,{
  window,document,location,URLSearchParams,Intl,LearnAPI:{call:async()=>payload},
  StudentSession:{mount:opts=>opts.onChange({id:'S',name:'테스트'})}
 });
 await new Promise(resolve=>setImmediate(resolve));
 return {
   text:()=>el('content').innerHTML,
   select:value=>events.change({target:{id:'scoreClass',value}}),
   async visit(hash){location.hash=hash;events.hashchange();await new Promise(resolve=>setImmediate(resolve));}
 };
}
function result(id,class_id,score,day){
 const date='2026-12-0'+day;
 return {id,class_id,kind:'homework',class_name:'stale',title:id,date,set_code:id,
   result:{score,correct:score,total:100,rank:1,tied:true,participants:4,average:score-5,highest:score,submitted_at:date}};
}
test('Class picker separates rankings and history, including personal items and escaped labels',async()=>{
 const app=await view({classes:[{id:'a',name:'<A반>'},{id:'b',name:'B반'}],items:[
  result('토요일', 'a',94,3), result('일요일', 'b',77,2), result('보충',null,68,1)
 ]});
 assert.match(app.text(),/토요일/);
 assert.match(app.text(),/공동 1등/);
 assert.match(app.text(),/반 등수/);
 assert.match(app.text(),/&lt;A반&gt;/);
 assert.doesNotMatch(app.text(),/일요일|보충|<A반>|stale|77점/);
 app.select('b');
 assert.match(app.text(),/일요일/);
 assert.doesNotMatch(app.text(),/토요일|보충|94점/);
 app.select('');
 assert.match(app.text(),/보충/);
 assert.doesNotMatch(app.text(),/반 등수|반 평균|최고점|공동 1등|일요일|토요일/);
 await app.visit('#item/토요일');
 assert.match(app.text(),/<strong>과제 · &lt;A반&gt;/);
 await app.visit('#scores');
 assert.match(app.text(),/토요일/);
 assert.doesNotMatch(app.text(),/일요일|보충/);
});
test('No class comparisons on unavailable or unlinked records',async()=>{
 const app=await view({classes:[],items:[result('단독','archived',87,1)]});
 assert.match(app.text(),/개인 과제/);
 assert.doesNotMatch(app.text(),/반 등수|반 평균|최고점|공동 1등|stale|scoreClass/);
});
test('Single-class student retains the score summary without an unnecessary picker',async()=>{
 const app=await view({classes:[{id:'a',name:'예시반'}],items:[result('시험','a',94,2)]});
 assert.match(app.text(),/예시반/);
 assert.match(app.text(),/반 등수/);
 assert.doesNotMatch(app.text(),/scoreClass/);
});
