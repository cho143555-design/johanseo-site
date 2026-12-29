-- Run after literature-retry.sql. Scans are private. No public bucket or
-- direct lookup by media ID. The dashboard never loads the binary content.
create table learning.literature_images(
 id text primary key check (id ~ '^[0-9a-f]{64}$'),
 mime text not null check (mime in ('image/png','image/webp')),
 w integer not null check(w>0), h integer not null check(h>0),
 body bytea not null check (octet_length(body)>0)
);
alter table learning.literature_images enable row level security;
revoke all on learning.literature_images from public,anon,authenticated;

-- Attach only the plates referenced by questions actually returned by the
-- grader. On a retry, number is the ORIGINAL position, not the retry index.
create function learning.with_plates(qs jsonb, packet jsonb, reader text)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare items jsonb; plates jsonb; expected integer;
begin
 if not (qs->0 ? 'sheet') then return packet; end if;
 if reader is distinct from 'ox1' then
  raise exception '교재를 보려면 앱을 새로고침해 주세요.';
 end if;
 select jsonb_agg(q||jsonb_build_object('sheet',src->'sheet')||
   case when q ? 'answer' then jsonb_build_object('notes',src->'notes','concept',src->'concept','reference',src->'reference')
    else '{}'::jsonb end order by j) into items
 from jsonb_array_elements(packet->'questions') with ordinality v(q,j)
 cross join lateral (select qs->(coalesce((q->>'number')::int,j::int)-1) src) z;
 with refs as (
  select distinct jsonb_array_elements_text((q->'sheet')||coalesce(q->'notes','[]')||coalesce(q->'concept','[]')) id
  from jsonb_array_elements(items) q
 )
 select count(*),jsonb_object_agg(r.id,jsonb_build_object('w',i.w,'h',i.h,
   'src','data:'||i.mime||';base64,'||replace(encode(i.body,'base64'),chr(10),''))) filter(where i.id is not null)
 into expected,plates from refs r left join learning.literature_images i on i.id=r.id;
 if expected=0 or expected<>(select count(*) from jsonb_object_keys(plates)) then
   raise exception '교재 이미지를 불러올 수 없어요. 다시 열어 주세요.';
 end if;
 return packet||jsonb_build_object('questions',items,'plates',plates);
end;
$fn$;
revoke all on function learning.with_plates(jsonb,jsonb,text) from public,anon,authenticated;

create or replace function learning.student(p_token text, p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare who uuid; aid uuid; qs jsonb; previous jsonb; available boolean; lit boolean;
 n int; marks int; outq jsonb;
begin
 if p_token ~ '^[a-f0-9]{128}$' then
  select s.id into who from public.student_sessions z join public.students s on s.id=z.student_id
  where z.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
   and z.expires_at>clock_timestamp() and s.archived_at is null and nullif(s.pin,'') is not null;
 end if;
 if who is null then raise sqlstate 'PT401' using message='로그인이 만료됐어요. 다시 로그인해 주세요.'; end if;
 if p_action='dashboard' then return learning.dashboard(who); end if;
 if p_action is null or p_action not in ('open','submit','lit_open','lit_submit','lit_retry_open','lit_retry_submit') then
   raise exception '지원하지 않는 요청이에요.'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>16000 then
   raise exception '요청 내용을 확인해 주세요.'; end if;
 aid:=(p_data->>'id')::uuid;
 if p_action in ('lit_retry_open','lit_retry_submit') then
   outq:=learning.literature_retry(who,aid,p_data,p_action='lit_retry_submit');
   select t.questions into qs from learning.literature_sets t where t.id=aid;
   if p_action='lit_retry_open' then
      return learning.with_plates(qs,outq,p_data->>'reader');
   end if;
   return jsonb_set(outq,'{retry_result}',learning.with_plates(qs,outq->'retry_result',p_data->>'reader'));
 end if;
 lit:=p_action in ('lit_open','lit_submit');
 if lit then
   select t.questions,t.active into qs,available from learning.literature_sets t where t.id=aid for share;
   select a.answers into previous from learning.literature_attempts a where a.set_id=aid and a.student_id=who;
 else
   select x.questions,x.active into qs,available from learning.activities x join learning.members m on m.class_id=x.class_id
    where x.id=aid and m.student_id=who and x.kind in ('quiz','test') for share of x,m;
   select a.answers into previous from learning.attempts a where a.activity_id=aid and a.student_id=who;
 end if;
 if qs is null or (not available and previous is null) then
   raise exception '현재 열 수 없는 학습이에요. 목록을 새로 확인해 주세요.';
 end if;
 if p_action in ('open','lit_open') then
   select jsonb_agg(jsonb_build_object('prompt',q->>'prompt','options',q->'options') ||
      case when previous is null then '{}'::jsonb else
       jsonb_build_object('answer',q->'answer','picked',previous->(pos::int-1),'explanation',q->>'explanation') end order by pos)
    into outq from jsonb_array_elements(qs) with ordinality as v(q,pos);
   if lit then return learning.with_plates(qs,jsonb_build_object('questions',outq),p_data->>'reader');end if;
   return jsonb_build_object('questions',outq);
 end if;
 n:=jsonb_array_length(qs);
 if jsonb_typeof(p_data->'answers') is distinct from 'array' or jsonb_array_length(p_data->'answers') is distinct from n then
    raise exception '모든 문항의 답을 골라 주세요.'; end if;
 if exists (select 1 from jsonb_array_elements(qs) with ordinality v(q,pos)
    where jsonb_typeof((p_data->'answers')->(pos::int-1))<>'number'
    or (p_data->'answers')->>(pos::int-1) !~ '^[1-5]$'
    or ((p_data->'answers')->>(pos::int-1))::int>jsonb_array_length(q->'options')) then
   raise exception '선택한 답을 확인해 주세요.'; end if;
 select count(*) into marks from jsonb_array_elements(qs) with ordinality v(q,pos)
   where q->'answer'=(p_data->'answers')->(pos::int-1);
 if lit then
   if qs->0 ? 'sheet' and (p_data->>'reader') is distinct from 'ox1' then
     raise exception '교재를 보려면 앱을 새로고침해 주세요.';
   end if;
   insert into learning.literature_attempts(set_id,student_id,answers,correct,total)
    values(aid,who,p_data->'answers',marks,n) on conflict do nothing;
   if not found then
     select a.answers into previous from learning.literature_attempts a where a.set_id=aid and a.student_id=who;
   end if;
 else
   insert into learning.attempts(activity_id,student_id,answers,correct,total)
    values(aid,who,p_data->'answers',marks,n) on conflict do nothing;
   if not found then
     select a.answers into previous from learning.attempts a where a.activity_id=aid and a.student_id=who;
   end if;
 end if;
 if previous is not null and previous<>p_data->'answers' then
   raise exception '이미 제출했어요. 첫 제출 결과를 확인해 주세요.'; end if;
 return learning.dashboard(who);
exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
 raise exception '요청 정보를 다시 확인해 주세요.';
end;
$fn$;
revoke all on function learning.student(text,text,jsonb) from public,anon,authenticated;
grant execute on function learning.student(text,text,jsonb) to anon,authenticated;

notify pgrst, 'reload schema';
