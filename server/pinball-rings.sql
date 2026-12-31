-- Apply after pinball-jellies.sql. Keep prior plays, awards, XP and gifts.
-- The existing 288 paths already list only the first touch per target per ball.
-- awardAt indexes these distinct hits, in order. Legacy counts cap at five.
create or replace function learning.jelly_state(who uuid) returns jsonb
 language sql stable set search_path=''
as $$
 select coalesce((
   select jsonb_build_object('hits',jsonb_build_array(
       least(5,(state#>>'{hits,0}')::integer),
       least(5,(state#>>'{hits,1}')::integer),
       least(5,(state#>>'{hits,2}')::integer)),
       'side',state->'side')
   from learning.pinball_jellies where student_id=who
 ),'{"hits":[0,0,0],"side":0}'::jsonb) || '{"goals":[6,6,6]}'::jsonb;
$$;

CREATE OR REPLACE FUNCTION learning.jelly_round(initial jsonb, slots smallint[], paths integer[])
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE STRICT
 SET search_path TO ''
AS $function$
declare
 board constant jsonb:=learning.jelly_paths();
 rewards constant integer[]:=array[1,2,3,5,10,5,3,2,1];
 counters integer[]:=array(select jsonb_array_elements_text(initial->'hits')::integer);
 goals integer[]:=array(select jsonb_array_elements_text(initial->'goals')::integer);
 side int:=(initial->>'side')::int;
 events jsonb:='[]'; awards jsonb; award_at jsonb; contacts jsonb; hit_no integer;
 i int; j int; boost int; extra int:=0; points int:=0;
begin
 for i in 1..cardinality(slots) loop
   if paths[i] is null or paths[i] not between 0 and 31 or paths[i]%2<>side
     then raise exception 'invalid launch path';end if;
   side:=1-side;
   boost:=1;
   contacts:=board->(slots[i]::int)->paths[i];
   awards:='[]'; award_at:='[]'; hit_no:=0;
   for j in select value::integer from jsonb_array_elements_text(contacts) loop
     counters[j+1]:=counters[j+1]+1;
     if counters[j+1]>=goals[j+1] then
       counters[j+1]:=0;
       awards:=awards||to_jsonb(j);
       award_at:=award_at||to_jsonb(hit_no);
       if j=0 then extra:=extra+10;
       else boost:=greatest(boost,case when j=1 then 5 else 10 end);end if;
     end if;
     hit_no:=hit_no+1;
   end loop;
   points:=points+rewards[slots[i]+1]*boost;
   events:=events||jsonb_build_object('path',paths[i],'boost',boost,'hits',contacts,'awards',awards,'awardAt',award_at);
 end loop;
 return jsonb_build_object('events',events,'points',points,'extra',extra,
   'state',jsonb_build_object('hits',counters,'side',side));
end;
$function$;

revoke all on function learning.jelly_state(uuid),
 learning.jelly_round(jsonb,smallint[],integer[]) from public, anon, authenticated;

-- Fixed reward for a first assignment submission. Quizzes still pay by question.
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
   select h.sid,'homework/'||h.id as source,h.submitted_at as earned_at,30 as balls
   from learning.hw_rows(who) h
   where (who is null or h.sid=who) and h.submitted_at is not null and h.total>0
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

 -- Either the third assignment or the point award can arrive last.
 -- An existing Lv.2 gift permanently satisfies the homework condition.
 -- This applies to *all* higher levels so other study cannot skip the gate.
 with eligible as (
   select s.id,coalesce(g.earned_at,h.third_at) as qualified_at
   from public.students s
   left join learning.level_gifts g on g.student_id=s.id and g.level=2
   left join learning.first_homeworks(who) h on h.sid=s.id
   where (who is null or s.id=who) and s.archived_at is null
     and (g.student_id is not null or h.third_at is not null)
 ), ledger as (
   select c.student_id,c.points,greatest(c.earned_at,e.qualified_at) as earned_at,
     sum(c.points) over (partition by c.student_id order by c.earned_at,c.source) as cumulative
   from learning.credits c join eligible e on e.id=c.student_id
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
revoke all on function learning.sync_growth(uuid) from public,anon,authenticated;
