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
  return !rules.some(r=>r.material===material && student.id!==r.student_id);
}
// Even shared catalog entries require a valid student session.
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
async function assignments(db,student,rules) {
  const codes=(await pages(()=>db.from('assignment_targets').select('set_code')
    .eq('student_name',student.name).order('set_code'))).map(t=>t.set_code);
  const sets=[];
  for(let i=0;i<codes.length;i+=40) {
    const part=codes.slice(i,i+40);
    const rows=result(await db.from('problem_sets').select(setFields).in('set_code',part));
    sets.push(...rows.filter(s=>visible(rules,student,s.material)));
  }
  sets.sort((a,b)=>(a.due_at||'z').localeCompare(b.due_at||'z') || b.created_at.localeCompare(a.created_at));
  if(!sets.length) return sets;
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
  const rules=await restrictions(db);
  return {
    id:student.id,name:student.name,materials:(student.materials||[]).filter(m=>visible(rules,student,m)),
    private_materials:rules.filter(r=>r.student_id===student.id).map(r=>r.material),
    assignments:await assignments(db,student,rules)
  };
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
    const student=await auth.identity(db,b.session_token);
    if(a==='catalog')return ok({items:await catalog(db,student)});
    if(a==='public_sets')return ok({sets:await publicSets(db,student)});
    if(a==='numbers') {
      if(![b.material,b.chapter,b.section].every(x=>typeof x==='string'&&x.length>0&&x.length<=300))fail(400,'문항을 확인해 주세요.');
      await auth.checkAccess(db,student,b.material,null);
      const items=result(await db.from('answer_bank_numbers').select('question_no,is_plus')
        .eq('material',b.material).eq('chapter',b.chapter).eq('section',b.section).order('question_no'));
      return ok({items});
    }
    if(a==='profile')return ok({profile:await profile(db,student)});
    fail(400,'알 수 없는 요청입니다.');
  }catch(err) {
    return err?.status && err.status<500?reply({error:err.message},err.status):reply({error:'요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.'},503);
  }
});
