'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const read=path=>require('node:fs').readFileSync(require('node:path').join(__dirname,'..',path),'utf8');
const js=read('class-assign.js'),page=read('admin.html');
const save=page.slice(page.indexOf('async function saveAssignment'),page.indexOf('// ---- 과제 내기'));
const roster={
  classes:[{id:'alpha',name:'<가반>',student_ids:['first','second']},{id:'empty',name:'빈 반',student_ids:[]}],
  students:[{id:'first',name:'가',has_pin:true},{id:'second',name:'나',has_pin:false},{id:'other',name:'다',has_pin:true}]
};
const tick=()=>new Promise(r=>setImmediate(r));
function harness(load=async()=>roster){
  const calls=[],messages=[],ids=new Map();
  function elem(){
    const listeners={};
    return {value:'',dataset:{},validity:{valid:true},children:[],
      addEventListener(k,fn){listeners[k]=fn},send(k,detail){listeners[k]({detail})},
      replaceChildren(...children){this.children=children},appendChild(child){this.children.push(child)}};
  }
  function $(id){
    if (!ids.has(id)) {assert.ok(page.includes('id="'+id+'"'),id);ids.set(id,elem());}
    return ids.get(id);
  }
  const document={...elem(),getElementById:$,createElement:elem};
  const env={document,$,Option:class{constructor(text,value){this.text=text;this.value=value}},
    confirm:()=>true,AM:{dueISO:()=>null},rosterReady:true,msg:(el,msg)=>messages.push(msg),
    adminRPC:async(name,args)=>{
      calls.push({name,args});
      if(name==='learn_groups')return load();
      assert.equal(name,'create_assignment');
      return args.p_set.set_code;
    }};
  env.window=env;
  vm.runInNewContext(js+'\n'+save,env);
  const choose=(id,v)=>{$(id+'Group').value=v;$(id+'Group').send('change')};
  const post=(id,targets=[],signature)=>env.saveAssignment({set_code:'hw'},targets,[],id+'Due',id==='bk'?'bkMsg':'saveMsg',signature);
  return {doc:document,$,post,choose,api:env.ClassAssignments,calls,messages};
}

test('both forms create a class assignment atomically, without adding direct or unrelated students',async()=>{
 const {doc,$,choose,post,calls}=harness();
 assert.equal(calls.length,0);
 doc.send('admin:ready');await tick();
 assert.equal($('bkGroup').children.find(o=>o.value==='empty').disabled,true);
 choose('bk','alpha');
 assert.equal($('bkDirect').hidden,true);
 const info=$('bkGroupInfo');
 assert.match(info.children[0].textContent,/2명/);
 assert.equal(info.children[1].textContent,'가 · 나');
 assert.match(info.children[2].textContent,/확인번호/);
 doc.send('admin:pin',{id:'second',has_pin:true});
 assert.equal(info.children.length,2);
 doc.send('admin:pick-class',{mode:'custom',id:'alpha'});
 assert.equal(await post('bk',['다']),true);
 assert.equal($('bkGroup').value,'');
 assert.equal($('customGroup').value,'alpha');
 assert.equal(await post('custom'),true);
 for(const {args} of calls.slice(1)){
   assert.equal(args.p_set.class_id,'alpha');
   assert.deepEqual([...args.p_targets],['가','나']);
 }
 assert.equal(calls.length,3);
});

test('direct assignments stay private by default, publishing requires explicitly choosing public mode',async()=>{
 const {doc,choose,post,calls}=harness();
 doc.send('admin:ready');await tick();
 assert.equal(await post('bk'),false);
 assert.equal(await post('bk',['다']),true);
 assert.deepEqual(calls[1].args.p_targets,['다']);
 assert.equal(calls[1].args.p_set.class_id,undefined);
 choose('custom','public');
 assert.equal(await post('custom',['다']),true);
 assert.equal(calls[2].args.p_targets.length,0);
});

test('removed, empty and changed classes cannot silently turn into a public or individual assignment',async()=>{
 const {doc,choose,post,calls,api,$}=harness();
 doc.send('admin:ready');await tick();
 choose('bk','alpha');
 const snapshot=api.selection('book',[]).signature;
 doc.send('admin:classes',{...roster,classes:[{...roster.classes[0],student_ids:['second']}]});
 assert.equal(await post('bk',[],snapshot),false);
 doc.send('admin:classes',{...roster,classes:[roster.classes[1]]});
 assert.equal($('bkDirect').hidden,true);
 assert.equal(await post('bk',['다']),false);
 doc.send('admin:pick-class',{mode:'custom',id:'empty'});
 assert.equal(await post('custom'),false);
 assert.equal(calls.length,1);
});

test('failed or stale responses cannot restore an old class after sign-out',async()=>{
 let finish;
 const {doc,post,calls,$}=harness(()=>new Promise(resolve=>{finish=resolve}));
 doc.send('admin:ready');
 doc.send('admin:classes',roster);doc.send('admin:pick-class',{mode:'book',id:'alpha'});
 doc.send('admin:signout');
 finish(roster);await tick();
 assert.equal($('bkGroup').disabled,true);
 assert.equal($('bkGroup').children.some(o=>o.value==='alpha'),false);
 assert.equal(await post('bk',['다']),false);
 assert.equal(calls.length,1);
 const broken=harness(async()=>{throw Error()});
 broken.doc.send('admin:ready');await tick();
 broken.doc.send('admin:pick-class',{mode:'book',id:'alpha'});await tick();
 assert.equal(broken.$('bkReload').hidden,false);
 assert.equal(await broken.post('bk'),false);
 assert.equal(broken.calls.some(c=>c.name==='create_assignment'),false);
});
