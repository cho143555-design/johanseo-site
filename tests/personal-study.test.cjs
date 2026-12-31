const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const file = name => readFileSync(join(__dirname,'..',name),'utf8');
const tick = () => new Promise(resolve=>setImmediate(resolve));

function study(request) {
  const body = {
    innerHTML:'', querySelector(){return null},
    replaceChildren(){this.innerHTML=''}, remove(){this.removed=true}
  };
  const window = {scrollTo(){}};
  vm.runInNewContext(file('personal-study.js'),{window,document:{createElement:()=>body}});
  const close = window.PersonalStudy.mount({replaceChildren(n){assert.equal(n,body)}},{request});
  const click = dataset => {
    const button={dataset,hasAttribute:()=>false};
    body.onclick({target:{closest:()=>button}});
  };
  return {body,close,click};
}
function packet() {
  return {personal:{title:'<example>',total:2,solved:0,points:0,balls:2},
    questions:[1,2].map(id=>({id,section:'Unit '+id,concept:'Concept '+id,
      lesson:'<lesson>',question:'<prompt>',passage:'short text',
      choices:['<one>','<two>','<three>','<four>'],attempts:id===1?1:0,solved:false}))};
}
test('the list is session scoped, escaped, and resumes at a new item',async()=>{
  const ui=study(async (action,data)=>{
    assert.equal(action,'personal_list');
    assert.deepEqual(Object.keys(data),[]);
    return packet();
  });
  await tick();
  assert.match(ui.body.innerHTML,/&lt;example&gt;/);
  assert.match(ui.body.innerHTML,/Concept 2/);
  assert.doesNotMatch(ui.body.innerHTML,/Concept 1/);
  ui.click({ps:'wrong'});
  assert.match(ui.body.innerHTML,/Concept 1/);
  assert.doesNotMatch(ui.body.innerHTML,/Concept 2/);
  ui.click({ps:'continue'});
  assert.match(ui.body.innerHTML,/&lt;prompt&gt;/);
  assert.match(ui.body.innerHTML,/&lt;four&gt;/);
  assert.doesNotMatch(ui.body.innerHTML,/<lesson>|<one>/);
  assert.match(ui.body.innerHTML,/플링코 공 2개/);
  assert.doesNotMatch(ui.body.innerHTML,/\d+P/);
  ui.close();
  assert.equal(ui.body.innerHTML,'');
  assert.equal(ui.body.onclick,null);
});
test('leaving during a request discards the late response',async()=>{
  let finish;
  const ui=study(()=>new Promise(resolve=>{finish=resolve}));
  ui.close();
  finish(packet());
  await tick();
  assert.equal(ui.body.innerHTML,'');
  assert.equal(ui.body.removed,true);
});
test('a denied request renders no practice and never calls a guest fallback',async()=>{
  const calls=[];
  const ui=study(async action=>{calls.push(action);throw new Error('<denied>')});
  await tick();
  assert.deepEqual(calls,['personal_list']);
  assert.match(ui.body.innerHTML,/&lt;denied&gt;/);
  assert.doesNotMatch(ui.body.innerHTML,/data-ps="open"/);
  ui.close();
});
test('routing requires a dashboard enrollment and the course does not persist data',()=>{
  assert.match(file('learn.js'),/page==='personal'&&data\.personal/);
  for(const path of ['personal-study.js','admin-personal.js']){
    assert.doesNotMatch(file(path),/localStorage|sessionStorage|indexedDB|\.cookie\b/);
  }
  assert.match(file('admin-personal.js'),/admin:signout/);
});

test('appended concepts stay with their section and retain their submission IDs', async()=>{
  const p=packet();
  p.personal.balls=5;
  p.personal.total=3;
  p.questions.push({...p.questions[0],id:77,attempts:0,concept:'Added'});
  const ui=study(async()=>p);
  await tick();
  assert.match(ui.body.innerHTML,/data-id="77"/);
  assert.match(ui.body.innerHTML,/>02<\/span><strong>Added/);
  ui.click({ps:'continue'});
  assert.match(ui.body.innerHTML,/개념 02/);
  assert.match(ui.body.innerHTML,/공 5개/);
  ui.close();
});
