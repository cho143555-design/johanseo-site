-- Course rewards are spendable balls only. Points are earned at play time.
alter table private.study_access drop constraint study_access_points_check;
update private.study_access set points=0, balls=2;
alter table private.study_access add constraint study_access_points_check check(points=0);
CREATE OR REPLACE FUNCTION private.study_action(who uuid, act text, d jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare a private.study_access%rowtype; row_id integer; q jsonb; choice integer;
 rid uuid; prior private.study_log%rowtype; ok boolean; paid boolean:=false;
begin
 select * into a from private.study_access where student_id=who for share;
 if not found then raise exception '지원하지 않는 요청이에요.';end if;
 if act='personal_list' and d='{}'::jsonb then
   return jsonb_build_object('personal',private.study_summary(who),'questions',private.study_list(who,false));
 end if;
 if act is distinct from 'personal_answer' or jsonb_typeof(d) is distinct from 'object'
    or octet_length(d::text)>512 or d - 'id' - 'pick' - 'request_id' <> '{}'::jsonb
    or jsonb_typeof(d->'id') is distinct from 'number' or (d->>'id')!~'^[1-9][0-9]{0,7}$'
    or jsonb_typeof(d->'pick') is distinct from 'number' or d->>'pick' !~ '^[0-3]$'
    or jsonb_typeof(d->'request_id') is distinct from 'string' then
   raise exception '문항과 선택지를 다시 확인해 주세요.';
 end if;
 row_id:=(d->>'id')::integer; choice:=(d->>'pick')::integer; rid:=(d->>'request_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended('learn:growth:'||who::text,0));
 select card into q from private.study_cards where student_id=who and id=row_id for share;
 if not found then raise exception '문항을 찾을 수 없어요.';end if;
 ok:=choice=(q->>'answer')::integer;
 select * into prior from private.study_log where student_id=who and request_id=rid;
 if found then
   if prior.id<>row_id or prior.pick<>choice then raise exception '답안을 다시 확인해 주세요.';end if;
 else
   insert into private.study_log(student_id,request_id,id,pick,correct) values(who,rid,row_id,choice,ok);
   if ok then
     insert into learning.pinball_awards(student_id,source,earned_at,balls)
       values(who,'personal/'||row_id,clock_timestamp(),a.balls)
       on conflict(student_id,source) do nothing;
     paid:=found;
   end if;
 end if;
 return jsonb_build_object('correct',ok,'answer',q->'answer','explanation',q->'explanation',
   'attempts',(select count(*) from private.study_log where student_id=who and id=row_id),
   'solved',exists(select 1 from private.study_log where student_id=who and id=row_id and correct),
   'points',0,'balls',case when paid then a.balls else 0 end,
   'personal',private.study_summary(who),
   'growth',learning.progress(who)||jsonb_build_object('thresholds',learning.level_thresholds(),
     'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
       order by level desc) from learning.level_gifts where student_id=who),'[]'::jsonb)));
end;
$function$;
