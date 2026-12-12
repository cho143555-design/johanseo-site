/* Public site content and student guides share the revision log. Only homepage
   fields are ever passed to the preview frame. Drafts stay in this tab. */
(() => {
  'use strict';
  const profile = '/profile.webp?v=0e3e853d1da0';
  const normal = value => String(value ?? '').replace(/\r\n?/g, '\n');
  const lines = value => normal(value).split('\n').map(s => s.trim()).filter(Boolean);
  const fields = {
    hero: [['윗줄','제목 위 문구'],['제목','첫 화면 제목'],['리드','첫 화면 설명'],['수능라벨','수능 분류명'],['수능제목','수능 제목'],['내신라벨','내신 분류명'],['내신제목','내신 제목'],['내신리드','내신 소개']],
    teacher: [['이름','선생님 이름'],['이력','이력'],['캐치','소개 제목'],['설명','소개 본문'],['강점','수능 소개']],
    courses: [['수능','수능 안내'],['내신','내신 안내']]
  };
  function fieldName(line) {
    return line.includes(':') ? line.slice(0,line.indexOf(':')).trim() : '';
  }
  function fieldValues(value, name) {
    return lines(value).filter(line => fieldName(line) === name).map(line => line.slice(line.indexOf(':')+1).trim());
  }
  // Leave unsupported keys, comments, and spacing in unrelated fields intact.
  function editField(source, name, value) {
    const replacement = lines(value).map(v => name + ': ' + v);
    const result = [];
    let replaced = false;
    for (const line of normal(source).split('\n')) {
      if (fieldName(line) !== name) result.push(line);
      else if (!replaced) { result.push(...replacement); replaced = true; }
    }
    if (!replaced) result.push(...replacement);
    return result.join('\n').replace(/^\n+|\n+$/g, '');
  }
  function portrait(value) {
    if (!value) return {src:profile, position:10};
    const data = JSON.parse(value);
    if (data.src !== profile && !/^data:image\/(webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(data.src))
      throw new Error('지원하지 않는 사진입니다.');
    return {src:data.src, position:Number.isFinite(data.position) ? Math.max(0, Math.min(100, Math.round(data.position))) : 10};
  }
  // Keep the preface, category headers and untouched articles byte-for-byte.
  // Both supported formats use one heading followed by paragraphs.
  function blocks(value, key) {
    const source=normal(value).split('\n'), sections=[];
    const column=key==='columns';
    let category='', block=null;
    source.forEach((line,index)=>{
      const name=fieldName(line), body=line.slice(line.indexOf(':')+1).trim();
      if(name===(column?'제목':'Q') || (column && name==='범주')) {
        if (block) block.end=index;
        if (name==='범주') { category=body; block=null; return; }
        block={start:index,end:source.length,title:body,category};
        sections.push(block);
      }
    });
    for(const item of sections) {
      const rows=source.slice(item.start+1,item.end);
      while(!rows[0]?.trim() && rows.length) rows.shift();
      if(column && fieldName(rows[0] || '')==='주소') item.address=rows.shift().trim();
      item.body=rows.join('\n').trim();
    }
    return sections;
  }
  function writeBlock(value,key,section,content) {
    const source=normal(value).split('\n');
    const replacement=[];
    if(content) {
      replacement.push((key==='columns'?'제목: ':'Q: ')+content.title);
      if(content.address) replacement.push(content.address);
      replacement.push(content.body.trimEnd(), '');
    }
    source.splice(section.start,section.end-section.start,...replacement);
    return source.join('\n');
  }
  function validate(key, content, consent, articles) {
    const need = {hero:'제목',teacher:'이름',faq:'Q',habit_guide:'핵심',ask_box:'설명',ask_box_mock:'설명',song_requests:'곡'}[key];
    if (key === 'ask_box_mock' && !content.trim()) return '';
    if (need && !fieldValues(content,need).some(Boolean)) return '‘' + need + '’ 항목을 입력하세요.';
    if (['result_guide','notebox_guide'].includes(key) && !content.trim()) return '내용을 입력하세요.';
    if (key === 'columns' && (!articles.length || blocks(content,key).length!==articles.length || articles.some(item => !item.title || !item.paragraphs.length)))
      return '모든 칼럼에 제목과 본문이 필요합니다.';
    if (key === 'faq' && blocks(content,key).some(block=>!block.title || !block.body)) return '각 질문과 답변을 모두 작성하세요.';
    if (key === 'featured') {
      const ids = lines(content);
      if (ids.length !== new Set(ids).size) return '같은 칼럼은 한 번만 선택하세요.';
      if (ids.some(id => !articles.some(item => item.slug === id))) return '공개한 칼럼에서 선택하세요. 새 글은 먼저 칼럼 편집에서 공개하세요.';
    }
    if (key === 'courses' && lines(content).some(v => !/^(수능|내신)\s*:\s*\S/.test(v))) return '수능 또는 내신 항목에 내용을 입력하세요.';
    if (key === 'evidence' && content.trim()) {
      if (/@|0\d{1,2}[- .]?\d{3,4}[- .]?\d{4}|\d{6}[- ]?\d{7}/.test(content)) return '개인 연락처와 식별번호를 삭제하세요.';
      if (!consent) return '개인정보 삭제와 공개 동의를 확인하세요.';
    }
    if (key === 'portrait') { try { portrait(content); } catch { return '사진을 다시 선택하세요.'; } }
    if (key === 'mock_parts' && lines(content).length > 20) return '갈래는 20개까지 입력할 수 있습니다.';
    if (key === 'mock_examples' && content.trim() && !exStats(content).length) return '예시의 [제목]과 본문을 입력하세요.';
    if (key === 'perfect_msgs' && !perfStats(content).n) return '[만점] 아래에 문구를 입력하세요.';
    return '';
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {editField, fieldValues, portrait, validate, blocks, writeBlock};
    return;
  }

  function el(tag, cls='', text='') {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  function button(text, fn, primary=false) {
    const b = el('button','ed-button' + (primary ? ' ed-primary' : ''),text);
    b.type='button';
    b.addEventListener('click',fn);
    return b;
  }
  function input(type, id) {
    const node = el('input');
    node.id=id; node.type=type;
    return node;
  }
  function labelled(label, control) {
    const box = el('div','ed-field'), caption=el('label','',label);
    caption.htmlFor=control.id;
    box.append(caption,control);
    return box;
  }
  function status() {
    const node=el('div','ed-status');
    node.setAttribute('role','status');
    return node;
  }
  const registry = new Map();
  const get = key => registry.get(key);
  const model = window.ColumnModel;
  const articles = () => model.parse(get('columns').raw.value).items;
  let user='', preview, photoBusy=false;
  const changed = entry => entry.raw.value !== entry.saved;
  const pending = () => photoBusy || [...registry.values()].some(entry => changed(entry) || entry.busy);
  const backup = entry => 'jhs:editor:' + user + ':' + entry.key;
  function removeDraft(entry) {
    try { sessionStorage.removeItem(backup(entry)); } catch { /* Private storage may be disabled. */ }
    entry.recover.hidden=true;
    entry.discard.hidden=true;
    entry.tag.remove();
  }
  function draftText(entry) {
    try { return user ? sessionStorage.getItem(backup(entry)) : null; } catch { return null; }
  }
  function note(entry,text,fail=false) {
    entry.status.textContent=text;
    entry.status.classList.toggle('ed-warning',fail);
  }
  function update(entry, refresh=true) {
    if (refresh) entry.refresh?.();
    if (entry.key==='evidence') entry.consent.checked=false;
    if (entry.key==='columns') get('featured')?.refresh?.();
    entry.detail.classList.toggle('ed-changed',changed(entry));
    note(entry,changed(entry) ? '공개 전 변경사항이 있습니다.' : '현재 게시된 내용입니다.');
    if (entry.public) preview?.sync();
  }
  function replace(entry,text) {
    entry.raw.value=text;
    entry.raw.dispatchEvent(new Event('input',{bubbles:true}));
  }
  function newSection(name) {
    const detail=el('details','faq-item'), body=el('div','faq-body'), panel=el('div','panel');
    body.append(panel);
    detail.append(el('summary','',name),body);
    return detail;
  }
  function create(key, title) {
    const detail=newSection(title), text=el('textarea');
    text.id=key+'Text';
    const post=el('button');
    post.id=key+'SaveBtn';
    detail.querySelector('.panel').append(labelled(title,text),post);
    return detail;
  }
  function jump(key,label) {
    return button(label,()=>{
      const entry=get(key);
      entry.detail.open=true;
      const target=entry.detail.querySelector('[data-edit="'+key+'"]') || entry.detail;
      target.scrollIntoView({block:'center'});
      (target.matches('textarea,input') ? target : target.querySelector('summary')).focus({preventScroll:true});
    });
  }
  function guided(entry) {
    const {key,raw}=entry, grid=el('div','ed-grid');
    const controls = fields[key].map(([name,label],i)=>{
      const single=['윗줄','이름','수능라벨','내신라벨'].includes(name) && fieldValues(raw.value,name).length<2;
      const node = single ? input('text',key+'Field'+i) : el('textarea');
      node.id=key+'Field'+i;
      if (!single) node.rows=key==='courses'?5:3;
      if (name==='강점'||name==='수능제목') node.dataset.edit=key;
      node.addEventListener('input',()=>{
        raw.value=editField(raw.value,name,node.value);
        update(entry,false);
      });
      grid.append(labelled(label,node));
      return [node,name];
    });
    const source = raw.parentElement;
    const advanced = el('details','ed-source');
    source.before(el('p','ed-note','한 줄에 한 항목씩 입력하세요. 강조할 표현은 **글자**로 감싸세요.'),grid,advanced);
    advanced.append(el('summary','','원문 편집'),source);
    entry.refresh=()=>controls.forEach(([node,name])=>node.value=fieldValues(raw.value,name).join('\n'));
    entry.refresh();
    const actions=el('div','ed-actions');
    if (key!=='hero') actions.append(jump('hero','수업 제목과 내신 소개'));
    if (key!=='teacher') actions.append(jump('teacher','수능 소개'));
    if (key!=='courses' && get('courses')) actions.append(jump('courses','과정별 수업 안내'));
    advanced.after(actions);
  }
  function featuredEditor(entry) {
    const source=entry.raw.parentElement;
    const grid=el('div','ed-grid');
    source.hidden=true;
    source.before(el('p','ed-note','위에서부터 지정한 순서로 홈에 표시합니다. 모두 비우면 기본 추천 목록을 사용합니다.'),grid);
    entry.refresh=()=>{
      const items=articles(), selected=lines(entry.raw.value);
      const slots=Array.from({length:Math.max(3,selected.length)},(_,i)=>{
        const select=el('select');
        select.id='featuredRank'+i;
        select.add(new Option('선택 안 함',''));
        for (const item of items) select.add(new Option(item.title,item.slug));
        if (selected[i] && !items.some(item=>item.slug===selected[i])) select.add(new Option('원문 확인 필요 · '+selected[i],selected[i]));
        select.value=selected[i] || '';
        select.addEventListener('change',()=>{
          entry.raw.value=slots.map(node=>node.value).filter(Boolean).join('\n');
          update(entry,false);
        });
        return select;
      });
      grid.replaceChildren(...slots.map((node,i)=>labelled('추천 '+(i+1),node)));
    };
    entry.refresh();
  }
  function blockEditor(entry) {
    const {raw,key}=entry, column=key==='columns';
    const picker=el('select'), heading=input('text',key+'Heading'), body=el('textarea');
    picker.id=key+'Picker'; body.id=key+'Body'; body.rows=column?11:6;
    const subject=column?'칼럼':'질문';
    const group=el('div','ed-options'), actions=el('div','ed-actions');
    const source=raw.parentElement, advanced=el('details','ed-source');
    source.before(group,advanced);
    advanced.append(el('summary','',column?'원문 · 범주와 순서 편집':'원문 · 순서 편집'),source);
    const caption=labelled(subject+' 선택',picker);
    const headingBox=labelled(column?'제목':'질문',heading), bodyBox=labelled(column?'본문':'답변',body);
    group.append(caption,headingBox,bodyBox,actions);
    let selection=0, address='', original='';
    const remove=button('선택한 '+subject+' 삭제',()=>{
      const part=blocks(raw.value,key)[selection];
      if(!part || !confirm('선택한 '+subject+'을 편집기에서 삭제할까요? 게시 전에는 편집 취소로 되돌릴 수 있습니다.')) return;
      replace(entry,writeBlock(raw.value,key,part,null));
    });
    actions.append(button('새 '+subject+' 추가',()=>{
      const items=blocks(raw.value,key);
      const missing=items.findIndex(item=>!item.title || !item.body);
      if(missing!==-1) {
        selection=missing;
        entry.refresh();
        note(entry,'먼저 작성 중인 항목을 완성하세요.',true);
      } else {
        selection=items.length;
        replace(entry,raw.value.trimEnd()+'\n\n'+(column?'제목: ':'Q: ')+'\n');
      }
      heading.focus();
    }),remove);
    const describe=item=>(item.category?item.category+' / ':'')+(item.title||'작성 중');
    entry.refresh=()=>{
      const items=blocks(raw.value,key);
      selection=Math.min(selection,Math.max(0,items.length-1));
      const part=items[selection];
      picker.replaceChildren(...items.map((item,i)=>new Option(describe(item),String(i))));
      picker.value=String(selection);
      heading.value=part?.title || '';
      original=heading.value;
      address=part?.address || '';
      body.value=part?.body || '';
      headingBox.hidden=bodyBox.hidden=caption.hidden=remove.hidden=!part;
    };
    picker.addEventListener('change',()=>{ selection=Number(picker.value); entry.refresh(); });
    function write() {
      const section=blocks(raw.value,key)[selection];
      if (!section) return;
      if(column && !address && original && original!==heading.value) {
        const previous=articles()[selection];
        if(previous && model.parse(get('columns').saved).items.some(x=>x.slug===previous.slug))
          address='주소: '+previous.slug;
      }
      raw.value=writeBlock(raw.value,key,section,{title:heading.value,body:body.value,address});
      picker.options[selection].text=describe({...section,title:heading.value});
      update(entry,false);
    }
    heading.addEventListener('input',write);
    body.addEventListener('input',write);
    entry.refresh();
  }
  async function convert(file) {
    if (!['image/webp','image/jpeg','image/png'].includes(file.type) || file.size>20*1024*1024)
      throw new Error('20MB 이하의 JPEG, PNG, WebP 파일을 선택하세요.');
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src=url;
      await image.decode();
      const canvas=el('canvas');
      const ratio=Math.min(1,1365/image.naturalWidth,2048/image.naturalHeight);
      canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
      canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='#fff'; ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for (const quality of [.88,.78,.68,.55]) {
        let data=canvas.toDataURL('image/webp',quality);
        if (!data.startsWith('data:image/webp;')) data=canvas.toDataURL('image/jpeg',quality);
        if (data.length<930000 && data.startsWith('data:image/')) return data;
      }
    } finally { URL.revokeObjectURL(url); }
    throw new Error('변환 후에도 용량이 큽니다. 더 작은 사진을 선택하세요.');
  }
  function portraitEditor(entry) {
    const {raw}=entry, image=el('img','ed-photo'), wrap=el('div','ed-photo-wrap'), options=el('div','ed-options');
    const file=input('file','portraitFile'), range=input('range','portraitOffset');
    image.alt='대표 사진 미리보기';
    file.accept='image/jpeg,image/webp,image/png';
    range.min='0'; range.max='100'; range.step='1';
    const position=labelled('세로 위치',range);
    position.hidden=true;
    // Only wider images leave vertical space when fitted in the full portrait frame.
    image.addEventListener('load',()=>{
      position.hidden=image.naturalWidth * 2048 <= image.naturalHeight * 1365;
    });
    image.addEventListener('error',()=>{position.hidden=true;});
    raw.parentElement.hidden=true;
    raw.parentElement.before(wrap);
    wrap.append(image,options);
    const reset=button('기본 사진으로 되돌리기',()=>replace(entry,JSON.stringify(portrait(''))));
    options.append(labelled('새 사진 선택',file),el('p','ed-note','20MB 이하 JPEG, WebP, PNG를 웹용으로 줄여서 저장합니다.'),position,reset);
    entry.refresh=()=>{
      try {
        const {src,position:offset}=portrait(raw.value);
        if(image.getAttribute('src')!==src) image.src=src;
        image.style.objectPosition='center '+offset+'%';
        range.value=offset;
        position.firstChild.textContent='세로 위치 · '+offset+'%';
      } catch { image.removeAttribute('src'); }
    };
    entry.refresh();
    range.addEventListener('input',()=>replace(entry,JSON.stringify({src:image.getAttribute('src')||profile,position:Number(range.value)})));
    file.addEventListener('change',async()=>{
      if (!file.files.length) return;
      photoBusy=true;
      entry.panel.inert=true;
      note(entry,'사진을 웹용으로 변환하고 있습니다.');
      try { replace(entry,JSON.stringify({src:await convert(file.files[0]),position:Number(range.value)})); }
      catch(e) { note(entry,e.name==='Error'?e.message:'사진을 읽지 못했습니다. 다른 파일을 선택하세요.',true); }
      finally { file.value=''; photoBusy=false; entry.panel.inert=false; }
    });
  }

  function dialog(title, wide=false) {
    const node=el('dialog','ed-dialog'+(wide?' ed-wide':''));
    node.setAttribute('aria-label',title);
    const bar=el('header','ed-bar');
    const close=button('닫기',()=>node.close());
    bar.append(el('h2','',title),close);
    node.append(bar);
    document.body.append(node);
    node.addEventListener('close',()=>node.remove());
    return {node,bar,close};
  }
  function openPreview() {
    const {node,close}=dialog('홈 미리보기',true);
    const frame=el('iframe'), stage=el('div','ed-stage');
    const desktop=button('PC',()=>resize(1280)), mobile=button('모바일',()=>resize(390));
    close.before(desktop,mobile);
    node.append(stage);
    let width=innerWidth<750 ? 390 : 1280;
    function resize(next) {
      width=next;
      const scale=Math.min(1,stage.clientWidth/width);
      frame.style.width=width+'px';
      frame.style.height=Math.ceil(stage.clientHeight/scale)+'px';
      frame.style.transform='scale('+scale+')';
      desktop.setAttribute('aria-pressed',String(width===1280));
      mobile.setAttribute('aria-pressed',String(width===390));
    }
    function send() {
      const data={};
      for (const entry of registry.values()) {
        if(!entry.public) continue;
        if(entry.key==='evidence' && changed(entry) && validate(entry.key,entry.raw.value,entry.consent.checked)) {
          data.evidence=entry.saved;
          continue;
        }
        data[entry.key]=entry.raw.value;
      }
      frame.contentWindow?.postMessage({type:'jhs-preview',data},location.origin);
    }
    let timer;
    preview={sync(){ clearTimeout(timer); timer=setTimeout(send,120); }};
    frame.title='공개 전 홈페이지 미리보기';
    frame.addEventListener('load',send);
    frame.src='/?preview=1';
    stage.append(frame);
    node.showModal();
    resize(width);
    const observer=new ResizeObserver(()=>resize(width));
    observer.observe(stage);
    node.addEventListener('close',()=>{ preview=null; clearTimeout(timer); observer.disconnect(); });
  }
  const koreanTime = new Intl.DateTimeFormat('ko-KR',{
    dateStyle:'medium',timeStyle:'medium',timeZone:'Asia/Seoul',hour12:false
  });
  function permission(entry,action) {
    return !changed(entry) || confirm('지금 편집 중인 내용을 덮어씁니다. '+action+'하시겠습니까?');
  }
  async function historyDialog(entry) {
    const {node}=dialog(entry.title+' · 게시 기록');
    const notice=status(), list=el('div','ed-history');
    const more=button('이전 기록 더 보기',load);
    node.append(notice,list,more);
    node.showModal();
    let last=null;
    async function load() {
      more.disabled=true;
      notice.textContent='게시 기록을 불러오고 있습니다.';
      try {
        let query=sb.from('editor_revisions').select('id,saved_at').eq('key',entry.key);
        if(last!==null) query=query.lt('id',last);
        const {data,error}=await query.order('id',{ascending:false}).limit(11);
        if(error) throw error;
        for (const row of data.slice(0,10)) {
          last=row.id;
          const box=el('details','ed-revision'), state=status();
          box.append(el('summary','',koreanTime.format(new Date(row.saved_at))+' KST'),state);
          list.append(box);
          let loading=false,loaded=false;
          box.addEventListener('toggle',async()=>{
            if(!box.open || loading || loaded) return;
            loading=true;
            state.textContent='내용을 불러오고 있습니다.';
            try {
              const {data:record,error}=await sb.from('editor_revisions').select('content').eq('key',entry.key).eq('id',row.id).single();
              if(error) throw error;
              const value=normal(record.content);
              if(entry.key==='portrait') {
                const img=el('img','ed-photo'), photo=portrait(value);
                img.src=photo.src;
                img.style.objectPosition='center '+photo.position+'%';
                img.alt='저장된 사진 · 세로 위치 '+photo.position+'%';
                box.append(img);
              } else box.append(el('pre','ed-version',value||'비어 있음'));
              state.textContent=value===entry.saved ? '현재 게시된 내용과 같습니다.' : '';
              box.append(button('이 버전을 편집기에 복원',()=>{
                const warning=changed(entry) ? '저장하지 않은 변경사항을 덮어씁니다. ' : '';
                if(!confirm(warning+'이 버전으로 복원할까요? 공개하려면 편집기에서 따로 게시하세요.')) return;
                replace(entry,value);
                node.close();
                note(entry,'편집기에 복원했습니다. 내용을 확인하고 게시하세요.');
              }));
              loaded=true;
            } catch { state.textContent='내용을 읽지 못했습니다. 닫았다가 다시 열어 주세요.'; }
            finally { loading=false; }
          });
        }
        more.hidden=data.length<=10;
        notice.textContent=list.children.length?'복원한 내용은 게시하기 전까지 편집기에만 남습니다.':'아직 게시 기록이 없습니다.';
      } catch {
        notice.textContent='기록을 불러오지 못했습니다.';
        more.textContent='다시 불러오기';
      } finally { more.disabled=false; }
    }
    await load();
  }

  async function publish(entry) {
    if(entry.busy) return;
    const {key,raw,saved}=entry, content=raw.value;
    if (content===saved) return note(entry,'이미 게시된 내용과 같습니다.');
    const error=validate(key,content,entry.consent?.checked,
      key==='featured'?model.parse(get('columns').saved).items:key==='columns'?articles():[]);
    if(error) return note(entry,error,true);
    if(key==='columns') {
      const lost=lines(get('featured')?.saved).filter(id=>!articles().some(item=>item.slug===id));
      if(lost.length && !confirm('선택된 추천 칼럼 중 일부의 주소가 바뀌거나 사라집니다. 게시 후 추천 칼럼을 다시 고르시겠습니까?')) return;
    }
    if(!content.trim() && !confirm(entry.title+' 항목을 비우고 게시하시겠습니까?')) return;
    const draft=draftText(entry);
    if(draft!==null && draft!==content && !confirm('이전 임시저장본을 지우고 지금 내용을 게시하시겠습니까?')) return;
    entry.busy=true;
    entry.panel.inert=true;
    note(entry,'게시 중입니다.');
    try {
      // Compare the current value, then use updated_at as a write precondition.
      // A new section must insert once rather than overwriting a concurrent edit.
      const current=await sb.from('site_content').select('content,updated_at').eq('key',key).maybeSingle();
      if(current.error) throw current.error;
      const conflict='다른 창에서 이미 게시했습니다. 지금 내용을 임시저장한 뒤 새로고침해 주세요.';
      if(normal(current.data?.content)!==saved) return note(entry,conflict,true);
      const row={content,updated_at:new Date().toISOString()};
      let write;
      if (current.data) {
        write=sb.from('site_content').update(row).eq('key',key);
        write=current.data.updated_at==null ? write.is('updated_at',null) : write.eq('updated_at',current.data.updated_at);
      } else write=sb.from('site_content').insert({key,...row});
      const result=await write.select('key').maybeSingle();
      if(result.error?.code==='23505' || (!result.error && !result.data)) return note(entry,conflict,true);
      if(result.error) throw result.error;
      entry.saved=content;
      removeDraft(entry);
      update(entry,false);
      note(entry,'게시했습니다. 이전 버전은 게시 기록에서 확인할 수 있습니다.');
    } catch { note(entry,'게시하지 못했습니다. 편집 내용은 남아 있습니다. 연결 상태를 확인해 주세요.',true); }
    finally { entry.busy=false; entry.panel.inert=false; }
  }
  function bind(entry) {
    const {raw,detail,key,panel,title}=entry;
    entry.saved=raw.value;
    entry.status=status();
    entry.tag=el('span','ed-tag','임시저장본');
    const actions=el('div','ed-actions ed-publish');
    const draft=button('임시저장',()=>{
      if(!user) return note(entry,'로그인 정보를 확인할 수 없어 임시저장하지 못했습니다.',true);
      const previous=draftText(entry);
      if (previous!==null && previous!==raw.value && !confirm('이전 임시저장본을 덮어쓸까요?')) return;
      try {
        sessionStorage.setItem(backup(entry),raw.value);
        entry.recover.hidden=entry.discard.hidden=false;
        detail.querySelector('summary').append(entry.tag);
        note(entry,'이 탭에 임시저장했습니다. 탭을 닫거나 로그아웃하면 지워집니다.');
      } catch { note(entry,'브라우저의 임시저장 공간이 부족하거나 비활성화되어 있습니다.',true); }
    });
    entry.recover=button('임시저장본 열기',()=>{
      const text=draftText(entry);
      if(text===null) return note(entry,'남아 있는 임시저장본이 없습니다.',true);
      if(permission(entry,'불러오기')) replace(entry,text);
    });
    entry.discard=button('임시저장본 삭제',()=>{
      if(confirm('임시저장본을 삭제할까요? 편집기 내용은 유지됩니다.')) {
        removeDraft(entry);
        note(entry,'임시저장본을 삭제했습니다.');
      }
    });
    entry.recover.hidden=entry.discard.hidden=draftText(entry)===null;
    const undo=button('편집 취소',()=>{
      if(!permission(entry,'편집 취소')) return;
      replace(entry,entry.saved);
    });
    actions.append(draft,entry.recover,entry.discard,undo,button('게시 기록',()=>historyDialog(entry)));
    if(entry.public) actions.append(button('홈 미리보기',openPreview));
    // Replace just the save control so the old upsert cannot bypass validation.
    const original=$(entry.saveId);
    const save=button('이 항목 게시',()=>publish(entry),true);
    save.setAttribute('aria-label',title+' 게시');
    save.id=entry.saveId;
    const group=original.parentElement;
    original.remove();
    if (group!==panel && group.children.length===1 && group.style.display==='grid') group.style.gridTemplateColumns='1fr';
    actions.append(save);
    raw.addEventListener('input',()=>update(entry));
    if(entry.public) {
      detail.querySelector('summary').textContent=title;
      panel.querySelector('p.mini')?.remove();
      const label=panel.querySelector('label');
      if(label) label.textContent=title+' 원문';
      if(fields[key]) guided(entry);
      if(key==='columns' || key==='faq') blockEditor(entry);
      if(key==='featured') featuredEditor(entry);
      if(key==='portrait') portraitEditor(entry);
      const help={
        lessons:'첫 줄에 # 과 제목을 적고, 본문은 빈 줄로 구분하세요. 비우면 수업 안내가 숨겨집니다.',
        columns:'편집할 글을 선택하세요. 새 글은 마지막 범주에 추가됩니다. 원문에서 범주와 순서를 바꿀 수 있습니다.',
        faq:'편집할 질문을 선택하세요. 답변 문단은 빈 줄로 구분하세요.',
        evidence:'공개 동의를 받은 실제 내용만 입력하세요. 이름, 학교, 연락처와 개인을 알아볼 수 있는 정보를 빼고 빈 줄로 문단을 나누세요. 동의를 확인하면 미리보기에 반영됩니다. 비우면 숨겨집니다.'
      };
      if(help[key]) panel.prepend(el('p','ed-note',help[key]));
      if(key==='evidence') {
        entry.consent=input('checkbox','evidenceConsent');
        const label=el('label','ed-consent');
        label.append(entry.consent,'개인정보를 지웠고 이 내용의 공개 동의를 받았습니다.');
        panel.append(label);
      }
    }
    panel.append(actions,entry.status);
    if(!entry.recover.hidden) {
      note(entry,'임시저장한 내용이 있습니다. 불러온 뒤 게시 여부를 결정하세요.');
      detail.querySelector('summary').append(entry.tag);
    }
  }

  function metrics() {
    const detail=newSection('홈 이용 통계'), panel=detail.querySelector('.panel');
    const labels={consult_top:'상단 상담',consult_hero:'첫 화면 상담',consult_footer:'하단 상담',consult_column:'칼럼에서 상담',column_open:'칼럼 열람',course_open:'수업 안내 열람',student_open:'학생 화면 이동'};
    const state=status(), stats=el('dl','ed-metrics'), refresh=button('새로고침',load);
    let ready=false;
    async function load() {
      if(refresh.disabled) return;
      refresh.disabled=true;
      state.textContent='통계를 불러오고 있습니다.';
      try {
        const {data,error}=await sb.rpc('home_metrics');
        if(error || !Array.isArray(data)) throw error;
        const totals=new Map(data.map(row=>[row.event_name,Number(row.events)]));
        stats.replaceChildren();
        for (const [key,label] of Object.entries(labels)) {
          const item=el('div');
          item.append(el('dt','',label),el('dd','',(totals.get(key)||0).toLocaleString('ko-KR')+'회'));
          stats.append(item);
        }
        state.textContent='최근 30일 · 한국 시간 기준입니다. 같은 사람의 반복 클릭도 포함합니다.';
        ready=true;
      } catch { state.textContent='통계를 불러오지 못했습니다. 잠시 후 다시 시도하세요.'; }
      finally { refresh.disabled=false; }
    }
    panel.append(state,stats,refresh);
    detail.addEventListener('toggle',()=>{ if(detail.open && !ready) load(); });
    return detail;
  }

  const homes=[
    ['hero','홈 첫 화면과 수업 제목','hero'],['portrait','대표 사진'],['teacher','선생님 소개와 수능 소개','teacher'],
    ['courses','과정별 수업 안내'],['lessons','수업 상세 안내','lessons'],['evidence','공개 동의를 받은 후기'],
    ['columns','칼럼 편집','col'],['featured','홈 추천 칼럼'],['faq','자주 묻는 질문','faq']
  ];
  const guides=[
    ['result_guide','guide'],['habit_guide','habit','habitText2'],['perfect_msgs','perf'],
    ['ask_box','ask','askText2'],['ask_box_mock','askMock'],['mock_parts','parts'],
    ['mock_examples','ex'],['notebox_guide','nbGuide'],['song_requests','song']
  ];
  function register(key,title,stem,rawId,isPublic) {
    const raw=$(rawId || stem+'Text');
    if (!raw) return;
    const detail=raw.closest('details.faq-item'), panel=raw.closest('.panel');
    registry.set(key,{key,raw,detail,panel,saveId:stem+'SaveBtn',public:isPublic,title:title||detail.querySelector('summary').textContent.trim()});
  }

  async function initialize() {
    const home=$('admin-home'), list=home?.querySelector('.admin-tool-list');
    if(!list || home.inert || !model) return;
    home.inert=true;
    $('admin-guides').inert=true;
    const info=el('div','ed-intro'), text=status();
    text.textContent='편집 항목을 준비하고 있습니다.';
    info.append(text);
    list.before(info);
    const added=homes.filter(([, ,stem])=>!stem);
    let extras;
    try {
      const [session,rows]=await Promise.all([
        sb.auth.getSession(),
        sb.from('site_content').select('key,content').in('key',added.map(([key])=>key))
      ]);
      user=session.data?.session?.user?.id || '';
      if(rows.error || !rows.data) throw rows.error;
      extras=new Map(rows.data.map(row=>[row.key,normal(row.content)]));
    } catch {
      text.textContent='사진과 추가 편집 항목을 읽지 못했습니다. 새로고침 후 다시 확인하세요.';
      text.classList.add('ed-warning');
    }
    try {
      for(const [key,title,stem] of homes) {
        if(!stem) {
          if(!extras) continue;
          list.append(create(key,title));
          $(key+'Text').value=extras.get(key) || '';
        }
        register(key,title,stem || key,null,true);
        list.append(get(key).detail);
      }
      for(const [key,stem,rawId] of guides) register(key,'',stem,rawId,false);
      for(const entry of registry.values()) bind(entry);
      list.append(metrics());
      if(extras) text.textContent='미리보기에는 편집 중인 항목이 모두 표시됩니다. 공개할 때는 항목별로 게시하세요.';
      info.append(button('홈 미리보기',openPreview,true));
      window.AdminNavigation?.refresh();
      let signedOut=false;
      window.addEventListener('beforeunload',event=>{
        if(!signedOut && pending()) { event.preventDefault(); event.returnValue=''; }
      });
      $('logoutLink').addEventListener('click',event=>{
        if((pending() || [...registry.values()].some(entry=>draftText(entry)!==null)) &&
           !confirm('로그아웃하면 이 탭에서 편집 중인 내용과 임시저장본이 삭제됩니다. 계속할까요?')) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      },true);
      sb.auth.onAuthStateChange(event=>{
        if(event==='SIGNED_OUT') {
          signedOut=true;
          registry.forEach(removeDraft);
          document.querySelectorAll('dialog.ed-dialog').forEach(node=>node.close());
        }
      });
    } catch {
      text.textContent='편집기를 모두 준비하지 못했습니다. 페이지를 새로고침해 주세요.';
      text.classList.add('ed-warning');
    } finally {
      home.inert=false;
      $('admin-guides').inert=false;
    }
  }
  document.addEventListener('admin:ready',initialize,{once:true});
})();
