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
  // Deform only the artwork. The inward normal from the last collision
  // defines a local dimple with rounded shoulders, then a damped overshoot.
  function mochi(c,hit,age){
    const nx=hit?.nx||0,ny=hit?.ny||0;
    const time=Math.max(0,age-34);
    const pressure=age<34?.88+.12*Math.sin(age*PI/68):age<720?
      Math.cos(time*PI/154)*Math.exp(-((time/244)**1.35)):0;
    function offset(dx,dy){
      const dot=dx*nx+dy*ny;
      const face=Math.max(0,dot)**2;
      return pressure*(12*face*(1-face)-8.3*face**5+1.3*Math.min(0,dot)**2);
    }
    // The gauge, rim, icing and highlights all sample the same soft surface.
    function arc(r,y,a,b){
      c.beginPath();
      if(!pressure){c.arc(0,y,r,a,b);return;}
      const n=Math.ceil((b-a)*16);
      for(let k=0;k<=n;k++){
        const angle=a+(b-a)*k/n,dx=Math.cos(angle),dy=Math.sin(angle);
        const radius=r+offset(dx,dy);
        c.lineTo(radius*dx,y+radius*dy);
      }
    }
    function disc(r,y,fill,edge,width){
      arc(r,y,0,2*PI);
      c.closePath();
      if(fill){c.fillStyle=fill;c.fill();}
      if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke();}
    }
    return {pressure,nx,ny,offset,arc,disc};
  }
  function gauge(c,r,count,full,pulse,shape){
    const radius=r+3;
    shape.disc(r+7.4,1.5,'#432d37');
    shape.disc(r+7.4,0,'#203348','#512e2a',1.1);
    c.save();c.lineCap='butt';
    for(let i=0;i<6;i++){
      const lit=full||i<count;
      const a=i*PI/3-PI/2;
      function sector(rad,width,paint,pad){
        shape.arc(rad,0,a+pad,a+PI/3-pad);
        c.strokeStyle=paint;c.lineWidth=width;c.stroke();
      }
      sector(radius,6.4,lit?'#ee8319':'#4b637b',.05);
      sector(radius+.55,5.1,lit?'#ffda27':'#70869f',.055);
      sector(radius+2.25,1.1,lit?'#fff7aa':'#91a8b9',.07);
      if(lit){
        const angle=a+PI/6,dx=Math.cos(angle),dy=Math.sin(angle);
        const size=full?2.8+pulse:i===count-1?1.55+2.1*pulse:1.55;
        const d=radius+.2+shape.offset(dx,dy);
        spark(c,d*dx,d*dy,size,'#fffde8');
      }
    }
    c.restore();
    if(full){
      shape.disc(r+7.45,0,null,'#ffec61',1.7);
      shape.disc(r+9+8*(1-pulse),0,null,'#fffbe5',1.5*pulse);
    }
  }
  function candy(c,j,hit,now,count,awardedAt){
    const {x,y,r,label,color,light,dark}=j;
    const age=hit?Math.max(0,now-hit.at):Infinity;
    const shape=mochi(c,hit,age);
    const {pressure,nx,ny}=shape;
    // A repeated physical rebound must not cut the award flash short.
    const full=count===0&&awardedAt!=null&&now-awardedAt<305;
    const pulse=full?1-(now-awardedAt)/305:Math.max(0,1-age/305);
    c.save();c.translate(x,y);
    oval(c,-nx*pressure*2,r+6-ny*pressure*2,r+2+pressure*2,5,'#366d864d');
    gauge(c,r,count,full,pulse,shape);
    shape.disc(r-.4,0,dark,'#203348',1.4);
    shape.disc(r-1.8,-1,vertical(c,-r,2*r,light,color,color,dark,color));
    shape.arc(r-4,-.5,3.82,5.32);
    c.strokeStyle='#ffffffb8';c.lineWidth=2.6;c.stroke();
    shape.arc(r-3.7,-.5,1.09,2.03);
    c.strokeStyle=light+'b5';c.lineWidth=1.7;c.stroke();
    if(age<140){
      const a=Math.atan2(ny,nx);
      shape.arc(r+5.8,0,a-.39,a+.39);
      c.save();c.globalAlpha=1-age/140;c.strokeStyle='white';c.lineWidth=2.4;c.stroke();c.restore();
    }
    const shine=13+shape.offset(-.6,-.8);
    spark(c,-.6*shine,-.8*shine,3.5,'white');
    // Compress the printed label just enough to keep it inside the dimple.
    c.translate(-nx*3.5*pressure,-ny*2.25*pressure);
    c.scale(1-.16*nx*nx*pressure,1-.12*ny*ny*pressure);
    c.font='900 '+(label==='×5'?18:15.3)+'px Arial,sans-serif';
    c.textAlign='center';c.textBaseline='middle';
    c.strokeStyle=dark;c.lineWidth=3.3;c.strokeText(label,0,.5);
    c.fillStyle='#fffef4';c.fillText(label,0,.5);
    c.restore();
    if(age<350&&!full){
      const t=age/350,a=Math.atan2(ny,nx);
      c.save();c.globalAlpha=1-t;
      for(let n=-1;n<=1;n++){
        const d=r+8+12*Math.sqrt(t),angle=a+n*.51;
        const px=x+Math.cos(angle)*d,py=y+Math.sin(angle)*d+7*t*t;
        if(n===0)spark(c,px,py,5*(1-t),'white');
        else{
          circle(c,px,py,2.7*(1-t),light,dark,.6);
          circle(c,px-.65,py-.65,.9*(1-t),'white');
        }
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
  // Rewards share a bright sugar highlight, but each has its own silhouette,
  // trail and confetti so the effect also reads without a numeric tag.
  const sweets=[
    {rim:'#065547',body:'#0db986',trim:'#7dffb9',shine:'#eeffb9',tail:'#10c78b'},
    {rim:'#18327c',body:'#355ae7',trim:'#4ee5ff',shine:'#eaffff',tail:'#487fff'},
    {rim:'#8d2829',body:'#ed2441',trim:'#ffac14',shine:'#fff794',tail:'#ff4935'}
  ];
  function glint(c,x,y,size,p){
    spark(c,x,y,size,p.trim);
    spark(c,x,y,size*.63,'white');
  }
  function chip(c,x,y,r,id,angle){
    const p=sweets[id];
    c.save();c.translate(x,y);c.rotate(angle);
    if(id===0){
      circle(c,0,0,r*.7,p.body,p.rim,.8);
      circle(c,-r*.18,-r*.23,r*.26,'#fffeda');
    }else if(id===1){
      oval(c,0,0,.79*r,.93*r,p.trim,p.body,.95);
      oval(c,0,.25*r,.6*r,.47*r,'#69b6ff');
      oval(c,-.2*r,-.36*r,.32*r,.2*r,'white');
    }else star(c,0,0,r,honey,'#b6431b',.8);
    c.restore();
  }
  function burst(c,id,t){
    const {x,y}=jellies[id],p=sweets[id],n=id===2?22:18;
    c.save();c.translate(x,y);
    const f=1-(1-t)**3,reach=id===2?66:54;
    const strength=Math.min(1,(1-t)*1.6);
    c.globalAlpha=(1-t)**2;
    circle(c,0,0,26+f*reach,null,p.trim,5*(1-t));
    circle(c,0,0,26+f*reach-1,null,'white',1.6);
    for(let i=0;i<8;i++){
      const a=i*PI/4+t*.24,d=28+f*34;
      circle(c,d*Math.cos(a),d*Math.sin(a),6*(1-t),p.shine);
    }
    c.globalAlpha=strength;
    for(let i=0;i<n;i++){
      const a=i*2*PI/n+.27+t*(i%2?.34:-.26);
      const d=26+reach*f*(.46+((i*17)%13)/20);
      const px=Math.cos(a)*d,py=Math.sin(a)*d+21*t*t;
      const size=(4.4+i%4)*strength;
      if(i%3===0)chip(c,px,py,size,id,a+t*4);
      else if(i%3===1)glint(c,px,py,size*(.95+.35*Math.sin(t*10+i)),p);
      else{
        circle(c,px,py,size*.52,p.trim,p.body,.8);
        circle(c,px-size*.17,py-size*.17,size*.18,'white');
      }
    }
    c.restore();
  }
  function marble(c,x,y){
    oval(c,x+.7,y+4,7,5,'#3d405459');
    circle(c,x,y,BALL,gradient(c.createRadialGradient(x-2.5,y-3.2,0,x,y,BALL),
      ['#ffffb3','#ffbd13','#ee6c10']),cocoa,1.45);
    circle(c,x-2.2,y-2.8,1.9,'white');
    circle(c,x+3.2,y+2.8,1,'#fff3bc');
  }
  function rewardBall(c,x,y,id,age,extra){
    const p=sweets[id],phase=age*.012;
    c.save();c.translate(x,y);
    const size=1+.14*Math.sin(PI*Math.min(1,age/220))+.035*Math.sin(phase);
    c.scale(size,size);
    oval(c,1,5,10,6,'#24407344');
    // A soft white halo lifts the candy off the pale ice at phone size.
    const sheen=c.createRadialGradient(0,0,6,0,0,21);
    sheen.addColorStop(0,'#ffffffeb');sheen.addColorStop(1,'#ffffff00');
    circle(c,0,0,21,sheen);
    c.save();
    if(id===0){
      c.rotate(.35*Math.sin(phase*.8)-.28);
      for(const sign of [-1,1]){
        c.save();c.scale(sign,1);
        path(c,'M6 0 L14 -6 L15 -3 L14 0 L15 3 L14 6Z',p.trim,p.rim,1.3);
        path(c,'M6 0 L14 -1.5 L14 1Z',p.body);
        line(c,11,-2,13,-3.2,'#fff',1.3);
        c.restore();
      }
    }else if(id===1){
      // Scalloped fruit jelly with small pearly bubbles.
      c.rotate(phase*.14);
      for(const outline of [true,false]){
        for(let i=0;i<7;i++){
          c.rotate(2*PI/7);
          const ry=8.9+.75*Math.sin(phase+i*2*PI/7);
          if(outline)circle(c,0,-ry,5.7,p.rim);
          else{
            circle(c,0,-ry,4.5,p.trim);
            oval(c,-.6,-ry-2.6,1.6,.85,'white');
          }
        }
      }
    }else{
      c.rotate(.15*Math.sin(phase*.55));
      star(c,0,0,16,p.trim,'#9e4019',1.5);
      star(c,0,0,13.5,p.shine,null);
      for(let i=0;i<5;i++){
        circle(c,0,-13.1,1.1,'#fff');
        c.rotate(PI*2/5);
      }
    }
    c.restore();
    circle(c,0,0,9.3,p.trim,p.rim,1.3);
    circle(c,0,0,7.9,gradient(c.createRadialGradient(-2.8,-3.7,0,0,0,8),
      [p.shine,p.body,p.body,p.rim,p.body]));
    if(id===0){
      c.save();c.rotate(phase*.35);
      path(c,'M-7 1 Q-3 -7 3 -6 Q-3 -3 -2 1 Q-3 -2 -7 1 M7 -1 Q3 7 -3 6 Q3 3 2 -1 Q3 2 7 -1','#caffc4');
      c.restore();
    }else if(id===1){
      glint(c,0,.5,6,p);
    }else{
      star(c,0,.5,5.1,p.shine,'#d35c17',.65);
    }
    oval(c,-3.6,-4.3,2,1.45,'white');
    circle(c,3.8,4.2,1.1,p.shine);
    glint(c,Math.cos(phase)*11,Math.sin(phase)*11,4.5+Math.sin(phase*2),p);
    if(extra){
      // The mint bonus remains visible alongside the strongest multiplier.
      for(let i=0;i<2;i++){
        const a=phase*.8+i*PI;
        chip(c,16*Math.cos(a),16*Math.sin(a),4.6,0,0);
      }
    }
    c.restore();
  }
  function glitterTrail(c,b,f,i){
    const id=b.power,p=sweets[id],points=b.path.points;
    const length=Math.round((id===2?350:290)/b.ms);
    const from=Math.max(b.powerFrame,i-length);
    c.save();
    // Layer the ribbon over the exact rebound path, with a tapered white core.
    for(let j=from;j<i;j++){
      const strength=1-(i-j)/(length+1),k=j*2;
      c.globalAlpha=.74*strength;
      line(c,points[k],points[k+1],points[k+2],points[k+3],p.tail,13*strength);
      line(c,points[k],points[k+1],points[k+2],points[k+3],p.trim,6*strength);
    }
    for(let j=from;j<i;j++){
      const strength=1-(i-j)/(length+1),k=j*2;
      c.globalAlpha=strength;
      line(c,points[k],points[k+1],points[k+2],points[k+3],p.shine,2.5*strength);
      if(j%5!==0)continue;
      const a=j*1.721,d=5+13*(1-strength);
      const x=points[k]+d*Math.sin(a),y=points[k+1]+d*Math.cos(a);
      const s=(3.8+1.7*Math.sin(f*.24+j))*Math.sqrt(strength);
      if(j%10===0)chip(c,x,y,s,id,a+(f-j)*.05);
      else glint(c,x,y,1.45*s,p);
    }
    c.restore();
  }
  function drawBall(c,b,time){
    const {points,hits,frames}=b.path;
    const f=time*frames, i=Math.min(frames-1,Math.floor(f)), t=f-i;
    const x=mix(points[i*2],points[i*2+2],t), y=mix(points[i*2+1],points[i*2+3],t);
    for(const h of hits){
      const age=(f-h.frame)/29;
      if(age<0)break;
      if(age>1||h.jelly!=null)continue;
      c.save();c.globalAlpha=1-age;
      circle(c,h.x,h.y,h.r+age*9,null,'#fff',1.6);
      star(c,h.x,h.y,5,honey,'#ba6620',.8);
      c.restore();
    }
    if(b.power>=0){
      glitterTrail(c,b,f,i);
      rewardBall(c,x,y,b.power,(f-b.powerFrame)*b.ms,b.extra&&b.power>0);
      return;
    }
    c.save();
    for(let j=Math.max(0,i-20);j<i;j++){
      const strength=1-(i-j)/21;
      c.globalAlpha=strength*.59;
      line(c,points[j*2],points[j*2+1],points[j*2+2],points[j*2+3],'#ffaf20',strength*8);
    }
    c.restore();
    marble(c,x,y);
  }
  function landEffect(c,i,t,b,single){
    const x=slots[i], y=287-14*t;
    c.save();c.globalAlpha=Math.min(1,(1-t)*1.7);
    slotLabel(c,i,1-t);
    if(single){
      c.font='900 17px Arial, sans-serif';c.textAlign='center';c.textBaseline='middle';
      const text='+'+(payouts[i]*b.boost);
      c.lineWidth=3.5;c.strokeStyle=cocoa;c.strokeText(text,x,y);
      c.fillStyle=b.boost>1?'#ffe767':'#fff';c.fillText(text,x,y);
    }
    if(b.power>=0){
      const p=sweets[b.power],size=1-t;
      for(let n=0;n<7;n++){
        const a=(n-3)*.43,dx=(11+17*t)*Math.sin(a),dy=(17+26*t)*Math.cos(a);
        if(n%2===0)chip(c,x+dx,310-dy,5*size,b.power,a);
        else glint(c,x+dx,310-dy,8*size,p);
      }
    }else{
      star(c,x-13,y-7,5*(1-t),honey,'#ad5721',.8);spark(c,x+13,y-1,4*(1-t),'white');
    }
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
          if(id===0)b.extra=true;
          if(id>b.power){b.power=id;b.powerFrame=f;}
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
      // Draw charged candies last to keep them visible during a group launch.
      for(const charged of [false,true])for(const b of game.drops){
        if(elapsed<b.start)break;
        if(!b.landed&&(b.power>=0)===charged)drawBall(c,b,(elapsed-b.start)/(b.end-b.start));
      }
      flashes.forEach((b,i)=>{
        if(b&&elapsed-b.end<460)landEffect(c,i,(elapsed-b.end)/460,b,game.drops.length===1);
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
          power:-1,powerFrame:0,extra:false,impact:0,next:0,landed:false,launched:false,lastBounce:-Infinity};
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
