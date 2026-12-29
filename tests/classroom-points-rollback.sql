-- Both student and teacher refreshes must keep test scores independent of points.
begin;
do $verify$
declare
 key text:=gen_random_uuid()::text;
 fixture uuid; target uuid; exam uuid; exam_kind text;
 info jsonb; n int;
begin
 insert into public.students(name,pin) values(key,lpad((random()*9999)::integer::text,4,'0')) returning id into fixture;
 insert into learning.classes(name) values(key) returning id into target;
 insert into learning.members(class_id,student_id) values(target,fixture);
 foreach exam_kind in array array['test','offline','quiz'] loop
  insert into learning.activities(class_id,kind,title,lesson_date,questions)
  values(target,exam_kind,key,(now() at time zone 'Asia/Seoul')::date,
    case when exam_kind='offline' then '[]'::jsonb else '[{"prompt":"Q","options":["O","X"],"answer":1}]'::jsonb end)
  returning id into exam;
  insert into learning.attempts(activity_id,student_id,answers,correct,total)
  values(exam,fixture,case when exam_kind='offline' then null else '[1]'::jsonb end,1,1);
 end loop;
 perform learning.sync_growth(null);
 info:=learning.dashboard(fixture);
 if info->>'xp' is distinct from '0' then raise exception 'exam XP';end if;
 if (select count(*) from learning.attempts where student_id=fixture)<>3 then raise exception 'exam scores';end if;
 for n in 1..2 loop
  insert into public.problem_sets(set_code,title,material,category,question_count,created_at)
   values(key||n,key,key,key,2,now()-interval '1 minute');
  insert into public.assignment_targets(set_code,student_name) values(key||n,key);
  insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,study_scope,created_at)
   values(fixture,key,key||n,'[1,2]',1,2,'[1]','{}',clock_timestamp()),
         (fixture,key,key||n,'[1,1]',2,2,'[]','{}',clock_timestamp());
  perform learning.sync_growth(fixture);
  perform learning.sync_growth(null);
  info:=learning.dashboard(fixture);
  if (info->>'xp')::int is distinct from n*30 then raise exception 'assignment XP %',info->>'xp';end if;
  if (select count(*) from learning.credits where student_id=fixture)<>n then raise exception 'duplicate award';end if;
 end loop;
 if info->>'level' is distinct from '2' or jsonb_array_length(info->'gifts')<>1 then raise exception 'threshold or gift';end if;
 -- A past submission must keep its old rate even if first reconciled after cutover.
 insert into public.problem_sets(set_code,title,material,category,question_count,created_at)
  values(key||'old',key,key,key,2,timestamptz '2026-12-29 20:00+09');
 insert into public.assignment_targets(set_code,student_name) values(key||'old',key);
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,study_scope,created_at)
  values(fixture,key,key||'old','[1,2]',1,2,'[1]','{}',timestamptz '2026-12-29 20:23:01.464194+09'),
        (fixture,key,key||'old','[1,1]',2,2,'[]','{}',clock_timestamp());
 info:=learning.dashboard(fixture);
 if info->>'xp' is distinct from '61' then raise exception 'prior homework credit %',info->>'xp';end if;
end
$verify$;
select 'ok' as exam_and_homework;
rollback;
