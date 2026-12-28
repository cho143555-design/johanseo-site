-- Apply after class-assign.sql. The old shop ledger is retained as history.
-- No class membership is required for literature practice. Its results are
-- private and do not enter learning.feed or the class leaderboard.
create function learning.valid_literature_questions(qs jsonb)
returns boolean language plpgsql immutable set search_path='' as $fn$
declare q jsonb;
begin
 if jsonb_typeof(qs) is distinct from 'array' or jsonb_array_length(qs) not between 1 and 45
   then return false; end if;
 for q in select value from jsonb_array_elements(qs) loop
   if jsonb_typeof(q->'prompt') is distinct from 'string' or length(btrim(q->>'prompt')) not between 1 and 2000
    or jsonb_typeof(q->'explanation') is distinct from 'string' or length(btrim(q->>'explanation')) not between 1 and 2000
    or jsonb_typeof(q->'options') is distinct from 'array' or jsonb_array_length(q->'options') not between 2 and 5
    or jsonb_typeof(q->'answer') is distinct from 'number' or q->>'answer' !~ '^[1-5]$'
    or (q->>'answer')::int>jsonb_array_length(q->'options')
    or exists(select 1 from jsonb_array_elements(q->'options') e
              where jsonb_typeof(e)<>'string' or length(btrim(e#>>'{}')) not between 1 and 500)
    then return false; end if;
 end loop;
 return true;
end;
$fn$;
revoke all on function learning.valid_literature_questions(jsonb) from public,anon,authenticated;

create table learning.literature_sets (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(btrim(title)) between 1 and 120),
 sort_order integer not null,
 questions jsonb not null check (learning.valid_literature_questions(questions)),
 active boolean not null default true
);
create table learning.literature_attempts (
 set_id uuid not null references learning.literature_sets,
 student_id uuid not null references public.students on delete cascade,
 answers jsonb not null check (jsonb_typeof(answers)='array'),
 correct integer not null,
 total integer not null check (total between 1 and 45 and correct between 0 and total
   and total=jsonb_array_length(answers)),
 submitted_at timestamptz not null default clock_timestamp(),
 primary key (student_id,set_id)
);
create index literature_by_set on learning.literature_attempts(set_id);
create table learning.level_gifts (
 student_id uuid not null references public.students on delete cascade,
 level integer not null check (level between 2 and 10),
 earned_at timestamptz not null,
 delivered_at timestamptz,
 primary key (student_id,level)
);
alter table learning.literature_sets enable row level security;
alter table learning.literature_attempts enable row level security;
alter table learning.level_gifts enable row level security;
revoke all on learning.literature_sets,learning.literature_attempts,learning.level_gifts from public,anon,authenticated;

-- Preserve the previous provisional values. Existing awards keep their recorded
-- value if the point schedule changes. Never accept XP or a level from a client.
alter table learning.credits add column points integer not null default 1 check (points>0);
create function learning.level_thresholds() returns integer[]
 language sql immutable set search_path='' as $fn$
 select array(select n*5 from generate_series(0,9) n order by n);
$fn$;
revoke all on function learning.level_thresholds() from public,anon,authenticated;

-- Reconcile on both dashboards so that an offline mark or homework submission
-- counts even if the teacher checks gifts before the student's next sign-in.
-- A null owner is reserved for the internal teacher dashboard.
create function learning.sync_growth(who uuid)
 returns void language plpgsql set search_path='' as $fn$
begin
 if who is not null then
   perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 end if;
 insert into learning.credits(student_id,source,earned_at)
 select x.sid,x.source,x.earned_at from (
   select h.sid,'homework/'||h.id as source,h.submitted_at as earned_at from learning.hw_rows(who) h
   where (who is null or h.sid=who) and h.submitted_at is not null
    and not exists(select 1 from learning.guest_windows w where w.student_id=h.sid
      and h.submitted_at>=w.started and (w.ended is null or h.submitted_at<w.ended))
   union all
   select a.student_id,t.kind||'/'||t.id,a.submitted_at
   from learning.attempts a join learning.activities t on t.id=a.activity_id
   where who is null or a.student_id=who
   union all
   select a.student_id,'literature/'||a.set_id,a.submitted_at
   from learning.literature_attempts a where who is null or a.student_id=who
 ) x join public.students s on s.id=x.sid and s.archived_at is null and nullif(s.pin,'') is not null
 order by x.sid,x.source on conflict (student_id,source) do nothing;

 -- The credit crossing a threshold determines when the level was earned.
 -- The unique key keeps retries, reviews and teacher corrections idempotent.
 with ledger as (
   select c.student_id,c.points,c.earned_at,
     sum(c.points) over (partition by c.student_id order by c.earned_at,c.source) as cumulative
   from learning.credits c join public.students s on s.id=c.student_id and s.archived_at is null
   where who is null or c.student_id=who
 )
 insert into learning.level_gifts(student_id,level,earned_at)
 select c.student_id,l.lvl,c.earned_at from ledger c
 join unnest(learning.level_thresholds()) with ordinality l(minimum,lvl)
   on l.lvl>1 and c.cumulative>=l.minimum and c.cumulative-c.points<l.minimum
 order by c.student_id,l.lvl on conflict (student_id,level) do nothing;
end;
$fn$;
revoke all on function learning.sync_growth(uuid) from public,anon,authenticated;

create function learning.progress(who uuid)
 returns jsonb language sql stable set search_path='' as $fn$
 select jsonb_build_object(
   'xp',coalesce((select sum(points) from learning.credits where student_id=who),0),
   'level',coalesce((select max(level) from learning.level_gifts where student_id=who),1));
$fn$;
revoke all on function learning.progress(uuid) from public,anon,authenticated;

create or replace function learning.dashboard(who uuid) returns jsonb language plpgsql set search_path='' as $fn$
begin
 if who is null then raise exception '학생 로그인이 필요해요.';end if;
 perform learning.sync_growth(who);
 return learning.progress(who)||jsonb_build_object(
  'thresholds',learning.level_thresholds(),
  'items',learning.feed(who),
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name)
    from learning.classes c join learning.members m on c.id=m.class_id where student_id=who),'[]'),
  'feedback',coalesce((select jsonb_agg(to_jsonb(f) order by created_at desc) from
    (select id,body,created_at from learning.feedback where student_id=who order by created_at desc limit 10) f),'[]'),
  'literature',coalesce((select jsonb_agg(jsonb_build_object(
     'id',t.id,'kind','literature','title',t.title,'count',jsonb_array_length(t.questions),
     'result',case when a.student_id is not null then jsonb_build_object(
       'score',round(100.0*a.correct/a.total),'correct',a.correct,'total',a.total,'submitted_at',a.submitted_at) end)
     order by t.sort_order,t.id)
    from learning.literature_sets t left join learning.literature_attempts a on a.set_id=t.id and a.student_id=who
    where t.active or a.student_id is not null),'[]'),
  'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
     order by level desc) from learning.level_gifts where student_id=who),'[]'),
  -- Keep stale clients from showing any purchasable items during rollout.
  'balance',0,'prizes','[]'::jsonb,'claims','[]'::jsonb);
end;
$fn$;
revoke all on function learning.dashboard(uuid) from public,anon,authenticated;

create or replace function learning.student(p_token text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare who uuid; aid uuid; qs jsonb; previous jsonb; available boolean; lit boolean;
 n int; marks int; outq jsonb;
begin
 if p_token ~ '^[a-f0-9]{128}$' then
  select s.id into who from public.student_sessions z join public.students s on s.id=z.student_id
  where z.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
   and z.expires_at>clock_timestamp() and s.archived_at is null and nullif(s.pin,'') is not null;
 end if;
 if who is null then raise sqlstate 'PT401' using message='로그인이 만료됐어요. 다시 로그인해 주세요.'; end if;
 if p_action='dashboard' then return learning.dashboard(who); end if;
 if p_action is null or p_action not in ('open','submit','lit_open','lit_submit') then
   raise exception '지원하지 않는 요청이에요.'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000 then
   raise exception '요청 내용을 확인해 주세요.'; end if;
 aid:=(p_data->>'id')::uuid;
 lit:=p_action in ('lit_open','lit_submit');
 if lit then
   select t.questions,t.active into qs,available from learning.literature_sets t where t.id=aid for share;
   select a.answers into previous from learning.literature_attempts a where a.set_id=aid and a.student_id=who;
 else
   select x.questions,x.active into qs,available from learning.activities x join learning.members m on m.class_id=x.class_id
    where x.id=aid and m.student_id=who and x.kind in ('quiz','test') for share of x,m;
   select a.answers into previous from learning.attempts a where a.activity_id=aid and a.student_id=who;
 end if;
 if qs is null or (not available and previous is null) then
   raise exception '현재 열 수 없는 학습이에요. 목록을 새로 확인해 주세요.';
 end if;
 if p_action in ('open','lit_open') then
   select jsonb_agg(jsonb_build_object('prompt',q->>'prompt','options',q->'options') ||
      case when previous is null then '{}'::jsonb else
       jsonb_build_object('answer',q->'answer','picked',previous->(pos::int-1),'explanation',q->>'explanation') end order by pos)
    into outq from jsonb_array_elements(qs) with ordinality as v(q,pos);
   return jsonb_build_object('questions',outq);
 end if;
 n:=jsonb_array_length(qs);
 if jsonb_typeof(p_data->'answers') is distinct from 'array' or jsonb_array_length(p_data->'answers') is distinct from n then
    raise exception '모든 문항의 답을 골라 주세요.'; end if;
 if exists (select 1 from jsonb_array_elements(qs) with ordinality v(q,pos)
    where jsonb_typeof((p_data->'answers')->(pos::int-1))<>'number'
    or (p_data->'answers')->>(pos::int-1) !~ '^[1-5]$'
    or ((p_data->'answers')->>(pos::int-1))::int>jsonb_array_length(q->'options')) then
   raise exception '선택한 답을 확인해 주세요.'; end if;
 select count(*) into marks from jsonb_array_elements(qs) with ordinality v(q,pos)
   where q->'answer'=(p_data->'answers')->(pos::int-1);
 if lit then
   insert into learning.literature_attempts(set_id,student_id,answers,correct,total)
    values(aid,who,p_data->'answers',marks,n) on conflict do nothing;
   if not found then
     select a.answers into previous from learning.literature_attempts a where a.set_id=aid and a.student_id=who;
   end if;
 else
   insert into learning.attempts(activity_id,student_id,answers,correct,total)
    values(aid,who,p_data->'answers',marks,n) on conflict do nothing;
   if not found then
     select a.answers into previous from learning.attempts a where a.activity_id=aid and a.student_id=who;
   end if;
 end if;
 if previous is not null and previous<>p_data->'answers' then
   raise exception '이미 제출했어요. 첫 제출 결과를 확인해 주세요.'; end if;
 return learning.dashboard(who);
exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
 raise exception '요청 정보를 다시 확인해 주세요.';
end;
$fn$;
revoke all on function learning.student(text,text,jsonb) from public,anon,authenticated;
grant execute on function learning.student(text,text,jsonb) to anon,authenticated;

CREATE OR REPLACE FUNCTION learning.teacher_dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 perform learning.sync_growth(null);
 return jsonb_build_object(
 'homework_results',coalesce((select jsonb_agg(jsonb_build_object(
   'set_code',b.set_code,'student_id',b.sid,'class_id',b.class_id,'correct',b.correct,'total',b.total,
   'score',round(b.percent_score),'rank',b.place,'tied',b.peers>1,'submitted_at',b.submitted_at)
   order by b.set_code,b.place,b.submitted_at)
   from (select *,100.0*correct/total as percent_score,
     rank() over (partition by class_id,set_code order by correct desc) as place,
     count(*) over (partition by class_id,set_code,correct) as peers
     from learning.hw_rows(null) where class_id is not null and correct is not null) b),'[]'),
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'has_pin',nullif(s.pin,'') is not null)||learning.progress(s.id) order by s.name)
    from public.students s where s.archived_at is null),'[]'),
 'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'student_ids',
   array(select m.student_id from learning.members m join public.students s on s.id=m.student_id where class_id=c.id and s.archived_at is null order by s.name)) order by c.name)
   from learning.classes c),'[]'),
 'homework',coalesce((select jsonb_agg(jsonb_build_object('set_code',p.set_code,'title',p.title,'class_id',l.class_id,'student_ids',
   array(select s.id from public.assignment_targets t join public.students s on t.student_name=s.name
     where t.set_code=p.set_code and s.archived_at is null order by s.name)) order by p.created_at desc)
   from public.problem_sets p left join learning.links l using(set_code)),'[]'),
 'activities',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'class_id',x.class_id,'kind',x.kind,'title',x.title,
   'date',x.lesson_date,'count',jsonb_array_length(x.questions),'active',x.active,
   'results',coalesce((select jsonb_agg(jsonb_build_object('student_id',student_id,'correct',correct,'total',total,'score',round(100.0*correct/total),
     'submitted_at',submitted_at) order by correct desc, submitted_at) from learning.attempts where activity_id=x.id),'[]'))
     order by x.lesson_date desc,x.created_at desc) from learning.activities x),'[]'),
 'prizes','[]'::jsonb,'claims','[]'::jsonb,
 'feedback',coalesce((select jsonb_agg(to_jsonb(f) order by created_at desc) from
   (select * from learning.feedback order by created_at desc limit 50) f),'[]'),
 'gifts',coalesce((select jsonb_agg(to_jsonb(g) order by (g.delivered_at is null) desc,g.earned_at desc,s.name,g.level)
   from learning.level_gifts g join public.students s on s.id=g.student_id and s.archived_at is null),'[]'));
end;
$function$;
revoke all on function learning.teacher_dashboard() from public,anon,authenticated;

create or replace function learning.apply_teacher(p_action text, d jsonb)
returns jsonb language plpgsql set search_path='' as $fn$
declare
 aid uuid; cid uuid; sid uuid; ids uuid[]; nm text; qs jsonb; q jsonb; r jsonb; k text; code text;
begin
 if p_action='dashboard' then return learning.teacher_dashboard(); end if;
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>800000 then raise exception '입력 내용을 확인해 주세요.'; end if;
 aid:=(d->>'id')::uuid; cid:=(d->>'class_id')::uuid; nm:=btrim(d->>'name');
 if p_action='class' and (nm is null or length(nm) not between 1 and 60) then
   raise exception '이름은 1~60자로 입력해 주세요.'; end if;
 case p_action
 when 'class' then
   if jsonb_typeof(d->'student_ids') is distinct from 'array' then raise exception '학생 목록을 확인해 주세요.';end if;
   ids:=array(select distinct value::uuid from jsonb_array_elements_text(d->'student_ids'));
   if (select count(*) from public.students where id=any(ids) and archived_at is null)<>cardinality(ids)
    then raise exception '현재 수강 중인 학생만 선택해 주세요.';end if;
   if aid is null then
     insert into learning.classes(name) values(nm) returning id into aid;
   else
     update learning.classes set name=nm where id=aid;
     if not found then raise exception '반을 다시 선택해 주세요.';end if;
   end if;
   delete from learning.members where class_id=aid and not (student_id=any(ids));
   insert into learning.members(class_id,student_id) select aid,x from unnest(ids) x on conflict do nothing;
 when 'link' then
   code:=d->>'set_code';
   perform 1 from public.problem_sets where set_code=code for update;
   if not found then raise exception '과제를 다시 선택해 주세요.';end if;
   if cid is null then
     delete from learning.links where set_code=code;
   else
     perform 1 from learning.classes where id=cid for share;
     if not found or not exists(select 1 from public.assignment_targets t join public.students s on s.name=t.student_name
       where t.set_code=code and s.archived_at is null) or exists(
         select 1 from public.assignment_targets t join public.students s on t.student_name=s.name
         left join learning.members m on m.student_id=s.id and m.class_id=cid
         where t.set_code=code and s.archived_at is null and m.student_id is null)
       then raise exception '현재 배정 학생이 모두 이 반에 속한 과제만 연결할 수 있어요.';end if;
     insert into learning.links(set_code,class_id) values(code,cid) on conflict do nothing;
     if not found then raise exception '이미 반에 연결된 과제예요. 새로고침해 주세요.';end if;
   end if;
 when 'activity' then
   k:=d->>'kind';
   if not exists(select 1 from learning.members m join public.students s on s.id=m.student_id
     where class_id=cid and s.archived_at is null) then raise exception '반에 수강생을 먼저 등록해 주세요.';end if;
   if k is null or k not in ('quiz','test','offline') or coalesce(length(btrim(d->>'title')),0) not between 1 and 120
     or coalesce(d->>'date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception '종류와 제목, 수업일을 확인해 주세요.';end if;
   qs:=case when k='offline' then '[]'::jsonb else d->'questions' end;
   if k<>'offline' then
     if jsonb_typeof(qs) is distinct from 'array' or jsonb_array_length(qs) not between 1 and 45
       then raise exception '문항은 1~45개까지 등록할 수 있어요.';end if;
     for q in select value from jsonb_array_elements(qs) loop
       if jsonb_typeof(q->'prompt') is distinct from 'string' or btrim(q->>'prompt')='' or length(q->>'prompt')>2000
        or length(coalesce(q->>'explanation',''))>2000 or jsonb_typeof(q->'options') is distinct from 'array'
        or jsonb_array_length(q->'options') not between 2 and 5 or jsonb_typeof(q->'answer') is distinct from 'number'
        or q->>'answer' !~ '^[1-5]$' or (q->>'answer')::int>jsonb_array_length(q->'options')
        or exists(select 1 from jsonb_array_elements(q->'options') e where jsonb_typeof(e)<>'string'
           or btrim(e#>>'{}')='' or length(e#>>'{}')>500)
        then raise exception '문제, 선택지, 정답 번호와 해설 길이를 확인해 주세요.';end if;
     end loop;
   end if;
   insert into learning.activities(class_id,kind,title,lesson_date,questions)
     values(cid,k,btrim(d->>'title'),(d->>'date')::date,qs);
 when 'scores' then
   select class_id into cid from learning.activities where id=aid and active and kind='offline' for update;
   if cid is null or jsonb_typeof(d->'results') is distinct from 'array' or jsonb_array_length(d->'results')<1
      then raise exception '마감 여부와 점수를 확인해 주세요.';end if;
   for r in select value from jsonb_array_elements(d->'results') loop
     sid:=(r->>'student_id')::uuid;
     if not exists(select 1 from learning.members m join public.students s on m.student_id=s.id
       where m.class_id=cid and m.student_id=sid and s.archived_at is null)
       or jsonb_typeof(r->'score') is distinct from 'number' or r->>'score' !~ '^([0-9]{1,2}|100)$'
       then raise exception '이 반 학생의 점수를 0~100 사이 정수로 입력해 주세요.';end if;
     insert into learning.attempts(activity_id,student_id,correct,total) values(aid,sid,(r->>'score')::int,100)
       on conflict(activity_id,student_id) do update set correct=excluded.correct;
   end loop;
 when 'toggle' then
   if jsonb_typeof(d->'active') is distinct from 'boolean' then raise exception '변경할 상태를 확인해 주세요.';end if;
   update learning.activities set active=(d->>'active')::boolean where id=aid;
   if not found then raise exception '목록을 새로고침해 주세요.';end if;
 when 'feedback' then
   sid:=(d->>'student_id')::uuid;
   if not exists(select 1 from public.students where id=sid and archived_at is null)
     or coalesce(length(btrim(d->>'body')),0) not between 1 and 500 then raise exception '학생과 피드백 내용을 확인해 주세요.';end if;
   insert into learning.feedback(student_id,body) values(sid,btrim(d->>'body'));
 when 'gift' then
   sid:=(d->>'student_id')::uuid;
   if jsonb_typeof(d->'level') is distinct from 'number' or d->>'level' !~ '^([2-9]|10)$'
      or jsonb_typeof(d->'delivered') is distinct from 'boolean' then
     raise exception '선물과 수령 상태를 확인해 주세요.'; end if;
   update learning.level_gifts g
      set delivered_at=case when (d->>'delivered')::boolean then coalesce(g.delivered_at,clock_timestamp()) end
    where g.student_id=sid and g.level=(d->>'level')::int
      and exists(select 1 from public.students s where s.id=sid and s.archived_at is null);
   if not found then raise exception '지급할 선물을 찾을 수 없어요. 목록을 새로 확인해 주세요.';end if;
 else raise exception '지원하지 않는 요청이에요.';
 end case;
 return learning.teacher_dashboard();
exception when unique_violation then raise exception '이미 등록된 이름이에요.';
 when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range or invalid_parameter_value then
  raise exception '입력 형식과 수업일, 정답 번호를 확인해 주세요.';
end;
$fn$;

revoke all on function learning.apply_teacher(text,jsonb) from public,anon,authenticated;
-- Preserve the existing private.is_admin() gate, groups and class assignments.
notify pgrst, 'reload schema';
