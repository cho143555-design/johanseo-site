-- Run after growth.sql. These fictional accounts and their entire activity roll back.
begin;
do $verify$
declare
 label text:=gen_random_uuid()::text; u uuid[]:='{}'; tok text[]:='{}'; i int; k text;
 ref uuid:=gen_random_uuid(); packet jsonb; state jsonb; item jsonb; args jsonb;
 action text; first_delivery text;
begin
 foreach k in array array['anon','authenticated'] loop
   if has_table_privilege(k,'learning.literature_sets','select')
    or has_table_privilege(k,'learning.literature_attempts','select,insert,update')
    or has_table_privilege(k,'learning.level_gifts','select,insert,update')
    or has_function_privilege(k,'learning.sync_growth(uuid)','execute')
    or has_function_privilege(k,'learning.progress(uuid)','execute')
    or has_function_privilege(k,'learning.teacher_dashboard()','execute')
    or has_function_privilege(k,'learning.apply_teacher(text,jsonb)','execute')
    or has_function_privilege(k,'learning.dashboard(uuid)','execute')
    then raise exception 'growth permissions'; end if;
 end loop;
 if has_function_privilege('anon','learning.manage(text,jsonb)','execute') or
    not has_function_privilege('authenticated','learning.manage(text,jsonb)','execute')
   then raise exception 'teacher permissions';end if;
 for i in 1..2 loop
   u[i]:=gen_random_uuid();
   tok[i]:=encode(extensions.gen_random_bytes(64),'hex');
   insert into public.students(id,name,pin) values(u[i],label||i,'0000');
   insert into public.student_sessions(student_id,token_hash,expires_at)
    values(u[i],encode(extensions.digest(tok[i],'sha256'),'hex'),now()+interval '2 minutes');
 end loop;
 insert into learning.literature_sets(id,sort_order,title,questions)
 values(ref,0,label,'[{"prompt":"A","options":["x","y"],"answer":2,"explanation":"why"},
                      {"prompt":"B","options":["m","n","o"],"answer":1,"explanation":"more"}]');
 packet:=jsonb_build_object('id',ref);
 begin
   perform public.learn_student(null,'lit_open',packet);
   raise exception 'no-login access' using errcode='P0004';
 exception when sqlstate 'PT401' then null;end;
 state:=public.learn_student(tok[1],'dashboard');
 if state->'thresholds' is distinct from '[0,5,10,15,20,25,30,35,40,45]'::jsonb or state->>'level' is distinct from '1'
   or state->>'xp' is distinct from '0' or state->'items' is distinct from '[]'::jsonb
   or state->'classes' is distinct from '[]'::jsonb or state->'gifts' is distinct from '[]'::jsonb
   then raise exception 'initial growth';end if;
 select x into item from jsonb_array_elements(state->'literature') x where x->>'id'=ref::text;
 if item->>'title' is distinct from label or item->>'count' is distinct from '2' or item->>'kind' is distinct from 'literature'
    or item->'result' is distinct from 'null'::jsonb or item ?| array['questions','answer','rank','explanation']
    then raise exception 'unassigned literature listing';end if;
 state:=public.learn_student(tok[1],'lit_open',packet);
 if state->'questions' is distinct from '[{"prompt":"A","options":["x","y"]},{"prompt":"B","options":["m","n","o"]}]'::jsonb
    then raise exception 'premature answer disclosure';end if;
 foreach action in array array['open','submit','claim','gift'] loop
   begin
     perform public.learn_student(tok[1],action,packet||jsonb_build_object('student_id',u[1],'level',2,'delivered',true));
     raise exception 'forbidden student action %',action using errcode='P0004';
   exception when sqlstate 'P0001' then null;end;
 end loop;
 foreach action in array array['prize','toggle_prize','resolve'] loop
   begin
     perform learning.apply_teacher(action,jsonb_build_object('id',ref,'name',label,'cost',1,'active',false,'status','approved'));
     raise exception 'obsolete teacher action %',action using errcode='P0004';
   exception when sqlstate 'P0001' then null;end;
 end loop;
 for args in select value from jsonb_array_elements('[[2],[3,1],[null,1],["2",1],[2,0],{},null]') loop
   begin
     perform public.learn_student(tok[1],'lit_submit',packet||jsonb_build_object('answers',args));
     raise exception 'invalid answers accepted %',args using errcode='P0004';
   exception when sqlstate 'P0001' then null;end;
 end loop;
 insert into learning.credits(student_id,source,earned_at) select u[1],'prior/'||n,now() from generate_series(1,4) n;
 -- Wrong first answer on the second question. The server owns the result, account and award.
 args:=packet||jsonb_build_object('answers',array[2,3],'student_id',u[2],'score',100,'level',10,'xp',100);
 perform public.learn_student(tok[1],'lit_submit',args);
 state:=public.learn_student(tok[1],'lit_submit',args);
 select x into item from jsonb_array_elements(state->'literature') x where x->>'id'=ref::text;
 if item#>>'{result,correct}' is distinct from '1' or item#>>'{result,score}' is distinct from '50'
   or item#>>'{result,total}' is distinct from '2' or item->'result' ?| array['rank','participants','class_id']
   or state->'items' is distinct from '[]'::jsonb or state->>'xp' is distinct from '5' or state->>'level' is distinct from '2'
   or jsonb_array_length(state->'gifts') is distinct from 1 or state#>>'{gifts,0,level}' is distinct from '2'
   or state#>'{gifts,0,delivered_at}' is distinct from 'null'::jsonb or state#>>'{gifts,0,earned_at}' is null
   or (state#>'{gifts,0}') ? 'student_id'
   then raise exception 'single private award';end if;
 begin
   perform public.learn_student(tok[1],'lit_submit',packet||jsonb_build_object('answers',array[2,1]));
   raise exception 'first result overwritten' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 state:=public.learn_student(tok[2],'dashboard');
 if state->>'xp' is distinct from '0' or state->'gifts' is distinct from '[]'::jsonb or
   (public.learn_student(tok[2],'lit_open',packet)#>'{questions,0}') ?| array['picked','answer','explanation']
   then raise exception 'account isolation';end if;
 update learning.literature_sets set active=false where id=ref;
 state:=public.learn_student(tok[1],'lit_open',packet);
 if state#>>'{questions,1,picked}' is distinct from '3' or state#>>'{questions,1,answer}' is distinct from '1'
    or state#>>'{questions,1,explanation}' is distinct from 'more' then raise exception 'review';end if;
 begin
   perform public.learn_student(tok[2],'lit_submit',args);
   raise exception 'closed literature set' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 -- The real teacher endpoint checks admin before forwarding to this private helper.
 args:=jsonb_build_object('student_id',u[1],'level',2,'delivered',true);
 begin
   perform learning.apply_teacher('gift',args||'{"level":3}'::jsonb);
   raise exception 'unearned gift delivered' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 state:=learning.apply_teacher('gift',args);
 select x->>'delivered_at' into first_delivery from jsonb_array_elements(state->'gifts') x
   where x->>'student_id'=u[1]::text and x->>'level'='2';
 if first_delivery is null or not exists(select 1 from jsonb_array_elements(state->'students') x
   where x->>'id'=u[1]::text and x->>'xp'='5' and x->>'level'='2') then raise exception 'teacher gift list';end if;
 perform learning.apply_teacher('gift',args);
 state:=public.learn_student(tok[1],'dashboard');
 if state#>>'{gifts,0,delivered_at}' is distinct from first_delivery or state->>'xp' is distinct from '5'
    then raise exception 'repeated delivery';end if;
 perform learning.apply_teacher('gift',args||'{"delivered":false}'::jsonb);
 if public.learn_student(tok[1],'dashboard')#>'{gifts,0,delivered_at}' is distinct from 'null'::jsonb
    then raise exception 'delivery undo';end if;
 insert into learning.credits(student_id,source,earned_at) select u[1],'extra/'||n,clock_timestamp() from generate_series(1,41) n;
 perform learning.teacher_dashboard();
 state:=public.learn_student(tok[1],'dashboard');
 if state->>'xp' is distinct from '46' or state->>'level' is distinct from '10'
   or jsonb_array_length(state->'gifts') is distinct from 9 or state#>>'{gifts,0,level}' is distinct from '10'
   or (select count(*) from learning.level_gifts where student_id=u[1])<>9
   then raise exception 'all awards and level cap';end if;
end;
$verify$;
rollback;
