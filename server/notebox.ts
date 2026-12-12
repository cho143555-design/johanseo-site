// Browser requests use the project's anonymous key plus a separate verified student session.
import { createClient } from "npm:@supabase/supabase-js@2";
import "./session.js";

const auth=globalThis.StudentSessionServer;
const {result,fail}=auth;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{
  status,headers:{...cors,"Content-Type":"application/json; charset=utf-8"}
});
const ok=(props={})=>reply({ok:true,...props});
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
function memo(value) {
  if(typeof value!=='string' || value.length>500)fail(400,'메모는 500자 이내로 적어 주세요.');
  return value.trim();
}
const setFields='set_code,title,material,chapter,section,start_no,question_count,choice_count,created_at,due_at';
async function pages(factory) {
  const out=[];
  for(let start=0;;start+=500) {
    const batch=result(await factory().range(start,start+499));
    out.push(...batch);
    if(batch.length<500) return out;
  }
}
async function restrictions(db) {
  return pages(()=>db.from('student_material_access').select('material,student_id').order('material'));
}
function visible(rules,student,material) {
  return !rules.some(r=>r.material===material && (!student || student.id!==r.student_id));
}
// Anonymous readers get ordinary catalog entries only. No unverified caller gets a list of names.
async function catalog(db,student) {
  const [rules,items]=await Promise.all([restrictions(db),pages(()=>db.from('answer_bank_index').select('*')
    .order('material').order('chapter').order('section'))]);
  return items.filter(i=>visible(rules,student,i.material));
}
async function publicSets(db,student) {
  const [rules,assigned,sets]=await Promise.all([restrictions(db),
    pages(()=>db.from('assignment_targets').select('set_code').order('id')),
    pages(()=>db.from('problem_sets').select(setFields).order('created_at',{ascending:false}).order('set_code'))]);
  const hidden=new Set(assigned.map(r=>r.set_code));
  return sets.filter(s=>!hidden.has(s.set_code)&&visible(rules,student,s.material));
}
async function assignments(db,student,rules,personal=true) {
  const codes=(await pages(()=>db.from('assignment_targets').select('set_code')
    .eq('student_name',student.name).order('set_code'))).map(t=>t.set_code);
  const sets=[];
  for(let i=0;i<codes.length;i+=40) {
    const part=codes.slice(i,i+40);
    const rows=result(await db.from('problem_sets').select(setFields).in('set_code',part));
    sets.push(...rows.filter(s=>visible(rules,personal?student:null,s.material)));
  }
  sets.sort((a,b)=>(a.due_at||'z').localeCompare(b.due_at||'z') || b.created_at.localeCompare(a.created_at));
  if(!personal || !sets.length) return sets;
  const records=await pages(()=>db.from('submissions').select('id,set_code,score,total,wrong_questions,created_at,reasoning')
    .eq('student_id',student.id).not('set_code','is',null).order('created_at',{ascending:false}).order('id'));
  const byCode=new Map();
  for(const row of records)if(!byCode.has(row.set_code))byCode.set(row.set_code,row);
  return sets.map(set=>{
    const last=byCode.get(set.set_code);
    const status=!last?'pending':last.score<last.total?'retry':'submitted';
    const retry_parent=status==='retry'&&Array.isArray(last.wrong_questions)&&last.wrong_questions.length
      ?{submission_id:last.id,wrong_questions:last.wrong_questions,items:last.reasoning?.items||[]}
      :null;
    return {...set,status,submitted_at:last?.created_at||null,remaining:last?.wrong_questions?.length??null,retry_parent};
  }).sort((a,b)=>['pending','retry','submitted'].indexOf(a.status)-['pending','retry','submitted'].indexOf(b.status));
}
async function profile(db,student) {
  const [rules,notes]=await Promise.all([restrictions(db),db.from('review_notes')
    .select('id',{count:'exact',head:true}).eq('student_id',student.id).eq('resolved',false)]);
  result(notes);
  return {
    id:student.id,name:student.name,materials:(student.materials||[]).filter(m=>visible(rules,student,m)),
    private_materials:rules.filter(r=>r.student_id===student.id).map(r=>r.material),
    assignments:await assignments(db,student,rules),
    notes_count:notes.count||0
  };
}
function buildNote(student,submission,body) {
  // Only prior server-graded details supply a saved answer. Never trust client-provided correctness.
  const scope=submission?.study_scope;
  const n=body.question_no;
  if(!Number.isInteger(n)||n<=0||!scope||!Array.isArray(scope.question_nos))
    fail(400,'문제를 다시 채점한 뒤 담아 주세요.');
  const i=scope.question_nos.indexOf(n);
  const picked=submission.answers?.[i];
  const wrongs=submission.wrong_questions;
  if(i<0||!Number.isInteger(picked)||!Array.isArray(wrongs))fail(400,'이번 채점 결과에서 문항을 골라 주세요.');
  const correct=!wrongs.includes(n);
  const detail=submission.wrong_detail?.find(w=>w.n===n);
  if(!correct&&(!Number.isInteger(detail?.a)||detail.p!==picked))fail(409,'저장된 답을 확인하지 못했습니다. 다시 채점해 주세요.');
  const reason=submission.reasoning?.items?.find(r=>r.n===n);
  const chapter=scope.chapter||scope.set_code||submission.set_code||'';
  if(!scope.material && !chapter) fail(400,'저장할 과제를 확인해 주세요.');
  return {
    student_id:student.id,student_name:student.name,submission_id:submission.id,
    material:scope.material||'(과제)',chapter,section:scope.section||'',
    source_label:submission.label||[scope.material,chapter,scope.section].filter(Boolean).join(' '),
    question_no:n,was_correct:correct,correct_answer:correct?picked:detail.a,picked_answer:picked,
    note:memo(body.note??''),choice_count:scope.choice_count===4?4:5,is_plus:scope.plus_no===n,
    reasoning:reason?.first_reason||reason?.reason||null
  };
}

// The table's unique key arbitrates concurrent first saves. A repeat save can
// refresh grading details and reopen a note, but must never replace a memo.
async function saveReview(db,row) {
  const updated_at=new Date().toISOString();
  const inserted=await db.from('review_notes').insert({...row,updated_at,resolved:false})
    .select('id').single();
  if(inserted.error?.code!=='23505')return result(inserted).id;

  const scoped=q=>q.eq('student_id',row.student_id).eq('student_name',row.student_name)
    .eq('material',row.material).eq('chapter',row.chapter).eq('section',row.section)
    .eq('question_no',row.question_no);
  const old=result(await scoped(db.from('review_notes').select('id,note,updated_at')).maybeSingle());
  const changed='보관함 내용이 변경되었습니다. 목록을 다시 확인해 주세요.';
  if(!old)fail(409,changed);
  if(old.note && row.note && old.note!==row.note)
    fail(409,'이미 메모가 있는 문항입니다. 보관함에서 메모를 수정해 주세요.');

  const {source_label,submission_id,was_correct,correct_answer,picked_answer,choice_count,is_plus}=row;
  const fillMemo=!old.note && !!row.note;
  const patch={source_label,submission_id,was_correct,correct_answer,picked_answer,choice_count,is_plus,
    updated_at,resolved:false,
    ...(row.reasoning==null?{}:{reasoning:row.reasoning}),
    ...(fillMemo?{note:row.note}:{})};
  let update=scoped(db.from('review_notes').update(patch)).eq('id',old.id);
  if(old.updated_at!=null)update=update.eq('updated_at',old.updated_at);
  // Only an empty value may be filled. Never include private memo text in a URL.
  if(fillMemo)update=old.note==null?update.is('note',null):update.eq('note','');
  const saved=result(await update.select('id').maybeSingle());
  if(!saved)fail(409,changed);
  return saved.id;
}

Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(req.method!=='POST')return reply({error:'POST 요청만 지원합니다.'},405);
  try{
    let b;
    try { b=await req.json(); } catch { fail(400,'요청 내용을 확인해 주세요.'); }
    if(!b||typeof b!=='object')fail(400,'요청 내용을 확인해 주세요.');
    const db=createClient(Deno.env.get('SUPABASE_URL'),Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false,autoRefreshToken:false}});
    const a=b.action;
    if(a==='login') {
      const exchange=await auth.login(db,b);
      const who=await auth.identity(db,exchange.session_token);
      return ok({...exchange,profile:await profile(db,who)});
    }
    if(a==='logout') {await auth.logout(db,b.session_token);return ok();}
    if(a==='guest_sets') {
      const name=typeof b.student_name==='string'?b.student_name.trim():'';
      if(!name||name.length>40)return ok({sets:[]});
      const possible=result(await db.from('students').select('id,name').eq('name',name)
        .is('archived_at',null).or('pin.is.null,pin.eq.""').maybeSingle());
      return ok({sets:possible?await assignments(db,possible,await restrictions(db),false):[]});
    }
    const student=b.session_token?await auth.identity(db,b.session_token):null;
    if(a==='catalog')return ok({items:await catalog(db,student)});
    if(a==='public_sets')return ok({sets:await publicSets(db,student)});
    if(a==='numbers') {
      if(![b.material,b.chapter,b.section].every(x=>typeof x==='string'&&x.length>0&&x.length<=300))fail(400,'문항을 확인해 주세요.');
      await auth.checkAccess(db,student,!!student,b.material,null);
      const items=result(await db.from('answer_bank_numbers').select('question_no,is_plus')
        .eq('material',b.material).eq('chapter',b.chapter).eq('section',b.section).order('question_no'));
      return ok({items});
    }
    if(!student)fail(401,'이름과 확인번호로 로그인해 주세요.');
    if(a==='profile')return ok({profile:await profile(db,student)});
    if(a==='list'){
      const notes=await pages(()=>db.from('review_notes').select(
        'id,source_label,material,chapter,section,question_no,correct_answer,picked_answer,was_correct,note,resolved,created_at,updated_at,submission_id,choice_count,is_plus,reasoning'
      ).eq('student_id',student.id).order('resolved').order('created_at',{ascending:false}).order('id'));
      return ok({notes});
    }
    if(a==='save'){
      if(!uuid.test(b.submission_id||''))fail(400,'지금 채점한 결과에서 문항을 골라 주세요.');
      const submission=result(await db.from('submissions').select(
        'id,label,set_code,study_scope,answers,wrong_questions,wrong_detail,reasoning'
      ).eq('id',b.submission_id).eq('student_id',student.id).maybeSingle());
      if(!submission)fail(404,'해당 채점 기록을 찾지 못했습니다.');
      const row=buildNote(student,submission,b);
      const id=await saveReview(db,row);
      return ok({id});
    }
    if(a==='update'||a==='remove'){
      if(!uuid.test(b.id||''))fail(400,'문항을 확인해 주세요.');
      const patch={updated_at:new Date().toISOString()};
      if(a==='update') {
        if(b.note!==undefined)patch.note=memo(b.note);
        if(typeof b.resolved==='boolean')patch.resolved=b.resolved;
        if(Object.keys(patch).length===1)fail(400,'바꿀 내용을 확인해 주세요.');
      }
      const query=a==='update'?db.from('review_notes').update(patch):db.from('review_notes').delete();
      const changed=result(await query.eq('id',b.id).eq('student_id',student.id).select('id').maybeSingle());
      if(!changed)fail(404,'문항을 찾지 못했습니다. 목록을 다시 열어 주세요.');
      return ok();
    }
    fail(400,'알 수 없는 요청입니다.');
  }catch(err) {
    return err?.status && err.status<500?reply({error:err.message},err.status):reply({error:'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'},503);
  }
});
