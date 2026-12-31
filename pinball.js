(() => {
  'use strict';
  // Match the server distribution for local, uncredited practice only.
  const points = [1,2,3,5,10,5,3,2,1];
  const odds = [25,15,7,2.5,1,2.5,7,15,25];
  function practiceSlot() {
    let draw = 100 * Math.random();
    return odds.findIndex(weight => (draw -= weight) < 0);
  }
  const totalOdds = points.slice(0,5).map((value,i) =>
    '<span><b>'+value+'P</b>'+(i===4 ? odds[i] : odds[i]*2)+'%</span>').join('');
  function mount(content,{data,play,refresh}) {
    if (!window.PinballBoard || !Number.isInteger(data.pinball_balls)) {
      throw new Error('핀볼을 열려면 앱을 새로고침해 주세요.');
    }
    content.innerHTML = `
      <section class="pin-game" aria-label="국어 핀볼">
        <header class="pg-head">
          <a href="#home" aria-label="학습 홈으로"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>홈</a>
          <h1>국어 핀볼</h1>
          <strong class="pg-bank"><i aria-hidden="true"></i><span></span></strong>
        </header>
        <div class="pg-score">
          <div>
            <div class="pg-xp"><strong></strong><span></span></div>
            <progress aria-label="레벨 진행률" max="1"></progress>
          </div>
          <div class="pg-reward"><span></span><b></b></div>
        </div>
        <canvas width="360" height="350" role="img" aria-label="핀볼 게임판. 왼쪽부터 1, 2, 3, 5, 10, 5, 3, 2, 1점"></canvas>
        <p role="status" class="pg-notice" aria-atomic="true"></p>
        <div class="pg-controls">
          <button type="button" class="pg-launch"></button>
          <button type="button" class="pg-batch"></button>
          <button type="button" class="pg-skip" hidden>결과 바로 보기</button>
        </div>
        <details>
          <summary>점수별 확률과 공 받는 법<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
          <div class="pg-odds">${totalOdds}</div>
          <p>같은 점수는 양쪽 칸의 확률을 합쳐 표시했어요.</p>
        </details>
      </section>`;
    const game = content.firstElementChild;
    const el = selector => game.querySelector(selector);
    const board = window.PinballBoard.create(el('canvas'));
    const launch = el('.pg-launch'), batch = el('.pg-batch'), skip = el('.pg-skip');
    const notice = el('.pg-notice'), tally = el('.pg-reward b'), label = el('.pg-reward span');
    const bank = el('.pg-bank span'), meter = el('progress');
    let closed = false, busy = false, pending = null;
    const balls = () => data.pinball_balls;
    function showScore() {
      const {level,xp,thresholds} = data;
      const goal = thresholds[level];
      el('.pg-xp strong').textContent = 'Lv. '+level;
      el('.pg-xp span').textContent = goal ? xp+' / '+goal+'P' : '누적 '+xp+'P';
      meter.value = goal ? Math.max(0, Math.min(1,xp/goal)) : 1;
      meter.setAttribute('aria-valuetext', goal ? '다음 레벨까지 '+Math.max(0,goal-xp)+'P' : '최고 레벨');
      bank.textContent = '공 '+balls()+'개';
    }
    function ready() {
      busy = false;
      skip.hidden = true;
      launch.disabled = batch.disabled = launch.hidden = false;
      launch.textContent = pending ? '결과 다시 확인' : balls() ? '공 1개 발사' : '연습하기 · 포인트 없음';
      batch.hidden = balls() < 2 || !!pending;
      batch.textContent = Math.min(50,balls())+'개 한 번에';
    }
    function reset() {
      showScore();
      tally.textContent = balls() ? '+0P' : '–';
      label.textContent = balls() ? '획득 포인트' : '연습 모드';
      notice.textContent = balls() ? '공이 들어간 칸의 점수만큼 포인트를 받아요.' : '문제를 풀면 한 문항당 공 1개를 받아요.';
      ready();
    }
    async function drop(count) {
      if (busy || closed) return;
      busy = true;
      launch.disabled = batch.disabled = true;
      notice.classList.remove('pg-up');
      const practice = !balls(), level = data.level;
      let result;
      if (practice) {
        result = {slots:[practiceSlot()]};
      } else {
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
      }
      let earned = 0, landed = 0;
      const total = result.slots.length;
      bank.textContent = '공 '+(practice ? balls() : result.growth.pinball_balls)+'개';
      label.textContent = practice ? '연습 모드' : '획득 포인트';
      tally.textContent = practice ? '–' : '+0P';
      notice.textContent = practice ? '연습 중 · 포인트 없음' : '공 '+total+'개 발사!';
      if (total > 1) {
        launch.hidden = batch.hidden = true;
        skip.hidden = false;
      }
      try {
        await board.play(result.slots,{
          reducedMotion:window.matchMedia('(prefers-reduced-motion: reduce)').matches,
          onLand(slot) {
            if (closed) return;
            earned += points[slot];
            landed++;
            tally.textContent = practice ? earned+'점' : '+'+earned+'P';
            if (total>1) skip.textContent = '결과 바로 보기  ·  '+landed+' / '+total;
          }
        });
      } catch {
        // The award has already been recorded. Never replay a completed
        // request to recover from an interrupted animation.
      }
      if (closed) return;
      skip.textContent = '결과 바로 보기';
      if (practice) {
        const score = points[result.slots[0]];
        tally.textContent = score+'점';
        notice.textContent = '연습 결과 '+score+'점 · 포인트 없음';
      } else {
        data = result.growth;
        showScore();
        tally.textContent = '+'+result.points+'P';
        const up = data.level > level;
        notice.classList.toggle('pg-up',up);
        notice.textContent = (up ? 'Lv. '+data.level+' 달성!  ·  ' : '공 '+total+'개로 ')+result.points+'P 획득';
      }
      ready();
    }
    launch.onclick = () => drop(1);
    batch.onclick = () => drop(Math.min(50,balls()));
    skip.onclick = () => board.finish();
    reset();
    return () => {
      closed = true;
      launch.onclick = batch.onclick = skip.onclick = null;
      board.destroy();
    };
  }
  window.Pinball = Object.freeze({mount});
})();
