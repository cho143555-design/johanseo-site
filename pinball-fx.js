// Wooden toys, glass ornaments and brushed snow. Only the launch or sound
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
     bus=ctx.createGain();bus.gain.value=volume;bus.connect(ctx.destination);
     noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.8),ctx.sampleRate);
     const wave=noise.getChannelData(0);
     for(let i=0;i<wave.length;i++)wave[i]=Math.random()*2-1;
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
   }catch{on=false;draw()}
  }
  // Damped resonances and filtered friction share a smooth attack and decay.
  // Set every delay on the audio clock so destroy() also stops pending bursts.
  function strike(f,to,d,vol,delay=0,air=false,attack=.0025){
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
   g.connect(bus);src.start(t);src.stop(t+d+.008);
  }
  function wood(f,vol,delay=0){
   strike(f,f*.89,.119,vol,delay);
   strike(f*2.64,f*2.59,.065,vol*.46,delay);
   strike(f*4.3,f*3.7,.041,vol*.65,delay,true);
  }
  // Unequal partials give a light glass tap rather than a pitched chime.
  function glass(vol,delay=0){
   const f=1250+Math.random()*670;
   strike(f,f*.997,.345,vol,delay);
   strike(f*1.54,f*1.54,.215,vol*.58,delay);
   strike(f*2.43,f*2.43,.121,vol*.26,delay);
  }
  function sparkle(count){
   strike(1720,860,count>3 ? .62 : .32,.19,0,true,.042);
   let delay=0;
   for(let i=0;i<count;i++){
    glass(.108*(1-.63*i/count),delay);
    delay+=.036+Math.random()*.105;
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
   if(bus)bus.gain.value=on ? volume : 0;
   draw();arm();
   if(on)sound('toggle',30,()=>glass(.096));
  };
  draw();
  return {
   arm,
   launch(){sound('launch',150,()=>{
    wood(263,.31);
    wood(404,.17,.034);
    strike(420,1850,.285,.25,.018,true,.05);
   })},
   bounce(){sound('peg',85,()=>wood(490+Math.random()*220,.085))},
   hit(id,won){sound(won?'result':'jelly',won?90:112,()=>{
    const f=[435,566,685][id]||435;
    strike(f,f*.48,.129,.21);
    strike(f*1.86,f*.95,.062,.06);
    if(won)sparkle(3);
    else glass(.047,.018);
   })},
   land(slot,boost){sound('land',112,()=>{
    wood(282,.265);
    glass(.075,.024);
    if(slot===4||boost>1)sparkle(2);
   })},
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
