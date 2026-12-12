'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const model=require('../keys-model.js');
const {parseBulk,diff}=model;
const source='교재: 교재A\n[단원]\n세트A: 1 2 3\n세트B: 4 5 3 | +2';
test('rejects two book headers instead of mixing both books under the second header',()=>{
  const p=parseBulk(source+'\n교재: 교재B\n[다른단원]\n1: 123');
  assert.equal(p.material,'교재A');
  assert.ok(p.errors.some(x=>x.includes('한 권')));
});
test('retains textbook numbers, category and plus items; rejects overlaps and invalid input',()=>{
  const p=parseBulk('교재: 교재A\n분류: 실전 모의고사\n[단원]\n세트명 ← 안내\n2: 2 3\n6: 1 2 | +4 ← 안내');
  assert.deepEqual(p.errors,[]);
  assert.deepEqual(p.rows.map(v=>v.question_no),[2,3,6,7,8]);
  assert.deepEqual(p.rows.map(v=>v.is_plus),[false,false,false,false,true]);
  assert.equal(p.rows.at(-1).category,'실전 모의고사');
  for (const s of ['1: 1\n3: 2','0: 1234','1: 0','1: 1236','1: 123\n3: 4','세트명','세트: 1 | +3\n3: 4','세트: 123\n세트: 345','1: 1 | +3','1: 123\n세트: 123']) {
    assert.ok(parseBulk('교재: 교재A\n[단원]\n'+s).errors.length,s);
  }
});
test('reports additions, removals, plus and answer changes independently',()=>{
  const a=parseBulk(source).rows;
  const b=parseBulk(source.replace('1 2 3','1 2 4 3').replace('4 5 3 | +2','4 5 3')).rows;
  const d=diff(a,b);
  assert.equal(d.added.length,1);
  assert.equal(d.removed.length,1);
  assert.equal(d.edited.length,1);
  assert.equal(d.edited[0].next.correct_answer,4);
  assert.equal(d.removed[0].is_plus,true);
  assert.deepEqual(diff(a,a.slice().reverse()),{added:[],removed:[],edited:[]});
});
function harness({read, confirm=()=>true, plan={checked:0,changes:[]}}={}) {
  const calls=[];
  const truth={revision:'initial', rows:parseBulk(source).rows,history:[],scores:[],verified:false};
  const db={
    async rpc(method,args) {
      assert.equal(method,'manage_answer_keys');
      calls.push(args);
      if (args.p_action==='read') return {data:read?await read():truth};
      if (args.p_action==='catalog') return {data:[{material:'교재A',active:true}]};
      if (args.p_action==='review') return {data:plan};
      if (args.p_revision!==truth.revision) return {error:{message:'다시 불러와 확인해 주세요.'}};
      return {data:{count:args.p_payload.length}};
    }
  };
  class Node {
    constructor(key){
      this.key=key; this.value=''; this.style={}; this.events={}; this.options=[];
      this.classList={toggle:()=>{}};this.dataset={};this.hidden=false;
    }
    closest(){return null;}
    addEventListener(name,callback){this.events[name]=callback;}
    replaceChildren(...items){this.options=items; this.value=items[0]?.value||''; this.innerHTML='';}
    querySelectorAll(selector){return selector==='input[name="keyCase"]'?this.choiceNodes||[]:[];}
    insertAdjacentHTML(_,html){this.innerHTML+=html;}
    add(o){this.options.push(o);}
    dispatch(type){return this.events[type]({target:this});}
  }
  const el={}; const $=id=>el[id]||=new Node(id);
  const window={AnswerKeyModel:model,addEventListener(){}};
  vm.runInNewContext(fs.readFileSync(__dirname+'/../keys-admin.js','utf8'),{window,document:{getElementById:$},Option:class {constructor(name,value){this.name=name;this.value=value;}},confirm,alert:m=>{throw new Error(m)}});
  const tool=window.mountAnswerKeys({db,books:()=>['교재A'],chapters:()=>({'교재A':{'단원':{sections:[{section:'세트A'},{section:'세트B'}]}}}),chCmp:()=>0,refreshIndex:async()=>{},refreshScores:async()=>{},toast:()=>{}});
  $('edMat').value='교재A'; tool.fillChapters();
  const edit=()=>{
    const b=new Node();
    b.dataset={index:'1',answer:'5'};b.parentNode={children:[b]};b.setAttribute=()=>{};b.closest=()=>b;
    $('edOmr').onclick({target:b});
  };
  return {$,calls,edit,truth};
}
test('editing source after inspection invalidates preview; last-second raw changes cannot register',async()=>{
  const {$,calls}=harness();
  $('bulkText').value=source.replace('1 2 3','3 3 1');
  await $('previewBtn').dispatch('click');
  assert.equal($('bulkBtn').disabled,false);
  $('bulkText').value=source;
  await $('bulkText').dispatch('input');
  assert.equal($('bulkBtn').disabled,true);
  await $('bulkBtn').dispatch('click');
  $('bulkText').value=source.replace('1 2 3','3 3 1');
  await $('previewBtn').dispatch('click');
  $('bulkText').value=source;
  await $('bulkBtn').dispatch('click');
  assert.deepEqual(calls.map(c=>c.p_action),['read','read']);
});
test('an earlier load resolving after a section change cannot refill the old OMR',async()=>{
  let complete;
  const pending=new Promise(resolve=>{complete=resolve;});
  const {$,truth}=harness({read:()=>pending});
  const load=$('edLoadBtn').dispatch('click');
  $('edSec').value='세트B';
  await $('edSec').dispatch('change');
  complete(truth);await load;
  assert.equal($('edOmr').innerHTML,'');
  assert.equal($('keyPending').hidden,true);
});
test('selecting an answer drafts only, changing section prevents stale saves',async()=>{
  const {$,calls,edit}=harness();
  await $('edLoadBtn').dispatch('click');
  edit();
  assert.equal($('keyPending').hidden,false);
  $('edSec').value='세트B';
  await $('edSec').dispatch('change');
  assert.equal($('edOmr').innerHTML,'');
  assert.equal($('keyPending').hidden,true);
  await $('keySave').dispatch('click');
  assert.deepEqual(calls.map(c=>c.p_action),['read']);
});
test('a confirmed save includes expected revision and changes only selected question',async()=>{
  const {$,calls,edit,truth}=harness();
  await $('edLoadBtn').dispatch('click');edit();
  await $('keySave').dispatch('click');
  const op=calls.find(c=>c.p_action==='edit');
  assert.equal(op.p_revision,'initial');
  assert.equal(op.p_material,'교재A');
  const d=diff(truth.rows,op.p_payload);
  assert.equal(d.edited.length,1);
  assert.equal(d.edited[0].next.section,'세트A');
  assert.equal(d.edited[0].next.question_no,2);
  assert.equal(d.edited[0].next.correct_answer,5);
  assert.equal(calls.some(c=>c.p_action==='apply'),false);
});
test('stale saves are not retried or treated as successful',async()=>{
  const {$,calls,edit,truth}=harness();
  await $('edLoadBtn').dispatch('click');edit();truth.revision='changed';
  await $('keySave').dispatch('click');
  assert.equal($('keyPending').hidden,false);
  assert.match($('edErr').textContent,/다시 불러와/);
  assert.deepEqual(calls.map(c=>c.p_action),['read','edit']);
});
test('rejecting a range switch preserves the edited OMR and its selected section',async()=>{
  const {$,calls,edit}=harness({confirm:()=>false});
  await $('edLoadBtn').dispatch('click');edit();
  $('edSec').value='세트B';
  await $('edSec').dispatch('change');
  assert.equal($('edSec').value,'세트A');
  assert.equal($('keyPending').hidden,false);
  assert.deepEqual(calls.map(c=>c.p_action),['read']);
});
test('a bulk preview hidden by pending edits must be inspected again before saving',async()=>{
  const {$,calls,edit}=harness();
  $('bulkText').value=source.replace('1 2 3','3 3 1');
  await $('previewBtn').dispatch('click');
  assert.equal($('bulkBtn').disabled,false);
  await $('edLoadBtn').dispatch('click');edit();
  await $('bulkBtn').dispatch('click');
  assert.equal($('bulkBtn').disabled,true);
  await $('keyUndo').dispatch('click');
  await $('bulkBtn').dispatch('click');
  assert.deepEqual(calls.map(c=>c.p_action),['read','read']);
});
function previewCases(){
  return {checked:2,changes:[0,1].map(i=>({
    student_name:'<student>',created_at:new Date(i).toISOString(),label:'<set>',
    total:1,previous:{score:0,wrong_questions:[1]},revised:{score:1,wrong_questions:[]}
  }))};
}
test('unverified books show escaped comparison text without any submit action',async()=>{
  const plan=previewCases();
  plan.changes[0].previous.wrong_detail=[{n:1,p:3,a:1}];
  plan.changes[0].revised={score:0,wrong_questions:[1],wrong_detail:[{n:1,p:3,a:2}]};
  const {$,calls}=harness({plan});
  await $('keyRead').dispatch('click');
  const html=$('keyCheckPlan').innerHTML;
  assert.match(html,/차이 2건/);
  assert.match(html,/1번 정답 1 → 2/);
  assert.match(html,/&lt;student&gt;/);
  assert.doesNotMatch(html,/keyCase|keyApply|<student>|<set>/);
  assert.deepEqual(calls.map(c=>c.p_action),['read','review']);
});
test('verified books require an explicit final confirmation and only send selected cases',async()=>{
  const plan=previewCases();
  let allow=false;
  const {$,calls,truth}=harness({plan,confirm:()=>allow});
  truth.verified=true;
  const choices=[$('choice0'),$('choice1')];
  choices.forEach((x,i)=>{x.value=''+i; x.checked=false;});
  $('keyReviewBox').choiceNodes=choices;
  await $('keyRead').dispatch('click');
  assert.match($('keyCheckPlan').innerHTML,/keyApply/);
  await $('keyApply').dispatch('click');
  choices[1].checked=true;
  await choices[1].dispatch('change');
  await $('keyApply').dispatch('click');
  assert.deepEqual(calls.map(c=>c.p_action),['read','review']);
  allow=true;
  await $('keyApply').dispatch('click');
  const writes=calls.filter(c=>c.p_action==='apply');
  assert.equal(writes.length,1);
  assert.equal(writes[0].p_revision,truth.revision);
  assert.deepEqual(Array.from(writes[0].p_payload),[plan.changes[1]]);
});
