-- Apply after pinball-rings.sql. No changes to any ledger or past unlocks.
-- Nine increasing gaps: 600 points, then 230 more per level. Expected points
-- after 50 assignments + 300 quiz questions with all free balls: 13,679.
-- The existing Lv.2 gate remains. There is no additional submission quota.
CREATE OR REPLACE FUNCTION learning.level_thresholds()
 RETURNS integer[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select array[0,600,1430,2490,3780,5300,7050,9030,11240,13680]::integer[];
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
   -- Preserve lookups for a saved request under the old limit. Only new
   -- launches can spend balls, with a cap of ten per request.
   if n>10 then raise exception '한 번에 공 10개까지 발사할 수 있어요.';end if;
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

revoke all on function learning.level_thresholds(), learning.pinball_play(uuid,jsonb)
 from public, anon, authenticated;
