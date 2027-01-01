-- Apply after pinball-year.sql. Only future releases use the new odds.
-- The two sides mirror each other: 69,14,10,2,10,2,10,14,69 of 200.
-- 374 / 200 = 1.87 base points. Leave all 288 paths and the counters intact.
create or replace function learning.pinball_slot(ticket integer) returns smallint
 language sql immutable strict set search_path=''
as $$
 select (case when ticket<0 or ticket>=200 then null
   when ticket<69 then 0 when ticket<83 then 1 when ticket<93 then 2
   when ticket<95 then 3 when ticket<105 then 4 when ticket<107 then 5
   when ticket<117 then 6 when ticket<131 then 7 else 8 end)::smallint;
$$;
revoke all on function learning.pinball_slot(integer) from public, anon, authenticated;

-- Preserve the existing four-choice courses and their history. Spelling
-- uses two stable choices and ten groups of ten independent IDs.
alter table learning.quick_keys drop constraint quick_keys_id_check,
 add constraint quick_keys_id_check check (
  id ~ '^(idiom|sound)-[1-3]-[0-9]{2}$' or
  (id ~ '^spelling-([1-9]|10)-(0[1-9]|10)$' and answer in (1,2))
 );
insert into learning.quick_keys(id,answer) values
  ('spelling-1-01',1),
  ('spelling-1-02',1),
  ('spelling-1-03',2),
  ('spelling-1-04',1),
  ('spelling-1-05',1),
  ('spelling-1-06',2),
  ('spelling-1-07',2),
  ('spelling-1-08',2),
  ('spelling-1-09',1),
  ('spelling-1-10',2),
  ('spelling-2-01',1),
  ('spelling-2-02',1),
  ('spelling-2-03',2),
  ('spelling-2-04',2),
  ('spelling-2-05',1),
  ('spelling-2-06',1),
  ('spelling-2-07',2),
  ('spelling-2-08',2),
  ('spelling-2-09',1),
  ('spelling-2-10',2),
  ('spelling-3-01',2),
  ('spelling-3-02',2),
  ('spelling-3-03',1),
  ('spelling-3-04',2),
  ('spelling-3-05',1),
  ('spelling-3-06',2),
  ('spelling-3-07',1),
  ('spelling-3-08',2),
  ('spelling-3-09',1),
  ('spelling-3-10',1),
  ('spelling-4-01',2),
  ('spelling-4-02',2),
  ('spelling-4-03',2),
  ('spelling-4-04',2),
  ('spelling-4-05',1),
  ('spelling-4-06',1),
  ('spelling-4-07',1),
  ('spelling-4-08',1),
  ('spelling-4-09',1),
  ('spelling-4-10',2),
  ('spelling-5-01',1),
  ('spelling-5-02',2),
  ('spelling-5-03',2),
  ('spelling-5-04',2),
  ('spelling-5-05',1),
  ('spelling-5-06',2),
  ('spelling-5-07',1),
  ('spelling-5-08',2),
  ('spelling-5-09',1),
  ('spelling-5-10',1),
  ('spelling-6-01',1),
  ('spelling-6-02',1),
  ('spelling-6-03',2),
  ('spelling-6-04',1),
  ('spelling-6-05',2),
  ('spelling-6-06',2),
  ('spelling-6-07',1),
  ('spelling-6-08',2),
  ('spelling-6-09',1),
  ('spelling-6-10',2),
  ('spelling-7-01',1),
  ('spelling-7-02',1),
  ('spelling-7-03',2),
  ('spelling-7-04',2),
  ('spelling-7-05',2),
  ('spelling-7-06',2),
  ('spelling-7-07',1),
  ('spelling-7-08',2),
  ('spelling-7-09',1),
  ('spelling-7-10',1),
  ('spelling-8-01',1),
  ('spelling-8-02',2),
  ('spelling-8-03',1),
  ('spelling-8-04',1),
  ('spelling-8-05',2),
  ('spelling-8-06',2),
  ('spelling-8-07',1),
  ('spelling-8-08',1),
  ('spelling-8-09',2),
  ('spelling-8-10',2),
  ('spelling-9-01',2),
  ('spelling-9-02',1),
  ('spelling-9-03',1),
  ('spelling-9-04',2),
  ('spelling-9-05',1),
  ('spelling-9-06',2),
  ('spelling-9-07',1),
  ('spelling-9-08',2),
  ('spelling-9-09',2),
  ('spelling-9-10',1),
  ('spelling-10-01',2),
  ('spelling-10-02',1),
  ('spelling-10-03',2),
  ('spelling-10-04',2),
  ('spelling-10-05',1),
  ('spelling-10-06',1),
  ('spelling-10-07',1),
  ('spelling-10-08',2),
  ('spelling-10-09',2),
  ('spelling-10-10',1);

CREATE OR REPLACE FUNCTION learning.quick_study(who uuid, action text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare subject text:=d->>'kind'; qid text:=d->>'id'; choice int; expected int;
begin
 if who is null or subject is null or subject not in ('idiom','sound','spelling') then raise exception '학습 주제를 확인해 주세요.'; end if;
 if action='quick_progress' then
   return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'correct',a.pick=k.answer) order by a.id)
     from learning.quick_answers a join learning.quick_keys k on k.id=a.id
     where a.student_id=who and split_part(a.id,'-',1)=subject),'[]'::jsonb));
 end if;
 if action is distinct from 'quick_answer' or split_part(qid,'-',1) is distinct from subject or
   jsonb_typeof(d->'pick') is distinct from 'number' or d->>'pick' !~ '^[1-4]$'
   or (subject='spelling' and d->>'pick' not in ('1','2'))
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
$function$;

revoke all on function learning.quick_study(uuid,text,jsonb) from public,anon,authenticated;
