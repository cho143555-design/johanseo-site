-- Student app. Keep learning outside the PostgREST exposed schemas.
-- Existing public homework and grade records remain the source of truth.
create schema learning;
revoke all on schema learning from public, anon, authenticated;
alter default privileges in schema learning revoke execute on functions from public;

create table learning.classes (
 id uuid primary key default gen_random_uuid(),
 name text not null unique check (char_length(btrim(name)) between 1 and 60)
);
create table learning.members (
 class_id uuid not null references learning.classes on delete cascade,
 student_id uuid not null references public.students on delete cascade,
 primary key(class_id,student_id)
);
create index members_by_student on learning.members(student_id);
create table learning.links (
 set_code text primary key references public.problem_sets(set_code) on delete cascade,
 class_id uuid not null references learning.classes on delete cascade
);
create index links_by_class on learning.links(class_id);
create table learning.activities (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references learning.classes,
 kind text not null check(kind in ('quiz','test','offline')),
 title text not null check(char_length(btrim(title)) between 1 and 120),
 lesson_date date not null,
 questions jsonb not null check(jsonb_typeof(questions)='array' and
  case when kind='offline' then jsonb_array_length(questions)=0 else jsonb_array_length(questions) between 1 and 45 end),
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create index activities_by_class on learning.activities(class_id,lesson_date);
create table learning.attempts (
 activity_id uuid not null references learning.activities,
 student_id uuid not null references public.students on delete cascade,
 answers jsonb,
 correct integer not null,
 total integer not null check(total between 1 and 100 and correct between 0 and total),
 submitted_at timestamptz not null default now(),
 primary key(activity_id,student_id)
);
create index attempts_by_student on learning.attempts(student_id);
create table learning.feedback (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.students on delete cascade,
 body text not null check(char_length(btrim(body)) between 1 and 500),
 created_at timestamptz not null default now()
);
create index feedback_student_time on learning.feedback(student_id,created_at desc);
create table learning.prizes (
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(btrim(name)) between 1 and 60),
 cost integer not null check(cost between 1 and 100000),
 active boolean not null default true
);
create table learning.claims (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.students on delete cascade,
 request_id uuid not null,
 prize_id uuid not null references learning.prizes,
 cost integer not null check(cost>0),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now(),
 unique(student_id,request_id)
);
create index claims_by_prize on learning.claims(prize_id);
-- One persistent award per source. Removing an old assignment cannot erase earned levels.
create table learning.credits (
 student_id uuid not null references public.students on delete cascade,
 source text not null,
 earned_at timestamptz not null,
 primary key(student_id,source)
);
alter table learning.classes enable row level security;
alter table learning.members enable row level security;
alter table learning.links enable row level security;
alter table learning.activities enable row level security;
alter table learning.attempts enable row level security;
alter table learning.prizes enable row level security;
alter table learning.claims enable row level security;
alter table learning.credits enable row level security;
alter table learning.feedback enable row level security;
revoke all on all tables in schema learning from public,anon,authenticated;

-- For homework, count only a full, first submission to the exact assigned set.
-- Only named targets who are also in the linked class participate in ranking.
create function learning.feed(who uuid) returns jsonb language sql stable set search_path='' as $fn$
 with hw as (
   select p.set_code as id, 'homework'::text as kind,p.title,c.name as class_name,
     (p.created_at at time zone 'Asia/Seoul')::date as day,p.due_at,p.question_count as n,p.set_code,
     s.id as sid, r.score as correct,r.total,r.created_at as submitted_at,p.created_at
   from public.problem_sets p
   join public.assignment_targets t using(set_code)
   join public.students s on s.name=t.student_name and s.archived_at is null
   left join learning.links l on l.set_code=p.set_code
   left join learning.members m on m.class_id=l.class_id and m.student_id=s.id
   left join learning.classes c on c.id=m.class_id
   left join lateral (
     select sub.score,sub.total,sub.created_at from public.submissions sub
     where sub.student_id=s.id and sub.set_code=p.set_code
       and sub.total=p.question_count and sub.score between 0 and sub.total
       and sub.study_scope->>'parent_id' is null
     order by sub.created_at,sub.id limit 1
   ) r on true
   where exists (select 1 from public.assignment_targets mine join public.students me on me.name=mine.student_name
                 where me.id=who and mine.set_code=p.set_code)
     and not exists(select 1 from public.student_material_access ma where ma.material=p.material and ma.student_id is distinct from s.id)
 ), both_types as (
   select * from hw
   union all
   select a.id::text,a.kind,a.title,c.name,a.lesson_date,null,jsonb_array_length(a.questions),null,
     m.student_id,x.correct,x.total,x.submitted_at,a.created_at
   from learning.activities a join learning.classes c on c.id=a.class_id
   join learning.members m on m.class_id=a.class_id
   join public.students s on s.id=m.student_id and s.archived_at is null
   left join learning.attempts x on x.activity_id=a.id and x.student_id=m.student_id
   where exists (select 1 from learning.members own where own.student_id=who and own.class_id=c.id)
     and ((a.active and a.kind<>'offline') or x.student_id is not null)
 ), scores as (
   select *,100.0*correct/nullif(total,0) as pct from both_types
 ), ranked as (
   select *,rank() over (partition by kind,id,class_name order by pct desc nulls last) as place,
     count(pct) over gr as participants,avg(pct) over gr as avg_pct,max(pct) over gr as top_pct
   from scores window gr as (partition by kind,id,class_name)
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'kind',kind,'title',title,'class_name',class_name,'date',day,'due_at',due_at,'count',n,'set_code',set_code,
   'result',case when pct is not null then jsonb_build_object(
     'score',round(pct),'correct',correct,'total',total,'submitted_at',submitted_at,
     'rank',case when class_name is not null then place end,
     'participants',case when class_name is not null then participants end,
     'average',case when participants>=3 and class_name is not null then round(avg_pct,1) end,
     'highest',case when participants>=3 and class_name is not null then round(top_pct) end) end)
   order by day desc,created_at desc,id),'[]'::jsonb) from ranked where sid=who;
$fn$;

create function learning.dashboard(who uuid) returns jsonb language plpgsql set search_path='' as $fn$
declare items jsonb; xp int; used int;
begin
 items:=learning.feed(who);
 insert into learning.credits(student_id,source,earned_at)
 select who,it->>'kind'||'/'||(it->>'id'),(it#>>'{result,submitted_at}')::timestamptz
 from jsonb_array_elements(items) it where it#>>'{result,submitted_at}' is not null
 on conflict do nothing;
 select count(*) into xp from learning.credits where student_id=who;
 select coalesce(sum(cost),0) into used from learning.claims where student_id=who and status<>'rejected';
 return jsonb_build_object('items',items,'xp',xp,'balance',xp-used,
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name)
    from learning.classes c join learning.members m on c.id=m.class_id where student_id=who),'[]'),
  'feedback',coalesce((select jsonb_agg(to_jsonb(f) order by created_at desc) from
    (select id,body,created_at from learning.feedback where student_id=who order by created_at desc limit 10) f),'[]'),
  'prizes',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'cost',cost) order by cost,name)
    from learning.prizes where active),'[]'),
  'claims',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',p.name,'cost',r.cost,'status',r.status,'created_at',r.created_at)
    order by r.created_at desc) from learning.claims r join learning.prizes p on p.id=r.prize_id where r.student_id=who),'[]'));
end;
$fn$;

-- The public invoker never accepts a student id. A token must match an active
-- server-issued session; student_identity_changed already revokes stale sessions.
create function learning.student(p_token text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare who uuid; aid uuid; req uuid; a learning.activities; existing learning.attempts;
 prize learning.prizes; previous uuid; n int; marks int; outq jsonb; snapshot jsonb;
begin
 if p_token ~ '^[a-f0-9]{128}$' then
  select s.id into who from public.student_sessions z join public.students s on s.id=z.student_id
  where z.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
   and z.expires_at>clock_timestamp() and s.archived_at is null and nullif(s.pin,'') is not null;
 end if;
 if who is null then raise sqlstate 'PT401' using message='로그인이 만료됐어요. 다시 로그인해 주세요.'; end if;
 if p_action='dashboard' then return learning.dashboard(who); end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>16000 then
    raise exception '요청 내용을 확인해 주세요.'; end if;
 aid:=(p_data->>'id')::uuid;
 if p_action in ('open','submit') then
   select x.* into a from learning.activities x join learning.members m on m.class_id=x.class_id
    where x.id=aid and m.student_id=who and x.kind in ('quiz','test') for share of x,m;
   select * into existing from learning.attempts where activity_id=aid and student_id=who;
   if a.id is null or (not a.active and existing.activity_id is null) then
    raise exception '현재 열 수 없는 수업이에요. 수업 목록을 새로 확인해 주세요.';
   end if;
   if p_action='open' then
    select jsonb_agg(jsonb_build_object('prompt',q->>'prompt','options',q->'options') ||
      case when existing.activity_id is null then '{}'::jsonb else
       jsonb_build_object('answer',q->'answer','picked',existing.answers->(pos::int-1),'explanation',q->>'explanation') end order by pos)
       into outq from jsonb_array_elements(a.questions) with ordinality as v(q,pos);
    return jsonb_build_object('questions',outq);
   end if;
   n:=jsonb_array_length(a.questions);
   if jsonb_typeof(p_data->'answers') is distinct from 'array' or jsonb_array_length(p_data->'answers') is distinct from n then
      raise exception '모든 문항의 답을 골라 주세요.'; end if;
   if exists (select 1 from jsonb_array_elements(a.questions) with ordinality v(q,pos)
      where jsonb_typeof((p_data->'answers')->(pos::int-1))<>'number'
      or (p_data->'answers')->>(pos::int-1) !~ '^[1-5]$'
      or ((p_data->'answers')->>(pos::int-1))::int>jsonb_array_length(q->'options')) then
      raise exception '선택한 답을 확인해 주세요.'; end if;
   select count(*) into marks from jsonb_array_elements(a.questions) with ordinality v(q,pos)
     where q->'answer'=(p_data->'answers')->(pos::int-1);
   insert into learning.attempts(activity_id,student_id,answers,correct,total)
    values(aid,who,p_data->'answers',marks,n) on conflict do nothing;
   if not found and not exists(select 1 from learning.attempts where activity_id=aid and student_id=who
     and answers=p_data->'answers') then raise exception '이미 제출했어요. 첫 제출 결과를 확인해 주세요.'; end if;
   return learning.dashboard(who);
 elsif p_action='claim' then
   req:=(p_data->>'request_id')::uuid;
   if req is null then raise exception '신청 정보를 다시 확인해 주세요.'; end if;
   perform pg_advisory_xact_lock(hashtextextended('learn:claim:'||who::text,0));
   select prize_id into previous from learning.claims where student_id=who and request_id=req;
   if found then
    if previous is distinct from aid then raise exception '신청 내역을 확인해 주세요.'; end if;
    return learning.dashboard(who);
   end if;
   select * into prize from learning.prizes where id=aid and active for share;
   if not found then raise exception '현재 신청할 수 없는 상품이에요.'; end if;
   snapshot:=learning.dashboard(who);
   if prize.cost>(snapshot->>'balance')::int then raise exception '사용할 수 있는 상점이 부족해요.'; end if;
   insert into learning.claims(student_id,request_id,prize_id,cost) values(who,req,aid,prize.cost);
   return learning.dashboard(who);
 end if;
 raise exception '지원하지 않는 요청이에요.';
exception when invalid_text_representation or numeric_value_out_of_range then
 raise exception '요청 정보를 다시 확인해 주세요.';
end;
$fn$;

create function learning.teacher_dashboard() returns jsonb language sql stable set search_path='' as $fn$
select jsonb_build_object(
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'has_pin',nullif(s.pin,'') is not null) order by s.name)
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
 'prizes',coalesce((select jsonb_agg(to_jsonb(p) order by p.active desc,p.cost,p.name) from learning.prizes p),'[]'),
 'feedback',coalesce((select jsonb_agg(to_jsonb(f) order by created_at desc) from
   (select * from learning.feedback order by created_at desc limit 50) f),'[]'),
 'claims',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',p.name,'cost',r.cost,'student_id',r.student_id,
  'status',r.status,'created_at',r.created_at) order by (r.status='pending') desc,r.created_at desc)
   from learning.claims r join learning.prizes p on p.id=r.prize_id),'[]'));
$fn$;


-- Invoker helper, callable only by the function owner. All teacher writes are atomic.
create function learning.apply_teacher(p_action text, d jsonb)
returns jsonb language plpgsql set search_path='' as $fn$
declare
 aid uuid; cid uuid; sid uuid; ids uuid[]; nm text; qs jsonb; q jsonb; r jsonb; k text; code text;
begin
 if p_action='dashboard' then return learning.teacher_dashboard(); end if;
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>800000 then raise exception '입력 내용을 확인해 주세요.'; end if;
 aid:=(d->>'id')::uuid; cid:=(d->>'class_id')::uuid; nm:=btrim(d->>'name');
 if p_action in ('class','prize') and (nm is null or length(nm) not between 1 and 60) then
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
 when 'toggle','toggle_prize' then
   if jsonb_typeof(d->'active') is distinct from 'boolean' then raise exception '변경할 상태를 확인해 주세요.';end if;
   if p_action='toggle' then update learning.activities set active=(d->>'active')::boolean where id=aid;
   else update learning.prizes set active=(d->>'active')::boolean where id=aid; end if;
   if not found then raise exception '목록을 새로고침해 주세요.';end if;
 when 'feedback' then
   sid:=(d->>'student_id')::uuid;
   if not exists(select 1 from public.students where id=sid and archived_at is null)
     or coalesce(length(btrim(d->>'body')),0) not between 1 and 500 then raise exception '학생과 피드백 내용을 확인해 주세요.';end if;
   insert into learning.feedback(student_id,body) values(sid,btrim(d->>'body'));
 when 'prize' then
   if coalesce(d->>'cost','') !~ '^([1-9][0-9]{0,4}|100000)$' then raise exception '필요한 상점은 1~100000 사이 정수로 입력해 주세요.';end if;
   insert into learning.prizes(name,cost) values(nm,(d->>'cost')::int);
 when 'resolve' then
   update learning.claims set status=d->>'status' where id=aid and status='pending' and d->>'status' in ('approved','rejected');
   if not found then raise exception '이미 처리했거나 유효하지 않은 신청이에요.';end if;
 else raise exception '지원하지 않는 요청이에요.';
 end case;
 return learning.teacher_dashboard();
exception when unique_violation then raise exception '이미 등록된 이름이에요.';
 when invalid_text_representation or datetime_field_overflow or numeric_value_out_of_range or invalid_parameter_value then
  raise exception '입력 형식과 수업일, 정답 번호를 확인해 주세요.';
end;
$fn$;
create function learning.manage(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
begin
 if not private.is_admin() then raise exception '관리 권한이 필요합니다.'; end if;
 return learning.apply_teacher(p_action,p_data);
end;
$fn$;

revoke all on all functions in schema learning from public,anon,authenticated;
grant usage on schema learning to anon,authenticated;
grant execute on function learning.student(text,text,jsonb) to anon,authenticated;
grant execute on function learning.manage(text,jsonb) to authenticated;

create function public.learn_student(p_token text,p_action text,p_data jsonb default '{}'::jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select learning.student(p_token,p_action,p_data);
$$;
create function public.learn_manage(p_action text,p_data jsonb default '{}'::jsonb)
 returns jsonb language sql security invoker set search_path='' as $$
 select learning.manage(p_action,p_data);
$$;
revoke all on function public.learn_student(text,text,jsonb),public.learn_manage(text,jsonb) from public,anon,authenticated;
grant execute on function public.learn_student(text,text,jsonb) to anon,authenticated;
grant execute on function public.learn_manage(text,jsonb) to authenticated;
notify pgrst, 'reload schema';
