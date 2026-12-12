-- Apply after students.archived_at, review_notes.student_id and submissions.study_scope exist.
-- No permanent login secret is sent back to the browser.
create table if not exists public.student_sessions (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  student_id uuid not null references public.students(id) on delete cascade,
  expires_at timestamptz not null
);
create index if not exists student_sessions_by_student on public.student_sessions(student_id);
create index if not exists student_sessions_expiry on public.student_sessions(expires_at);
create table if not exists public.student_signin_windows (
  bucket text primary key,
  started_at timestamptz not null,
  attempts integer not null
);
create table if not exists public.student_material_access (
  material text primary key,
  student_id uuid references public.students(id) on delete set null
);
alter table public.student_sessions enable row level security;
alter table public.student_signin_windows enable row level security;
alter table public.student_material_access enable row level security;
revoke all on public.student_sessions, public.student_signin_windows, public.student_material_access from public, anon, authenticated;
grant select, insert, update, delete on public.student_sessions, public.student_signin_windows, public.student_material_access to service_role;

alter table public.review_notes
  add column if not exists submission_id uuid references public.submissions(id) on delete set null,
  add column if not exists choice_count integer,
  add column if not exists is_plus boolean not null default false,
  add column if not exists reasoning text;
create index if not exists student_review_note_submissions on public.review_notes(submission_id);
create index if not exists student_review_note_student on public.review_notes(student_id, resolved);

-- This trigger has no arguments and only revokes sessions after an authorized student change.
create or replace function private.invalidate_student_sessions() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.student_sessions set expires_at=statement_timestamp()
    where student_id=old.id and expires_at > statement_timestamp();
  update public.student_signin_windows set attempts=0,started_at=statement_timestamp() where bucket=old.id::text;
  return new;
end;
$$;
revoke all on function private.invalidate_student_sessions() from public,anon,authenticated;

create or replace trigger student_identity_changed after update of pin,name,archived_at on public.students
for each row when(old.pin is distinct from new.pin or old.name is distinct from new.name or old.archived_at is distinct from new.archived_at)
execute function private.invalidate_student_sessions();

-- POST_ROLLOUT_ONLY
-- Ordinary visitors now get a filtered catalog and assignments through the notebox function.
revoke select on public.student_names, public.problem_sets, public.answer_bank_index, public.answer_bank_numbers from anon;
