-- Run after the literature retry migration. Synthetic classmates share one set.
begin;
do $verify$
declare
 label text:=gen_random_uuid()::text; ref uuid:=gen_random_uuid(); grp uuid:=gen_random_uuid();
 u uuid[]:='{}'; tok text[]:='{}'; i int; action text;
 packet jsonb:=jsonb_build_object('id',ref); args jsonb; state jsonb; item jsonb;
 original jsonb; first_review jsonb; other_queue jsonb;
begin
 insert into learning.classes(id,name) values(grp,label);
 for i in 1..2 loop
   u[i]:=gen_random_uuid();
   tok[i]:=encode(extensions.gen_random_bytes(64),'hex');
   insert into public.students(id,name,pin) values(u[i],label||i,'0000');
   insert into public.student_sessions(student_id,token_hash,expires_at)
    values(u[i],encode(extensions.digest(tok[i],'sha256'),'hex'),now()+interval '2 minutes');
   insert into learning.members(class_id,student_id) values(grp,u[i]);
 end loop;
 insert into learning.literature_sets(id,sort_order,title,questions)
 values(ref,0,label,'[{"prompt":"A","options":["a","b"],"answer":1,"explanation":"why A"},
                      {"prompt":"B","options":["c","d","e"],"answer":3,"explanation":"why B"},
                      {"prompt":"C","options":["f","g","h"],"answer":2,"explanation":"why C"}]');

 foreach action in array array['lit_retry_open','lit_retry_submit'] loop
   begin
     perform public.learn_student(null,action,packet);
     raise exception 'anonymous retry access' using errcode='P0004';
   exception when sqlstate 'PT401' then null;end;
   begin
     perform public.learn_student(tok[1],action,packet||'{"revision":0,"answers":[1,3,2]}'::jsonb);
     raise exception 'retry before first submission' using errcode='P0004';
   exception when sqlstate 'P0001' then null;end;
 end loop;

 -- First submission earns a single point, leaving nonconsecutive questions 1 and 3.
 state:=public.learn_student(tok[1],'lit_submit',packet||'{"answers":[2,3,1]}'::jsonb);
 select x into item from jsonb_array_elements(state->'literature') x where x->>'id'=ref::text;
 original:=item->'result';
 first_review:=public.learn_student(tok[1],'lit_open',packet);
 if original->>'correct' is distinct from '1' or original->>'total' is distinct from '3'
   or item->>'remaining' is distinct from '2' or item->>'revision' is distinct from '0'
   or state->>'xp' is distinct from '1' then raise exception 'initial progress';end if;
 state:=public.learn_student(tok[1],'lit_retry_open',packet);
 if state->>'revision' is distinct from '0' or state->'questions' is distinct from
   '[{"number":1,"prompt":"A","options":["a","b"]},{"number":3,"prompt":"C","options":["f","g","h"]}]'::jsonb
   then raise exception 'wrong subset or answers exposed';end if;

 perform public.learn_student(tok[2],'lit_submit',packet||'{"answers":[1,1,2]}'::jsonb);
 other_queue:=public.learn_student(tok[2],'lit_retry_open',packet);
 if other_queue->>'revision' is distinct from '0' or other_queue->'questions' is distinct from
   '[{"number":2,"prompt":"B","options":["c","d","e"]}]'::jsonb
   then raise exception 'classmate queue mixed';end if;

 -- A client's revision and answers must match the actual queued questions.
 for args in select value from jsonb_array_elements('[
    {"answers":[1,2]}, {"revision":null,"answers":[1,2]}, {"revision":1,"answers":[1,2]},
    {"revision":0,"answers":[]}, {"revision":0,"answers":[1]}, {"revision":0,"answers":[1,3,2]},
    {"revision":0,"answers":[3,2]}, {"revision":0,"answers":[1,0]},
    {"revision":0,"answers":["1",2]}, {"revision":0,"answers":[1,null]},
    {"revision":0,"answers":{}}, {"revision":0}
 ]') loop
   begin
     perform public.learn_student(tok[1],'lit_retry_submit',packet||args);
     raise exception 'invalid retry accepted %',args using errcode='P0004';
   exception when sqlstate 'P0001' then null;end;
 end loop;
 state:=public.learn_student(tok[1],'lit_retry_submit',packet||'{"revision":0,"answers":[1,1]}'::jsonb);
 select x into item from jsonb_array_elements(state->'literature') x where x->>'id'=ref::text;
 if state#>>'{retry_result,correct}' is distinct from '1' or state#>>'{retry_result,total}' is distinct from '2'
   or state#>'{retry_result,questions}' is distinct from
    '[{"number":1,"prompt":"A","options":["a","b"],"answer":1,"picked":1,"explanation":"why A"},
      {"number":3,"prompt":"C","options":["f","g","h"],"answer":2,"picked":1,"explanation":"why C"}]'::jsonb
   or item->>'remaining' is distinct from '1' or item->>'revision' is distinct from '1'
   or item->'result' is distinct from original or state->>'xp' is distinct from '1'
   then raise exception 'partial correction or extra award';end if;

 -- A second incorrect try leaves the same subset. Even a same-length stale
 -- request from another device must not grade against the current revision.
 state:=public.learn_student(tok[1],'lit_retry_open',packet);
 if state->>'revision' is distinct from '1' or state->'questions' is distinct from
   '[{"number":3,"prompt":"C","options":["f","g","h"]}]'::jsonb
   then raise exception 'corrected question repeated';end if;
 state:=public.learn_student(tok[1],'lit_retry_submit',packet||'{"revision":1,"answers":[3]}'::jsonb);
 if state#>>'{retry_result,correct}' is distinct from '0' then raise exception 'repeated error misgraded';end if;
 begin
   perform public.learn_student(tok[1],'lit_retry_submit',packet||'{"revision":1,"answers":[2]}'::jsonb);
   raise exception 'stale retry accepted' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 state:=public.learn_student(tok[1],'lit_retry_open',packet);
 if state->>'revision' is distinct from '2' or state->'questions' is distinct from
   '[{"number":3,"prompt":"C","options":["f","g","h"]}]'::jsonb
   then raise exception 'unresolved question lost';end if;
 state:=public.learn_student(tok[1],'lit_retry_submit',packet||'{"revision":2,"answers":[2]}'::jsonb);
 if state#>>'{retry_result,correct}' is distinct from '1' or state#>>'{retry_result,total}' is distinct from '1'
   then raise exception 'final correction';end if;
 foreach action in array array['lit_retry_open','lit_retry_submit'] loop
   begin
     perform public.learn_student(tok[1],action,packet||'{"revision":3,"answers":[2]}'::jsonb);
     raise exception 'completed queue reopened' using errcode='P0004';
   exception when sqlstate 'P0001' then null;end;
 end loop;

 -- Re-read after completion. A first-attempt review stays distinct from practice.
 state:=public.learn_student(tok[1],'dashboard');
 select x into item from jsonb_array_elements(state->'literature') x where x->>'id'=ref::text;
 if item->>'remaining' is distinct from '0' or item->>'revision' is distinct from '3'
   or item->'result' is distinct from original or public.learn_student(tok[1],'lit_open',packet) is distinct from first_review
   or state->>'xp' is distinct from '1' or state->'gifts' is distinct from '[]'::jsonb
   or state->'items' is distinct from '[]'::jsonb or state ? 'retry_result'
   or item->'result' ?| array['rank','participants','class_id']
   or (select count(*) from learning.credits where student_id=u[1])<>1
   then raise exception 'retry changed first result, awards or class scores';end if;
 if public.learn_student(tok[2],'lit_retry_open',packet) is distinct from other_queue
   then raise exception 'retry changed another student';end if;
 state:=public.learn_student(tok[2],'lit_retry_submit',packet||'{"revision":0,"answers":[3]}'::jsonb);
 select x into item from jsonb_array_elements(state->'literature') x where x->>'id'=ref::text;
 if item->>'remaining' is distinct from '0' or item->>'revision' is distinct from '1'
   or item#>>'{result,correct}' is distinct from '2' or state->>'xp' is distinct from '1'
   or state->'items' is distinct from '[]'::jsonb then raise exception 'independent classmate correction';end if;
end;
$verify$;
rollback;
