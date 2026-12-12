const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ColumnModel=require('../column-model.js');
const read=file=>fs.readFileSync(require('node:path').join(__dirname,'..',file),'utf8');
const html=read('index.html');
test('Home fallback is navigable, with all anchor destinations and no duplicated IDs',()=>{
 const ids=Array.from(html.matchAll(/\sid="([^"]+)"/g),m=>m[1]);
 assert.equal(ids.length,new Set(ids).size);
 for(const m of html.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),m[1]);
 assert.equal((html.match(/class="story"/g)||[]).length,3);
 assert.ok(html.includes('/profile.webp?v=0e3e853d1da0'));
 assert.equal((html.match(/https:\/\/pf.kakao.com\/_xfxbxgfX\/chat/g)||[]).length,3);
});
function run(preview){
 const parent={},listeners={},api=[],nodes={};
 const node=id=>nodes[id]??={id,style:{},hidden:false,innerHTML:'',textContent:'',attrs:{},
   getAttribute(k){return this.attrs[k]},setAttribute(k,v){this.attrs[k]=v},
   querySelectorAll(){return []},querySelector(){return null},addEventListener(){}};
 node('photo').attrs.src='/profile.webp?v=0e3e853d1da0';
 const document={getElementById:node,addEventListener:(k,f)=>listeners[k]=f};
 const location={origin:'https://johanseo.com',hash:'',search:preview?'?preview=1':''};
 const window={parent,ColumnModel,addEventListener:(k,f)=>listeners[k]=f,SUPABASE_URL:'https://content.invalid',SUPABASE_ANON_KEY:'test'};
 window.top=preview?parent:window;
 const fetch=(url,options)=>{api.push({url,options});return Promise.resolve({ok:true,json:async()=>[{key:'hero',content:'제목: 저장된 제목'}]})};
 vm.runInNewContext(read('home.js'),{window,document,location,URLSearchParams,fetch,setTimeout,clearTimeout,AbortController});
 return {node,api,listeners,location,parent};
}
test('Preview trusts only the same-origin parent, escapes fields, and never sends click statistics',async()=>{
 const {listeners,api,node,parent,location}=run(true);
 const data={type:'jhs-preview',data:{hero:'제목: 편집 중인 **제목**',teacher:'이름: 선생님',portrait:'{"src":"https://untrusted.invalid/"}',lessons:'# 상세안내\n<img src=x>',faq:'Q: 질문\n<script>example</script>'}};
 listeners.message({source:parent,origin:'https://untrusted.invalid',data});
 listeners.message({source:{},origin:location.origin,data});
 assert.equal(node('headline').innerHTML,'');
 listeners.message({source:parent,origin:location.origin,data});
 await new Promise(r=>setImmediate(r));
 assert.equal(node('headline').innerHTML,'편집 중인<br><strong>제목</strong>');
 assert.ok(!node('questions').innerHTML.includes('<script>'));
 assert.ok(!node('lessons').innerHTML.includes('<img'));
 assert.ok(!node('photo').src?.startsWith('https://untrusted'));
 let stopped=false;
 listeners.click({target:{closest:()=>({dataset:{event:'student_open'}})},preventDefault(){stopped=true}});
 assert.ok(stopped);assert.equal(api.length,1);
});
test('Public view reads saved copy and click body contains just the event name',async()=>{
 const {listeners,node,api}=run(false);
 await new Promise(r=>setImmediate(r));
 assert.equal(node('headline').innerHTML,'저장된 제목');
 assert.equal(listeners.message,undefined);
 listeners.click({target:{closest:()=>({dataset:{event:'consult_top'}})}});
 assert.deepEqual(JSON.parse(api.at(-1).options.body),{p_event:'consult_top'});
 assert.equal(api.at(-1).options.referrerPolicy,'no-referrer');
});
test('Static lesson follows the published column and both prompts work without a script',()=>{
 const archive=read('columns.html').replaceAll('<b>','<strong>').replaceAll('</b>','</strong>');
 for(const id of ['negativeText','positiveText','sampleRule']){
   const quote=html.match(new RegExp('<p id="'+id+'">(.+?)</p>'))?.[1];
   assert.ok(quote?.length>30 && archive.includes('<p>'+quote+'</p>'),id);
 }
 assert.equal(html.match(/id="sampleLink" href="([^"]+)"/)?.[1],ColumnModel.legacy('#article-5'));
 for(const id of ['negative','positive']){
   assert.ok(html.includes('name="prompt" id="'+id+'" type="radio"'));
   assert.ok(html.includes('<label for="'+id+'">'));
   assert.ok(read('home.css').includes('#'+id+':checked~.sample-explanation #'+(id==='negative'?'positive':'negative')+'Text'));
 }
});
test('Changing or retiring a column updates its teaching sample without publishing editor markup',async()=>{
 const {listeners,location,parent,node}=run(true);
 await new Promise(r=>setImmediate(r));
 const preview=columns=>listeners.message({source:parent,origin:location.origin,data:{type:'jhs-preview',data:{columns}}});
 preview('제목: 문학 시간 단축\n\n적절하지 않은 것 <img>\n\n적절한 것 **핵심**\n\n한 사이클');
 assert.equal(node('sample').hidden,false);
 assert.equal(node('negativeText').innerHTML,'적절하지 않은 것 &lt;img&gt;');
 assert.equal(node('positiveText').innerHTML,'적절한 것 <strong>핵심</strong>');
 preview('제목: 문학 시간 단축\n\n적절한 것');
 assert.equal(node('sample').hidden,true);
 preview('');
 assert.equal(node('sampleJump').hidden,true);
});
