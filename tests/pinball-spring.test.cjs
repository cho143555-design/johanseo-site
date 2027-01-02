const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

function fixture(){
  const src=readFileSync(join(__dirname,'..','pinball-board.js'),'utf8');
  const ctx={window:{}};
  vm.runInNewContext(src.replace(/\}\)\(\);\s*$/,
    'globalThis.spring={seeds,simulate,contactPose,mochi,loadTime,settle,BALL,shift};})();'),ctx);
  return ctx.spring;
}

test('All paths compress the touching ball and gel together, then rebound into their awarded pocket',()=>{
  const {seeds,simulate,contactPose,mochi,loadTime,settle,BALL,shift}=fixture();
  const seen=new Set();
  for(const [slot,paths] of seeds.entries()){
    for(const seed of paths){
      const path=simulate(seed);
      assert.equal(path.slot,slot);
      for(const hit of path.hits){
        if(hit.jelly==null)continue;
        seen.add(hit.jelly);
        const distance=pose=>Math.hypot(pose.x-hit.x,pose.y-hit.y);
        const start=distance(contactPose(hit,0));
        assert.ok(Math.abs(start-hit.r-BALL)<1e-6);
        let previous=start;
        for(const age of [16,32,48,loadTime,loadTime+15,loadTime+30,settle]){
          const pose=contactPose(hit,age),shape=mochi(null,hit,age);
          const d=distance(pose);
          // Rim and ball share the surface, including at oblique angles.
          const face=hit.r-shift*shape.pressure+shape.offset(hit.nx,hit.ny);
          assert.ok(Math.abs(d-BALL*pose.stretch-face)<1e-6);
          assert.ok(age<=loadTime?d<previous:d>previous);
          if(age===loadTime){
            assert.ok(start-d>BALL);
            assert.ok(pose.stretch<.8);
            assert.ok(shape.offset(-hit.ny,hit.nx)>0);
          }
          previous=d;
        }
        assert.ok(Math.abs(previous-start)<1e-6);
        assert.ok(mochi(null,hit,settle+28).pressure<0);
        assert.equal(mochi(null,hit,settle+500).pressure,0);
      }
    }
  }
  assert.deepEqual([...seen].sort(),[0,1,2]);
});
