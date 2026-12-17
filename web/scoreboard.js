// 서버가 확정한 대회 점수를 PC와 휴대폰에 표시한다. 숫자 애니메이션은 표시만 바꾼다.
function setupScoreboard(ws, role, getName) {
  const overlay = document.createElement('div');
  overlay.className = 'scoreboard-overlay';
  overlay.hidden = true;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', '대회 점수');
  overlay.innerHTML = '<div class="scoreboard-fireworks" aria-hidden="true">' +
    '<i class="scoreboard-burst burst-one"></i><i class="scoreboard-burst burst-two"></i>' +
    '<i class="scoreboard-burst burst-three"></i><i class="scoreboard-burst burst-four"></i></div>' +
    '<section class="scoreboard-card">' +
    '<p class="scoreboard-brand"><span>Relay</span> <span>Mini</span></p>' +
    '<p class="scoreboard-kicker"></p><h2 class="scoreboard-title" aria-live="polite"></h2>' +
    '<p class="scoreboard-subtitle"></p><div class="scoreboard-winners" hidden></div>' +
    '<div class="scoreboard-rows"></div><p class="scoreboard-footer"></p></section>';
  document.body.appendChild(overlay);

  const kicker = overlay.querySelector('.scoreboard-kicker');
  const title = overlay.querySelector('.scoreboard-title');
  const subtitle = overlay.querySelector('.scoreboard-subtitle');
  const winnersEl = overlay.querySelector('.scoreboard-winners');
  const rowsEl = overlay.querySelector('.scoreboard-rows');
  const footer = overlay.querySelector('.scoreboard-footer');
  let data = null, mode = null, endAt = 0, startedAt = 0, timer = null, frame = null, values = [];
  const animateMs = 1800;
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const number = value => Number(value || 0).toLocaleString('ko-KR');
  let scoreAudio = null, scoreSound = null, celebrationMusic = null;

  // Create/resume audio only in a real user gesture, before a later server event.
  function unlockScoreAudio() {
    if (role === 'host') return;
    try {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      if (!scoreAudio || scoreAudio.state === 'closed') scoreAudio = new Context();
      if (scoreAudio.state !== 'running' && typeof scoreAudio.resume === 'function') {
        const resumed = scoreAudio.resume();
        if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
      }
    } catch (_) { /* Sound is optional; scoring must still work. */ }
  }
  if (role !== 'host' && typeof document.addEventListener === 'function') {
    document.addEventListener('pointerdown', unlockScoreAudio, true);
    document.addEventListener('touchend', unlockScoreAudio, true);
    document.addEventListener('keydown', unlockScoreAudio, true);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { stopScoreSound(); stopCelebrationMusic(); } });
  }
  function stopScoreSound() {
    const sound = scoreSound;
    scoreSound = null;
    if (!sound) return;
    try {
      const now = sound.context.currentTime;
      sound.gain.gain.cancelScheduledValues(now);
      sound.gain.gain.setTargetAtTime(0, now, 0.006);
      sound.osc.stop(now + 0.03);
    } catch (_) { /* Already ended or audio device unavailable. */ }
  }
  function playScoreSound() {
    if (role === 'host' || !scoreAudio || scoreAudio.state !== 'running' || document.hidden) return;
    try { if (window.localStorage && window.localStorage.getItem('party-audio-effects') === '1') return; } catch (_) {}
    let osc, gain;
    try {
      const ctx = scoreAudio, start = ctx.currentTime + 0.01;
      osc = ctx.createOscillator(); gain = ctx.createGain();
      osc.type = 'triangle';
      osc.connect(gain); gain.connect(ctx.destination);
      const notes = [523.25, 587.33, 659.25, 698.46, 783.99, 880, 987.77, 1046.5];
      for (let i = 0; i < 15; i++) {
        const at = start + i * 0.12;
        osc.frequency.setValueAtTime(notes[Math.min(notes.length - 1, Math.floor(i / 2))], at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.linearRampToValueAtTime(0.045, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.095);
      }
      const sound = {context: ctx, osc, gain};
      scoreSound = sound;
      osc.onended = () => {
        if (scoreSound === sound) scoreSound = null;
        try { osc.disconnect(); gain.disconnect(); } catch (_) {}
      };
      osc.start(start); osc.stop(start + 1.8);
    } catch (_) {
      scoreSound = null;
      try { if (osc) osc.disconnect(); if (gain) gain.disconnect(); } catch (_) {}
    }
  }

  // A short original celebration tune, generated locally; never queued after a blocked play.
  function stopCelebrationMusic() {
    const sound = celebrationMusic;
    celebrationMusic = null;
    if (!sound) return;
    for (const voice of [sound, sound.accompaniment]) {
      if (!voice) continue;
      try {
        const now = sound.context.currentTime;
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0, now, 0.01);
        voice.osc.stop(now + 0.04);
      } catch (_) {}
    }
  }
  function playCelebrationMusic(seconds) {
    if (role === 'host' || !scoreAudio || scoreAudio.state !== 'running' || document.hidden || seconds < 0.25) return;
    try { if (window.localStorage && window.localStorage.getItem('party-audio-music') === '1') return; } catch (_) {}
    let osc, gain, bass, bassGain;
    try {
      const ctx = scoreAudio, start = ctx.currentTime + 0.01;
      const duration = Math.min(seconds, 10);
      const notes = [523.25, 659.25, 783.99, 659.25, 698.46, 783.99, 880, 0,
        659.25, 698.46, 783.99, 987.77, 880, 783.99, 1046.5, 0];
      osc = ctx.createOscillator(); gain = ctx.createGain();
      osc.type = 'sine'; osc.connect(gain); gain.connect(ctx.destination);
      for (let i = 0; i * 0.25 < duration - 0.12; i++) {
        const freq = notes[i % notes.length], at = start + i * 0.25;
        if (!freq) continue;
        osc.frequency.setValueAtTime(freq, at);
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.linearRampToValueAtTime(0.035, at + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, Math.min(at + 0.19, start + duration));
      }
      bass = ctx.createOscillator(); bassGain = ctx.createGain();
      bass.type = 'triangle'; bass.connect(bassGain); bassGain.connect(ctx.destination);
      const bassNotes = [261.63, 220, 174.61, 196];
      for (let i = 0; i * 0.5 < duration - 0.12; i++) {
        const at = start + i * 0.5;
        bass.frequency.setValueAtTime(bassNotes[Math.floor(i / 2) % bassNotes.length], at);
        bassGain.gain.setValueAtTime(0.0001, at);
        bassGain.gain.linearRampToValueAtTime(0.012, at + 0.02);
        bassGain.gain.exponentialRampToValueAtTime(0.0001, Math.min(at + 0.38, start + duration));
      }
      const sound = {context: ctx, osc, gain, accompaniment: {osc: bass, gain: bassGain}};
      celebrationMusic = sound;
      osc.onended = () => {
        if (celebrationMusic === sound) celebrationMusic = null;
        try { osc.disconnect(); gain.disconnect(); } catch (_) {}
      };
      bass.onended = () => { try { bass.disconnect(); bassGain.disconnect(); } catch (_) {} };
      osc.start(start); bass.start(start); osc.stop(start + duration); bass.stop(start + duration);
    } catch (_) {
      celebrationMusic = null;
      try { if (osc) osc.stop(); } catch (_) {}
      try { if (bass) bass.stop(); } catch (_) {}
      try { if (osc) osc.disconnect(); if (gain) gain.disconnect(); if (bass) bass.disconnect(); if (bassGain) bassGain.disconnect(); } catch (_) {}
    }
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function stopTimers() {
    stopScoreSound(); stopCelebrationMusic();
    clearInterval(timer); timer = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  }

  function hide() {
    stopTimers(); overlay.hidden = true; data = null; mode = null; values = [];
  }

  function showWinners() {
    if (mode !== 'final') { winnersEl.hidden = true; return; }
    const winners = Array.isArray(data.winners) ? data.winners : [];
    overlay.className = 'scoreboard-overlay is-final' + (winners.length ? '' : ' is-empty') +
      (winners.length > 1 ? ' has-ties' : '') +
      (winners.length > 2 || winners.join('').length > 24 ? ' many-winners' : '');
    title.textContent = winners.length ? '축하합니다!' : '대회 종료';
    subtitle.textContent = winners.length ? '' : '모든 게임이 끝났어요.';
    subtitle.hidden = winners.length > 0;
    winnersEl.hidden = false;
    winnersEl.replaceChildren();
    const trophy = element('span', 'scoreboard-trophy');
    trophy.setAttribute('aria-hidden', 'true');
    if (winners.length) trophy.innerHTML = '<svg viewBox="0 0 160 150" focusable="false" aria-hidden="true">' +
      '<ellipse cx="80" cy="137" rx="49" ry="7" fill="#f7dbab"/>' +
      '<path d="M46 48H31c0 23 10 33 27 33M114 48h15c0 23-10 33-27 33" fill="none" stroke="#ebad42" stroke-width="9" stroke-linecap="round"/>' +
      '<path d="M47 37h66v28c0 27-13 44-33 44S47 92 47 65z" fill="#ffd05c" stroke="#e9a83e" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M54 42h52v19c0 5-1 9-2 13H56c-1-4-2-8-2-13z" fill="#ffe28e"/>' +
      '<path d="M80 51l5 10 11 2-8 8 2 11-10-5-10 5 2-11-8-8 11-2z" fill="#fff8dc"/>' +
      '<path d="M74 108v14H61v8h38v-8H86v-14" fill="#e9a83e" stroke="#e9a83e" stroke-width="4" stroke-linejoin="round"/>' +
      '<path d="M24 22l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#e98f75"/>' +
      '<path d="M137 86l3 6 6 3-6 3-3 6-3-6-6-3 6-3z" fill="#69baa8"/>' +
      '<circle cx="124" cy="21" r="4" fill="#69baa8"/><circle cx="33" cy="104" r="3" fill="#f0ba54"/>' +
      '</svg>';
    else trophy.textContent = '🌿';
    winnersEl.appendChild(trophy);
    const label = winners.length === 0 ? '우승자 없음' : winners.length > 1 ? '공동 우승' : '최종 우승';
    const detail = winners.length ? winners.join(' · ') : '현재 참가 중인 플레이어가 없어요';
    const text = element('div', 'scoreboard-winner-text');
    text.appendChild(element('strong', 'scoreboard-winner-label', label));
    text.appendChild(element('span', 'scoreboard-winner-names', detail));
    winnersEl.appendChild(text);
  }

  function renderRows() {
    rowsEl.replaceChildren(); values = [];
    if (mode === 'final') { showWinners(); return; }
    const standings = Array.isArray(data.standings) ? data.standings : [];
    const roundScores = data.scores || {};
    const me = role === 'player' ? getName() : null;
    for (const entry of standings) {
      const active = entry.connected === true;
      const row = element('div', 'scoreboard-row' + (active ? '' : ' is-left') + (entry.name === me ? ' is-me' : ''));
      const rankText = active ? (mode === 'round' && !reduceMotion ? '…' : entry.rank + '위') : '이탈';
      const rank = element('div', 'scoreboard-rank' + (entry.rank === 1 ? ' is-first' : ''), rankText);
      const identity = element('div', 'scoreboard-identity');
      const name = element('strong', 'scoreboard-name', entry.name);
      identity.appendChild(name);
      if (entry.name === me) identity.appendChild(element('span', 'scoreboard-me', '나'));
      const stateText = active ? (mode === 'round' && !reduceMotion ? '점수 합산 중' : (entry.rank === 1 ? '현재 1위' : '대회 참가 중')) : '순위 제외 · 점수 보존';
      const state = element('span', 'scoreboard-state', stateText);
      identity.appendChild(state);
      const points = element('div', 'scoreboard-points');
      const score = Number(entry.score) || 0;
      const earned = mode === 'round' ? Number(roundScores[entry.name] || 0) : 0;
      const gain = mode === 'round' ? element('span', 'scoreboard-gain', '+0') : null;
      const total = element('strong', 'scoreboard-total', number(mode === 'round' ? score - earned : score) + '점');
      if (gain) points.appendChild(gain);
      points.appendChild(total);
      row.append(rank, identity, points); rowsEl.appendChild(row);
      values.push({total, gain, score, earned, rank, state, active, placement: entry.rank});
    }
    if (!standings.length) rowsEl.appendChild(element('p', 'scoreboard-empty', '참가자 기록이 없어요.'));
    showWinners();
  }

  function updateValues(progress) {
    const eased = 1 - Math.pow(1 - progress, 3);
    for (const item of values) {
      const added = Math.round(item.earned * eased);
      item.total.textContent = number(item.score - item.earned + added) + '점';
      if (item.gain) item.gain.textContent = '+' + number(added);
      if (item.active) {
        item.rank.textContent = progress < 1 ? '…' : item.placement + '위';
        item.state.textContent = progress < 1 ? '점수 합산 중' : (item.placement === 1 ? '현재 1위' : '대회 참가 중');
      }
    }
  }

  function animate(now) {
    const progress = reduceMotion ? 1 : Math.min(1, Math.max(0, (now - startedAt) / animateMs));
    updateValues(progress);
    if (progress < 1 && !overlay.hidden) frame = requestAnimationFrame(animate);
    else frame = null;
  }

  function updateFooter() {
    const left = Math.max(0, Math.ceil((endAt - performance.now()) / 1000));
    const label = mode === 'final' ? '로비로 돌아가기까지' :
      data.round === data.total_rounds ? '최종 결과까지' : '다음 게임까지';
    footer.textContent = label + ' ' + left + '초';
  }

  function show(nextMode, nextData) {
    stopTimers(); mode = nextMode; data = nextData; overlay.hidden = false;
    overlay.className = 'scoreboard-overlay';
    const seconds = Math.max(0, Number(data.seconds) || 0);
    startedAt = performance.now(); endAt = startedAt + seconds * 1000;
    if (mode === 'round') {
      subtitle.hidden = false;
      kicker.textContent = 'ROUND ' + data.round + ' / ' + data.total_rounds;
      title.textContent = '이번 게임 점수 집계';
      subtitle.textContent = (data.game_name || '게임') + ' · 누적 점수를 확인해요';
    } else {
      kicker.textContent = 'RELAY MINI · FINAL';
      title.textContent = '최종 결과';
      subtitle.textContent = '모든 게임이 끝났어요!';
    }
    renderRows();
    if (mode === 'round') {
      frame = requestAnimationFrame(animate);
      if (!reduceMotion && values.some(item => item.earned > 0)) playScoreSound();
    } else if (Array.isArray(data.winners) && data.winners.length) playCelebrationMusic(seconds);
    updateFooter(); timer = setInterval(updateFooter, 250);
  }

  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data), d = msg.data || {};
    if (msg.type === 'round_result') show('round', d);
    else if (msg.type === 'match_over') show('final', d);
    else if (msg.type === 'match_standings_update' && data && !overlay.hidden) {
      const hadWinner = mode === 'final' && Array.isArray(data.winners) && data.winners.length > 0;
      data.standings = d.standings; data.winners = d.winners;
      renderRows();
      const hasWinner = mode === 'final' && Array.isArray(data.winners) && data.winners.length > 0;
      if (hadWinner && !hasWinner) stopCelebrationMusic();
      else if (!hadWinner && hasWinner) playCelebrationMusic(Math.max(0, (endAt - performance.now()) / 1000));
      const progress = mode === 'round' && !reduceMotion ? Math.min(1, Math.max(0, (performance.now() - startedAt) / animateMs)) : 1;
      updateValues(progress);
    } else if (['game_roulette', 'round_start', 'return_lobby', 'match_cancelled', 'match_error', 'game_cancelled'].includes(msg.type)) hide();
  });
  ws.addEventListener('close', () => {
    if (!overlay.hidden) { stopTimers(); footer.textContent = window.REMOTE_CONTROLLER_MODE ? '서버 연결이 끊겼어요. 대회 중에는 호스트에게 알려 주세요.' : '서버 연결이 끊겼어요. 새로고침해 주세요.'; }
  });
}
