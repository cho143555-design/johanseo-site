const test=require('node:test'), assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'..','student-session.js'),'utf8');
class Widget {
  constructor(){this.items=[];this.events={};this.textContent='';this.value='';}
  addEventListener(name,fn){this.events[name]=fn;}
  append(child){this.items.push(child);}
  setAttribute(){}
  insertAdjacentHTML(){}
  click(){return this.events.click();}
}
function scenario(sequence){
  const token=crypto.randomUUID();
  const initial=JSON.stringify({token,deadline:Date.now()+60000});
  const saved=new Map([['jhs-student-session-v1',initial]]);
  const storage={getItem:key=>saved.get(key),removeItem:key=>saved.delete(key),setItem:(k,v)=>saved.set(k,v)};
  const nodes={};
  const root=new Widget();
  root.querySelector=selector=>nodes[selector]||=(new Widget());
  Object.defineProperty(root,'innerHTML',{set(){nodes['.ss-shell']=new Widget();nodes['.ss-line']=new Widget();}});
  nodes.studentSession=root;
  const requests=[], profile={id:'fixture',name:'모의 학생'};
  const document={createElement:()=>new Widget(),head:new Widget(),getElementById:id=>nodes[id]||=(new Widget()),addEventListener(){}};
  const context={document,sessionStorage:storage,localStorage:{getItem:()=>null,length:0},addEventListener(){},
    setTimeout(){return 1;},clearTimeout(){},AbortController,Date,fetch:async(url,options)=>{
      const body=JSON.parse(options.body);requests.push(body);
      const status=sequence.shift();if(!status)throw Error('fixture network failure');
      const ok=status===200;
      return {status,ok,json:async()=>ok?{ok,profile}:{ok,error:'fixture'}};
    }};
  context.window=context;
  vm.runInNewContext(code,context);
  const session=context.StudentSession;
  const changes=[];
  return {session,nodes,requests,changes,profile,token,saved,mount:()=>session.mount({onChange:p=>changes.push(p)}),
    retry:()=>nodes['.ss-line'].items[0].click()};
}
test('saved login validation remains pending on network and server errors, then succeeds on explicit retry',async()=>{
  const app=scenario([0,503,200]);
  await app.mount();
  assert.equal(app.changes.length,0);
  assert.equal(app.session.profile,null);
  assert.equal(app.nodes['.ss-line'].items[0].textContent,'다시 확인');
  assert.throws(()=>app.session.withSession({answers:[1]}),/로그인/);
  assert.equal((await app.session.call({action:'save'})).ok,false);
  assert.equal(app.requests.length,1);
  await app.retry();
  assert.equal(app.changes.length,0);assert.equal(app.saved.size,1);
  await app.retry();
  assert.equal(app.changes.length,1);assert.equal(app.session.profile.id,app.profile.id);
  assert.equal(app.session.withSession({answers:[1]}).session_token,app.token);
  assert.ok(app.requests.every(req=>req.action==='profile'&&req.session_token===app.token));
});
test('a definitively expired stored login clears the token, an intermittent refresh failure keeps an active account',async()=>{
  const app=scenario([200,503,401]);
  await app.mount();assert.equal(app.changes.length,1);
  await app.session.refresh();assert.equal(app.changes.length,1);
  assert.equal(app.session.profile.id,app.profile.id);
  await app.session.refresh();
  assert.equal(app.saved.size,0);assert.equal(app.session.profile,null);
  assert.equal(app.changes.length,2);assert.equal(app.changes[1],null);
});
