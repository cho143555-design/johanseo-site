// Local view model / event harness. No browser, network, or production credentials.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const source=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const mockID=crypto.randomUUID();
const catalog=[{material:'모의 교재',chapter:'테스트 단원',min_no:1,max_no:50,category:'실전 모의고사'}];
const task={title:'테스트 세트',set_code:'TEST',material:catalog[0].material,chapter:catalog[0].chapter,section:'세트',question_count:2,choice_count:5};
class Item {
  constructor(tag='div'){
    this.tag=tag; this.children=[];this.dataset={};this.style={};this.listeners={};
    this.value='';this.className='';this.textContent='';this.innerHTML='';
    const names=()=>new Set(this.className.split(' ').filter(Boolean));
    this.classList={
      contains:c=>names().has(c),
      toggle:(c,set)=>{const all=names();if(set)all.add(c);else all.delete(c);this.className=[...all].join(' ');},
      add:c=>this.classList.toggle(c,true),remove:c=>this.classList.toggle(c,false)
    };
  }
  addEventListener(event,listener){(this.listeners[event]??=[]).push(listener);}
  async emit(event, target=this){for(const handler of this.listeners[event]||[])await handler({target});}
  click(){return this.emit('click');}
  append(...children){
    for(const item of children){
      if(typeof item==='string'){this.textContent+=item;continue;}
      if(item.tag==='fragment'){this.append(...item.children);continue;}
      item.parentNode=this;
      this.children.push(item);
    }
  }
  replaceChildren(...children){this.textContent='';this.children=[];this.append(...children);}
  insertBefore(item){this.append(item);}
  matches(selector){return selector.split(',').some(part=>{
    if(part.startsWith('.')) return part.slice(1).split('.').every(c=>this.classList.contains(c));
    return this.tag===part;
  });}
  closest(selector){return this.matches(selector)?this:this.parentNode?.closest(selector);}
  querySelectorAll(selector){
    return this.children.flatMap(c=>[...(c.matches(selector)?[c]:[]),...c.querySelectorAll(selector)]);
  }
  querySelector(selector){return this.querySelectorAll(selector)[0];}
  setAttribute(k,v){this[k]=v;}
  removeAttribute(k){delete this[k];}
  checkValidity(){return true;}
  focus(){} scrollIntoView(){}
}
async function harness({storage=new Map(),assigned=[],signedIn=false,missingCatalog=false,search='',dashboard}={}){
  const html=source('homework.html');
  const nodes=Object.fromEntries([...html.matchAll(/<([a-z0-9]+)[^>]*?\bid="([^"]+)"/g)].map(m=>[m[2],new Item(m[1])]));
  const $=id=>nodes[id], document=new Item('document'), posted=[], notes=[];
  $('omrWrap').append($('omr'),$('partGrid'),$('submitBtn'));
  document.getElementById=$;
  document.createElement=tag=>new Item(tag);
  document.createDocumentFragment=()=>new Item('fragment');
  document.querySelector=()=>new Item();
  let fail=false;
  const events={refresh:0,prompt:0};
  const session={
    profile:signedIn?{name:'테스트',id:'ID',assignments:assigned,materials:[]}:null,
    canShowMaterial:()=>true, catalog:async()=>missingCatalog ? {error:Error('offline')} : {data:catalog},guestSets:async()=>assigned, publicSets:async()=>[],
    numbers:async()=>({data:[{question_no:3},{question_no:7}]}),
    mount:async options=>{session.onChange=options.onChange;options.onChange(session.profile);},
    refresh:async()=>{events.refresh++;return session.profile;},
    expire:()=>{session.profile=null;session.onChange(null);}, prompt:()=>events.prompt++,
    withSession:body=>session.profile?{...body,session_token:'fixture'}:body,call:async body=>{notes.push(body);return {ok:true};}
  };
  const window=new Item('window');
  Object.assign(window,{
    window,document,crypto,URLSearchParams,location:{hash:'',search},confirm:()=>true,
    LearnAPI:dashboard && {call:dashboard},
    navigator:{userAgent:''},StudentSession:session,
    sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    MutationObserver:class{observe(){}},
    Option:class extends Item{constructor(text,value){super('option');this.value=value;this.textContent=text;}},
    fetch:async (_,options)=>{
      const request=JSON.parse(options.body);
      posted.push(request);
      if(fail){fail=false;throw TypeError('fixture connection failure');}
      const data=request.type==='question'?{ok:true}:{score:request.answers.length-1,total:request.answers.length,
        submission_id:mockID,set_code:request.set_code||task.set_code,wrong_questions:[7],reasoning_saved:!!request.reasoning};
      return {ok:true,status:200,json:async()=>data};
    }
  });
  vm.createContext(window);
  for(const file of ['reasoning-core.js','student-reasons.js','hw-model.js'])vm.runInContext(source(file),window);
  for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],window);
  vm.runInContext(source('student-ui.js'),window);
  await new Promise(resolve=>setImmediate(resolve));
  const inputName=async()=>{
    $('name').value='테스트';await $('name').emit('input'); await $('lookup').click();
  };
  const mark=async (index,answer)=>$('omr').emit('click',$('omr').children[index].querySelectorAll('.bubble')[answer-1]);
  return {$,posted,notes,document,inputName,mark,storage,events,session,failNext:()=>{fail=true;}};
}
test('app link opens only the requested assignment and shows its own first-attempt rank',async()=>{
  const second={...task,set_code:'월 과제',title:'해당 과제'};
  const calls=[];
  const app=await harness({assigned:[task,second],signedIn:true,search:'?set='+encodeURIComponent(second.set_code),
    dashboard:async name=>{
      calls.push(name);
      return {items:[
        {kind:'homework',set_code:task.set_code,result:{rank:1,participants:3}},
        {kind:'quiz',set_code:second.set_code,result:{rank:1,participants:3}},
        {kind:'homework',set_code:second.set_code,class_name:'테스트반',result:{rank:2,participants:3}}
      ]};
    }});
  const $=app.$;
  assert.equal($('studentSelection').textContent,second.title);
  await app.mark(0,1);await app.mark(1,2);await $('submitBtn').click();
  assert.equal(app.posted[0].set_code,second.set_code);
  assert.deepEqual(calls,['dashboard']);
  assert.equal($('hwStanding').hidden,false);
  const results=$('hwClassRank').children;
  assert.equal(results.length,1);
  assert.equal(results[0].querySelector('small').textContent,'테스트반 · 첫 제출 기준');
  assert.equal(results[0].querySelector('strong').textContent,'2등');
  assert.match(results[0].textContent,/제출 3명/);
  await $('changeExercise').click();
  app.session.onChange(app.session.profile);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal($('omr').children.length,0);
  assert.equal($('hwStanding').hidden,true);
});
test('unknown links, guest lookup, and unlinked work never disclose a class rank',async()=>{
  const signed=await harness({assigned:[task],signedIn:true,search:'?set=unknown'});
  assert.equal(signed.$('omr').children.length,0);
  assert.match(signed.$('linkedHomeworkNotice').textContent,/열 수 없어요/);
  let calls=0;
  const dashboard=async()=>{calls++;return {items:[{kind:'homework',set_code:task.set_code,result:{rank:null}}]};};
  const guest=await harness({assigned:[task],search:'?set=TEST',dashboard});
  assert.equal(guest.events.prompt,1);
  assert.equal(guest.$('omr').children.length,0);
  await guest.inputName();await guest.$('hwAssignmentList').children[0].click();
  await guest.mark(0,1);await guest.mark(1,2);await guest.$('submitBtn').click();
  assert.equal(calls,0);
  const app=await harness({assigned:[task],signedIn:true,search:'?set=TEST',dashboard});
  await app.mark(0,1);await app.mark(1,2);await app.$('submitBtn').click();
  assert.equal(calls,1);
  assert.equal(app.$('hwClassRank').children.length,0);
});
test('failed or late rank lookups cannot interrupt grading or fill the next attempt',async()=>{
  let resolve;
  const wait=new Promise(r=>{resolve=r;});
  const app=await harness({assigned:[task],signedIn:true,search:'?set=TEST',dashboard:()=>wait}),$=app.$;
  await app.mark(0,1);await app.mark(1,2);await $('submitBtn').click();
  assert.ok($('result').classList.contains('show'));
  await $('retryBtn').click();
  resolve({items:[{kind:'homework',set_code:task.set_code,result:{rank:1,participants:1}}]});
  await new Promise(r=>setImmediate(r));
  assert.equal($('hwStanding').hidden,true);
  assert.equal($('hwClassRank').children.length,0);
  const offline=await harness({assigned:[task],signedIn:true,search:'?set=TEST',dashboard:async()=>{throw Error('offline');}});
  await offline.mark(0,1);await offline.mark(1,2);await offline.$('submitBtn').click();
  assert.equal(offline.posted.length,1);
  assert.ok(offline.$('result').classList.contains('show'));
  assert.match(offline.$('hwClassRank').textContent,/완료/);
});
test('registered mock survives a tab return, reload, failed post and retry without duplicating the attempt ID',async()=>{
  const first=await harness({assigned:[task]});
  await first.inputName();const $=first.$;
  await $('hwAssignmentList').children[0].click();
  assert.equal($('chooseExercise').hidden,true);
  assert.equal($('omr').children.length,2);
  assert.equal($('omr').children[0].querySelector('.qno').textContent,'3');
  await first.mark(0,1);await first.mark(1,2);
  const field=$('partGrid').querySelector('input');field.value='12';await $('partGrid').emit('input',field);
  first.document.hidden=true;await first.document.emit('visibilitychange');
  first.document.hidden=false;await first.document.emit('visibilitychange');
  assert.equal(field.value,'12');
  const next=await harness({storage:first.storage,assigned:[task]});
  await next.inputName(); const ui=next.$;
  assert.equal(ui('restorePanel').hidden,false);await ui('restoreDraft').click();
  assert.equal(ui('partGrid').querySelector('input').value,'12');
  assert.equal(ui('omr').querySelectorAll('.bubble.on').length,2);
  next.failNext();await ui('submitBtn').click();
  assert.equal(ui('submitBtn').disabled,false); assert.equal(next.posted.length,1);
  await ui('submitBtn').click(); assert.equal(next.posted.length,2);
  assert.equal(next.posted[0].request_id,next.posted[1].request_id);
  assert.equal(next.posted[1].part_times['비문학 1'],12);
  assert.equal(ui('omrWrap').style.display,'none');
  assert.equal(ui('keepChips').children[0].textContent,'7');
  assert.equal(ui('keepCorrectChips').children[0].textContent,'3');
  await ui('retryBtn').click(); assert.equal(ui('omr').children.length,1);
  assert.equal(ui('partWrap').style.display,'none');
  await next.mark(0,4);await ui('submitBtn').click();
  assert.notEqual(next.posted[2].request_id,next.posted[1].request_id);
  assert.deepEqual(next.posted[2].retry_questions,[7]); assert.equal(next.posted[2].parent_id,mockID);
  assert.equal(next.posted[2].part_times,undefined);
});
test('signed-in assignment saves only the selected graded question and sends the linked source',async()=>{
  const app=await harness({assigned:[task],signedIn:true}),$=app.$;
  await $('hwAssignmentList').children[0].click();
  await app.mark(0,1);await app.mark(1,2);await $('submitBtn').click();
  await $('keepCorrectChips').children[0].click();$('keepNote').value='모의 메모';await $('keepSave').click();
  assert.equal(app.notes[0].submission_id,mockID);assert.equal(app.notes[0].question_no,3);
  assert.equal(app.notes[0].was_correct,true);assert.equal(app.notes[0].source_label,task.title);
  await $('keepChips').children[0].click();await $('keepAsk').click();$('askText').value='모의 질문';await $('askBtn').click();
  assert.equal(app.posted[1].label,task.title+' · 7번');assert.equal(app.posted[1].submission_id,mockID);
});
test('a returning signed-in student can open a prior submission’s wrong numbers only',async()=>{
  const prior={...task,status:'retry',retry_parent:{submission_id:crypto.randomUUID(),wrong_questions:[7],items:[]}};
  const app=await harness({assigned:[prior],signedIn:true}),$=app.$;
  await $('hwAssignmentList').children[0].children[1].click();
  assert.equal($('omr').children.length,1);
  assert.equal($('omr').children[0].querySelector('.qno').textContent,'7');
  assert.equal($('partWrap').style.display,'none');
});
test('PIN-protected work keeps drafts out of the anonymous view on the same device',async()=>{
  const auth=await harness({signedIn:true,assigned:[task]});
  await auth.$('hwAssignmentList').children[0].click();await auth.mark(0,1);
  const guest=await harness({storage:auth.storage,assigned:[task]});
  await guest.inputName();
  assert.equal(guest.$('restorePanel').hidden,true);
  await guest.$('hwAssignmentList').children[0].click();
  assert.equal(guest.$('omr').querySelectorAll('.bubble.on').length,0);
  const again=await harness({storage:auth.storage,signedIn:true,assigned:[task]});
  assert.equal(again.$('restorePanel').hidden,false);await again.$('restoreDraft').click();
  assert.equal(again.$('omr').querySelectorAll('.bubble.on').length,1);
});
test('a long range uses the chosen numbers, even if the hidden picker subsequently changes',async()=>{
  const app=await harness({signedIn:true}),$=app.$;
  $('mSel').value=catalog[0].material;$('cSel').value=catalog[0].chapter;
  $('startNo').value='3';$('endNo').value='12';await $('loadBtn').click();
  assert.equal($('hwProgress').hidden,false); assert.equal($('omr').children.length,10);
  $('startNo').value='8';$('endNo').value='17';
  await $('submitBtn').click();assert.equal(app.posted.length,0);
  assert.equal($('omr').children[0].classList.contains('is-missing'),true);
  for(let i=0;i<10;i++)await app.mark(i,2);
  await $('submitBtn').click();
  assert.equal(app.posted[0].start_no,3);assert.equal(app.posted[0].end_no,12);
  assert.equal(app.events.refresh,1);
});
test('reason-based registered exercises count and save the original reason in a retry',async()=>{
  const book={...task,material:'2027 빠작 중학 문학 독해 2'};
  const app=await harness({signedIn:true,assigned:[book]}),$=app.$;
  await $('hwAssignmentList').children[0].click();
  for(let i=0;i<2;i++){
    await app.mark(i,2);
    const reason=$('omr').children[i].querySelector('textarea');
    reason.value='첫 설명 '+i;await $('omr').emit('input',reason);
  }
  assert.match($('studentAnswerCount').textContent,/근거 2\/2/);
  await $('submitBtn').click();assert.equal(app.posted[0].reasoning.items[1].reason,'첫 설명 1');
  await $('retryBtn').click();
  const fields=$('omr').children[0].querySelectorAll('textarea');
  assert.equal(fields.length,2);
  for (const el of fields) {el.value='다시 확인';await $('omr').emit('input',el);}
  await app.mark(0,4);await $('submitBtn').click();
  assert.equal(app.posted[1].reasoning.parent_id,mockID);
  assert.equal(app.posted[1].parent_id,mockID);
  assert.equal(app.posted[1].reasoning.items[0].n,7);
});

test('expired account never submits as a guest and the same student can restore the draft after re-login',async()=>{
  const app=await harness({signedIn:true,assigned:[task]}),$=app.$;
  await $('hwAssignmentList').children[0].click();
  await app.mark(0,1);await app.mark(1,3);
  app.session.withSession=body=>body;
  await $('submitBtn').click();
  assert.equal(app.posted.length,0);
  assert.equal(app.events.prompt,1);
  assert.equal($('submitBtn').disabled,false);
  const again=await harness({storage:app.storage,signedIn:true,assigned:[task]});
  assert.equal(again.$('restorePanel').hidden,false);
  await again.$('restoreDraft').click();
  assert.equal(again.$('omr').querySelectorAll('.bubble.on').length,2);
});
test('notes limit matches the service and does not truncate a pasted or restored draft',async()=>{
  assert.match(source('homework.html'),/id="keepNote" maxlength="500"/);
  const app=await harness({signedIn:true,assigned:[task]}),$=app.$;
  await $('hwAssignmentList').children[0].click();
  await app.mark(0,1);await app.mark(1,3);await $('submitBtn').click();
  await $('keepChips').children[0].click();
  $('keepNote').value='가'.repeat(501);await $('keepSave').click();
  assert.equal(app.notes.length,0);assert.equal($('keepNote').value.length,501);
  assert.match($('keepFormMsg').textContent,/500/);
  $('keepNote').value='가'.repeat(500);await $('keepSave').click();
  assert.equal(app.notes[0].note.length,500);
});
test('a stale page or missing session script leaves answers intact and opens the fresh link separately',()=>{
  const html=source('homework.html');
  for(const missing of ['session','jumpMissing','keepNoteHelp','chooseExercise']){
    const nodes=Object.fromEntries([...html.matchAll(/<([a-z0-9]+)[^>]*?\bid="([^"]+)"/g)].map(m=>[m[2],new Item(m[1])]));
    delete nodes[missing];
    const answer=new Item('button');answer.className='bubble on';
    nodes.omr.append(answer);nodes.keepNote.value='이전 초안';
    nodes.studentContent.prepend=item=>nodes.studentContent.children.unshift(item);
    const context={document:{getElementById:id=>nodes[id],createElement:tag=>new Item(tag)},
      loadMockParts:()=>{},HomeworkModel:{exercise(){}},StudentReasons:{fields(){}},PpajakReasoningCore:{isTarget(){}},
      StudentSession:missing==='session'?undefined:{mount(){assert.fail('should not mount');},catalog(){},withSession(){}}};
    context.window=context;
    vm.runInNewContext(source('student-ui.js'),context);
    const alert=nodes.studentContent.children[0];
    assert.equal(alert.role,'alert');assert.equal(alert.children[0].target,'_blank');
    assert.match(alert.children[0].href,/^\/homework\?refresh=/);
    assert.equal(nodes.omr.children[0],answer);assert.equal(answer.className,'bubble on');
    assert.equal(nodes.keepNote.value,'이전 초안');
  }
});
test('guest reconnect retries the saved assignment without a misleading missing-assignment error',async()=>{
  const a=await harness({assigned:[task]});
  await a.inputName();await a.$('hwAssignmentList').children[0].click();await a.mark(0,2);
  const b=await harness({assigned:[task],storage:a.storage}),$=b.$;
  $('name').value='테스트';await $('name').emit('input');
  b.session.guestSets=async()=>{throw TypeError('fixture offline');};
  await $('restoreDraft').click();
  assert.match($('err').textContent,/연결/);
  assert.doesNotMatch($('err').textContent,/과제가 없/);
  assert.equal($('restorePanel').hidden,false);
  assert.equal($('chooseExercise').disabled,false);
  b.session.guestSets=async()=>[task];
  await $('restoreDraft').click();
  assert.equal($('progressCount').textContent,'답 1/2');
  assert.equal($('studentAnswerProgress').style.width,'50%');
  assert.equal($('omr').querySelectorAll('.bubble.on').length,1);
});
test('partial reconnect preserves mock times and idempotency after an uncertain response, even on double click',async()=>{
  const a=await harness({assigned:[task],signedIn:true});
  await a.$('hwAssignmentList').children[0].click();await a.mark(0,2);await a.mark(1,4);
  const input=a.$('partGrid').querySelector('input');input.value='9';
  await a.$('partGrid').emit('input',input);
  a.failNext();await a.$('submitBtn').click();
  const b=await harness({assigned:[task],signedIn:true,storage:a.storage,missingCatalog:true}),$=b.$;
  await $('restoreDraft').click();
  assert.equal($('partGrid').querySelector('input')?.value,'9');
  assert.equal($('studentAnswerProgress').style.width,'100%');
  await Promise.all([$('submitBtn').click(),$('submitBtn').click()]);
  assert.equal(b.posted.length,1);
  assert.deepEqual(b.posted[0].part_times,a.posted[0].part_times);
  assert.equal(b.posted[0].request_id,a.posted[0].request_id);
  const c=await harness({assigned:[task],signedIn:true,storage:a.storage});
  assert.equal(c.$('restorePanel').hidden,true);
});
