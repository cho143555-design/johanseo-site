-- Apply after literature-ox.sql. Positions are one-based in the immutable
-- original set, including in partial corrections and multi-question extracts.
create table learning.literature_bookmarks (
 student_id uuid not null references public.students on delete cascade,
 set_id uuid not null references learning.literature_sets,
 position_no int not null check(position_no between 1 and 45),
 saved boolean not null default true,
 saved_at timestamptz not null default clock_timestamp(),
 reviews int not null default 0 check(reviews>=0),
 last_choice smallint check(last_choice in (1,2)),
 reviewed_at timestamptz,
 primary key(student_id,set_id,position_no)
);
alter table learning.literature_bookmarks enable row level security;
revoke all on learning.literature_bookmarks from public,anon,authenticated;

create function learning.saved_questions(who uuid)
returns jsonb language sql stable set search_path='' as $fn$
 select coalesce(jsonb_agg(
  jsonb_build_object('id',m.set_id,'number',m.position_no,'reviews',m.reviews,
   'prompt',s.questions->(m.position_no-1)->>'prompt',
   'reviewed_at',m.reviewed_at,'saved_at',m.saved_at)
  order by m.saved_at desc,m.set_id,m.position_no),'[]'::jsonb)
 from learning.literature_bookmarks m join learning.literature_sets s on s.id=m.set_id
 where m.student_id=who and m.saved and s.active and s.questions->0 ? 'sheet';
$fn$;
revoke all on function learning.saved_questions(uuid) from public,anon,authenticated;

create or replace function learning.level_thresholds() returns integer[]
 language sql immutable set search_path='' as $fn$
 select array(select 30*n*(n+1) from generate_series(0,9) n order by n);
$fn$;
revoke all on function learning.level_thresholds() from public,anon,authenticated;

-- Reconcile on both dashboards so that an offline mark or homework submission
-- counts even if the teacher checks gifts before the student's next sign-in.
-- A null owner is reserved for the internal teacher dashboard.
create or replace function learning.sync_growth(who uuid)
 returns void language plpgsql set search_path='' as $fn$
begin
 if who is not null then
   perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 end if;
 insert into learning.credits(student_id,source,earned_at,points)
 select x.sid,x.source,x.earned_at,x.points from (
   select h.sid,'homework/'||h.id as source,h.submitted_at as earned_at,1 as points from learning.hw_rows(who) h
   where (who is null or h.sid=who) and h.submitted_at is not null
    and not exists(select 1 from learning.guest_windows w where w.student_id=h.sid
      and h.submitted_at>=w.started and (w.ended is null or h.submitted_at<w.ended))
   union all
   select a.student_id,t.kind||'/'||t.id,a.submitted_at,1
   from learning.attempts a join learning.activities t on t.id=a.activity_id
   where who is null or a.student_id=who
   union all
   select a.student_id,'literature/'||a.set_id,a.submitted_at,
          case when t.questions->0 ? 'sheet' then a.total else 1 end
   from learning.literature_attempts a join learning.literature_sets t on t.id=a.set_id
   where who is null or a.student_id=who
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


-- Reconcile the original textbook credits once if a submission raced the
-- rollout. Leave archived exercises, other subjects and past gifts intact.
update learning.credits c set points=a.total
from learning.literature_attempts a join learning.literature_sets s on s.id=a.set_id
where c.student_id=a.student_id and c.source='literature/'||a.set_id
  and s.questions->0 ? 'sheet' and c.points=1 and a.total>1;

create or replace function learning.dashboard(who uuid) returns jsonb language plpgsql set search_path='' as $fn$
begin
 if who is null then raise exception '학생 로그인이 필요해요.';end if;
 perform learning.sync_growth(who);
 return learning.progress(who)||jsonb_build_object(
  'thresholds',learning.level_thresholds(),
  'items',learning.feed(who),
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
    where t.active or a.student_id is not null),'[]'),
  'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
     order by level desc) from learning.level_gifts where student_id=who),'[]'),
  -- Keep stale clients from showing any purchasable items during rollout.
  'balance',0,'prizes','[]'::jsonb,'claims','[]'::jsonb);
end;
$fn$;
revoke all on function learning.dashboard(uuid) from public,anon,authenticated;

-- These routines are called exclusively after the existing session check.
create function learning.bookmark_action(who uuid, aid uuid, act text, d jsonb)
returns jsonb language plpgsql set search_path='' as $fn$
declare qs jsonb; q jsonb; pos int; picked int; rev int; latest jsonb;
 shown jsonb; now_at timestamptz; reward_key text; opened boolean;
begin
 if jsonb_typeof(d->'number') is distinct from 'number' or d->>'number' !~ '^[1-9][0-9]?$' then
  raise exception '문항 번호를 확인해 주세요.';
 end if;
 pos:=(d->>'number')::int;
 select s.questions into qs from learning.literature_sets s where s.id=aid and s.active for share;
 q:=qs->(pos-1);
 if q is null or not (q ? 'sheet') or q->'options' is distinct from '["O","X"]'::jsonb then
  raise exception '현재 열 수 없는 문항이에요.';
 end if;
 if act='lit_mark' then
   if jsonb_typeof(d->'saved') is distinct from 'boolean' then raise exception '저장할 상태를 확인해 주세요.';end if;
   if d->'saved'='true'::jsonb then
    insert into learning.literature_bookmarks as m(student_id,set_id,position_no)
    values(who,aid,pos)
    on conflict(student_id,set_id,position_no) do update
     set saved=true,saved_at=clock_timestamp() where not m.saved;
   else
    update learning.literature_bookmarks set saved=false
     where student_id=who and set_id=aid and position_no=pos and saved;
   end if;
   return jsonb_build_object('bookmarks',learning.saved_questions(who));
 end if;
 -- A student may save a question while reading, but must submit the original
 -- set before this endpoint can reveal feedback or award a review credit.
 select reviews into rev from learning.literature_bookmarks
  where student_id=who and set_id=aid and position_no=pos and saved for update;
 if not found then raise exception '북마크가 해제된 문항이에요. 목록을 새로고침해 주세요.'; end if;
 select coalesce(a.retry_answers,a.answers) into latest from learning.literature_attempts a
  where a.student_id=who and a.set_id=aid for update;
 if not found then raise exception '먼저 이 문항이 있는 회차를 제출해 주세요.';end if;
 shown:=jsonb_build_object('number',pos,'prompt',q->'prompt','options',q->'options');
 if act='lit_book_open' then
   return learning.with_plates(qs,jsonb_build_object('revision',rev,'questions',jsonb_build_array(shown)),d->>'reader');
 end if;
 if act is distinct from 'lit_book_submit' or d->'revision' is distinct from to_jsonb(rev) then
  raise exception '이미 다른 화면에서 제출했어요. 북마크 목록을 새로고침해 주세요.';
 end if;
 if d->'pick' is null or d->'pick' not in ('1'::jsonb,'2'::jsonb) then
  raise exception 'O 또는 X를 선택해 주세요.';
 end if;
 picked:=(d->>'pick')::numeric::int;
 now_at:=clock_timestamp();
 update learning.literature_bookmarks set reviews=reviews+1,last_choice=picked,reviewed_at=now_at
  where student_id=who and set_id=aid and position_no=pos;
 -- A successful review also clears a pending correction. Keep the original
 -- grade intact and invalidate any stale correction in another open tab.
 if q->'answer'=to_jsonb(picked) and latest->(pos-1) is distinct from to_jsonb(picked) then
  update learning.literature_attempts
     set retry_revision=retry_revision+1,retry_answers=jsonb_set(latest,array[(pos-1)::text],to_jsonb(picked))
   where student_id=who and set_id=aid;
 end if;
 -- Credit the same original question once each Seoul calendar day. The
 -- unique ledger key survives removal, re-saving, and parallel devices.
 reward_key:='literature-review/'||aid||'/'||pos||'/'||to_char(now_at at time zone 'Asia/Seoul','YYYYMMDD');
 insert into learning.credits(student_id,source,earned_at,points) values(who,reward_key,now_at,1)
 on conflict(student_id,source) do nothing;
 opened:=found;
 shown:=shown||jsonb_build_object('picked',picked,'answer',q->'answer','explanation',q->>'explanation');
 return learning.dashboard(who)||jsonb_build_object('bookmark_result',learning.with_plates(qs,
  jsonb_build_object('questions',jsonb_build_array(shown),'credited',opened),d->>'reader'));
end;
$fn$;
revoke all on function learning.bookmark_action(uuid,uuid,text,jsonb) from public,anon,authenticated;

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
$fn$;
revoke all on function learning.student(text,text,jsonb) from public,anon,authenticated;
grant execute on function learning.student(text,text,jsonb) to anon,authenticated;

notify pgrst, 'reload schema';
