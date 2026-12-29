-- Keep inactive banks and the original attempt identifiers for the ledger.
-- Only active rounds belong to the current syllabus. Releasing a replacement
-- bank is a separate private data import; never bundle the texts or answer keys.
CREATE OR REPLACE FUNCTION learning.dashboard(who uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    where t.active),'[]'),
  'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
     order by level desc) from learning.level_gifts where student_id=who),'[]'),
  -- Keep stale clients from showing any purchasable items during rollout.
  'balance',0,'prizes','[]'::jsonb,'claims','[]'::jsonb);
end;
$function$
;
revoke all on function learning.dashboard(uuid) from public, anon, authenticated;

-- Homework 30P. A first literature submission awards one point per item.
-- Repeat-credit rules stay in bookmark_action. No change to existing credits.
CREATE OR REPLACE FUNCTION learning.level_thresholds()
 RETURNS integer[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select array[0,15,40,75,125,200,300,450,675,1000]::integer[];
$function$
;
revoke all on function learning.level_thresholds() from public, anon, authenticated;
