-- Apply after study-growth.sql. The app only calls the existing authenticated
-- learn_student entry point. Spends and credits are committed together.
create table learning.pinball_awards (
 student_id uuid not null references public.students(id) on delete cascade,
 source text not null,
 earned_at timestamptz not null,
 balls integer not null check (balls > 0),
 primary key (student_id,source)
);
create table learning.pinball_plays (
 student_id uuid not null references public.students(id) on delete cascade,
 request_id uuid not null,
 played_at timestamptz not null,
 slots smallint[] not null check (cardinality(slots) between 1 and 50
   and array_ndims(slots)=1 and array_position(slots,null) is null
   and 0 <= all(slots) and 8 >= all(slots)),
 points integer not null check (points between cardinality(slots) and 10*cardinality(slots)),
 primary key (student_id,request_id)
);
alter table learning.pinball_awards enable row level security;
alter table learning.pinball_plays enable row level security;
revoke all on learning.pinball_awards, learning.pinball_plays from public,anon,authenticated;

create function learning.pinball_balance(who uuid) returns bigint
 language sql stable set search_path=''
as $$
 select coalesce((select sum(balls) from learning.pinball_awards where student_id=who),0)
      - coalesce((select sum(cardinality(slots)) from learning.pinball_plays where student_id=who),0);
$$;
revoke all on function learning.pinball_balance(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION learning.progress(who uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
   'pinball_balls',learning.pinball_balance(who),
   'xp',coalesce((select sum(points) from learning.credits where student_id=who),0),
   'level',coalesce((select max(level) from learning.level_gifts where student_id=who),1));
$function$
;

CREATE OR REPLACE FUNCTION learning.sync_growth(who uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if who is not null then
   perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 end if;
 -- A source that already paid XP before this migration never pays again.
 insert into learning.pinball_awards(student_id,source,earned_at,balls)
 select x.sid,x.source,x.earned_at,x.balls from (
   select h.sid,'homework/'||h.id as source,h.submitted_at as earned_at,h.total as balls
   from learning.hw_rows(who) h
   where (who is null or h.sid=who) and h.submitted_at is not null
    and not exists(select 1 from learning.guest_windows w where w.student_id=h.sid
      and h.submitted_at>=w.started and (w.ended is null or h.submitted_at<w.ended))
   -- Offline grades, assessments and corrections remain outside study rewards.
   union all
   select a.student_id,'literature/'||a.set_id,a.submitted_at,a.total
   from learning.literature_attempts a
   where who is null or a.student_id=who
 ) x join public.students s on s.id=x.sid and s.archived_at is null and nullif(s.pin,'') is not null
 where x.balls>0 and not exists (
   select 1 from learning.credits c where c.student_id=x.sid and c.source=x.source)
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
$function$
;

CREATE OR REPLACE FUNCTION learning.quick_study(who uuid, action text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 -- Serialize concurrent submissions and gift allocation for this student.
 perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 insert into learning.quick_answers(student_id,id,pick) values(who,qid,choice)
 on conflict(student_id,id) do update set pick=excluded.pick,updated_at=now();
 -- A changed answer updates review status, never the credit or its timestamp.
 insert into learning.pinball_awards(student_id,source,earned_at,balls)
 select who,'quick/'||qid,now(),1
 where not exists (select 1 from learning.credits c where c.student_id=who and c.source='quick/'||qid)
 on conflict(student_id,source) do nothing;
 perform learning.sync_growth(who);
 return jsonb_build_object('ok',true,'correct',choice=expected,
   'growth',learning.progress(who)||jsonb_build_object(
    'thresholds',learning.level_thresholds(),
    'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
       order by level desc) from learning.level_gifts where student_id=who),'[]'::jsonb)));
end;
$function$
;

CREATE OR REPLACE FUNCTION learning.bookmark_action(who uuid, aid uuid, act text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
 insert into learning.pinball_awards(student_id,source,earned_at,balls)
 select who,reward_key,now_at,1
 where not exists (select 1 from learning.credits c where c.student_id=who and c.source=reward_key)
 on conflict(student_id,source) do nothing;
 opened:=found;
 shown:=shown||jsonb_build_object('picked',picked,'answer',q->'answer','explanation',q->>'explanation');
 return learning.dashboard(who)||jsonb_build_object('bookmark_result',learning.with_plates(qs,
  jsonb_build_object('questions',jsonb_build_array(shown),'credited',opened),d->>'reader'));
end;
$function$
;

-- Each accepted byte represents one of 200 equiprobable tickets. Reject
-- 200..255 so that each ticket has exactly the same probability.
create function learning.pinball_slot(ticket integer) returns smallint
 language sql immutable strict set search_path=''
as $$
 select (case when ticket<0 or ticket>=200 then null
   when ticket<50 then 0 when ticket<80 then 1 when ticket<94 then 2
   when ticket<99 then 3 when ticket<101 then 4 when ticket<106 then 5
   when ticket<120 then 6 when ticket<150 then 7 else 8 end)::smallint;
$$;
revoke all on function learning.pinball_slot(integer) from public,anon,authenticated;

create function learning.pinball_play(who uuid, d jsonb) returns jsonb
 language plpgsql set search_path=''
as $$
declare
 rid uuid; n int; play learning.pinball_plays%rowtype; ticket int; slot smallint;
 rewards constant integer[]:=array[1,2,3,5,10,5,3,2,1];
begin
 if who is null or jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>512
   or jsonb_typeof(d->'count') is distinct from 'number' or d->>'count' !~ '^([1-9]|[1-4][0-9]|50)$'
   or jsonb_typeof(d->'request_id') is distinct from 'string'
   or d->>'request_id' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or d-'count'-'request_id'<>'{}'::jsonb then
   raise exception '핀볼 요청을 확인해 주세요.';
 end if;
 rid:=(d->>'request_id')::uuid;
 n:=(d->>'count')::int;
 perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 -- A retry is safe even after the very last ball was spent.
 select * into play from learning.pinball_plays p where p.student_id=who and p.request_id=rid;
 if found then
   if cardinality(play.slots)<>n then raise exception '이전 요청과 공 개수가 달라요.';end if;
 else
   if learning.pinball_balance(who)<n then raise exception '보유한 공이 부족해요.';end if;
   play.student_id:=who;
   play.request_id:=rid;
   play.played_at:=clock_timestamp();
   play.slots:='{}'::smallint[];
   play.points:=0;
   while cardinality(play.slots)<n loop
     ticket:=get_byte(extensions.gen_random_bytes(1),0);
     if ticket>=200 then continue;end if;
     slot:=learning.pinball_slot(ticket);
     play.slots:=array_append(play.slots,slot);
     play.points:=play.points+rewards[slot+1];
   end loop;
   insert into learning.pinball_plays select play.*;
   insert into learning.credits(student_id,source,earned_at,points)
   values(who,'pinball/'||rid,play.played_at,play.points);
   perform learning.sync_growth(who);
 end if;
 return jsonb_build_object('slots',play.slots,'points',play.points,
   'growth',learning.progress(who)||jsonb_build_object(
     'thresholds',learning.level_thresholds(),
     'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
       order by level desc) from learning.level_gifts where student_id=who),'[]'::jsonb)));
end;
$$;
revoke all on function learning.pinball_play(uuid,jsonb) from public,anon,authenticated;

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
 if p_action='pinball_play' then return learning.pinball_play(who,p_data); end if;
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
