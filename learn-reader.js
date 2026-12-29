// Keep the plate itself intact. On a narrow screen, lay out its printed lines
// at a readable scale. Never break through an ink stroke or replace a glyph.
// Tapping a plate always opens the unmodified page, including the margins.
(() => {
 'use strict';
 function lines(ctx,w,h,width){
  const px=ctx.getImageData(0,0,w,h).data;
  const hits=new Uint16Array(h),cols=new Uint16Array(w);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(px[(y*w+x)*4]<172)cols[x]++;
  const edge=x=>(x<w*.05||x>w*.95)&&cols[x]>h*.80&&h>130;
  for(let x=0;x<w;x++)if(cols[x]&&!edge(x)){
   for(let y=0;y<h;y++)if(px[(y*w+x)*4]<172)hits[y]++;
  }
  const bands=[];
  for(let y=0;y<h;y++){
   // Thin tilted frame edges at the sides must not join two printed lines.
   if(hits[y]<9)continue;
   if(!bands.length||y>bands[bands.length-1][1]+6)bands.push([y,y]);
   else bands[bands.length-1][1]=y;
  }
  const sizes=bands.map(([a,b])=>b-a+1).filter(n=>n>=14&&n<=60).sort((a,b)=>a-b);
  if(!sizes.length)return;
  const size=sizes[Math.floor(sizes.length/2)];
  if(width*size/w>=15)return;
  const target=Math.max(Math.floor(width*size/15.8),Math.floor(w*.28));
  let yOut=0,prev=-1;
  const pieces=[];
  for(const [a,b] of bands){
   const bh=b-a+1;
   if(bh<5)continue;
   const ink=new Uint16Array(w);
   for(let x=0;x<w;x++)if(cols[x]&&!edge(x))for(let y=a;y<=b;y++)if(px[(y*w+x)*4]<192)ink[x]++;
   // Discard only isolated hairline rules at the outer margins.
   for(const side of [1,-1]){
    const start=side===1?0:w-1;
    let lo=0,hi=0;
    while(lo<w*.06&&!ink[start+side*lo])lo++;
    hi=lo;
    while(hi<w*.06&&ink[start+side*hi])hi++;
    if(hi-lo<=5&&hi>lo){
     let gap=hi;
     while(gap<w*.12&&!ink[start+side*gap])gap++;
     if(gap-hi>9&&(ink[start+side*lo]>bh*.24||(w===934&&hi-lo<=3)))
      for(let z=lo;z<hi;z++)ink[start+side*z]=0;
    }
   }
   let x0=ink.findIndex(n=>n>0),x1=w;
   if(x0<0)continue;
   while(x1>x0&&!ink[x1-1])x1--;
   const full=bh>size*1.75;
   if(prev>=0)yOut+=Math.min(size*1.5,Math.max(size*.56,a-prev-1));
   prev=b;
   let x=x0,wrap=false;
   while(x<x1){
    let end=x1;
    const indent=wrap?Math.round(size*.9):0,limit=target-indent;
    if(x1-x>limit*1.07&&!full){
     let best=0,gap=0;
     for(let p=x+Math.floor(limit*.60);p<Math.min(x1,x+limit);p++){
      if(ink[p]){gap=0;continue}
      gap++;
      const score=Math.min(size*.6,gap)+(p-x)/limit*size*.48;
      if(score>best&&gap>=2){end=p+1;best=score}
     }
    }
    const len=end-x;
    const scale=Math.min(1,limit/len);
    const dx=wrap?indent:(len>target?0:Math.min(target-len,Math.round(x0*target/w)));
    if(wrap)yOut+=size*.54;
    pieces.push([x,Math.max(a-2,0),len,bh+4,dx,Math.round(yOut),len*scale,(bh+4)*scale]);
    yOut+=Math.ceil((bh+4)*scale);
    x=end;
    while(x<x1&&!ink[x])x++;
    wrap=true;
   }
  }
  if(!pieces.length||yOut>14500||yOut*target>11000000)return;
  const canvas=document.createElement('canvas');
  canvas.width=target;canvas.height=Math.ceil(yOut);
  const dest=canvas.getContext('2d');
  dest.fillStyle='#fff';dest.fillRect(0,0,target,canvas.height);
  for(const piece of pieces)dest.drawImage(ctx.canvas,...piece);
  canvas.setAttribute('aria-hidden','true');
  return canvas;
 }
 function layout(button){
  const img=button.querySelector('img'),width=button.clientWidth;
  if(!width||!img.complete||!img.naturalWidth||button.dataset.fit===String(width))return;
  button.dataset.fit=String(width);
  button.querySelector('canvas')?.remove();
  img.hidden=false;
  if(button.classList.contains('ox-theory')&&width>630)return;
  const w=img.naturalWidth,h=img.naturalHeight;
  if(w*h>12000000||width/w>.64)return;
  const surface=document.createElement('canvas');
  try{
   surface.width=w;surface.height=h;
   const ctx=surface.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(img,0,0);
   const rendered=lines(ctx,w,h,width);
   if(rendered){button.appendChild(rendered);img.hidden=true}
  }catch{img.hidden=false}
  finally{surface.width=surface.height=0}
 }
 let observer;
 function fit(root){
  observer?.disconnect();
  observer=typeof ResizeObserver==='function'?new ResizeObserver(entries=>{
   requestAnimationFrame(()=>{for(const item of entries)if(item.target.isConnected)layout(item.target)});
  }):null;
  root.querySelectorAll('.ox-concept').forEach(box=>box.addEventListener('toggle',()=>{if(box.open)box.querySelectorAll('.ox-paper').forEach(layout)}));
  root.querySelectorAll('.ox-paper').forEach(button=>{
   const img=button.querySelector('img');
   img.addEventListener('load',()=>layout(button),{once:true});
   observer?.observe(button);
   layout(button);
  });
 }
 window.TextbookReader={fit,clear(){observer?.disconnect();observer=null}};
})();
