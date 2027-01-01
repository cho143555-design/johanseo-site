-- Exercise the complete student RPC in a subtransaction. Even a successful
-- check rolls back all synthetic sessions, grades, plays and progress.
do $verify$
declare
 marker text:=gen_random_uuid()::text; students uuid[]:='{}'; tokens text[]:='{}';
 i integer; k text; s jsonb; before_play jsonb; r jsonb; packet jsonb; f jsonb;
 keys text; lit uuid; cnt integer; expected int; tally int[]; hw text; turn_no integer;
 goals constant int[]:=array[6,6,6];
 board constant jsonb:=learning.jelly_paths();
 initial constant jsonb:='{"hits":[0,0,0],"side":0,"goals":[6,6,6]}';
 ready constant jsonb:='{"hits":[5,5,5],"side":1,"goals":[6,6,6]}';
 bonus int:=0; j int; pocket int; path_no int; factor int; contacts jsonb; earned jsonb; final_state jsonb;
 contact_no int; award_at jsonb;
 old_id uuid:=gen_random_uuid(); old_slots smallint[]:=array_fill(0::smallint,array[20]); old_round jsonb;
 thresholds constant int[]:=array[0,600,1430,2490,3780,5300,7050,9030,11240,13680];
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
 if tally is distinct from array[69,14,10,2,10,2,10,14,69] then raise exception 'odds mismatch';end if;
 if learning.level_thresholds() is distinct from thresholds
  then raise exception 'level thresholds';end if;
 -- Each target can advance at most once per ball on all 288 paths.
 if jsonb_array_length(board) is distinct from 9 or exists (
   select 1 from jsonb_array_elements(board) p(paths)
   where jsonb_array_length(p.paths)<>32 or exists (
     select 1 from jsonb_array_elements(p.paths) t(hits)
     where jsonb_array_length(t.hits)<>(select count(distinct value) from jsonb_array_elements(t.hits))
        or not (t.hits <@ '[0,1,2]'::jsonb)))
   then raise exception 'invalid or repeated targets on a launch path';end if;
 -- All six balls physically bounce on target 0 multiple times. Only the
 -- sixth distinct ball completes the target and awards ten more balls.
 r:=learning.jelly_round(initial,array[3,0,1,0,1,0]::smallint[],array[6,11,28,11,28,11]);
 if r is distinct from '{"points":12,"extra":10,"state":{"hits":[0,0,0],"side":0},
    "events":[{"path":6,"boost":1,"hits":[0],"awards":[],"awardAt":[]},
              {"path":11,"boost":1,"hits":[0],"awards":[],"awardAt":[]},
              {"path":28,"boost":1,"hits":[0],"awards":[],"awardAt":[]},
              {"path":11,"boost":1,"hits":[0],"awards":[],"awardAt":[]},
              {"path":28,"boost":1,"hits":[0],"awards":[],"awardAt":[]},
              {"path":11,"boost":1,"hits":[0],"awards":[0],"awardAt":[0]}]}'::jsonb
   then raise exception 'only the sixth distinct ball must award ten balls';end if;
 -- Pocket 2 pays 3P. The x10 reward applies to this ball and then resets.
 r:=learning.jelly_round(ready,array[2]::smallint[],array[1]);
 if r is distinct from '{"points":30,"extra":0,"state":{"hits":[5,5,0],"side":0},
    "events":[{"path":1,"boost":10,"hits":[2],"awards":[2],"awardAt":[0]}]}'::jsonb
   then raise exception 'x10 must apply to the completing ball';end if;
 r:=learning.jelly_round((r->'state')||jsonb_build_object('goals',goals),
                         array[2,2,2]::smallint[],array[0,5,16]);
 if r is distinct from '{"points":21,"extra":10,"state":{"hits":[0,0,1],"side":1},
    "events":[{"path":0,"boost":1,"hits":[],"awards":[],"awardAt":[]},
              {"path":5,"boost":5,"hits":[1],"awards":[1],"awardAt":[0]},
              {"path":16,"boost":1,"hits":[0,2],"awards":[0],"awardAt":[0]}]}'::jsonb
   then raise exception 'next ball must be normal, then x5, then ten extra balls';end if;
 r:=learning.jelly_round(ready,array[2]::smallint[],array[9]);
 if r is distinct from '{"points":30,"extra":0,"state":{"hits":[5,0,0],"side":0},
    "events":[{"path":9,"boost":10,"hits":[1,2],"awards":[1,2],"awardAt":[0,1]}]}'::jsonb
   then raise exception 'simultaneous multipliers must both reset and use only x10';end if;
 -- Physical hits [0,0,2,1] become [0,2,1]. Only 0 and 1 finish.
 r:=learning.jelly_round(initial||'{"hits":[5,5,4]}',array[5]::smallint[],array[0]);
 if r is distinct from '{"points":25,"extra":10,"state":{"hits":[0,0,5],"side":1},
    "events":[{"path":0,"boost":5,"hits":[0,2,1],"awards":[0,1],"awardAt":[0,2]}]}'::jsonb
   then raise exception 'reward positions must index the unique ordered targets';end if;
 r:=learning.jelly_round(initial||'{"hits":[5,5,5]}',array[6]::smallint[],array[0]);
 if r is distinct from '{"points":30,"extra":10,"state":{"hits":[0,0,0],"side":1},
    "events":[{"path":0,"boost":10,"hits":[0,1,2],"awards":[0,1,2],"awardAt":[0,1,2]}]}'::jsonb
   then raise exception 'ball bonus must stack with the higher multiplier';end if;
 for i in 1..4 loop
  students[i]:=gen_random_uuid();
  tokens[i]:=encode(extensions.gen_random_bytes(64),'hex');
  insert into public.students(id,name,pin) values(students[i],marker||i,'0000');
  insert into public.student_sessions(student_id,token_hash,expires_at)
   values(students[i],encode(extensions.digest(tokens[i],'sha256'),'hex'),now()+interval '2 minutes');
 end loop;
 insert into public.problem_sets(set_code,title,material,category,question_count,created_at)
 values(marker,marker,marker,marker,45,now()-interval '1 minute');
 for i in 1..4 loop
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
 if before_play->>'xp' is distinct from '0' or before_play->>'pinball_balls' is distinct from '30'
  or before_play->'pinball_state' is distinct from initial
  or before_play->>'level2_homeworks' is distinct from '1' or before_play->>'level2_required' is distinct from '3'
  or before_play->>'level' is distinct from '1' then raise exception '45-question homework should award 30 balls only';end if;
 packet:=jsonb_build_object('count',10,'request_id',gen_random_uuid());
 begin
  perform public.learn_student(null,'pinball_play',packet);
  raise exception 'invalid identity' using errcode='P0004';
 exception when sqlstate 'PT401' then null;end;
 foreach f in array array[packet||'{"count":0}',packet||'{"count":51}',packet||'{"count":1.5}',
   packet||'{"count":"1"}',packet||'{"points":10}',packet||'{"slots":[4]}',
   packet||'{"events":[]}',packet||'{"paths":[1]}',packet||'{"boost":10}',packet||'{"extra":10}',
   packet||'{"awardAt":[0]}',packet||'{"hits":[0]}',packet||'{"awards":[0]}',
   packet||jsonb_build_object('student_id',students[2]),packet-'request_id',packet-'count'] loop
  begin
   perform public.learn_student(tokens[1],'pinball_play',f);
   raise exception 'malformed request' using errcode='P0004';
  exception when sqlstate 'P0001' then
    if f->>'count'='51' and sqlerrm<>'핀볼 요청을 확인해 주세요.' then raise;end if;
  end;
 end loop;
 -- New requests over 10 must fail even with a sufficient balance. Test the
 -- old upper limit separately from syntactically invalid counts above 50.
 foreach i in array array[11,20,30,50] loop
  begin
   perform public.learn_student(tokens[1],'pinball_play',jsonb_build_object('count',i,'request_id',gen_random_uuid()));
   raise exception 'oversized launch accepted' using errcode='P0004';
  exception when sqlstate 'P0001' then
   if sqlerrm<>'한 번에 공 10개까지 발사할 수 있어요.' then raise;end if;
  end;
 end loop;
 begin
  perform public.learn_student(tokens[2],'pinball_play',jsonb_build_object('count',1,'request_id',gen_random_uuid()));
  raise exception 'overdraft' using errcode='P0004';
 exception when sqlstate 'P0001' then if sqlerrm<>'보유한 공이 부족해요.' then raise;end if;end;
 r:=public.learn_student(tokens[1],'pinball_play',packet);
 if jsonb_array_length(r->'slots') is distinct from 10 or jsonb_array_length(r->'events') is distinct from 10
   then raise exception 'missing slots or events';end if;
 -- Recount actual contacts from the board, not the returned boost or prizes.
 tally:=array[0,0,0]; expected:=0;
 for i in 0..9 loop
   pocket:=(r->'slots'->>i)::int;
   f:=r->'events'->i;
   path_no:=(f->>'path')::int;
   if pocket is null or pocket not between 0 and 8 or path_no is null
      or path_no not between 0 and 31 or path_no%2<>i%2
     then raise exception 'invalid pocket or launch side';end if;
   contacts:=board->pocket->path_no;
   factor:=1; earned:='[]'; award_at:='[]';
   for contact_no in 0..jsonb_array_length(contacts)-1 loop
     j:=(contacts->>contact_no)::int;
     tally[j+1]:=(tally[j+1]+1)%goals[j+1];
     if tally[j+1]=0 then
       earned:=earned||to_jsonb(j);
       award_at:=award_at||to_jsonb(contact_no);
       if j=0 then bonus:=bonus+10;end if;
       factor:=greatest(factor,(array[1,5,10])[j+1]);
     end if;
   end loop;
   if f is distinct from jsonb_build_object('path',path_no,'hits',contacts,'boost',factor,
                                            'awards',earned,'awardAt',award_at)
     then raise exception 'incorrect jelly event at ball %',i+1;end if;
   expected:=expected+(array[1,2,3,5,10,5,3,2,1])[pocket+1]*factor;
 end loop;
 final_state:=jsonb_build_object('side',0,'hits',tally,'goals',goals);
 -- Ten balls permit at most one completion per target and leave 20 unused.
 if expected not between 10 and 230 or expected is null or bonus not in (0,10)
  or (r->>'points')::int is distinct from expected or (r#>>'{growth,xp}')::int is distinct from expected
  or (r#>>'{growth,pinball_balls}')::int is distinct from 20+bonus
  or r#>'{growth,thresholds}' is distinct from to_jsonb(thresholds)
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
   or (s->>'xp')::int is distinct from expected or (s->>'pinball_balls')::int is distinct from 20+bonus
   or learning.pinball_balance(students[1]) is distinct from 20+bonus
   or (select state from learning.pinball_jellies where student_id=students[1]) is distinct from final_state-'goals'
   or (select points from learning.credits where student_id=students[1]
        and source='pinball/'||(packet->>'request_id')) is distinct from expected
   or (select events from learning.pinball_plays where student_id=students[1]) is distinct from r->'events'
   or coalesce((select balls from learning.pinball_awards where student_id=students[1]
                 and source='jelly/'||(packet->>'request_id')),0) is distinct from bonus
   then raise exception 'incorrect persisted progress or repeated jelly award';end if;
 begin
  perform public.learn_student(tokens[1],'pinball_play',packet||'{"count":1}');
  raise exception 'inconsistent replay accepted' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 -- Simulate a saved 20-ball request from before the cap. These alternating
 -- paths have no contacts, pay 1P each and leave the jelly state unchanged.
 -- Replaying must read the old result even with fewer than 20 balls left.
 old_round:=learning.jelly_round(final_state,old_slots,array[0,3,0,3,0,3,0,3,0,3,0,3,0,3,0,3,0,3,0,3]);
 insert into learning.pinball_plays(student_id,request_id,played_at,slots,points,events)
  values(students[1],old_id,clock_timestamp(),old_slots,20,old_round->'events');
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[1],'pinball/'||old_id,clock_timestamp(),20);
 expected:=expected+20;
 packet:=jsonb_build_object('count',20,'request_id',old_id);
 s:=public.learn_student(tokens[1],'pinball_play',packet);
 if s->'slots' is distinct from to_jsonb(old_slots) or s->'events' is distinct from old_round->'events'
   or s->>'points' is distinct from '20' or (s#>>'{growth,xp}')::int is distinct from expected
   or (s#>>'{growth,pinball_balls}')::int is distinct from bonus
   or s#>'{growth,pinball_state}' is distinct from final_state
   or public.learn_student(tokens[1],'pinball_play',packet) is distinct from s
   or (select count(*) from learning.pinball_plays where student_id=students[1])<>2
   or (select count(*) from learning.credits where student_id=students[1])<>2
   then raise exception 'legacy 20-ball retry must return the saved receipt exactly once';end if;
 if bonus<10 then
  begin
   perform public.learn_student(tokens[1],'pinball_play',jsonb_build_object(
     'count',bonus+1,'request_id',gen_random_uuid()));
   raise exception 'overdraft' using errcode='P0004';
  exception when sqlstate 'P0001' then if sqlerrm<>'보유한 공이 부족해요.' then raise;end if;end;
 end if;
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
 -- Repeating a homework and studying cannot open the gate.
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
  values(students[1],marker||1,marker,to_jsonb(array_fill(1,array[45])),45,45,'[]',clock_timestamp(),'{}');
 s:=public.learn_student(tokens[1],'dashboard');
 if s->>'level2_homeworks' is distinct from '1' or s->>'level' is distinct from '1'
  or s->'gifts' is distinct from '[]'::jsonb or (s->>'pinball_balls')::int is distinct from bonus+2+cnt
  then raise exception 'non-homework or repeated submission counted';end if;
 -- Student 4 has exactly enough for two levels. Student 3 has a 30P legacy
 -- credit and remains one point short of level 2 even after three assignments.
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[4],'above-threshold',clock_timestamp(),1430),
        (students[3],'below-threshold',clock_timestamp(),569);
 s:=public.learn_student(tokens[4],'dashboard');
 if s->>'xp' is distinct from '1430' or s->>'level2_homeworks' is distinct from '1'
   or s->>'pinball_balls' is distinct from '30'
   or s->>'level' is distinct from '1' or s->'gifts' is distinct from '[]'::jsonb
   then raise exception 'one homework cannot unlock levels regardless of XP';end if;
 for turn_no in 2..3 loop
  hw:=gen_random_uuid()::text;
  insert into public.problem_sets(set_code,title,material,category,question_count,created_at)
   values(hw,hw,hw,hw,1,now()-interval '1 minute');
  foreach i in array array[4,3] loop
   insert into public.assignment_targets(set_code,student_name) values(hw,marker||i);
   insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
    values(students[i],marker||i,hw,'[1]',1,1,'[]',clock_timestamp(),'{}');
   s:=public.learn_student(tokens[i],'dashboard');
   if (s->>'level2_homeworks')::int is distinct from turn_no
     then raise exception 'distinct homework count including legacy sources';end if;
   if (s->>'pinball_balls')::int is distinct from 30*(turn_no-case when i=3 then 1 else 0 end)
     then raise exception 'each new one-question homework must also award 30 balls';end if;
   if turn_no=2 or i=3 then
    if s->>'level' is distinct from '1' or s->'gifts' is distinct from '[]'::jsonb
      then raise exception 'unlocked before meeting both conditions';end if;
   elsif s->>'level' is distinct from '3' or s->>'xp' is distinct from '1430'
      or jsonb_array_length(s->'gifts') is distinct from 2
      or s#>>'{gifts,0,level}' is distinct from '3' or s#>>'{gifts,1,level}' is distinct from '2' then
     raise exception 'third homework must unlock all earned levels';end if;
  end loop;
 end loop;
 if s->>'xp' is distinct from '599' or s->>'pinball_balls' is distinct from '60'
   then raise exception 'historical homework paid twice';end if;
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[3],'last-point',clock_timestamp(),1);
 perform public.learn_student(tokens[3],'dashboard');
 s:=public.learn_student(tokens[3],'dashboard');
 if s->>'xp' is distinct from '600' or s->>'level' is distinct from '2'
   or jsonb_array_length(s->'gifts') is distinct from 1 or s#>>'{gifts,0,level}' is distinct from '2'
   then raise exception 'Lv.2 must be earned exactly once at 600P and three homeworks';end if;
 -- Crossing the old level twice must not duplicate the gift. The new
 -- boundary should unlock exactly once with the old points still counted.
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[2],'boundary',clock_timestamp(),1399);
 s:=public.learn_student(tokens[2],'dashboard');
 if s->>'xp' is distinct from '1429' or s->>'level' is distinct from '2' or jsonb_array_length(s->'gifts')<>1
   then raise exception 'early unlock';end if;
 insert into learning.credits(student_id,source,earned_at,points)
  values(students[2],'threshold',clock_timestamp(),1);
 perform public.learn_student(tokens[2],'dashboard');
 s:=public.learn_student(tokens[2],'dashboard');
 if s->>'xp' is distinct from '1430' or s->>'level' is distinct from '3' or jsonb_array_length(s->'gifts')<>2
    or s#>>'{gifts,1,delivered_at}' is null then raise exception 'new unlock';end if;
 -- Existing Lv.2 permanently satisfies the sole homework gate. Check each
 -- threshold on both sides, including Lv.9 at 13679P and Lv.10 at 13680P.
 for i in 4..10 loop
   insert into learning.credits(student_id,source,earned_at,points)
    values(students[2],'before/'||i,clock_timestamp(),thresholds[i]-thresholds[i-1]-1);
   s:=public.learn_student(tokens[2],'dashboard');
   if (s->>'xp')::int is distinct from thresholds[i]-1 or (s->>'level')::int is distinct from i-1
      or jsonb_array_length(s->'gifts') is distinct from i-2
      then raise exception 'early unlock of level %',i;end if;
   insert into learning.credits(student_id,source,earned_at,points)
    values(students[2],'at/'||i,clock_timestamp(),1);
   s:=public.learn_student(tokens[2],'dashboard');
   if (s->>'xp')::int is distinct from thresholds[i] or (s->>'level')::int is distinct from i
      or s->>'level2_homeworks' is distinct from '1'
      or jsonb_array_length(s->'gifts') is distinct from i-1 or (s#>>'{gifts,0,level}')::int is distinct from i
      then raise exception 'level % must unlock exactly at %P without another gate',i,thresholds[i];end if;
 end loop;
 raise exception 'discard fixtures' using errcode='ZP001';
exception when sqlstate 'ZP001' then
 if exists(select from public.students fixture where fixture.id=any(students)) then raise exception 'fixture not rolled back'; end if;
end;
$verify$;
