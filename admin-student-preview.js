// This frame contains no student API, database config or session. All
// identifiers, marks, assignments and play results live in this closure.
(() => {
 'use strict';
 if(parent===window)return;
 const floor=[0,600,1430,2490,3780,5300,7050,9030,11240,13680];
 const payouts=[1,2,3,5,10,5,3,2,1],limits=[34.5,41.5,46.5,47.5,52.5,53.5,58.5,65.5,100];
 const clamp=(a,b,v)=>Math.max(a,Math.min(b,Math.floor(Number(v)||0)));
 const now=()=>new Date().toISOString();
 const sequence=n=>Array.from({length:n},(_,i)=>i+1);
 const snap=data=>JSON.parse(JSON.stringify(data));
 const user=Object.freeze({id:'sim',name:'가상'});
 const scene={level:'plinko',jelly:'plinko',submit:'grading',review:'book/retry',scores:'scores',gifts:'gifts',max:'me',bookmarks:'literature/bookmarks',quick:'idiom',spelling:'spelling',pinball:'plinko',home:'home'};
 const ready=type=>parent.postMessage({type},'*');
 const drills=new Map(),answers=new Map(),historyRows=[],replays=new Map();
 let state,config,submitted,throws=0,mounted=false;
 const passage='하늘이 새벽빛을 한 줌 뿌리자\n잠이 깬 골목이 기지개를 켠다.';
 const quiz={number:1,sheet:['poem'],prompt:'미리보기 문항\n사람이 아닌 대상에 사람의 행동을 부여하고 있다.',options:['O','X'],answer:1,explanation:'해설',notes:['solution']};
 const packet=(picked)=>({questions:[picked?{...quiz,picked}:quiz],plates:{poem:{text:passage},solution:{text:'골목이 잠에서 깨어 기지개를 켠다는 표현에서 의인법을 확인할 수 있어요.'}}});
 const mark={id:'poem',number:1,prompt:quiz.prompt};
 const course={id:'poem',title:'문학개념어 · 1 · 비유와 상징',count:1,kind:'literature',remaining:0,revision:0,result:null};
 let picked=0;
 function promote(){
  if(state.level===1&&submitted<3)return;
  while(state.level<10&&state.xp>=floor[state.level]){
   state.gifts.unshift({level:++state.level,earned_at:now(),delivered_at:null});
  }
 }
 function growth(){
  const {xp,level,pinball_balls,pinball_state,gifts}=state;
  return {level,xp,thresholds:floor,pinball_balls,pinball_state,gifts,level2_homeworks:Math.min(3,submitted),level2_required:3};
 }
 function assignment(no,days){
  const date=new Date(Date.now()-days*86400000).toISOString();
  return {id:'hw'+no,set_code:'hw'+no,kind:'homework',class_id:'group',title:'국어 모의고사 '+no+'회',count:45,date};
 }
 function gradeRow(item,wrongCount,retry=false,stamp=now()){
  const numbers=retry?historyRows.find(r=>r.id===item.review.id).wrong:sequence(45);
  const wrong=numbers.filter((_,i)=>Math.floor((i+1)*wrongCount/numbers.length)>Math.floor(i*wrongCount/numbers.length));
  const total=numbers.length,correct=total-wrong.length,score=Math.round(100*correct/total);
  const row={id:'attempt'+(historyRows.length+1),set_code:item.id,title:item.title,submitted_at:stamp,
   total,correct,numbers,wrong,answers:numbers.map(x=>1+(x*3+Number(item.id.slice(2)))%5),asked:[],retry};
  historyRows.unshift(row);
  if(!retry){
   const other=[96,87,78,62],average=Math.round((score+other.reduce((a,b)=>a+b))/5*10)/10;
   item.result={score,total,correct,submitted_at:stamp,average,highest:Math.max(score,...other),participants:5,
    rank:1+other.filter(s=>s>score).length,tied:other.includes(score)};
  }
  item.review={id:row.id,correct,total,remaining:wrong.length,retry,submitted_at:stamp};
 }
 function setup(c){
  const mode=Object.hasOwn(scene,c.mode)?c.mode:'home';
  const level=clamp(1,10,c.level),xp=clamp(0,99999,c.xp),wrong=clamp(0,45,c.wrong);
  submitted=clamp(0,50,c.submitted);
  config={mode,wrong};
  state={level,xp,thresholds:floor,pinball_balls:clamp(0,200,c.balls),
   pinball_state:{hits:mode==='jelly'?[5,5,5]:[0,0,0],goals:[6,6,6],side:0},
   items:[],classes:[{id:'group',name:'미리보기 반'}],literature:[course],feedback:[],bookmarks:[],
   gifts:sequence(level-1).reverse().map(i=>({level:i+1,earned_at:now(),delivered_at:i+1<level?now():null}))};
  for(let i=1;i<=submitted;i++){
   const item=assignment(i,submitted-i+1);
   gradeRow(item,i===submitted?wrong:clamp(0,45,wrong+[3,-2,5,1][(submitted-i)%4]),false,item.date);
   state.items.unshift(item);
  }
  state.items.unshift(assignment(submitted+1,0));
  if(mode==='bookmarks'){
   picked=2;course.remaining=1;course.result={total:1,correct:0,score:0,submitted_at:now()};state.bookmarks.push(mark);
  }
  Object.assign(state,growth());
  const route=mode==='review'&&(!submitted||!wrong)?(submitted?'item/hw'+submitted:'book'):scene[mode];
  history.replaceState(null,'','#'+route);
 }
 // The simulator showcases +10 balls, then 3P ×5, then 10P ×10 via actual board
 // trajectories. The student RPC always draws its own pockets and paths.
 function choosePath(plans,side){
  if(config.mode==='jelly'&&throws<3){
   const matches=[];
   plans.forEach((row,slot)=>row.forEach((contacts,path)=>{
    if(path%2!==side)return;
    if(throws===0&&contacts.length===1&&contacts[0]===0 ||
       throws===1&&payouts[slot]===3&&contacts.length===1&&contacts[0]===1 ||
       throws===2&&slot===4&&contacts[0]===0&&contacts[1]===2)matches.push({slot,path});
   }));
   if(matches.length)return matches[Math.floor(Math.random()*matches.length)];
  }
  const t=Math.random()*100,slot=limits.findIndex(bound=>t<bound);
  return {slot,path:side+2*Math.floor(Math.random()*(plans[slot].length/2))};
 }
 function play(d){
  if(replays.has(d.request_id))return replays.get(d.request_id);
  if(!Number.isInteger(d.count)||d.count<1||d.count>10)throw Error('한 번에 공 10개까지 발사할 수 있어요.');
  if(state.pinball_balls<d.count)throw Error('보유한 공이 부족해요.');
  const slots=[],events=[],bank=state.pinball_state;
  let points=0;
  state.pinball_balls-=d.count;
  for(let i=0;i<d.count;i++){
   const {slot,path}=choosePath(PinballBoard.plans,bank.side);
   const hits=PinballBoard.plans[slot][path],awards=[],awardAt=[];
   bank.side=1-bank.side;throws++;
   let boost=1;
   for(const [index,id] of hits.entries()){
    if(++bank.hits[id]<bank.goals[id])continue;
    bank.hits[id]=0;awards.push(id);awardAt.push(index);
    if(id===0)state.pinball_balls+=10;
    else boost=Math.max(boost,id===1?5:10);
   }
   slots.push(slot);events.push({path,hits,awards,awardAt,boost});points+=payouts[slot]*boost;
  }
  state.xp+=points;promote();
  const result=snap({points,slots,events,growth:growth()});
  replays.set(d.request_id,result);
  return result;
 }
 function dispatch(action,d){
  switch(action){
   case 'dashboard':return state;
   case 'pinball_play':return play(d);
   case 'work_history':return {rows:historyRows.filter(r=>!d.code||d.code===r.set_code).slice(d.offset||0,(d.offset||0)+21)};
   case 'work_detail':return historyRows.find(row=>row.id===d.id);
   case 'quick_progress':return {items:Array.from(answers,([id,correct])=>({id,correct})).filter(row=>row.id.startsWith(d.kind+'-'))};
   case 'quick_answer':{
    const correct=drills.get(d.id)===d.pick;
    if(!answers.has(d.id))state.pinball_balls++;
    answers.set(d.id,correct);
    return {ok:true,correct,growth:growth()};
   }
   case 'lit_mark':state.bookmarks=d.saved?[mark]:[];return {bookmarks:state.bookmarks};
   case 'lit_open':return packet(picked);
   case 'lit_book_open':case 'lit_retry_open':return {...packet(),revision:course.revision};
   case 'lit_submit':
    if(!picked){
     picked=d.answers[0];course.remaining=+(picked!==quiz.answer);
     course.result={total:1,correct:1-course.remaining,score:100*(1-course.remaining),submitted_at:now()};
     state.pinball_balls++;
    }
    return state;
   case 'lit_book_submit':case 'lit_retry_submit':{
    const choice=d.pick||d.answers[0],correct=+(choice===quiz.answer);
    if(correct)course.remaining=0;
    course.revision++;
    if(action==='lit_retry_submit')return {...state,retry_result:{...packet(choice),correct,total:1}};
    const credited=!mark.reviewed_at;
    mark.reviewed_at=now();if(credited)state.pinball_balls++;
    return {...state,bookmark_result:{...packet(choice),credited}};
   }
   default:throw Error('이 화면은 미리보기에서 제공하지 않아요.');
  }
 }
 function grade(root,code,ask,mode,complete){
  if(ask){
   const r=historyRows.find(row=>row.id===code);
   root.innerHTML='<div class="narrow"><a class="link" href="#history">← 제출 기록</a><h1>질문하기</h1><section class="panel"><p>시뮬레이터에서는 질문이 전송되지 않아요.</p><textarea style="width:100%;margin:18px 0;padding:12px;font:inherit" rows="4" placeholder="질문을 입력하세요"></textarea><button type="button" class="btn full">질문 등록 체험</button></section></div>';
   root.querySelector('button').onclick=()=>{
    if(r&&!r.asked.includes(+mode))r.asked.push(+mode);
    complete(snap(state),r?'#record/'+r.id:'#history');
   };return;
  }
  const item=state.items.find(i=>i.id===code)||state.items.find(i=>!i.result);
  if(!item||item.result&&mode!=='retry'){
   root.innerHTML='<div class="narrow"><section class="panel"><h2>제출을 마쳤어요.</h2><a class="btn full" href="#history">제출 기록 보기</a></section></div>';return;
  }
  const retry=!!item.result,total=retry?item.review.remaining:45;
  const n=retry?0:config.wrong;
  root.innerHTML=`<div class="narrow"><a class="link" href="#book">← 과제 목록</a><h1>${retry?'오답 복습':'과제 제출'}</h1>
   <section class="panel"><span class="tag">가상 답안</span><h2 style="margin:14px 0">${item.title}</h2>
   <p>${total}문항 중 ${total-n}개 정답 · 오답 ${n}개</p>
   <p class="work-meta">${retry?'오답을 모두 맞힌 뒤의 화면을 확인해 보세요. 첫 점수는 그대로 유지돼요.':'설정한 오답 수에 맞춰 답안을 준비했어요. 실제 기록에는 남지 않아요.'}</p>
   <button class="btn full" type="button">${retry?'복습 완료하기':'과제 제출하기'}</button></section></div>`;
  root.querySelector('button').onclick=ev=>{
   ev.currentTarget.disabled=true;
   gradeRow(item,n,retry);
   if(!retry){
    submitted++;state.pinball_balls+=30;
    state.items.unshift(assignment(submitted+1,0));
    promote();Object.assign(state,growth());
   }
   complete(snap(state),'#item/'+item.id);
  };
 }
 window.StudentPreview=Object.freeze({grade,registerQuick:rows=>rows.forEach(q=>drills.set(q.id,q.key))});
 window.LearnAPI=Object.freeze({call:async(action,d={})=>snap(dispatch(action,d))});
 window.StudentSession=Object.freeze({
  mount({onChange}){
   if(mounted)return;mounted=true;
   function init(e){
    if(e.source!==parent||e.origin!==new URL(location.href).origin||e.data?.type!=='student-sim-start')return;
    window.removeEventListener('message',init);
    try{setup(e.data.config);onChange(user)}catch{ready('student-sim-error')}
   }
   window.addEventListener('message',init);ready('student-sim-ready');
  },
  logout(){location.hash='#home'}
 });
 window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))ready('student-sim-escape')});
})();
