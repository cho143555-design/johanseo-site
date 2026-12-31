-- One private, individually assigned course. No student details, credentials
-- or question content belong in the site's static files.
create table private.study_access (
  student_id uuid primary key references public.students(id) on delete cascade,
  title text not null check (length(title) between 1 and 80),
  points integer not null check(points between 1 and 1000),
  balls integer not null check(balls between 1 and 100)
);
create unique index study_single_course on private.study_access ((true));
create table private.study_cards (
  student_id uuid references private.study_access on delete cascade,
  id integer check(id>0), card jsonb not null,
  primary key(student_id,id),
  check (jsonb_typeof(card)='object' and card ?& array['id','lesson','section','concept','question','passage','choices','answer','explanation']
    and card->'id'=to_jsonb(id) and jsonb_typeof(card->'choices')='array'
    and jsonb_array_length(card->'choices')=4 and card->'answer' in ('0','1','2','3'))
);
create table private.study_log (
  student_id uuid, request_id uuid, id integer not null,
  pick integer not null check(pick between 0 and 3), correct boolean not null,
  submitted_at timestamptz not null default clock_timestamp(),
  primary key(student_id,request_id),
  foreign key(student_id,id) references private.study_cards on delete cascade
);
create index study_card_history on private.study_log(student_id,id,submitted_at);
alter table private.study_access enable row level security;
alter table private.study_cards enable row level security;
alter table private.study_log enable row level security;
revoke all on private.study_access, private.study_cards, private.study_log from public, anon, authenticated;

create function private.study_summary(who uuid) returns jsonb
 language sql stable set search_path='' as $f$
 select jsonb_build_object('title',a.title,'points',a.points,'balls',a.balls,
    'total',(select count(*) from private.study_cards where student_id=who),
    'attempted',count(distinct s.id),'solved',count(distinct s.id) filter(where s.correct))
 from private.study_access a left join private.study_log s using(student_id)
 where a.student_id=who group by a.student_id
$f$;

create function private.study_list(who uuid, teacher boolean) returns jsonb
 language sql stable set search_path='' as $f$
 select coalesce(jsonb_agg(
   (case when teacher then c.card
     else jsonb_build_object('id',c.id,'section',c.card->'section','concept',c.card->'concept',
       'lesson',c.card->'lesson','question',c.card->'question','passage',c.card->'passage','choices',c.card->'choices') end)
    || jsonb_build_object('attempts',h.attempts,'first_pick',h.first_pick,'last_pick',h.last_pick,
                          'solved',coalesce(h.solved,false),'updated_at',h.updated_at)
    order by c.id),'[]'::jsonb)
 from private.study_cards c cross join lateral (
  select count(*) as attempts, bool_or(correct) as solved, max(submitted_at) as updated_at,
   (array_agg(pick order by submitted_at,request_id))[1] as first_pick,
   (array_agg(pick order by submitted_at desc,request_id desc))[1] as last_pick
   from private.study_log where student_id=c.student_id and id=c.id
 ) h where c.student_id=who and (not teacher or private.is_admin())
$f$;

create function private.study_review() returns jsonb
 language plpgsql set search_path='' as $f$
declare who uuid; person text;
begin
 if private.is_admin() is not true then raise exception '관리 권한이 필요합니다.'; end if;
 select s.id,s.name into who,person from private.study_access a join public.students s on s.id=a.student_id
  where s.archived_at is null and nullif(s.pin,'') is not null;
 if who is null then raise exception '등록된 개인 학습이 없어요.';end if;
 return private.study_summary(who)||learning.progress(who)||
    jsonb_build_object('name',person,'questions',private.study_list(who,true));
end;
$f$;

create function private.study_action(who uuid,act text,d jsonb) returns jsonb
 language plpgsql set search_path='' as $f$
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
     insert into learning.credits(student_id,source,earned_at,points)
      values(who,'personal/'||row_id,clock_timestamp(),a.points) on conflict do nothing;
     paid:=found;
     if paid then
       insert into learning.pinball_awards(student_id,source,earned_at,balls)
         values(who,'personal/'||row_id,clock_timestamp(),a.balls);
       perform learning.sync_growth(who);
     end if;
   end if;
 end if;
 return jsonb_build_object('correct',ok,'answer',q->'answer','explanation',q->'explanation',
   'attempts',(select count(*) from private.study_log where student_id=who and id=row_id),
   'solved',exists(select 1 from private.study_log where student_id=who and id=row_id and correct),
   'points',case when paid then a.points else 0 end,'balls',case when paid then a.balls else 0 end,
   'personal',private.study_summary(who),
   'growth',learning.progress(who)||jsonb_build_object('thresholds',learning.level_thresholds(),
     'gifts',coalesce((select jsonb_agg(jsonb_build_object('level',level,'earned_at',earned_at,'delivered_at',delivered_at)
       order by level desc) from learning.level_gifts where student_id=who),'[]'::jsonb)));
end;
$f$;
revoke all on function private.study_summary(uuid),private.study_list(uuid,boolean),
 private.study_review(),private.study_action(uuid,text,jsonb) from public,anon,authenticated;

-- Patch the existing entry points in place. Stop if a prerequisite changed.
-- The student branch is after token validation and the teacher branch after
-- operator authorization. Neither accepts a client-provided student ID.
do $patch$
declare r record; src text;
begin
 for r in select * from (values
   ('learning.student(text,text,jsonb)',
    $old$if p_action='dashboard' then return learning.dashboard(who); end if;$old$,
    $new$if p_action='dashboard' then return learning.dashboard(who); end if;
 if p_action in ('personal_list','personal_answer') then
   return private.study_action(who,p_action,p_data);
 end if;$new$),
   ('learning.manage(text,jsonb)',
    $old$if p_action='groups' then return learning.group_list(); end if;$old$,
    $new$if p_action='personal_review' then return private.study_review(); end if;
 if p_action='groups' then return learning.group_list(); end if;$new$),
   ('learning.dashboard(uuid)',
    $old$return learning.progress(who)||jsonb_build_object($old$,
    $new$return learning.progress(who)||coalesce((select jsonb_build_object('personal',private.study_summary(who))
   from private.study_access where student_id=who),'{}'::jsonb)||jsonb_build_object($new$),
   ('learning.progress(uuid)',
    $old$'level2_required',3,$old$,
    $new$'level2_required',case when exists(select 1 from private.study_access where student_id=who) then 0 else 3 end,$new$),
   ('learning.sync_growth(uuid)',
    $old$and (g.student_id is not null or h.third_at is not null)$old$,
    $new$and (g.student_id is not null or h.third_at is not null
        or exists(select 1 from private.study_access where student_id=s.id))$new$)
 ) as edits(signature,old_text,new_text) loop
   src:=pg_get_functiondef(r.signature::regprocedure);
   if array_length(string_to_array(src,r.old_text),1) is distinct from 2 then
     raise exception 'Unexpected entry point %',r.signature;
   end if;
   execute replace(src,r.old_text,r.new_text);
 end loop;
end
$patch$;
