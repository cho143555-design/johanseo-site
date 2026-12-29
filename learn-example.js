// Only the public tour loads this file. All examples are fictional and reset on reload.
(() => {
 'use strict';
 const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'});
 const start=Date.now();
 const date=offset=>clock.format(start+offset*86400000)+'T21:00:00+09:00';
 const thresholds=Array.from({length:10},(_,n)=>30*n*(n+1));
 const gifts=[{level:3,earned_at:date(-14)},{level:2,earned_at:date(-42),delivered_at:date(-40)}];
 let xp=330,level=3;
 function earn(points){
  xp+=points;
  while(xp>=thresholds[level])gifts.unshift({level:++level,earned_at:new Date().toISOString()});
 }

 const homework=[
  {number:1,prompt:'“도서관은 시험 기간에만 열람실을 밤 열 시까지 운영한다.” 이 문장으로 알 수 있는 것은?',
   options:['시험 기간에는 도서관 전체가 밤 열 시까지 문을 연다.','시험 기간에는 밤 열 시까지 열람실을 이용할 수 있다.','시험 기간이 아니면 열람실을 이용할 수 없다.'],
   answer:2,explanation:'밤 열 시까지 운영하는 곳은 ‘열람실’이에요. 도서관 전체로 범위를 넓히면 안 돼요. 또 ‘시험 기간에만’은 연장 운영에 붙은 조건이지, 평소에 열람실을 닫는다는 뜻은 아니에요.'},
  {number:2,prompt:'“시는 승객의 대기 시간을 줄이기 위해 버스 운행 대수를 늘렸다.” 이 문장에서 확인할 수 있는 것은?',
   options:['시가 버스 운행 대수를 늘린 목적','운행 대수를 늘린 뒤 실제로 줄어든 대기 시간','버스 운행 대수를 늘리기 전의 승객 수'],
   answer:1,explanation:'‘줄이기 위해’는 목적을 나타내요. 실제로 대기 시간이 얼마나 줄었는지 확인하려면 시행 전후의 자료가 더 필요해요.'}
 ];
 const practice={id:'practice',set_code:'practice',kind:'homework',class_id:'example',title:'독서 · 근거 찾기',
  count:homework.length,date:new Date(start).toISOString(),due_at:date(1)};
 function compare(score,peers){
  const all=[score,...peers];
  return {rank:1+peers.filter(x=>x>score).length,tied:peers.includes(score),participants:all.length,
   average:Math.round(all.reduce((a,b)=>a+b,0)/all.length*10)/10,highest:Math.max(...all)};
 }
 const history=[
  ['독서 · 내용 일치',90,[95,85,85,80,75,70,65]],
  ['문학 · 인물과 갈등',85,[95,90,85,80,70,70,60]],
  ['독서 · 정보의 관계',70,[90,85,80,75,65,60,55]],
  ['문학 · 시적 상황',75,[95,90,75,70,70,60,55]],
  ['독서 · 중심 내용',65,[90,85,80,75,70,65,60]]
 ].map(([title,score,peers],j)=>{
  const when=date(-7*(j+1));
  return {id:'week-'+(j+1),kind:'homework',class_id:'example',title,date:when,summary:true,count:20,
   result:{score,correct:score/5,total:20,submitted_at:when,...compare(score,peers)}};
 });
 const feedback=[
  {created_at:date(-6),body:'이번에는 답의 근거를 잘 찾았어요. 다음에는 선지의 ‘모두’, ‘항상’에 표시하고 지문에도 같은 조건이 있는지 확인해 봐요.'},
  {created_at:date(-13),body:'인물이 한 말 옆에 말한 사람의 이름을 적어 보세요. 두 사람의 입장을 뒤바꾼 선지를 걸러 내기 쉬워져요.'}
 ];

 function literature(id,topic,text,rows){
  const plates={passage:{text:'예시 지문\n\n'+text}};
  const questions=rows.map(([statement,answer,reason],j)=>{
   const number=j+1,key='note'+number;
   plates[key]={text:reason};
   return {number,prompt:number+'번\n'+statement,options:['O','X'],answer,explanation:'해설',sheet:['passage'],notes:[key]};
  });
  return {item:{id,kind:'literature',title:'문학개념어 · 예시 · '+topic,count:rows.length,remaining:0,revision:0},questions,plates};
 }
 const lessons=[
  literature('voice','화자, 청자, 대상','나는 소매로 버스 창을 닦는다.\n정류장에 서 있는 네 얼굴을\n조금만 더 오래 보려고.',[
   ['화자는 상대의 얼굴을 더 오래 보고 싶어 한다.',1,'첫 행의 ‘나’가 이 시에서 말하는 사람이에요. 창을 닦는 이유는 마지막 행의 ‘조금만 더 오래 보려고’에 드러나요.'],
   ['버스 창을 닦는 사람은 정류장에 서 있는 ‘너’이다.',2,'창을 닦는 사람은 ‘나’, 정류장에 서 있는 사람은 ‘너’예요. 두 사람의 행동을 바꿔 놓은 선지예요.']
  ]),
  literature('repetition','반복','저녁이 내린다.\n빈 마당에 저녁이 내린다.\n아버지의 낡은 구두 위에 저녁이 내린다.',[
   ['각 행의 첫 단어가 같다.',2,'각 행은 ‘저녁이’, ‘빈’, ‘아버지의’로 시작해요. 같은 말이 반복되더라도 그 위치까지 확인해야 해요.'],
   ['‘저녁이 내린다’가 각 행 끝에서 반복되어 운율을 만든다.',1,'세 행 모두 같은 말로 끝나요. 앞부분은 길어지지만 같은 끝맺음이 되풀이되면서 리듬이 생겨요.']
  ])
 ];
 const sets=[{item:practice,questions:homework},...lessons];
 const marks=new Map();
 const saved=()=>[...marks.values()].filter(m=>m.saved).reverse();
 function dashboard(){
  return {classes:[{id:'example',name:'국어 체험반'}],items:[practice,...history],feedback,
   literature:lessons.map(s=>s.item),bookmarks:saved(),xp,level,thresholds,gifts};
 }
 function check(ok){if(!ok)throw new Error('예시 문제를 다시 열어 주세요.')}
 function grade(rows,answers){
  check(Array.isArray(answers)&&answers.length===rows.length);
  return rows.map((q,j)=>{
   const picked=answers[j];
   check(Number.isInteger(picked)&&picked>0&&picked<=q.options.length);
   return {...q,picked};
  });
 }
 const wrong=q=>q.answer!==q.picked;
 const visible=({number,prompt,options,sheet})=>({number,prompt,options,sheet});
 async function call(action,{id,number,pick,answers,revision,saved:save}={}){
  if(action==='dashboard')return dashboard();
  const set=sets.find(s=>s.item.id===id);
  check(set);
  const {item,questions,plates}=set,lit=item.kind==='literature';
  if(action===(lit?'lit_open':'open'))return {questions:set.first||questions.map(visible),plates};
  if(action===(lit?'lit_submit':'submit')){
   if(set.first)return dashboard();
   set.first=grade(questions,answers);
   set.misses=set.first.filter(wrong);
   const total=questions.length,correct=total-set.misses.length,score=Math.round(100*correct/total);
   item.result={total,correct,score,submitted_at:new Date().toISOString()};
   if(lit)item.remaining=set.misses.length;
   else Object.assign(item.result,compare(score,[100,50,50,50,50,50,0]));
   earn(lit?total:30);
   return dashboard();
  }
  check(lit);
  if(action==='lit_retry_open'||action==='lit_retry_submit'){
   check(item.remaining);
   if(action==='lit_retry_open')return {questions:set.misses.map(visible),revision:item.revision,plates};
   check(revision===item.revision);
   const rows=grade(set.misses,answers);
   set.misses=rows.filter(wrong);
   item.remaining=set.misses.length;
   item.revision++;
   return {...dashboard(),retry_result:{questions:rows,total:rows.length,correct:rows.length-item.remaining,plates}};
  }
  const q=questions.find(q=>q.number===number),key=id+'/'+number;
  check(q);
  const mark=marks.get(key)||{id,number,prompt:q.prompt,reviews:0};
  if(action==='lit_mark'){
   check(typeof save==='boolean');
   mark.saved=save;
   marks.set(key,mark);
   return {bookmarks:saved()};
  }
  check(mark.saved&&set.first);
  if(action==='lit_book_open')return {questions:[visible(q)],revision:mark.reviews,plates};
  check(action==='lit_book_submit'&&revision===mark.reviews);
  const rows=grade([q],[pick]),now=new Date();
  const credited=!mark.reviewed_at||clock.format(new Date(mark.reviewed_at))!==clock.format(now);
  mark.reviewed_at=now.toISOString();
  mark.reviews++;
  if(credited)earn(1);
  if(q.answer===pick&&set.misses.some(m=>m.number===number)){
   set.misses=set.misses.filter(m=>m.number!==number);
   item.remaining=set.misses.length;
   item.revision++;
  }
  return {...dashboard(),bookmark_result:{questions:rows,plates,credited}};
 }
 window.StudentExample=Object.freeze({profile:{name:'예시'},call});
})();
