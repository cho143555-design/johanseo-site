-- Requires quiz-history.sql. The existing admin check in learning.manage is
-- the only application entry point. Return counts and question numbers only.
create or replace function learning.quiz_progress()
returns jsonb language sql stable security invoker set search_path = ''
as $report$
with students as (
  select s.id,s.name, array(
    select c.name from learning.members m join learning.classes c on c.id=m.class_id
    where m.student_id=s.id order by c.name
  ) as classes
  from public.students s where s.archived_at is null
), lit as (
  select t.id,t.title,t.sort_order,jsonb_array_length(t.questions) as total
  from learning.literature_sets t where t.active
), quick as (
  select id,answer, split_part(id,'-',1) as kind, split_part(id,'-',2)::int as level,
         split_part(id,'-',3)::int as pos, regexp_replace(id,'-[0-9]+$','') as unit_id
  from learning.quick_keys where id ~ '^[a-z_]+-[0-9]+-[0-9]+$'
), personal as (
  select c.student_id, c.id, a.title as subject, coalesce(c.card->>'section',a.title) as title,
    'personal-'||coalesce(c.card->>'section',a.title) as unit_id
  from private.study_cards c join private.study_access a using(student_id) join students s on s.id=c.student_id
), lessons as (
  select t.id, m.student_id, c.name||' · '||t.title as title, jsonb_array_length(t.questions) as total,
    t.lesson_date
  from learning.activities t join learning.classes c on t.class_id=c.id
    join learning.members m on t.class_id=m.class_id join students s on s.id=m.student_id
  where t.kind='quiz' and t.active
), units(id,kind,title,total,student_id,level,subject,seq) as (
  select id::text,'literature',title,total,null::uuid,null::int,null::text,sort_order from lit
  union all
  select unit_id,kind,'',count(*)::int,null,level,null,level from quick group by unit_id,kind,level
  union all
  select id::text,'quiz',title,total,student_id,null,null,lesson_date-date '2000-01-01' from lessons
  union all
  select unit_id,'personal',title,count(*)::int,student_id,null,subject,min(id)
    from personal group by student_id,unit_id,title,subject
), bookmarks as (
  select student_id,set_id,sum(reviews) as reviews,max(reviewed_at) as reviewed
  from learning.literature_bookmarks where reviews>0 group by student_id,set_id
), literature as (
  select a.student_id,a.set_id::text as unit_id,a.total,a.correct,t.title,t.active,
    learning.literature_misses(t.questions,a.answers) as initial,
    learning.literature_misses(t.questions,coalesce(a.retry_answers,a.answers)) as remaining,
    a.retry_revision,greatest(a.submitted_at,a.last_retry_at,b.reviewed) as last_at,coalesce(b.reviews,0) as reviews
  from learning.literature_attempts a join students s on a.student_id=s.id
    join learning.literature_sets t on t.id=a.set_id
    left join bookmarks b on b.student_id=a.student_id and b.set_id=a.set_id
), individual as (
  select p.student_id,p.unit_id,p.id, (array_agg(l.correct order by l.submitted_at,l.request_id))[1] as first_ok,
    bool_or(l.correct) as solved, count(*)-1 as retries, max(l.submitted_at) as last_at
  from personal p join private.study_log l on l.student_id=p.student_id and l.id=p.id
  group by p.student_id,p.unit_id,p.id
), results(student_id,unit_id,attempted,first_correct,known,wrong,wrong_nos,initial_wrong_nos,retries,recovered,last_at,bookmark_reviews) as (
  select student_id,unit_id,total,correct,total,cardinality(remaining),remaining,initial,retry_revision,
    cardinality(initial)-cardinality(remaining),last_at,reviews
  from literature where active
  union all
  select a.student_id,k.unit_id,count(*),count(*) filter(where a.first_pick=k.answer),count(a.first_pick),
    count(*) filter(where a.pick<>k.answer),
    coalesce(array_agg(k.pos order by k.pos) filter(where a.pick<>k.answer),'{}'),
    coalesce(array_agg(k.pos order by k.pos) filter(where a.first_pick<>k.answer),'{}'),
    coalesce(sum(a.retry_count),0),count(*) filter(where a.first_pick<>k.answer and a.pick=k.answer),max(a.updated_at),0
  from learning.quick_answers a join quick k on a.id=k.id join students s on a.student_id=s.id
  group by a.student_id,k.unit_id
  union all
  select a.student_id,t.id::text,a.total,a.correct,a.total,a.total-a.correct,
    learning.literature_misses(t.questions,a.answers),learning.literature_misses(t.questions,a.answers),0,0,a.submitted_at,0
  from learning.attempts a join lessons q on a.activity_id=q.id and a.student_id=q.student_id
    join learning.activities t on t.id=a.activity_id
  union all
  select student_id,unit_id,count(*),count(*) filter(where first_ok),count(*),count(*) filter(where not solved),
    coalesce(array_agg(id order by id) filter(where not solved),'{}'),
    coalesce(array_agg(id order by id) filter(where not first_ok),'{}'),
    sum(retries),count(*) filter(where not first_ok and solved),max(last_at),0
  from individual group by student_id,unit_id
), archive as (
  select student_id,title,total,correct,last_at from literature where not active
  union all
  select a.student_id,t.title,a.total,a.correct,a.submitted_at
  from learning.attempts a join students s on a.student_id=s.id join learning.activities t on t.id=a.activity_id
  where t.kind='quiz' and not exists(select 1 from lessons q where q.id=a.activity_id and q.student_id=a.student_id)
)
select jsonb_build_object(
 'students',coalesce((select jsonb_agg(to_jsonb(s) order by s.name,s.id) from students s),'[]'),
 'units',coalesce((select jsonb_agg(to_jsonb(u)-'seq' order by u.kind,u.seq,u.id) from units u),'[]'),
 'results',coalesce((select jsonb_agg(to_jsonb(r)) from results r),'[]'),
 'archive',coalesce((select jsonb_agg(to_jsonb(h) order by h.last_at desc) from archive h),'[]')
);
$report$;

revoke all on function learning.quiz_progress() from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION learning.manage(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.is_admin() then raise exception '관리 권한이 필요합니다.'; end if;
 if p_action='quiz_progress' then return learning.quiz_progress(); end if;
 if p_action='personal_review' then return private.study_review(); end if;
 if p_action='groups' then return learning.group_list(); end if;
 if p_action='assign_class' then
    return learning.bind_assignment((p_data->>'class_id')::uuid,p_data->>'set_code');
 end if;
 return learning.apply_teacher(p_action,p_data);
end;
$function$
;
