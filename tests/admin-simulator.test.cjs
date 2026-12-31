const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const read=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'..',name),'utf8');

function start(config){
 const origin='https://example.test';
 let hash,profile;
 const listeners={},parent={postMessage(message){assert.equal(message.type,'student-sim-ready')}};
 const ctx={parent,location:{href:origin+'/admin-student-preview'},URL,
  history:{replaceState(a,b,value){hash=value}},
  window:{addEventListener(k,f){listeners[k]=f},removeEventListener(k){delete listeners[k]}}};
 vm.runInNewContext(read('pinball-board.js'),ctx);
 ctx.PinballBoard=ctx.window.PinballBoard;
 vm.runInNewContext(read('admin-student-preview.js'),ctx);
 ctx.window.StudentSession.mount({onChange(value){profile=value}});
 const data={type:'student-sim-start',config};
 listeners.message({source:parent,origin:'https://elsewhere.test',data});
 listeners.message({source:{},origin,data});
 assert.equal(profile,undefined);
 listeners.message({source:parent,origin,data});
 assert.equal(profile.id,'sim');
 assert.equal(listeners.message,undefined);
 return {hash,call:ctx.window.LearnAPI.call,preview:ctx.window.StudentPreview};
}
test('Preview has opaque origin, no outbound API, no student credentials',()=>{
 const html=read('admin-student-preview.html');
 assert.match(html,/connect-src 'none'/);
 assert.match(html,/frame-src 'none'/);
 assert.match(html,/form-action .none./);
 assert.doesNotMatch(html,/student-session\.js|learn-api\.js|config\.js/);
 assert.match(read('admin-simulator.js'),/setAttribute\('sandbox','allow-scripts allow-forms'\)/);
 assert.doesNotMatch(read('app.html'),/admin-student-preview|admin-simulator/);
});
test('Circular bonus showcase applies the multiplier to its own ball and never re-awards a request',async()=>{
 const {call,hash}=start({mode:'jelly',level:2,submitted:3,xp:300,balls:12});
 assert.equal(hash,'#pinball');
 let xp=300;
 for(let i=0;i<4;i++){
  const request={count:1,request_id:'play'+i};
  const a=await call('pinball_play',request);
  assert.equal(a.events[0].path%2,i%2);
  assert.equal(a.events[0].boost,[1,5,10,1][i]);
  assert.equal(a.growth.pinball_balls,21-i);
  if(i===1)assert.equal(a.points,15);
  assert.deepEqual(Array.from(a.growth.pinball_state.goals),[6,6,6]);
  if(i===2){
   assert.equal(a.points,100);
   assert.deepEqual(Array.from(a.events[0].hits),[0,2]);
   assert.deepEqual(Array.from(a.events[0].awardAt),[1]);
   assert.deepEqual(Array.from(a.growth.pinball_state.hits),[1,0,0]);
  }
  xp+=a.points;
  assert.deepEqual(await call('pinball_play',request),a);
  assert.equal((await call('dashboard')).xp,xp);
 }
});
test('Simulator isolates each session and checks both level requirements',async()=>{
 const user={level:1,xp:225,submitted:2,wrong:5,balls:0,mode:'submit'};
 const a=start(user),b=start(user);
 const button={},root={querySelector(){return button}};
 let after;
 a.preview.grade(root,'',false,'',state=>{after=state});
 button.onclick({currentTarget:button});
 assert.equal(after.level,2);
 assert.equal(after.pinball_balls,30);
 assert.equal(after.level2_homeworks,3);
 assert.equal(after.items[1].review.remaining,5);
 assert.equal((await b.call('dashboard')).level,1);
 await assert.rejects(b.call('pinball_play',{count:1,request_id:'empty'}));
 const c=start({...user,xp:224});
 c.preview.grade(root,'',false,'',state=>{after=state});
 button.onclick({currentTarget:button});
 assert.equal(after.level,1);
 const result=await c.call('pinball_play',{count:1,request_id:'promote'});
 assert.equal(result.growth.level,2);
});
