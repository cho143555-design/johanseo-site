const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
function inspectModule(name,fields){
 const ctx={window:{}};
 // Expose internals only inside this VM and run the real public export too.
 const source=read(name).replace(/\}\)\(\);\s*$/, 'globalThis.test={'+fields+'};})();');
 vm.runInNewContext(source,ctx);
 return ctx;
}
function boardState(){
 const {window,test}=inspectModule('pinball-board.js','simulate,seeds,payouts');
 return {...test,plans:window.PinballBoard.plans};
}
test('Every release on the board physically lands in the awarded slot',()=>{
 const {payouts,seeds,simulate}=boardState();
 assert.deepEqual([...payouts],[1,2,3,5,10,5,3,2,1]);
 assert.equal(seeds.length,payouts.length);
 for (const [i,group] of seeds.entries()){
  assert.ok(new Set(group).size>=20);
  for (const seed of group){
   const result=simulate(seed);
   assert.equal(result.slot,i);
   assert.ok(result.hits.length>=5);
  }
 }
});
test('All 288 two-sided launches count each target once per ball in the browser and SQL plans',()=>{
 const {seeds,plans,simulate}=boardState();
 const sql=read('server/pinball-jellies.sql');
 const match=sql.match(/function\s+learning\.jelly_paths\(\)[^$]*\$\$\s*select\s*'([^']+)'\s*::jsonb/i);
 assert.ok(match,'Missing learning.jelly_paths() JSON');
 const server=JSON.parse(match[1]);
 assert.deepEqual(JSON.parse(JSON.stringify(plans)),server);
 assert.equal(server.length,9);
 for(const [slot,group] of seeds.entries()){
  assert.equal(group.length,32);
  assert.equal(new Set(group).size,32);
  assert.equal(server[slot].length,32);
  for(const [index,seed] of group.entries()){
   const result=simulate(seed),name='slot '+slot+', path '+index;
   assert.equal(result.points[0],index%2===0?20:340,name+' launch side');
   assert.ok(result.points[3]<result.points[1],name+' upward launch');
   const contacts=result.hits.filter(h=>h.jelly!=null).map(h=>h.jelly);
   assert.deepEqual([...new Set(contacts)],server[slot][index],name+' physical contacts');
   assert.deepEqual(Array.from(result.jellyHits,h=>h.id),server[slot][index],name+' credited contacts');
  }
 }
});
test('Each pocket shows the recorded payout, including boosts but excluding extra balls',()=>{
 const {test:{scoreLabels}}=inspectModule('pinball-board.js','scoreLabels');
 for(const [slot,points] of [1,2,3,5,10,5,3,2,1].entries()){
  for(const boost of [1,5,10]){
   const drop={slot,end:120,boost,activeBoost:1,extra:true};
   assert.equal(scoreLabels([drop],119).length,0);
   const [label]=scoreLabels([drop],120);
   assert.equal(label.value,points*boost);
   assert.equal(label.x,36+36*slot);
   assert.equal(scoreLabels([drop],1000).length,0);
  }
 }
});
test('Separate landings share a lane without replacing each other or hiding a neighbour',()=>{
 const {test:{scoreLabels}}=inspectModule('pinball-board.js','scoreLabels');
 const arrivals=[
  {slot:4,end:400,boost:1},{slot:4,end:368,boost:5},
  {slot:3,end:345,boost:10},{slot:8,end:340,activeBoost:1}
 ];
 const labels=scoreLabels(arrivals,470);
 assert.deepEqual(Array.from(labels,l=>l.value),[10,50,50,1]);
 assert.ok(labels[0].y-labels[1].y>=22);
 assert.ok(labels[1].y-labels[2].y>=22);
 assert.ok(labels[3].y>labels[1].y);
 assert.equal(scoreLabels(arrivals,1140).length,1);
});
test('The preview and the board use the same nine pockets and server odds',()=>{
 const {payouts}=boardState();
 const src=read('admin-student-preview.js');
 assert.deepEqual(JSON.parse(src.match(/const payouts=(\[[^\]]+\])/)[1]),Array.from(payouts));
 const limits=JSON.parse(src.match(/limits=(\[[^\]]+\])/)[1]);
 const sql=read('server/spelling-and-plinko.sql').split('function learning.pinball_slot(')[1].split('$$;')[0];
 const tickets=[...sql.matchAll(/when ticket<(\d+) then [0-7]/g)].map(m=>Number(m[1])).concat(200);
 assert.deepEqual(tickets,[69,83,93,95,105,107,117,131,200]);
 assert.equal(tickets[4]-tickets[3],10);
 assert.equal(tickets.reduce((n,t,i)=>n+payouts[i]*(t-(tickets[i-1]||0)),0),374);
 assert.deepEqual(limits,tickets.map(n=>n/2));
});
function game(balance,errors=[]){
 const nodes=new Map(),requests=[],animations=[];
 const el=selector=>{
  if(!nodes.has(selector))nodes.set(selector,{textContent:'',setAttribute(){},classList:{remove(){},toggle(){}}});
  return nodes.get(selector);
 };
 const root={firstElementChild:{querySelector:el}};
 const window={matchMedia:()=>({matches:true}),PinballBoard:{create:()=>({
  async play(slots,{onLand}){animations.push(...slots);slots.forEach(onLand)},
  destroy(){},finish(){}
 })}};
 let ids=0,refreshes=0;
 vm.runInNewContext(read('pinball.js'),{window,crypto:{randomUUID:()=>String(++ids)}});
 const data={pinball_balls:balance,level:1,xp:0,thresholds:[0,250,600]};
 window.Pinball.mount(root,{data,
  async play(request){
   requests.push({...request});
   if(errors.length)throw Error(errors.shift());
   return {points:10,slots:[4],growth:{...data,pinball_balls:balance-request.count,xp:10}};
  },
  async refresh(){refreshes++;return {...data,pinball_balls:0}}
 });
 return {root,el,requests,animations,refreshes:()=>refreshes};
}
async function verifyEmpty(g){
 assert.equal(g.el('.pg-bank span').textContent,'공 0개');
 assert.doesNotMatch(g.root.innerHTML,/연습하기|연습 모드|포인트 없음/);
 assert.match(g.root.innerHTML,/class="pg-homework" href="#book"/);
 assert.equal(g.el('.pg-homework').hidden,false);
 const sends=g.requests.length,shown=g.animations.length;
 for(const selector of ['.pg-launch','.pg-batch']){
  const button=g.el(selector);
  assert.ok(button.hidden&&button.disabled);
  // A stale click handler cannot spend a ball or render a free drop.
  await button.onclick?.();
 }
 assert.equal(g.requests.length,sends);
 assert.equal(g.animations.length,shown);
}
test('At zero balance the game has no paid or local launch',async()=>{
 const g=game(0);
 await verifyEmpty(g);
 assert.equal(g.requests.length+g.animations.length,0);
});
test('The last ball updates the cumulative total without revealing a shot tally',async()=>{
 const g=game(1);
 assert.equal(g.el('.pg-homework').hidden,true);
 assert.equal(g.el('.pg-launch').disabled,false);
 await g.el('.pg-launch').onclick();
 await verifyEmpty(g);
 assert.equal(g.requests.length,1);
 assert.deepEqual(g.animations,[4]);
 assert.equal(g.el('.pg-xp span').textContent,'10 / 250P');
 assert.doesNotMatch(g.root.innerHTML,/국어 핀볼|pg-festival|pg-guide|pg-condition|pg-reward|pg-recap|<h1|<details/);
 assert.equal(g.el('.pg-notice').textContent,'');
});
test('A server balance refresh to zero removes launch controls',async()=>{
 const g=game(2,['보유한 공이 부족해요.']);
 await g.el('.pg-launch').onclick();
 await verifyEmpty(g);
 assert.equal(g.refreshes(),1);
 assert.equal(g.requests.length,1);
 assert.equal(g.animations.length,0);
});
test('Retrying a lost result reuses the request and plays exactly once',async()=>{
 const g=game(1,['연결 오류']);
 const button=g.el('.pg-launch');
 await button.onclick();
 assert.equal(g.animations.length,0);
 assert.ok(!button.disabled&&!button.hidden);
 await button.onclick();
 await verifyEmpty(g);
 assert.equal(g.requests.length,2);
 assert.deepEqual(g.requests[0],g.requests[1]);
 assert.deepEqual(g.animations,[4]);
});

test('A batch spends at most ten balls and only the available balance', async()=>{
 for(const [balance,count] of [[2,2],[9,9],[10,10],[11,10],[50,10],[100,10]]){
  const g=game(balance);
  assert.equal(g.el('.pg-batch').textContent,count+'개 한 번에 던지기');
  await g.el('.pg-batch').onclick();
  assert.equal(g.requests[0].count,count);
  assert.equal(g.el('.pg-bank span').textContent,'공 '+(balance-count)+'개');
 }
});

test('The current marble pauses at the charged target, then follows the same release',()=>{
 const {test:{timeAt,frameAt}}=inspectModule('pinball-board.js','timeAt,frameAt');
 const b={ms:3.8,stops:[22,125],path:{frames:218}};
 for(let frame=0;frame<=218;frame++){
  const at=timeAt(b,frame);
  assert.ok(Math.abs(frameAt(b,at)-frame)<1e-5);
  if(b.stops.includes(frame))assert.equal(frameAt(b,at+32),frame);
 }
});
test('Landings update confirmed XP in arrival order without bypassing the homework gate', async()=>{
 const elements=new Map();
 const querySelector=key=>{
  if(!elements.has(key))elements.set(key,{setAttribute(){}});
  return elements.get(key);
 };
 const content={firstElementChild:{querySelector}};
 const before={level:1,xp:590,pinball_balls:2,thresholds:[0,600,1430],personal:{title:'Test'}};
 const after={...before,xp:644,pinball_balls:0};
 const views=[];
 const window={matchMedia:()=>({matches:false}),PinballBoard:{create:()=>({
   async play(slots,{onLand}){
    for(const i of [1,0]){
     onLand(slots[i],i,[3,50][i]);
     views.push([querySelector('.pg-xp strong').textContent,querySelector('.pg-xp span').textContent]);
    }
   }
 })}};
 vm.runInNewContext(read('pinball.js'),{window,crypto:{randomUUID:()=>'round'}});
 window.Pinball.mount(content,{data:before,async play(){
  return {points:53,slots:[2,4],events:[{boost:1},{boost:5}],growth:after};
 }});
 await querySelector('.pg-batch').onclick();
 assert.deepEqual(views,[['Lv. 1','641 / 600P'],['Lv. 1','644 / 600P']]);
 assert.equal(before.xp,590);
 assert.equal(querySelector('.pg-homework').href,'#personal');
 assert.equal(querySelector('.pg-homework').hidden,false);
});
