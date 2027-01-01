-- Exercise the student endpoint with a temporary account and discard all changes.
begin;
do $verify$
declare
 who uuid:=gen_random_uuid();
 t text:=encode(extensions.gen_random_bytes(64),'hex');
 k record; d jsonb; r jsonb; n int:=0;
begin
 insert into public.students(id,name,pin) values(who,who::text,'0000');
 insert into public.student_sessions(student_id,token_hash,expires_at)
 values(who,encode(extensions.digest(t,'sha256'),'hex'),now()+interval '2 minutes');
 for k in select id,answer from learning.quick_keys where id like 'spelling-%' order by id loop
  n:=n+1;
  d:=jsonb_build_object('kind','spelling','id',k.id,'pick',k.answer);
  if n=1 then
   begin
    perform public.learn_student(t,'quick_answer',d||'{"pick":3}'::jsonb);
    raise exception 'accepted nonexistent option';
   exception when others then
    if sqlerrm<>'선택한 답을 확인해 주세요.' then raise;end if;
   end;
   r:=public.learn_student(t,'quick_answer',d||jsonb_build_object('pick',3-k.answer));
   if r->>'correct' is distinct from 'false' or r#>>'{growth,pinball_balls}' is distinct from '1' then
    raise exception 'first attempt should grant one ball';
   end if;
   r:=public.learn_student(t,'quick_progress','{"kind":"spelling"}');
   if r#>>'{items,0,correct}' is distinct from 'false' or r#>>'{items,0,id}' is distinct from k.id then
    raise exception 'incorrect answer not recorded';
   end if;
  end if;
  r:=public.learn_student(t,'quick_answer',d);
  if r->>'correct' is distinct from 'true' or (r#>>'{growth,pinball_balls}')::int is distinct from n
     or r#>>'{growth,xp}' is distinct from '0' then raise exception 'scoring mismatch at %',k.id;end if;
 end loop;
 r:=public.learn_student(t,'quick_progress','{"kind":"spelling"}');
 if n<>100 or jsonb_array_length(r->'items') is distinct from 100 or
     exists(select from jsonb_array_elements(r->'items') x where x->>'correct' is distinct from 'true') then
  raise exception 'incomplete progress';
 end if;
 r:=public.learn_student(t,'quick_answer',d);
 if r#>>'{growth,pinball_balls}' is distinct from '100' or
    exists(select from learning.credits where student_id=who) then raise exception 'duplicate reward';end if;
 if public.learn_student(t,'quick_progress','{"kind":"idiom"}')->'items' is distinct from '[]'::jsonb or
    public.learn_student(t,'quick_progress','{"kind":"sound"}')->'items' is distinct from '[]'::jsonb then
  raise exception 'other course progress affected';
 end if;
end $verify$;
rollback;
