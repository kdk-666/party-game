// 준비 상태는 서버가 관리하고, 게임별 센서 준비는 선택적인 훅으로 연결한다.
function setupGameGuide(ws, getName) {
  const overlay = document.getElementById('game-guide');
  const round = document.getElementById('guide-round');
  const title = document.getElementById('guide-title');
  const timer = document.getElementById('guide-time');
  const rules = document.getElementById('guide-rules');
  const extra = document.getElementById('guide-extra');
  const summary = document.getElementById('guide-summary');
  const players = document.getElementById('guide-players');
  const readyButton = document.getElementById('guide-ready');
  const hint = document.getElementById('guide-hint');
  const hooks = new Map();
  let token = null, gameId = null, deadline = 0, interval = null;
  let clicked = false, preparing = false, requiresHook = false, preparationError = '';

  // One shared preparation track on the player display, not on the phone or host.
  const prepMusic = readyButton &&
    typeof window !== 'undefined' &&
    window.REMOTE_CONTROLLER_MODE === true &&
    typeof Audio !== 'undefined' ? new Audio('/static/audio/preparation.ogg') : null;
  let prepActive = false, prepFade = null;
  const prepVolume = .35;
  if (prepMusic) { prepMusic.loop = true; prepMusic.volume = prepVolume; }
  function playPrepMusic() {
    if (!prepActive || !prepMusic) return;
    try { if (localStorage.getItem('party-audio-music') === '1') return; } catch (_) {}
    clearInterval(prepFade); prepFade = null;
    prepMusic.volume = prepVolume;
    prepMusic.play()
      
      .catch(error => console.error('[준비 BGM] 재생 실패', error));
  }
  function stopPrepMusic(immediate = false) {
    prepActive = false;
    if (!prepMusic) return;
    if (prepFade && !immediate) return;
    clearInterval(prepFade); prepFade = null;
    const finish = () => {
      clearInterval(prepFade); prepFade = null;
      prepMusic.pause(); prepMusic.currentTime = 0; prepMusic.volume = prepVolume;
    };
    if (immediate || prepMusic.paused) { finish(); return; }
    const start = performance.now(), volume = prepMusic.volume;
    prepFade = setInterval(() => {
      const progress = Math.min(1, (performance.now() - start) / 1000);
      prepMusic.volume = volume * (1 - progress);
      if (progress === 1) finish();
    }, 40);
  }
  if (prepMusic && typeof document.addEventListener === 'function') {
    document.addEventListener('pointerdown', playPrepMusic);
  }
  function setTimer(seconds) {
    deadline = performance.now() + Math.max(0, Number(seconds) || 0) * 1000;
    const render = () => { timer.textContent = String(Math.max(0, Math.ceil((deadline - performance.now()) / 1000))); };
    clearInterval(interval); render(); interval = setInterval(render, 250);
  }
  function hide() {
    stopPrepMusic();
    arrangeTiltBriefing(false);
    token = null; gameId = null; preparing = false;
    clearInterval(interval); interval = null; overlay.hidden = true; overlay.dataset.practice = "false";
  }
  // Move existing live nodes, preserving IDs, listeners and server state.
  const card = typeof overlay.querySelector === 'function' ? overlay.querySelector('.guide-card') : null;
  const layout = card && card.querySelector('.guide-layout');
  const motion = document.getElementById('guide-motion');
  let briefing = null;
  function arrangeTiltBriefing(active) {
    if (!card || !layout || !motion || !readyButton) return;
    if (active && !briefing) {
      const timerBox = timer.parentElement;
      const original = Array.from(card.children);
      const ruleBox = layout.firstElementChild;
      const readyBox = layout.lastElementChild;
      const header = document.createElement('header'); header.className = 'tilt-brief-header';
      const heading = document.createElement('div'); heading.append(round, title);
      const brand = document.createElement('span'); brand.className = 'tilt-brief-brand'; brand.textContent = 'Relay Mini.';
      header.append(heading, brand, timerBox);
      const aside = document.createElement('aside'); aside.className = 'tilt-brief-aside'; aside.append(motion, ruleBox, extra);
      const footer = document.createElement('footer'); footer.className = 'tilt-brief-footer';
      footer.append(summary, players, hint, readyButton);
      card.replaceChildren(header, aside, footer);
      briefing = {original, ruleBox, readyBox};
      overlay.classList.add('tilt-briefing');
    } else if (!active && briefing) {
      layout.append(briefing.ruleBox, briefing.readyBox);
      briefing.readyBox.append(extra, summary, players, readyButton, hint);
      card.replaceChildren(...briefing.original);
      briefing = null; overlay.classList.remove('tilt-briefing');
    }
  }
  function renderPlayers(data) {
    const names = Array.isArray(data.players) ? data.players : [];
    const ready = Array.isArray(data.ready) ? data.ready : [];
    summary.textContent = `준비 ${ready.length} / ${names.length}`;
    players.replaceChildren();
    names.forEach(name => {
      const row = document.createElement('li');
      const label = document.createElement('span');
      const state = document.createElement('strong');
      label.textContent = name;
      state.textContent = ready.includes(name) ? '✓ 준비 완료' : '대기 중';
      row.append(label, state); players.append(row);
    });
    if (readyButton) {
      const mine = ready.includes(getName());
      readyButton.disabled = preparing || clicked || mine || !names.includes(getName());
      readyButton.textContent = mine ? '준비 완료 ✓' : preparing ? '센서 확인 중...' : clicked ? '준비 확인 중...' : '준비 완료';
      if (!preparing && !clicked) hint.textContent = mine ? '다른 참가자를 기다리고 있어요.' : (preparationError || '방법을 읽었다면 준비 버튼을 눌러 주세요.');
      if (mine) hint.textContent = '다른 참가자를 기다리고 있어요.';
    }
  }
  // Original vector-style motion cards; only the full practice sidebar uses them.
  const motionGuides = {
    monster_escape: [['stick','조이스틱 이동'],['jump','벽 넘기']],
    bomb_friend: [['stick','조이스틱 이동'],['throw','폭탄 던지기']],
    tilt_ball: [['tilt-roll','좌우 기울이기'],['tilt-pitch','앞뒤 기울이기']],
    red_light: [['shake','초록불 · 제자리 달리기'],['stop','빨간불 · 몸과 폰 멈추기']],
    color_hunt: [['color','색 찾기'],['photo','사진 촬영']],
    finger_shoot: [['aim','검지를 세워 좌우 조준'],['fire','검지만 살짝 구부려 발사']],
    ring_flight: [['bank','좌우 기울이기'],['pitch','당기기 / 밀기']],
    sword_parry: [['slash','좌우로 쓸어 베기'],['counter','위·아래로 베기']],
  };
  const goals = {
    monster_escape:'좀비를 피해 끝까지 생존!', bomb_friend:'폭탄을 피해 마지막까지 생존!',
    tilt_ball:'가장 먼저 결승점에 도착!', red_light:'먼저 도착하거나 가장 앞선 생존자가 승리!',
    color_hunt:'제시된 색과 최대한 비슷하게!', finger_shoot:'제한 시간 동안 가장 높은 점수!',
    ring_flight:'42개 링 중 최대한 많이 통과!',
    sword_parry:'몰려오는 적을 가장 많이 베기!',
  };
  const symbols = {stick:'✚',jump:'↑',throw:'●', 'tilt-left':'●','tilt-right':'●','tilt-roll':'●','tilt-pitch':'●',shake:'↔',stop:'Ⅱ',color:'●',photo:'◎',aim:'☝',fire:'☝',bank:'✈',pitch:'↕',slash:'⚔',counter:'↺'};
  function renderMotion() {
    const panel = document.getElementById('guide-motion');
    if (!panel) return;
    panel.replaceChildren();
    const steps = motionGuides[gameId];
    panel.hidden = !steps;
    if (!steps) return;
    const heading = document.createElement('h3'); heading.textContent = '조작 방법';
    const grid = document.createElement('div'); grid.className = 'guide-motion-grid';
    steps.forEach(([kind, label]) => {
      const step = document.createElement('div'); step.className = 'guide-motion-step'; step.dataset.motion = kind;
      const art = document.createElement('div'); art.className = 'guide-motion-art'; art.setAttribute('aria-hidden','true');
      const device = document.createElement('div'); device.className = 'guide-motion-device';
      const symbol = document.createElement('span'); symbol.textContent = symbols[kind];
      device.append(symbol); art.append(device);
      if (gameId === 'finger_shoot') {
        art.innerHTML = `<svg class="fs-guide-hand fs-v5" viewBox="0 0 220 120" aria-hidden="true">
<rect x="8" y="5" width="98" height="110" rx="8" fill="#23354a" stroke="#52677e"/><circle cx="57" cy="10" r="2" fill="#8bdcb5"/>
<g class="fs-v5-hand" stroke="#f5e5c5" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
<path d="M44 108 L44 96 Q35 86 35 73 L36 59 Q36 52 43 51 L55 53 Q62 49 69 54 L78 60 Q84 66 80 74 Q86 81 78 89 L65 98 L65 108Z" fill="#34465b"/>
<g class="fs-v6-proximal"><path d="M43 56 L42 38 Q42 32 48 32 Q54 32 54 38 L55 56" fill="#34465b"/><g class="fs-v6-middle"><path d="M42 38 L41 24 Q41 19 47 19 Q53 19 53 24 L54 38" fill="#e8bd63"/><g class="fs-v6-distal"><path d="M41 24 L40 13 Q40 7 46 7 Q52 7 52 13 L53 24" fill="#e8bd63"/><path d="M42 13 Q46 10 50 13" fill="none" stroke="#9e793a" stroke-width="1"/></g></g></g>
<path d="M55 53 Q65 56 68 63 L72 72 Q73 78 67 80 Q62 81 59 74 L54 65 Q50 62 46 66 L43 74 Q40 80 45 84" fill="#34465b"/>
<path d="M72 60 Q79 64 77 70 M76 77 Q80 82 74 86 M58 94 L65 89" fill="none" stroke-width="1.4"/>
</g><path d="M110 60 H120 M116 56 L120 60 L116 64" stroke="#e8bd63" stroke-width="2" fill="none"/>
<rect x="124" y="5" width="88" height="110" rx="8" fill="#23354a" stroke="#52677e"/>
<g class="fs-v5-side" fill="#e5484d" stroke="#fff" stroke-width="2"><circle cx="146" cy="27" r="10"/><circle cx="190" cy="27" r="10"/></g><g class="fs-v5-side" fill="#fff"><circle cx="146" cy="27" r="4"/><circle cx="190" cy="27" r="4"/></g>
<g class="fs-v5-center"><circle cx="168" cy="31" r="11" fill="#e5484d" stroke="#fff" stroke-width="2"/><circle cx="168" cy="31" r="4" fill="#fff"/></g><g class="fs-v5-cannon"><path d="M168 94 V27" stroke="#e8bd63" stroke-dasharray="4 4" stroke-width="1.5"/><rect x="162" y="68" width="12" height="29" rx="3" fill="#dce5ef"/><rect x="160" y="68" width="16" height="7" rx="2" fill="#e5484d"/></g><circle cx="168" cy="98" r="12" fill="#52677e"/><circle cx="168" cy="98" r="5" fill="#e5484d"/>
<circle class="fs-v5-shot" cx="168" cy="66" r="3" fill="#ffdb77"/><g class="fs-v5-hit" stroke="#ffdb77" stroke-width="3" stroke-linecap="round"><path d="M168 15 V23 M168 39 V47 M152 31 H160 M176 31 H184 M157 20 L162 25 M174 37 L179 42"/></g>
</svg>`;
      }
      if (gameId === 'tilt_ball') {
        const result = document.createElement('span'); result.className = 'tilt-motion-result';
        art.append(result);
      }
      if (gameId === 'bomb_friend') {
        const result = document.createElement('span'); result.className = 'bomb-motion-result';
        art.append(result);
      }
      if (gameId === 'monster_escape') {
        const result = document.createElement('span'); result.className = 'me-motion-result';
        art.append(result);
      }
      if (gameId === 'ring_flight') {
        const result = document.createElement('span'); result.className = 'rf-motion-result';
        art.append(result);
      }
      if (gameId === 'red_light') {
        const result = document.createElement('span'); result.className = 'rl-motion-person';
        for (const part of ['head','body','arm left','arm right','leg left','leg right']) {
          const limb = document.createElement('span'); limb.className = 'rl-demo-' + part; result.append(limb);
        }
        art.append(result);
      }
      const caption = document.createElement('strong'); caption.textContent = label;
      step.append(art, caption); grid.append(step);
    });
    const goal = document.createElement('div'); goal.className = 'guide-motion-goal';
    const tag = document.createElement('small'); tag.textContent = '🏆  승리 조건';
    const description = document.createElement('strong'); description.textContent = goals[gameId];
    goal.append(tag, description); panel.append(heading, grid, goal);
  }
  function renderRules(guide, instructions) {
    rules.replaceChildren();
    const list = Array.isArray(guide.rules) ? guide.rules : (Array.isArray(instructions) ? instructions : []);
    list.forEach(entry => {
      const item = document.createElement('li');
      if (typeof entry === 'string') { item.textContent = entry; }
      else if (entry && typeof entry === 'object') {
        const icon = document.createElement('span'); icon.className = 'guide-rule-icon'; icon.textContent = entry.icon || '✦';
        const content = document.createElement('span');
        const label = document.createElement('strong'); label.textContent = entry.title || '';
        const text = document.createElement('span'); text.textContent = entry.text || '';
        content.append(label, text); item.append(icon, content);
      }
      rules.append(item);
    });
  }
  function renderExtra(guide, gameData) {
    extra.replaceChildren(); extra.dataset.hasMap = 'false';
    const maze = gameData && gameData.maze;
    if (maze && Array.isArray(maze.rows) && maze.rows.length && typeof maze.rows[0] === 'string') {
      extra.dataset.hasMap = 'true';
      const mapArea = document.createElement('div'); mapArea.className = 'guide-map-area';
      const heading = document.createElement('h3'); heading.className = 'guide-section-title'; heading.textContent = '이번 맵';
      const name = document.createElement('p'); name.className = 'guide-map-name'; name.textContent = String(maze.name || '미로') + ' · 난이도 ' + '★'.repeat(Math.max(0, Math.min(3, Number(maze.level) || 0)));
      const map = document.createElement('div'); map.className = 'guide-map';
      map.style.gridTemplateColumns = `repeat(${maze.rows[0].length}, 1fr)`;
      // 세로로 긴 맵도 준비 버튼과 참가자 목록을 화면 밖으로 밀어내지 않게 한다.
      map.style.maxWidth = `${Math.min(380, Math.round(165 * maze.rows[0].length / maze.rows.length + 20))}px`;
      map.setAttribute('role', 'img'); map.setAttribute('aria-label', '이번 공굴리기 맵 미리보기');
      const kinds = {'#': 'wall', 'O': 'hole', 'C': 'checkpoint', 'S': 'start', 'G': 'goal'};
      maze.rows.forEach(line => {
        if (typeof line !== 'string') return;
        Array.from(line).forEach(cell => {
          const tile = document.createElement('span'); tile.className = 'guide-map-cell ' + (kinds[cell] || 'path');
          map.append(tile);
        });
      });
      const legend = document.createElement('p'); legend.className = 'guide-map-legend'; legend.textContent = '파랑: 출발 · 검정: 구멍 · 노랑: 깃발 · 초록: GOAL';
      mapArea.append(heading, name, map, legend); extra.append(mapArea);
    }
    if (guide.tip) {
      const tip = document.createElement('p'); tip.className = 'guide-tip'; tip.textContent = guide.tip; extra.append(tip);
    }
  }
  if (readyButton) readyButton.addEventListener('click', async () => {
    if (!token || clicked || preparing || ws.readyState !== WebSocket.OPEN) return;
    const attempt = token;
    const hook = hooks.get(gameId);
    if (requiresHook && !hook) { hint.textContent = typeof window !== 'undefined' && window.REMOTE_CONTROLLER_MODE ? '센서 준비 화면을 불러오지 못했어요. 대회 중에는 호스트에게 알려 주세요.' : '센서 준비 화면을 불러오지 못했어요. 새로고침해 주세요.'; return; }
    preparing = true; preparationError = ''; readyButton.disabled = true;
    if (hook) {
      const laptopCamera = typeof window !== 'undefined' && window.REMOTE_CONTROLLER_MODE === true && gameId === 'finger_shoot';
      readyButton.textContent = laptopCamera ? '카메라 확인 중...' : '센서 확인 중...';
      hint.textContent = laptopCamera ? '노트북 카메라 권한을 허용해 주세요. 손 인식 모델을 불러오고 있어요.' : '휴대폰을 편하게 잡고 센서 권한을 허용해 주세요.';
      let result;
      try { result = await hook(); }
      catch (error) { result = {ok: false, message: '센서를 확인하지 못했어요. 다시 시도해 주세요.'}; }
      if (token !== attempt) return;
      if (!result || !result.ok) {
        preparing = false; readyButton.disabled = false; readyButton.textContent = '다시 시도';
        preparationError = (result && result.message) || '센서를 확인하지 못했어요. 다시 시도해 주세요.';
        hint.textContent = preparationError;
        return;
      }
    }
    if (token !== attempt || ws.readyState !== WebSocket.OPEN || performance.now() >= deadline) return;
    preparing = false; clicked = true; readyButton.textContent = '준비 확인 중...';
    hint.textContent = '준비 상태를 확인하고 있어요.';
    ws.send(JSON.stringify({type: 'ready', data: {token: attempt}}));
  });
  ws.addEventListener('message', event => {
    const msg = JSON.parse(event.data), data = msg.data || {};
    if (msg.type === 'round_start' && data.token) {
      token = data.token; gameId = data.game_id || ''; clicked = false; preparing = false; preparationError = '';
      const guide = data.guide && typeof data.guide === 'object' ? data.guide : {};
      requiresHook = !!guide.requires_hook;
      overlay.dataset.game = gameId;
      overlay.dataset.practice = String(data.practice === true);
      overlay.dataset.practicePlayer = String(!!readyButton && !(typeof window !== "undefined" && window.REMOTE_CONTROLLER_MODE));
      round.textContent = `ROUND ${data.round} / ${data.total_rounds}`;
      title.textContent = data.game_name || '게임 설명';
      renderRules(guide, data.instructions); renderExtra(guide, data.game_data); renderMotion();
      arrangeTiltBriefing(['tilt_ball', 'bomb_friend', 'monster_escape', 'ring_flight', 'red_light', 'color_hunt', 'finger_shoot'].includes(gameId) && data.practice === true && overlay.dataset.practicePlayer === 'false');
      overlay.hidden = false; setTimer(data.remaining); renderPlayers(data);
      prepActive = true; playPrepMusic();
    } else if (msg.type === 'preparation_update' && token && data.token === token) {
      setTimer(data.remaining); renderPlayers(data);
    } else if (['practice_end', 'countdown', 'game_cancelled', 'match_cancelled', 'match_error', 'match_over', 'return_lobby'].includes(msg.type)) {
      hide();
      if (msg.type === 'match_cancelled' || msg.type === 'match_error') {
        const status = document.getElementById('status') || document.getElementById('msg');
        if (status) status.textContent = data.message || '대회가 취소됐어요.';
      }
    }
  });
  ws.addEventListener('close', () => {
    stopPrepMusic(true);
    if (!token) return;
    token = null; preparing = false; clearInterval(interval); timer.textContent = '—';
    if (readyButton) readyButton.disabled = true;
    hint.textContent = '서버 연결이 끊겼어요.';
  });
  return {register(game, hook) { hooks.set(game, hook); }};
}
