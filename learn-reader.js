// Plain Unicode only. Existing spaces and breaks are part of the text (in
// particular, do not trim or Unicode-normalize compatibility ideographs).
(() => {
 'use strict';
 const hasText=page=>typeof page?.text==='string'&&/\S/.test(page.text);
 function textHTML(text,verse=false){
  // Escape *before* adding the one allowed inline mark, including for prompts.
  let html=text.replace(/\r\n?/g,'\n').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  html=html.replace(/⟦([^⟦⟧]+)⟧/g,(_,run)=>run.split('\n').map(s=>s?`<u>${s}</u>`:'').join('\n'));
  if(!verse)return html;
  // Each printed line starts at its own indent. A wrapped line hangs gently
  // inside it. Literal newlines between blocks also preserve textContent.
  return html.split('\n').map(line=>{
   const byline=/^\s*[-―—]\s*[^-―—\s]/.test(line);
   const part=/^\s*〈\d+〉\s*$/.test(line);
   const balance=!byline && !part && !line.startsWith('  ') && line.length>=20 && line.length<=62;
   if(byline && line.length>20 && !line.includes('<u>')){
    line=line.replace(/^(.*?)(「[^」]+」\s*[-―—]?\s*)$/,'<span class="ox-credit">$1</span><span class="ox-work">$2</span>');
   }
   return `<span class="ox-line${part?' ox-part':balance?' ox-balance':''}${byline?' ox-byline':''}">${line}</span>`;
  }).join('\n');
 }
 function zoom(paper,step){
  if(paper.style.fontSize){
   const size=Number.parseFloat(paper.style.fontSize);
   paper.style.fontSize=(step?Math.min(225,Math.max(100,size+step*12.5)):125)+'%';
  }else{
   const width=Number.parseInt(paper.style.width);
   paper.style.width=(step?Math.min(400,Math.max(100,width+step*50)):100)+'%';
  }
 }
 // Glosses belong to a single private excerpt. Keep them separate from the
 // source so that a hint cannot alter the wording or the underlined ranges.
 let seq=0;
 function glossaryHTML(text,entries){
  if(!Array.isArray(entries)||!entries.length)return textHTML(text,true);
  const lines=text.replace(/\r\n?/g,'\n').split('\n');
  const terms=new Map();
  for(const pair of entries){
   if(!Array.isArray(pair)||pair.length!==2||!pair.every(v=>typeof v==='string'&&v.trim()))continue;
   const [word,info]=pair;
   const index=lines.findIndex(line=>line.includes(word));
   if(index<0)continue;
   if(!terms.has(index))terms.set(index,[]);
   terms.get(index).push({word,info,at:lines[index].indexOf(word)});
  }
  if(!terms.size)return textHTML(text,true);
  const bar='<span class="ox-gloss-bar"><span>점선을 누르면 뜻이 보여요.</span><button type="button" class="ox-gloss-all" aria-label="어휘 풀이 모두 보기">모두 보기</button></span>';
  const rows=textHTML(text,true).split('\n').map((row,i)=>{
   if(!terms.has(i))return row;
   const list=terms.get(i).sort((a,b)=>a.at-b.at);
   const id='ox-words-'+(++seq);
   const tag=row.indexOf('>')+1;
   const defs=list.map(({word,info})=>'<span><b>'+textHTML(word)+'</b> '+textHTML(info)+'</span>').join('');
   // Match only literal text runs, never the tags generated for underlines.
   const parts=row.slice(tag,-7).split(/(<[^>]+>)/);
   const marked=parts.map((run,j)=>{
    if(j%2)return run;
    let start=0,out='';
    for(const {word} of list){
     const w=textHTML(word),at=run.indexOf(w,start);
     if(at<0)continue;
     out+=run.slice(start,at)+'<span class="ox-term">'+w+'</span>';
     start=at+w.length;
    }
    return out+run.slice(start);
   }).join('');
   return row.slice(0,tag)+'<span class="ox-gloss-row" role="button" tabindex="0" aria-expanded="false" aria-controls="'+id+'">'+marked+'</span><span class="ox-defs" id="'+id+'" hidden>'+defs+'</span></span>';
  });
  return bar+rows.join('\n');
 }
 function setLine(row,open){
  row.setAttribute('aria-expanded',String(open));
  row.nextElementSibling.hidden=!open;
 }
 function toggleGloss(el){
  const copy=el.closest('.ox-copy'),all=copy.querySelector('.ox-gloss-all');
  const rows=Array.from(copy.querySelectorAll('.ox-gloss-row'));
  if(el===all){
   const show=rows.some(row=>row.nextElementSibling.hidden);
   rows.forEach(row=>setLine(row,show));
  }else setLine(el,el.nextElementSibling.hidden);
  const label=rows.every(row=>!row.nextElementSibling.hidden)?'모두 접기':'모두 보기';
  all.textContent=label;
  all.setAttribute('aria-label','어휘 풀이 '+label);
 }
 document.addEventListener('click',event=>{
  const el=event.target.closest('.ox-gloss-row,.ox-gloss-all');
  if(!el)return;
  if(event.detail&&el.classList.contains('ox-gloss-row')&&!window.getSelection()?.isCollapsed)return;
  toggleGloss(el);
 });
 document.addEventListener('keydown',event=>{
  if(!event.target.matches?.('.ox-gloss-row')||!['Enter',' '].includes(event.key))return;
  event.preventDefault();
  if(!event.repeat)toggleGloss(event.target);
 });
 window.TextbookReader={hasText,textHTML,glossaryHTML,zoom};
})();
