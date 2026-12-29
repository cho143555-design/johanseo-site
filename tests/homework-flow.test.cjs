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
async function harness({storage=new Map(),assigned=[],publicSets=[],signedIn=true,missingCatalog=false,search='',hash='',dashboard,account='ID',mistakes=()=>[7]}={}){
  const html=source('homework.html');
  const nodes=Object.fromEntries([...html.matchAll(/<([a-z0-9]+)[^>]*?\bid="([^"]+)"/g)].map(m=>[m[2],new Item(m[1])]));
  const $=id=>nodes[id], document=new Item('document'), posted=[], messages=[];
  $('omrWrap').append($('omr'),$('partGrid'),$('submitBtn'));
  document.getElementById=$;
  document.createElement=tag=>new Item(tag);
  document.createDocumentFragment=()=>new Item('fragment');
  document.querySelector=()=>new Item();
  let fail=false;
  const events={refresh:0,catalog:0};
  const session={
    profile:signedIn?{name:'테스트',id:account,assignments:assigned,materials:[]}:null,
    canShowMaterial:()=>true, catalog:async()=>{events.catalog++;return missingCatalog ? {error:Error('offline')} : {data:catalog}}, publicSets:async()=>publicSets,
    numbers:async()=>({data:[{question_no:3},{question_no:7}]}),
    mount:async options=>{events.required=options.required;session.onChange=options.onChange;options.onChange(session.profile);},
    refresh:async()=>{events.refresh++;return session.profile;},
    expire:()=>{session.profile=null;session.onChange(null);},
    withSession:body=>session.profile?{...body,session_token:'fixture'}:body
  };
  const window=new Item('window');
  Object.assign(window,{
    window,self:window,frameElement:{id:'gradeFrame'},document,crypto,URLSearchParams,
    top:{},parent:{postMessage({type},origin){assert.equal(origin,'https://example.test');messages.push(type)}},
    location:{hash,search:'?embedded=1'+(search?'&'+search.slice(1):''),origin:'https://example.test'},confirm:()=>true,
    LearnAPI:dashboard && {call:dashboard},
    navigator:{userAgent:''},StudentSession:session,
    sessionStorage:storage&&{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    MutationObserver:class{observe(){}},
    Option:class extends Item{constructor(text,value){super('option');this.value=value;this.textContent=text;}},
    fetch:async (_,options)=>{
      const request=JSON.parse(options.body);
      posted.push(request);
      if(fail){fail=false;throw TypeError('fixture connection failure');}
      const wrong=request.type==='question'?[]:mistakes(request);
      const data=request.type==='question'?{ok:true}:{score:request.answers.length-wrong.length,total:request.answers.length,
        submission_id:mockID,practice:request.practice,set_code:request.practice?null:request.set_code,wrong_questions:wrong,reasoning_saved:!!request.reasoning};
      return {ok:true,status:200,json:async()=>data};
    }
  });
  vm.createContext(window);
  for(const file of ['reasoning-core.js','student-reasons.js','hw-model.js'])vm.runInContext(source(file),window);
  for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))vm.runInContext(match[1],window);
  vm.runInContext(source('student-ui.js'),window);
  await new Promise(resolve=>setImmediate(resolve));
  const mark=async (index,answer)=>$('omr').emit('click',$('omr').children[index].querySelectorAll('.bubble')[answer-1]);
  return {$,posted,messages,document,window,mark,storage,events,session,failNext:()=>{fail=true;}};
}
test('direct homework URLs immediately return to the signed-in app and preserve the assignment or question link',()=>{
  const boot=source('homework.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  for(const [search,hash,dest] of [
    ['','','/app#grading'],['','#askFold','/app#ask'],['?embedded=1&set=a%20b%2Fc','','/app#grading/a%20b%2Fc']
  ]){
    const redirected=[],window={};
    window.self=window.top=window;
    vm.runInNewContext(boot,{window,URLSearchParams,location:{hash,search,replace:url=>redirected.push(url)}});
    assert.deepEqual(redirected,[dest]);
  }
});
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
  assert.equal(app.posted[0].practice,false);
  assert.equal($('scoreLink').href,'/app#scores/'+encodeURIComponent(second.set_code));
  assert.equal($('historyLink').href,'/app#history/'+encodeURIComponent(second.set_code));
  assert.equal(app.posted[0].session_token,'fixture');
  assert.deepEqual(app.messages,['grading-ready','grading-refresh']);
  assert.equal($('studentContent').hidden,false);
  assert.equal(app.events.required,true);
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
test('unknown links, signed-out requests and unlinked work never disclose a class rank',async()=>{
  const signed=await harness({assigned:[task],signedIn:true,search:'?set=unknown'});
  assert.equal(signed.$('omr').children.length,0);
  assert.match(signed.$('linkedHomeworkNotice').textContent,/열 수 없어요/);
  let calls=0;
  const dashboard=async()=>{calls++;return {items:[{kind:'homework',set_code:task.set_code,result:{rank:null}}]};};
  const locked=await harness({assigned:[task],signedIn:false,search:'?set=TEST',dashboard});
  assert.equal(locked.events.required,true);
  assert.equal(locked.events.catalog,0);
  assert.deepEqual(locked.messages,['grading-login-required']);
  assert.equal(locked.$('studentContent').hidden,true);
  assert.equal(locked.$('chooseExercise').disabled,true);
  assert.equal(locked.$('omr').children.length,0);
  assert.equal(locked.$('hwAssignmentList').children.length,0);
  locked.$('askText').value='로그인 전';
  await locked.$('askBtn').click();await locked.$('submitBtn').click();
  assert.equal(locked.posted.length,0);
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
  const $=first.$;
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
  const ui=next.$;
  assert.equal(ui('restorePanel').hidden,false);await ui('restoreDraft').click();
  assert.equal(ui('partGrid').querySelector('input').value,'12');
  assert.equal(ui('omr').querySelectorAll('.bubble.on').length,2);
  next.failNext();await ui('submitBtn').click();
  assert.equal(ui('submitBtn').disabled,false); assert.equal(next.posted.length,1);
  await ui('submitBtn').click(); assert.equal(next.posted.length,2);
  assert.equal(next.posted[0].request_id,next.posted[1].request_id);
  assert.equal(next.posted[1].part_times['비문학 1'],12);
  assert.equal(ui('omrWrap').style.display,'none');
  assert.equal(ui('wrongQuestions').children[0].textContent,'7');
  assert.equal(ui('correctNumbers').children[0].textContent,'3');
  await ui('retryBtn').click(); assert.equal(ui('omr').children.length,1);
  assert.equal(ui('partWrap').style.display,'none');
  await next.mark(0,4);await ui('submitBtn').click();
  assert.notEqual(next.posted[2].request_id,next.posted[1].request_id);
  assert.deepEqual(next.posted[2].retry_questions,[7]); assert.equal(next.posted[2].parent_id,mockID);
  assert.equal(next.posted[2].part_times,undefined);
});
test('selecting a right or wrong answer opens a linked question and supports clearing it',async()=>{
  const app=await harness({assigned:[task]}),$=app.$;
  await $('hwAssignmentList').children[0].click();
  await app.mark(0,1);await app.mark(1,2);await $('submitBtn').click();
  const correct=$('correctNumbers').children[0],wrong=$('wrongQuestions').children[0];
  await correct.click();assert.equal($('askFold').open,true);
  assert.equal(correct['aria-pressed'],'true');
  assert.equal($('questionScope').textContent,task.title+' · 3번');
  await $('clearQuestion').click();
  assert.equal(correct['aria-pressed'],'false');
  assert.equal($('questionScope').textContent,task.title);
  await wrong.click();
  $('askText').value='모의 질문';await $('askBtn').click();
  assert.equal(app.posted[1].label,task.title+' · 7번');assert.equal(app.posted[1].submission_id,mockID);
  assert.equal(app.posted[1].question_no,7);assert.equal(app.posted[1].session_token,'fixture');
  assert.equal(wrong['aria-pressed'],'false');assert.equal($('clearQuestion').hidden,true);
  assert.equal($('askText').value,'');
});
test('standalone student questions and unsent text are protected by the parent leave guard',async()=>{
  const app=await harness({hash:'#askFold'}),$=app.$;
  assert.equal($('askFold').open,true);
  assert.equal($('studentContent').classList.contains('question-only'),true);
  assert.equal(app.events.catalog,0);
  $('askText').value='개념 질문';
  app.window.confirm=()=>false;
  assert.equal(app.window.canLeaveGrading(),false);
  assert.equal($('askText').value,'개념 질문');
  await $('askBtn').click();
  assert.equal(app.posted[0].question,'개념 질문');
  assert.equal(app.posted[0].submission_id,null);assert.equal(app.posted[0].question_no,null);
  assert.equal(app.window.canLeaveGrading(),true);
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
  const locked=await harness({storage:auth.storage,assigned:[task],signedIn:false});
  assert.equal(locked.$('restorePanel').hidden,true);
  assert.equal(locked.$('studentContent').hidden,true);
  const other=await harness({storage:auth.storage,assigned:[task],account:'OTHER'});
  assert.equal(other.$('restorePanel').hidden,true);
  await other.$('hwAssignmentList').children[0].click();
  assert.equal(other.$('omr').querySelectorAll('.bubble.on').length,0);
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
  assert.equal(app.posted[0].practice,true);
  assert.equal(app.events.refresh,0);
  assert.equal($('hwStanding').hidden,true);
  assert.equal($('historyLink').href,'/app#history');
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
  assert.match($('progressCount').textContent,/근거 2\/2/);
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
  assert.deepEqual(app.messages,['grading-ready','grading-login-required']);
  assert.equal($('studentContent').hidden,true);
  assert.equal($('omr').children.length,0);
  assert.equal($('submitBtn').disabled,false);
  const again=await harness({storage:app.storage,signedIn:true,assigned:[task]});
  assert.equal(again.$('restorePanel').hidden,false);
  await again.$('restoreDraft').click();
  assert.equal(again.$('omr').querySelectorAll('.bubble.on').length,2);
});
test('missing browser storage permits authenticated grading and warns before discarding unsaved work',async()=>{
  const app=await harness({assigned:[task],storage:null}),$=app.$;
  await $('hwAssignmentList').children[0].click();
  await app.mark(0,1);await app.mark(1,3);
  assert.match($('draftMessage').textContent,/저장할 수 없어요/);
  app.window.confirm=()=>false;
  assert.equal(app.window.canLeaveGrading(),false);
  await $('submitBtn').click();assert.equal(app.posted.length,0);
  app.window.confirm=()=>true;
  await $('submitBtn').click();
  assert.equal(app.posted[0].session_token,'fixture');
  assert.equal(app.window.canLeaveGrading(),true);
});
test('a stale page or missing session script leaves answers intact and opens the fresh link separately',()=>{
  const html=source('homework.html');
  for(const missing of ['session','jumpMissing','wrongQuestions','chooseExercise']){
    const nodes=Object.fromEntries([...html.matchAll(/<([a-z0-9]+)[^>]*?\bid="([^"]+)"/g)].map(m=>[m[2],new Item(m[1])]));
    delete nodes[missing];
    const answer=new Item('button');answer.className='bubble on';
    nodes.omr.append(answer);nodes.askText.value='이전 질문';
    const body=new Item('body');body.prepend=item=>body.children.unshift(item);
    const context={self:{},top:{},frameElement:{id:'gradeFrame'},URLSearchParams,location:{search:'?embedded=1'},document:{body,getElementById:id=>nodes[id],createElement:tag=>new Item(tag)},
      loadMockParts:()=>{},HomeworkModel:{exercise(){}},StudentReasons:{fields(){}},PpajakReasoningCore:{isTarget(){}},
      StudentSession:missing==='session'?undefined:{mount(){assert.fail('should not mount');},catalog(){},withSession(){}}};
    context.window=context;
    vm.runInNewContext(source('student-ui.js'),context);
    const alert=body.children[0];
    assert.equal(alert.role,'alert');assert.equal(alert.children[0].target,'_blank');
    assert.equal(alert.children[0].href,'/app#grading');
    assert.equal(nodes.omr.children[0],answer);assert.equal(answer.className,'bubble on');
    assert.equal(nodes.askText.value,'이전 질문');
  }
});
test('account change during a draft removes the old answer sheet and question',async()=>{
  const a=await harness({assigned:[task]}),$=a.$;
  await $('hwAssignmentList').children[0].click();await a.mark(0,2);
  $('askText').value='이전 학생 질문';
  a.session.profile={id:'next',name:'다른 학생',assignments:[],materials:[]};
  a.session.onChange(a.session.profile);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal($('restorePanel').hidden,true);
  assert.equal($('omr').children.length,0);
  assert.equal($('askText').value,'');
  assert.equal($('hwAssignmentList').children.length,0);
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

test('Perfect scores on first attempts and retries retain congratulations and questions without recommendations',async()=>{
  for(const retry of [false,true]){
    const app=await harness({assigned:[task],search:'?set=TEST',mistakes:r=>retry&&!r.parent_id?[7]:[]}),$=app.$;
    await app.mark(0,1);await app.mark(1,2);await $('submitBtn').click();
    if(retry){
      await $('retryBtn').click();await app.mark(0,1);await $('submitBtn').click();
    }
    assert.equal($('studentWrongCount').textContent,'모두 정답');
    assert.ok($('wrongList').querySelector('.perfect-msg')?.textContent);
    assert.equal($('songCard'),undefined);
    assert.equal($('correctNumbers').children.length,retry?1:2);
    await $('correctNumbers').children[0].click();
    assert.equal($('askFold').open,true);
  }
});
test('Archived recommendations are neither loaded nor edited by the UI',()=>{
  for(const file of ['homework.html','student-ui.js','admin.html','admin-nav.js','editorial.js']){
    assert.doesNotMatch(source(file),/song_requests|loadSongs|renderSong|songCard|songText|오노추/,file);
  }
});

test('official first submission explicitly confirms, while a whole retake and its retries stay personal',async()=>{
  let confirmations=0,ranks=0;
  const app=await harness({assigned:[task],search:'?set=TEST',dashboard:async()=>{
    ranks++;
    return {items:[{kind:'homework',set_code:task.set_code,result:{score:50,rank:1,participants:2}}]};
  }}),$=app.$;
  app.window.confirm=()=>++confirmations>1;
  await app.mark(0,1);await app.mark(1,3);await $('submitBtn').click();
  assert.equal(app.posted.length,0);assert.equal($('omr').querySelectorAll('.bubble.on').length,2);
  assert.equal($('submitBtn').disabled,false);
  await $('submitBtn').click();assert.equal(app.posted[0].practice,false);
  assert.equal($('hwClassRank').querySelector('strong').textContent,'50점');
  await $('againBtn').click();
  assert.match($('modeLabel').textContent,/개인 연습/);
  await app.mark(0,2);await app.mark(1,4);await $('submitBtn').click();
  await $('retryBtn').click();await app.mark(0,2);await $('submitBtn').click();
  assert.equal(confirmations,2);assert.equal(ranks,1);
  assert.equal(app.posted[1].practice,true);assert.equal(app.posted[2].practice,true);
  assert.equal(app.posted[2].set_code,task.set_code);
  assert.equal(app.posted[2].parent_id,mockID);
  assert.equal($('hwStanding').hidden,true);assert.equal($('historyLink').href,'/app#history');
});
test('assigned sets do not appear among personal sets and a public set is always sent as practice',async()=>{
  const other={...task,title:'공개',set_code:'PUBLIC'};
  const app=await harness({assigned:[task],publicSets:[task,other]}),$=app.$;
  assert.deepEqual($('setSelect').children.map(x=>x.value),['',other.set_code]);
  $('setSelect').value=other.set_code;await $('setOpen').click();
  await app.mark(0,1);await app.mark(1,2);await $('submitBtn').click();
  assert.equal(app.posted[0].practice,true);assert.equal(app.posted[0].set_code,other.set_code);
  assert.equal($('hwStanding').hidden,true);
});
test('only the latest official wrong-only attempt can be opened via retry deep link, independently of a full personal draft',async()=>{
  const id=crypto.randomUUID();
  const prior={...task,status:'retry',retry_parent:{submission_id:id,wrong_questions:[7],items:[]}};
  const full=await harness({assigned:[prior],search:'?set=TEST'});
  assert.match(full.$('modeLabel').textContent,/개인 연습/);
  await full.mark(0,1);
  const direct=await harness({assigned:[prior],storage:full.storage,search:'?set=TEST&retry=1'}),$=direct.$;
  assert.equal($('omr').children.length,1);
  assert.equal($('omr').querySelectorAll('.bubble.on').length,0);
  assert.equal($('omr').querySelector('.qno').textContent,'7');
  await direct.mark(0,3);
  const stale=await harness({storage:full.storage,assigned:[{...prior,retry_parent:{...prior.retry_parent,submission_id:crypto.randomUUID()}}]});
  await stale.$('restoreDraft').click();
  assert.equal(stale.$('omr').children.length,0);
  assert.match(stale.$('err').textContent,/더 최근/);
  await $('submitBtn').click();
  assert.equal(direct.posted[0].practice,false);assert.equal(direct.posted[0].parent_id,id);
  const restored=await harness({assigned:[prior],storage:full.storage,search:'?set=TEST'});
  assert.equal(restored.$('omr').children.length,2);
  assert.equal(restored.$('omr').querySelectorAll('.bubble.on').length,1);
  const missing=await harness({assigned:[task],search:'?set=TEST&retry=1'});
  assert.equal(missing.$('omr').children.length,0);
  assert.match(missing.$('err').textContent,/오답이 없어요/);
});
test('a history question carries both the authenticated submission and question number, or neither after clearing',async()=>{
  for(const clear of [false,true]){
    const app=await harness({assigned:[task],search:'?submission='+mockID+'&question=7&set=TEST',hash:'#askFold'}),$=app.$;
    assert.equal(app.events.catalog,0);
    assert.equal($('questionScope').textContent,task.title+' · 7번');
    if(clear) await $('clearQuestion').click();
    $('askText').value='내용 확인';await $('askBtn').click();
    assert.equal(app.posted[0].submission_id,clear?null:mockID);
    assert.equal(app.posted[0].question_no,clear?null:7);
    assert.equal($('questionScope').textContent,'');
  }
});
test('a saved grade immediately replaces the pending assignment with the wrong-only route even if profile refresh fails',async()=>{
  const app=await harness({assigned:[task],search:'?set=TEST'}),$=app.$;
  app.session.refresh=async()=>{throw Error('simulated offline');};
  await app.mark(0,1);await app.mark(1,3);await $('submitBtn').click();
  await $('changeExercise').click();
  const card=$('hwAssignmentList').children[0];
  assert.equal(card.classList.contains('hw-retry-assignment'),true);
  await card.children[1].click();assert.equal($('omr').children.length,1);
  await app.mark(0,1);await $('submitBtn').click();
  assert.equal(app.posted[1].parent_id,mockID);
  assert.equal(app.posted[1].practice,false);
});
