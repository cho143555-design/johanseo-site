-- Exercise the complete student RPC in a subtransaction. Even a successful
-- check rolls back all synthetic sessions, grades, plays and progress.
do $verify$
declare
 marker text:=gen_random_uuid()::text; students uuid[]:='{}'; tokens text[]:='{}';
 i integer; k text; s jsonb; before_play jsonb; r jsonb; packet jsonb; f jsonb;
 keys text; lit uuid; cnt integer; expected int; tally int[]; hw text; turn_no integer;
 goals constant int[]:=array[5,15,30];
 board constant jsonb:=learning.jelly_paths();
 initial constant jsonb:='{"hits":[0,0,0],"side":0,"goals":[5,15,30]}';
 ready constant jsonb:='{"hits":[4,14,29],"side":1,"goals":[5,15,30]}';
 bonus int:=0; j int; pocket int; path_no int; factor int; contacts jsonb; earned jsonb; final_state jsonb;
begin
 foreach k in array array['anon','authenticated'] loop
   if has_table_privilege(k,'learning.pinball_awards','select,insert,update,delete')
    or has_table_privilege(k,'learning.pinball_plays','select,insert,update,delete')
    or has_table_privilege(k,'learning.pinball_jellies','select,insert,update,delete,truncate,references,trigger')
    or has_function_privilege(k,'learning.jelly_state(uuid)','execute')
    or has_function_privilege(k,'learning.jelly_paths()','execute')
    or has_function_privilege(k,'learning.jelly_round(jsonb,smallint[],integer[])','execute')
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
 -- Pocket 2 pays 3P. Fixed paths isolate each contact even if the randomized
 -- student round below never encounters a multiplier.
 r:=learning.jelly_round(ready,array[2]::smallint[],array[1]);
 if r is distinct from '{"points":30,"extra":0,"state":{"hits":[4,14,0],"side":0},
    "events":[{"path":1,"boost":10,"hits":[2],"awards":[2]}]}'::jsonb
   then raise exception 'x10 must apply to the completing ball';end if;
 r:=learning.jelly_round((r->'state')||jsonb_build_object('goals',goals),
                         array[2,2,2]::smallint[],array[0,5,4]);
 if r is distinct from '{"points":21,"extra":1,"state":{"hits":[0,0,0],"side":1},
    "events":[{"path":0,"boost":1,"hits":[],"awards":[]},
              {"path":5,"boost":5,"hits":[1],"awards":[1]},
              {"path":4,"boost":1,"hits":[0],"awards":[0]}]}'::jsonb
   then raise exception 'next ball must be normal, then x5, then one extra ball';end if;
 r:=learning.jelly_round(ready,array[2]::smallint[],array[9]);
 if r is distinct from '{"points":30,"extra":0,"state":{"hits":[4,0,0],"side":0},
    "events":[{"path":9,"boost":10,"hits":[1,2],"awards":[1,2]}]}'::jsonb
   then raise exception 'simultaneous multipliers must both reset and use only x10';end if;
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
  or before_play->'pinball_state' is distinct from initial
  or before_play->>'level2_homeworks' is distinct from '1' or before_play->>'level2_required' is distinct from '3'
  or before_play->>'level' is distinct from '1' then raise exception 'first homework should award 45 balls only';end if;
 packet:=jsonb_build_object('count',45,'request_id',gen_random_uuid());
 begin
  perform public.learn_student(null,'pinball_play',packet);
  raise exception 'invalid identity' using errcode='P0004';
 exception when sqlstate 'PT401' then null;end;
 foreach f in array array[packet||'{"count":0}',packet||'{"count":51}',packet||'{"count":1.5}',
   packet||'{"count":"1"}',packet||'{"points":10}',packet||'{"slots":[4]}',
   packet||'{"events":[]}',packet||'{"paths":[1]}',packet||'{"boost":10}',packet||'{"extra":1}',
   packet||jsonb_build_object('student_id',students[2]),packet-'request_id',packet-'count'] loop
  begin
   perform public.learn_student(tokens[1],'pinball_play',f);
   raise exception 'malformed request' using errcode='P0004';
  exception when sqlstate 'P0001' then null;end;
 end loop;
 r:=public.learn_student(tokens[1],'pinball_play',packet);
 if jsonb_array_length(r->'slots') is distinct from 45 or jsonb_array_length(r->'events') is distinct from 45
   then raise exception 'missing slots or events';end if;
 -- Recount actual contacts from the board, not the returned boost or prizes.
 tally:=array[0,0,0]; expected:=0;
 for i in 0..44 loop
   pocket:=(r->'slots'->>i)::int;
   f:=r->'events'->i;
   path_no:=(f->>'path')::int;
   if pocket is null or pocket not between 0 and 8 or path_no is null
      or path_no not between 0 and 31 or path_no%2<>i%2
     then raise exception 'invalid pocket or launch side';end if;
   contacts:=board->pocket->path_no;
   factor:=1; earned:='[]';
   for j in select value::int from jsonb_array_elements_text(contacts) loop
     tally[j+1]:=(tally[j+1]+1)%goals[j+1];
     if tally[j+1]=0 then
       earned:=earned||to_jsonb(j);
       if j=0 then bonus:=bonus+1;end if;
       factor:=greatest(factor,(array[1,5,10])[j+1]);
     end if;
   end loop;
   if f is distinct from jsonb_build_object('path',path_no,'hits',contacts,'boost',factor,'awards',earned)
     then raise exception 'incorrect jelly event at ball %',i+1;end if;
   expected:=expected+(array[1,2,3,5,10,5,3,2,1])[pocket+1]*factor;
 end loop;
 final_state:=jsonb_build_object('side',1,'hits',tally,'goals',goals);
 if expected not between 45 and 660 or expected is null
  or (r->>'points')::int is distinct from expected or (r#>>'{growth,xp}')::int is distinct from expected
  or (r#>>'{growth,pinball_balls}')::int is distinct from bonus
  or r#>'{growth,pinball_state}' is distinct from final_state
  or r#>>'{growth,level2_homeworks}' is distinct from '1'
  or r#>>'{growth,level2_required}' is distinct from '3'
  or r#>>'{growth,level}' is distinct from '1' or r#>'{growth,gifts}' is distinct from '[]'::jsonb
  then raise exception 'credit, balance or gifts mismatch';end if;
 if public.learn_student(tokens[1],'pinball_play',packet) is distinct from r
   or (select count(*) from learning.pinball_plays where student_id=students[1])<>1
   then raise exception 'non-idempotent replay'; end if;
 s:=public.learn_student(tokens[1],'dashboard');
 if s->'pinball_state' is distinct from final_state or learning.jelly_state(students[2]) is distinct from initial
   or (s->>'xp')::int is distinct from expected or (s->>'pinball_balls')::int is distinct from bonus
   or (select events from learning.pinball_plays where student_id=students[1]) is distinct from r->'events'
   or coalesce((select balls from learning.pinball_awards where student_id=students[1]
                 and source='jelly/'||(packet->>'request_id')),0) is distinct from bonus
   then raise exception 'incorrect persisted progress or repeated jelly award';end if;
 begin
  perform public.learn_student(tokens[1],'pinball_play',packet||'{"count":1}');
  raise exception 'inconsistent replay accepted' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 for i in 1..2 loop
  begin
   perform public.learn_student(tokens[i],'pinball_play',jsonb_build_object(
     'count',case when i=1 then bonus+1 else 1 end,'request_id',gen_random_uuid()));
   raise exception 'overdraft' using errcode='P0004';
  exception when sqlstate 'P0001' then if sqlerrm<>'보유한 공이 부족해요.' then raise;end if;end;
 end loop;
 select id into strict keys from learning.quick_keys where id like 'sound-%' limit 1;
 f:=jsonb_build_object('id',keys,'kind','sound','pick',1);
 perform public.learn_student(tokens[1],'quick_answer',f);
 s:=public.learn_student(tokens[1],'quick_answer',f||'{"pick":2}');
 if (s#>>'{growth,pinball_balls}')::int is distinct from bonus+1 then raise exception 'duplicate study award';end if;
 select id,jsonb_array_length(questions) into strict lit,cnt from learning.literature_sets
  where active and questions->0 ? 'sheet' limit 1;
 packet:=jsonb_build_object('id',lit,'reader','ox1','answers',array_fill(1,array[cnt]));
 perform public.learn_student(tokens[1],'lit_submit',packet);
 s:=public.learn_student(tokens[1],'lit_submit',packet);
 if (s->>'pinball_balls')::int is distinct from bonus+1+cnt or (s->>'xp')::int is distinct from expected then
   raise exception 'literature award';end if;
 packet:=jsonb_build_object('id',lit,'reader','ox1','number',1);
 perform public.learn_student(tokens[1],'lit_mark',packet||'{"saved":true}');
 for i in 1..2 loop
   f:=public.learn_student(tokens[1],'lit_book_open',packet);
   s:=public.learn_student(tokens[1],'lit_book_submit',packet||jsonb_build_object('revision',f->'revision','pick',1));
   if (s->>'pinball_balls')::int is distinct from bonus+2+cnt or (s#>>'{bookmark_result,credited}')::boolean is distinct from (i=1)
      then raise exception 'daily bookmark award'; end if;
 end loop;
 -- One student has enough points for two levels, another is one point
 -- short of Lv.2. Repeating a homework and studying cannot open the gate.
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[1],'above-threshold',clock_timestamp(),750-expected),
        (students[3],'below-threshold',clock_timestamp(),194);
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
  values(students[1],marker||1,marker,to_jsonb(array_fill(1,array[45])),45,45,'[]',clock_timestamp(),'{}');
 s:=public.learn_student(tokens[1],'dashboard');
 if s->>'level2_homeworks' is distinct from '1' or s->>'level' is distinct from '1'
  or s->'gifts' is distinct from '[]'::jsonb or (s->>'pinball_balls')::int is distinct from bonus+2+cnt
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
   elsif s->>'level' is distinct from '3' or s->>'xp' is distinct from '750'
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
