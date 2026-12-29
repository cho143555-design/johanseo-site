-- Run after literature-text.sql. Publish the current OX books once. New
-- quizzes stay private unless explicitly added to this list.
create table learning.public_literature_sets (
 set_id uuid primary key references learning.literature_sets(id) on delete cascade
);
alter table learning.public_literature_sets enable row level security;
revoke all on learning.public_literature_sets from public,anon,authenticated;
insert into learning.public_literature_sets(set_id)
 select id from learning.literature_sets
 where active and title ~ '^문학개념어( 체화서)? · ' and questions->0 ? 'sheet'
 and not exists (select 1 from jsonb_array_elements(questions) q
   where q->'options' is distinct from '["O","X"]'::jsonb or not (q ? 'sheet'));

-- A separate, read-only endpoint. No session, student, points or attempt
-- tables. Only send explanations after every item has an O/X selection.
create function learning.guest_literature(p_action text,p_data jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare
 qs jsonb;
 items jsonb;
 choices jsonb;
 sid uuid;
begin
 if jsonb_typeof(p_data) is distinct from 'object' or octet_length(p_data::text)>4096 then
   raise exception '요청을 확인해 주세요.';
 end if;
 if p_action='list' and p_data='{}'::jsonb then
   return jsonb_build_object('literature',coalesce((
     select jsonb_agg(jsonb_build_object('id',t.id,'kind','literature','title',t.title,
       'count',jsonb_array_length(t.questions)) order by t.sort_order,t.id)
     from learning.public_literature_sets a join learning.literature_sets t on t.id=a.set_id
     where t.active),'[]'::jsonb));
 end if;
 if p_action is null or p_action not in ('open','check') or
   (p_action='open' and p_data-'id'<>'{}'::jsonb) or
   p_data-'id'-'answers'<>'{}'::jsonb or
   coalesce(p_data->>'id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
   raise exception '요청을 확인해 주세요.';
 end if;
 sid:=(p_data->>'id')::uuid;
 select t.questions into qs from learning.public_literature_sets a
  join learning.literature_sets t on t.id=a.set_id where t.id=sid and t.active;
 if qs is null then raise exception '공개된 문제를 찾을 수 없어요.'; end if;
 if p_action='check' then
   choices:=p_data->'answers';
   if jsonb_typeof(choices) is distinct from 'array' then raise exception '답을 확인해 주세요.'; end if;
   if jsonb_array_length(choices)<>jsonb_array_length(qs) or
      exists(select 1 from jsonb_array_elements(choices) c where c not in ('1'::jsonb,'2'::jsonb)) then
     raise exception '모든 문항에 O 또는 X를 선택해 주세요.';
   end if;
 end if;
 select jsonb_agg(jsonb_build_object('number',n,'prompt',q->'prompt','options',q->'options')||
    case when p_action='check' then jsonb_build_object('answer',q->'answer',
         'picked',choices->(n::int-1),'explanation',q->'explanation')
      else '{}'::jsonb end order by n)
 into items from jsonb_array_elements(qs) with ordinality v(q,n);
 return learning.with_plates(qs,jsonb_build_object('questions',items),'ox1');
end
$fn$;
revoke all on function learning.guest_literature(text,jsonb) from public,anon,authenticated;
grant execute on function learning.guest_literature(text,jsonb) to anon,authenticated;

create function public.learn_literature_guest(p_action text,p_data jsonb)
returns jsonb language sql stable security invoker set search_path='' as $fn$
 select learning.guest_literature(p_action,p_data);
$fn$;
revoke all on function public.learn_literature_guest(text,jsonb) from public,anon,authenticated;
grant execute on function public.learn_literature_guest(text,jsonb) to anon,authenticated;
notify pgrst,'reload schema';

-- The catalogue is accessible only through the read-only dispatcher.
create policy no_direct_client_access on learning.public_literature_sets
 as restrictive for all to anon,authenticated using (false) with check (false);
