-- Requires private.is_admin() and public.submissions.study_scope.
-- No student scores change during installation. Every write requires a fresh
-- revision. The admin explicitly verifies, previews and selects regrades.
create table if not exists private.key_versions (
  id bigint generated always as identity primary key,
  material text not null,
  operation text not null,
  made_at timestamptz not null default now(),
  made_by uuid not null,
  before_keys jsonb not null,
  after_keys jsonb not null,
  verification text
);
create index if not exists key_versions_by_book on private.key_versions(material, id desc);
create table if not exists private.score_versions (
  id bigint generated always as identity primary key,
  submission_id uuid not null,
  key_version bigint not null references private.key_versions(id),
  made_at timestamptz not null default now(),
  made_by uuid not null,
  previous jsonb not null,
  revised jsonb not null
);
create index if not exists score_versions_by_book on private.score_versions(key_version, id desc);
alter table private.key_versions enable row level security;
alter table private.score_versions enable row level security;
revoke all on private.key_versions, private.score_versions from public, anon, authenticated;

-- Only the private dispatcher can read these records. Legacy labels must
-- resolve to a single exact section or contiguous range across the whole bank.
create or replace function private.answer_key_plan(book text)
returns jsonb language sql stable security invoker set search_path = '' as $plan$
with
base as (
  select s.id,s.student_name,s.created_at,s.answers,s.score,s.total,s.wrong_questions,
         s.wrong_detail,s.label,s.study_scope as sc,s.set_code,
         regexp_replace(s.label,' [0-9]+~[0-9]+$','') as prefix,
         substring(s.label,' ([0-9]+)~[0-9]+$')::numeric as lo,
         substring(s.label,'~([0-9]+)$')::numeric as hi
  from public.submissions s
  where s.total>0 and s.label is not null and s.label not like '%오답 재풀이'
    and jsonb_typeof(s.answers)='array'
    and ((s.study_scope is null and s.set_code is null and starts_with(s.label,book||' ')) or
         (s.study_scope->>'material'=book and jsonb_typeof(s.study_scope->'question_nos')='array'))
),
groups as (
  select b.material,b.chapter,b.section, array_agg(b.question_no order by b.question_no) nums,
         array_agg(b.correct_answer order by b.question_no) correct,
         array_agg(b.is_plus order by b.question_no) plus
  from public.answer_bank b
  group by b.material,b.chapter,b.section
),
matched as (
  select s.*, b.material,b.chapter,b.section,b.nums,b.correct,b.plus,
    case when s.sc is not null then (s.sc->>'start_no')::numeric else s.lo end as first_no,
    case when s.sc is not null then (s.sc->>'end_no')::numeric else s.hi end as last_no,
    count(*) over(partition by s.id) as nmatch
  from base s join groups b on (
    (s.sc is null and (
      (b.section is not null and s.label=b.material||' '||b.chapter||' '||b.section) or
      (b.section is null and s.prefix=b.material||' '||b.chapter and s.hi-s.lo+1=s.total))) or
    (s.sc is not null and b.material=s.sc->>'material' and b.chapter=s.sc->>'chapter'
      and b.section is not distinct from nullif(s.sc->>'section','')
      and (b.section is not null or s.sc->>'start_no' is not null))
  )
),
eligible as (
  select s.*, k.numbers, k.keys, k.plus_numbers
  from matched s
  cross join lateral (
    select jsonb_agg(s.nums[i] order by i) numbers,
           jsonb_agg(s.correct[i] order by i) keys,
           jsonb_agg(s.nums[i] order by i) filter(where s.plus[i]) plus_numbers
    from generate_subscripts(s.nums,1) i
    where s.section is not null or s.nums[i] between s.first_no and s.last_no
  ) k
  where s.nmatch=1 and s.material=book
    and jsonb_array_length(s.answers)=s.total and jsonb_array_length(k.numbers)=s.total
    and (s.sc is null or k.numbers=s.sc->'question_nos')
    and (s.section is not null or s.last_no-s.first_no+1=s.total)
),
graded as (
  select e.*, g.result, g.wrong, g.detail
  from eligible e
  cross join lateral (
    select count(*) filter(where e.answers->i=e.keys->i)::integer as result,
      coalesce(jsonb_agg(e.numbers->i order by i) filter(where e.answers->i<>e.keys->i),'[]'::jsonb) as wrong,
      coalesce(jsonb_agg(jsonb_build_object('n',e.numbers->i,'p',e.answers->i,'a',e.keys->i) order by i)
               filter(where e.answers->i<>e.keys->i),'[]'::jsonb) as detail,
      bool_and(jsonb_typeof(e.answers->i)='number' and e.answers->>i ~ '^[1-5]$') as valid
    from generate_series(0,e.total-1) i
  ) g
  where g.valid
),
diffs as (
  select id,student_name,label,created_at,total,plus_numbers,
    jsonb_build_object('score',score,'wrong_questions',wrong_questions,'wrong_detail',wrong_detail) as previous,
    jsonb_build_object('score',result,'wrong_questions',wrong,'wrong_detail',detail) as revised
  from graded
  where score is distinct from result or wrong_questions is distinct from wrong
    -- Both the old and new answer can be wrong for this student. A recorded
    -- answer change still matters, whereas absent legacy detail alone does not.
    or exists (
      select 1 from jsonb_array_elements(case when jsonb_typeof(wrong_detail)='array'
        then wrong_detail else '[]'::jsonb end) old_item
      join jsonb_array_elements(detail) new_item on old_item->'n'=new_item->'n'
      where old_item->'a'<>new_item->'a'
    )
)
select jsonb_build_object('checked',(select count(*) from graded),
  'changes',coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at,d.id) from diffs d),'[]'::jsonb))
$plan$;
revoke all on function private.answer_key_plan(text) from public,anon,authenticated;

create or replace function private.answer_key_action(
  p_material text, p_action text, p_revision text, p_payload jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  current_keys jsonb;
  next_keys jsonb;
  latest private.key_versions%rowtype;
  rev text;
  approved boolean;
  plan jsonb;
  item jsonb;
  changes integer := 0;
  memo text;
  version_id bigint;
begin
  if auth.uid() is null or private.is_admin() is not true then
    raise exception '관리자만 정답표를 관리할 수 있습니다.' using errcode='42501';
  end if;
  if p_action='catalog' then
    return (
      with known as (select material from public.answer_bank union select material from private.key_versions)
      select coalesce(jsonb_agg(jsonb_build_object('material',m.material,'active',
        exists(select 1 from public.answer_bank b where b.material=m.material)) order by m.material),'[]'::jsonb) from known m
    );
  end if;
  if nullif(trim(p_material),'') is null then raise exception '교재 이름이 없습니다.'; end if;
  if p_action in ('archive','replace','edit','restore','verify','apply') then
    perform pg_advisory_xact_lock(hashtextextended('keys:'||p_material,0));
  end if;
  select coalesce(jsonb_agg(to_jsonb(b)-'id'-'material' order by b.chapter,b.section,b.question_no),'[]'::jsonb)
    into current_keys from public.answer_bank b where b.material=p_material;
  select * into latest from private.key_versions where material=p_material order by id desc limit 1;
  rev := md5(current_keys::text || ':' || coalesce(latest.id::text,'0'));
  approved := coalesce(latest.operation='verify' and latest.after_keys=current_keys,false);
  if p_action='read' then
    return jsonb_build_object('revision',rev,'rows',current_keys,'verified',approved,
      'history',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'time',x.made_at,'action',x.operation,
        'before',jsonb_array_length(x.before_keys),'after',jsonb_array_length(x.after_keys),
        'memo',x.verification) order by x.id desc) from private.key_versions x where x.material=p_material),'[]'::jsonb),
      'scores',coalesce((select jsonb_agg(jsonb_build_object('time',a.made_at,'before',a.previous->'score',
        'after',a.revised->'score','version',a.key_version,'name',s.student_name,'label',s.label) order by a.id desc)
        from private.score_versions a join private.key_versions v on v.id=a.key_version
        left join public.submissions s on s.id=a.submission_id where v.material=p_material),'[]'::jsonb));
  end if;
  if rev is distinct from p_revision then raise exception '정답표가 바뀌었습니다. 다시 불러와 확인해 주세요.'; end if;
  if p_action='review' then
    return private.answer_key_plan(p_material);
  elsif p_action='apply' then
    if not approved or jsonb_typeof(p_payload) is distinct from 'array' or jsonb_array_length(p_payload)=0 then
      raise exception '현재 정답표를 검증한 뒤 재채점할 제출 기록을 선택해 주세요.';
    end if;
    perform s.id from public.submissions s where s.id in (
      select (a->>'id')::uuid from jsonb_array_elements(p_payload) a
    ) order by s.id for update;
    plan := private.answer_key_plan(p_material);
    for item in select value from jsonb_array_elements(p_payload) loop
      if not exists (select 1 from jsonb_array_elements(plan->'changes') candidate where candidate=item)
        then raise exception '제출 내역이 변경되었습니다. 차이를 다시 확인해 주세요.'; end if;
      update public.submissions s set score=(item->'revised'->>'score')::integer,
         wrong_questions=item->'revised'->'wrong_questions',wrong_detail=item->'revised'->'wrong_detail'
        where s.id=(item->>'id')::uuid and s.score=(item->'previous'->>'score')::integer
          and coalesce(s.wrong_detail,'null'::jsonb)=item->'previous'->'wrong_detail'
          and s.wrong_questions is not distinct from nullif(item->'previous'->'wrong_questions','null'::jsonb);
      if not found then raise exception '제출 내역이 변경되었습니다. 다시 조회해 주세요.'; end if;
      insert into private.score_versions(submission_id,key_version,made_by,previous,revised)
      values ((item->>'id')::uuid,latest.id,auth.uid(),item->'previous',item->'revised');
      changes := changes+1;
    end loop;
    return jsonb_build_object('updated',changes);
  elsif p_action='verify' then
    memo := nullif(trim(p_payload->>'memo'),'');
    if memo is null or length(memo)>240 or jsonb_array_length(current_keys)=0 then
      raise exception '검증 기준과 대조 결과를 240자 이내로 적어 주세요.';
    end if;
    next_keys := current_keys;
  elsif p_action='archive' then
    if jsonb_array_length(current_keys)=0 then raise exception '이미 보관 중인 교재입니다.'; end if;
    next_keys := '[]'::jsonb;
  elsif p_action in ('restore','snapshot') then
    select case when p_payload->>'side'='before' then before_keys else after_keys end into next_keys
      from private.key_versions where material=p_material and id=(p_payload->>'id')::bigint;
    if next_keys is null or jsonb_array_length(next_keys)=0 then raise exception '복원할 정답표가 없습니다.'; end if;
    if p_action='snapshot' then return next_keys; end if;
  elsif p_action in ('replace','edit') then
    if jsonb_typeof(p_payload) is distinct from 'array' or jsonb_array_length(p_payload)=0
      then raise exception '저장할 정답표가 없습니다.'; end if;
    next_keys := p_payload;
  else
    raise exception '작업을 확인해 주세요.';
  end if;
  if p_action<>'verify' then
    if exists (select 1 from jsonb_to_recordset(next_keys) as k(chapter text,section text,question_no int,correct_answer int,is_plus boolean)
        where nullif(trim(k.chapter),'') is null or k.section='' or k.question_no is null or k.question_no<1 or
          k.correct_answer is null or k.correct_answer not between 1 and 5 or k.is_plus is null)
      then raise exception '단원, 문항 번호, 정답을 확인해 주세요.'; end if;
    if exists (select 1 from jsonb_to_recordset(next_keys) as k(chapter text,section text,question_no int,is_plus boolean)
      group by k.chapter,k.section having count(*)<>count(distinct k.question_no) or
        (k.section is null and (max(k.question_no)-min(k.question_no)+1<>count(*) or bool_or(k.is_plus))) or
        count(*) filter(where k.is_plus)>1 or (min(k.question_no) filter(where k.is_plus))<max(k.question_no))
      then raise exception '중복, 범위형의 빈 번호, 이감+ 위치를 확인해 주세요.'; end if;
    if exists (select 1 from jsonb_to_recordset(next_keys) k(chapter text,section text)
      group by k.chapter having bool_or(k.section is null) and bool_or(k.section is not null))
      then raise exception '단원마다 범위형 또는 세트형 중 하나를 사용해 주세요.'; end if;
    -- Existing assignments must retain exactly their original item numbers.
    if exists (
      select 1 from public.problem_sets p
      where p.material=p_material and p.chapter is not null and (p.section is not null or p.start_no is not null)
        and (
          (select array_agg(b.question_no order by b.question_no) from public.answer_bank b
           where b.material=p_material and b.chapter=p.chapter and b.section is not distinct from p.section
            and (p.section is not null or b.question_no between p.start_no and p.start_no+p.question_count-1))
          is distinct from
          (select array_agg(k.question_no order by k.question_no)
           from jsonb_to_recordset(next_keys) k(chapter text,section text,question_no int)
           where k.chapter=p.chapter and k.section is not distinct from p.section
            and (p.section is not null or k.question_no between p.start_no and p.start_no+p.question_count-1))
        )
    ) then raise exception '등록된 과제에 연결된 문항 번호가 달라집니다. 과제를 먼저 확인해 주세요.'; end if;
    if p_action='edit' then
      if (select jsonb_agg(a-'correct_answer' order by a->>'chapter',a->>'section',(a->>'question_no')::int)
           from jsonb_array_elements(current_keys) a) is distinct from
         (select jsonb_agg(a-'correct_answer' order by a->>'chapter',a->>'section',(a->>'question_no')::int)
           from jsonb_array_elements(next_keys) a)
         then raise exception '정답만 수정할 수 있습니다. 교재를 다시 불러와 주세요.'; end if;
      update public.answer_bank b set correct_answer=k.correct_answer
        from jsonb_to_recordset(next_keys) k(chapter text,section text,question_no int,correct_answer int)
        where b.material=p_material and b.chapter=k.chapter and b.section is not distinct from k.section
        and b.question_no=k.question_no and b.correct_answer<>k.correct_answer;
    else
      delete from public.answer_bank where material=p_material;
      insert into public.answer_bank(material,chapter,section,question_no,correct_answer,is_plus,category)
      select p_material,k.chapter,k.section,k.question_no,k.correct_answer,k.is_plus,k.category
      from jsonb_to_recordset(next_keys) k(chapter text,section text,question_no int,correct_answer int,is_plus boolean,category text);
    end if;
    select coalesce(jsonb_agg(to_jsonb(b)-'id'-'material' order by b.chapter,b.section,b.question_no),'[]'::jsonb)
      into next_keys from public.answer_bank b where b.material=p_material;
    if next_keys=current_keys then raise exception '수정할 내용이 없습니다.'; end if;
  end if;
  insert into private.key_versions(material,operation,made_by,before_keys,after_keys,verification)
    values (p_material,p_action,auth.uid(),current_keys,next_keys,memo) returning id into version_id;
  return jsonb_build_object('version',version_id,'count',jsonb_array_length(next_keys));
end;
$fn$;
revoke all on function private.answer_key_action(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function private.answer_key_action(text,text,text,jsonb) to authenticated;
create or replace function public.manage_answer_keys(
  p_material text, p_action text, p_revision text default null, p_payload jsonb default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.answer_key_action(p_material,p_action,p_revision,p_payload)
$$;
revoke all on function public.manage_answer_keys(text,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.manage_answer_keys(text,text,text,jsonb) to authenticated;
revoke insert,update,delete,truncate on public.answer_bank from anon,authenticated;
notify pgrst,'reload schema';
