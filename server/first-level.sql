-- Apply after pinball-levels.sql. No change to existing credits, ball
-- awards, plays or gifts. Keep the 50-point step between successive gaps.
CREATE OR REPLACE FUNCTION learning.level_thresholds()
 RETURNS integer[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select array[0,225,500,825,1200,1625,2100,2625,3200,3825]::integer[];
$function$;

-- Homework awards already reflect the first full assigned submission,
-- excluding guests and corrections. Include pre-pinball homework credits.
-- Group by source so a set is only ever counted once across both ledgers.
create function learning.first_homeworks(who uuid)
 returns table(sid uuid, submitted integer, third_at timestamptz)
 language sql stable set search_path=''
as $$
 with assignments as (
  select student_id,source,min(earned_at) as completed_at from (
    select student_id,source,earned_at from learning.pinball_awards
      where source like 'homework/%' and (who is null or student_id=who)
    union all
    select student_id,source,earned_at from learning.credits
      where source like 'homework/%' and (who is null or student_id=who)
  ) history group by student_id,source
 ), numbered as (
  select student_id,completed_at,
    row_number() over (partition by student_id order by completed_at,source) as seq
  from assignments
 )
 select student_id,count(*)::integer,max(completed_at) filter(where seq=3)
 from numbered where seq<=3 group by student_id;
$$;
revoke all on function learning.first_homeworks(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION learning.progress(who uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
   'level2_required',3,
   'level2_homeworks',coalesce((select submitted from learning.first_homeworks(who) where sid=who),0),
   'pinball_balls',learning.pinball_balance(who),
   'xp',coalesce((select sum(points) from learning.credits where student_id=who),0),
   'level',coalesce((select max(level) from learning.level_gifts where student_id=who),1));
$function$;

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
$function$;
