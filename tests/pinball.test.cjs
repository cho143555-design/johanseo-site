const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const read=name=>readFileSync(join(__dirname,'..',name),'utf8');
function boardState(){
 const ctx={};
 vm.runInNewContext(read('pinball-board.js').replace('window.PinballBoard={create};',
    'globalThis.test={simulate,seeds,payouts};'),ctx);
 return ctx.test;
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
test('Visible payouts and odds match the 200-ticket server distribution',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('pinball.js').replace('window.Pinball = Object.freeze({mount});',
   'globalThis.test={points,odds,totalOdds};'),ctx);
 const {points,odds,totalOdds}=ctx.test;
 assert.deepEqual([...points],[...boardState().payouts]);
 const tickets=[50,30,14,5,2,5,14,30,50];
 assert.deepEqual([...odds],tickets.map(n=>n/2));
 assert.deepEqual([...totalOdds.matchAll(/(\d+)%/g)].map(m=>Number(m[1])),[50,30,14,5,1]);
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
test('The last earned ball preserves the displayed award and ends play',async()=>{
 const g=game(1);
 assert.equal(g.el('.pg-homework').hidden,true);
 assert.equal(g.el('.pg-launch').disabled,false);
 await g.el('.pg-launch').onclick();
 await verifyEmpty(g);
 assert.equal(g.requests.length,1);
 assert.deepEqual(g.animations,[4]);
 assert.equal(g.el('.pg-reward b').textContent,'+10P');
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
