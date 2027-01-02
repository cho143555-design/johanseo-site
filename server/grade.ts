// verify_jwt must remain enabled. The project's anon key identifies the site,
// while the student session protects enrolled students' records.
import { createClient } from "npm:@supabase/supabase-js@2";
import "./reasoning-core.js";
import "./session.js";
const reasoningCore = globalThis.PpajakReasoningCore;
const auth = globalThis.StudentSessionServer;
const {fail,result} = auth;
const corsHeaders={
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Cache-Control":"no-store"
};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const validText=v=>typeof v==='string' && !!v.trim() && v.length<=300;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function cleanPartTimes(raw){
  if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
  const out=Object.create(null);
  let n=0;
  for(const [k,v] of Object.entries(raw)){
    if(n>=20)break;
    const key=k.trim().slice(0,30),min=Number(v);
    if(!key||!Number.isFinite(min)||min<=0||min>300)continue;
    out[key]=Math.round(min*10)/10;n++;
  }
  return n?out:null;
}
const timePairs=times=>Object.entries(times||{}).sort(([a],[b])=>a.localeCompare(b));
// Choosing the exact assigned pages in the book picker is still practice.
// Match only for notifying the teacher, never for credit, rank or retry state.
async function assignedTitle(db,row){
  const scope=row.study_scope;
  if(row.set_code && scope.intent==='assigned')return row.label;
  if(scope.intent!=='practice')return null;
  let query=db.from('problem_sets').select('set_code,title');
  if(scope.practice_code)query=query.eq('set_code',scope.practice_code);
  else{
    if(!scope.material||!scope.chapter)return null;
    query=query.eq('material',scope.material).eq('chapter',scope.chapter);
    if(scope.section)query=query.eq('section',scope.section);
    else if(scope.start_no!=null && scope.end_no!=null){
      query=query.is('section',null).eq('start_no',scope.start_no)
        .eq('question_count',scope.end_no-scope.start_no+1);
    }else return null;
  }
  const sets=result(await query);
  if(!sets.length)return null;
  const targets=result(await db.from('assignment_targets').select('set_code')
    .eq('student_name',row.student_name).in('set_code',sets.map(s=>s.set_code)));
  const mine=sets.filter(s=>targets.some(t=>t.set_code===s.set_code));
  if(!mine.length)return null;
  return mine.length===1?mine[0].title:row.label;
}

// Use only the verified account, assigned title and server-computed outcomes.
// Never serialize the submission, choices, key, notes, PINs or session data.
function homeworkAlert(row,assignedLabel){
  const {question_nos,parent_id}=row.study_scope;
  const wrong=new Set(row.wrong_questions);
  const skipped=row.answers.filter(a=>a===0).length;
  const summary=`✅ 정답 ${row.score}　❌ 오답 ${wrong.size-skipped}　⚪ 미응답 ${skipped}`;
  const cells=question_nos.map((n,i)=>{
    const mark=row.answers[i]===0?'⚪':wrong.has(n)?'❌':'✅';
    return String(n).padStart(2,'0')+mark;
  });
  // Up to 200 questions. Keep even long, nonsequential numbers readable on mobile.
  const width=Math.max(...question_nos.map(n=>String(n).length));
  const columns=width<=2?5:width<=4?4:width<=6?3:2;
  const lines=[];
  for(let i=0;i<cells.length;i+=columns)lines.push(cells.slice(i,i+columns).join('  '));
  const clean=value=>value.replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/g,' ').trim().replace(/@/g,'＠');
  const name=clean(row.student_name).replace(/[\\`*_~|<>\[\]()#]/g,'\\$&');
  const title=clean(parent_id?assignedLabel.replace(/ · 오답 재풀이$/,''):assignedLabel);
  const mode=row.study_scope.intent==='practice'
    ?(parent_id?'배정 범위 · 연습 재풀이':'배정 범위 · 개인 연습')
    :(parent_id?'오답 재풀이':'과제 제출');
  const heading=`**${name}** · ${mode} · **${row.score}/${row.total}**`;
  const url='https://johanseo.com/admin#subFilter';
  const description=summary+'\n\n'+lines.join('\n');
  // Keep the whole grid visible even when Discord link previews are disabled.
  const content=[heading,'`'+title.replace(/`/g,'ʼ')+'`',description,'<'+url+'>'].join('\n');
  if(content.length<=2000)return {content};
  return {
    content:heading,
    embeds:[{
      title:(title.length>256?[...title].slice(0,125).join('')+'…':title)||'과제 제출 기록',
      url,description,
      color:wrong.size?0x4273c4:0x26956f
    }]
  };
}

async function notifyDiscord(db,row){
  const url=Deno.env.get("DISCORD_WEBHOOK_URL");
  if(!url)return;
  try{
    let title=null;
    if(row){
      try{title=await assignedTitle(db,row);}
      catch{console.warn('Discord assignment lookup unavailable');}
    }
    const payload=title
      ?homeworkAlert(row,title)
      :{content:(row?"새 답안이 제출되었습니다.":"새 질문이 도착했습니다.")+"\nhttps://johanseo.com/admin"};
    const hook=new URL(url);
    hook.searchParams.set("wait","true");
    const signal=AbortSignal.timeout(4000);
    const body=JSON.stringify({...payload,allowed_mentions:{parse:[]}});
    const post=()=>fetch(hook,{method:"POST",headers:{"Content-Type":"application/json"},redirect:"error",signal,body});
    let reply=await post();
    // Only retry an explicit short rate limit. A timeout may already have delivered.
    if(reply.status===429){
      const seconds=Number(reply.headers.get('Retry-After'));
      if(seconds>0 && seconds<=2){
        await reply.body?.cancel();
        await new Promise(resolve=>setTimeout(resolve,Math.ceil(seconds*1000)));
        if(!signal.aborted)reply=await post();
      }
    }
    if(!reply.ok)console.warn("Discord notification declined",reply.status);
    else if(title)console.info("Discord homework notification accepted",reply.status);
    if(!reply.bodyUsed)await reply.body?.cancel();
    return reply.ok;
  }catch{ console.warn("Discord notification unavailable"); }
}

async function fetchKeys(db,scope){
  let q=db.from("answer_bank").select("question_no,correct_answer,is_plus")
    .eq("material",scope.material).eq("chapter",scope.chapter);
  q=scope.section?q.eq("section",scope.section):q.is("section",null);
  if(scope.start_no!=null)q=q.gte("question_no",scope.start_no).lte("question_no",scope.end_no);
  const data=result(await q.order("question_no",{ascending:true}));
  if(!data.length)fail(404,"해당 범위의 정답이 등록되어 있지 않습니다.");
  if(scope.start_no!=null){
    const found=new Set(data.map(r=>r.question_no)),missing=[];
    for(let n=scope.start_no;n<=scope.end_no;n++)if(!found.has(n))missing.push(n);
    if(missing.length)fail(404,"정답이 등록되지 않은 문항: "+missing.join(", ")+"번");
  }
  return data.map(r=>({no:r.question_no,answer:r.correct_answer,plus:r.is_plus}));
}

// Selecting a book is always practice. Only a specifically opened
// assigned set may affect class standings or earn homework credit.
async function exercise(db,body,student){
  const scope={material:null,chapter:null,section:null,start_no:null,end_no:null,set_code:null};
  let label,keys,assignment=null;
  if(body.practice!==undefined && typeof body.practice!=='boolean')fail(400,'제출 유형을 확인해 주세요.');
  if(body.practice===false && !body.set_code)fail(400,'배정 과제를 목록에서 열어 주세요.');
  if(body.set_code){
    if(!validText(body.set_code))fail(400,"과제 코드를 확인해 주세요.");
    const set=result(await db.from('problem_sets')
      .select('set_code,title,material,chapter,section,start_no,question_count,choice_count')
      .eq('set_code',body.set_code).maybeSingle());
    if(!set)fail(404,"과제를 찾을 수 없습니다.");
    await auth.checkAccess(db,student,set.material,set.set_code);
    const assigned=result(await db.from('assignment_targets').select('set_code').eq('set_code',set.set_code)
      .eq('student_name',student.name)).length>0;
    if(body.practice===false&&!assigned)fail(409,'배정 상태가 바뀌었어요. 과제 목록을 다시 확인해 주세요.');
    assignment=set;
    // Retain the private source inside the scope for validation of a retry.
    // Official identity is exclusively submissions.set_code.
    if(body.practice===true||!assigned)scope.practice_code=set.set_code;
    label=set.title;
    Object.assign(scope,{material:set.material||null,chapter:set.chapter||null,section:set.section||null,set_code:scope.practice_code?null:set.set_code});
    if(set.section)keys=await fetchKeys(db,scope);
    else if(set.chapter && set.start_no){
      scope.start_no=set.start_no;
      scope.end_no=set.start_no+set.question_count-1;
      keys=await fetchKeys(db,scope);
    }else{
      const rows=result(await db.from("answer_keys").select("question_no,correct_answer")
        .eq("set_code",set.set_code).order("question_no",{ascending:true}));
      if(!rows.length)fail(404,"과제의 정답이 아직 등록되지 않았습니다.");
      keys=rows.map(r=>({no:r.question_no,answer:r.correct_answer,plus:false}));
    }
    if(set.question_count!=null && keys.length!==set.question_count)fail(409,'과제의 문항 수가 변경되었습니다. 선생님께 확인해 주세요.');
  }else{
    const {material,chapter,section}=body;
    if(!validText(material)||!validText(chapter))fail(400,"교재와 단원을 확인해 주세요.");
    Object.assign(scope,{material,chapter});
    if(section){
      if(!validText(section))fail(400,"세트를 확인해 주세요.");
      scope.section=section;
      label=[material,chapter,section].join(' ');
    }else{
      const start=Number(body.start_no),end=Number(body.end_no);
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<1||end<start||end>2147483647||end-start>=200)
        fail(400,"교재/단원/범위를 확인해 주세요.");
      scope.start_no=start;scope.end_no=end;
      const p3=n=>String(n).padStart(3,"0");
      label=material+" "+chapter+" "+p3(start)+"~"+p3(end);
    }
    await auth.checkAccess(db,student,material,null);
    keys=await fetchKeys(db,scope);

  }
  if(new Set(keys.map(k=>k.no)).size!==keys.length)fail(409,'중복된 문항이 있습니다. 선생님께 확인해 주세요.');
  return {scope,label,keys,choice_count:assignment?.choice_count===4?4:5};
}

const receipt=row=>json({
  score:row.score,total:row.total,wrong_questions:row.wrong_questions,
  plus_no:row.study_scope?.plus_no??null,submission_id:row.id,
  set_code:row.set_code||null,practice:!row.set_code,reasoning_saved:!!row.reasoning
});
const sameOwner=(a,b)=>a.student_name===b.student_name && (a.student_id??null)===b.student_id;
async function findDuplicate(db,row,clean){
  const fields='id,student_name,student_id,request_id,answers,part_times,score,total,wrong_questions,reasoning,study_scope,set_code';
  const by=field=>db.from('submissions').select(fields).eq(field,row.request_id).maybeSingle();
  let prior=result(await by('request_id'));
  // Reasoning-only clients predate the general request_id column.
  if(!prior&&clean)prior=result(await by('reasoning_request_id'));
  if(!prior)return null;
  const past=prior.study_scope||prior.reasoning,now=row.study_scope;
  if(!sameOwner(prior,row)||!past||!reasoningCore.sameScope(past,now)||
    (past.practice_code??null)!==(now.practice_code??null)||!same(prior.answers,row.answers)||!same(timePairs(prior.part_times),timePairs(row.part_times))||
    (prior.study_scope&&(!same(past.question_nos,now.question_nos)||past.parent_id!==now.parent_id))||
    (clean?!reasoningCore.sameRequest(prior,clean,now,row.answers,row.student_name):!!prior.reasoning))
    fail(409,"제출 식별자가 다른 답안에 사용되었습니다. 다시 제출해 주세요.");
  return receipt(prior.study_scope?prior:{...prior,study_scope:now});
}

async function retryParent(db,row){
  const scope=row.study_scope;
  const parent=result(await db.from('submissions')
    .select('id,student_id,student_name,set_code,wrong_questions,study_scope,reasoning')
    .eq('id',scope.parent_id).maybeSingle());
  if(!parent||!sameOwner(parent,row))fail(400,'이전 제출 기록을 찾지 못했습니다.');
  const past=parent.study_scope||parent.reasoning;
  // Earlier registered assignments may not have study_scope yet.
  if(past?(!reasoningCore.sameScope(past,scope)||(past.practice_code??null)!==(scope.practice_code??null)):(!row.set_code||parent.set_code!==row.set_code))
    fail(400,'이전 제출과 같은 과제로 다시 풀어 주세요.');
  if(!same(parent.wrong_questions,scope.question_nos))fail(400,'바로 전 제출에서 틀린 문항만 다시 풀어 주세요.');
  return parent;
}

Deno.serve(async req=>{
  if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeaders});
  if(req.method!=="POST")return json({error:"POST 요청만 지원합니다."},405);
  try{
    let body;
    try{body=await req.json();}catch{fail(400,'요청 내용을 확인해 주세요.');}
    if(!body||typeof body!=='object')fail(400,'요청 내용을 확인해 주세요.');
    const db=createClient(Deno.env.get("SUPABASE_URL"),Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),{auth:{persistSession:false,autoRefreshToken:false}});
    const student=await auth.identity(db,body.session_token);
    const {id:student_id,name:student_name}=student;
    // Reject a stale form submitted after switching accounts.
    if(typeof body.student_name!=='string'||body.student_name.trim()!==student_name)
      fail(401,'로그인한 학생을 확인해 주세요.');
    if(body.type==="question"){
      const question=typeof body.question==='string'?body.question.trim():'';
      if(!question||question.length>1000)fail(400,'질문을 1000자 이내로 입력해 주세요.');
      let label=typeof body.label==='string'?body.label.slice(0,200):null;
      // Old clients attach a receipt even to a general question. Do not bind it.
      const question_no=body.question_no??null,submission_id=question_no===null?null:(body.submission_id??null);
      if(submission_id!==null||question_no!==null){
        if(!uuid.test(submission_id)||!Number.isSafeInteger(question_no)||question_no<1)
          fail(400,'질문할 제출 기록과 문항 번호를 확인해 주세요.');
        const sub=result(await db.from('submissions')
          .select('id,label,answers,study_scope,reasoning,created_at,set_code')
          .eq('student_id',student_id).eq('id',submission_id).maybeSingle());
        const numbers=sub?.study_scope?.question_nos||sub?.reasoning?.items?.map(q=>q.n);
        const index=Array.isArray(numbers)?numbers.indexOf(question_no):-1;
        if(!sub||index<0||!Number.isInteger(sub.answers?.[index]))fail(400,'질문할 제출 기록을 확인해 주세요.');
        const time=sub.created_at?new Date(Date.parse(sub.created_at)+9*3600000).toISOString().slice(0,16).replace('T',' '):'';
        label=[String(sub.label||'채점 기록').slice(0,115),sub.set_code?'과제':'개인 연습',
          time,question_no+'번',sub.answers[index]===0?'미응답':'내 답 '+sub.answers[index]+'번'].filter(Boolean).join(' · ');
      }
      result(await db.from("questions").insert({student_id,student_name,label,question,submission_id,question_no}));
      await notifyDiscord(db,null);
      return json({ok:true});
    }
    const answers=body.answers;
    if(!Array.isArray(answers)||!answers.length)fail(400,"이름과 답안이 필요합니다.");
    let {scope,label,keys,choice_count}=await exercise(db,body,student);
    // A zero preserves an unanswered question's position, including in a retry.
    if(answers.some(a=>!Number.isInteger(a)||a<0||a>choice_count))fail(400,"답은 1~"+choice_count+" 중에서 선택해 주세요.");
    if(!answers.some(a=>a>0))fail(400,"한 문항 이상 답을 선택해 주세요.");
    const retry=Array.isArray(body.retry_questions)&&body.retry_questions.length>0;
    if(retry){
      const requested=new Set(body.retry_questions);
      keys=keys.filter(k=>requested.has(k.no));
      if(!same(keys.map(k=>k.no),body.retry_questions))fail(400,"재풀이 문항 번호가 올바르지 않습니다.");
      label+=" · 오답 재풀이";
    }
    if(answers.length!==keys.length)fail(400,"답안 개수와 문항 수가 다릅니다.");
    const clean=reasoningCore.isTarget(scope.material)?reasoningCore.input(body.reasoning,keys,retry,answers):null;
    const request_id=body.request_id??clean?.request_id??crypto.randomUUID();
    if(typeof request_id!=='string'||!uuid.test(request_id)||(clean&&request_id!==clean.request_id))
      fail(400,'제출 정보를 확인해 주세요.');
    const parent_id=body.parent_id??clean?.parent_id??null;
    if(retry?(typeof parent_id!=='string'||!uuid.test(parent_id)||(clean&&parent_id!==clean.parent_id)):parent_id!==null)
      fail(400,'이전 채점 결과에서 오답 재풀이를 시작해 주세요.');
    const id=crypto.randomUUID();
    const study_scope={...scope,intent:scope.set_code?'assigned':'practice',question_nos:keys.map(k=>k.no),choice_count,plus_no:keys.find(k=>k.plus)?.no??null,parent_id};
    const row={id,student_id,student_name,set_code:scope.set_code,request_id,study_scope,label,answers,
      part_times:cleanPartTimes(body.part_times),score:0,total:keys.length,wrong_questions:[],wrong_detail:[]};
    const duplicate=await findDuplicate(db,row,clean);
    if(duplicate)return duplicate;
    const parent=retry?await retryParent(db,row):null;
    if(clean){
      row.reasoning=reasoningCore.record(clean,scope,keys,answers,parent,student_name,id);
      row.reasoning_request_id=clean.request_id;
    }
    keys.forEach((k,i)=>{
      if(answers[i]!==0&&answers[i]===k.answer)row.score++;
      else{row.wrong_questions.push(k.no);row.wrong_detail.push({n:k.no,p:answers[i],a:k.answer});}
    });
    const {error}=await db.from("submissions").insert(row);
    if(error){
      // Only the unique-index winner is allowed to send a notification.
      if(error.code==="23505"){
        const prior=await findDuplicate(db,row,clean);
        if(prior)return prior;
      }
      if(error.code==='P0001')fail(409,'이미 제출했거나 배정 상태가 바뀌었어요. 과제 목록에서 최근 결과를 확인해 주세요.');
      throw error;
    }
    await notifyDiscord(db,row);
    return receipt(row);
  }catch(err){
    return err?.status>=400&&err.status<500?json({error:err.message},err.status):
      json({error:"처리하지 못했습니다. 같은 답안으로 다시 시도해 주세요."},err?.status===503?503:500);
  }
});
