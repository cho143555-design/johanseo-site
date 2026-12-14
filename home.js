(() => {
  'use strict';
  const $ = id=>document.getElementById(id);
  const C = window.ColumnModel;
  const snapshot = Object.fromEntries(['examBody','schoolBody','subjects','catch','credentials','headline','eyebrow','examLead','examLabel','schoolLabel','examTitle','schoolTitle','schoolLead','name'].map(id=>[id,$(id).innerHTML]));
  const original = $('photo').getAttribute('src');
  const verifyButton = $('verifyOpen').outerHTML;
  const dialog = $('credentialsDialog'), viewport = $('verifyViewport');
  function zoomDocument(zoomed){
    viewport.classList.toggle('zoomed',zoomed);
    $('verifyZoom').textContent=zoomed?'축소':'확대';
    // Center the Korean score or the award names, leaving the whole document scrollable.
    const image=$('scorePanel').hidden?$('awardsPanel'):$('scorePanel');
    viewport.scrollLeft=zoomed ? Math.max(0,image.offsetWidth*.29-viewport.clientWidth/2):0;
    viewport.scrollTop=zoomed ? Math.max(0,image.offsetHeight*.52-viewport.clientHeight/2):0;
  }
  function selectDocument(awards){
    $('showScore').setAttribute('aria-pressed',String(!awards));
    $('showAwards').setAttribute('aria-pressed',String(awards));
    $('scorePanel').hidden=$('scoreCaption').hidden=awards;
    $('awardsPanel').hidden=$('awardsCaption').hidden=!awards;
    zoomDocument(false);
  }
  $('credentials').addEventListener('click',event=>{
    if(!event.target.closest('#verifyOpen'))return;
    event.preventDefault();
    selectDocument(false);
    dialog.showModal();
  });
  $('showScore').addEventListener('click',()=>selectDocument(false));
  $('showAwards').addEventListener('click',()=>selectDocument(true));
  const toggleZoom=()=>zoomDocument(!viewport.classList.contains('zoomed'));
  $('verifyZoom').addEventListener('click',toggleZoom);
  viewport.addEventListener('click',event=>{if(event.target.tagName==='IMG')toggleZoom()});
  dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});
  dialog.addEventListener('close',()=>$('verifyOpen')?.focus({preventScroll:true}));
  const preview = new URLSearchParams(location.search).get('preview')==='1';
  const redirect = () => {
    const dest = C?.legacy(location.hash);
    if (dest && !preview) location.replace(dest);
    // Plain visits keep the reading list and FAQs closed. Direct links still reveal their target.
    if (['#column','#featured'].includes(location.hash)) $('column').open=true;
    if (['#faq','#questions','#install'].includes(location.hash)) $('faq').open=true;
    if (location.hash==='#install') $('install').open=true;
  };
  redirect();
  window.addEventListener('hashchange',redirect);
  const keys = ['hero','teacher','courses','lessons','featured','columns','faq','portrait','evidence'];
  const esc = text => String(text??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
  const fmt = text => esc(text).replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>').replace(/\s+\/\/\s+|\n/g,'<br>');
  const lines = v => String(v||'').replace(/\r/g,'').split('\n').map(t=>t.trim()).filter(Boolean);
  const fields = raw => k => lines(raw).filter(l=>l.split(':')[0].trim()===k && l.includes(':')).map(l=>l.slice(l.indexOf(':')+1).trim()).filter(Boolean);
  const paragraphs = raw => raw.trim().split(/\n\s*\n/).filter(Boolean).map(s=>'<p>'+fmt(s)+'</p>').join('');
  function render(data) {
    const hero=fields(data.hero),teacher=fields(data.teacher),courses=fields(data.courses);
    function show(id,html){ $(id).innerHTML=html || snapshot[id] || ''; }
    function group(id,source,field){show(id,source(field).map(fmt).join('<br>'));}
    group('eyebrow',hero,'윗줄');
    const title=hero('제목');
    if(title.length===1) title[0]=title[0].replace(/\s+(?=\*\*[^*]+\*\*)/,'\n');
    show('headline',title.map(fmt).join('<br>'));
    group('lead',hero,'리드');
    $('lead').hidden=!hero('리드').length;
    const credentials=teacher('이력');
    const proofIndex=credentials.findIndex(s=>/수능\s*국어\s*100점/.test(s.replaceAll('**','')));
    show('credentials',credentials.map((s,i)=>{
      let line=fmt(s).replace(/100점/g,'<b>100점</b>');
      if(i===proofIndex){
        const split=line.indexOf('2026학년도');
        const start=split>0 && !line.slice(0,split).includes('<strong>') ? split : 0;
        line=line.slice(0,start)+'<span class="score-line">'+line.slice(start)+verifyButton+'</span>';
      }
      return '<li>'+line+'</li>';
    }).join(''));
    const name=teacher('이름')[0] || '조한서';
    $('name').textContent=name+' 선생님';
    $('photo').alt=$('name').textContent;
    let picture;
    try {picture=JSON.parse(data.portrait || '{}');} catch {picture={};}
    const src=/^data:image\/(webp|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(picture?.src) ? picture.src : original;
    if ($('photo').getAttribute('src')!==src) $('photo').src=src;
    $('photo').style.objectPosition='50% '+(Number.isFinite(picture?.position)? Math.min(100,Math.max(0,picture.position)) : 10)+'%';
    for(const [course,base] of [['수능','exam'],['내신','school']]){
      const label=hero(course+'라벨'),heading=hero(course+'제목').map(t=>t.replace(/\.$/,''));
      // Preserve custom edits, but don't let older saved defaults put a region in the heading.
      const oldLabel=base==='school' && label.join(' ')==='내신 국어 · 서산 지역 전문';
      const oldTitle=base==='school' && ['모든 경우의 수를 완벽히 대비','서령고 내신에 특화된 수업'].includes(heading.join(' '));
      show(base+'Label',oldLabel?'':label.map(fmt).join('<br>'));
      show(base+'Title',oldTitle?'':heading.map(fmt).join('<br>'));
      const body=courses(course);
      $(base+'Body').hidden=!body.length;
      show(base+'Body',body.map(t=>'<p>'+fmt(t)+'</p>').join(''));
    }
    group('examLead',teacher,'강점');
    group('schoolLead',hero,'내신리드');
    show('catch',teacher('캐치').map(t=>fmt(t).replace('에게 배우면','에게<br>배우면')).join('<br>'));
    show('subjects',teacher('설명').map(s=>{
      const [label,...body]=s.split(/\s+—\s+/);
      return '<p>'+(body.length?'<b>'+esc(label.replaceAll('**',''))+'</b><span>'+fmt(body.join(' — ')).replaceAll('<br>', ' <br>')+'</span>':fmt(label))+'</p>';
    }).join(''));
    $('lessons').hidden=!data.lessons?.trim();
    show('lessons',(data.lessons||'').trim().split(/\n\s*\n/).map(part=>{
      const heading=part.match(/^#{1,3}\s+([^\n]+)/);
      return heading?'<h3>'+fmt(heading[1])+'</h3>'+paragraphs(part.slice(heading[0].length)):paragraphs(part);
    }).join(''));
    $('evidence').hidden=!data.evidence?.trim();
    show('reviews',(data.evidence||'').split(/\n\s*\n/).filter(Boolean).map(t=>'<blockquote>'+fmt(t)+'</blockquote>').join(''));
    if(C && typeof data.columns==='string'){
      const library=C.parse(data.columns).items;
      const items=C.featured(library,data.featured);
      show('featured',items.map(item=>'<a class="story" href="'+esc(item.href)+'"><span>'+esc(item.title)+'</span><svg aria-hidden="true"><use href="#arrow"/></svg></a>').join(''));
    }
    if(typeof data.faq==='string'){
      const previous=Array.from($('questions').querySelectorAll('details[open] summary'),node=>node.textContent);
      show('questions',data.faq.replace(/\r/g,'').split(/^\s*Q\s*:\s*/m).slice(1).map(item=>{
        const [q,...a]=item.trim().split('\n');
        return '<details><summary>'+fmt(q)+'</summary>'+paragraphs(a.join('\n'))+'</details>';
      }).join(''));
      $('questions').querySelectorAll('details').forEach(el=>el.open=previous.includes(el.querySelector('summary').textContent));
    }
  }
  const saved={},draft={};
  if(preview){
    window.addEventListener('message',event=>{
      if(window.parent===window || event.source!==window.parent || event.origin!==location.origin || event.data?.type!=='jhs-preview') return;
      for(const k of keys) if(typeof event.data.data?.[k]==='string')draft[k]=event.data.data[k];
      render({...saved,...draft});
    });
  }
  const endpoint=window.SUPABASE_URL+'/rest/v1/';
  const headers={apikey:window.SUPABASE_ANON_KEY};
  document.addEventListener('click',e=>{
    const a=e.target.closest('a');
    if(!a) return;
    if(preview){e.preventDefault();return;}
    if(!a.dataset.event || window.top!==window || document.prerendering || !headers.apikey)return;
    fetch(endpoint+'rpc/record_home_event',{method:'POST',referrerPolicy:'no-referrer',credentials:'omit',keepalive:true,headers:{...headers,'Content-Type':'application/json',Prefer:'return=minimal'},body:JSON.stringify({p_event:a.dataset.event})}).catch(()=>{});
  });
  if(!headers.apikey || !window.SUPABASE_URL)return;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),7000);
  fetch(endpoint+'site_content?select=key,content&key=in.('+keys.join(',')+')',{headers,signal:controller.signal,cache:'no-store',referrerPolicy:'no-referrer'})
    .then(r=>r.ok?r.json():[]).then(rows=>{
      for(const {key,content} of rows) if(keys.includes(key)&&typeof content==='string')saved[key]=content;
      render({...saved,...draft});
    }).catch(()=>{/* Keep the static copy when the content service is unavailable. */}).finally(()=>clearTimeout(timer));
})();
