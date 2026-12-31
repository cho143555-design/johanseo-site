-- Exercise the complete student RPC in a subtransaction. Even a successful
-- check rolls back all synthetic sessions, grades, plays and progress.
do $verify$
declare
 marker text:=gen_random_uuid()::text; students uuid[]:='{}'; tokens text[]:='{}';
 i integer; k text; s jsonb; before_play jsonb; r jsonb; packet jsonb; f jsonb;
 keys text; lit uuid; cnt integer; expected int; tally int[]; hw text; turn_no integer;
begin
 foreach k in array array['anon','authenticated'] loop
   if has_table_privilege(k,'learning.pinball_awards','select,insert,update,delete')
    or has_table_privilege(k,'learning.pinball_plays','select,insert,update,delete')
    or has_function_privilege(k,'learning.pinball_balance(uuid)','execute')
    or has_function_privilege(k,'learning.first_homeworks(uuid)','execute')
    or has_function_privilege(k,'learning.pinball_slot(integer)','execute')
    or has_function_privilege(k,'learning.pinball_play(uuid,jsonb)','execute')
    then raise exception 'unsafe privileges'; end if;
 end loop;
 select array_agg(n order by dest) into tally from
   (select learning.pinball_slot(x) dest,count(*)::int n from generate_series(0,199) x group by 1) t;
 if tally is distinct from array[50,30,14,5,2,5,14,30,50] then raise exception 'odds mismatch';end if;
 if learning.level_thresholds() is distinct from array[0,225,500,825,1200,1625,2100,2625,3200,3825]
  then raise exception 'level thresholds';end if;
 for i in 1..3 loop
  students[i]:=gen_random_uuid();
  tokens[i]:=encode(extensions.gen_random_bytes(64),'hex');
  insert into public.students(id,name,pin) values(students[i],marker||i,'0000');
  insert into public.student_sessions(student_id,token_hash,expires_at)
   values(students[i],encode(extensions.digest(tokens[i],'sha256'),'hex'),now()+interval '2 minutes');
 end loop;
 insert into public.problem_sets(set_code,title,material,category,question_count,created_at)
 values(marker,marker,marker,marker,45,now()-interval '1 minute');
 for i in 1..3 loop
  insert into public.assignment_targets(set_code,student_name) values(marker,marker||i);
  insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
   values(students[i],marker||i,marker,to_jsonb(array_fill(1,array[45])),44,45,'[2]',clock_timestamp(),'{}');
 end loop;
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[2],'homework/'||marker,now(),30),
        (students[3],'homework/'||marker,now(),30);
 -- This student's gift predates the higher thresholds.
 insert into learning.level_gifts(student_id,level,earned_at,delivered_at)
   values(students[2],2,now(),now());
 s:=public.learn_student(tokens[2],'dashboard');
 if s->>'level' is distinct from '2' or s#>>'{gifts,0,delivered_at}' is null
  or s->>'xp' is distinct from '30' or s->>'pinball_balls' is distinct from '0' then
  raise exception 'existing credit must survive without a new award';end if;
 perform public.learn_student(tokens[1],'dashboard');
 before_play:=public.learn_student(tokens[1],'dashboard');
 if before_play->>'xp' is distinct from '0' or before_play->>'pinball_balls' is distinct from '45'
  or before_play->>'level2_homeworks' is distinct from '1' or before_play->>'level2_required' is distinct from '3'
  or before_play->>'level' is distinct from '1' then raise exception 'first homework should award 45 balls only';end if;
 packet:=jsonb_build_object('count',45,'request_id',gen_random_uuid());
 begin
  perform public.learn_student(null,'pinball_play',packet);
  raise exception 'invalid identity' using errcode='P0004';
 exception when sqlstate 'PT401' then null;end;
 foreach f in array array[packet||'{"count":0}',packet||'{"count":51}',packet||'{"count":1.5}',
   packet||'{"count":"1"}',packet||'{"points":10}',packet||'{"slots":[4]}',
   packet||jsonb_build_object('student_id',students[2]),packet-'request_id',packet-'count'] loop
  begin
   perform public.learn_student(tokens[1],'pinball_play',f);
   raise exception 'malformed request' using errcode='P0004';
  exception when sqlstate 'P0001' then null;end;
 end loop;
 r:=public.learn_student(tokens[1],'pinball_play',packet);
 select sum((array[1,2,3,5,10,5,3,2,1])[x::int+1])::int into expected from jsonb_array_elements_text(r->'slots') x;
 if jsonb_array_length(r->'slots') is distinct from 45 or expected is null
  or (r->>'points')::int is distinct from expected or (r#>>'{growth,xp}')::int is distinct from expected
  or r#>>'{growth,pinball_balls}' is distinct from '0'
  or r#>>'{growth,level2_homeworks}' is distinct from '1'
  or r#>>'{growth,level2_required}' is distinct from '3'
  or r#>>'{growth,level}' is distinct from '1' or r#>'{growth,gifts}' is distinct from '[]'::jsonb
  then raise exception 'credit, balance or gifts mismatch';end if;
 if public.learn_student(tokens[1],'pinball_play',packet) is distinct from r
   or (select count(*) from learning.pinball_plays where student_id=students[1])<>1
   then raise exception 'non-idempotent replay'; end if;
 begin
  perform public.learn_student(tokens[1],'pinball_play',packet||'{"count":1}');
  raise exception 'inconsistent replay accepted' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 for i in 1..2 loop
  begin
   perform public.learn_student(tokens[i],'pinball_play',jsonb_build_object('count',1,'request_id',gen_random_uuid()));
   raise exception 'overdraft' using errcode='P0004';
  exception when sqlstate 'P0001' then if sqlerrm<>'보유한 공이 부족해요.' then raise;end if;end;
 end loop;
 select id into strict keys from learning.quick_keys where id like 'sound-%' limit 1;
 f:=jsonb_build_object('id',keys,'kind','sound','pick',1);
 perform public.learn_student(tokens[1],'quick_answer',f);
 s:=public.learn_student(tokens[1],'quick_answer',f||'{"pick":2}');
 if s#>>'{growth,pinball_balls}' is distinct from '1' then raise exception 'duplicate study award';end if;
 select id,jsonb_array_length(questions) into strict lit,cnt from learning.literature_sets
  where active and questions->0 ? 'sheet' limit 1;
 packet:=jsonb_build_object('id',lit,'reader','ox1','answers',array_fill(1,array[cnt]));
 perform public.learn_student(tokens[1],'lit_submit',packet);
 s:=public.learn_student(tokens[1],'lit_submit',packet);
 if (s->>'pinball_balls')::int is distinct from 1+cnt or (s->>'xp')::int is distinct from expected then
   raise exception 'literature award';end if;
 packet:=jsonb_build_object('id',lit,'reader','ox1','number',1);
 perform public.learn_student(tokens[1],'lit_mark',packet||'{"saved":true}');
 for i in 1..2 loop
   f:=public.learn_student(tokens[1],'lit_book_open',packet);
   s:=public.learn_student(tokens[1],'lit_book_submit',packet||jsonb_build_object('revision',f->'revision','pick',1));
   if (s->>'pinball_balls')::int is distinct from 2+cnt or (s#>>'{bookmark_result,credited}')::boolean is distinct from (i=1)
      then raise exception 'daily bookmark award'; end if;
 end loop;
 -- One student has enough points for two levels, another is one point
 -- short of Lv.2. Repeating a homework and studying cannot open the gate.
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[1],'above-threshold',clock_timestamp(),500-expected),
        (students[3],'below-threshold',clock_timestamp(),194);
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
  values(students[1],marker||1,marker,to_jsonb(array_fill(1,array[45])),45,45,'[]',clock_timestamp(),'{}');
 s:=public.learn_student(tokens[1],'dashboard');
 if s->>'level2_homeworks' is distinct from '1' or s->>'level' is distinct from '1'
  or s->'gifts' is distinct from '[]'::jsonb or (s->>'pinball_balls')::int is distinct from 2+cnt
  then raise exception 'non-homework or repeated submission counted';end if;
 for turn_no in 2..3 loop
  hw:=gen_random_uuid()::text;
  insert into public.problem_sets(set_code,title,material,category,question_count,created_at)
   values(hw,hw,hw,hw,1,now()-interval '1 minute');
  foreach i in array array[1,3] loop
   insert into public.assignment_targets(set_code,student_name) values(hw,marker||i);
   insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
    values(students[i],marker||i,hw,'[1]',1,1,'[]',clock_timestamp(),'{}');
   s:=public.learn_student(tokens[i],'dashboard');
   if (s->>'level2_homeworks')::int is distinct from turn_no
     then raise exception 'distinct homework count including legacy sources';end if;
   if turn_no=2 or i=3 then
    if s->>'level' is distinct from '1' or s->'gifts' is distinct from '[]'::jsonb
      then raise exception 'unlocked before meeting both conditions';end if;
   elsif s->>'level' is distinct from '3' or s->>'xp' is distinct from '500'
      or jsonb_array_length(s->'gifts') is distinct from 2
      or s#>>'{gifts,0,level}' is distinct from '3' or s#>>'{gifts,1,level}' is distinct from '2' then
     raise exception 'third homework must unlock all earned levels';end if;
  end loop;
 end loop;
 if s->>'xp' is distinct from '224' or s->>'pinball_balls' is distinct from '2'
   then raise exception 'historical homework paid twice';end if;
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[3],'last-point',clock_timestamp(),1);
 perform public.learn_student(tokens[3],'dashboard');
 s:=public.learn_student(tokens[3],'dashboard');
 if s->>'xp' is distinct from '225' or s->>'level' is distinct from '2'
   or jsonb_array_length(s->'gifts') is distinct from 1 or s#>>'{gifts,0,level}' is distinct from '2'
   then raise exception 'Lv.2 must be earned exactly once at 225P and three homeworks';end if;
 -- Crossing the old level twice must not duplicate the gift. The new
 -- boundary should unlock exactly once with the old points still counted.
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[2],'boundary',clock_timestamp(),469);
 s:=public.learn_student(tokens[2],'dashboard');
 if s->>'xp' is distinct from '499' or s->>'level' is distinct from '2' or jsonb_array_length(s->'gifts')<>1
   then raise exception 'early unlock';end if;
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[2],'threshold',clock_timestamp(),1);
 perform public.learn_student(tokens[2],'dashboard');
 s:=public.learn_student(tokens[2],'dashboard');
 if s->>'xp' is distinct from '500' or s->>'level' is distinct from '3' or jsonb_array_length(s->'gifts')<>2
    or s#>>'{gifts,1,delivered_at}' is null then raise exception 'new unlock';end if;
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[2],'last',clock_timestamp(),3325);
 s:=public.learn_student(tokens[2],'dashboard');
 if s->>'xp' is distinct from '3825' or s->>'level' is distinct from '10' or jsonb_array_length(s->'gifts')<>9
    then raise exception 'cap';end if;
 raise exception 'discard fixtures' using errcode='ZP001';
exception when sqlstate 'ZP001' then
 if exists(select from public.students fixture where fixture.id=any(students)) then raise exception 'fixture not rolled back'; end if;
end;
$verify$;
