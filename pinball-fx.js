// Soft candy, wooden toys and brushed snow. Only the launch or sound
// button can unlock audio. Every effect has a short, self-terminating tail.
(() => {
 'use strict';
 const key='pinball.sound';
 const volume=.24;
 let on=true;
 try{on=localStorage.getItem(key)!=='off'}catch{} // sandboxed simulator
 function create(game){
  const mount=game.querySelector('.pg-sound');
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio||!mount)return;
  const button=document.createElement('button');
  button.type='button';
  mount.append(button);
  let ctx,bus,noise,closed=false,quietUntil=0;
  const lanes=[];
  const until={};
  function draw(){
   button.setAttribute('aria-label',on?'효과음 끄기':'효과음 켜기');
   button.setAttribute('aria-pressed',String(on));button.title=button.getAttribute('aria-label');
   button.innerHTML='<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3Z"/><path d="'+(on?'M15.5 8a6 6 0 0 1 0 8M18.5 5a10 10 0 0 1 0 14':'m16 9 6 6m0-6-6 6')+'"/></svg>';
  }
  function arm(){
   if(!on||closed)return;
   try{
    if(!ctx){
     ctx=new Audio({latencyHint:'interactive'});
     bus=ctx.createGain();bus.gain.value=volume;bus.connect(ctx.destination);
     // Reuse a few shallow stereo positions so the springs and pockets
     // read left-to-right through headphones and also work on one speaker.
     for(const pan of [-.46,-.24,0,.24,.46]){
      if(!pan||!ctx.createStereoPanner){lanes.push(bus);continue}
      const p=ctx.createStereoPanner();p.pan.value=pan;p.connect(bus);lanes.push(p);
     }
     noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.8),ctx.sampleRate);
     const wave=noise.getChannelData(0);
     for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1;
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
   }catch{on=false;draw()}
  }
  // Damped resonances and filtered friction share a smooth attack and decay.
  // Set every delay on the audio clock so destroy() also stops pending bursts.
  function strike(f,to,d,vol,delay=0,air=false,attack=.0025,lane=2){
   const t=ctx.currentTime+delay,g=ctx.createGain();
   let src,p;
   if(air){
    src=ctx.createBufferSource();src.buffer=noise;
    const filter=ctx.createBiquadFilter();
    filter.type='bandpass';filter.Q.value=.87;
    src.connect(filter).connect(g);p=filter.frequency;
   }else{
    src=ctx.createOscillator();src.connect(g);p=src.frequency;
   }
   p.setValueAtTime(f,t);p.exponentialRampToValueAtTime(to,t+d);
   g.gain.setValueAtTime(.0001,t);
   g.gain.linearRampToValueAtTime(vol,t+attack);
   g.gain.exponentialRampToValueAtTime(.0001,t+d);
   g.connect(lanes[lane]||bus);
   if(air)src.start(t,Math.random()*Math.max(0,.78-d));else src.start(t);
   src.stop(t+d+.008);
  }
  // Short, inharmonic resonances for the contact of the marble and wood.
  function tap(f,vol,lane=2,delay=0){
   strike(f,f*.80,.096,vol,delay,false,.002,lane);
   strike(f*2.46,f*2.18,.047,vol*.39,delay,false,.0016,lane);
   strike(f*5.4,f*3.2,.036,vol*.48,delay,true,.0015,lane);
  }
  // The target compresses first, then releases faster as the ring fills.
  function plump(f,vol,lane=2,won=false){
   const t=ctx.currentTime,osc=ctx.createOscillator(),g=ctx.createGain();
   const dur=won ? .255 : .143;
   const p=osc.frequency;
   p.setValueAtTime(f,t);
   p.exponentialRampToValueAtTime(f*.57,t+.021);
   p.exponentialRampToValueAtTime(f*(won?1.78:1.32),t+dur*.53);
   p.exponentialRampToValueAtTime(f*.86,t+dur);
   g.gain.setValueAtTime(.0001,t);
   g.gain.linearRampToValueAtTime(vol,t+.006);
   g.gain.exponentialRampToValueAtTime(vol*.52,t+.038);
   g.gain.linearRampToValueAtTime(vol*.64,t+dur*.5);
   g.gain.exponentialRampToValueAtTime(.0001,t+dur);
   osc.connect(g).connect(lanes[lane]);osc.start(t);osc.stop(t+dur+.01);
   strike(f*.73,f*.42,.094,vol*.53,0,false,.005,lane);
  }
  function sparkle(count){
   strike(1000,530,count>3 ? .62 : .32,.095,0,true,.055);
   let delay=.06;
   for(let i=0;i<count;i++){
    const f=490+Math.random()*365;
    strike(f*.76,f*1.38,.128,.088*(1-.56*i/count),delay,false,.022);
    delay+=.045+Math.random()*.07;
   }
  }
  function sound(label,ms,play){
   if(!on||closed||!ctx||ctx.state!=='running'||document.hidden)return;
   const t=performance.now();
   if(t<until[label])return;
   until[label]=t+ms;
   try{play()}catch{} // Sound must never interrupt physics or scoring.
  }
  button.onclick=()=>{
   on=!on;
   try{localStorage.setItem(key,on?'on':'off')}catch{}
   if(bus)bus.gain.setTargetAtTime(on ? volume : 0,ctx.currentTime,.003);
   draw();arm();
   if(on)sound('toggle',30,()=>plump(400,.13));
  };
  draw();
  return {
   arm,
   launch(side){
    sound('launch',80,()=>{
     const lane=side===1?4:0;
     const gain=performance.now()<quietUntil ? .48 : 1;
     tap(side===1?273:258,.28*gain,lane);
     strike(178,515,.143,.148*gain,.009,false,.009,lane);
     strike(550,2480,.187,.24*gain,.014,true,.031,lane);
    });
   },
   bounce(intensity=.5,y=170,kicker=false){
    // A dense batch should still leave room for the important contacts.
    if(performance.now()<quietUntil)return;
    const force=Math.min(1,Math.max(0,intensity));
    const height=Math.min(1,Math.max(0,y/305));
    sound(kicker?'spring':'peg',kicker?57:40,()=>{
     const f=(kicker?326:700-231*height)*(.96+.08*Math.random());
     const v=.045+.103*force;
     strike(f,f*(kicker?1.51:.74),kicker ? .096 : .068,kicker?v*1.27:v,0,false,.0022);
     strike(f*2.42,f*1.93,.032,v*.56,0,false,.0016);
    });
   },
   hit(id,won,count=1){
    // Each target has its own short cooldown. A charge never masks a prize.
    sound((won?'win':'touch')+id,won?32:45,()=>{
     quietUntil=Math.max(quietUntil,performance.now()+(won?127:48));
     const lane=[1,3,2][id]??2;
     const fill=won?6:Math.max(1,Math.min(5,count));
     const f=([268,355,421][id]||329)*(1+.058*(fill-1));
     plump(f,won ? .39 : .233,lane,won);
     if(!won)return;
     strike(760,2940,.215,.246,.008,true,.019,lane);
     // Soft scatter for extra balls, a tight double ripple for multipliers.
     const n=id===0?5:2;
     for(let i=0;i<n;i++){
      const b=(id===0?590+Math.random()*380:490+id*127)*(1+.13*i);
      strike(b*.64,b*1.48,.094,.137/(1+.24*i),.036+i*(id===0 ? .026 : .066),false,.009,id===0?i:lane);
     }
    });
   },
   land(slot,boost=1){
    const power=boost>=10?2:boost>=5?1:0;
    const center=4-Math.abs(4-slot);
    sound('pocket'+(power||Number(center===4)*3),26,()=>{
     quietUntil=Math.max(quietUntil,performance.now()+70);
     const lane=Math.round(slot/2);
     const f=322+center*31+power*48;
     tap(f*.71,.247,lane);
     strike(f*.83,f*1.53,.104,.267,.008,false,.004,lane);
     if(power||center===4){
      strike(261,109,.168,.225,0,false,.005,lane);
      strike(f*1.65,f*2.61,.148,.138,.039,false,.01,lane);
      if(power===2)strike(1370,3420,.19,.216,.017,true,.029,lane);
     }
    });
   },
   level(){sound('level',750,()=>{
    strike(196,126,.34,.28);
    strike(630,2450,.55,.27,0,true,.103);
    sparkle(7);
   })},
   destroy(){closed=true;button.remove();if(ctx)ctx.close().catch(()=>{})}
  };
 }
 window.PinballFX=Object.freeze({create});
})();
