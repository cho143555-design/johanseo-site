'use strict';
/* The UI never writes to the answer bank directly. A server-generated
   revision ties each save, restore and regrade to exactly the review shown. */
window.mountAnswerKeys = function mountAnswerKeys({db,books,chapters,chCmp,refreshIndex,refreshScores,toast}) {
  const {parseBulk, diff, id, label} = window.AnswerKeyModel;
  const $ = key => document.getElementById(key);
  const circle = ['','①','②','③','④','⑤'];
  const when = value => new Intl.DateTimeFormat('ko-KR', {timeZone:'Asia/Seoul',year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(value));
  const esc = value => String(value??'').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const opts = (el,items) => el.replaceChildren(...items.map(s => new Option(s,s)));
  const notice = (s='',error=false) => {
    $('keyStatus').textContent=s;
    $('keyStatus').classList.toggle('key-error',error);
  };
  const editNotice = (s='',error=false) => {
    const el = $('edErr');
    el.style.display=s?'block':'none';
    el.className='msg '+(error?'err':'ok');
    el.textContent=s;
  };
  const fail = e => e?.message || '연결을 확인하고 다시 시도하세요.';
  const rpc = async (name,action='read',revision=null,payload=null) => {
    const {data,error} = await db.rpc('manage_answer_keys',{p_material:name,p_action:action,p_revision:revision,p_payload:payload});
    if (error || data==null) throw error || new Error('응답이 없습니다. 다시 불러와 확인하세요.');
    return data;
  };
  let editSeq=0, edit=null, bulkSeq=0, bulk=null, reviewSeq=0, catalogSeq=0, isWriting=false;
  function clearEdit() {
    ++editSeq;
    edit=null;
    $('edOmr').replaceChildren();
    $('keyContext').textContent='';
    $('keyDiff').replaceChildren();
    $('keyPending').hidden=true;
    editNotice();
  }
  function clearReview() {
    ++reviewSeq;
    $('keyReviewBox').replaceChildren();
    notice();
  }
  function clearPreview() {
    ++bulkSeq; bulk=null;
    $('bulkBtn').disabled=true;
    $('previewBox').style.display='none';
    $('previewBox').textContent='';
  }
  // Heavier tools stay idle until a teacher actually opens their panel.
  async function catalog(prefer) {
    const n=++catalogSeq;
    const select=$('keyBook');
    try {
      const data=await rpc('', 'catalog');
      if (n!==catalogSeq) return;
      const target=select.value;
      select.replaceChildren(...data.map(x=>new Option((x.active?'':'[보관] ')+x.material,x.material)));
      if (data.some(x=>x.material===(target||prefer))) select.value=target||prefer;
      if (!data.length) notice('등록된 교재가 없습니다.');
    } catch (e) {
      if (n===catalogSeq) notice(fail(e),true);
    }
  }
  function fillSections(key='') {
    clearEdit();
    const list = chapters()[$('edMat').value]?.[$('edCh').value]?.sections || [];
    opts($('edSec'),list.map(s=>s.section));
    $('edSecWrap').style.display=list.length?'block':'none';
    if (list.some(s=>s.section===key)) $('edSec').value=key;
  }
  function fillChapters(chapter='',section='') {
    const m=$('edMat').value;
    const names=Object.keys(chapters()[m]||{}).sort(chCmp);
    opts($('edCh'),names);
    if (names.includes(chapter)) $('edCh').value=chapter;
    fillSections(section);
    clearReview();
    if (![...$('keyBook').options].some(o=>o.value===m)) opts($('keyBook'),books());
    $('keyBook').value=m;
    if ($('edMat').closest('details')?.open) catalog(m);
  }
  $('edMat').closest('details')?.addEventListener('toggle',event=>{
    if (event.target.open) catalog($('edMat').value);
  });
  const selected = () => [$('edMat').value,$('edCh').value,$('edSec').value||null];
  const same = state => state && state===edit && state.selection.every((v,i)=>v===selected()[i]);
  const hasChanges = () => !!edit?.changes.size;
  ['edMat','edCh','edSec'].forEach((key,i)=>{
    $(key).addEventListener('change',()=>{
      if (hasChanges() && !confirm('저장하지 않은 정답 수정을 취소하고 범위를 바꿀까요?')) {
        $(key).value=edit.selection[i] || '';
        return;
      }
      if (i===0) fillChapters();
      else if (i===1) fillSections();
      else clearEdit();
    });
  });
  $('keyBook').addEventListener('change',clearReview);
  window.addEventListener('beforeunload',e=>{
    if (hasChanges() || isWriting) { e.preventDefault(); e.returnValue=''; }
  });
  async function transact(name,action,revision,payload,onDone,handleError) {
    if (isWriting) return;
    isWriting=true;
    const controls=['edMat','edCh','edSec','edLoadBtn','keyBook','keyRead','keySave','keyUndo','bulkText','previewBtn','bulkBtn'].map($);
    const disabled=controls.map(el=>el.disabled);
    const panels=[$('matList'),$('keyReviewBox'),$('edOmr')];
    controls.forEach(el=>el.disabled=true);
    panels.forEach(el=>el.inert=true);
    let result;
    try {
      result=await rpc(name,action,revision,payload);
    } catch (error) { handleError(fail(error)); }
    finally {
      controls.forEach((el,i)=>el.disabled=disabled[i]);
      panels.forEach(el=>el.inert=false);
      isWriting=false;
    }
    if (!result) return;
    try { await onDone(result); }
    catch { alert('저장은 완료됐지만 최신 상태를 표시하지 못했습니다. 새로고침 후 확인하세요.'); }
  }
  async function reloadBook(name,keepSelection,displayReview) {
    clearPreview(); clearEdit(); clearReview();
    await refreshIndex();
    if (books().includes(name)) {
      $('edMat').value=name;
      fillChapters(keepSelection?.[1],keepSelection?.[2]);
    }
    const keyBook=$('keyBook');
    if (![...keyBook.options].some(o=>o.value===name)) keyBook.add(new Option('[보관] '+name,name));
    keyBook.value=name;
    if (displayReview) await review();
  }

  function describe(changes) {
    const {added,removed,edited}=changes;
    const counts='추가 '+added.length+' · 변경 '+edited.length+' · 제외 '+removed.length+'문항';
    const example = r => esc(label(r))+' '+circle[r.correct_answer];
    const content = [
      ...edited.map(({previous:a,next:b})=>'<li>'+example(a)+' → '+example(b)+(a.category!==b.category?' · 분류 변경':'')+'</li>'),
      ...removed.map(r=>'<li>제외 · '+example(r)+'</li>'),
      ...added.map(r=>'<li>추가 · '+example(r)+'</li>')
    ];
    return {counts,changed:!!content.length,
      html:'<b>'+counts+'</b>'+(content.length?'<details class="key-list" '+(content.length<10?'open':'')+'><summary>문항별 차이 확인</summary><ul>'+content.join('')+'</ul></details>':'')};
  }
  function previewStatus(content,error=false) {
    const box=$('previewBox');
    box.className='preview'+(error?' err':'');
    box.style.display='block';
    box.textContent=content;
  }
  $('bulkText').addEventListener('input',clearPreview);
  $('previewBtn').addEventListener('click',async()=>{
    clearPreview();
    const ticket=bulkSeq,raw=$('bulkText').value;
    const parsed=parseBulk(raw);
    if (parsed.errors.length) return previewStatus(parsed.errors.join('\n'),true);
    previewStatus('현재 정답표와 대조하고 있습니다.');
    try {
      const state=await rpc(parsed.material);
      if (ticket!==bulkSeq || raw!==$('bulkText').value) return;
      const result=describe(diff(state.rows,parsed.rows));
      previewStatus([parsed.material+' · 총 '+parsed.rows.length+'문항',...parsed.summary,''].join('\n'));
      const box=$('previewBox');
      box.insertAdjacentHTML('beforeend','<div class="key-changes">'+result.html+'</div>');
      if (!result.changed) { box.append('현재 정답표와 같습니다.'); return; }
      bulk={raw,parsed,state,result};
      $('bulkBtn').disabled=false;
      $('bulkBtn').textContent=state.rows.length?'차이 확인 후 교체':'검사한 교재 등록';
    } catch (error) { if(ticket===bulkSeq) previewStatus(fail(error),true); }
  });
  $('bulkBtn').addEventListener('click',async()=>{
    if (!bulk || bulk.raw!==$('bulkText').value) { clearPreview(); return previewStatus('내용이 바뀌었습니다. 다시 검사하세요.',true); }
    if (hasChanges()) {
      clearPreview();
      return previewStatus('문항 정답 수정에서 변경 사항을 먼저 저장하거나 취소하세요. 이후 다시 검사해 주세요.',true);
    }
    const {parsed,state,result}=bulk;
    if (!confirm(parsed.material+'\n'+result.counts+'\n'+(state.rows.length?'기존 교재 전체를 이 정답표로 교체할까요? 이전 버전은 이력에 남습니다.':'이 교재를 등록할까요?'))) return;
    await transact(parsed.material,'replace',state.revision,parsed.rows,async()=>{
      $('bulkText').value='';
      clearPreview();
      toast('교재를 저장했습니다.');
      await reloadBook(parsed.material,null,false);
      previewStatus(parsed.material+' · '+parsed.rows.length+'문항 저장 완료');
    }, err=>{ clearPreview(); previewStatus(err+' 다시 검사해 주세요.',true); });
  });

  function renderDiff() {
    if (!same(edit)) return;
    const list=[...edit.changes.values()];
    $('keyPending').hidden=!list.length;
    $('keyDiff').innerHTML='<b>'+list.length+'문항 변경</b><ul>'+list.map(r=>'<li>'+esc(label(r))+' · '+circle[edit.index.get(id(r)).correct_answer]+' → '+circle[r.correct_answer]+'</li>').join('')+'</ul>';
  }
  function drawEditor() {
    if (!same(edit)) return;
    const state=edit;
    const [material,chapter,section]=state.selection;
    const rows=state.rows.filter(r=>r.chapter===chapter && r.section===section);
    $('keyContext').textContent=state.selection.filter(Boolean).join(' · ')+' · '+rows.length+'문항';
    const wrap=$('edOmr');
    wrap.innerHTML=rows.map((r,i)=>{
      const q = r.is_plus?'이감+':r.question_no+'번';
      return '<div class="edit-row"><span class="qno">'+q+'</span><div class="bubbles" role="group" aria-label="'+q+' 정답">'+[1,2,3,4,5].map(n=>
        '<button type="button" class="bubble'+(r.correct_answer===n?' on':'')+'" data-index="'+i+'" data-answer="'+n+'" aria-label="'+q+' 정답 '+n+'" aria-pressed="'+(n===r.correct_answer)+'">'+n+'</button>'
      ).join('')+'</div></div>';
    }).join('');
    wrap.onclick=event=>{
      const button=event.target.closest('button[data-index]');
      if (!button || !same(state) || isWriting) return;
      const row=rows[Number(button.dataset.index)];
      const answer=Number(button.dataset.answer);
      if (row.correct_answer===answer) state.changes.delete(id(row));
      else state.changes.set(id(row),{...row,correct_answer:answer});
      for (const b of button.parentNode.children) {
        b.classList.toggle('on',b===button);
        b.setAttribute('aria-pressed',String(b===button));
      }
      button.closest('.edit-row').classList.toggle('key-modified',state.changes.has(id(row)));
      renderDiff();
    };
    renderDiff();
    if (!rows.length) editNotice('이 범위에 정답이 없습니다. 교재 목록을 다시 확인하세요.',true);
  }
  async function loadEdit() {
    if (hasChanges() && !confirm('저장하지 않은 수정을 취소하고 다시 불러올까요?')) return;
    clearEdit();
    const ticket=editSeq,selection=selected();
    if (!selection[0] || !selection[1]) return editNotice('교재와 단원을 먼저 선택하세요.',true);
    editNotice('정답을 불러오는 중입니다.');
    try {
      const state=await rpc(selection[0]);
      if (ticket!==editSeq || !selection.every((v,i)=>v===selected()[i])) return;
      edit={...state,selection,changes:new Map(),index:new Map(state.rows.map(r=>[id(r),r]))};
      editNotice(); drawEditor();
    } catch(e) { if(ticket===editSeq) editNotice(fail(e),true); }
  }
  $('edLoadBtn').addEventListener('click',loadEdit);
  $('keyUndo').addEventListener('click',()=>{if(same(edit)){ edit.changes.clear(); drawEditor(); }});
  $('keySave').addEventListener('click',async()=>{
    if (!same(edit) || !hasChanges()) return editNotice('정답표를 다시 불러와 확인하세요.',true);
    const {selection,revision,changes,rows}=edit;
    if (!confirm(selection.filter(Boolean).join(' · ')+'\n'+changes.size+'문항의 정답을 변경할까요? 기존 점수는 그대로 유지됩니다.')) return;
    await transact(selection[0],'edit',revision,rows.map(r=>changes.get(id(r)) || r),async()=>{
      toast('정답을 저장했습니다.');
      await reloadBook(selection[0],selection,true);
      await loadEdit();
    }, err=>editNotice(err,true));
  });
  async function archive(i) {
    const name=typeof i==='number'?books()[i]:i;
    if (!name || isWriting) return;
    if (hasChanges()) return alert('문항 정답 수정에서 변경 사항을 먼저 저장하거나 취소하세요.');
    try {
      const state=await rpc(name);
      if (!confirm(name+' · '+state.rows.length+'문항\n이 교재를 채점 목록에서 내릴까요? 제출 기록은 유지되며 검증과 변경 이력에서 복원할 수 있습니다.')) return;
      await transact(name,'archive',state.revision,null,async()=>{
        toast('교재를 보관했습니다.');
        await reloadBook(name,null,false);
      },err=>alert(err));
    } catch(e){alert(fail(e));}
  }
  async function toggle(i) {
    const name=books()[i],box=$('ansBox'+i),caret=$('caret'+i);
    if (!name || !box) return;
    const open=box.style.display==='none';
    box.style.display=open?'block':'none';
    if (caret) {caret.textContent=open?'▾':'▸'; caret.closest('[role=button]')?.setAttribute('aria-expanded',String(open));}
    if (!open) return;
    box.textContent='정답을 불러오는 중입니다.';
    const tag=String(Number(box.dataset.ticket||0)+1);
    box.dataset.ticket=tag;
    try {
      const state=await rpc(name);
      if (box.dataset.ticket!==tag || books()[i]!==name) return;
      const parts=new Map();
      for (const r of state.rows) {
        if (!parts.has(r.chapter)) parts.set(r.chapter,new Map());
        const sub=parts.get(r.chapter);
        if (!sub.has(r.section)) sub.set(r.section,[]);
        sub.get(r.section).push(r);
      }
      let html='<span class="key-tag">'+(state.verified?'원본 대조 완료':'원본 대조 필요')+'</span>';
      for(const chapter of [...parts.keys()].sort(chCmp)){
        html+='<h4 class="ans-ch">'+esc(chapter)+'</h4>';
        for (const [section,rows] of [...parts.get(chapter).entries()].sort(([a],[b])=>String(a).localeCompare(String(b),'ko',{numeric:true}))) {
          if (section) html+='<div class="ans-sec">'+esc(section)+'</div>';
          html+='<div class="ansgrid">'+rows.map(r=>'<span class="ansq"><b>'+(r.is_plus?'＋':r.question_no)+'</b>'+circle[r.correct_answer]+'</span>').join('')+'</div>';
        }
      }
      box.innerHTML=html;
    } catch(e) { if(box.dataset.ticket===tag) box.textContent=fail(e); }
  }
  const actionNames={archive:'보관',restore:'복원',replace:'교재 등록·교체',edit:'문항 수정',verify:'원본 대조'};
  function historyBlock(state) {
    const keyHistory=state.history.map(x=>{
      const restoreButton=(side,title)=>'<button type="button" class="btn ghost tiny" data-version="'+x.id+'" data-side="'+side+'">'+title+'</button>';
      return '<li><div><strong>'+esc(actionNames[x.action])+'</strong> · '+esc(when(x.time))+
        '<p class="mini">'+x.before+' → '+x.after+'문항'+(x.memo?' · '+esc(x.memo):'')+'</p></div>'+
        '<div class="key-actions">'+(x.before&&x.action!=='verify'?restoreButton('before','변경 전 보기'):'')+
        (x.after?restoreButton('after','저장본 보기'):'')+'</div></li>';
    }).join('');
    const scoreHistory=state.scores.map(x=>'<li><div><strong>'+esc(x.name||'삭제된 제출')+'</strong> · '+esc(when(x.time))+
      '<p class="mini">'+esc(x.label)+' · '+x.before+' → '+x.after+' · 정답표 #'+x.version+'</p></div></li>').join('');
    return '<details class="key-audit"><summary>정답표 이력 · '+state.history.length+'건</summary>'+
      (keyHistory?'<ul>'+keyHistory+'</ul>':'<p class="mini">첫 저장부터 변경 전후의 정답표가 이곳에 남습니다.</p>')+
      '<div id="keyRestore"></div></details>'+
      (scoreHistory?'<details class="key-audit"><summary>점수 변경 이력 · '+state.scores.length+'건</summary><ul>'+scoreHistory+'</ul></details>':'');
  }
  function planBlock(state,plan) {
    const count=plan.changes.length;
    const list=plan.changes.map((row,i)=>{
      const format=ns=>(ns||[]).map(n=>(row.plus_numbers||[]).includes(n)?'이감+':n+'번').join(', ')||'없음';
      const oldAnswers=new Map((Array.isArray(row.previous.wrong_detail)?row.previous.wrong_detail:[]).map(w=>[w?.n,w?.a]));
      const corrections=(row.revised.wrong_detail||[]).filter(w=>oldAnswers.has(w.n)&&oldAnswers.get(w.n)!==w.a)
        .map(w=>format([w.n])+' 정답 '+oldAnswers.get(w.n)+' → '+w.a);
      return '<label class="key-case">'+(state.verified?'<input type="checkbox" name="keyCase" value="'+i+'">':'')+
        '<span><strong>'+esc(row.student_name)+'</strong> · '+esc(when(row.created_at))+
        '<span>'+esc(row.label)+'</span><small>오답 '+esc(format(row.previous.wrong_questions))+' → '+esc(format(row.revised.wrong_questions))+
        '</small>'+(corrections.length?'<small>'+esc(corrections.join(' · '))+'</small>':'')+
        '</span><strong>'+row.previous.score+' → '+row.revised.score+' / '+row.total+'</strong></label>';
    }).join('');
    return '<div class="key-check"><strong>대조한 제출 '+plan.checked+'건 · 차이 '+count+'건</strong>'+
      '<p class="mini">정확히 연결되는 일반 풀이만 비교합니다. 재풀이와 범위가 불확실한 기록은 제외합니다.</p>'+
      (count?'<div class="key-cases">'+list+'</div>'+(state.verified?'<button id="keyApply" type="button" class="btn" disabled>재채점할 기록을 선택하세요</button>':
        '<p class="mini">현재 정답을 기준으로 계산한 예상 결과입니다. 공식 정답과 대조 후에만 점수를 바꿀 수 있습니다.</p>'):'')+'</div>';
  }
  async function review() {
    clearReview();
    const name=$('keyBook').value, keyBox=$('keyReviewBox'),ticket=reviewSeq;
    if (!name) return notice('먼저 검증할 교재를 선택하세요.',true);
    const current=()=>name===$('keyBook').value && ticket===reviewSeq;
    notice('검증 이력을 불러오는 중입니다.');
    try {
      const state=await rpc(name);
      if (!current()) return;
      const live=state.rows.length>0;
      keyBox.innerHTML='<div class="key-title"><strong>'+esc(name)+'</strong><span class="key-tag">'+
        (!live?'보관 중':state.verified?'원본 대조 완료':'원본 대조 필요')+'</span></div>'+
        (live?'<div id="keyCheckPlan" role="status">이전 점수와 현재 정답을 비교하고 있습니다.</div>':'')+
        (live&&!state.verified?'<div class="field"><label for="keyMemo">대조한 원본과 검증 결과</label>'+
        '<input id="keyMemo" type="text" maxlength="240" autocomplete="off" placeholder="출판사 정답지의 판본, 확인한 범위와 결과"></div>'+
        '<button type="button" class="btn ghost" id="keyVerify">교재 전체 대조 완료로 표시</button>':'')+historyBlock(state);
      notice();
      let snapshotSeq=0;
      keyBox.querySelectorAll('button[data-version]').forEach(button=>button.addEventListener('click',async()=>{
        const n=++snapshotSeq, box=$('keyRestore');
        const target={id:Number(button.dataset.version),side:button.dataset.side};
        box.textContent='정답표를 대조하는 중입니다.';
        try {
          const old=await rpc(name,'snapshot',state.revision,target);
          if (!current() || n!==snapshotSeq) return;
          const delta=describe(diff(state.rows,old));
          box.innerHTML='<div class="key-changes"><strong>#'+target.id+(target.side==='before'?' · 변경 전':' · 저장본')+'</strong><br>'+delta.html+
            (delta.changed?'<button type="button" class="btn" id="keyRestoreCommit">이 정답표로 복원</button>':'<p class="mini">현재 정답표와 같습니다.</p>')+'</div>';
          box.scrollIntoView({block:'nearest'});
          $('keyRestoreCommit')?.addEventListener('click',async()=>{
            if (!current() || n!==snapshotSeq) return;
            if (hasChanges()) return notice('먼저 저장하지 않은 정답 수정을 확인하세요.',true);
            if (!confirm(name+'\n'+delta.counts+'\n이 정답표로 복원할까요? 이력과 제출 점수는 유지됩니다.')) return;
            await transact(name,'restore',state.revision,target,async()=>{
              toast('정답표를 복원했습니다.');
              await reloadBook(name,null,true);
            },err=>notice(err,true));
          });
        } catch(e){ if(current() && n===snapshotSeq) box.textContent=fail(e); }
      }));
      $('keyVerify')?.addEventListener('click',async()=>{
        if (!current()) return;
        if (hasChanges()) return notice('먼저 저장하지 않은 정답 수정을 확인하세요.',true);
        const memo=$('keyMemo').value.trim();
        if (!memo) { $('keyMemo').focus(); return notice('검증한 판본과 대조 결과를 입력하세요.',true); }
        if (!confirm(name+' · '+state.rows.length+'문항\n'+memo+'\n교재 전체를 공식 정답과 대조했나요? 아직 이전 점수는 변경하지 않습니다.')) return;
        await transact(name,'verify',state.revision,{memo},async()=>{
          toast('검증 내역을 저장했습니다.');
          if (edit?.selection[0]===name) clearEdit();
          if (bulk?.parsed.material===name) clearPreview();
          const i=books().indexOf(name);
          if ($('ansBox'+i)?.style.display==='block') { await toggle(i); await toggle(i); }
          await review();
        },err=>notice(err,true));
      });
      if (!live) return;
      let plan;
      try {
        plan=await rpc(name,'review',state.revision);
      } catch(e) { if(current()) $('keyCheckPlan').textContent='비교 실패 · '+fail(e); return; }
      if (!current()) return;
      $('keyCheckPlan').innerHTML=planBlock(state,plan);
      const apply=$('keyApply');
      if (!apply) return;
      const boxes=[...keyBox.querySelectorAll('input[name="keyCase"]')];
      const selectedCases=()=>boxes.filter(x=>x.checked).map(x=>plan.changes[Number(x.value)]);
      boxes.forEach(x=>x.addEventListener('change',()=>{
        const count=selectedCases().length;
        apply.disabled=!count;
        apply.textContent=count?'선택한 '+count+'건 재채점':'재채점할 기록을 선택하세요';
      }));
      apply.addEventListener('click',async()=>{
        if (!current() || !state.verified || hasChanges()) return notice('저장 중인 수정을 끝내고 검증 내역을 다시 조회하세요.',true);
        const selected=selectedCases();
        if (!selected.length || !confirm(name+'\n선택한 제출 '+selected.length+'건의 점수와 오답 내역을 변경할까요? 변경 전 점수는 이력에 남습니다. 기존 복습 노트는 그대로 유지됩니다.')) return;
        await transact(name,'apply',state.revision,selected,async(result)=>{
          toast('재채점 '+result.updated+'건 완료');
          await Promise.all([review(),refreshScores()]);
        },err=>notice(err,true));
      });
    } catch(e){ if(current()) notice(fail(e),true); }
  }
  $('keyRead').addEventListener('click',review);
  return {fillChapters,archive,toggle};
};
