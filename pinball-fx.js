// Short, procedurally synthesized mechanical effects. No samples, background
// track or sound until a physical gesture has unlocked the audio context.
(() => {
 'use strict';
 const key='pinball.sound';
 let on=true;
 try{on=localStorage.getItem(key)!=='off'}catch{} // sandboxed simulator
 function create(game){
  const mount=game.querySelector('.pg-sound');
  const Audio=window.AudioContext||window.webkitAudioContext;
  if(!Audio||!mount)return;
  const button=document.createElement('button');
  button.type='button';
  button.style.cssText='width:34px;height:34px;border-radius:50%;color:#bcdcef;background:#163454;border:1px solid #305477;display:grid;place-items:center;';
  mount.append(button);
  let ctx,bus,noise,closed=false;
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
     ctx=new Audio();
     bus=ctx.createGain();bus.gain.value=.37;bus.connect(ctx.destination);
     noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.45),ctx.sampleRate);
     const wave=noise.getChannelData(0);
     for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1;
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
   }catch{on=false;draw()}
  }
  function sweep(f,to,d,vol,kind='sine',delay=0){
   const t=ctx.currentTime+delay,g=ctx.createGain();
   let src,p;
   if(kind==='air'){
    src=ctx.createBufferSource();src.buffer=noise;
    const filter=ctx.createBiquadFilter();
    filter.type='bandpass';filter.Q.value=1.5;
    src.connect(filter).connect(g);p=filter.frequency;
   }else{
    src=ctx.createOscillator();src.type=kind;src.connect(g);p=src.frequency;
   }
   p.setValueAtTime(f,t);p.exponentialRampToValueAtTime(to,t+d);
   g.gain.setValueAtTime(.0001,t);
   g.gain.exponentialRampToValueAtTime(vol,t+.005);
   g.gain.exponentialRampToValueAtTime(.0001,t+d);
   g.connect(bus);src.start(t);src.stop(t+d+.008);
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
   if(bus)bus.gain.value=on ? .37 : 0;
   draw();arm();
   if(on)sound('toggle',30,()=>sweep(500,1200,.13,.18));
  };
  draw();
  return {
   arm,
   launch(){sound('launch',150,()=>{sweep(240,48,.14,.39);sweep(440,5200,.24,.43,'air');sweep(190,1100,.105,.13,'triangle')})},
   bounce(){sound('peg',69,()=>{const f=1090+Math.random()*500;sweep(f,f*.83,.06,.104);sweep(f*2.18,f*2.12,.03,.05)})},
   hit(id,won){sound(won?'result':'jelly',won?45:92,()=>{
    const f=[330,450,570][id];
    sweep(f*1.35,f*.48,.125,.255,'triangle');
    if(won){sweep(140,50,.24,.4);sweep(600,2400,.29,.22,'triangle',.032);sweep(1300,6700,.30,.51,'air')}
   })},
   land(slot,boost){sound('land',90,()=>{
    const big=slot===4||boost>1;
    sweep(210,65,.13,.26);sweep(1230,1100,.17,.17);
    if(big){sweep(2650,2360,.31,.16);sweep(970,1430,.23,.15,'triangle',.045)}
   })},
   level(){sound('level',620,()=>{sweep(145,38,.37,.46);sweep(5400,310,.42,.49,'air');sweep(350,2280,.44,.155,'triangle')})},
   destroy(){closed=true;button.remove();if(ctx)ctx.close().catch(()=>{})}
  };
 }
 window.PinballFX=Object.freeze({create});
})();
