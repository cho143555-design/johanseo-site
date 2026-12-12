const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ColumnModel=require('../column-model.js');

// A small in-memory adapter lets the test exercise the actual handlers without
// opening an authenticated browser, publishing anything or using a DOM dependency.
class Node {
  constructor(tag,cls='',id='') {
    Object.assign(this,{tag,id,className:cls,children:[],listeners:{},dataset:{},style:{},value:'',textContent:'',attrs:{}});
    this.classList={toggle(){},add(){}};
  }
  get firstChild(){ return this.children[0]; }
  get options(){ return this.children; }
  setAttribute(k,v){ this.attrs[k]=v; }
  getAttribute(k){ return this.attrs[k]; }
  remove(){ if(this.parentElement) this.parentElement.children=this.parentElement.children.filter(x=>x!==this); }
  append(...nodes){
    for(const n of nodes) {
      if(typeof n==='string') continue;
      n.remove(); n.parentElement=this; this.children.push(n);
    }
  }
  add(n){this.append(n);}
  prepend(n){ this.append(n); }
  after(...ns){this.parentElement.append(...ns);}
  before(...ns){this.parentElement.append(...ns);}
  replaceChildren(...ns){this.children=[];this.append(...ns);}
  matches(query){
    const [tag,cls]=query.split('.');
    return (!tag || this.tag===tag) && (!cls || this.className.split(' ').includes(cls));
  }
  closest(query){return this.matches(query)?this:this.parentElement?.closest(query);}
  find(fn){if(fn(this))return this; for(const node of this.children){const n=node.find(fn);if(n)return n;}}
  querySelector(query){return this.find(n=>n.matches(query));}
  addEventListener(name,fn){ this.listeners[name]=fn; }
  dispatchEvent({type}){return this.listeners[type]?.();}
  click(){return this.listeners.click();}
  focus(){}
  showModal(){}
  close(){ this.listeners.close?.(); }
}
class Option extends Node {
  constructor(text,value){super('option');this.text=text;this.value=value;}
}

test('admin initialization, guarded writes, same-origin home preview, consent and guide exclusion',async()=>{
  const document=new Node('document'), window=new Node('window'), home=new Node('section','','admin-home');
  const list=new Node('div','admin-tool-list'), guides=new Node('div','','admin-guides');
  const $=id=>document.find(node=>node.id===id);
  const db={hero:'제목: 제목',teacher:'이름: A',columns:'제목: 제목\n본문',faq:'Q: 질문\n답변',lessons:'',result_guide:'비공개 초안'};
  document.body=document;
  document.createElement=tag=>new Node(tag);
  document.append(home,guides,new Node('a','','logoutLink'));
  home.append(list);
  for(const [key,stem] of Object.entries({hero:'hero',teacher:'teacher',columns:'col',faq:'faq',lessons:'lessons',result_guide:'guide'})){
    const detail=new Node('details','faq-item'),panel=new Node('div','panel'),field=new Node('div','field');
    const text=new Node('textarea','',stem+'Text');
    text.value=db[key];
    field.append(new Node('label'),text);
    panel.append(field,new Node('button','',stem+'SaveBtn'));
    detail.append(new Node('summary'),panel);
    (stem==='guide'?guides:list).append(detail);
  }
  let writes=0;
  const sb={
    auth:{getSession:async()=>({data:{session:{user:{id:'test'}}}}),onAuthStateChange(){}},
    from(table){
      if(table==='editor_revisions') return {
        select(){return this;},eq(){return this;},order(){return this;},
        limit(){return {data:[{id:1,saved_at:'2026-01-01T00:00:00Z'}]};},
        single(){return {data:{content:'제목: 복원'}};}
      };
      assert.equal(table,'site_content');
      let key,payload;
      return {
        select(){return this;},in(){return {data:[]};},
        eq(name,value){ if(name==='key')key=value; return this; },
        insert(row){payload=row;key=row.key;return this;},
        update(row){payload=row;return this;},
        maybeSingle(){
          if(payload){writes++;db[key]=payload.content;return {data:{key}};}
          return {data:key in db?{content:db[key],updated_at:'old'}:null};
        }
      };
    }
  };
  window.ColumnModel=ColumnModel;
  const store=new Map();
  const sessionStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  const context={window,document,$,Option,Event,sb,sessionStorage,innerWidth:1050,location:{origin:'https://example.com'},
    ResizeObserver:class{observe(){}},confirm:()=>true,setTimeout,clearTimeout};
  const js=fs.readFileSync(path.join(__dirname,'../editorial.js'),'utf8');
  vm.runInNewContext(js,context);
  assert.equal($('evidenceText'),undefined);
  await document.dispatchEvent({type:'admin:ready'});
  assert.equal(document.querySelector('.ed-intro').querySelector('.ed-status').textContent.includes('모두 표시'),true);
  const edit=(field,text)=>{const node=$(field);node.value=text;node.dispatchEvent({type:'input'});};
  edit('heroField1','수정');
  assert.equal($('heroText').value,'제목: 수정');
  edit('columnsHeading','새 제목');
  assert.equal(ColumnModel.parse($('colText').value).items[0].slug,'제목');
  const heroPanel=$('heroText').closest('.panel');
  heroPanel.find(n=>n.textContent==='임시저장').click();
  assert.equal(store.size,1);
  db.hero='제목: 다른 창에서 변경';
  await $('heroSaveBtn').click();
  assert.equal(writes,0);
  db.hero='제목: 제목';
  await $('heroSaveBtn').click();
  assert.equal(writes,1);
  assert.equal(db.hero,'제목: 수정');
  assert.equal(store.size,0);
  edit('heroField1','임시 변경');
  await heroPanel.find(n=>n.textContent==='게시 기록').click();
  const revision=document.querySelector('.ed-revision');
  revision.open=true;
  await revision.dispatchEvent({type:'toggle'});
  context.confirm=()=>false;
  revision.querySelector('button').click();
  assert.equal($('heroText').value,'제목: 임시 변경');
  context.confirm=()=>true;
  revision.querySelector('button').click();
  assert.equal($('heroText').value,'제목: 복원');
  assert.equal(db.hero,'제목: 수정');
  heroPanel.find(n=>n.textContent==='편집 취소').click();
  edit('evidenceText','테스트');
  await $('evidenceSaveBtn').click();
  assert.equal(writes,1);
  $('evidenceConsent').checked=true;
  edit('evidenceText','수정');
  assert.equal($('evidenceConsent').checked,false);
  $('evidenceConsent').checked=true;
  await $('evidenceSaveBtn').click();
  assert.equal(writes,2);
  edit('evidenceText','동의 확인 전');
  home.find(n=>n.textContent==='홈 미리보기').click();
  const iframe=document.querySelector('iframe');
  let message;
  iframe.contentWindow={postMessage:(value,origin)=>{message={value,origin};}};
  iframe.dispatchEvent({type:'load'});
  assert.equal(message.origin,context.location.origin);
  assert.equal(message.value.type,'jhs-preview');
  assert.equal(message.value.data.hero,'제목: 수정');
  assert.equal(message.value.data.evidence,'수정');
  assert.equal('result_guide' in message.value.data,false);
  assert.equal(writes,2);
});
