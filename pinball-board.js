/* The award comes from the server. Only the initial conditions of the marble
   vary here. Every frame, bounce and landing follows the same physics model. */
(() => {
  'use strict';
  const W = 360, H = 350, LEFT = 18, RIGHT = 342, STEP = 36, FLOOR = 306;
  const BALL = 6.6, HZ = 180;
  const payouts = [1,2,3,5,10,5,3,2,1];
  const slots = payouts.map((_, i) => LEFT + STEP * (i + .5));
  const dividers = slots.slice(1).map(x => x - STEP / 2);
  const rows = Array.from({length:9}, (_,i) => {
    const y = 53 + i*25;
    const pegs = (i%2 ? slots : dividers).map(x => ({x,y,r:3.7}));
    if (!(i%2)) for (const x of [LEFT,RIGHT]) pegs.push({x, y, r:i===2||i===6 ? 11 : 5, bumper:true});
    return pegs;
  });
  // Constant gravity, normal restitution, tangential drag and light air drag.
  // Fixed substeps prevent tunnelling even on slow screens.
  function simulate(seed) {
    let x = 48 + (seed*113 % 2641)/10;
    let vx = (seed*137 % 341)-170, vy = 60 + seed*47 % 60, y = 24;
    const points = [x,y], hits = [];
    function collide(px,py,r,e) {
      const dx=x-px, dy=y-py, d2=dx*dx+dy*dy, limit=r+BALL;
      if (d2>=limit*limit) return;
      const distance=Math.sqrt(d2)||.0001, nx=dx/distance, ny=dy/distance;
      const impulse=vx*nx+vy*ny;
      x+=(limit-distance)*nx; y+=(limit-distance)*ny;
      if (impulse>=0) return;
      vx=.978*vx-(e+.978)*impulse*nx;
      vy=.978*vy-(e+.978)*impulse*ny;
      if (impulse< -45) hits.push({frame:points.length/2,x:px,y:py,r});
    }
    for (let f=0; f<HZ*3; f++) {
      vy=vy*.999+1210/HZ;
      vx*=.998;
      x+=vx/HZ; y+=vy/HZ;
      if (x<LEFT+BALL) { x=LEFT+BALL; vx=.78*Math.abs(vx); }
      if (x>RIGHT-BALL) { x=RIGHT-BALL; vx=-.78*Math.abs(vx); }
      if (y<16) { y=16; vy=Math.abs(vy)*.7; }
      const first=Math.max(0,Math.ceil((y-53-18)/25)), last=Math.min(8,Math.floor((y-53+18)/25));
      for(let i=first;i<=last;i++) for(const p of rows[i]) {
        if(Math.abs(x-p.x)<p.r+BALL) collide(p.x,p.y,p.r,p.bumper ? .88 : .62);
      }
      if (y>271) for (const dx of dividers) collide(dx,Math.max(y,281),1.9,.53);
      points.push(x,y);
      if(y>=FLOOR) return {slot:Math.floor((x-LEFT)/STEP),points,hits,frames:f+1};
    }
    return null;
  }
  // Launch library: 28 different starting conditions per pocket, selected by
  // running simulate(1..1400) and retaining drops with at least five impacts.
  // Store only seeds, never splines or keyframes. Generate trajectories on use.
  const seeds = [
    [924,916,110,445,1140,123,643,242,422,1300,780,1335,642,683,338,1114,846,874,28,481,1362,167,235,12,1242,1178,549,421],
    [1343,95,1000,264,177,637,997,618,1123,1005,542,1018,424,149,1220,386,1154,524,1056,1174,187,1206,1311,1172,847,709,1043,1006],
    [689,142,302,1324,965,1184,782,988,1158,696,453,50,361,1196,1041,183,178,344,934,809,71,31,504,265,947,619,505,1082],
    [712,1078,208,469,133,124,793,1087,310,889,364,486,476,1010,1312,385,1252,348,462,155,754,274,548,573,1219,459,1001,893],
    [900,91,378,553,56,865,16,498,744,1313,225,757,275,317,397,1366,1203,808,236,139,382,40,81,914,510,1143,206,337],
    [876,610,769,88,623,1384,944,1345,676,1083,515,1023,1019,1034,788,300,126,598,257,595,734,1102,603,1347,955,1209,243,104],
    [432,861,1334,455,1348,1386,894,466,1253,1075,159,664,835,238,1064,247,781,280,315,977,1049,1326,550,201,1286,943,63,932],
    [410,559,801,64,531,1040,1319,299,1282,522,973,631,1024,530,1135,710,1329,560,502,1069,347,899,1278,909,855,860,513,766],
    [666,20,272,811,1145,1177,925,741,1051,901,832,1258,673,787,699,1280,232,246,41,202,1045,87,1004,1260,1115,346,413,336]
  ];
  const ink={1:'#86cbff',2:'#5df1d8',3:'#c6a8ff',5:'#ff9daf',10:'#ffdb6d'};
  const mix=(a,b,t)=>a+(b-a)*t;
  function gradient(g,colors){
    colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));
    return g;
  }
  function vertical(c,y,h,...colors){return gradient(c.createLinearGradient(0,y,0,y+h),colors);}
  function rect(c,x,y,w,h,r,fill,stroke,width=1){
    c.beginPath();
    if(c.roundRect)c.roundRect(x,y,w,h,r);
    else {
      c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r);
      c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath();
    }
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function circle(c,x,y,r,fill,stroke,width=1){
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2);
    if(fill){c.fillStyle=fill;c.fill();}
    if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke();}
  }
  function line(c,x,y,xx,yy,color,width=1){
    c.strokeStyle=color; c.lineWidth=width; c.beginPath(); c.moveTo(x,y); c.lineTo(xx,yy); c.stroke();
  }
  function glow(c,x,y,r,color,alpha=1){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color); g.addColorStop(1,color+'00');
    c.save(); c.globalAlpha*=alpha; circle(c,x,y,r,g); c.restore();
  }
  function spark(c,x,y,r,color){
    c.save(); c.translate(x,y); c.fillStyle=color; c.beginPath();
    c.moveTo(0,-r);
    for(let j=0;j<4;j++){c.quadraticCurveTo(0,0,r,0);c.rotate(Math.PI/2);}
    c.fill(); c.restore();
  }
  function surface(w,h,paint){
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    const c=canvas.getContext('2d');
    c.scale(w/W,h/H); c.lineCap='round'; paint(c);
    return canvas;
  }
  function peg(c,{x,y,r,bumper}){
    if(bumper){
      glow(c,x,y,r+17,'#25fff0',.34);
      circle(c,x,y,r+2,'#091f37','#398693',1);
      circle(c,x,y,r,vertical(c,y-r,2*r,'#e4ffff','#3df2eb','#137285','#2cdfd7'));
      circle(c,x,y,r-2,'#123c52','#99faff',.7);
      if(r>8) {
        circle(c,x,y,r-4,vertical(c,y-6,12,'#84fffd','#12aeb6','#0c6672'));
        spark(c,x,y,4,'#e3ffff');
      }
      return;
    }
    circle(c,x,y+2,r+1.15,'#020b2099');
    circle(c,x,y,r+.8,'#163653','#699eb2',.55);
    circle(c,x,y,r,gradient(c.createRadialGradient(x-1.55,y-2,0,x,y,r),
      ['#ffffff','#c7edff','#85b8d9','#426d99','#1e416c','#a0d9ee']));
    circle(c,x-1,y-1.9,1.15,'#f9ffff');
  }
  function slotLabel(c,i,flash=0){
    const x=slots[i], value=payouts[i], color=ink[value];
    c.save(); c.translate(x,0);
    if(flash)glow(c,0,311,35,color,flash*.84);
    rect(c,-15.7,303.5,31.4,30,5,'#020c20');
    rect(c,-15.7,302,31.4,29.5,5,vertical(c,302,30,color,'#15233d',color),color,.55);
    rect(c,-14.4,303.35,28.8,26.7,4,vertical(c,303,27,'#0c1831','#1d3653','#0c2038'));
    rect(c,-14.4,303.35,28.8,26.7,4,vertical(c,303,27,color+'67',color+'10',color+'40'));
    if(value===10)rect(c,-14.3,303.3,28.6,26.9,4,vertical(c,303,27,'#fff6a1','#ffd255','#ffaa18'));
    if(flash)rect(c,-14.3,303.3,28.6,26.9,4,color);
    c.fillStyle=value===10||flash?'#37230c':color;
    c.font='900 18px Arial, sans-serif'; c.textAlign='center'; c.textBaseline='middle';
    c.fillText(value,0,317.8);
    c.restore();
  }
  function backdrop(c){
    // Brushed outer edge, inset glass, and a recessed metal launch rail.
    rect(c,.5,.5,359,349,19,vertical(c,0,H,'#6784ab','#366080','#0c1e38','#2c4669','#0a162a'),'#152941',1);
    rect(c,2.5,2.5,355,344,17,vertical(c,0,H,'#172c4a','#254469','#0e213e'),'#93b7db',.6);
    rect(c,7,6.5,346,335,14,'#071528','#3e6889',1);
    c.save();
    rect(c,10,9,340,329,12,vertical(c,9,329,'#0e1c3d','#163960','#095065','#102e50','#07142d'));
    c.clip();
    glow(c,180,156,235,'#144585',.77);
    glow(c,180,272,116,'#018c97',.23);
    // Fine contours etched into the felt.
    for(let side of [-1,1]){
      c.save(); c.translate(180,0); c.scale(side,1);
      for(let n=0;n<14;n++){
        c.beginPath(); c.moveTo(176,80+n*5.5);
        c.bezierCurveTo(94,135+n*3.6,191,243+n*4,25,285+n*4);
        c.strokeStyle='#77f5fd15'; c.lineWidth=.8; c.stroke();
      }
      for(let n=0;n<6;n++)line(c,45+n*8,0,178,122-n*8,'#9ddef819',.7);
      c.restore();
    }
    for(let i=0;i<122;i++)circle(c,20+i*137%320,15+i*61%266,.35+i%5*.09,'#83e5ff40');
    for(const [x,y,r] of [[92,56,4],[239,80,3],[64,157,3.5],[299,211,3],[232,228,4],[153,113,2.5]])spark(c,x,y,r,'#bdfdffac');
    for(const x of [LEFT,RIGHT]){
      const d=x===LEFT?1:-1;
      line(c,x-d*5,22,x-d*5,297,'#071a34',9);
      line(c,x-d*5,22,x-d*5,297,'#497798',4.5);
      line(c,x-d*5,22,x-d*5,297,'#152948',2.8);
      line(c,x,22,x,299,'#45cbd6',1.4);
      for(const y of [33,78,129,179,228,275]){
        line(c,x-d*5,y-10,x-d*5,y+10,'#1feaf080',3);
        line(c,x-d*5,y-9,x-d*5,y+9,'#a2fff8',1.3);
      }
    }
    rect(c,34,14,292,20,10,'#122b4b','#42648b',.8);
    rect(c,37,16,286,15,7.5,vertical(c,16,15,'#020b1f','#111d35'),'#061031',.8);
    for(let i=0;i<45;i++){
      const x=48+i*6;
      line(c,x,16.5,x,i%5===2?20:18,'#85e7ee80',.9);
    }
    for(let i=0;i<3;i++)for(let d of [1,-1]){
      const x=180+d*(19+i*7);
      line(c,x,21,x-3*d,24,'#6bece6',1.3);
      line(c,x-3*d,24,x,27,'#6bece6',1.3);
      circle(c,180+d*(128-i*8),24,1.7,i?'#5698b9':'#8bfffc');
    }
    for(const row of rows)for(const p of row)peg(c,p);
    for(let i=0;i<9;i++){
      const x=slots[i], value=payouts[i],color=ink[value];
      rect(c,x-16,273,32,36,2,vertical(c,273,36,color+'00',color+'13',color+'7b'));
      glow(c,x,300,24,color,.24);
      line(c,x-4,286,x,289,color,1.7);line(c,x,289,x+4,286,color,1.7);
      if(value===10){
        spark(c,x,273,7,'#ffe183');
        glow(c,x,273,16,'#ffce48',.33);
      }
      slotLabel(c,i);
    }
    for(const x of dividers){
      line(c,x,281,x,303,'#071f38',4.6);
      line(c,x,281,x,301,'#6c90af',2.8);
      line(c,x-.55,281,x-.55,299,'#bfe9f9',1.1);
      circle(c,x,281,1.7,'#dcfaff');
    }
    c.restore();
    for(const x of [8,352]) for(const y of [9,339]){
      circle(c,x,y,2.65,'#1c3552','#92a7c5',.7); line(c,x-1,y+1,x+1,y-1,'#9ab5cb',.7);
    }
  }
  function marble(c,x,y){
    circle(c,x+1,y+2,BALL+.85,'#01112888');
    glow(c,x,y,17,'#ffa92d',.8);
    circle(c,x,y,BALL,gradient(c.createRadialGradient(x-2.5,y-3.2,0,x,y,BALL),
      ['#ffffff','#fffbd8','#ffed73','#ffbd21','#e97c00','#b0530a','#ffd85c']),'#fff6ae',.8);
    circle(c,x-2.3,y-3,1.77,'white');
    circle(c,x+3.2,y+3.2,.9,'#ffe881');
  }
  function drawBall(c,path,time){
    const {points,hits,frames}=path;
    const f=time*frames, i=Math.min(frames-1,Math.floor(f)), t=f-i;
    const x=mix(points[i*2],points[i*2+2],t), y=mix(points[i*2+1],points[i*2+3],t);
    for(const h of hits){
      const age=(f-h.frame)/29;
      if(age<0)break;
      if(age>1)continue;
      c.save();c.globalAlpha=1-age;
      glow(c,h.x,h.y,18,'#77fdff',.8);
      circle(c,h.x,h.y,h.r+age*9,null,'#ceffff',1.2);
      spark(c,h.x,h.y,6,'#ffffff');
      c.restore();
    }
    c.save();
    for(let j=Math.max(0,i-24);j<i;j++){
      const strength=1-(i-j)/25;
      c.globalAlpha=strength*.65;
      line(c,points[j*2],points[j*2+1],points[j*2+2],points[j*2+3],'#ffcb48',strength*8);
    }
    c.restore();
    marble(c,x,y);
  }
  function landEffect(c,i,t){
    const x=slots[i], y=287-22*t, color=ink[payouts[i]];
    c.save();c.globalAlpha=Math.min(1,(1-t)*1.7);
    slotLabel(c,i,1-t);
    c.font='900 17px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
    const text='+'+payouts[i];
    c.lineWidth=3.5;c.strokeStyle='#0b2541';c.lineJoin='round';c.strokeText(text,x,y);
    c.fillStyle=color;c.fillText(text,x,y);
    spark(c,x-13,y-7,5*(1-t),color);spark(c,x+13,y-1,4*(1-t),'white');
    c.restore();
  }

  function create(canvas){
    const c=canvas.getContext('2d');
    let field, batch, raf=0, dead=false;
    const last=Array(9).fill(-1);
    function resize(){
      if(dead)return;
      const width=canvas.clientWidth || W;
      const scale=Math.min(4,width/W*Math.min(3,window.devicePixelRatio||1));
      const w=Math.max(1,Math.round(W*scale)), h=Math.max(1,Math.round(H*scale));
      if(field && w===canvas.width && h===canvas.height)return;
      canvas.width=w; canvas.height=h;
      c.setTransform(w/W,0,0,h/H,0,0); c.lineCap='round';
      field=surface(w,h,backdrop);
      if(!batch)idle();
    }
    function base(){
      c.clearRect(0,0,W,H);
      c.drawImage(field,0,0,W,H);
    }
    function idle(){
      base();marble(c,180,24);spark(c,175,19,4,'white');
    }
    function land(game,b){
      if(b.landed)return;
      b.landed=true;
      try{game.onLand?.(b.slot,b.index);}catch(error){console.error(error);}
    }
    function finish(){
      const game=batch;
      if(!game)return;
      batch=null;
      cancelAnimationFrame(raf);
      idle();
      for(const b of game.drops)land(game,b);
      game.resolve();
    }
    function tick(now){
      const game=batch;
      if(!game)return;
      const elapsed=Math.max(0,now-game.start);
      base();
      const flashes=Array(9).fill(-1);
      for(const b of game.drops){
        if(elapsed<b.start)break;
        if(elapsed<b.end)drawBall(c,b.path,(elapsed-b.start)/(b.end-b.start));
        else{
          land(game,b);
          if(batch!==game)return;
          flashes[b.slot]=Math.max(flashes[b.slot],b.end);
        }
      }
      flashes.forEach((timestamp,i)=>{
        if(timestamp>=0 && elapsed-timestamp<460)landEffect(c,i,(elapsed-timestamp)/460);
      });
      if(elapsed>=game.duration)finish();
      else raf=requestAnimationFrame(tick);
    }
    function play(requested,{onLand,reducedMotion=false}={}){
      if(dead)return Promise.resolve();
      finish();
      if(!requested.length)return Promise.resolve();
      const interval=requested.length>18 ? 195 : requested.length>6 ? 290 : 440;
      let duration=0;
      const drops=requested.map((slot,index)=>{
        if(!Number.isInteger(slot)||slot<0||slot>8)throw new RangeError('Invalid pinball slot');
        const start=index*interval, options=seeds[slot];
        let choice=Math.floor(Math.random()*options.length);
        if(last[slot]===choice)choice=(choice+1)%options.length;
        last[slot]=choice;
        const path=simulate(options[choice]);
        const end=start+Math.min(2360,Math.max(1650,path.frames*1000/HZ));
        duration=Math.max(duration,end+460);
        return {slot,index,start,end,path};
      });
      return new Promise(resolve=>{
        batch={drops,onLand,resolve,duration,start:performance.now()};
        if(reducedMotion)finish();
        else raf=requestAnimationFrame(tick);
      });
    }
    function destroy(){
      dead=true;
      observer?.disconnect();
      window.removeEventListener('resize',resize);
      cancelAnimationFrame(raf);
      batch?.resolve();
      batch=null;field=null;
    }
    const observer=window.ResizeObserver ? new ResizeObserver(resize) : null;
    resize();
    observer?.observe(canvas);
    window.addEventListener('resize',resize);
    return {play,finish,destroy};
  }
  window.PinballBoard={create};
})();
