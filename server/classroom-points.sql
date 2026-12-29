-- Apply after literature-bookmarks.sql. Retain existing grades, credits and gifts.
CREATE OR REPLACE FUNCTION learning.sync_growth(who uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if who is not null then
   perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 end if;
 insert into learning.credits(student_id,source,earned_at,points)
 select x.sid,x.source,x.earned_at,x.points from (
   select h.sid,'homework/'||h.id as source,h.submitted_at as earned_at,
     -- Use the first eligible submission time, even if reconciled much later.
     case when h.submitted_at >= timestamptz '2026-12-29 20:23:01.464195+09' then 30 else 1 end as points
   from learning.hw_rows(who) h
   where (who is null or h.sid=who) and h.submitted_at is not null
    and not exists(select 1 from learning.guest_windows w where w.student_id=h.sid
      and h.submitted_at>=w.started and (w.ended is null or h.submitted_at<w.ended))
   -- In-class tests, including manually entered scores, and review quizzes do not earn XP.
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
$function$;
revoke all on function learning.sync_growth(uuid) from public,anon,authenticated;
