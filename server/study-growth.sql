-- Apply after study-flow.sql and compact-literature.sql.
-- 258 literature + 36 sound + 36 idiom submissions = level 6.
CREATE OR REPLACE FUNCTION learning.level_thresholds()
 RETURNS integer[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select array[0,20,60,120,210,330,480,660,900,1200]::integer[];
$function$;
revoke all on function learning.level_thresholds() from public, anon, authenticated;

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
 insert into learning.credits(student_id,source,earned_at,points)
 values(who,'quick/'||qid,now(),1)
 on conflict(student_id,source) do nothing;
 perform learning.sync_growth(who);
 return jsonb_build_object('ok',true,'correct',choice=expected,
   'growth',learning.progress(who)||jsonb_build_object(
    'thresholds',learning.level_thresholds(),
    'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
       order by level desc) from learning.level_gifts where student_id=who),'[]'::jsonb)));
end;
$function$;
revoke all on function learning.quick_study(uuid,text,jsonb) from public,anon,authenticated;

-- Existing drills only retained the last submission time. Use that recorded
-- date for historical entries. A replay cannot overwrite any earlier credit.
do $backfill$
declare sid uuid;
begin
 for sid in select distinct a.student_id from learning.quick_answers a
   join public.students s on s.id=a.student_id where s.archived_at is null order by 1
 loop
   perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||sid::text,0));
   insert into learning.credits(student_id,source,earned_at,points)
   select sid,'quick/'||a.id,a.updated_at,1 from learning.quick_answers a where a.student_id=sid
   on conflict(student_id,source) do nothing;
   perform learning.sync_growth(sid);
 end loop;
end;
$backfill$;
