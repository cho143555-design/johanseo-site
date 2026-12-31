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
    {x:106,y:126,r:19,label:'+10',color:'#3cc596',light:'#c9ffcb',dark:'#136b57'},
    {x:254,y:126,r:19,label:'×5',color:'#739bfa',light:'#d5faff',dark:'#36549e'},
    {x:180,y:182,r:20,label:'×10',color:'#ff6970',light:'#ffdbbe',dark:'#a32449'}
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
      // Every rebound animates. Only the first touch of each candy per ball
      // advances its gauge and takes a position in the server's awardAt list.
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
  const cocoa='#512e2a',cream='#fff6d8',berry='#ed4b45',fir='#16755d',honey='#ffc644';
  const ink={1:'#499fd0',2:'#3bae84',3:'#8975cf',5:'#ee555b',10:'#ffba28'};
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
  const vectors=new Map();
  function path(c,d,fill,stroke,width=1){
    if(!vectors.has(d))vectors.set(d,new Path2D(d));
    const p=vectors.get(d);
    if(fill){c.fillStyle=fill;c.fill(p);}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p);}
  }
  function oval(c,x,y,w,h,color,outline,width=1){
    c.beginPath();c.ellipse(x,y,w,h,0,0,PI*2);
    if(color){c.fillStyle=color;c.fill();}
    if(outline){c.strokeStyle=outline;c.lineWidth=width;c.stroke();}
  }
  function star(c,x,y,r,fill=honey,edge=cocoa,width=1){
    c.beginPath();
    for(let i=0;i<10;i++){
      const a=i*PI/5,d=r*(i%2?.56:1);
      c.lineTo(x+Math.sin(a)*d,y-Math.cos(a)*d);
    }
    c.closePath();c.fillStyle=fill;c.fill();
    if(edge){c.lineWidth=width;c.strokeStyle=edge;c.stroke();}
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
    c.scale(w/W,h/H); c.lineCap='round'; c.lineJoin='round'; paint(c);
    return canvas;
  }
  // The double candy canes follow the same quarter circle as each launch.
  function rail(c,d) {
    c.save();
    if(d<0){c.translate(W,0);c.scale(-1,1);}
    function tube(x,width,color){
      c.beginPath();c.moveTo(x,267);c.lineTo(x,76);
      c.arc(70,76,70-x,PI,1.5*PI);c.lineTo(84,6+x);
      c.strokeStyle=color;c.lineWidth=width;c.stroke();
    }
    tube(20,29,'#3762783e');
    tube(20,27,cocoa);tube(20,24,'#b97144');tube(20,20,'#10413c');tube(20,13,'#23665d');
    tube(20,9,'#297668');tube(15.2,.9,'#81bf9680');
    for(const x of [9.5,30.5]){
      tube(x,6,cocoa);tube(x,4.4,'#fff2d6');
      c.save();c.lineCap='butt';c.setLineDash([5,7]);tube(x,4.4,berry);c.restore();
      tube(x-.85,.8,'#ffffff94');
    }
    for(let i=0;i<3;i++)for(let j=0;j<3;j++){
      const y=100+i*54+j*7;
      c.beginPath();c.moveTo(16,y);c.lineTo(20,y-3);c.lineTo(24,y);
      c.lineWidth=2.2;c.strokeStyle=['#fff8c2','#ffd962','#79b68a'][j];c.stroke();
    }
    for(let k=0;k<5;k++){
      const a=k*.245+.21;
      circle(c,70-50*Math.cos(a),76-50*Math.sin(a),1.2,'#a3cf9a');
    }
    rect(c,72,13,14,26,3,'#b6263f',cocoa,1.4);
    rect(c,73,14,12,18,2,vertical(c,14,18,'#ff785b','#ec4644','#bf2c37'));
    rect(c,74,16,11,3,1,'#ff9780');
    for(const x of [71,83]){
      const t=x===71?0:2;
      rect(c,x,12-t,5,28+2*t,2,vertical(c,10,33,'#fff7b7','#fdd054','#de7e22','#ffcb59'),cocoa,1.3);
      line(c,x+1,15,x+4,15,cream,1.3);
    }
    for(let j=0;j<3;j++){
      const x=97+j*8;
      c.beginPath();c.moveTo(x,23);c.lineTo(x+3,26);c.lineTo(x,29);
      c.strokeStyle=['#54a6b5','#69bcc5','#99cfd4'][j];c.lineWidth=2;c.stroke();
    }
    rect(c,8,266,24,12,4,'#9c4632',cocoa,1.6);
    rect(c,8,265,24,6,2.5,honey,cocoa,1.2);
    line(c,10,267,27,267,cream,1.2);
    c.restore();
  }
  function spring(c,x,stretch){
    const y=249-17*stretch;
    for(let i=0;i<4;i++){
      const a=y+2+(264-y)*i/4,b=y+2+(264-y)*(i+1)/4;
      line(c,x-5,a,x+5,b,'#9d4b20',3.2);
      line(c,x+5,a,x-5,b,cocoa,3.9);
      line(c,x+5,a,x-5,b,'#ffbb39',2.6);
      line(c,x+5,a-.4,x-5,b-.4,cream,1);
    }
    rect(c,x-8,y-2,16,5,2,vertical(c,y-2,5,cream,honey,'#d16f24'),cocoa,1);
    if(stretch>.2)for(let i=-1;i<=1;i++){
      line(c,x+i*5,y-6,x+i*4,y-6-(25-Math.abs(i)*10)*stretch,cream,1.4);
    }
  }
  function kicker(c,{x,y,dx,dy,r}){
    c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx));
    const len=Math.hypot(dx,dy);
    rect(c,-r,2-r,len+2*r,2*r,r,'#48698362');
    rect(c,-r,-r,len+2*r,2*r,r,'#ffeed8',cocoa,1.7);
    c.save();c.clip();
    for(let x=0;x<len+6;x+=9)line(c,x-4,6,x+3,-6,berry,4.2);
    line(c,-4,r-1,len+4,r-1,'#9b382844',2);
    line(c,-4,2-r,len+4,2-r,'#ffffff8c',1.3);
    c.restore();
    for(const x of [0,len]){
      circle(c,x,0,r-1,'#f4a336',cocoa,1);
      circle(c,x,-.8,r-2,'#ffdb5e');
      circle(c,x-.9,-1.6,.9,'#fff');
    }
    c.restore();
  }
  // Separate, fixed sectors stay readable while the candy flexes on contact.
  // The first slice starts at noon. Only a completed set lights the whole rim.
  function gauge(c,r,count,full,pulse){
    const radius=r+3;
    circle(c,0,1.5,r+7.4,'#432d37');
    circle(c,0,0,r+7.4,'#203348','#512e2a',1.1);
    c.save();c.lineCap='butt';
    for(let i=0;i<6;i++){
      const lit=full||i<count;
      const a=i*PI/3-PI/2;
      function sector(rad,width,paint,pad){
        c.beginPath();c.arc(0,0,rad,a+pad,a+PI/3-pad);
        c.strokeStyle=paint;c.lineWidth=width;c.stroke();
      }
      sector(radius,6.4,lit?'#ee8319':'#4b637b',.05);
      sector(radius+.55,5.1,lit?'#ffda27':'#70869f',.055);
      sector(radius+2.25,1.1,lit?'#fff7aa':'#91a8b9',.07);
      if(lit){
        const angle=a+PI/6;
        const size=full?2.8+pulse:i===count-1?1.55+2.1*pulse:1.55;
        spark(c,(radius+.2)*Math.cos(angle),(radius+.2)*Math.sin(angle),size,'#fffde8');
      }
    }
    c.restore();
    if(full){
      circle(c,0,0,r+7.45,null,'#ffec61',1.7);
      circle(c,0,0,r+9+8*(1-pulse),null,'#fffbe5',1.5*pulse);
    }
  }
  function candy(c,j,hit,now,count,awardedAt){
    const {x,y,r,label,color,light,dark}=j;
    const t=hit?Math.max(0,now-hit.at)/500:2;
    const full=awardedAt!=null&&awardedAt===hit?.at&&t<.61;
    const pulse=Math.max(0,1-t/.61);
    c.save();c.translate(x,y);
    oval(c,0,r+6,r+2,5,'#366d864d');
    gauge(c,r,count,full,pulse);
    if(t<1){
      const delta=Math.sin(t*PI*5)*Math.exp(-3*t);
      const angle=Math.atan2(hit.ny,hit.nx);
      c.rotate(angle);c.scale(1-.14*delta,1+.055*delta);c.rotate(-angle);
    }
    // Snow-glazed hard candy, with the same radius as the collision surface.
    circle(c,0,0,r-.4,dark,'#203348',1.4);
    circle(c,0,-1,r-1.8,vertical(c,-r,2*r,light,color,color,dark,color));
    c.beginPath();c.arc(0,-.5,r-4,3.82,5.32);
    c.strokeStyle='#ffffffb8';c.lineWidth=2.6;c.stroke();
    c.beginPath();c.arc(0,-.5,r-3.7,1.09,2.03);
    c.strokeStyle=light+'b5';c.lineWidth=1.7;c.stroke();
    spark(c,-8,-10,3.5,'white');
    c.font='900 '+(label==='×5'?18:15.3)+'px Arial,sans-serif';
    c.textAlign='center';c.textBaseline='middle';
    c.strokeStyle=dark;c.lineWidth=3.3;c.strokeText(label,0,.5);
    c.fillStyle='#fffef4';c.fillText(label,0,.5);
    c.restore();
    if(t<1){
      c.save();c.globalAlpha=1-t;
      for(let n=0;n<8;n++){
        const a=n*PI/4+t*.22,d=r+7+(8+(n*13)%16)*Math.sqrt(t);
        const px=x+Math.cos(a)*d,py=y+Math.sin(a)*d+10*t*t;
        if(n%2===0)star(c,px,py,4.5*(1-t),honey,'#c4772d',.7);
        else circle(c,px,py,2.6*(1-t),'white',color,.9);
      }
      c.restore();
    }
  }
  function peg(c,{x,y,r}){
    oval(c,x+.6,y+3.6,5,2,'#447d9950');
    circle(c,x,y+.7,r+.5,'#83c7db','#38627a',1.2);
    oval(c,x-.4,y-.65,r-.1,r-.8,'#f9ffff');
    circle(c,x-1.5,y-1.8,.9,'#fff');
  }
  function slotLabel(c,i,flash=0){
    const x=slots[i], value=payouts[i], color=ink[value];
    c.save(); c.translate(x,0);
    if(flash)c.translate(0,-3*Math.sin(flash*PI));
    rect(c,-14.5,305,29,28,4,color,cocoa,1.7);
    rect(c,-13.6,310,27.2,4,0,'#7e30312b');
    line(c,-11.8,312,-11.8,325,'#ffffff60',1.2);
    rect(c,-13.6,323,27.2,9,3,'#762b302f');
    rect(c,-4,304,8,28,0,'#fff4c9ad');
    rect(c,-15.5,302,31,8,2.7,color,cocoa,1.5);
    rect(c,-4,302.6,8,6.8,0,cream);
    line(c,-13,304,13,304,'#ffffff8a',1.2);
    for(const x of [-10,10])spark(c,x,320,2.5,'#fff8ce8c');
    if(flash)rect(c,-14,303,28,28,4,'#ffef98');
    if(value===10){
      for(const sign of [-1,1]){
        c.save();c.scale(sign,1);
        path(c,'M0 302 Q6 292 10 296 Q15 302 0 302Z',berry,cocoa,1.2);
        line(c,4,300,8,298,'#ffae8b',1.5);
        c.restore();
      }
      circle(c,0,301,3.3,honey,cocoa,1);
    }
    c.textAlign='center'; c.textBaseline='middle';
    c.font='900 18px Arial,sans-serif';c.lineWidth=3;
    c.strokeStyle=cocoa;c.strokeText(value,0,320.5);
    c.fillStyle='#fffdf4';c.fillText(value,0,320.5);
    c.restore();
  }
  function snowflake(c,x,y,r){
    c.save();c.translate(x,y);c.scale(r/10,r/10);
    for(let i=0;i<6;i++){
      c.rotate(PI/3);
      path(c,'M0 0 L0 -10 M-3 -7 L0 -5 L3 -7',null,'#ffffffb8',1.2);
    }
    c.restore();
  }
  function pine(c,x,y,sign){
    c.save();c.translate(x,y);c.scale(sign,1);
    for(let i=0;i<3;i++){
      c.save();c.translate(i*5,-i*1.3);c.rotate(-.45+i*.57);
      path(c,'M0 0 Q2 -8 8 -6 L8 -9 Q12 -9 16 -7 L21 -8 Q19 -2 15 -2 L17 0 Q10 5 0 0Z',i===1?'#137e50':'#319358','#204436',1.1);
      path(c,'M3 0 L16 -6 M8 -3 L8 -5',null,'#8ed968',1);
      c.restore();
    }
    for(const [u,v] of [[5,-5],[9,-1],[3,1]]){
      circle(c,u,v,3.1,berry,cocoa,.9);circle(c,u-1,v-1,.84,'#ffe3b2');
    }
    c.restore();
  }
  function backdrop(c){
    // Varnished timber with a snowy lip over a frozen pond.
    rect(c,2,5,356,343,25,'#8b4230',cocoa,2.7);
    rect(c,2,3,356,339,24,vertical(c,3,339,'#ffdd85','#d78447','#b15a37','#edac5c'),cocoa,2);
    rect(c,5,5,350,334,21,null,'#ffda8e',1.5);
    for(let i=0;i<9;i++){
      const x=35+i*35;
      line(c,x,344,x+11+i%4*3,344,'#60262263',1.1);
      line(c,x+4,345,x+10+i%3*8,345,'#ffbd735f',.7);
    }
    rect(c,10,10,340,327,14,'#7e4533',cocoa,2);
    c.save();
    rect(c,12,10,336,325,13,vertical(c,10,325,'#7acadd','#b8e8f3','#d5f8fb','#a4dfef','#67bfdf'));
    c.clip();
    for(let n=-360;n<720;n+=37){
      line(c,n,0,n+324,324,'#fff4',.88);
      line(c,n,0,n-324,324,'#4198be1c',1.1);
    }
    // Fine skate marks, frosty reflections and prints beneath the snowballs.
    oval(c,164,145,135,126,null,'#ffffff55',1.1);
    oval(c,165,144,135,124,null,'#ffffff52',.8);
    oval(c,209,161,116,117,null,'#439cc023',1);
    for(let i=0;i<50;i++){
      const x=25+i*137%306,y=29+i*67%244;
      line(c,x,y,x+3+(i*17)%15,y,'#ffffff52',.8+i%3*.45);
    }
    for(const a of [[119,48,11],[241,48,11],[55,106,10],[305,106,10],[160,146,10],[200,146,10],[56,216,9],[304,216,9],[178,217,9]])snowflake(c,...a);
    for(const a of [[41,151,5],[319,151,5],[177,110,5],[121,199,4],[237,199,4],[152,31,4],[212,31,4],[94,81,4],[266,81,4]])spark(c,...a,'#fff');
    for(const d of [-1,1]){
      c.save();if(d<0){c.translate(W,0);c.scale(-1,1);}
      path(c,'M24 109 Q40 137 35 170 Q31 204 39 220 Q34 266 49 285 L30 279Z','#fff9');
      path(c,'M29 52 L78 38 Q51 41 43 76 L31 95Z','#27699028');
      c.restore();rail(c,d);
    }
    for(const k of kickers)kicker(c,k);
    for(const row of rows)for(const p of row)peg(c,p);
    rect(c,8,304,344,36,3,'#9a5339',cocoa,2);
    for(const x of dividers){
      line(c,x,281,x,303,cocoa,5.9);
      line(c,x,281,x,303,'#d5874d',3.8);
      line(c,x-.6,281,x-.6,301,'#ffd07b',1.1);
      oval(c,x,281,4,3.6,'#d4f2fd','#486273',1);
      oval(c,x,280,3.3,2.5,'white');
    }
    for(let i=0;i<9;i++){
      const x=slots[i];
      if(i===4)star(c,x,283,7,honey,'#994d2f',1.2);
      else{
        line(c,x-4,283,x,286,ink[payouts[i]],2.4);
        line(c,x,286,x+4,283,ink[payouts[i]],2.4);
      }
      slotLabel(c,i);
    }
    c.restore();
    for(const d of [-1,1]){
      c.save();if(d<0){c.translate(W,0);c.scale(-1,1);}
      // Frost hangs over the upper corners. A string of sweets joins the boughs.
      path(c,'M4 44 Q1 30 4 20 Q8 3 27 3 H184 V10 Q148 12 132 10 Q125 19 117 11 Q107 14 96 10 Q83 15 65 11 Q57 15 43 12 Q29 14 19 29 Q14 33 12 42 Q8 50 4 44Z','#d4e9f6','#3d5266',1.35);
      path(c,'M5 39 Q2 7 26 4 H184 V8 Q123 8 113 9 Q103 12 82 8 Q63 12 49 9 Q22 9 8 39 Z','#fffef8');
      path(c,'M112 9 Q144 36 178 11',null,'#2d6546',2);
      for(const [x,y,p] of [[124,18,berry],[138,22,'#fcc13c'],[153,22,'#229d7e'],[166,18,berry]]){
        circle(c,x,y,3,p,cocoa,.9);circle(c,x-1,y-.9,1,'#fff');
      }
      pine(c,14,18,1);
      pine(c,4,337,1);
      c.restore();
    }
    for(const d of [-1,1])pine(c,180,14,d);
    star(c,180,21,13,'#ffb634',cocoa,1.6);
    star(c,180,20,9,'#ffe96b',null);
    spark(c,177,18,4,'#fff');
  }
  function burst(c,id,t){
    const {x,y,color}=jellies[id],gold=id===2;
    const reach=gold?77:54,n=gold?23:13;
    c.save();c.translate(x,y);
    const f=1-(1-t)**3;
    c.globalAlpha=1-t;
    circle(c,0,0,18+f*reach,null,'#fff',2.8-2.5*f);
    for(let i=0;i<n;i++){
      const a=i*2*PI/n+t*.38,dx=Math.cos(a),dy=Math.sin(a);
      const d=18+reach*f*(.49+((i*17)%13)/20);
      const paint=[honey,color,fir,berry][i%4];
      const px=dx*d,py=dy*d+16*t*t;
      if(i%3===0)star(c,px,py,(6+i%4)*(1-t),honey,'#af5e17',1);
      else if(i%3===1)line(c,px,py,px+dx*6*(1-t),py+dy*6*(1-t),paint,3.2);
      else spark(c,px,py,7*(1-t),'#fff');
    }
    c.restore();
  }
  function prize(c,id,t){
    const {x,y,dark}=jellies[id],text=['공 +10개','이 공 ×5','이 공 ×10'][id];
    c.save();c.translate(x,y-41-Math.min(1,t*2)*8);
    c.globalAlpha=Math.min(1,t*12,(1-t)*5);
    const k=1+(id===2?.3:.18)*Math.sin(Math.min(1,t*3)*PI);
    c.scale(k,k);
    rect(c,-34,-10,68,22,10,'#eab252',cocoa,1.6);
    rect(c,-34,-12,68,21,10,'#fffadf',cocoa,1.4);
    c.fillStyle=dark;c.font='900 12px Pretendard, sans-serif';
    c.textAlign='center';c.textBaseline='middle';c.fillText(text,0,-1);
    c.restore();
  }
  function marble(c,x,y,boost=1){
    oval(c,x+.7,y+4,7,5,'#3d405459');
    const tones=boost===10?['#fff1b8','#ff7461','#bc2340']:boost===5?['#f9ffff','#77baff','#2b3593']:['#ffffb3','#ffbd13','#ee6c10'];
    circle(c,x,y,BALL,gradient(c.createRadialGradient(x-2.5,y-3.2,0,x,y,BALL),tones),cocoa,1.45);
    circle(c,x-2.2,y-2.8,1.9,'white');
    circle(c,x+3.2,y+2.8,1,'#fff3bc');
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
      circle(c,h.x,h.y,h.r+age*9,null,'#fff',1.6);
      star(c,h.x,h.y,6,honey,'#ba6620',.8);
      c.restore();
    }
    c.save();
    const tint=boost===10?jellies[2].color:boost===5?jellies[1].color:'#ffaf20';
    const trail=boost===10?40:boost===5?30:20;
    for(let j=Math.max(0,i-trail);j<i;j++){
      const strength=1-(i-j)/(trail+1);
      c.globalAlpha=strength*.59;
      line(c,points[j*2],points[j*2+1],points[j*2+2],points[j*2+3],tint,strength*(boost===10?12:8));
      if(boost>1&&j%4===0){
        const lx=points[j*2]+Math.sin(j)*9,ly=points[j*2+1]+Math.cos(j)*9;
        spark(c,lx,ly,strength*5,'#fff');
      }
    }
    c.restore();
    marble(c,x,y,boost);
    if(boost>1){
      if(boost===10){
        circle(c,x,y,11+Math.sin(f*.19),null,honey,1.4);
        star(c,x+Math.sin(f*.08)*10,y+Math.cos(f*.08)*10,4.5,honey,cocoa,.6);
      }
      circle(c,x,y,8.8,null,tint,1.85);
      const lx=Math.max(14,Math.min(346,x)),ly=y<37?y+18:y-18;
      rect(c,lx-12,ly-7,24,14,6,cream,cocoa,1.2);
      c.fillStyle=cocoa;c.textAlign='center';c.textBaseline='middle';
      c.font='bold 10px Arial,sans-serif';c.fillText('×'+boost,lx,ly+.6);
    }
  }
  function landEffect(c,i,t,boost){
    const x=slots[i], y=287-22*t;
    c.save();c.globalAlpha=Math.min(1,(1-t)*1.7);
    slotLabel(c,i,1-t);
    c.font='900 17px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
    const text='+'+(payouts[i]*boost);
    c.lineWidth=3.5;c.strokeStyle=cocoa;c.strokeText(text,x,y);
    c.fillStyle=boost>1?'#ffe767':'#fff';c.fillText(text,x,y);
    star(c,x-13,y-7,5*(1-t),honey,'#ad5721',.8);spark(c,x+13,y-1,4*(1-t),'white');
    c.restore();
  }

  function create(canvas){
    const c=canvas.getContext('2d');
    let field, batch, raf=0, dead=false;
    const counts=[0,0,0];
    function setState(state){
      if(dead||batch)return;
      counts.forEach((_,i)=>{
        const value=state?.hits?.[i];
        counts[i]=Number.isInteger(value)&&value>=0?value%6:0;
      });
      idle();
    }
    function resize(){
      if(dead)return;
      const width=canvas.clientWidth || W;
      const scale=Math.min(4,width/W*Math.min(3,window.devicePixelRatio||1));
      const w=Math.max(1,Math.round(W*scale)), h=Math.max(1,Math.round(H*scale));
      if(field && w===canvas.width && h===canvas.height)return;
      canvas.width=w; canvas.height=h;
      c.setTransform(w/W,0,0,h/H,0,0); c.lineCap='round'; c.lineJoin='round';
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
      for(let i=0;i<3;i++)candy(c,jellies[i],game?.touches[i],time,counts[i],game?.prizes[i]);
      if(!game){
        for(const x of [20,340]){marble(c,x,240);spark(c,x-4,236,4,'white');}
      }
    }
    function idle(){paint(null,0);}
    function advance(game,b,frame){
      const targets=b.path.jellyHits;
      while(b.next<targets.length&&targets[b.next].frame<=frame){
        const contact=b.next++,{id,frame:f}=targets[contact];
        const awarded=b.awardAt.includes(contact);
        counts[id]=awarded?0:(counts[id]+1)%6;
        if(awarded){
          game.prizes[id]=b.start+f*b.ms;
          if(id===1||id===2)b.activeBoost=Math.max(b.activeBoost,id===2?10:5);
        }
        try{game.onHit?.(id,b.index,awarded);}catch(error){console.error(error);}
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
      for(const b of game.drops)land(game,b);
      if(!dead&&!batch)idle();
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
        // Keep each candy's first credited contact in launch order even
        // when the next path is shorter than the current one.
        let start=Math.max(index*interval,previousStart+130);
        for(const {id,frame} of path.jellyHits){
          start=Math.max(start,lastHit[id]+35-frame*ms);
        }
        for(const {id,frame} of path.jellyHits)lastHit[id]=start+frame*ms;
        previousStart=start;
        const end=start+flight;
        const boost=[5,10].includes(event?.boost)?event.boost:1;
        duration=Math.max(duration,end+460);
        // Older saved plays only identify the first contact with each target.
        const awardAt=event?.awardAt??(event?.awards||[]).map(id=>path.jellyHits.findIndex(h=>h.id===id));
        return {slot,index,start,end,ms,path,boost,activeBoost:1,side:choice%2,awardAt,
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
    return {play,finish,destroy,setState};
  }
  window.PinballBoard={create,plans};
})();
