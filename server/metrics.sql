-- Apply after site-operations.sql. These figures count interactions, not people.
-- Store aggregate counters only. Never read client identifiers, headers or URLs.
create table if not exists private.home_event_counts (
  day_kst date not null,
  day_slot smallint generated always as (((day_kst - date '2000-01-01') % 31)::smallint) stored,
  event_name text not null check (event_name in
    ('consult_top','consult_hero','consult_footer','consult_column','column_open','course_open','student_open')),
  events integer not null check (events between 1 and 172800),
  minute_kst smallint not null check (minute_kst between 0 and 1439),
  minute_events smallint not null check (minute_events between 1 and 120),
  primary key (day_slot,event_name)
);
revoke all on private.home_event_counts from public, anon, authenticated;
alter table private.home_event_counts enable row level security;

create or replace function public.record_home_event(p_event text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t timestamp := statement_timestamp() at time zone 'Asia/Seoul';
  current_minute smallint := extract(hour from t)::int * 60 + extract(minute from t)::int;

begin
  if p_event is null or octet_length(p_event) > 24 or p_event not in
     ('consult_top','consult_hero','consult_footer','consult_column','column_open','course_open','student_open')
  then return; end if;

  -- Atomic shared cap. A delayed request cannot reopen an older minute.
  insert into private.home_event_counts as c(day_kst,event_name,events,minute_kst,minute_events)
  values (t::date,p_event,1,current_minute,1)
  on conflict(day_slot,event_name) do update
    set events = case when c.day_kst < excluded.day_kst then 1 else c.events + 1 end,
        day_kst = excluded.day_kst,
        minute_kst = excluded.minute_kst,
        minute_events = case when c.day_kst < excluded.day_kst or c.minute_kst < excluded.minute_kst then 1 else c.minute_events + 1 end
    where c.day_kst < excluded.day_kst or
      (c.day_kst = excluded.day_kst and (c.minute_kst < excluded.minute_kst
       or (c.minute_kst = excluded.minute_kst and c.minute_events < 120)));
end;
$$;
revoke all on function public.record_home_event(text) from public, anon, authenticated;
grant execute on function public.record_home_event(text) to anon, authenticated;

create or replace function public.home_metrics()
returns table(event_name text, events bigint)
language plpgsql stable security definer set search_path = ''
as $$
declare
  today date := (statement_timestamp() at time zone 'Asia/Seoul')::date;
begin
  if private.is_admin() is not true then
    raise exception 'Operator access required' using errcode='42501';
  end if;
  return query
    select c.event_name, sum(c.events)
    from private.home_event_counts as c
    where c.day_kst between today - 29 and today
    group by c.event_name;
end;
$$;
revoke all on function public.home_metrics() from public, anon, authenticated;
grant execute on function public.home_metrics() to authenticated;
notify pgrst, 'reload schema';
