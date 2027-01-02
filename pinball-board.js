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
    {x:106,y:126,r:19,label:'+10',color:'#3cc596',light:'#c9ffcb',dark:'#136b57',tint:'#c4ffdf'},
    {x:254,y:126,r:19,label:'×5',color:'#739bfa',light:'#d5faff',dark:'#36549e',tint:'#e6d6ff'},
    {x:180,y:182,r:20,label:'×10',color:'#ff6970',light:'#ffdbbe',dark:'#a32449',tint:'#ffc9ea'}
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
  const cocoa='#4a3431',cream='#fff6da',berry='#d54a40',honey='#ffc74e';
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
    tube(20,27,cocoa);tube(20,24,'#b87c57');tube(20,20,'#194c48');tube(20,13,'#286b61');
    tube(15.2,.9,'#81bf9680');
    for(const x of [9.5,30.5]){
      tube(x,6,cocoa);tube(x,4.4,'#fff2d6');
      c.save();c.lineCap='butt';c.setLineDash([5,7]);tube(x,4.4,berry);c.restore();
      tube(x-.85,.8,'#ffffff94');
    }
    for(let i=0;i<2;i++)for(let j=0;j<2;j++){
      const y=125+i*91+j*7;
      c.beginPath();c.moveTo(16,y);c.lineTo(20,y-3);c.lineTo(24,y);
      c.lineWidth=2.2;c.strokeStyle=['#b6d9b7','#66a994'][j];c.stroke();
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
      const x=97+j*7;
      c.beginPath();c.moveTo(x,23);c.lineTo(x+3,26);c.lineTo(x,29);
      c.strokeStyle=['#96e7df','#73cddc','#6291c8'][j];c.lineWidth=2;c.stroke();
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
  // A contact has two quarter waves: the marble loads the gel, then the
  // bumper kicks back faster. Once free, only the gel keeps oscillating.
  const loadTime=62,settle=loadTime+38;
  const shift=3.7,dent=6.4,squeeze=.27;
  function springLoad(hit,age){
    if(!hit||age<0||age>=settle+360)return 0;
    const force=.78+.22*hit.intensity;
    if(age<loadTime)return force*Math.sin(PI*.5*age/loadTime);
    if(age<settle)return force*Math.cos(PI*.5*(age-loadTime)/(settle-loadTime));
    const t=age-settle;
    return -force*.76*Math.sin(PI*t/72)*Math.exp(-t/113);
  }
  function contactPose(hit,age){
    const p=springLoad(hit,age);
    // The squash also shortens the ball radius along the normal. Move
    // its centre by the same amount so the two surfaces stay in contact.
    const depth=age<settle?(shift+dent+BALL*squeeze)*p:0;
    const d=hit.r+BALL-depth;
    return {x:hit.x+hit.nx*d,y:hit.y+hit.ny*d,stretch:age<settle+72?1-squeeze*p:1};
  }
  function mochi(c,hit,age){
    const nx=hit?.nx||0,ny=hit?.ny||0;
    const pressure=springLoad(hit,age);
    function offset(dx,dy){
      const dot=dx*nx+dy*ny;
      const face=Math.max(0,dot)**2;
      // Volume squeezed from the contact patch bulges out sideways.
      return pressure*(3.7*(1-dot*dot)+6*face*(1-face)-dent*face**4-2.6*Math.min(0,dot)**2);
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
    shape.disc(r+7.4,1.5,'#100d2f');
    shape.disc(r+7.4,0,'#171237','#141335',1.1);
    c.save();c.lineCap='butt';
    for(let i=0;i<6;i++){
      const lit=full||i<count;
      const a=i*PI/3-PI/2;
      function sector(rad,width,paint,pad){
        shape.arc(rad,0,a+pad,a+PI/3-pad);
        c.strokeStyle=paint;c.lineWidth=width;c.stroke();
      }
      sector(radius,6.4,lit?'#ee8319':'#414275',.05);
      sector(radius+.55,5.1,lit?'#ffda27':'#55598c',.055);
      sector(radius+2.25,1.1,lit?'#fff7aa':'#777fb1',.07);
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
    const {x,y,r,label,color,light,dark,tint}=j;
    const age=hit?Math.max(0,now-hit.at):Infinity;
    const shape=mochi(c,hit,age);
    const {pressure,nx,ny}=shape;
    // A repeated physical rebound must not cut the award flash short.
    const full=count===0&&awardedAt!=null&&now-awardedAt<305;
    const pulse=full?1-(now-awardedAt)/305:Math.max(0,1-age/305);
    c.save();c.translate(x-nx*shift*pressure,y-ny*shift*pressure);
    oval(c,0,r+6+ny*pressure*2,r+2+pressure*2,5,'#18123694');
    if(count===5 || pulse>0){
      const hot=count===5,glow=hot?'#ffd357':color;
      c.save();
      c.globalAlpha=hot?.54+.12*Math.sin(now*.009):pulse*.8;
      circle(c,0,0,43,gradient(c.createRadialGradient(0,0,r,0,0,43),[glow,glow+'00']));
      c.restore();
    }
    gauge(c,r,count,full,pulse,shape);
    // The rim follows the compressed surface first, then sheds a single
    // expanding ripple as the ball accelerates away from it.
    const ripple=(age-loadTime)/188;
    if(ripple>=0&&ripple<1&&!full){
      c.save();c.globalAlpha=.85*(1-ripple)**2;
      shape.disc(r+7.4+13*(1-(1-ripple)**2),0,null,tint,1.2+2.3*(1-ripple));
      c.restore();
    }
    if(count===5){
      const a=now*.008;
      spark(c,-19,-19,4.7+1.3*Math.sin(a),'#fff2a5');
      spark(c,23,14,3.6-1.2*Math.sin(a),'#fffbe7');
    }
    shape.disc(r-.4,0,dark,'#203348',1.4);
    shape.disc(r-1.8,-1,vertical(c,-r,2*r,light,color,color,dark,color));
    if(age<settle){
      c.save();c.globalAlpha=.42*pressure;
      shape.disc(r-1.8,-1,tint);
      c.restore();
    }
    shape.arc(r-4,-.5,3.82,5.32);
    c.strokeStyle='#ffffffb8';c.lineWidth=2.6;c.stroke();
    shape.arc(r-3.7,-.5,1.09,2.03);
    c.strokeStyle=light+'b5';c.lineWidth=1.7;c.stroke();
    if(age<settle+60){
      const a=Math.atan2(ny,nx);
      shape.arc(r+5.8,0,a-.39,a+.39);
      c.save();c.globalAlpha=1-age/(settle+60);c.strokeStyle='white';c.lineWidth=2.4;c.stroke();c.restore();
    }
    const shine=13+shape.offset(-.6,-.8);
    spark(c,-.6*shine,-.8*shine,3.5,'white');
    // Compress the printed label just enough to keep it inside the dimple.
    const axis=Math.atan2(ny,nx);
    c.translate(-nx*1.6*pressure,-ny*1.6*pressure);
    c.rotate(axis);c.scale(1-.17*pressure,1+.08*pressure);c.rotate(-axis);
    c.font='900 '+(label==='×5'?18:15.3)+'px Arial,sans-serif';
    c.textAlign='center';c.textBaseline='middle';
    c.strokeStyle=dark;c.lineWidth=3.3;c.strokeText(label,0,.5);
    c.fillStyle='#fffef4';c.fillText(label,0,.5);
    c.restore();
    if(age>=loadTime&&age<loadTime+310&&!full){
      const t=(age-loadTime)/310,a=Math.atan2(ny,nx);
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
    oval(c,x+.6,y+3.6,5,2,'#120f3d94');
    circle(c,x,y+.7,r+.5,'#8797e2','#191644',1.2);
    oval(c,x-.4,y-.65,r-.1,r-.8,'#deecff');
    circle(c,x-1.5,y-1.8,.9,'#fff');
  }
  // Piped icing: the rounded tips and uneven curves stay legible at phone size.
  const icing={
    1:'M-3.3 -3.1 L.7 -6 V6',
    2:'M-4 -3.2 Q-3 -6.5 .6 -6 Q5 -5.5 3.4 -1.5 Q2.5 .6 -4.1 5.8 L4.3 5.8',
    3:'M-3.8 -4.9 Q-.2 -7 2.4 -5.3 Q6 -2.3 -.6 -.2 C6.3 -.6 5.1 8.4 -3.9 5.2',
    5:'M3.4 -5.8 L-3.1 -5.8 L-3.6 -.2 C5.2 -4.1 6.7 8.9 -3.7 5.1',
    10:'M-9 -3.2 L-5.7 -6 V6 M1 -1 C1 -8.1 9 -8.3 9 -1 V1 C9 8 1 8.1 1 1 Z'
  };
  function biscuit(c,i,press=0){
    const v=payouts[i], center=v===10;
    const r=center?15.4:11.5+.56*v;
    c.save();
    c.translate(slots[i],315-(center?2:0)+press);
    c.scale(1+press*.023,1-press*.051);
    // Gingerbread edge and a raised centre. Only the two five-point
    // biscuits and the centre star are dipped in cranberry icing.
    const outline='#4e2926';
    if(center){
      const shape='M-3 -14 Q0 -20 3 -14 L7 -9 L14 -8 Q20 -7 16 -2 L11 4 L12 11 Q13 17 7 15 L0 12 L-7 15 Q-13 17 -12 11 L-11 4 L-16 -2 Q-20 -7 -14 -8 L-7 -9Z';
      c.translate(0,2);path(c,shape,'#bb5a26',outline,1.8);
      c.translate(0,-2);path(c,shape,'#ffbf42',outline,1.6);
      path(c,'M-14 -5 L-5 -6.6 L0 -14 L5 -6.6 L13 -5',null,'#fff7b8',1.9);
      oval(c,0,1,12,9.2,'#b32e37');
      oval(c,0,-.4,11.5,8.6,'#e3493f');
    }else{
      circle(c,0,1.8,r,'#a85329',outline,1.65);
      circle(c,0,0,r,'#ed9b43',outline,1.5);
      circle(c,0,-.5,r-1.45,'#ffc76b');
      circle(c,0,.35,r-2.7,v===5?'#c23c3b':'#bb612b');
      for(let j=0;j<8;j++){
        const a=(j+.5)*PI/4;
        circle(c,(r-1.6)*Math.cos(a),(r-1.6)*Math.sin(a),v===5?.9:.65,
          v===5?'#fff4cb':'#ae5d2a');
      }
      path(c,'M-7 -7.2 Q-4 -10.1 -.5 -10.2',null,'#fff2c1',1.45);
    }
    if(v<3)c.scale(.93,.93);
    path(c,icing[v],null,v>=5?'#85242a':'#71381f',5.7);
    path(c,icing[v],null,'#fffced',3.4);
    c.restore();
  }

  function pockets(c){
    // The ice deepens into one continuous trough. Pegs run down to the
    // bottom rail, leaving each lane open all the way to its biscuit.
    rect(c,10,268,340,69,0,vertical(c,268,65,'#25174200','#241d4c','#1c1535','#110f28'));
    for(const [i,x] of slots.entries()){
      const glow=['#5369b9','#496ecb','#4275b8','#b4406e','#f09a35'][Math.min(i,8-i)];
      rect(c,x-15,278,30,53,5,vertical(c,278,53,glow+'00',glow+'72',glow));
      line(c,x-12,331,x+12,331,glow,3.5);
      oval(c,x,331,14,3.6,'#0c133e87');
      line(c,x-10,333,x+9,333,'#79bace80',1.5);
    }
    for(const x of dividers){
      rect(c,x-2.2,281,4.4,57,2.2,'#6b71ab','#171333',1.2);
      line(c,x-.65,284,x-.65,327,'#b6ccf7',1.6);
      circle(c,x,281,4.1,'#9bd5e5','#38627a',1.2);
      oval(c,x-.3,280,3.45,2.65,'#f9ffff');
    }

    // A drift of snow collects at the foot of the rack.
    path(c,'M11 332 Q23 329 37 332 T60 332 Q70 330 85 333 Q109 330 127 332 T154 332 Q172 334 193 332 T234 332 Q254 334 278 332 T318 332 Q331 329 350 332 V339 H11Z','#c1e8e9','#315a6a',1);
    path(c,'M12 332 Q23 329 37 332 T60 332 Q70 330 85 333 Q109 330 127 332 T154 332 Q172 334 193 332 T234 332 Q254 334 278 332 T318 332 Q331 329 348 332',null,'#fffef5',2.25);
  }
  function snowflake(c,x,y,r){
    c.save();c.translate(x,y);c.scale(r/10,r/10);
    for(let i=0;i<6;i++){
      c.rotate(PI/3);
      path(c,'M0 0 L0 -10 M-3 -7 L0 -5 L3 -7',null,'#b9c8ff31',1.2);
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
    rect(c,2,3,356,339,24,'#c28a59',cocoa,2);
    rect(c,5,5,350,334,21,null,'#ffdd9f',1.5);
    for(let i=0;i<9;i++){
      const x=35+i*35;
      line(c,x,344,x+11+i%4*3,344,'#60262263',1.1);
      line(c,x+4,345,x+10+i%3*8,345,'#ffbd735f',.7);
    }
    rect(c,10,10,340,327,14,'#7e4533',cocoa,2);
    c.save();
    rect(c,12,10,336,325,13,vertical(c,10,325,'#17224c','#293468','#35306b','#212655'));
    c.clip();
    const pool=gradient(c.createRadialGradient(180,144,22,180,144,167),['#7c69dc33','#4455a70d','#0c14377a']);
    rect(c,12,10,336,325,13,pool);
    // Quiet ice, with a few broken skate lines rather than a repeating grid.
    path(c,'M19 68 C59 56 99 88 70 170 S69 272 172 286 M25 71 C68 59 94 93 67 166',null,'#9dc4ff15',1.2);
    path(c,'M328 73 Q211 43 207 169 T299 276 M282 76 Q208 92 211 190',null,'#97aaff13',1.4);
    path(c,'M37 205Q102 282 254 244 M76 244Q115 261 168 259',null,'#a1ddff17',1.2);
    for(const a of [[123,48,9],[301,116,12],[56,155,7],[242,210,8],[126,231,13]])snowflake(c,...a);
    for(const a of [[50,90,3],[271,54,4],[228,151,4],[106,191,4],[300,241,4],[141,234,3]])spark(c,...a,'#afbdf45f');
    for(const d of [-1,1]){
      c.save();if(d<0){c.translate(W,0);c.scale(-1,1);}
      path(c,'M24 109 Q40 137 35 170 Q31 204 39 220 Q34 266 49 285 L30 279Z','#828fdf25');
      path(c,'M29 52 L78 38 Q51 41 43 76 L31 95Z','#0e183b77');
      c.restore();rail(c,d);
    }
    for(const k of kickers)kicker(c,k);
    for(const row of rows)for(const p of row)peg(c,p);
    pockets(c);
    c.restore();
    for(const d of [-1,1]){
      c.save();if(d<0){c.translate(W,0);c.scale(-1,1);}
      // A snow cap follows the wood frame without covering the ball.
      path(c,'M4 44 Q1 30 4 20 Q8 3 27 3 H181 V10 Q147 10 139 11 Q122 14 103 10 Q72 13 55 11 Q23 7 16 20 Q11 27 10 39 Q8 48 4 44Z','#d3e5e7','#395465',1.35);
      path(c,'M5 36 Q2 7 26 4 H181 V8 Q157 10 139 9 Q119 12 99 8 Q71 11 48 9 Q9 5 5 36 Z','#fffef5');
      c.restore();
    }
    // A single sprig of holly tied to the centre of the snowy rail.
    for(const d of [-1,1])pine(c,180,13,d);
    star(c,180,17,10,'#ffbe43',cocoa,1.5);
    spark(c,178,15,3,'#fff8d5');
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
    // A pool of light blooms under the awarded candy, then falls away
    // while the individual sugar flecks are still moving outwards.
    c.globalAlpha=Math.min(1,1.6*(1-t)**3);
    const bloom=40+reach*.74*f;
    circle(c,0,0,bloom,gradient(c.createRadialGradient(0,0,5,0,0,bloom),[p.shine,p.trim+'ac',p.tail+'00']));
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
    const size=(1+.14*Math.sin(PI*Math.min(1,age/220))+.035*Math.sin(phase))*
      (.56+.44*Math.min(1,Math.max(0,age-loadTime)/(settle-loadTime)));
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
  function glitterTrail(c,b,f,i,cutoff){
    const id=b.power,p=sweets[id],points=b.path.points;
    const length=Math.round((id===2?260:220)/b.ms);
    const from=Math.max(b.powerFrame,i-length,cutoff);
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
  // A graduated streak through the real bends, with a short bright core.
  function streak(c,points,i,ms,cutoff){
    const length=Math.min(i-cutoff,Math.ceil(94/ms));
    if(!length)return;
    c.save();
    for(let j=0;j<length;j+=2){
      const k=(i-j)*2,prev=Math.max(2*cutoff,k-4),u=1-j/length;
      c.globalAlpha=u*.78;
      line(c,points[k],points[k+1],points[prev],points[prev+1],'#ff981a',u*10);
      if(u>.42)line(c,points[k],points[k+1],points[prev],points[prev+1],'#fff6a5',u*4.8);
    }
    c.restore();
  }
  function ping(c,h,t){
    const strong=h.r>=4.5,amount=.52+.48*h.intensity;
    const pop=Math.sin(PI*Math.sqrt(t)),r=h.r;
    c.save();c.translate(h.x,h.y);
    c.globalAlpha=(1-t)*amount;
    const color=strong?'#ffc76a':'#96ecff';
    circle(c,0,0,r+Math.sqrt(t)*(strong?14:9),null,color,2.2-1.5*t);
    if(h.r>2){
      circle(c,0,0,r+pop*1.8,'#fffde5',color,1.2);
      const a=Math.atan2(h.ny,h.nx),d=r+pop*(strong?12:8);
      for(let i of [-1,1]){
        const x=Math.cos(a+i*1.32),y=Math.sin(a+i*1.32);
        line(c,x*d,y*d,x*(d+4),y*(d+4),'#fffade',1.75*(1-t));
      }
    }
    c.restore();
  }
  function drawBall(c,b,time){
    const {points,hits,frames}=b.path;
    const f=b.frame,i=Math.min(frames-1,Math.floor(f)),t=f-i,k=i*2;
    const dx=points[k+2]-points[k],dy=points[k+3]-points[k+1];
    let x=points[k]+dx*t,y=points[k+1]+dy*t;
    const speed=Math.hypot(dx,dy)/b.ms;
    let angle=Math.atan2(dy,dx),stretch=1+Math.min(.38,speed*speed*.34);
    for(let n=b.impact-1;n>=0;n--){
      const h=hits[n],age=time-timeAt(b,h.frame);
      if(age>190)break;
      if(age<0)continue;
      if(h.jelly==null)ping(c,h,age/190);
      if(n===b.impact-1&&h.jelly!=null){
        angle=Math.atan2(h.ny,h.nx);
        const pose=contactPose(h,age);
        if(age<settle){x=pose.x;y=pose.y;}
        stretch=pose.stretch;
      }else if(n===b.impact-1&&age<110){
        angle=Math.atan2(h.ny,h.nx);
        stretch=1-.19*h.intensity*Math.cos(age*.042)*(1-age/110);
      }
    }
    // Start a fresh trail on ejection, so the incoming streak never
    // hangs in space or points through a compressed ball.
    const cutoff=b.lastSoftFrame||0;
    if(b.power>=0)glitterTrail(c,b,f,i,cutoff);
    else streak(c,points,i,b.ms,cutoff);
    // Area-preserving squeeze along the contact normal. Keep highlights
    // upright, including through a change of direction at the top bend.
    c.save();c.translate(x,y);c.rotate(angle);c.scale(stretch,1/stretch);c.rotate(-angle);
    if(b.power>=0){
      rewardBall(c,0,0,b.power,time-timeAt(b,b.powerFrame),b.extra&&b.power>0);
    }else{
      if(speed>.52){
        circle(c,0,0,16,gradient(c.createRadialGradient(0,0,4,0,0,16),['#ffd156b0','#ffd15600']));
      }
      marble(c,0,0);
    }
    c.restore();
  }
  function railFlash(c,side,t){
    if(t<0||t>=1)return;
    c.save();
    if(side){c.translate(W,0);c.scale(-1,1);}
    const u=Math.min(1,t*1.52);
    c.globalAlpha=(1-t)*.86;
    const high=241-165*Math.min(1,u*1.6);
    c.beginPath();c.moveTo(20,242);c.lineTo(20,high);
    if(u>.625)c.arc(70,76,50,PI,PI+PI*.5*(u-.625)/.375);
    c.strokeStyle='#ffcc47';c.lineWidth=10;c.stroke();
    c.lineWidth=4;c.strokeStyle='#fffad3';c.stroke();
    if(t>.52){
      const d=(t-.52)/.48;
      for(let i=-1;i<=1;i++){
        const y=26+i*6;
        line(c,89+16*d,y,94+21*d,y+i*3,'#fff8ac',3-2*d);
      }
    }
    c.restore();
  }
  const scoreTime=760;
  function landEffect(c,i,t,b){
    const x=slots[i],p=b.power<0?null:sweets[b.power];
    c.save();
    const v=pocketPoints(i,b.boost??b.activeBoost),big=v>=10;
    const light=p?.shine||(big?'#fff699':'#e3ffff'),rim=p?.trim||(big?'#ffb438':'#68cdff');
    const h=(big?100:69)*(1-.32*t);
    const head=333-h,beam=vertical(c,head,h,rim+'00',rim+'91',light,rim);
    c.save();
    c.globalAlpha=Math.min(1,(1-t)*1.8);
    rect(c,x-15.4,head,30.8,h,3,beam);
    for(const sign of [-1,1]){
      const dx=x+sign*14;
      line(c,dx,327,dx,324-h*.67*(1-t),light,1.7);
      line(c,dx-sign*4,304,dx-sign*4,298-h*.54*(1-t),rim,1.3);
    }
    circle(c,x,310,29,gradient(c.createRadialGradient(x,310,4,x,310,29),['#ffffff',rim+'00']));
    line(c,x-12,332,x+12,332,'#fffce2',2.7);
    c.restore();
    // Draw only one biscuit, even on the first frame of its rebound.
    biscuit(c,i,4.2*Math.cos(3.6*PI*t)*(1-t)**3);
    c.globalAlpha=Math.min(1,(1-t)*1.55);
    for(const sign of [-1,1]){
      const dx=sign*(10+7*t);
      spark(c,x+dx,310-25*t+(sign<0?5:-2),5.6*(1-t),'#fffef0');
      if(p)chip(c,x+sign*(8+19*t),305-46*t+(sign<0?0:9),4.6*(1-t),b.power,t*4*sign);
    }
    c.restore();
  }

  // A completed green target gives balls, never extra points. Prefer the
  // recorded multiplier so a replay agrees with the server's award.
  function pocketPoints(slot,boost=1){
    return payouts[slot]*boost;
  }
  function scoreLabels(drops,elapsed){
    const labels=[];
    // Arrival order differs from launch order. Reserve the lowest position
    // for the latest ball and lift older labels clear of overlapping text.
    for(const b of drops){
      const t=(elapsed-b.end)/scoreTime;
      if(t<0||t>=1)continue;
      const value=pocketPoints(b.slot,b.boost??b.activeBoost);
      const x=slots[b.slot],half=value>=100?32:value>=10?24:16;
      let y=290-26*(1-(1-t)**4)-11*t;
      for(const prev of labels){
        if(Math.abs(x-prev.x)<half+prev.half)y=Math.min(y,prev.y-25);
      }
      labels.push({x,y,half,t,value,power:b.power});
    }
    return labels;
  }
  function drawScore(c,{x,y,t,value,power}){
    const boost=power===1||power===2;
    const size=1+.19*Math.sin(PI*Math.min(1,t/.22))-.055*Math.sin(PI*Math.max(0,Math.min(1,(t-.22)/.15)));
    const label='+'+value;
    c.save();
    c.translate(x,y);c.scale(size,size);
    c.globalAlpha=Math.min(1,(1-t)*3.8);
    c.textAlign='center';c.textBaseline='middle';
    c.font='900 '+(boost||value>=10?21:18)+'px "Arial Black",Arial,sans-serif';
    c.strokeStyle=boost?sweets[power].rim:'#15122e';
    c.lineWidth=4.5;c.strokeText(label,0,1);
    c.lineWidth=3.8;c.strokeText(label,0,0);
    c.fillStyle=boost||value>=10?'#ffe36f':'#fffef3';
    c.fillText(label,0,0);
    c.restore();
  }

  // Only the contacting marble switches from its free-flight coordinate
  // to the spring coordinate. Rendering and scoring use the same clock.
  function timeAt(b,frame){
    let at=frame*b.ms;
    for(const f of b.stops)if(f<frame)at+=settle;
    return at;
  }
  function frameAt(b,time){
    for(const f of b.stops){
      if(time<f*b.ms)break;
      if(time<=f*b.ms+settle)return f;
      time-=settle;
    }
    return Math.max(0,Math.min(b.path.frames,time/b.ms));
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
        const age=time-(game?.fired[i]??-500),t=age/190;
        railFlash(c,i,age/315);
        spring(c,i?340:20,t>=0&&t<1?Math.sin(t*PI*2.2)*(1-t)**2*1.55:0);
      }
      for(let i=0;i<3;i++)candy(c,jellies[i],game?.touches[i],time,counts[i],game?.prizes[i]);
      if(!game){
        for(let i=0;i<slots.length;i++)biscuit(c,i);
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
          game.prizes[id]=b.start+timeAt(b,f);
          if(id===0)b.extra=true;
          if(id>b.power){b.power=id;b.powerFrame=f;}
          if(id===1||id===2)b.activeBoost=Math.max(b.activeBoost,id===2?10:5);
        }
        try{game.onHit?.(id,b.index,awarded,counts[id]);}catch(error){console.error(error);}
      }
    }
    function land(game,b){
      if(b.landed)return;
      advance(game,b,Infinity);
      if(b.landed)return;
      b.landed=true;
      try{game.onLand?.(b.slot,b.index,pocketPoints(b.slot,b.boost??b.activeBoost));}catch(error){console.error(error);}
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
        const frame=b.frame=frameAt(b,elapsed-b.start);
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
          const at=b.start+timeAt(b,h.frame);
          if(h.jelly!=null){
            b.lastSoftFrame=h.frame;
            if(!(game.touches[h.jelly]?.at>at))game.touches[h.jelly]={at,nx:h.nx,ny:h.ny,intensity:h.intensity};
          }
          else if(h.r>2&&elapsed-at<88&&elapsed-b.lastBounce>58){
            b.lastBounce=elapsed;
            try{game.onBounce?.(b.index,h.intensity,h.y,h.r>=4.5);}catch(error){console.error(error);}
            if(batch!==game)return;
          }
        }
      }
      paint(game,elapsed);
      game.prizes.forEach((at,id)=>{
        const age=elapsed-at-loadTime;
        if(at!=null&&age>=0&&age<620)burst(c,id,age/620);
      });
      // Draw charged candies last to keep them visible during a group launch.
      for(const charged of [false,true])for(const b of game.drops){
        if(elapsed<b.start)break;
        if(!b.landed&&(b.power>=0)===charged)drawBall(c,b,elapsed-b.start);
      }
      flashes.forEach((b,i)=>{
        if(b&&elapsed-b.end<440)landEffect(c,i,(elapsed-b.end)/440,b);
        else biscuit(c,i);
      });
      for(const label of scoreLabels(game.arrivals,elapsed))drawScore(c,label);
      if(elapsed>=game.duration)finish();
      else raf=requestAnimationFrame(tick);
    }
    let side=0;
    function play(requested,{events,onHit,onLand,onLaunch,onBounce,reducedMotion=false}={}){
      if(dead)return Promise.resolve();
      finish();
      if(!requested.length)return Promise.resolve();
      const interval=requested.length>=5?184:225;
      let duration=0,previousStart=-Infinity;
      const lastHit=jellies.map(()=>-Infinity);
      const occupied=jellies.map(()=>[]);
      const drops=requested.map((slot,index)=>{
        if(!Number.isInteger(slot)||slot<0||slot>8)throw new RangeError('Invalid pinball slot');
        const event=events?.[index],options=seeds[slot];
        const choice=event?.path??(2*Math.floor(Math.random()*options.length/2)+side);
        if(!Number.isInteger(choice)||choice<0||choice>=options.length)throw new RangeError('Invalid pinball path');
        side=1-choice%2;
        const path=simulate(options[choice]);
        const flight=Math.min(2110,Math.max(1360,path.frames*780/HZ));
        const ms=flight/path.frames;
        const awardAt=event?.awardAt??(event?.awards||[]).map(id=>path.jellyHits.findIndex(h=>h.id===id));
        // Every physical touch has compliance. Only path.jellyHits advances
        // the counters, so re-contacting the same gel never pays twice.
        const contacts=path.hits.filter(h=>h.jelly!=null);
        const stops=contacts.map(h=>h.frame);
        const b={slot,index,ms,path,boost:event?.boost,activeBoost:1,side:choice%2,awardAt,stops,
          frame:0,power:-1,powerFrame:0,extra:false,impact:0,next:0,landed:false,launched:false,lastBounce:-Infinity};
        // Keep first credited contacts in release order, including pauses on
        // earlier targets. Catch up to the cadence after an unusually long arc.
        let start=Math.max(index*interval,previousStart+140);
        for(const {id,frame} of path.jellyHits){
          start=Math.max(start,lastHit[id]+settle-timeAt(b,frame));
        }
        // A later rebound may share a target with a different marble.
        // Shift the release into the first gap where each spring is free.
        const conflicts=[];
        for(const h of contacts){
          const offset=timeAt(b,h.frame);
          for(const at of occupied[h.jelly])conflicts.push(at-offset);
        }
        for(const centre of conflicts.sort((a,b)=>a-b)){
          if(start<=centre-settle)break;
          start=Math.max(start,centre+settle);
        }
        for(const h of contacts)occupied[h.jelly].push(start+timeAt(b,h.frame));
        for(const {id,frame} of path.jellyHits)lastHit[id]=start+timeAt(b,frame);
        previousStart=b.start=start;
        b.end=start+flight+stops.length*settle;
        duration=Math.max(duration,b.end+scoreTime);
        return b;
      });
      return new Promise(resolve=>{
        const arrivals=[...drops].sort((a,b)=>b.end-a.end||b.index-a.index);
        batch={drops,arrivals,onLand,onHit,onLaunch,onBounce,resolve,duration,fired:[],touches:[],prizes:[],start:performance.now()};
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
