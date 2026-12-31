(() => {
  'use strict';
  const batchLimit = 10;
  const jellyNames = ['공 10개 추가', '같은 공 5배', '같은 공 10배'];
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clearCelebration;

  // One transient, non-interactive layer for both the game and the grading page.
  function celebrate(level) {
    clearCelebration?.();
    if (!Number.isInteger(level) || level < 2 || level > 10 || typeof document==='undefined') return;
    const still = reduced();
    const layer = document.createElement('div');
    layer.className = 'pg-levelup';
    layer.setAttribute('role','status');
    layer.setAttribute('aria-label','레벨 '+level+' 달성');
    layer.innerHTML = `
      <div class="pg-orbit" aria-hidden="true">
        <div class="pg-ripple"></div>
        <div class="pg-medal">
          <div class="pg-rise"><i></i><i></i></div>
          <span>레벨 업!</span>
          <strong><small>Lv.</small>${level}</strong>
          <b>${level===10?'최고 레벨 달성':'레벨업 선물 획득'}</b>
        </div>
      </div>`;
    const orbit = layer.firstElementChild;
    if (!still) {
      // Give each piece of confetti its own direction and speed.
      for (let i=0;i<60;i++) {
        const star = document.createElement('i');
        const type = i%5;
        star.className = 'pg-fleck '+(type===0?'pg-glint':type===1?'pg-streak':'pg-chip');
        const angle = (i*137.508 + Math.random()*10)*Math.PI/180;
        const distance = 56 + Math.random()*68;
        star.style.setProperty('--paper',['#ffcf53','#ff675b','#46d09c','#fff9cc'][i%4]);
        star.style.setProperty('--dx',(distance*Math.cos(angle)).toFixed(1)+'%');
        star.style.setProperty('--dy',(distance*Math.sin(angle)).toFixed(1)+'%');
        star.style.setProperty('--spin',Math.round(100+Math.random()*420)+'deg');
        star.style.setProperty('--delay',Math.round(70+Math.random()*370)+'ms');
        star.style.setProperty('--time',Math.round(1000+Math.random()*940)+'ms');
        orbit.append(star);
      }
    }
    document.body.append(layer);
    function clear() {
      clearTimeout(timer);
      layer.remove();
      window.removeEventListener('hashchange',clear);
      window.removeEventListener('pagehide',clear);
      if (clearCelebration===clear) clearCelebration = null;
    }
    const timer = setTimeout(clear,2500);
    window.addEventListener('hashchange',clear);
    window.addEventListener('pagehide',clear);
    clearCelebration = clear;
    return clear;
  }

  function mount(content,{data,play,refresh}) {
    if (!window.PinballBoard || !Number.isInteger(data.pinball_balls)) {
      throw new Error('플링코를 열려면 앱을 새로고침해 주세요.');
    }
    content.innerHTML = `
      <section class="pin-game" aria-label="플링코">
        <div class="pg-land" aria-hidden="true"></div>
        <header class="pg-head">
          <a href="#home" aria-label="학습 홈으로"><svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v10q0 1 1 1h4v-7h6v7h4q1 0 1-1V10"/><path d="M2 11 12 2l10 9"/></svg></a>
          <div class="pg-score">
            <div class="pg-xp"><strong></strong><span></span></div>
            <progress aria-label="레벨 진행률" max="1"></progress>
          </div>
          <strong class="pg-bank"><i aria-hidden="true"></i><span></span></strong>
          <span class="pg-sound"></span>
        </header>
        <div class="pg-playfield">
          <canvas width="360" height="350" role="img" aria-label="플링코 게임판. 왼쪽부터 1, 2, 3, 5, 10, 5, 3, 2, 1점"></canvas>
        </div>
        <p role="status" class="pg-notice" aria-atomic="true"></p>
        <div class="pg-controls">
          <a class="pg-homework" href="#book" hidden>과제 보러 가기</a>
          <button type="button" class="pg-launch" hidden disabled></button>
          <button type="button" class="pg-batch" hidden disabled></button>
          <button type="button" class="pg-skip" hidden>건너뛰기</button>
        </div>
      </section>`;
    const game = content.firstElementChild;
    const el = selector => game.querySelector(selector);
    const canvas = el('canvas');
    const board = window.PinballBoard.create(canvas);
    const fx = window.PinballFX?.create(game);
    const launch = el('.pg-launch'), batch = el('.pg-batch'), skip = el('.pg-skip');
    const notice = el('.pg-notice');
    const bank = el('.pg-bank span'), meter = el('.pg-score progress');
    if (data.personal) {
      const practice = el('.pg-homework');
      practice.href = '#personal';
      practice.textContent = data.personal.title+' 풀기';
    }
    let closed = false, busy = false, pending = null, endLevel = null;
    const balls = () => data.pinball_balls;
    function showPoints(xp,level,thresholds) {
      const goal = thresholds[level];
      el('.pg-xp strong').textContent = 'Lv. '+level;
      el('.pg-xp span').textContent = goal ? xp+' / '+goal+'P' : '누적 '+xp+'P';
      meter.value = goal ? Math.max(0, Math.min(1,xp/goal)) : 1;
      meter.setAttribute('aria-valuetext', goal ? xp+'P / '+goal+'P' : '최고 레벨');
    }
    function showScore() {
      showPoints(data.xp,data.level,data.thresholds);
      bank.textContent = '공 '+balls()+'개';
      const state = data.pinball_state;
      if (state) displayGauges(state);
    }
    function displayGauges(state) {
      board.setState(state);
      const counts = state.hits.map((n,i)=>jellyNames[i]+' '+n+'/'+state.goals[i]);
      canvas.setAttribute('aria-label','플링코 게임판. 왼쪽부터 1, 2, 3, 5, 10, 5, 3, 2, 1점. '+counts.join(', '));
    }
    function ready() {
      busy = false;
      skip.hidden = true;
      const empty = balls() < 1;
      el('.pg-homework').hidden = !empty;
      launch.disabled = launch.hidden = empty;
      launch.textContent = pending ? '결과 다시 확인' : '공 1개 발사';
      batch.disabled = batch.hidden = balls() < 2 || !!pending;
      batch.textContent = Math.min(batchLimit,balls())+'개 한 번에 던지기';
    }
    function reset() {
      showScore();
      notice.textContent = '';
      ready();
    }
    async function drop(count) {
      if (busy || closed || count < 1 || count > batchLimit || count > balls()) return;
      fx?.arm();
      endLevel?.();
      busy = true;
      launch.disabled = batch.disabled = true;
      notice.textContent = '';
      const level = data.level;
      let result;
      try {
        // Only clear the id after a known outcome. A lost response can
        // otherwise spend another batch on the next click.
        pending ??= {request_id:crypto.randomUUID(),count};
        result = await play(pending);
        if (closed) return;
        pending = null;
      } catch (error) {
        if (closed) return;
        if (error.message === '보유한 공이 부족해요.') {
          try {
            const latest = await refresh();
            if (closed) return;
            if (Number.isInteger(latest?.pinball_balls)) {
              data = latest;
              pending = null;
              reset();
              notice.textContent = '남은 공을 다시 확인했어요. 현재 '+balls()+'개예요.';
              return;
            }
          } catch { /* Keep the original request if refresh failed. */ }
        }
        if (closed) return;
        notice.textContent = '결과를 받지 못했어요. 다시 시도해 주세요.';
        ready();
        return;
      }
      let landed = 0;
      const total = result.slots.length;
      const events = result.events || [];
      // Old replay records awarded one ball and only stored the bumper ID.
      const bonus = events.map(e=>(e.awards||[]).filter(id=>id===0).length * (e.awardAt ? 10 : 1));
      const extra = bonus.reduce((sum,n)=>sum+n,0);
      const state = result.growth.pinball_state || data.pinball_state;
      const goals = state?.goals;
      const hits = state?.hits.slice();
      if (hits && result.growth.pinball_state && events.length===total && events.every(e=>e.awardAt)) {
        // Another device may have played between loading the screen and launching.
        // Rewind the confirmed end counts to the exact start of this batch.
        for (const e of events) for (const id of e.hits) hits[id]=(hits[id]+goals[id]-1)%goals[id];
        displayGauges({hits,goals});
      }
      let balance = result.growth.pinball_balls - extra;
      bank.textContent = '공 '+balance+'개';
      // Reconstruct only the display. The server has already committed the
      // exact total, including any other device's earlier credit.
      const final = result.growth, floors = final.thresholds || data.thresholds;
      let shown = final.xp - result.points, shownLevel = Math.min(level, final.level);
      let pulse;
      if (total > 1) {
        launch.hidden = batch.hidden = true;
        skip.hidden = false;
      }
      const still = reduced();
      try {
        await board.play(result.slots,{
          events, reducedMotion:still,
          onLaunch:(_,side)=>{if(!closed && !still && !skip.disabled)fx?.launch(side)},
          onBounce:(_,force,y,kicker)=>{if(!closed && !still && !skip.disabled)fx?.bounce(force,y,kicker)},
          // Animate the server's recorded awards at each point of contact.
          onHit(id,index,awarded,count) {
            if (closed || !events[index]) return;
            if (awarded && id===0) {
              balance+=bonus[index];
              bank.textContent = '공 '+balance+'개';
              if (!still && !skip.disabled) el('.pg-bank').animate?.([{}, {transform:'scale(1.10)',color:'#a5ffda',offset:.3}, {}],{duration:440});
            }
            if (still || skip.disabled) return;
            fx?.hit(id,!!awarded,count);
          },
          onLand(slot,index,points) {
            if (closed) return;
            if (!still && !skip.disabled) {
              fx?.land(slot,events[index]?.boost || 1);
              if (Number.isFinite(shown) && Number.isInteger(points)) {
                shown = Math.min(final.xp,shown+points);
                // Never unlock a level until the homework gate also permits it.
                while (shownLevel<final.level && shown>=floors[shownLevel]) shownLevel++;
                showPoints(shown,shownLevel,floors);
                pulse?.cancel();
                pulse = el('.pg-xp span').animate?.([
                  {color:'#fff49b',transform:'scale('+(points>=10?1.16:1.08)+')'},
                  {color:'#fffef7',transform:'scale(1)'}
                ],{duration:points>=10?320:190,easing:'ease-out'});
              }
            }
            landed++;
            if (total>1) skip.textContent = '건너뛰기  ·  '+landed+' / '+total;
          }
        });
      } catch {
        // The award has already been recorded. Never replay a completed
        // request to recover from an interrupted animation.
      }
      if (closed) return;
      skip.textContent = '건너뛰기';
      skip.disabled = false;
      data = result.growth;
      showScore();
      const up = data.level > level;
      ready();
      if (up) {endLevel = celebrate(data.level);fx?.level()}
    }
    launch.onclick = () => drop(1);
    batch.onclick = () => drop(Math.min(batchLimit,balls()));
    skip.onclick = () => {skip.disabled = true;board.finish()};
    reset();
    return () => {
      closed = true;
      endLevel?.();
      launch.onclick = batch.onclick = skip.onclick = null;
      fx?.destroy();
      board.destroy();
    };
  }
  window.Pinball = Object.freeze({mount,celebrate});
})();
