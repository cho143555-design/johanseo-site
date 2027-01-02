-- Leave existing answers untouched. Their original choices and earlier retry
-- counts cannot be recovered from the latest choice.
alter table learning.quick_answers
  add column if not exists first_pick smallint,
  add column if not exists retry_count integer;

alter table learning.literature_attempts
  add column if not exists last_retry_at timestamptz;

create or replace function learning.track_quick_answer()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.first_pick := new.pick;
    new.retry_count := 0;
  else
    -- ON CONFLICT DO UPDATE also runs the insert trigger. Use the saved row
    -- here, keeping a legacy first_pick unknown even after the first retry.
    new.first_pick := old.first_pick;
    new.retry_count := coalesce(old.retry_count, 0) + 1;
  end if;
  return new;
end;
$$;

revoke all on function learning.track_quick_answer() from public, anon, authenticated;

-- Submitting the same choice again also counts as a retry.
create or replace trigger track_quick_answer
before insert or update of pick on learning.quick_answers
for each row execute function learning.track_quick_answer();

create or replace function learning.track_literature_retry()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.last_retry_at := clock_timestamp();
  return new;
end;
$$;

revoke all on function learning.track_literature_retry() from public, anon, authenticated;

create or replace trigger track_literature_retry
before update of retry_revision on learning.literature_attempts
for each row
when (old.retry_revision is distinct from new.retry_revision)
execute function learning.track_literature_retry();
