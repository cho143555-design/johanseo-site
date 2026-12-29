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
   return `<span class="ox-line${byline?' ox-byline':''}">${line}</span>`;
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
 window.TextbookReader={hasText,textHTML,zoom};
})();
