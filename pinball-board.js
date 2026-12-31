/* The server chooses a validated release and the payout. The spring, rails,
   pegs, soft targets and brass kickers are simulated in fixed physical steps. */
(() => {
  'use strict';
  const W=360,H=350,LEFT=18,RIGHT=342,STEP=36,FLOOR=306;
  const BALL=6.6,HZ=180,RAIL=33,PI=Math.PI;
  const payouts=[1,2,3,5,10,5,3,2,1];
  const slots=payouts.map((_,i)=>LEFT+STEP*(i+.5));
  const dividers=slots.slice(1).map(x=>x-STEP/2);
  const jellies=[
    {x:106,y:126,r:19,label:'+1',color:'#35f9bc',light:'#c5ffef',dark:'#087863'},
    {x:254,y:126,r:19,label:'×5',color:'#ba91ff',light:'#f2e7ff',dark:'#713bc9'},
    {x:180,y:182,r:20,label:'×10',color:'#ff80b4',light:'#ffe3eb',dark:'#c42066'}
  ];
  const kickers=[
    {x:50,y:185,dx:25,dy:20,r:5},
    {x:310,y:185,dx:-25,dy:20,r:5},
    {x:156,y:73,dx:24,dy:-14,r:4.5},
    {x:204,y:73,dx:-24,dy:-14,r:4.5}
  ];
  function lineT(k,x,y) {
    const t=((x-k.x)*k.dx+(y-k.y)*k.dy)/(k.dx*k.dx+k.dy*k.dy);
    return Math.max(0,Math.min(1,t));
  }
  const rows=Array.from({length:8},(_,i)=>{
    const y=70+i*27;
    return (i%2?slots:dividers).filter(x=>x>=45&&x<=315 &&
      jellies.every(j=>(j.x-x)**2+(j.y-y)**2>(j.r+18)**2) &&
      kickers.every(k=>{
        const t=lineT(k,x,y);
        return (x-k.x-t*k.dx)**2+(y-k.y-t*k.dy)**2>22**2;
      })).map(x=>({x,y,r:3.65}));
  });
  // Even and odd seeds launch from opposite springs. The guide rail bends
  // through 90 degrees before the marble leaves it under its own momentum.
  function simulate(seed) {
    const left=seed%2===0,side=left?1:-1,n=Math.floor(seed/2);
    let x=left?20:340,y=241;
    const points=[x,y],hits=[],jellyHits=[];
    const initial=820+n*73%400, exit=160+n*137%355;
    let speed=initial;
    for(let ds=0;ds<165;){
      speed-=1240/HZ;
      ds=Math.min(165,ds+speed/HZ);
      points.push(x,241-ds);
    }
    for(let t=0;t<PI/2;){
      const v=speed+(exit-speed)*t*2/PI;
      t=Math.min(PI/2,t+v/(50*HZ));
      points.push(x+side*50*(1-Math.cos(t)),76-50*Math.sin(t));
    }
    x+=side*50;y=26;
    let vx=side*exit,vy=(n*173%105)-45;
    function collide(px,py,r,e,jelly) {
      const dx=x-px,dy=y-py,d2=dx*dx+dy*dy,limit=r+BALL;
      if(d2>=limit*limit)return;
      const distance=Math.sqrt(d2)||.0001,nx=dx/distance,ny=dy/distance;
      const impulse=vx*nx+vy*ny;
      x+=(limit-distance)*nx; y+=(limit-distance)*ny;
      if(impulse>=0)return;
      const soft=jelly!=null;
      const kick=soft?Math.max(50,210+impulse):0;
      vx=.977*vx-(e+.977)*impulse*nx+kick*nx;
      vy=.977*vy-(e+.977)*impulse*ny+kick*ny;
      const frame=points.length/2;
      if(impulse< -45||soft)hits.push({frame,x:px,y:py,r,jelly,nx,ny,intensity:Math.min(1,-impulse/360)});
      if(soft&&!jellyHits.some(h=>h.id===jelly))jellyHits.push({id:jelly,frame});
    }
    for(let f=0;f<HZ*4;f++){
      vy=vy*.999+1240/HZ;
      vx*=.998;
      x+=vx/HZ;y+=vy/HZ;
      if(x<RAIL+BALL){x=RAIL+BALL;vx=.8*Math.abs(vx);}
      if(x>W-RAIL-BALL){x=W-RAIL-BALL;vx=-.8*Math.abs(vx);}
      if(y<18){y=18;vy=Math.abs(vy)*.7;}
      for(let i=0;i<jellies.length;i++){
        const j=jellies[i];collide(j.x,j.y,j.r,1.025,i);
      }
      for(const k of kickers){
        const t=lineT(k,x,y);
        collide(k.x+t*k.dx,k.y+t*k.dy,k.r,.91);
      }
      const first=Math.max(0,Math.ceil((y-70-12)/27)),last=Math.min(7,Math.floor((y-70+12)/27));
      for(let i=first;i<=last;i++)for(const p of rows[i]){
        if(Math.abs(x-p.x)<p.r+BALL)collide(p.x,p.y,p.r,.62);
      }
      if(y>271)for(const dx of dividers)collide(dx,Math.max(y,281),1.9,.53);
      // Quantize after contacts to limit drift on different math libraries.
      x=Math.round(x*1e5)/1e5;y=Math.round(y*1e5)/1e5;
      vx=Math.round(vx*1e5)/1e5;vy=Math.round(vy*1e5)/1e5;
      points.push(x,y);
      if(y>=FLOOR)return {slot:Math.floor((x-LEFT)/STEP),points,hits,jellyHits,frames:points.length/2-1};
    }
    return null;
  }
  // 32 release conditions per pocket. Even indices use the left spring,
  // odd indices use the right. The compact contact plan is shared with
  // the server so a client can never choose its own award.
  const seeds = [
    [14690,4707,9442,3715,8598,7009,10670,2027,556,2523,8294,14783,9074,8891,250,6857,13948,13047,5498,13721,9932,8699,10074,8503,4990,239,15504,4787,7192,14681,6050,15149],
    [16066,15501,13890,14125,15196,3869,3502,12885,10926,12333,6740,115,3634,8055,13050,15513,3338,2681,6094,13287,7752,12525,9132,14653,6430,12301,11136,2959,6518,7025,8284,11781],
    [10330,3105,15670,13699,6820,6543,14792,4033,14952,887,3098,10777,7922,12259,70,11157,10582,2643,90,5313,7844,15797,13906,12579,5902,11887,78,11471,6610,9873,5810,16565],
    [1666,4567,16234,8941,5512,13713,5770,15569,2284,1387,10476,13951,3536,10475,13850,991,2086,1293,6884,1893,1324,8155,14560,4717,314,861,6440,10947,12630,4677,12228,8837],
    [7484,7677,12010,12801,1924,9119,11940,3395,11414,2555,9270,11847,10604,9347,2434,8715,358,11181,14790,11585,4052,5855,16294,4797,13904,2041,11542,6785,9016,3755,12800,2765],
    [10714,15031,15908,8243,16296,12983,10416,1423,1316,5581,15892,8899,3756,7233,4934,2691,16226,1831,2016,3805,4158,13693,5044,11633,16202,16301,7090,315,9188,11463,11498,14035],
    [4514,6645,15936,761,4316,6561,13148,15801,12340,891,9916,4721,6278,1851,7832,9451,980,11593,16198,14989,15176,11811,15890,5149,14098,6591,6350,13775,2096,12875,11410,13421],
    [2006,10657,14372,13231,3374,4729,13286,9199,7800,11325,5934,535,1934,11039,7502,1857,7750,3635,9454,4951,10968,3861,14234,10927,14680,7813,3398,13613,8240,3503,5898,4231],
    [7164,4905,11834,12915,15598,7861,688,16335,12622,11299,4786,2131,5752,8651,8698,11343,14782,11957,7634,3873,15986,1425,13072,7315,10524,1213,12592,8589,8502,8599,3714,10675]
  ];
  const plans=[[[],[1,2,0],[2],[],[],[0],[],[0],[0],[1],[2],[0],[],[],[0],[0],[0],[],[],[2],[],[2],[],[1,0],[0],[0],[0,2],[],[0],[2],[0],[0]],[[0,2],[0,2],[0],[],[],[1,2],[0],[1,2],[],[1],[],[1],[],[1,2],[0],[1,2],[0],[1,2],[],[],[],[2,0],[],[0],[0],[0],[0,2],[1,2],[0],[2],[0],[1,2]],[[],[2],[],[],[0],[1],[],[1],[0],[1,2],[],[2],[0],[2],[0],[1],[0,2],[],[2],[],[0],[1,2],[],[1],[],[1,2],[0],[2],[],[1,2],[0,2],[2]],[[],[1,2,0],[0,2],[1,2,0],[0],[1],[0],[0],[],[1],[0],[2],[0],[1,2],[0],[1,2,0],[],[2],[0],[2],[0,2],[1,2],[2,1],[0],[],[2],[0,2],[2],[0,2],[2],[0],[]],[[0,2],[2],[1],[1],[],[1],[],[],[1,2],[1],[2,0],[1,2],[0],[],[],[1],[0],[0],[],[],[],[1,2,0],[0],[0],[],[1,2],[0,2],[1,2],[],[2,0],[0],[1]],[[0,2,1],[1],[0,2],[0,2,1],[0],[],[0,2],[1,2],[2],[1,2],[0,2,1],[],[0,2],[1,2],[0,2],[2],[2],[1],[0,2,1],[1,2],[2],[1],[0,2],[1],[2],[0],[0],[],[],[],[0,2],[]],[[0,1,2],[1,2],[1],[],[2],[],[0,2,1],[],[0],[],[],[1],[1],[0,2],[2],[1],[2,1],[],[0,2],[1],[2],[],[2,1],[1],[2],[1,2],[2,1],[],[0],[2],[],[]],[[0,1,2],[],[2],[1,2],[0,2],[1],[],[1,2],[0,2],[1,2],[0,2],[1],[],[],[2,0],[],[1],[],[0,2],[1],[],[1],[0,2],[],[2],[1],[],[],[2],[1],[0,2],[]],[[1],[],[0],[1],[0,2],[1],[0,2],[],[],[1],[],[1],[0],[1,2],[2],[],[1],[1],[0,1],[1],[0,2],[],[1],[1],[0,2,1],[1],[0,2],[1],[0,1],[],[],[1]]];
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
  function rail(c,d) {
    c.save();
    if(d<0){c.translate(W,0);c.scale(-1,1);}
    // The visible rails and launch paths share one centreline.
    function tube(width,paint){
      c.beginPath();c.moveTo(20,267);c.lineTo(20,76);
      c.arc(70,76,50,PI,1.5*PI);
      c.lineTo(90,26);c.strokeStyle=paint;c.lineWidth=width;c.stroke();
    }
    tube(26,'#040e21');tube(24,'#588cb0');tube(21,'#172d4b');
    tube(18,'#04162a');tube(16,'#083650');tube(12,'#072744');
    tube(8,'#0a1c3b');
    for(const x of [10,30]) {
      const r=70-x;
      c.beginPath();c.moveTo(x,262);c.lineTo(x,76);
      c.arc(70,76,r,PI,1.5*PI);
      c.lineTo(89,76-r); c.lineWidth=1.35;c.strokeStyle='#75e7f6';c.stroke();
    }
    for(let i=0;i<3;i++){
      const y=103+54*i;
      for(let j=0;j<3;j++){
        const yy=y+j*7;
        c.strokeStyle=['#b6fcff','#60d8ed','#309fc5'][j];c.lineWidth=1.9;
        c.beginPath();c.moveTo(16,yy);c.lineTo(20,yy-3);c.lineTo(24,yy);c.stroke();
      }
    }
    for(let k=0;k<5;k++){
      const a=k*.245+.21;
      line(c,70-53*Math.cos(a),76-53*Math.sin(a),70-47*Math.cos(a),76-47*Math.sin(a),'#7deffe80',1.5);
    }
    // Flared, chrome-trimmed exit.
    for(let j=0;j<3;j++){
      const x=73+6*j;
      rect(c,x,13-j,4,26+j*2,2,vertical(c,13,26,'#a5e1ff','#446393','#121e3b','#4380a8','#c0fbff'),'#05182e',.65);
    }
    for(let j=0;j<3;j++){
      const x=100+j*8;
      line(c,x-3,22,x+1,26,'#4ee4f2',1.6);
      line(c,x-3,30,x+1,26,'#4ee4f2',1.6);
    }
    rect(c,10,230,20,49,9,vertical(c,230,49,'#203954','#213955','#11273b','#40608a'),'#74b6dc',1.2);
    rect(c,12,232,16,40,8,'#061630');
    rect(c,10.7,270,18.6,8,4,vertical(c,270,8,'#f8dc9a','#d5862d','#8a3c0f','#fbd590'));
    c.restore();
  }
  function spring(c,x,stretch) {
    const y=249-17*stretch;
    for(let i=0;i<5;i++){
      const a=y+3+(267-y-3)*i/5,b=y+3+(267-y-3)*(i+1)/5;
      line(c,x-5,a,x+5,b,'#284e72',2.6);
      line(c,x+5,a,x-5,b,'#6ca4cf',2.7);
      line(c,x+5,a-.4,x-5,b-.4,'#eaffff',.95);
    }
    rect(c,x-7,y-2,14,5,2,vertical(c,y-2,5,'#fffcdf','#ffcb62','#a95514'));
    if(stretch>.2){
      glow(c,x,y-8,19,'#ffb325',stretch);
      for(let s=-1;s<=1;s++)line(c,x+s*5,y-6,x+s*4,y-6-(25-Math.abs(s)*10)*stretch,'#fff1a8',1.4);
    }
  }
  function kicker(c,k) {
    const {x,y,dx,dy,r}=k;
    for(const [width,color,off] of [[r*2+4,'#041636',1.5],[r*2+2,'#77dfe9',0],
       [r*2,'#243e5c',0],[r*2-3,'#15a5c2',0],[r*2-5,'#83edff',-1]]){
      line(c,x,y+off,x+dx,y+dy+off,color,width);
    }
    for(let i=0;i<=1;i++){
      const px=x+dx*i,py=y+dy*i;
      circle(c,px,py,r-.45,'#142f4d','#abe4ec',.7);
      circle(c,px,py,1.9,'#efffff');
    }
  }
  function jelly(c,j,hit,now){
    const {x,y,r,label,color,light,dark}=j;
    const age=hit ? Math.max(0,now-hit.at) : 1000;
    const t=age/500,delta=t<1?Math.sin(t*PI*5)*Math.exp(-3*t):0;
    c.save();c.translate(x,y);
    if(t<1){
      c.translate(-hit.nx*delta*4,-hit.ny*delta*4);
      const angle=Math.atan2(hit.ny,hit.nx);
      c.rotate(angle);c.scale(1-.28*delta,1+.24*delta);c.rotate(-angle);
    }
    glow(c,0,0,r+16,color,.42);
    circle(c,0,2.8,r+1.6,'#020b2da0');
    circle(c,0,0,r+1,gradient(c.createRadialGradient(-6,-8,0,0,0,r+1),
      [light,color,color,dark,dark,color]),light,1);
    circle(c,0,-2,r-2,vertical(c,-r,r*2,light,color,dark,dark,color));
    c.save();c.globalAlpha=.55;circle(c,-5,-r*.62,3,'#fff');c.restore();
    c.beginPath();c.arc(0,-1,r-4,3.82,5.35);c.lineWidth=2.6;c.strokeStyle='#ffffffaf';c.stroke();
    c.beginPath();c.arc(0,0,r-3,1.1,1.98);c.lineWidth=2;c.strokeStyle=light;c.stroke();
    c.font='900 '+(label==='×10'?15:17)+'px Arial,sans-serif';
    c.textAlign='center';c.textBaseline='middle';
    c.strokeStyle=dark;c.lineWidth=2.7;c.lineJoin='round';c.strokeText(label,0,.75);
    c.fillStyle='white';c.fillText(label,0,.75);
    c.restore();
    if(t<1){
      c.save();c.globalAlpha=1-t;
      circle(c,x,y,r+15*t,null,light,1.4);
      for(let n=0;n<9;n++){
        const a=n*2*PI/9+t*.22,d=r+(9+(n*13)%21)*Math.sqrt(t);
        const px=x+Math.cos(a)*d,py=y+Math.sin(a)*d+10*t*t;
        if(n%2===0)spark(c,px,py,4.2*(1-t),light);
        else circle(c,px,py,2.3*(1-t),color);
      }
      c.restore();
    }
  }
  function burst(c,id,t){
    const {x,y,color,light}=jellies[id],gold=id===2;
    const reach=gold?82:58,n=gold?28:14;
    c.save();c.translate(x,y);
    const f=1-(1-t)**3;
    c.globalAlpha=(1-t)**1.25;
    glow(c,0,0,reach*(.8+.45*f),color,.85);
    circle(c,0,0,18+f*reach,null,light,2.8-2.5*f);
    if(gold)circle(c,0,0,22+f*reach*.72,null,'#ffe78c',1.5);
    for(let i=0;i<n;i++){
      const a=i*2*PI/n+t*.38,dx=Math.cos(a),dy=Math.sin(a);
      const d=18+reach*f*(.49+((i*17)%13)/20),ext=9+8*(i%2);
      const paint=gold&&i%3===0?'#ffdf70':i%2===0?'#fff':color;
      const px=dx*d,py=dy*d+16*t*t;
      if(i%3===0)spark(c,px,py,(6+i%4)*(1-t),paint);
      else line(c,px,py,px+dx*ext*(1-t),py+dy*ext*(1-t),paint,1.5+1.2*(i%2));
    }
    c.restore();
  }
  function prize(c,id,t){
    const {x,y,color}=jellies[id],text=['한 번 더!','이 공 ×5','이 공 ×10'][id];
    c.save();c.translate(x,y-27-Math.min(1,t*2)*12);
    c.globalAlpha=Math.min(1,t*12,(1-t)*5);
    const k=1+(id===2?.3:.18)*Math.sin(Math.min(1,t*3)*PI);
    c.scale(k,k);glow(c,0,0,48,color,.78);
    rect(c,-33,-11,66,22,10,'#051d36',color,1.4);
    c.fillStyle=color;c.font='bold 12px Pretendard, sans-serif';
    c.textAlign='center';c.textBaseline='middle';c.fillText(text,0,.5);
    c.restore();
  }
  function peg(c,{x,y,r}){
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
    for(const d of [-1,1])rail(c,d);
    for(const k of kickers)kicker(c,k);
    // Central illuminated crest on the upper rail.
    for(const sign of [-1,1]){
      for(let n=0;n<3;n++) {
        const x=180+sign*(19+n*7);
        line(c,x-3,26,x+3,26,'#69defa',n===0?2:1);
      }
      circle(c,180+sign*48,26,1.35,'#5ee2ed');
    }
    glow(c,180,26,25,'#67f6fc',.46);
    spark(c,180,26,10,'#a0fff7');
    spark(c,180,26,6,'#fff');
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
  function drawBall(c,path,time,boost){
    const {points,hits,frames}=path;
    const f=time*frames, i=Math.min(frames-1,Math.floor(f)), t=f-i;
    const x=mix(points[i*2],points[i*2+2],t), y=mix(points[i*2+1],points[i*2+3],t);
    for(const h of hits){
      const age=(f-h.frame)/29;
      if(age<0)break;
      if(age>1||h.jelly!=null)continue;
      c.save();c.globalAlpha=1-age;
      glow(c,h.x,h.y,18,'#77fdff',.8);
      circle(c,h.x,h.y,h.r+age*9,null,'#ceffff',1.2);
      spark(c,h.x,h.y,6,'#ffffff');
      c.restore();
    }
    c.save();
    const tint=boost===10?jellies[2].color:boost===5?jellies[1].color:'#ffcb48';
    const trail=boost===10?44:boost===5?33:24;
    for(let j=Math.max(0,i-trail);j<i;j++){
      const strength=1-(i-j)/(trail+1);
      c.globalAlpha=strength*.65;
      line(c,points[j*2],points[j*2+1],points[j*2+2],points[j*2+3],tint,strength*(boost===10?14:9));
      if(boost>1&&j%4===0){
        const lx=points[j*2]+Math.sin(j)*9,ly=points[j*2+1]+Math.cos(j)*9;
        spark(c,lx,ly,strength*5,boost===10?'#fff0af':'#fff');
      }
    }
    c.restore();
    marble(c,x,y);
    if(boost>1){
      glow(c,x,y,boost===10?34:24,tint,.68);
      if(boost===10){
        circle(c,x,y,11+Math.sin(f*.19),null,'#ffe27e',1.2);
        spark(c,x+Math.sin(f*.08)*10,y+Math.cos(f*.08)*10,5,'#fff');
      }
      spark(c,x-2.5,y-3,3.8,'#fff');
      circle(c,x,y,8.8,null,tint,1.85);
      const lx=Math.max(14,Math.min(346,x)),ly=y<37?y+18:y-18;
      rect(c,lx-12,ly-7,24,14,6,'#100e34',tint,1);
      c.fillStyle='white';c.textAlign='center';c.textBaseline='middle';
      c.font='bold 10px Arial,sans-serif';c.fillText('×'+boost,lx,ly+.6);
    }
  }
  function landEffect(c,i,t,boost){
    const x=slots[i], y=287-22*t, color=boost===10?jellies[2].color:boost===5?jellies[1].color:ink[payouts[i]];
    c.save();c.globalAlpha=Math.min(1,(1-t)*1.7);
    slotLabel(c,i,1-t);
    c.font='900 17px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
    const text='+'+(payouts[i]*boost);
    c.lineWidth=3.5;c.strokeStyle='#0b2541';c.lineJoin='round';c.strokeText(text,x,y);
    c.fillStyle=color;c.fillText(text,x,y);
    spark(c,x-13,y-7,5*(1-t),color);spark(c,x+13,y-1,4*(1-t),'white');
    c.restore();
  }

  function create(canvas){
    const c=canvas.getContext('2d');
    let field, batch, raf=0, dead=false;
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
    function paint(game,time){
      base();
      for(let i=0;i<2;i++){
        const t=(time-(game?.fired[i]??-500))/175;
        spring(c,i?340:20,t>=0&&t<1?Math.sin(t*PI)*(1-t)*1.6:0);
      }
      for(let i=0;i<3;i++)jelly(c,jellies[i],game?.touches[i],time);
      if(!game){
        for(const x of [20,340]){marble(c,x,240);spark(c,x-4,236,4,'white');}
      }
    }
    function idle(){paint(null,0);}
    function advance(game,b,frame){
      const targets=b.path.jellyHits;
      while(b.next<targets.length&&targets[b.next].frame<=frame){
        const {id,frame:f}=targets[b.next++];
        if(b.awards.includes(id)){
          game.prizes[id]=b.start+f*b.ms;
          if(id===1||id===2)b.activeBoost=Math.max(b.activeBoost,id===2?10:5);
        }
        try{game.onHit?.(id,b.index);}catch(error){console.error(error);}
      }
    }
    function land(game,b){
      if(b.landed)return;
      advance(game,b,Infinity);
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
      const flashes=Array(9).fill(null);
      for(const b of game.drops){
        if(elapsed<b.start)break;
        game.fired[b.side]=b.start;
        if(elapsed>=b.end){
          land(game,b);
          if(batch!==game)return;
          if(!flashes[b.slot]||b.end>flashes[b.slot].end)flashes[b.slot]=b;
          continue;
        }
        const frame=(elapsed-b.start)/b.ms;
        if(!b.launched){
          b.launched=true;
          if(elapsed-b.start<105){
            try{game.onLaunch?.(b.index,b.side);}catch(error){console.error(error);}
            if(batch!==game)return;
          }
        }
        advance(game,b,frame);
        if(batch!==game)return;
        const list=b.path.hits;
        while(b.impact<list.length&&list[b.impact].frame<=frame){
          const h=list[b.impact++];
          if(h.jelly!=null)game.touches[h.jelly]={at:b.start+h.frame*b.ms,nx:h.nx,ny:h.ny};
          else if(h.r>2&&(frame-h.frame)*b.ms<88&&elapsed-b.lastBounce>58){
            b.lastBounce=elapsed;
            try{game.onBounce?.(b.index,h.intensity);}catch(error){console.error(error);}
            if(batch!==game)return;
          }
        }
      }
      paint(game,elapsed);
      game.prizes.forEach((at,id)=>{
        if(at!=null&&elapsed-at<620)burst(c,id,(elapsed-at)/620);
      });
      for(const b of game.drops){
        if(elapsed<b.start)break;
        if(!b.landed)drawBall(c,b.path,(elapsed-b.start)/(b.end-b.start),b.activeBoost);
      }
      flashes.forEach((b,i)=>{
        if(b&&elapsed-b.end<460)landEffect(c,i,(elapsed-b.end)/460,b.boost);
      });
      game.prizes.forEach((at,id)=>{
        if(at!=null&&elapsed-at<790)prize(c,id,(elapsed-at)/790);
      });
      if(elapsed>=game.duration)finish();
      else raf=requestAnimationFrame(tick);
    }
    let side=0;
    function play(requested,{events,onHit,onLand,onLaunch,onBounce,reducedMotion=false}={}){
      if(dead)return Promise.resolve();
      finish();
      if(!requested.length)return Promise.resolve();
      const interval=requested.length>18?205:requested.length>6?325:495;
      let duration=0,previousStart=-Infinity;
      const lastHit=jellies.map(()=>-Infinity);
      const drops=requested.map((slot,index)=>{
        if(!Number.isInteger(slot)||slot<0||slot>8)throw new RangeError('Invalid pinball slot');
        const event=events?.[index],options=seeds[slot];
        const choice=event?.path??(2*Math.floor(Math.random()*options.length/2)+side);
        if(!Number.isInteger(choice)||choice<0||choice>=options.length)throw new RangeError('Invalid pinball path');
        side=1-choice%2;
        const path=simulate(options[choice]);
        const flight=Math.min(2750,Math.max(1820,path.frames*1000/HZ));
        const ms=flight/path.frames;
        // The server credits each jelly in launch order. A short path must
        // not overtake an earlier, longer path to that same target.
        let start=Math.max(index*interval,previousStart+130);
        for(const {id,frame} of path.jellyHits){
          start=Math.max(start,lastHit[id]+35-frame*ms);
        }
        for(const {id,frame} of path.jellyHits)lastHit[id]=start+frame*ms;
        previousStart=start;
        const end=start+flight;
        const boost=[5,10].includes(event?.boost)?event.boost:1;
        duration=Math.max(duration,end+460);
        return {slot,index,start,end,ms,path,boost,activeBoost:1,side:choice%2,awards:event?.awards||[],
          impact:0,next:0,landed:false,launched:false,lastBounce:-Infinity};
      });
      return new Promise(resolve=>{
        batch={drops,onLand,onHit,onLaunch,onBounce,resolve,duration,fired:[],touches:[],prizes:[],start:performance.now()};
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
  window.PinballBoard={create,plans};
})();
