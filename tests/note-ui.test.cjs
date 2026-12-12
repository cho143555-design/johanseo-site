'use strict';
// Execute the shipped script with the real HTML template and a local session stub.
const fs=require('node:fs'), vm=require('node:vm'), test=require('node:test');
const assert = require('node:assert/strict');
class El {
  constructor(tag, attrs={}, children=[], text=''){
    this.tag=tag; this.attrs=attrs; this.child=children.map(a=>new El(...a));this.child.forEach(c=>c.parent=this);
    this.hidden='hidden' in attrs; this.disabled='disabled' in attrs;
    this.value=attrs.value||'';this.dataset={noteFilter:attrs['data-note-filter']};this.events={};
    this.className=attrs.class||''; this._text=text;
    this.classList={toggle:(s,b)=>{let a=new Set(this.className.split(' '));b?a.add(s):a.delete(s);this.className=[...a].join(' ');}};
    if(tag==='template')this.content=this;
  }
  get textContent(){return this._text+this.child.map(c=>c.textContent).join('')}
  set textContent(v){this._text=String(v);this.child=[];}
  get firstElementChild(){return this.child[0]}
  setAttribute(k,v){this.attrs[k]=v} removeAttribute(k){delete this.attrs[k]}
  addEventListener(k,f){(this.events[k]??=[]).push(f)}
  async send(k='click'){if(this.disabled)throw Error('disabled '+this.textContent);for (let f of (this.events[k]||[])) await f({})}
  match(sel){if(sel.startsWith('.'))return this.className.split(' ').includes(sel.slice(1));if(sel.startsWith('#'))return this.attrs.id===sel.slice(1);if(sel.startsWith('['))return sel.slice(1,-1) in this.attrs;return sel===this.tag;}
  querySelectorAll(sel){
    const [a,...rest]=sel.split(' ');let out=[];
    this.child.forEach(c=>{if(c.match(a))out.push(c);out.push(...c.querySelectorAll(a))});
    return rest.length?out.flatMap(c=>c.querySelectorAll(rest.join(' '))):out;
  }
  querySelector(sel){return this.querySelectorAll(sel)[0]||null}
  focus(){this.focused=true;}
  remove(){this.parent.child=this.parent.child.filter(c=>c!==this)}
  append(...nodes){for(let n of nodes){if(typeof n==='string')n=new El('text',{},[],n);if(n.tag==='fragment'){this.append(...n.child);continue;}n.parent=this;this.child.push(n)}}
  replaceChildren(...nodes){this._text='';this.child=[];this.append(...nodes)}
  insertBefore(a,b){a.parent=this; this.child.splice(this.child.indexOf(b),0,a)}
  cloneNode(){return new El(...this.data())}
  data(){return [this.tag,{...this.attrs},this.child.map(c=>c.data()),this._text]}
}

const source=file=>fs.readFileSync(__dirname+'/../'+file,'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function markup(){
  const root=new El('document'), stack=[root];
  const html=source('notebox.html').split('<body')[1];
  for(const [token] of html.matchAll(/<\/?[a-z][^>]*>/gi)){
    if(token.startsWith('</')) { if(stack.length>1)stack.pop();continue; }
    const tag=token.match(/<([a-z0-9]+)/i)[1];
    const attrs=Object.fromEntries([...token.matchAll(/\s([a-z-]+)="([^"]*)"/gi)].map(m=>[m[1],m[2]]));
    if(/\shidden\b/.test(token))attrs.hidden='';
    const node=new El(tag,attrs);
    stack.at(-1).append(node);
    if(!['input','br','hr'].includes(tag)&&!token.endsWith('/>'))stack.push(node);
  }
  return root;
}
const notes=[
  {id:'a',question_no:1,correct_answer:3,picked_answer:2,was_correct:false,note:'original',reasoning:'first reason',material:'Book A',chapter:'Chapter',section:'Section'},
  {id:'b',question_no:2,correct_answer:2,choice_count:4,picked_answer:2,was_correct:true,note:'memo',material:'Book B',chapter:'Chapter',section:'Section'},
  {id:'c',question_no:3,correct_answer:null,picked_answer:null,was_correct:false,note:'older record',resolved:true}
];
function mount({storage=new Map(),blocked=false}={}){
  const doc=markup(), $=id=>doc.querySelector('#'+id);
  doc.getElementById=$;
  doc.createDocumentFragment=()=>new El('fragment');
  doc.createElement=tag=>new El(tag);
  const calls=[], window=new El('window');
  const api={
    mount(handlers){Object.assign(api,handlers);handlers.onChange(null);},
    async call(payload){
      calls.push(structuredClone(payload));
      if(api.offline)throw Error('offline');
      if(api.pending)await api.pending;
      return payload.action==='list'?{ok:true,data:{notes:structuredClone(notes)}}:{ok:true,data:{}};
    }
  };
  window.confirm=()=>false;
  const sessionStorage={
    getItem:k=>storage.get(k)??null,
    setItem(k,v){if(blocked)throw Error('storage disabled');storage.set(k,v);},
    removeItem(k){if(blocked)throw Error('storage disabled');storage.delete(k);}
  };
  vm.runInNewContext(source('note-ui.js'),{
    document:doc,window,StudentSession:api,sessionStorage,
    Option:class extends El{constructor(t,v){super('option',{value:v},[],t);}},
    fetch:async()=>({ok:false})
  });
  const login=async(id='student')=>{api.onChange({id});await tick();return $('nbList').child;};
  return {$,api,login,calls,storage,tabs:doc.querySelectorAll('[data-note-filter]')};
}
test('verified list only, scoped filters, search and empty states',async()=>{
  const {$,api,login,calls,tabs}=mount();
  assert.equal($('nbView').hidden,true);
  assert.equal(calls.length,0);
  const [a,b,c]=await login();
  assert.deepEqual([a.hidden,b.hidden,c.hidden],[false,false,true]);
  assert.equal($('studentLiveCount').textContent,'2');
  $('nbKind').value='unsure';await $('nbKind').send('change');
  assert.deepEqual([a.hidden,b.hidden],[true,false]);
  $('nbMaterial').value='Book A';await $('nbMaterial').send('change');
  assert.equal($('nbEmpty').hidden,false);
  await $('nbReset').send();
  $('nbSearch').value='original 1번';await $('nbSearch').send('input');
  assert.deepEqual([a.hidden,b.hidden],[false,true]);
  await $('nbReset').send();await tabs[1].send();
  assert.equal(c.hidden,false);
  api.onChange(null);
  assert.equal($('nbList').child.length,0);
  assert.equal($('nbView').hidden,true);
});
test('practice hides answers and notes again on retry and posts no grade',async()=>{
  const {login,calls}=mount();const [a,b,c]=await login();
  assert.deepEqual([a,b,c].map(row=>row.querySelectorAll('.bubble').length),[5,4,0]);
  assert.equal(a.querySelector('.nb-ans').textContent,'');
  assert.equal(a.querySelector('.nb-check').disabled,true);
  await a.querySelectorAll('.bubble')[2].send();await a.querySelector('.nb-check').send();
  assert.match(a.querySelector('.nb-ans').textContent,/맞았어요.*first reason/);
  assert.equal(a.querySelector('.nb-editor').open,true);
  await a.querySelector('.nb-ans button').send();
  assert.equal(a.querySelector('.nb-editor').open,false);
  assert.equal(a.querySelector('.nb-ans').textContent,'');
  await c.querySelector('.nb-check').send();
  assert.match(c.querySelector('.nb-ans').textContent,/저장된 정답이 없어요/);
  assert.deepEqual(calls,[{action:'list'}]);
});
test('refresh, moving a second note, network failure and retries preserve drafts',async()=>{
  const {$,api,login,calls,storage}=mount();
  const [a,b]=await login();
  const input=a.querySelector('textarea');
  input.value='draft';await input.send('input');
  assert.equal(api.onBeforeLogout(),false);
  await b.querySelector('.act-toggle').send();
  assert.equal(b.hidden,true);
  assert.equal($('studentDoneCount').textContent,'2');
  await $('nbReload').send();assert.equal(calls.length,2);
  assert.equal(input.value,'draft');
  api.offline=true;
  await a.querySelector('.act-save').send();
  assert.equal(a.querySelector('.act-save').disabled,false);
  assert.equal(input.readOnly,false);
  assert.equal(storage.get('nb-draft:student:a'),'draft');
  api.offline=false;
  const [restored]=await mount({storage}).login();
  assert.equal(restored.querySelector('textarea').value,'draft');
  await a.querySelector('.act-toggle').send();
  assert.deepEqual(calls.at(-1),{action:'update',id:'a',note:'draft',resolved:true});
  assert.equal(storage.size,0);
  assert.equal(api.onBeforeLogout(),true);
});
test('a delayed save cannot erase an input event delivered during the request',async()=>{
  const {api,login,storage}=mount();const [a]=await login();
  const input=a.querySelector('textarea');
  input.value='first';await input.send('input');
  let done;
  api.pending=new Promise(resolve=>{done=resolve;});
  const saving=a.querySelector('.act-save').send();
  input.value='last';await input.send('input');
  done();await saving;
  assert.equal(input.value,'last');
  assert.equal(storage.get('nb-draft:student:a'),'last');
  assert.equal(a.querySelector('.act-save').disabled,false);
});
test('blocked browser storage preserves drafts only for the same student after timeout',async()=>{
  const {api,login}=mount({blocked:true});
  const [a]=await login();
  const input=a.querySelector('textarea');input.value='private';await input.send('input');
  api.onChange(null);
  const [other]=await login('other');
  assert.equal(other.querySelector('textarea').value,'original');
  api.onChange(null);
  const [restored]=await login();
  assert.equal(restored.querySelector('textarea').value,'private');
});
test('failed list and delete can be retried, cancelling a removal sends nothing',async()=>{
  const {$,api,login,calls}=mount();
  api.offline=true;await login();assert.equal($('nbReload').disabled,false);
  api.offline=false;await $('nbReload').send();
  const a=$('nbList').child[0];
  await a.querySelector('.act-del').send();
  assert.equal(a.querySelector('.nb-confirm').hidden,false);
  await a.querySelector('.act-undo').send();
  assert.equal(a.querySelector('.nb-confirm').hidden,true);
  assert.equal(calls.length,2);
  await a.querySelector('.act-del').send();api.offline=true;
  await a.querySelector('.act-remove').send();
  assert.equal($('nbList').child.length,3);
  assert.equal(a.querySelector('.act-remove').disabled,false);
  api.offline=false;await a.querySelector('.act-remove').send();
  assert.equal($('nbList').child.length,2);
});
