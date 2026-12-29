-- After literature-ox.sql. Store transcriptions under the same private IDs.
-- The app uses plain text, with hard breaks, U+3000 indents and optional
-- ⟦...⟧ emphasis. Never interpret a transcription as HTML.
create table if not exists learning.literature_texts (
 id text primary key references learning.literature_images(id),
 body text not null check (body ~ '[^[:space:]]')
);
alter table learning.literature_texts enable row level security;
revoke all on learning.literature_texts from public,anon,authenticated;

-- Vocabulary pairs [surface form, plain meaning] stay under the same access rules.
alter table learning.literature_texts add column if not exists glosses jsonb
 check (glosses is null or jsonb_typeof(glosses)='array');

-- Install after importing transcriptions. Keep source scans private. Reuse
-- the original question number for retries and single bookmarked questions.
create or replace function learning.with_plates(qs jsonb, packet jsonb, reader text)
returns jsonb language plpgsql stable set search_path='' as $fn$
declare items jsonb; plates jsonb; expected integer;
begin
 if not (qs->0 ? 'sheet') then return packet; end if;
 if reader is distinct from 'ox1' then
  raise exception '교재를 보려면 앱을 새로고침해 주세요.';
 end if;
 select jsonb_agg(q||jsonb_build_object('sheet',src->'sheet')||
   case when q ? 'answer' then jsonb_build_object('notes',src->'notes','concept',src->'concept','reference',src->'reference')
    else '{}'::jsonb end order by j) into items
 from jsonb_array_elements(packet->'questions') with ordinality v(q,j)
 cross join lateral (select qs->(coalesce((q->>'number')::int,j::int)-1) src) z;
 with refs as (
  select distinct jsonb_array_elements_text((q->'sheet')||coalesce(q->'notes','[]')||coalesce(q->'concept','[]')) id
  from jsonb_array_elements(items) q
 )
 select count(*),jsonb_object_agg(r.id,jsonb_build_object('text',t.body) ||
   case when t.glosses is null then '{}'::jsonb else jsonb_build_object('glosses',t.glosses) end)
   filter(where t.id is not null)
 into expected,plates from refs r left join learning.literature_texts t on t.id=r.id;
 if expected=0 or expected<>(select count(*) from jsonb_object_keys(plates)) then
   raise exception '교재 본문을 불러올 수 없어요. 다시 열어 주세요.';
 end if;
 return packet||jsonb_build_object('questions',items,'plates',plates);
end;
$fn$;
revoke all on function learning.with_plates(jsonb,jsonb,text) from public,anon,authenticated;
