-- After growth.sql. Sets are immutable editions, so a question is identified
-- by its set and its ordinal. The first answers, grade, and XP stay intact.
alter table learning.literature_sets add column basic boolean not null default false;
alter table learning.literature_attempts
 add column retry_revision integer not null default 0 check (retry_revision >= 0),
 add column retry_answers jsonb,
 add constraint consistent_literature_revision check (
  (retry_revision=0 and retry_answers is null) or
  (retry_revision>0 and retry_answers is not null and jsonb_typeof(retry_answers)='array'
     and jsonb_array_length(retry_answers)=total)
 );

-- Compute against the latest choices, using the first answers for old records.
-- The client cannot propose question ids, the set of misses, or a student id.
create function learning.literature_misses(qs jsonb, choices jsonb)
 returns integer[] language sql immutable strict set search_path='' as $fn$
 select array(
   select p::int from jsonb_array_elements(qs) with ordinality as e(q,p)
    where (q->'answer') is distinct from (choices->(p::int-1)) order by p
 );
$fn$;
revoke all on function learning.literature_misses(jsonb,jsonb) from public,anon,authenticated;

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
     'id',t.id,'kind','literature','title',t.title,'basic',t.basic,'count',jsonb_array_length(t.questions),
     'remaining',case when a.student_id is not null and t.active
       then cardinality(learning.literature_misses(t.questions,coalesce(a.retry_answers,a.answers))) else 0 end,
     'revision',coalesce(a.retry_revision,0),
     'result',case when a.student_id is not null then jsonb_build_object(
       'score',round(100.0*a.correct/a.total),'correct',a.correct,'total',a.total,'submitted_at',a.submitted_at) end)
     order by t.basic desc,t.sort_order,t.id)
    from learning.literature_sets t left join learning.literature_attempts a on a.set_id=t.id and a.student_id=who
    where t.active or a.student_id is not null),'[]'),
  'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
     order by level desc) from learning.level_gifts where student_id=who),'[]'),
  -- Keep stale clients from showing any purchasable items during rollout.
  'balance',0,'prizes','[]'::jsonb,'claims','[]'::jsonb);
end;
$fn$;
revoke all on function learning.dashboard(uuid) from public,anon,authenticated;

create function learning.literature_retry(who uuid, aid uuid, d jsonb, grading boolean)
 returns jsonb language plpgsql set search_path='' as $fn$
declare
 qs jsonb; latest jsonb; rev int; missed int[]; pos int; j int:=0;
 q jsonb; picked jsonb; rowq jsonb; outq jsonb:='[]'; marks int:=0;
begin
 -- Serialize submissions for this account and set. Revision also prevents
 -- an old browser tab's answer array from grading a different subset.
 select s.questions,coalesce(a.retry_answers,a.answers),a.retry_revision
    into qs,latest,rev
    from learning.literature_attempts a join learning.literature_sets s on s.id=a.set_id
    where a.student_id=who and a.set_id=aid and s.active
    for update of a for share of s;
 if not found then raise exception '첫 풀이를 마친 뒤에 오답을 풀 수 있어요.'; end if;
 missed:=learning.literature_misses(qs,latest);
 if cardinality(missed)=0 then raise exception '다시 풀 오답이 없어요. 목록을 새로고침해 주세요.'; end if;
 if grading then
    if d->'revision' is distinct from to_jsonb(rev) then
      raise exception '복습 기록이 바뀌었어요. 새로고침 후 남은 문제를 확인해 주세요.';
    end if;
    if jsonb_typeof(d->'answers') is distinct from 'array'
        or jsonb_array_length(d->'answers') is distinct from cardinality(missed) then
      raise exception '오답 문항의 답을 모두 골라 주세요.';
    end if;
 end if;
 foreach pos in array missed loop
   q:=qs->(pos-1);
   rowq:=jsonb_build_object('number',pos,'prompt',q->>'prompt','options',q->'options');
   if grading then
     picked:=(d->'answers')->j;
     if jsonb_typeof(picked) is distinct from 'number' or picked::text !~ '^[1-5]$'
       or picked::int>jsonb_array_length(q->'options') then raise exception '선택한 답을 확인해 주세요.'; end if;
     latest:=jsonb_set(latest,array[(pos-1)::text],picked,false);
     if picked=q->'answer' then marks:=marks+1; end if;
     rowq:=rowq||jsonb_build_object('picked',picked,'answer',q->'answer','explanation',q->>'explanation');
   end if;
   outq:=outq||jsonb_build_array(rowq);
   j:=j+1;
 end loop;
 if not grading then return jsonb_build_object('questions',outq,'revision',rev);end if;
 update learning.literature_attempts set retry_answers=latest,retry_revision=rev+1
   where student_id=who and set_id=aid;
 return learning.dashboard(who)||jsonb_build_object('retry_result',
    jsonb_build_object('questions',outq,'correct',marks,'total',j));
end;
$fn$;
revoke all on function learning.literature_retry(uuid,uuid,jsonb,boolean) from public,anon,authenticated;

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
 if p_action is null or p_action not in ('open','submit','lit_open','lit_submit','lit_retry_open','lit_retry_submit') then
   raise exception '지원하지 않는 요청이에요.'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000 then
   raise exception '요청 내용을 확인해 주세요.'; end if;
 aid:=(p_data->>'id')::uuid;
 if p_action in ('lit_retry_open','lit_retry_submit') then
   return learning.literature_retry(who,aid,p_data,p_action='lit_retry_submit');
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

notify pgrst, 'reload schema';
