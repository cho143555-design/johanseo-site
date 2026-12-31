-- Apply after first-level.sql. Only the authenticated student RPC grants
-- a round; the client sends the count and an idempotency key, never hits.
alter table learning.pinball_plays add column events jsonb;
alter table learning.pinball_plays drop constraint pinball_plays_check,
 add constraint pinball_boosted_points check (points between cardinality(slots) and 100*cardinality(slots)),
 add constraint pinball_event_count check (events is null or
   (jsonb_typeof(events)='array' and jsonb_array_length(events)=cardinality(slots)));
create table learning.pinball_jellies (
 student_id uuid primary key references public.students(id) on delete cascade,
 state jsonb not null check (jsonb_array_length(state->'hits')=3
   and state->>'side' in ('0','1'))
);
alter table learning.pinball_jellies enable row level security;
revoke all on learning.pinball_jellies from public,anon,authenticated;

create function learning.jelly_state(who uuid) returns jsonb language sql stable set search_path=''
as $$
 select coalesce((select state from learning.pinball_jellies where student_id=who),
   '{"hits":[0,0,0],"side":0}'::jsonb) || '{"goals":[5,15,30]}'::jsonb;
$$;
revoke all on function learning.jelly_state(uuid) from public,anon,authenticated;

-- Same indexed contacts as PinballBoard.plans. Each group has 32 tested
-- trajectories for the target pocket. Even indices launch from the left.
create function learning.jelly_paths() returns jsonb language sql immutable set search_path=''
as $$
 select '[
  [[],[1,2,0],[2],[],[],[0],[],[0],[0],[1],[2],[0],[],[],[0],[0],[0],[],[],[2],[],[2],[],[1,0],[0],[0],[0,2],[],[0],[2],[0],[0]],
  [[0,2],[0,2],[0],[],[],[1,2],[0],[1,2],[],[1],[],[1],[],[1,2],[0],[1,2],[0],[1,2],[],[],[],[2,0],[],[0],[0],[0],[0,2],[1,2],[0],[2],[0],[1,2]],
  [[],[2],[],[],[0],[1],[],[1],[0],[1,2],[],[2],[0],[2],[0],[1],[0,2],[],[2],[],[0],[1,2],[],[1],[],[1,2],[0],[2],[],[1,2],[0,2],[2]],
  [[],[1,2,0],[0,2],[1,2,0],[0],[1],[0],[0],[],[1],[0],[2],[0],[1,2],[0],[1,2,0],[],[2],[0],[2],[0,2],[1,2],[2,1],[0],[],[2],[0,2],[2],[0,2],[2],[0],[]],
  [[0,2],[2],[1],[1],[],[1],[],[],[1,2],[1],[2,0],[1,2],[0],[],[],[1],[0],[0],[],[],[],[1,2,0],[0],[0],[],[1,2],[0,2],[1,2],[],[2,0],[0],[1]],
  [[0,2,1],[1],[0,2],[0,2,1],[0],[],[0,2],[1,2],[2],[1,2],[0,2,1],[],[0,2],[1,2],[0,2],[2],[2],[1],[0,2,1],[1,2],[2],[1],[0,2],[1],[2],[0],[0],[],[],[],[0,2],[]],
  [[0,1,2],[1,2],[1],[],[2],[],[0,2,1],[],[0],[],[],[1],[1],[0,2],[2],[1],[2,1],[],[0,2],[1],[2],[],[2,1],[1],[2],[1,2],[2,1],[],[0],[2],[],[]],
  [[0,1,2],[],[2],[1,2],[0,2],[1],[],[1,2],[0,2],[1,2],[0,2],[1],[],[],[2,0],[],[1],[],[0,2],[1],[],[1],[0,2],[],[2],[1],[],[],[2],[1],[0,2],[]],
  [[1],[],[0],[1],[0,2],[1],[0,2],[],[],[1],[],[1],[0],[1,2],[2],[],[1],[1],[0,1],[1],[0,2],[],[1],[1],[0,2,1],[1],[0,2],[1],[0,1],[],[],[1]]
 ]'::jsonb;
$$;
revoke all on function learning.jelly_paths() from public,anon,authenticated;

-- Apply effects in launch order, regardless of the animation speed. Each
-- jelly can increment at most once per ball. Apply a completed multiplier
-- to this ball only, using the larger one if both complete on one ball.
create function learning.jelly_round(initial jsonb, slots smallint[], paths integer[]) returns jsonb
 language plpgsql immutable strict set search_path=''
as $$
declare
 board constant jsonb:=learning.jelly_paths();
 rewards constant integer[]:=array[1,2,3,5,10,5,3,2,1];
 counters integer[]:=array(select jsonb_array_elements_text(initial->'hits')::integer);
 goals integer[]:=array(select jsonb_array_elements_text(initial->'goals')::integer);
 side int:=(initial->>'side')::int;
 events jsonb:='[]'; awards jsonb; contacts jsonb;
 i int; j int; boost int; extra int:=0; points int:=0;
begin
 for i in 1..cardinality(slots) loop
   if paths[i] is null or paths[i] not between 0 and 31 or paths[i]%2<>side
     then raise exception 'invalid launch path';end if;
   side:=1-side;
   boost:=1;
   contacts:=board->(slots[i]::int)->paths[i];
   awards:='[]';
   for j in select value::integer from jsonb_array_elements_text(contacts) loop
     counters[j+1]:=counters[j+1]+1;
     if counters[j+1]>=goals[j+1] then
       counters[j+1]:=0;
       awards:=awards||to_jsonb(j);
       if j=0 then extra:=extra+1;
       else boost:=greatest(boost,case when j=1 then 5 else 10 end);end if;
     end if;
   end loop;
   points:=points+rewards[slots[i]+1]*boost;
   events:=events||jsonb_build_object('path',paths[i],'boost',boost,'hits',contacts,'awards',awards);
 end loop;
 return jsonb_build_object('events',events,'points',points,'extra',extra,
   'state',jsonb_build_object('hits',counters,'side',side));
end;
$$;
revoke all on function learning.jelly_round(jsonb,smallint[],integer[]) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION learning.progress(who uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
   'level2_required',3,
   'level2_homeworks',coalesce((select submitted from learning.first_homeworks(who) where sid=who),0),
   'pinball_state',learning.jelly_state(who),
   'pinball_balls',learning.pinball_balance(who),
   'xp',coalesce((select sum(points) from learning.credits where student_id=who),0),
   'level',coalesce((select max(level) from learning.level_gifts where student_id=who),1));
$function$;

CREATE OR REPLACE FUNCTION learning.pinball_play(who uuid, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 rid uuid; n int; play learning.pinball_plays%rowtype; ticket int; slot smallint;
 current_state jsonb; result jsonb; paths integer[]:='{}'; side int;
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
   current_state:=learning.jelly_state(who);
   side:=(current_state->>'side')::int;
   while cardinality(play.slots)<n loop
     ticket:=get_byte(extensions.gen_random_bytes(1),0);
     if ticket>=200 then continue;end if;
     slot:=learning.pinball_slot(ticket);
     play.slots:=array_append(play.slots,slot);
     paths:=array_append(paths,side+2*(get_byte(extensions.gen_random_bytes(1),0)%16));
     side:=1-side;
   end loop;
   result:=learning.jelly_round(current_state,play.slots,paths);
   play.events:=result->'events';
   play.points:=(result->>'points')::int;
   insert into learning.pinball_plays select play.*;
   insert into learning.pinball_jellies(student_id,state) values(who,result->'state')
    on conflict(student_id) do update set state=excluded.state;
   if (result->>'extra')::integer>0 then
    insert into learning.pinball_awards(student_id,source,earned_at,balls)
    values(who,'jelly/'||rid,play.played_at,(result->>'extra')::int);
   end if;
   insert into learning.credits(student_id,source,earned_at,points)
   values(who,'pinball/'||rid,play.played_at,play.points);
   perform learning.sync_growth(who);
 end if;
 return jsonb_build_object('slots',play.slots,'points',play.points,'events',play.events,
   'growth',learning.progress(who)||jsonb_build_object(
     'thresholds',learning.level_thresholds(),
     'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
       order by level desc) from learning.level_gifts where student_id=who),'[]'::jsonb)));
end;
$function$;
