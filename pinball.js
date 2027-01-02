(() => {
  'use strict';
  const batchLimit = 10;
  const jellyNames = ['공 10개 추가', '같은 공 5배', '같은 공 10배'];
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clearCelebration;

  // One tap-to-dismiss layer shared by grading and Plinko.
  function celebrate(level) {
    clearCelebration?.();
    if (!Number.isInteger(level) || level < 2 || level > 10 || typeof document==='undefined') return;
    const still = reduced();
    const layer = document.createElement('div');
    layer.className = 'pg-levelup';
    layer.setAttribute('role','status');
    layer.setAttribute('aria-label','레벨 '+level+' 달성. 수업시간에 선물 증정!');
    // Both entry points use the live playfield scenery, even outside the game.
    layer.innerHTML = `
      <div class="pg-land" aria-hidden="true"></div>
      <div class="pg-prize" aria-hidden="true">
        <div class="pg-halo"></div>
        <svg class="pg-present" viewBox="0 0 340 320" fill="none" stroke="var(--pl-ink)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">
          <defs>
            <linearGradient id="pg-foil" x2="0" y2="1">
              <stop stop-color="#fff7b4"/><stop offset=".28" stop-color="var(--pl-light)"/>
              <stop offset=".72" stop-color="var(--pl-gold)"/><stop offset="1" stop-color="#f28c3a"/>
            </linearGradient>
            <linearGradient id="pg-paper" x2=".1" y2="1">
              <stop stop-color="var(--pl-wrap-hi)"/><stop offset="1" stop-color="var(--pl-wrap)"/>
            </linearGradient>
            <radialGradient id="pg-magic">
              <stop stop-color="#fffde0"/><stop offset=".4" stop-color="var(--pl-light)" stop-opacity=".72"/>
              <stop offset="1" stop-color="var(--pl-gold)" stop-opacity="0"/>
            </radialGradient>
          </defs>
          <ellipse cx="171" cy="301" rx="84" ry="8" fill="var(--pl-ink)" opacity=".45" stroke="none"/>
          <g class="pg-parcel">
            <path d="M97 207L157 188Q161 187 166 188L244 202L253 275Q253 280 248 282L190 299Q185 301 179 300L110 288Q104 287 104 281Z" fill="url(#pg-paper)"/>
            <path d="M97 207L157 188Q161 187 166 188L244 202L185 222Z" fill="var(--pl-wrap-deep)"/>
            <path d="M105 207L162 191L188 198L184 216Z" fill="var(--pl-wrap)" stroke="none"/>
            <path d="M120 208Q158 181 225 207L184 221Z" fill="var(--pl-light)" stroke="none"/>
            <g class="pg-beam" stroke="none">
              <path d="M150 220L88 127L178 200L189 87L198 201L256 133L213 215Z" fill="var(--pl-light)" opacity=".52"/>
              <ellipse cx="177" cy="204" rx="108" ry="72" fill="url(#pg-magic)"/>
            </g>
            <path d="M97 207L185 222L190 297Q186 301 179 300L110 288Q104 287 104 281Z" fill="url(#pg-paper)"/>
            <path d="M185 222L244 202L253 275Q253 280 248 282L190 299Z" fill="var(--pl-wrap-deep)"/>
            <path d="M105 213L177 226M107 219L109 250" stroke="var(--pl-wrap-shine)" stroke-width="3.5"/>
            <path d="M108 274L188 287L249 268L250 278L188 297L108 285Z" fill="var(--pl-ink)" opacity=".18" stroke="none"/>
            <path d="M128 213L153 217L159 296L134 292Z" fill="url(#pg-foil)" stroke-width="3"/>
            <path d="M134 219L138 273" stroke="#fff7b5" stroke-width="3"/>
            <path d="M205 216L224 209L233 287L213 293Z" fill="var(--pl-gold)" stroke-width="3"/>
            <path d="M210 218L214 259" stroke="var(--pl-light)" stroke-width="3"/>
            <g fill="#fff5d6" stroke="none">
              <path d="M117 235Q118 245 125 246Q118 248 118 257Q116 248 110 247Q116 245 117 235M170 248Q172 260 180 262Q172 263 171 275Q169 265 162 263Q169 260 170 248Z"/>
              <circle cx="173" cy="238" r="3.3"/><circle cx="120" cy="273" r="3.1"/><circle cx="238" cy="248" r="2.8"/><circle cx="201" cy="274" r="3"/>
            </g>
          </g>
          <g class="pg-box-top">
            <path d="M89 186L156 166Q161 164 166 165L250 180L254 205L186 227L92 210Z" fill="url(#pg-paper)"/>
            <path d="M89 186L183 202L250 180L254 205L186 227L92 210Z" fill="var(--pl-wrap-deep)"/>
            <path d="M89 186L183 202L186 227L92 210Z" fill="url(#pg-paper)"/>
            <path d="M95 192L176 206" stroke="var(--pl-wrap-shine)" stroke-width="3"/>
            <path d="M207 194L228 187L231 212L210 219Z" fill="var(--pl-gold)" stroke-width="3"/>
            <path d="M121 192L149 196L152 221L124 216Z" fill="url(#pg-foil)" stroke-width="3"/>
            <path d="M166 183L130 193L107 188L155 176L144 166L167 165L191 181L228 187L207 194Z" fill="var(--pl-gold)" stroke-width="3"/>
            <path d="M172 180C106 190 88 153 108 139C127 126 157 148 172 180Z" fill="url(#pg-foil)"/>
            <path d="M160 177Q123 164 116 172C104 156 128 146 160 177Z" fill="#de6f35" stroke-width="2.8"/>
            <path d="M167 179C180 138 206 121 224 141C244 164 197 182 167 179Z" fill="url(#pg-foil)"/>
            <path d="M182 171C200 152 218 148 219 161Q207 172 182 171Z" fill="#de6f35" stroke-width="2.8"/>
            <path d="M156 166Q163 161 174 164Q182 165 181 176L178 185Q175 189 161 187Q153 186 154 178Z" fill="url(#pg-foil)"/>
            <path d="M111 146Q122 137 138 147M199 143Q211 134 218 143M161 171L167 169" stroke="#fffad5" stroke-width="4"/>
          </g>
        </svg>
        <div class="pg-promotion">
          <span>${level===10?'최고 레벨 달성!':'레벨 업!'}</span>
          <strong><small>Lv.</small> ${level}</strong>
        </div>
        <b class="pg-gift-text">수업시간에 선물 증정!</b>
      </div>`;
    const prize = layer.querySelector('.pg-prize');
    if (!still) {
      // Small hand-placed glints frame the number, clear of the text.
      const stars = [[13,26,18],[86,18,14],[76,7,7],[90,48,24],[10,50,7],
        [76,54,12],[65,48,8],[23,11,10],[33,47,9],[81,80,13],[20,86,10],[47,56,17]];
      stars.forEach(([x,y,size],i)=>{
        const spark = document.createElement('i');
        spark.className='pg-spark';
        spark.style.cssText='left:'+x+'%;top:'+y+'%;width:'+(size/3.4)+'%;--delay:'+(385+i%5*86)+'ms';
        prize.append(spark);
      });
    }
    layer.addEventListener('click',clear);
    document.body.append(layer);
    function clear() {
      clearTimeout(timer);
      layer.removeEventListener('click',clear);
      layer.remove();
      window.removeEventListener('hashchange',clear);
      window.removeEventListener('pagehide',clear);
      if (clearCelebration===clear) clearCelebration = null;
    }
    const timer = setTimeout(clear,3100);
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
