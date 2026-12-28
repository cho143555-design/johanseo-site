-- Apply after learn.sql. The teacher creates a separate set for each class.
-- The existing guest route allows name-only homework. Keep that route, but
-- do not let guest work affect a class when a student later activates a PIN.
create table learning.guest_windows (
 student_id uuid not null references public.students(id) on delete cascade,
 started timestamptz not null default clock_timestamp(), ended timestamptz,
 primary key(student_id,started)
);
alter table learning.guest_windows enable row level security;
revoke all on learning.guest_windows from public,anon,authenticated;
insert into learning.guest_windows(student_id,started)
 select id,'-infinity' from public.students where nullif(pin,'') is null;
create function learning.note_activation() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if nullif(new.pin,'') is null then
   insert into learning.guest_windows(student_id) values(new.id);
 else
   update learning.guest_windows set ended=clock_timestamp() where student_id=new.id and ended is null;
 end if;
 return new;
end;
$$;
revoke all on function learning.note_activation() from public,anon,authenticated;
create trigger learn_new_guest after insert on public.students for each row
 when(nullif(new.pin,'') is null) execute function learning.note_activation();
create trigger learn_pin_change after update of pin on public.students for each row
 when((nullif(old.pin,'') is null) is distinct from (nullif(new.pin,'') is null))
 execute function learning.note_activation();

-- Both teacher and student screens use the same first complete submission.
-- If a pupil leaves, their own original assignment remains available without class statistics.
create function learning.hw_rows(who uuid)
 returns table(id text,kind text,title text,class_name text,class_id uuid,day date,due_at timestamptz,n integer,
  set_code text,sid uuid,correct integer,total integer,submitted_at timestamptz,created_at timestamptz)
 language sql stable security invoker set search_path='' as $fn$
   select p.set_code as id, 'homework'::text as kind,p.title,c.name as class_name,c.id as class_id,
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
       and sub.created_at>=p.created_at
       and (c.id is null or not exists (
         select 1 from learning.guest_windows w where w.student_id=s.id and sub.created_at>=w.started
          and (w.ended is null or sub.created_at<w.ended)))
       and sub.total=p.question_count and sub.score between 0 and sub.total
       and sub.study_scope->>'parent_id' is null
     order by sub.created_at,sub.id limit 1
   ) r on true
   where (who is null or exists (select 1 from public.assignment_targets mine join public.students me on me.name=mine.student_name
                 where me.id=who and mine.set_code=p.set_code))
     and not exists(select 1 from public.student_material_access ma where ma.material=p.material and ma.student_id is distinct from s.id);
$fn$;
revoke all on function learning.hw_rows(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION learning.feed(who uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with hw as (
   select * from learning.hw_rows(who)
 ), both_types as (
   select * from hw
   union all
   select a.id::text,a.kind,a.title,c.name,c.id,a.lesson_date,null,jsonb_array_length(a.questions),null,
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
   select *,rank() over (partition by kind,id,class_id order by pct desc nulls last) as place,
     count(*) over (partition by kind,id,class_id,pct) as same_score,
     count(pct) over gr as participants,avg(pct) over gr as avg_pct,max(pct) over gr as top_pct
   from scores window gr as (partition by kind,id,class_id)
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'kind',kind,'title',title,'class_name',class_name,'class_id',class_id,'date',day,'due_at',due_at,'count',n,'set_code',set_code,
   'result',case when pct is not null then jsonb_build_object(
     'score',round(pct),'correct',correct,'total',total,'submitted_at',submitted_at,
     'tied',class_id is not null and same_score>1,
     'rank',case when class_id is not null then place end,
     'participants',case when class_id is not null then participants end,
     'average',case when participants>=3 and class_id is not null then round(avg_pct,1) end,
     'highest',case when participants>=3 and class_id is not null then round(top_pct) end) end)
   order by day desc,created_at desc,id),'[]'::jsonb) from ranked where sid=who;
$function$;

CREATE OR REPLACE FUNCTION learning.teacher_dashboard()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select jsonb_build_object(
 'homework_results',coalesce((select jsonb_agg(jsonb_build_object(
   'set_code',b.set_code,'student_id',b.sid,'class_id',b.class_id,'correct',b.correct,'total',b.total,
   'score',round(b.percent_score),'rank',b.place,'tied',b.peers>1,'submitted_at',b.submitted_at)
   order by b.set_code,b.place,b.submitted_at)
   from (select *,100.0*correct/total as percent_score,
     rank() over (partition by class_id,set_code order by correct desc) as place,
     count(*) over (partition by class_id,set_code,correct) as peers
     from learning.hw_rows(null) where class_id is not null and correct is not null) b),'[]'),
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
$function$;

create function learning.group_list()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select jsonb_build_object(
 'students',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'has_pin',nullif(s.pin,'') is not null) order by s.name)
    from public.students s where s.archived_at is null),'[]'),
 'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'student_ids',
   array(select m.student_id from learning.members m join public.students s on s.id=m.student_id where class_id=c.id and s.archived_at is null order by s.name)) order by c.name)
   from learning.classes c),'[]'));
$function$;
revoke all on function learning.group_list() from public,anon,authenticated;

-- This helper is private to the checked teacher endpoint. Take the same class
-- lock as a roster change; a stale browser cannot assign only part of the class.
create function learning.bind_assignment(cid uuid, code text) returns jsonb
 language plpgsql security invoker set search_path='' as $fn$
declare required_names text[]; assigned_names text[]; mat text;
begin
 select p.material into mat from public.problem_sets p where p.set_code=code for update;
 if not found then raise exception '과제를 다시 확인해 주세요.'; end if;
 perform 1 from learning.classes c where c.id=cid for share;
 if not found then raise exception '반을 다시 선택해 주세요.';end if;
 select array(select s.name from learning.members m join public.students s on s.id=m.student_id
  where m.class_id=cid and s.archived_at is null order by s.name for share of s,m) into required_names;
 select array(select t.student_name from public.assignment_targets t where t.set_code=code order by t.student_name for share)
   into assigned_names;
 if cardinality(required_names)=0 or assigned_names is distinct from required_names
   then raise exception '반 명단이 바뀌었어요. 새로고침하고 배정할 학생을 다시 확인해 주세요.'; end if;
 if exists(select 1 from public.student_material_access r join learning.members m on m.class_id=cid
    join public.students s on s.id=m.student_id and s.archived_at is null
    where r.material=mat and r.student_id is distinct from m.student_id)
    then raise exception '개인 전용 교재는 다른 학생에게 배정할 수 없어요.';end if;
 insert into learning.links(set_code,class_id) values(code,cid);
 return jsonb_build_object('class_id',cid,'set_code',code);
end;
$fn$;
revoke all on function learning.bind_assignment(uuid,text) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION learning.manage(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.is_admin() then raise exception '관리 권한이 필요합니다.'; end if;
 if p_action='groups' then return learning.group_list(); end if;
 if p_action='assign_class' then
    return learning.bind_assignment((p_data->>'class_id')::uuid,p_data->>'set_code');
 end if;
 return learning.apply_teacher(p_action,p_data);
end;
$function$;

create function public.learn_groups() returns jsonb language sql security invoker set search_path='' as $$
 select learning.manage('groups','{}'::jsonb);
$$;
revoke all on function public.learn_groups() from public, anon, authenticated;
grant execute on function public.learn_groups() to authenticated;

CREATE OR REPLACE FUNCTION public.create_assignment(p_set jsonb, p_targets text[] DEFAULT '{}'::text[], p_keys jsonb DEFAULT '[]'::jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a public.problem_sets; names text[]; n int;
begin
 if not private.is_admin() then raise exception '관리 권한이 필요합니다.'; end if;
 a:=jsonb_populate_record(null::public.problem_sets,p_set);
 if coalesce(btrim(a.set_code),'')='' or coalesce(btrim(a.title),'')='' or coalesce(a.choice_count,0) not in (4,5) or coalesce(a.question_count,0) not between 1 and 200 then raise exception '과제 제목과 문항 수를 확인해 주세요.'; end if;
 if a.set_code !~ '^[가-힣a-zA-Z0-9_ .-]+$' or a.title ~ '[<>]' then raise exception '코드나 제목의 특수문자를 확인해 주세요.'; end if;
 names:=array(select distinct x from unnest(coalesce(p_targets,'{}')) x);
 if (select count(*) from public.students where name=any(names) and archived_at is null)<>cardinality(names) then raise exception '학생 목록이 바뀌었습니다. 다시 선택해 주세요.'; end if;
 if a.section is not null or a.start_no is not null then
  if jsonb_array_length(p_keys)>0 then raise exception '과제 유형을 확인해 주세요.'; end if;
  select count(distinct question_no) into n from public.answer_bank where material=a.material and chapter=a.chapter and section is not distinct from a.section and
    (a.section is not null or question_no between a.start_no and a.start_no+a.question_count-1);
  if n<>a.question_count then raise exception '등록된 정답의 개수와 다릅니다. 교재를 다시 확인해 주세요.'; end if;
 else
  select count(distinct question_no) into n from jsonb_to_recordset(p_keys) as k(question_no int,correct_answer int)
    where question_no between 1 and a.question_count and correct_answer between 1 and a.choice_count;
  if n<>a.question_count or jsonb_array_length(p_keys)<>n then raise exception '모든 문항의 정답을 확인해 주세요.'; end if;
 end if;
 insert into public.problem_sets(set_code,title,material,category,chapter,section,start_no,question_count,choice_count,due_at)
 values(a.set_code,a.title,a.material,a.category,a.chapter,a.section,a.start_no,a.question_count,a.choice_count,a.due_at);
 insert into public.answer_keys(set_code,question_no,correct_answer) select a.set_code,question_no,correct_answer from jsonb_to_recordset(p_keys) as k(question_no int,correct_answer int);
 insert into public.assignment_targets(set_code,student_name) select a.set_code,x from unnest(names) x;
 if p_set ? 'class_id' then
    perform learning.manage('assign_class',jsonb_build_object('class_id',p_set->>'class_id','set_code',a.set_code));
 end if;
 return a.set_code;
end $function$;

notify pgrst, 'reload schema';
