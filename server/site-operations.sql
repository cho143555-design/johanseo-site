-- Existing site has exactly one confirmed operator. Pin that operator, never future signups.
create schema if not exists private;
grant usage on schema private to authenticated;
create table private.site_operators(user_id uuid primary key references auth.users(id) on delete cascade);
revoke all on private.site_operators from public,anon,authenticated;
do $$
begin
 if (select count(*) from auth.users where email_confirmed_at is not null and not is_anonymous and deleted_at is null) <> 1 then
   raise exception 'Confirm site operator before migration';
 end if;
 insert into private.site_operators select id from auth.users where email_confirmed_at is not null and not is_anonymous and deleted_at is null;
end $$;
create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.site_operators where user_id=(select auth.uid()))
$$;
revoke all on function private.is_admin() from public,anon;
grant execute on function private.is_admin() to authenticated;
create function public.admin_access() returns boolean language sql stable security invoker set search_path='' as $$ select private.is_admin() $$;
revoke all on function public.admin_access() from public,anon;
grant execute on function public.admin_access() to authenticated;
do $$ declare t text;
begin
 foreach t in array array['answer_bank','answer_keys','students','assignment_targets','submissions','questions','review_notes','site_content_backup','site_content','problem_sets'] loop
  execute format('create policy operator_only on public.%I as restrictive for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()))',t);
 end loop;
end $$;
revoke all on public.student_names from public,authenticated;
revoke all on public.quick_answers from public,anon,authenticated;
alter table public.students add column archived_at timestamptz;
alter table public.problem_sets add column due_at timestamptz;
alter table public.submissions add column student_id uuid references public.students(id) on delete set null,
 add column study_scope jsonb,add column request_id uuid;
alter table public.questions add column student_id uuid references public.students(id) on delete set null;
alter table public.review_notes add column student_id uuid references public.students(id) on delete set null;
create unique index submissions_request_once on public.submissions(request_id) where request_id is not null;
create index submissions_student_time on public.submissions(student_id,created_at desc);
create index questions_student_time on public.questions(student_id,created_at desc);
create index review_notes_student_time on public.review_notes(student_id,created_at desc);
-- Match the unique exact name only, leaving unrecognized/old names unlinked.
update public.submissions s set student_id=u.id from public.students u where s.student_name=u.name and s.student_id is null;
update public.questions s set student_id=u.id from public.students u where s.student_name=u.name and s.student_id is null;
update public.review_notes s set student_id=u.id from public.students u where s.student_name=u.name and s.student_id is null;
-- Explicit recovery snapshot, inaccessible from the browser.
create table private.note_repair_dec12 as select * from public.review_notes where source_label like '%과제를 선택하세요%';
revoke all on private.note_repair_dec12 from public,anon,authenticated;
with exact_match as (
 select r.id, max((w->>'a')::integer) a, max((w->>'p')::integer) p
 from private.note_repair_dec12 r join public.submissions s on s.student_name=r.student_name and s.label=concat_ws(' ',r.material,r.chapter,r.section)
 and s.wrong_questions @> jsonb_build_array(r.question_no) and s.created_at<=r.created_at
 cross join lateral jsonb_array_elements(s.wrong_detail) as w
 where not r.was_correct and r.correct_answer is null and r.picked_answer is null
 and w->>'n'=r.question_no::text and w->>'p' ~ '^[1-5]$' and w->>'a' ~ '^[1-5]$'
 group by r.id having count(*)=1
)
update public.review_notes r set correct_answer=m.a, picked_answer=m.p from exact_match m where r.id=m.id and r.correct_answer is null and r.picked_answer is null;
update public.review_notes r set source_label=concat_ws(' ',r.material,r.chapter,r.section)
where r.source_label like '%과제를 선택하세요%' and r.material<>'' and r.chapter<>'' and r.section<>'' and exists(select 1 from private.note_repair_dec12 d where d.id=r.id);

-- History includes the initial live state and every replaced copy.
create table public.editor_revisions(id bigint generated always as identity primary key, key text not null, content text not null, saved_at timestamptz not null default now());
alter table public.editor_revisions enable row level security;
revoke all on public.editor_revisions from public,anon,authenticated;
grant select on public.editor_revisions to authenticated;
create policy editorial_history on public.editor_revisions for select to authenticated using ((select private.is_admin()));
create index editor_revisions_key_time on public.editor_revisions(key,saved_at desc);
create function private.record_editor_revision() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and old.content is not distinct from new.content then return new; end if;
 insert into public.editor_revisions(key,content) values (new.key,coalesce(new.content,''));
 return new;
end $$;
revoke all on function private.record_editor_revision() from public,anon,authenticated;
insert into public.editor_revisions(key,content,saved_at) select key,coalesce(content,''),coalesce(updated_at,now()) from public.site_content;
create trigger record_editor after insert or update on public.site_content for each row execute function private.record_editor_revision();

create function public.create_assignment(p_set jsonb,p_targets text[] default '{}',p_keys jsonb default '[]') returns text language plpgsql security invoker set search_path='' as $$
declare a public.problem_sets; names text[]; n int;
begin
 if not private.is_admin() then raise exception '관리 권한이 필요합니다.'; end if;
 a:=jsonb_populate_record(null::public.problem_sets,p_set);
 if coalesce(btrim(a.set_code),'')='' or coalesce(btrim(a.title),'')='' or coalesce(a.choice_count,0) not in (4,5) or coalesce(a.question_count,0) not between 1 and 200 then raise exception '과제 제목과 문항 수를 확인해 주세요.'; end if;
 if a.set_code !~ '^[가-힣a-zA-Z0-9_ .-]+$' or a.title ~ '[<>]' then raise exception '코드나 제목의 특수문자를 확인해 주세요.'; end if;
 names:=array(select distinct x from unnest(coalesce(p_targets,'{}')) x);
 if (select count(*) from public.students where name=any(names) and archived_at is null)<>cardinality(names) then raise exception '학생 목록이 바뀌었습니다. 다시 선택해 주세요.'; end if;
 if a.section is not null or a.start_no is not null then
  if jsonb_array_length(p_keys)>0 then raise exception '과제 유형을 확인해 주세요.'; end if;
  select count(distinct question_no) into n from public.answer_bank where material=a.material and chapter=a.chapter and section is not distinct from a.section and
    (a.section is not null or question_no between a.start_no and a.start_no+a.question_count-1);
  if n<>a.question_count then raise exception '등록된 정답의 개수와 다릅니다. 교재를 다시 확인해 주세요.'; end if;
 else
  select count(distinct question_no) into n from jsonb_to_recordset(p_keys) as k(question_no int,correct_answer int)
    where question_no between 1 and a.question_count and correct_answer between 1 and a.choice_count;
  if n<>a.question_count or jsonb_array_length(p_keys)<>n then raise exception '모든 문항의 정답을 확인해 주세요.'; end if;
 end if;
 insert into public.problem_sets(set_code,title,material,category,chapter,section,start_no,question_count,choice_count,due_at)
 values(a.set_code,a.title,a.material,a.category,a.chapter,a.section,a.start_no,a.question_count,a.choice_count,a.due_at);
 insert into public.answer_keys(set_code,question_no,correct_answer) select a.set_code,question_no,correct_answer from jsonb_to_recordset(p_keys) as k(question_no int,correct_answer int);
 insert into public.assignment_targets(set_code,student_name) select a.set_code,x from unnest(names) x;
 return a.set_code;
end $$;
revoke all on function public.create_assignment(jsonb,text[],jsonb) from public,anon;
grant execute on function public.create_assignment(jsonb,text[],jsonb) to authenticated;
