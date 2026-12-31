(() => {
  'use strict';
  const points = [1,2,3,5,10,5,3,2,1];
  const odds = [25,15,7,2.5,1,2.5,7,15,25];
  const totalOdds = points.slice(0,5).map((value,i) =>
    '<span><b>'+value+'P</b>'+(i===4 ? odds[i] : odds[i]*2)+'%</span>').join('');
  const labels = ['공 +10','×5','×10'];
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
      throw new Error('핀볼을 열려면 앱을 새로고침해 주세요.');
    }
    content.innerHTML = `
      <section class="pin-game" aria-label="국어 핀볼">
        <div class="pg-land" aria-hidden="true">
          ${Array.from({length:25},(_,i)=>`<i style="left:${(i*43+3)%100}%;animation-delay:-${i*1.73}s;animation-duration:${8+(i*17)%11}s"></i>`).join('')}
        </div>
        <header class="pg-head">
          <a href="#home" aria-label="학습 홈으로"><svg viewBox="0 0 24 24" aria-hidden="true" width="24" height="24" fill="#fff5cf" stroke="#572f34" stroke-width="1.6" stroke-linejoin="round"><path d="M4 11v10h6v-6h4v6h6V10L12 3Z"/><path d="M1 10 12 1l11 9-2.3 2.8L12 6l-8.8 7Z"/></svg></a>
          <div class="pg-score">
            <div class="pg-xp"><strong></strong><span></span></div>
            <progress aria-label="레벨 진행률" max="1"></progress>
          </div>
          <strong class="pg-bank"><i aria-hidden="true"></i><span></span></strong>
          <span class="pg-sound"></span>
        </header>
        <div class="pg-festival">
          <h1>국어 핀볼</h1>
          <div class="pg-condition" hidden></div>
        </div>
        <div class="pg-playfield">
          <div class="pg-reward"><span>획득</span><b></b></div>
        <canvas width="360" height="350" role="img" aria-label="핀볼 게임판. 왼쪽부터 1, 2, 3, 5, 10, 5, 3, 2, 1점"></canvas>
        <div class="pg-jellies" role="group" aria-label="원형 보너스" hidden>
          ${labels.map((label,i)=>`<div class="pg-jelly pg-j${i}">
            <i aria-hidden="true"></i><b>${label}</b><span></span>
            <progress aria-label="${jellyNames[i]}"></progress>
            <em aria-hidden="true">${i===0?'공 +10개!':label+' 달성!'}</em>
          </div>`).join('')}
        </div>
        </div>
        <div class="pg-feedback">
          <p role="status" class="pg-notice" aria-atomic="true"></p>
          <p class="pg-recap" role="status" aria-atomic="true" hidden></p>
        </div>
        <div class="pg-controls">
          <a class="pg-homework" href="#book" hidden>과제 보러 가기</a>
          <button type="button" class="pg-launch" hidden disabled></button>
          <button type="button" class="pg-batch" hidden disabled></button>
          <button type="button" class="pg-skip" hidden>결과 바로 보기</button>
        </div>
        <details class="pg-guide">
          <summary>놀이 방법과 점수<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
          <div class="pg-rules">
            <p>게이지는 12시부터 시계 방향으로 차요. 공 하나로 원마다 한 칸씩만 채울 수 있어요. 같은 원에 또 닿아도 한 번만 세요.</p>
            <p>여섯 칸을 채우면 보너스가 터지고 게이지가 초기화돼요. 초록색은 <b>공 10개</b>를 더 주고, 파란색 <b>×5</b>와 빨간색 <b>×10</b>은 마지막 칸을 채운 공에 바로 적용돼요. 한 공이 두 배수를 모두 얻으면 더 큰 배수인 ×10만 적용돼요.</p>
          </div>
          <div class="pg-odds">${totalOdds}</div>
          <p>같은 점수는 양쪽 칸의 확률을 합쳐 표시했어요.</p>
          <p>배정 과제는 처음 제출할 때 과제당 <b>공 30개</b>를 받아요. 문학 퀴즈, 사자성어, 음운 변동은 처음 푼 문제마다 <b>공 1개</b>를 받아요. 북마크 복습은 문항마다 하루 1개씩 받아요.</p>
        </details>
      </section>`;
    const game = content.firstElementChild;
    const el = selector => game.querySelector(selector);
    const board = window.PinballBoard.create(el('canvas'));
    const fx = window.PinballFX?.create(game);
    const launch = el('.pg-launch'), batch = el('.pg-batch'), skip = el('.pg-skip');
    const notice = el('.pg-notice'), tally = el('.pg-reward b'), recap = el('.pg-recap');
    const bank = el('.pg-bank span'), meter = el('.pg-score progress');
    let closed = false, busy = false, pending = null, endLevel = null;
    const balls = () => data.pinball_balls;
    function showScore() {
      const {level,xp,thresholds} = data;
      const goal = thresholds[level];
      el('.pg-xp strong').textContent = 'Lv. '+level;
      el('.pg-xp span').textContent = goal ? xp+' / '+goal+'P' : '누적 '+xp+'P';
      meter.value = goal ? Math.max(0, Math.min(1,xp/goal)) : 1;
      const condition = el('.pg-condition');
      const needsHomework = level === 1 && data.level2_required > 0;
      condition.hidden = !needsHomework;
      condition.textContent = needsHomework ? 'Lv. 2 조건 · 과제 제출 '+(data.level2_homeworks || 0)+' / '+data.level2_required+'개' : '';
      meter.setAttribute('aria-valuetext', goal ? xp+'P / '+goal+'P' : '최고 레벨');
      bank.textContent = '공 '+balls()+'개';
      const state = data.pinball_state;
      el('.pg-rules').hidden = el('.pg-jellies').hidden = !state;
      if (state) displayGauges(state);
    }
    function displayGauges(state) {
      board.setState(state);
      state.hits.forEach((count,i)=>counter(i,count,state.goals[i]));
    }
    function counter(i,value,goal) {
      const prefix = '.pg-j'+i;
      el(prefix+' span').textContent = value+'/'+goal;
      el(prefix).classList.toggle('pg-charged',value===goal-1);
      const progress = el(prefix+' progress');
      progress.max = goal;
      progress.value = value;
      progress.setAttribute('aria-valuetext',goal+'번 중 '+value+'번');
    }
    function ready() {
      busy = false;
      skip.hidden = true;
      const empty = balls() < 1;
      el('.pg-homework').hidden = !empty;
      launch.disabled = launch.hidden = empty;
      launch.textContent = pending ? '결과 다시 확인' : '공 1개 발사';
      batch.disabled = batch.hidden = balls() < 2 || !!pending;
      batch.textContent = Math.min(50,balls())+'개 한 번에';
    }
    function prompt() {
      if (!balls()) return '과제 1개에 공 30개 · 퀴즈 1문제에 공 1개';
      const s = data.pinball_state;
      if (!s) return '공이 들어간 칸의 점수만큼 포인트를 받아요.';
      const near = labels.filter((_,i)=>s.hits[i]===s.goals[i]-1);
      return near.length ? near.join(' · ')+' 한 번만 더!' : '공 6개로 같은 원을 맞히면 보너스!';
    }
    function reset() {
      showScore();
      tally.textContent = '+0P';
      notice.textContent = prompt();
      ready();
    }
    async function drop(count) {
      if (busy || closed || count < 1 || count > balls()) return;
      fx?.arm();
      endLevel?.();
      busy = true;
      launch.disabled = batch.disabled = true;
      notice.classList.remove('pg-up');
      recap.hidden = true;
      const level = data.level;
      let result;
      notice.textContent = '공을 준비하고 있어요…';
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
      let earned = 0, landed = 0;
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
      tally.textContent = '+0P';
      notice.textContent = '공 '+total+'개 발사!';
      if (total > 1) {
        launch.hidden = batch.hidden = true;
        skip.hidden = false;
      }
      const still = reduced();
      try {
        await board.play(result.slots,{
          events, reducedMotion:still,
          onLaunch:()=>{if(!closed && !still && !skip.disabled)fx?.launch()},
          onBounce:()=>{if(!closed && !still && !skip.disabled)fx?.bounce()},
          // Animate the server's recorded awards at each point of contact.
          onHit(id,index,awarded) {
            if (closed || !hits || !goals[id] || !events[index]) return;
            hits[id] = awarded ? 0 : (hits[id]+1)%goals[id];
            counter(id,hits[id],goals[id]);
            if (awarded && id===0) {
              balance+=bonus[index];
              bank.textContent = '공 '+balance+'개';
              if (total===1) notice.textContent='공 +'+bonus[index]+'개!';
            }
            if (awarded && total===1 && id>0 && events[index].boost===(id===1?5:10)) {
              notice.textContent = '이번 공 ×'+events[index].boost+' 적용!';
            }
            if (still || skip.disabled) return;
            fx?.hit(id,!!awarded);
            const cell = el('.pg-j'+id);
            cell.animate?.([{backgroundColor:awarded?'#ffffffa1':'#ffffff54',transform:'scale(1.04)'},{}],{duration:270});
            if (awarded) {
              const badge = el('.pg-j'+id+' em');
              badge.getAnimations?.().forEach(a=>a.cancel());
              badge.animate?.([
                {opacity:0,transform:'translate(-50%,20%) scale(.65)'},
                {opacity:1,transform:'translate(-50%,-15%) scale(1.1)',offset:.2},
                {opacity:1,transform:'translate(-50%,-20%)',offset:.76},
                {opacity:0,transform:'translate(-50%,-55%)'}
              ],{duration:1150,easing:'ease-out'});
            }
          },
          onLand(slot,index) {
            if (closed) return;
            const boost = events[index]?.boost || 1;
            earned += points[slot]*boost;
            if (!still && !skip.disabled) {
              fx?.land(slot,boost);
              if (slot===4 || boost>1) {
                const color = boost===10 ? '#ef452c' : boost===5 ? '#3f63b4' : '#dd7d11';
                tally.animate?.([
                  {transform:'scale(1)',color:'#fff'},
                  {transform:'scale(1.22)',textShadow:'0 2px 0 '+color,color:'#fff',offset:.22},
                  {transform:'scale(1)',textShadow:'0 0 0 transparent'}
                ],{duration:540,easing:'ease-out'});
                el('.pg-reward').animate?.([
                  {transform:'translateY(0)'},
                  {transform:'translateY(-5px)',offset:.35},
                  {transform:'translateY(0)'}
                ],{duration:380,easing:'ease-out'});
              }
            }
            landed++;
            tally.textContent = '+'+earned+'P';
            if (total>1) skip.textContent = '결과 바로 보기  ·  '+landed+' / '+total;
          }
        });
      } catch {
        // The award has already been recorded. Never replay a completed
        // request to recover from an interrupted animation.
      }
      if (closed) return;
      skip.textContent = '결과 바로 보기';
      skip.disabled = false;
      data = result.growth;
      showScore();
      tally.textContent = '+'+result.points+'P';
      const up = data.level > level;
      notice.classList.toggle('pg-up',up);
      notice.textContent = (up ? 'Lv. '+data.level+' 달성! · ' : '공 '+total+'개로 ')+result.points+'P 획득';
      const parts = [];
      if (extra) parts.push('공 +'+extra+'개');
      for (const boost of [5,10]) {
        const times = events.filter(e=>e.boost===boost).length;
        if (times) parts.push(total===1 ? points[result.slots[0]]+'P ×'+boost+' = '+result.points+'P' : '×'+boost+' '+times+'회');
      }
      recap.textContent = parts.join(' · ');
      recap.hidden = !parts.length;
      ready();
      if (up) {endLevel = celebrate(data.level);fx?.level()}
    }
    launch.onclick = () => drop(1);
    batch.onclick = () => drop(Math.min(50,balls()));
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
