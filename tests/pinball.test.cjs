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
test('Practice odds and labels match the 200-ticket server distribution',()=>{
 const ctx={window:{}};
 vm.runInNewContext(read('pinball.js').replace('window.Pinball = Object.freeze({mount});',
   'globalThis.test={points,odds,practiceSlot};'),ctx);
 const {points,odds,practiceSlot}=ctx.test;
 assert.deepEqual([...points],[...boardState().payouts]);
 const tickets=Array(9).fill(0);
 for(let n=0;n<200;n++){
  vm.runInNewContext('Math.random=()=>'+(n+0.5)/200,ctx);
  tickets[practiceSlot()]++;
 }
 assert.deepEqual(tickets,[50,30,14,5,2,5,14,30,50]);
 assert.deepEqual([...odds],tickets.map(n=>n/2));
});
