-- Apply after pinball.sql. Existing level_gifts remain authoritative, even
-- for a student below the new minimum. Only future unlocks get harder.
create or replace function learning.level_thresholds()
 returns integer[]
 language sql
 immutable
 set search_path=''
as $$
 select array[0,150,350,600,900,1250,1650,2100,2600,3150]::integer[];
$$;
revoke all on function learning.level_thresholds() from public,anon,authenticated;
