-- Apply after compact-literature.sql. Authentication stays in learning.student.
alter table public.questions
 add column if not exists submission_id uuid references public.submissions(id) on delete set null,
 add column if not exists question_no integer check (question_no > 0);
create index if not exists questions_attempt on public.questions(submission_id) where submission_id is not null;
create index if not exists submissions_student_set_latest on public.submissions(student_id,set_code,created_at desc,id desc);

-- Serialise new official submissions per student/set. A network retry using
-- the same request id is still handled by the existing unique receipt index.
create or replace function learning.check_homework_turn() returns trigger
language plpgsql set search_path='' security definer as $flow$
declare last_row record; started timestamptz; expected integer;
begin
 if new.study_scope->>'intent' is distinct from 'assigned' then return new; end if;
 perform pg_advisory_xact_lock(hashtextextended('learn:turn:'||new.student_id::text||'/'||new.set_code,0));
 if exists (select 1 from public.submissions where request_id=new.request_id) then return new; end if;
 select p.created_at,p.question_count into started,expected
 from public.problem_sets p join public.assignment_targets a on a.set_code=p.set_code
 join public.students s on s.name=a.student_name and s.archived_at is null
 where s.id=new.student_id and p.set_code=new.set_code;
 if not found then raise exception '과제 배정이 변경되었습니다.';end if;
 select id, wrong_questions into last_row from public.submissions
  where student_id=new.student_id and set_code=new.set_code and created_at>=started
  order by created_at desc,id desc limit 1;
 if found then
   if new.study_scope->>'parent_id' is distinct from last_row.id::text
     or new.study_scope->'question_nos' is distinct from last_row.wrong_questions then
     raise exception '최근 제출의 오답만 다시 풀 수 있습니다.';
   end if;
 elsif new.study_scope->>'parent_id' is not null or new.total is distinct from expected then
   raise exception '처음에는 과제 전체를 제출해 주세요.';
 end if;
 return new;
end;
$flow$;
revoke all on function learning.check_homework_turn() from public,anon,authenticated;
create trigger check_homework_turn before insert on public.submissions
for each row when (new.study_scope->>'intent'='assigned') execute function learning.check_homework_turn();

-- Do not overwrite first-score statistics with the score from a partial retry.
create function learning.work_feed(who uuid) returns jsonb
language sql stable set search_path='' as $flow$
 select coalesce(jsonb_agg(item||case when item->>'kind'='homework' and item->>'result' is not null and sub.id is not null
   then jsonb_build_object('review',jsonb_build_object('id',sub.id,'remaining',jsonb_array_length(sub.wrong_questions),
     'correct',sub.score,'total',sub.total,'submitted_at',sub.created_at,'retry',sub.study_scope->>'parent_id' is not null))
   else '{}'::jsonb end order by pos),'[]'::jsonb)
 from jsonb_array_elements(learning.feed(who)) with ordinality rows(item,pos)
 left join lateral (
   select r.id,r.wrong_questions,r.score,r.total,r.created_at,r.study_scope from public.submissions r
   where item->>'kind'='homework' and r.student_id=who and r.set_code=item->>'set_code'
    and r.created_at>=(item->'result'->>'submitted_at')::timestamptz
   order by r.created_at desc,r.id desc limit 1
 ) sub on true;
$flow$;
revoke all on function learning.work_feed(uuid) from public,anon,authenticated;

-- Return only the current student's own answers, never keys, other users,
-- request ids or raw teacher records. Old attempts may lack question numbers.
create function learning.work_records(who uuid, action text, d jsonb) returns jsonb
language plpgsql stable set search_path='' as $flow$
declare code text:=nullif(d->>'code',''); skipped int:=coalesce((d->>'offset')::int,0);
 packet jsonb;
begin
 if who is null or skipped not between 0 and 100000 or length(code)>300 then raise exception '제출 기록을 확인해 주세요.'; end if;
 if action='work_detail' then
   select jsonb_build_object('id',s.id,'set_code',s.set_code,'title',s.label,'submitted_at',s.created_at,
    'correct',s.score,'total',s.total,'wrong',s.wrong_questions,'answers',s.answers,
    'intent',s.study_scope->>'intent','retry',s.study_scope->>'parent_id' is not null,
    'numbers',coalesce(s.study_scope->'question_nos',
      (select jsonb_agg(q->'n' order by pos) from jsonb_array_elements(s.reasoning->'items') with ordinality t(q,pos))),
    'asked',coalesce((select jsonb_agg(distinct question_no) from public.questions q
       where q.student_id=who and q.submission_id=s.id and q.question_no is not null),'[]'::jsonb))
   into packet from public.submissions s where s.student_id=who and s.id=(d->>'id')::uuid;
   if packet is null then raise exception '내 제출 기록을 찾을 수 없어요.';end if;
   return packet;
 end if;
 select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(h) order by h.submitted_at desc,h.id desc),'[]'::jsonb)) into packet from (
   select s.id,s.set_code,s.label title,s.created_at submitted_at,s.score correct,s.total,
     s.study_scope->>'intent' intent, s.study_scope->>'parent_id' is not null retry
   from public.submissions s where s.student_id=who and (code is null or s.set_code=code)
   order by s.created_at desc,s.id desc limit 21 offset skipped
 ) h;
 return packet;
end;
$flow$;
revoke all on function learning.work_records(uuid,text,jsonb) from public,anon,authenticated;

-- Self-study is separate from graded assignments, class rank and the point ledger.
create table learning.quick_keys (
 id text primary key check (id ~ '^(idiom|sound)-[1-3]-[0-9]{2}$'),
 answer smallint not null check (answer between 1 and 4)
);
-- Initialize the same practice bank that ships for signed-out students.
-- These are the public self-check drills only, never classroom answer keys.
insert into learning.quick_keys (id,answer)
select key,value::smallint from jsonb_each_text('{"idiom-1-01":2,"idiom-1-02":4,"idiom-1-03":3,"idiom-1-04":1,"idiom-1-05":4,"idiom-1-06":2,"idiom-1-07":3,"idiom-1-08":1,"idiom-1-09":1,"idiom-1-10":2,"idiom-1-11":4,"idiom-1-12":3,"idiom-2-01":3,"idiom-2-02":4,"idiom-2-03":2,"idiom-2-04":1,"idiom-2-05":2,"idiom-2-06":1,"idiom-2-07":4,"idiom-2-08":4,"idiom-2-09":3,"idiom-2-10":2,"idiom-2-11":3,"idiom-2-12":1,"idiom-3-01":4,"idiom-3-02":2,"idiom-3-03":1,"idiom-3-04":3,"idiom-3-05":4,"idiom-3-06":4,"idiom-3-07":2,"idiom-3-08":3,"idiom-3-09":2,"idiom-3-10":1,"idiom-3-11":1,"idiom-3-12":3,"sound-1-01":1,"sound-1-02":2,"sound-1-03":4,"sound-1-04":3,"sound-1-05":3,"sound-1-06":1,"sound-1-07":2,"sound-1-08":4,"sound-1-09":2,"sound-1-10":1,"sound-1-11":4,"sound-1-12":3,"sound-2-01":3,"sound-2-02":2,"sound-2-03":1,"sound-2-04":4,"sound-2-05":3,"sound-2-06":4,"sound-2-07":1,"sound-2-08":2,"sound-2-09":2,"sound-2-10":3,"sound-2-11":4,"sound-2-12":1,"sound-3-01":1,"sound-3-02":4,"sound-3-03":3,"sound-3-04":2,"sound-3-05":1,"sound-3-06":3,"sound-3-07":2,"sound-3-08":4,"sound-3-09":2,"sound-3-10":1,"sound-3-11":3,"sound-3-12":4}'::jsonb);
create table learning.quick_answers (
 student_id uuid not null references public.students(id) on delete cascade,
 id text not null references learning.quick_keys(id),
 pick smallint not null check (pick between 1 and 4),
 updated_at timestamptz not null default now(),
 primary key(student_id,id)
);
alter table learning.quick_keys enable row level security;
alter table learning.quick_answers enable row level security;
revoke all on learning.quick_keys,learning.quick_answers from public,anon,authenticated;
create policy quick_keys_private on learning.quick_keys as restrictive for all to anon,authenticated using(false) with check(false);
create policy quick_answers_private on learning.quick_answers as restrictive for all to anon,authenticated using(false) with check(false);
create function learning.quick_study(who uuid, action text, d jsonb) returns jsonb
language plpgsql set search_path='' as $flow$
declare subject text:=d->>'kind'; qid text:=d->>'id'; choice int; expected int;
begin
 if who is null or subject is null or subject not in ('idiom','sound') then raise exception '학습 주제를 확인해 주세요.'; end if;
 if action='quick_progress' then
   return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'correct',a.pick=k.answer) order by a.id)
     from learning.quick_answers a join learning.quick_keys k on k.id=a.id
     where a.student_id=who and split_part(a.id,'-',1)=subject),'[]'::jsonb));
 end if;
 if action is distinct from 'quick_answer' or split_part(qid,'-',1) is distinct from subject or
   jsonb_typeof(d->'pick') is distinct from 'number' or d->>'pick' !~ '^[1-4]$'
 then raise exception '선택한 답을 확인해 주세요.';end if;
 choice:=(d->>'pick')::int;
 select k.answer into expected from learning.quick_keys k where k.id=qid;
 if not found then raise exception '문제를 다시 열어 주세요.';end if;
 insert into learning.quick_answers(student_id,id,pick) values(who,qid,choice)
 on conflict(student_id,id) do update set pick=excluded.pick,updated_at=now();
 return jsonb_build_object('ok',true,'correct',choice=expected);
end;
$flow$;
revoke all on function learning.quick_study(uuid,text,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION learning.dashboard(who uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if who is null then raise exception '학생 로그인이 필요해요.';end if;
 perform learning.sync_growth(who);
 return learning.progress(who)||jsonb_build_object(
  'thresholds',learning.level_thresholds(),
  'items',learning.work_feed(who),
  'bookmarks',learning.saved_questions(who),
  'classes',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name)
    from learning.classes c join learning.members m on c.id=m.class_id where student_id=who),'[]'),
  'feedback',coalesce((select jsonb_agg(to_jsonb(f) order by created_at desc) from
    (select id,body,created_at from learning.feedback where student_id=who order by created_at desc limit 10) f),'[]'),
  'literature',coalesce((select jsonb_agg(jsonb_build_object(
     'id',t.id,'kind','literature','title',t.title,'basic',t.basic,'count',jsonb_array_length(t.questions),
     'remaining',case when a.student_id is not null and t.active
       then cardinality(learning.literature_misses(t.questions,coalesce(a.retry_answers,a.answers))) else 0 end,
     'revision',coalesce(a.retry_revision,0),
     'result',case when a.student_id is not null then jsonb_build_object(
       'score',round(100.0*a.correct/a.total),'correct',a.correct,'total',a.total,'submitted_at',a.submitted_at) end)
     order by t.basic desc,t.sort_order,t.id)
    from learning.literature_sets t left join learning.literature_attempts a on a.set_id=t.id and a.student_id=who
    where t.active),'[]'),
  'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
     order by level desc) from learning.level_gifts where student_id=who),'[]'),
  -- Keep stale clients from showing any purchasable items during rollout.
  'balance',0,'prizes','[]'::jsonb,'claims','[]'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION learning.student(p_token text, p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 if p_action in ('work_history','work_detail','quick_progress','quick_answer') then
   if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>4096 then
     raise exception '요청 내용을 확인해 주세요.';end if;
   if p_action in ('work_history','work_detail') then return learning.work_records(who,p_action,p_data);end if;
   return learning.quick_study(who,p_action,p_data);
 end if;
 if p_action is null or p_action not in ('lit_mark','lit_book_open','lit_book_submit','open','submit','lit_open','lit_submit','lit_retry_open','lit_retry_submit') then
   raise exception '지원하지 않는 요청이에요.'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000 then
   raise exception '요청 내용을 확인해 주세요.'; end if;
 aid:=(p_data->>'id')::uuid;
 if p_action in ('lit_mark','lit_book_open','lit_book_submit') then
   return learning.bookmark_action(who,aid,p_action,p_data);
 end if;
 if p_action in ('lit_retry_open','lit_retry_submit') then
   outq:=learning.literature_retry(who,aid,p_data,p_action='lit_retry_submit');
   select t.questions into qs from learning.literature_sets t where t.id=aid;
   if p_action='lit_retry_open' then
      return learning.with_plates(qs,outq,p_data->>'reader');
   end if;
   return jsonb_set(outq,'{retry_result}',learning.with_plates(qs,outq->'retry_result',p_data->>'reader'));
 end if;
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
   if lit then return learning.with_plates(qs,jsonb_build_object('questions',outq),p_data->>'reader');end if;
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
   if qs->0 ? 'sheet' and (p_data->>'reader') is distinct from 'ox1' then
     raise exception '교재를 보려면 앱을 새로고침해 주세요.';
   end if;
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
$function$
;

