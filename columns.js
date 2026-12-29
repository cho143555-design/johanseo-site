(() => {
  'use strict';
  const C = window.ColumnModel;
  if (!C) return;
  const $ = id => document.getElementById(id);
  const archive = $('archive'), reader = $('reader'), entries = $('entries');
  const title = document.title, desc = document.querySelector('meta[name=description]').content;
  const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<','&lt;').replaceAll('>', '&gt;').replaceAll('"','&quot;');
  const format = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g,'<br>');
  const blocks = list => list.map(p => '<p>' + format(p) + '</p>').join('');
  const short = name => name.replace(/^[Ⅰ-Ⅹ]+\.\s*/,'');
  const origin = 'https://johanseo.com';
  async function count(event) {
    if (window.self !== window.top || document.prerendering ||
        new URL(location.href).searchParams.has('preview') ||
        !window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) return;
    try {
      await fetch(window.SUPABASE_URL + '/rest/v1/rpc/record_home_event', {
        method:'POST', keepalive:true, credentials:'omit', referrerPolicy:'no-referrer',
        headers:{apikey:window.SUPABASE_ANON_KEY,'Content-Type':'application/json',Prefer:'return=minimal'},
        body:JSON.stringify({p_event:event})
      });
    } catch { /* Reading and opening a consultation must work offline too. */ }
  }

  // Keep a static, readable copy even without JavaScript or a connection to the content service.
  function fallback() {
    const text = element => Array.from(element.querySelectorAll('p'), p =>
      Array.from(p.childNodes, node => {
        if (node.nodeName === 'B') return '**' + node.textContent + '**';
        if (node.nodeName === 'BR') return '\n';
        return node.textContent.replace(/\n/g,'');
      }).join('').trim()
    ).join('\n\n');
    const data = [text($('intro'))];
    entries.querySelectorAll('.column-category').forEach(group => {
      data.push('범주: ' + group.querySelector('.column-category-title').textContent);
      group.querySelectorAll('details').forEach(d => {
        data.push('제목: ' + d.querySelector('.num').textContent + '. ' + d.querySelector('h3').textContent);
        data.push(text(d));
      });
    });
    return C.parse(data.join('\n'));
  }
  let model = fallback(), active = '', presented = '', viewed = '', copied = 0, pending = true;
  const structured = document.createElement('script');
  structured.type = 'application/ld+json';
  document.head.append(structured);
  function setPage(item) {
    document.title = item ? item.title + ' | 조한서 국어 칼럼' : title;
    const url = origin + (item?.href || '/columns');
    document.querySelector('link[rel=canonical]').href = url;
    document.querySelector('meta[name=description]').content = item?.excerpt || desc;
    for (const [key,value] of Object.entries({title:document.title, description:item?.excerpt || desc, type:item?'article':'website', url})) {
      document.querySelector('meta[property="og:' + key + '"]').content = value;
    }
    structured.textContent = JSON.stringify(item ? {
      '@context':'https://schema.org', '@type':'Article', headline:item.title, url, inLanguage:'ko',
      author:{'@type':'Person', '@id':origin + '/#teacher', name:'조한서',url:origin + '/'}, articleSection:item.category, description:item.excerpt
    } : {
      '@context':'https://schema.org', '@type':'ItemList', name:'수능 국어 칼럼', url,
      itemListElement:model.items.map((x,i) => ({'@type':'ListItem', position:i+1, name:x.title,url:origin+x.href}))
    });
  }
  function buildArchive() {
    const groups = [...new Set(model.items.map(x=>x.category).filter(Boolean))];
    if (!groups.includes(active)) active = '';
    const names = ['',...groups];
    $('intro').innerHTML = blocks(model.intro);
    $('categories').innerHTML = names.map(name =>
      '<button type="button" data-topic="'+esc(name)+'"><span>'+esc(short(name) || '전체 칼럼')+'</span><span class="small-count">'+
      (name ? model.items.filter(x=>x.category===name).length : model.items.length)+'</span></button>').join('');
    $('subjects').innerHTML = names.map(name => '<option value="'+esc(name)+'">'+esc(short(name) || '전체 칼럼')+'</option>').join('');
    $('tools').hidden = false;
    $('list-header').hidden = false;
    renderList();
  }
  function renderList() {
    const query = $('query').value;
    const visible = C.filter(model.items, active, query);
    $('categories').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.topic === active)));
    $('subjects').value = active;
    $('topic').textContent = query.trim() ? '검색 결과' : short(active) || '전체 칼럼';
    $('count').textContent = visible.length + '편';
    $('empty').hidden = !!visible.length;
    entries.innerHTML = visible.map(item =>
      '<a data-read class="entry" href="'+item.href+'"><span class="no">'+esc(item.number)+'</span><div>'+
      '<h3>'+esc(item.title)+'</h3><p>'+esc(item.excerpt)+'</p></div><i class="arrow" aria-hidden="true"></i></a>'
    ).join('');
  }
  function nextLink(item, direction) {
    const label = direction === 'prev' ? '이전 글' : '다음 글';
    return item ? '<a data-read rel="'+direction+'" href="'+item.href+'"><span>'+label+'</span><strong>'+esc(item.title)+'</strong></a>' : '';
  }
  function renderPage() {
    const slug = new URL(location.href).searchParams.get('read') || '';
    const index = model.items.findIndex(x=>x.slug===slug);
    const item = model.items[index];
    const isMissing = !!slug && !item;
    $('missing').hidden = !isMissing;
    $('missing').querySelector('h1').textContent = pending ? '칼럼을 불러오고 있습니다.' : '칼럼을 찾을 수 없습니다.';
    archive.hidden = !!slug;
    reader.hidden = !item;
    setPage(item);
    if (!item) { presented=''; viewed=''; return; }
    // Count direct entries, next/previous and back navigation. A content refresh
    // of the same article must never generate a second open.
    if (viewed !== slug) { viewed=slug; count('column_open'); }
    const adjacent = nextLink(model.items[index-1],'prev') + nextLink(model.items[index+1],'next');
    if ($('adjacent').innerHTML !== adjacent) $('adjacent').innerHTML = adjacent;
    const signature = JSON.stringify(item);
    if (signature === presented) return;
    presented = signature;
    $('copyFeedback').textContent = '';
    $('copyField').hidden = true;
    $('article').innerHTML = '<header><div class="section-name">'+esc(item.category || '수능 국어 칼럼')+
      '</div><h1>'+esc(item.title)+'</h1><p class="byline">조한서 <span aria-hidden="true">·</span> 수능 국어 칼럼 '+esc(item.number)+'</p></header>'+
      '<div class="prose">'+blocks(item.paragraphs)+'</div>';
    readingProgress();
  }
  function choose(name) { active = name; renderList(); }
  $('query').addEventListener('input',renderList);
  $('categories').addEventListener('click', event=>{
    const b=event.target.closest('button[data-topic]');
    if (b) choose(b.dataset.topic);
  });
  $('subjects').addEventListener('change',e=>choose(e.target.value));
  $('clear').addEventListener('click',()=>{ $('query').value=''; choose(''); $('query').focus(); });

  document.addEventListener('click',event=>{
    if (!event.defaultPrevented && event.target.closest('a.consult')) count('consult_column');
    if (!event.defaultPrevented && event.target.closest('a[href^="/app"]')) count('student_open');
    const a = event.target.closest('a[data-read],a[data-return]');
    if (!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const toList = a.hasAttribute('data-return');
    const back = archive.hidden ? history.state?.listTop : window.scrollY;
    history.pushState({listTop:back || 0},'',a.href);
    renderPage();
    $('main').focus({preventScroll:true});
    window.scrollTo(0, toList ? back || 0 : 0);
  });
  window.addEventListener('popstate',renderPage);
  $('copy').addEventListener('click',async()=>{
    const url = new URL(document.querySelector('link[rel=canonical]').href);
    const value = location.origin + url.pathname + url.search;
    clearTimeout(copied);
    try {
      await navigator.clipboard.writeText(value);
      $('copyFeedback').textContent = '링크를 복사했습니다.';
      $('copyField').hidden = true;
      copied = setTimeout(()=>{ $('copyFeedback').textContent=''; },2600);
    } catch {
      $('copyFeedback').textContent = '아래 주소를 복사해 주세요.';
      const field=$('copyField');
      field.value=value; field.hidden=false; field.focus(); field.select();
    }
  });
  function readingProgress() {
    if (reader.hidden) return;
    const end = $('article').getBoundingClientRect().bottom + scrollY;
    const ratio = end <= innerHeight ? 1 : scrollY / (end - innerHeight);
    $('meter').style.transform = 'scaleX('+Math.max(0,Math.min(1,ratio))+')';
  }
  window.addEventListener('scroll', readingProgress, {passive:true});
  window.addEventListener('resize',readingProgress);

  buildArchive();
  renderPage();

  async function refresh() {
    if (refresh.running) return;
    refresh.running = true;
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),7500);
    try {
      if (!window.SUPABASE_URL || !window.SUPABASE_ANON_KEY) return;
      const response = await fetch(window.SUPABASE_URL + '/rest/v1/site_content?key=eq.columns&select=content', {
        headers:{apikey:window.SUPABASE_ANON_KEY},signal:controller.signal,cache:'no-store'
      });
      if (!response.ok) return;
      const rows = await response.json();
      if (typeof rows?.[0]?.content !== 'string') return;
      const latest = C.parse(rows[0].content);
      if (JSON.stringify(latest) !== JSON.stringify(model)) {
        model = latest;
        buildArchive();
      }
    } catch { /* The bundled copy is already readable. */ }
    finally { clearTimeout(timer); refresh.running = false; pending = false; renderPage(); }
  }
  refresh();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now()-hiddenAt >= 60000) refresh();
    hiddenAt = 0;
  });
})();
