-- Isolated integration checks. Run the whole file after the migration.
begin;
do $verify$
declare
 key text:=gen_random_uuid()::text; u uuid[]:='{}'; tok text[]:='{}'; i int;
 g uuid; g2 uuid; ex uuid; quiz uuid; gift uuid; req uuid:=gen_random_uuid(); result jsonb; j jsonb; q jsonb;
begin
 if has_function_privilege('anon','public.learn_manage(text,jsonb)','EXECUTE')
   or has_function_privilege('authenticated','learning.apply_teacher(text,jsonb)','EXECUTE')
   or has_table_privilege('anon','learning.activities','SELECT') or has_table_privilege('authenticated','learning.attempts','INSERT')
   or not has_function_privilege('anon','public.learn_student(text,text,jsonb)','EXECUTE')
   then raise exception 'unexpected grants';end if;
 begin
   perform public.learn_student(null,'dashboard');
   raise exception 'missing session accepted';
 exception when sqlstate 'PT401' then null;end;
 for i in 1..4 loop
   u[i]:=gen_random_uuid();
   tok[i]:=encode(extensions.gen_random_bytes(64),'hex');
   insert into public.students(id,name,pin) values(u[i],key||i,'0000');
   insert into public.student_sessions(student_id,token_hash,expires_at)
    values(u[i],encode(extensions.digest(tok[i],'sha256'),'hex'),now()+interval '2 minutes');
 end loop;
 perform learning.apply_teacher('class', jsonb_build_object('name',key,'student_ids',u[1:3]));
 select id into g from learning.classes where name=key;
 insert into public.problem_sets(set_code,title,material,category,question_count,created_at) values(key,key,key,key,5,now()-interval '2 minutes');
 for i in 1..3 loop
   insert into public.assignment_targets(set_code,student_name) values(key,key||i);
   insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,created_at,study_scope)
    values(u[i],key||i,key,'[2,2,2,2,2]',case when i=3 then 3 else 4 end,5,'[]',now()-interval '1 minute','{}');
 end loop;
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,study_scope)
    values(u[3],key||3,key,'[2,2,2,2,2]',5,5,'[]','{}');
 result:=public.learn_student(tok[1],'dashboard');
 if result#>>'{items,0,result,rank}' is not null then raise exception 'unlinked ranking';end if;
 perform learning.apply_teacher('link',jsonb_build_object('class_id',g,'set_code',key));
 result:=public.learn_student(tok[3],'dashboard');
 if result#>>'{items,0,result,rank}' is distinct from '3' or result#>>'{items,0,result,score}' is distinct from '60'
   or result#>>'{items,0,result,participants}' is distinct from '3' then raise exception 'retry/ordering failure';end if;
 if public.learn_student(tok[2],'dashboard')#>>'{items,0,result,rank}' is distinct from '1' then raise exception 'tie';end if;
 q:='[{"prompt":"A","options":["x","y"],"answer":2,"explanation":"why"}]';
 perform learning.apply_teacher('activity',jsonb_build_object('kind','quiz','date',current_date,'class_id',g,'title',key,'questions',q));
 select id into quiz from learning.activities where class_id=g and kind='quiz';
 if public.learn_student(tok[1],'open',jsonb_build_object('id',quiz))#>'{questions,0}' ?| array['answer','explanation'] then raise exception 'early answer';end if;
 begin
   perform public.learn_student(tok[4],'open',jsonb_build_object('id',quiz));
   raise exception 'class access' using errcode='P0004';
 exception when sqlstate 'P0001' then null; end;
 result:=public.learn_student(tok[1],'submit',jsonb_build_object('id',quiz,'answers',array[2]));
 perform public.learn_student(tok[1],'submit',jsonb_build_object('id',quiz,'answers',array[2]));
 j:=public.learn_student(tok[1],'open',jsonb_build_object('id',quiz));
 if j#>>'{questions,0,explanation}' is distinct from 'why' or j#>>'{questions,0,picked}' is distinct from '2'
    or result->>'xp' is distinct from '2' then raise exception 'review or XP';end if;
 begin
   perform public.learn_student(tok[1],'submit',jsonb_build_object('id',quiz,'answers',array[1]));
   raise exception 'replacement' using errcode='P0004';
 exception when sqlstate 'P0001' then null; end;
 perform learning.apply_teacher('activity',jsonb_build_object('kind','test','date',current_date,'class_id',g,'title',key,'questions',q));
 select id into ex from learning.activities where class_id=g and kind='test';
 perform public.learn_student(tok[1],'submit',jsonb_build_object('id',ex,'answers',array[1]));
 result:=public.learn_student(tok[2],'submit',jsonb_build_object('id',ex,'answers',array[2]));
 select x into j from jsonb_array_elements(result->'items') x where x->>'kind'='test';
 if j#>>'{result,rank}' is distinct from '1' or j#>>'{result,average}' is not null then raise exception 'test';end if;
 perform learning.apply_teacher('activity',jsonb_build_object('kind','offline','date',current_date,'class_id',g,'title',key));
 select id into ex from learning.activities where class_id=g and kind='offline';
 perform learning.apply_teacher('scores',jsonb_build_object('id',ex,'results',jsonb_build_array(
    jsonb_build_object('student_id',u[1],'score',0),jsonb_build_object('student_id',u[2],'score',83))));
 perform learning.apply_teacher('feedback',jsonb_build_object('student_id',u[1],'body',key));
 perform learning.apply_teacher('prize',jsonb_build_object('name',key,'cost',4));
 select id into gift from learning.prizes where name=key;
 result:=public.learn_student(tok[1],'claim',jsonb_build_object('id',gift,'request_id',req));
 result:=public.learn_student(tok[1],'claim',jsonb_build_object('id',gift,'request_id',req));
 if result->>'balance' is distinct from '0' or jsonb_array_length(result->'claims')<>1 or result->>'xp' is distinct from '4'
    or result#>>'{feedback,0,body}' is distinct from key then raise exception 'claim';end if;
 begin
   perform public.learn_student(tok[1],'claim',jsonb_build_object('id',gift,'request_id',gen_random_uuid()));
   raise exception 'overspend' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 perform learning.apply_teacher('resolve',jsonb_build_object('id',result#>>'{claims,0,id}','status','rejected'));
 result:=public.learn_student(tok[1],'dashboard');
 if result->>'balance' is distinct from '4' or result->>'xp' is distinct from '4' then raise exception 'refund';end if;
 result:=public.learn_student(tok[4],'dashboard');
 if jsonb_array_length(result->'items')<>0 or jsonb_array_length(result->'feedback')<>0 then raise exception 'outsider visibility';end if;
 -- Simultaneous membership in two classes taking the same material must
 -- produce different ranks. Only the authorized teacher can see named results.
 perform learning.apply_teacher('class',jsonb_build_object('name',key||'other','student_ids',array[u[1],u[4]]));
 select id into g2 from learning.classes where name=key||'other';
 insert into public.problem_sets(set_code,title,material,category,question_count) values(key||'other',key,key,key,5);
 insert into public.assignment_targets(set_code,student_name) values(key||'other',key||1);
 begin
   perform learning.bind_assignment(g2,key||'other');
   raise exception 'stale roster accepted' using errcode='P0004';
 exception when sqlstate 'P0001' then null;end;
 insert into public.assignment_targets(set_code,student_name) values(key||'other',key||4);
 perform learning.bind_assignment(g2,key||'other');
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,study_scope)
  values(u[1],key||1,key||'other','[1,1,1,1,1]',1,5,'[]','{}'),
        (u[4],key||4,key||'other','[2,2,2,2,2]',5,5,'[]','{}');
 result:=public.learn_student(tok[1],'dashboard');
 select x into j from jsonb_array_elements(result->'items') x where x->>'id'=key||'other';
 if j->>'class_id' is distinct from g2::text or j#>>'{result,rank}' is distinct from '2' or j#>>'{result,participants}' is distinct from '2'
   or j#>>'{result,average}' is not null then raise exception 'mixed classes';end if;
 select x into j from jsonb_array_elements(result->'items') x where x->>'id'=key;
 if j->>'class_id' is distinct from g::text or j#>>'{result,rank}' is distinct from '1' or j#>>'{result,tied}' is distinct from 'true'
   or j#>>'{result,participants}' is distinct from '3' then raise exception 'mixed ties';end if;
 if jsonb_array_length(public.learn_student(tok[4],'dashboard')->'items')<>1 then raise exception 'other class exposed';end if;
 if not exists (select 1 from jsonb_array_elements(learning.teacher_dashboard()->'homework_results') x
       where x->>'class_id'=g2::text and x->>'student_id'=u[1]::text and x->>'rank'='2') then raise exception 'teacher board';end if;
 perform learning.apply_teacher('class',jsonb_build_object('id',g2,'name',key||'other','student_ids',array[u[4]]));
 select x into j from jsonb_array_elements(learning.feed(u[1])) x where x->>'id'=key||'other';
 if j->>'class_id' is not null or j#>>'{result,rank}' is not null or j#>>'{result,participants}' is not null then raise exception 'removed member';end if;
 if learning.feed(u[4])#>>'{0,result,participants}' is distinct from '1' then raise exception 'class roster stale';end if;
 update public.students set pin=null where id=u[4];
 insert into public.problem_sets(set_code,title,material,category,question_count) values(key||'guest',key,key,key,5);
 insert into public.assignment_targets(set_code,student_name) values(key||'guest',key||4);
 perform learning.bind_assignment(g2,key||'guest');
 insert into public.submissions(student_id,student_name,set_code,answers,score,total,wrong_questions,study_scope,created_at)
    values(u[4],key||4,key||'guest','[1,1,1,1,1]',5,5,'[]','{}',clock_timestamp());
 update public.students set pin='0000' where id=u[4];
 if exists(select 1 from learning.hw_rows(u[4]) where set_code=key||'guest' and correct is not null)
   or not exists(select 1 from learning.hw_rows(u[4]) where set_code=key||'other' and correct=5)
   then raise exception 'pinless submissions';end if;
 if has_function_privilege('authenticated','learning.bind_assignment(uuid,text)','EXECUTE')
   or has_function_privilege('anon','public.learn_groups()','EXECUTE')
   or has_function_privilege('anon','learning.hw_rows(uuid)','EXECUTE') then raise exception 'class permissions';end if;
 update public.students set archived_at=now() where id=u[1];
 begin
   perform public.learn_student(tok[1],'dashboard');
   raise exception 'invalidated session still active';
 exception when sqlstate 'PT401' then null;end;
end
$verify$;
rollback;
