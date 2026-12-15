// 검 패링 화면. 노트북(host)과 폰(player)이 같은 파일을 쓴다. (움직임 인식은 swing.js)
// 사용법: setupSwordParry(ws, "host" 또는 "player", () => 내 닉네임, preparationGuide)

function setupSwordParry(ws, role, getName, preparationGuide) {
  let root = document.getElementById("sp-screen");
  if (!root) {                                   // 게임 화면은 게임 폴더만으로 동작해야 하므로 HTML에 없으면 스스로 만든다
    root = document.createElement("div");
    root.id = "sp-screen"; root.className = "sp-screen"; root.hidden = true;
    document.body.appendChild(root);
  }
  const isHost = role === "host";
  const REMOTE = !!window.REMOTE_CONTROLLER_MODE;               // 원격 모드: 센서는 연결한 폰이 읽고, 이 화면은 서버가 준 기울기를 그린다
  const COLORS = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b"];
  // 판정 문구: 막기(attack) / 선제 공격(opening) / 반격(counter)에 따라 다르게 보여 준다
  const LABEL = {
    attack: {perfect: "PERFECT 막기! +3", good: "GOOD 막기 +2", ok: "막았다 +1", dodge: "참았다! +2", miss: "맞았다! -1", wrong: "방향 틀림 -1", feint_hit: "속았다! -1", stunned: "기절 중..."},
    opening: {perfect: "PERFECT 베기! +3", good: "GOOD 베기 +2", ok: "베었다 +1", miss: "반격당했다! -1", wrong: "막혔다 -1"},
    counter: {counter: "반격 성공! +2"},
  };
  const VCOLOR = {stunned: "#aaaaaa", perfect: "#ffd166", good: "#7bd88f", ok: "#9fd0ff", dodge: "#7bd88f", counter: "#ffd166", miss: "#ff6b6b", wrong: "#ff6b6b", feint_hit: "#ff6b6b"};
  const SUCCESS = ["perfect", "good", "ok"];
  const ARROW = {up: "↑", down: "↓", left: "←", right: "→"};
  const ANGLE = {right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2};
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const DUEL_READY = 1.2;                                              // 서버의 DUEL_READY와 같은 값 (화면 안내 시간)
  const CUT_ANGLE = {right: .38, left: -.38, up: -Math.PI / 2 + .3, down: Math.PI / 2 - .3};   // 베는 방향 -> 적이 갈라지는 선의 각도

  // 효과음: 파일 없이 Web Audio로 만든다 (신호음, 베는 소리, 맞는 소리, 심장 소리 ...)
  const synth = (() => {
    let ac = null;
    function ctx() {
      if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; try { ac = new C(); } catch (e) { return null; } }
      if (ac.state === "suspended") ac.resume().catch(() => {});
      return ac;
    }
    function tone(freq, dur, type, vol, slideTo, delay) {
      const a = ctx(); if (!a) return;
      const t0 = a.currentTime + (delay || 0), o = a.createOscillator(), gn = a.createGain();
      o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(vol || .3, t0 + .008); gn.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      o.connect(gn); gn.connect(a.destination); o.start(t0); o.stop(t0 + dur + .02);
    }
    function noise(dur, vol, f0, f1, delay) {
      const a = ctx(); if (!a) return;
      const t0 = a.currentTime + (delay || 0), n = Math.max(1, Math.floor(a.sampleRate * dur)), buf = a.createBuffer(1, n, a.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      const src = a.createBufferSource(), f = a.createBiquadFilter(), gn = a.createGain();
      src.buffer = buf; f.type = "bandpass"; f.Q.value = 1.2; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
      gn.gain.setValueAtTime(vol, t0); gn.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      src.connect(f); f.connect(gn); gn.connect(a.destination); src.start(t0);
    }
    return {
      unlock() { ctx(); },
      signal() { tone(2093, .5, "triangle", .4, 1568); tone(3136, .25, "sine", .2); noise(.12, .3, 4000, 9000); },      // 막기 시작: 높고 날카로운 소리
      opening() { tone(330, .45, "sawtooth", .32, 196); tone(494, .35, "square", .16, 740); noise(.18, .18, 300, 1500); },      // 빈틈 베기 시작: 낮고 둔탁한 두둥 소리
      cut() { noise(.22, .6, 900, 7000); tone(110, .25, "triangle", .5, 45); tone(1800, .12, "square", .06, 600); },
      hurt() { tone(150, .3, "sawtooth", .3, 55); noise(.2, .35, 500, 120); },
      ko() { tone(330, .5, "triangle", .35, 80); tone(160, .6, "sine", .4, 40, .1); },
      foul() { tone(120, .35, "square", .22, 90); tone(95, .35, "square", .22, 70, .12); },
      beat() { tone(58, .14, "sine", .55, 40); tone(62, .12, "sine", .4, 42, .17); },
      win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .22, "triangle", .22, null, i * .08)); },
    };
  })();
  for (const ev of ["touchend", "pointerup", "click", "keydown"]) document.addEventListener(ev, () => synth.unlock(), {capture: true});

  root.innerHTML =
    '<canvas></canvas><div class="sp-hud' + (isHost ? ' host' : '') + '" hidden><span data-k="a"></span><span data-k="b"></span></div>' +
    '<div class="sp-count" hidden></div><div class="sp-detect"></div>' +
    '<button class="sp-flip" hidden>🎯 지금 자세를 기준으로 (영점)</button>' +
    '<div class="sp-banner" hidden></div><div class="sp-card" hidden></div>';
  const cv = root.querySelector("canvas"), ctx = cv.getContext("2d");
  const hud = root.querySelector(".sp-hud"), hudA = hud.children[0], hudB = hud.children[1];
  const countEl = root.querySelector(".sp-count"), detectEl = root.querySelector(".sp-detect");
  const zeroBtn = root.querySelector(".sp-flip"), banner = root.querySelector(".sp-banner"), card = root.querySelector(".sp-card");

  // 효과음 (Howler 기반 공통 모듈 PartyAudio). 내 화면(폰/내 노트북)에서만 내 소리를 낸다
  const audio = !isHost && typeof PartyAudio === "function" ? PartyAudio("/game-assets/sword_parry/audio/", {
    swing: {file: "swing.mp3", group: "effects", volume: .6},
    clash: {file: "clash.mp3", group: "effects", volume: 1},
    slash: {file: "slash.mp3", group: "effects", volume: .9},
    bgm: {file: "bgm.mp3", group: "music", volume: .4, loop: true},      // Intense Fight (Pro Sensory, CC0). 효과음이 묻히지 않게 작게
  }) : null;
  if (audio) for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, () => audio.enable(), {capture: true});
  let phase = "idle", names = [], colors = {}, snap = null, running = false, zeroed = false, aimingNow = false;
  let snapAt = 0, duelMode = false, beatTimer = null, introTimer = null;
  let ps = {};                         // 이름 -> 화면 연출용 상태 (판정, 칼 기울기, 쓰러진 적, 적의 부드러운 동작 ...)
  const P = (n) => ps[n] || (ps[n] = {
    verd: null, label: null, killAid: null, killAt: 0, spark: null, hitAt: 0, seenAid: -1, appearAt: 0,
    pose: {lat: 0, fwd: 0}, target: {lat: 0, fwd: 0}, hist: [], lastT: 0,              // 내 칼 (기울기 -1~1)
    e: null, strikeEst: 0, strikeAid: -1, counterEst: 0, counterKey: "",                  // 적의 부드러운 동작, 서버 시각 보정
    hp: 3, downUntil: 0, swing: null, shake: null, flash: null, stopAt: 0, stopUntil: 0,       // 체력, 기절, 베기 궤적, 흔들림, 번쩍임, 히트스톱
    cutAng: 0, parts: [], spawn: null,                                                        // 갈라지는 각도, 파티클
  });
  const send = (obj) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };
  const me = () => (isHost ? null : getName());

  function resize() {
    const r = Math.min(window.devicePixelRatio || 1, isHost ? 1.25 : 2);
    cv.width = Math.round(cv.clientWidth * r); cv.height = Math.round(cv.clientHeight * r);
  }
  window.addEventListener("resize", resize);
  function show() {
    root.hidden = false;
    if (!running) { running = true; resize(); requestAnimationFrame(draw); }
    if (!beatTimer) beatTimer = setInterval(() => {                           // 거합 대기 중에는 심장 소리가 점점 크게 들린다 (폰에서만)
      const d = snap && snap.duel;
      if (!isHost && phase === "play" && d && d.state === "wait" && d.since + (performance.now() - snapAt) / 1000 > DUEL_READY) synth.beat();
    }, 950);
  }
  function hide() { clearInterval(beatTimer); beatTimer = null; clearTimeout(introTimer); if (audio) audio.stopAll(); root.hidden = true; running = false; phase = "idle"; stopSensor(); card.hidden = true; countEl.hidden = true; hud.hidden = true; zeroBtn.hidden = true; }

  // ---------- 폰 움직임 (인식 계산은 swing.js) ----------
  let lastPoseSent = 0, lastPoseVal = [9, 9];
  const sensor = spCreateSensor({onSwing: (dir, strength, alt) => onSwing(dir, alt, strength), onPose: (lat, fwd) => onPose(lat, fwd)});
  function onPose(lat, fwd) {                                      // 내 칼은 서버 답을 기다리지 않고 센서 값 그대로 그린다
    const p = P(me());
    p.pose = {lat, fwd}; p.target = {lat, fwd};
    const now = performance.now();
    if ((phase === "count" || phase === "play") && now - lastPoseSent >= 50 &&
        (Math.abs(lat - lastPoseVal[0]) > .015 || Math.abs(fwd - lastPoseVal[1]) > .015 || now - lastPoseSent > 400)) {
      lastPoseSent = now; lastPoseVal = [lat, fwd];
      send({type: "sp_pose", data: {x: Math.round(lat * 100) / 100, y: Math.round(fwd * 100) / 100}});
    }
  }
  function onSwing(dir, alt, strength) {
    detectEl.textContent = "감지: " + ARROW[dir];
    if (phase === "play") P(me()).swing = {dir, at: performance.now(), power: Math.max(.8, Math.min(1.5, (strength || 4) / 4))};   // 내 베기 궤적은 서버 답을 기다리지 않고 바로 그린다
    if (phase === "play" || phase === "count") send({type: "sp_swing", data: alt ? {dir, alt} : {dir}});
    if (navigator.vibrate) navigator.vibrate(15);
  }
  function stopSensor() { /* 센서는 켜 둔다: 다음 판에도 다시 켤 필요가 없게 */ }
  async function prepareSensor() {
    if (REMOTE) {                                                  // 원격 모드: 폰 컨트롤러가 센서를 읽는다
      if (!window.remoteControllerConnected) return {ok: false, message: "먼저 휴대폰 컨트롤러를 연결해 주세요."};
      return {ok: true};
    }
    if (sensor.isOn()) return {ok: true};
    return await sensor.request();                                  // 준비 완료 버튼 = 사용자 터치 (iPhone 권한)
  }
  // 센서 자동 켜기: Android는 권한이 필요 없어 바로 켠다. iPhone은 화면을 처음 터치하는 순간 권한을 요청한다.
  if (!isHost && !REMOTE) {
    sensor.setBlade("top");
    const needAsk = typeof (window.DeviceOrientationEvent || {}).requestPermission === "function";
    if (!needAsk) sensor.start();
    else {
      const once = () => { if (sensor.isOn()) { cleanup(); return; } sensor.request().then((r) => { if (r.ok) cleanup(); }); };
      const cleanup = () => { for (const ev of ["touchend", "pointerup", "click"]) document.removeEventListener(ev, once, true); };
      for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, once, true);
    }
  }
  if (!isHost && preparationGuide) preparationGuide.register("sword_parry", prepareSensor);
  zeroBtn.onclick = () => { sensor.zero(); detectEl.textContent = "기준을 다시 맞췄어요."; };
  // 개발용: 주소 뒤에 ?sptest=1 을 붙이면 키보드 방향키로 휘두름을 흉내 낸다
  if (!isHost && /[?&]sptest=1/.test(location.search)) {
    window.addEventListener("keydown", (e) => {
      const d = {ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right"}[e.key];
      if (d) { e.preventDefault(); onSwing(d); onPose({left: -1, right: 1}[d] || 0, {down: 1, up: -1}[d] || 0); setTimeout(() => onPose(0, 0), 180); }
    });
  }

  // ---------- 게임 설명 화면에 '폰 잡는 법' 그림 넣기 ----------
  function gripFigure() {
    const el = document.createElement("div"); el.className = "sp-grip";
    el.innerHTML =
      '<svg viewBox="-4 -50 254 256" role="img" aria-label="폰을 칼자루처럼 세워 잡은 모습">' +
      '<defs><linearGradient id="spBlade" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#9fd0ff" stop-opacity=".85"/><stop offset="1" stop-color="#ffffff" stop-opacity=".15"/></linearGradient></defs>' +
      '<polygon points="104,10 124,10 114,-46" fill="url(#spBlade)" stroke="#bfe3ff" stroke-width="1.5" stroke-dasharray="4 3"/>' +                       // 칼날(상상)
      '<polygon points="124,12 124,150 134,146 134,20" fill="#4f86d6"/>' +                                                                        // 폰 옆면(파란 테두리)
      '<polygon points="124,12 66,26 66,162 124,150" fill="#151b2e" stroke="#3a4668" stroke-width="2"/>' +                                       // 화면(옆을 향함)
      '<polygon points="116,22 76,32 76,70 116,62" fill="#2a3556" opacity=".7"/>' +                                                                // 화면 빛 반사
      '<rect x="92" y="92" width="42" height="15" rx="7.5" fill="#f0c9a8"/><rect x="88" y="108" width="46" height="15" rx="7.5" fill="#ecc09b"/>' +      // 손가락 네 개
      '<rect x="90" y="124" width="44" height="15" rx="7.5" fill="#f0c9a8"/><rect x="96" y="140" width="38" height="14" rx="7" fill="#ecc09b"/>' +
      '<rect x="116" y="76" width="44" height="17" rx="8.5" fill="#f4d2b4" transform="rotate(-18 116 84)"/>' +                                    // 엄지
      '<polygon points="128,108 170,100 236,172 196,198 140,152" fill="#e8b890"/>' +                                                             // 손바닥과 손목
      '<path d="M176,150 q16,-8 26,6" fill="none" stroke="#ff8a5c" stroke-width="5" stroke-linecap="round"/>' +                                    // 손목 끈
      '<g font-size="15" font-weight="bold" fill="#e8eeff" font-family="sans-serif">' +
      '<text x="136" y="-22">칼끝</text><line x1="132" y1="-27" x2="119" y2="-32" stroke="#bfe3ff" stroke-width="1.5"/>' +
      '<text x="0" y="112">화면</text><text x="0" y="130">옆으로</text><line x1="40" y1="100" x2="62" y2="96" stroke="#bfe3ff" stroke-width="1.5"/>' +
      '<text x="150" y="196">손목 끈</text></g></svg>' +
      '<ul><li>폰의 <b>윗면이 칼끝</b>이에요. 화면의 칼(칼자루 포함)이 폰 방향 그대로 3D로 움직여요.</li>' +
      '<li>시작 전 카운트다운 앞 4초 동안 <b>칼끝을 정면(노트북)</b>으로 향하게 들고 가만히 있어요. 그 자세가 기준이에요.</li>' +
      '<li><b>칼끝을 움직이는 방향</b>이 휘두르는 방향이에요: 왼쪽·오른쪽·위로 번쩍·아래로 내려치기. 화면의 칼도 똑같이 움직여요.</li></ul>';
    return el;
  }

  // ---------- 서버 메시지 ----------
  function setTargets(poses) {
    for (const n of Object.keys(poses || {})) {
      if (!isHost && !REMOTE && n === me()) continue;              // 내 칼은 센서 값을 그대로 쓴다
      const v = poses[n]; if (Array.isArray(v)) P(n).target = {lat: v[0], fwd: v[1]};
    }
  }
  function onCount(d) {
    names = d.names || names; names.forEach((n, i) => { colors[n] = COLORS[i % COLORS.length]; });
    if (phase !== "count") { phase = "count"; if (audio) audio.play("bgm"); snap = null; ps = {}; zeroed = false; duelMode = false; countEl.removeAttribute("style"); }
    const aiming = d.n > 4; aimingNow = aiming;                                         // 앞 4초: 칼끝을 정면으로 향하게 잡는 시간
    if (!aiming && !zeroed) { zeroed = true; if (!isHost && sensor.isOn()) sensor.zero(); }   // 4초가 되는 순간의 자세를 '정면'으로 삼는다
    card.hidden = true; hud.hidden = true; countEl.hidden = false;
    countEl.innerHTML = d.n + '<small>' + (aiming
      ? (isHost ? '모두 폰 윗부분(칼끝)을 화면 가운데 점으로 향하게 잡아요' : '폰 윗부분(칼끝)이 화면 가운데 점을 향하게 들고 가만히 있어요')
      : (isHost ? '곧 시작해요!' : '기준 완료! 휘둘러 보세요')) + '</small>';
    zeroBtn.hidden = isHost || !sensor.isOn();
    if (!isHost && !sensor.isOn() && !REMOTE) detectEl.textContent = "센서가 꺼져 있어요. 새로고침 후 다시 준비해 주세요.";
    show();
  }
  // 한 사람의 화면에 효과를 겁는다
  function hitStop(p, now, ms) { p.stopAt = now; p.stopUntil = now + ms; }
  function shake(p, now, amp, dur) { p.shake = {at: now, amp, dur}; }
  function flash(p, now, rgb, peak, dur) { p.flash = {at: now, rgb, peak, dur}; }
  function setLabel(p, now, text, color) { p.label = {text, color, at: now}; }
  function startCut(p, name, now, grade) {                                   // 베어서 적이 갈라진다
    const sd = p.swing && now - p.swing.at < 800 ? p.swing.dir : "right";
    p.killAt = now; p.cutAng = CUT_ANGLE[sd] + (Math.random() - .5) * .25; p.spawn = "cut";
    p.spark = {at: now, type: "slash", v: grade};
    hitStop(p, now, grade === "perfect" ? 120 : 90); shake(p, now, grade === "perfect" ? 16 : 11, 280);
  }
  function onState(d) {
    const now = performance.now();
    if (phase !== "play") { phase = "play"; if (audio) audio.play("bgm"); countEl.hidden = true; zeroBtn.hidden = true; hud.hidden = false; if (isHost) detectEl.textContent = ""; }
    snap = d; snapAt = now; setTargets(d.poses);
    for (const n of names) {                                       // 서버 시각 보정: 지연된 패킷에 흔들리지 않게 가장 이른 추정치를 쓴다
      const p = P(n), a = d.attack;
      if (d.hp && d.hp[n] != null) p.hp = d.hp[n];
      p.downUntil = d.down && d.down[n] > 0 ? now + d.down[n] * 1000 : 0;
      if (a) {
        const est = now + a.left * 1000;
        p.strikeEst = p.strikeAid === a.id ? Math.min(p.strikeEst + 2, est) : est; p.strikeAid = a.id;
        if (p.seenAid !== a.id) { p.seenAid = a.id; p.appearAt = now; if (p.killAid !== null && p.killAid !== a.id) p.killAid = null; }
      }
      const c = d.counters && d.counters[n];
      if (c) { const est = now + c.left * 1000, key = n + c.dir; p.counterEst = p.counterKey === key ? Math.min(p.counterEst + 2, est) : est; p.counterKey = key; }
      else p.counterKey = "";
    }
    for (const ev of d.events || []) {
      const mine = !isHost && ev.name === me();
      if (ev.type === "swing") {
        if (isHost || REMOTE || ev.name !== me()) P(ev.name).swing = {dir: ev.dir, at: now, power: 1};
        if (audio && ev.name === me()) audio.play("swing"); continue;   // 서버가 인정한 내 휘두름 (원격 모드에서도 이 화면에서 소리가 난다)
      }
      if (ev.type === "hurt") {                                       // 맞았다: 화면이 흔들리고 붉게 번쩍인다
        const p = P(ev.name); p.hp = ev.hp; hitStop(p, now, 90); shake(p, now, 18, 340); flash(p, now, "255,40,40", .45, 320);
        if (mine) synth.hurt(); continue;
      }
      if (ev.type === "ko") {
        const p = P(ev.name); p.downUntil = now + (ev.time || 3) * 1000; p.label = null; shake(p, now, 24, 500);
        if (mine) { synth.ko(); if (navigator.vibrate) navigator.vibrate([200, 80, 200]); } continue;
      }
      if (ev.type === "revive") { const p = P(ev.name); p.hp = ev.hp; p.downUntil = 0; setLabel(p, now, "일어났다!", "#7bd88f"); continue; }
      if (ev.type === "duel_intro") {
        duelMode = true; countEl.hidden = false; countEl.style.fontSize = isHost ? "72px" : "52px";
        countEl.innerHTML = '거합 대결<small>신호가 나면 그 방향으로 가장 먼저 베요!<br>신호 전에 베면 반칙(-1)</small>';
        clearTimeout(introTimer); introTimer = setTimeout(() => { countEl.hidden = true; }, 2100); continue;
      }
      if (ev.type === "duel_round") {                                  // 새 라운드: 적이 다시 나타난다
        countEl.hidden = true; duelMode = true;
        for (const n of names) { const p = P(n); p.killAid = null; p.verd = null; p.spark = null; p.label = null; p.appearAt = now; p.parts = []; }
        continue;
      }
      if (ev.type === "signal") {                                      // 신호! 번쩍이고 소리가 난다 (노트북과 폰 모두)
        const open = ev.kind === "opening";
        for (const n of names) flash(P(n), now, open ? "80,180,255" : "255,255,255", .85, 260);
        if (open) synth.opening(); else synth.signal(); if (navigator.vibrate && !isHost) navigator.vibrate(40); continue;
      }
      if (ev.type === "duel_foul" || ev.type === "duel_wrong" || ev.type === "duel_miss") {
        const p = P(ev.name), text = ev.type === "duel_foul" ? "반칙! -1" : ev.type === "duel_wrong" ? "방향 틀림 -1" : "놓쳤다 -1";
        setLabel(p, now, text, "#ff6b6b"); flash(p, now, "255,40,40", .35, 300); shake(p, now, 12, 260);
        if (mine) { if (ev.type === "duel_foul") synth.foul(); else synth.hurt(); if (navigator.vibrate) navigator.vibrate(ev.type === "duel_foul" ? [120, 60, 120] : 70); }
        continue;
      }
      if (ev.type === "duel_hit") {
        const p = P(ev.name), first = ev.rank === 0;
        if (ev.kind === "opening") { p.killAid = "duel" + ev.round; startCut(p, ev.name, now, first ? "perfect" : "good"); }        // 빈틈 베기는 바로 쓰러뜨린다
        setLabel(p, now, (ev.rank + 1) + "등! " + ev.rt.toFixed(2) + "초 +" + ev.delta, first ? "#ffd166" : "#9fd0ff");
        if (mine) { synth.cut(); if (audio) audio.play(ev.kind === "opening" ? "slash" : "clash"); if (navigator.vibrate) navigator.vibrate(first ? [20, 30, 40] : 25); }   // 거합에서 제대로 벤 것은 챙! 하고 막는 소리, 반격 성공은 베는 소리
        continue;
      }
      if (ev.type === "duel_result") { if (!isHost && ev.winner === me()) synth.win(); continue; }
      if (ev.type !== "verdict") continue;
      const p = P(ev.name), kind = ev.kind || "attack";
      p.verd = {v: ev.verdict, aid: ev.id, at: now, kind};
      const CL = {perfect: "PERFECT 반격! +3", good: "GOOD 반격! +2", ok: "반격 성공! +2"};
      const text = kind === "counter" && CL[ev.grade] ? CL[ev.grade] : (LABEL[kind] || {})[ev.verdict];
      if (text) setLabel(p, now, text, VCOLOR[ev.verdict] || "#fff");
      if (ev.verdict === "counter" || (kind === "opening" && SUCCESS.includes(ev.verdict))) {
        p.killAid = ev.id; startCut(p, ev.name, now, ev.verdict === "counter" ? (ev.grade || "good") : ev.verdict);
      } else if (kind === "attack" && SUCCESS.includes(ev.verdict)) {
        p.spark = {at: now, type: "clash", v: ev.verdict}; p.spawn = "clash";
        hitStop(p, now, ev.verdict === "perfect" ? 80 : 45); shake(p, now, ev.verdict === "perfect" ? 9 : 5, 200);
      } else if (ev.verdict === "feint_hit") p.hitAt = now;
      if (audio && ev.name === me()) {
        if (ev.verdict === "counter" || (kind === "opening" && SUCCESS.includes(ev.verdict))) { audio.play("slash"); synth.cut(); }
        else if (kind === "attack" && SUCCESS.includes(ev.verdict)) audio.play("clash");
      }
      if (ev.name === me() && navigator.vibrate) navigator.vibrate(ev.verdict === "perfect" ? [20, 30, 20] : SUCCESS.concat(["counter"]).includes(ev.verdict) ? 15 : 60);
    }
    const pts = d.points || {}, kills = d.kills || {};
    hudA.textContent = d.duel ? "거합 " + d.duel.round + " / " + d.duel.rounds : "적 공격 " + Math.min(d.index, d.total) + " / " + d.total;
    hudB.textContent = isHost ? "" : "내 점수 " + (pts[me()] || 0) + " · 처치 " + (kills[me()] || 0);
  }
  function onOver(d) {
    if (audio) audio.fadeOut("bgm", 1200);
    phase = "over"; stopSensor(); hud.hidden = true; countEl.hidden = true; zeroBtn.hidden = true; detectEl.textContent = "";
    const who = me();
    const rows = d.ranking.map((n, i) => {
      const r = d.results[n], score = d.scores && Number.isFinite(d.scores[n]) ? d.scores[n] : 0;
      return '<div class="sp-row' + (n === who ? ' is-me' : '') + '"><b>' + (i + 1) + '등</b><span class="who">' + esc(n) + (n === who ? ' (나)' : '') +
        '<small>' + r.points + '점 · 처치 ' + (r.kills || 0) + ' · PERFECT ' + r.perfect + ' · 틀림 ' + r.bad + (r.kos ? ' · 기절 ' + r.kos : '') + (r.avg_error_ms == null ? '' : ' · 평균 오차 ' + r.avg_error_ms + 'ms') + '</small></span>' +
        '<span class="pts">' + score.toLocaleString("ko-KR") + '</span></div>';
    }).join("");
    card.innerHTML = '<h2>검 패링 결과</h2><p>' + (d.winner == null ? '우승자 없음' : '우승: ' + esc(d.winner)) + '</p>' + rows +
      '<p style="margin-top:14px">잠시 후 대회 점수를 집계해요 →</p>';
    card.hidden = false;
  }
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data), d = msg.data || {};
    if (msg.type === "sp_count") onCount(d);
    else if (msg.type === "sp_poses") setTargets(d.poses);
    else if (msg.type === "sp_test_swing") { if (audio && d.name === me()) audio.play("swing"); }      // 카운트다운 중 시험 휘두름 소리
    else if (msg.type === "sp_state") onState(d);
    else if (msg.type === "sp_over") onOver(d);
    else if (msg.type === "round_start" && d.game_id === "sword_parry") setTimeout(() => {   // 게임 설명 화면(다른 코드가 그린 뒤)에 폰 잡는 법을 끼워 넣는다
      const extra = document.getElementById("guide-extra");
      if (extra && !extra.querySelector(".sp-grip")) extra.prepend(gripFigure());
    }, 0);
    else if (["round_start", "round_result", "return_lobby", "match_cancelled", "match_error", "game_cancelled"].includes(msg.type)) hide();
  });
  ws.addEventListener("close", () => {
    stopSensor();
    if (!root.hidden && !isHost) { banner.textContent = "서버 연결이 끊겼어요. 새로고침해 주세요"; banner.hidden = false; }
  });

  // ---------- 그리기: 1인칭 검술 장면 (모두 캔버스로 직접 그린다) ----------
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = (t) => 1 - Math.pow(1 - clamp01(t), 3);
  const deg = (a) => a * Math.PI / 180;
  // 적의 검 동작: 손 위치(적 키 E 기준, 몸통 중심이 원점)와 칼날 각도(화면 각도, 위쪽 = -90도)
  const EK = {
    idle: {x: .30, y: .22, a: -75},
    up:    {p0: {x: .22, y: .55, a: -70},  p1: {x: .10, y: -.45, a: -100}},
    down:  {p0: {x: .10, y: -.62, a: -95}, p1: {x: .20, y: .55, a: 25}},
    left:  {p0: {x: .55, y: -.10, a: -30}, p1: {x: -.55, y: .10, a: -150}},
    right: {p0: {x: -.55, y: -.10, a: -150}, p1: {x: .55, y: .10, a: -30}},
  };

  function blade(g, hx, hy, ang, len, wid, steel, glow) {              // 칼: 손잡이 + 날 (hx,hy에서 ang 방향)
    g.save(); g.translate(hx, hy); g.rotate(deg(ang));
    if (glow) { g.shadowColor = glow; g.shadowBlur = len * .15; }
    g.fillStyle = "#3b2418"; g.fillRect(-len * .2, -wid * .45, len * .2, wid * .9);                       // 손잡이
    g.fillStyle = "#d9b45a"; g.fillRect(-wid * .25, -wid * 1.3, wid * .5, wid * 2.6);                     // 날밑
    const gr = g.createLinearGradient(0, -wid, 0, wid); gr.addColorStop(0, "#ffffff"); gr.addColorStop(.5, steel); gr.addColorStop(1, "#7d8aa6");
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, -wid * .6); g.lineTo(len * .92, -wid * .35); g.lineTo(len, 0); g.lineTo(0, wid * .6); g.closePath(); g.fill();
    g.restore();
  }
  // 적: e = 부드럽게 따라가는 현재 동작 {x, y, a, lean, scale}. 목표 동작이 바뀌어도 툭 끊기지 않게 매 프레임 조금씩 다가간다.
  function drawEnemy(g, ex, ey, E, pose, e, now) {
    g.save(); g.globalAlpha *= pose.alpha;
    const feetY = ey + E * .5, bob = Math.sin(now / 650) * E * .008, sway = Math.sin(now / 1100) * E * .01;       // 숨쉬기와 몸 흔들림
    g.fillStyle = "rgba(0,0,0,.35)"; g.beginPath(); g.ellipse(ex, feetY, E * .3, E * .06, 0, 0, Math.PI * 2); g.fill();   // 그림자
    g.translate(ex, feetY);
    if (pose.kind === "defeated") { const q = ease(pose.q); g.rotate(q * 1.3); g.translate(0, q * E * .1); g.globalAlpha *= 1 - clamp01((pose.q - .35) / .65); }
    g.rotate(deg(e.lean)); g.scale(e.scale, e.scale);
    g.translate(sway, -feetY + ey + bob);                        // 이제 원점이 몸통 중심
    g.fillStyle = "#241a2b"; g.fillRect(-E * .15, E * .17, E * .12, E * .33); g.fillRect(E * .03, E * .17, E * .12, E * .33);   // 다리
    const body = g.createLinearGradient(-E * .2, 0, E * .2, 0); body.addColorStop(0, "#4a2f3a"); body.addColorStop(.5, "#6b3f4d"); body.addColorStop(1, "#3a2430");
    g.fillStyle = body; g.beginPath(); g.moveTo(-E * .2, -E * .22); g.lineTo(E * .2, -E * .22); g.lineTo(E * .15, E * .2); g.lineTo(-E * .15, E * .2); g.closePath(); g.fill();
    g.fillStyle = "#c9a14a"; g.fillRect(-E * .16, E * .02, E * .32, E * .04);                              // 허리띠
    g.fillStyle = "#2c1b22"; g.fillRect(-E * .23, -E * .24, E * .09, E * .1); g.fillRect(E * .14, -E * .24, E * .09, E * .1);    // 어깨 갑옷
    g.fillStyle = "#d9a98c"; g.beginPath(); g.arc(0, -E * .33, E * .095, 0, Math.PI * 2); g.fill();      // 머리와 투구
    g.fillStyle = "#2c1b22"; g.beginPath(); g.arc(0, -E * .35, E * .115, Math.PI, 0); g.closePath(); g.fill();
    g.fillStyle = "#c9a14a"; g.beginPath(); g.moveTo(-E * .02, -E * .46); g.lineTo(-E * .13, -E * .6); g.lineTo(E * .0, -E * .47); g.lineTo(E * .13, -E * .6); g.lineTo(E * .02, -E * .46); g.closePath(); g.fill();
    g.fillStyle = pose.feint ? "#9aa3b5" : (pose.kind === "defeated" || pose.dead) ? "#555" : "#ff4d3d";
    g.fillRect(-E * .06, -E * .335, E * .04, E * .018); g.fillRect(E * .02, -E * .335, E * .04, E * .018);   // 눈
    if (pose.kind === "stagger") {                                        // 머리 위에서 별이 빙글빙글
      for (let i = 0; i < 4; i++) {
        const an = now / 260 + i * Math.PI / 2, sx = Math.cos(an) * E * .17, sy = -E * .47 + Math.sin(an) * E * .035, sz = E * .035 * (1 + .3 * Math.sin(an));
        g.save(); g.translate(sx, sy); g.rotate(now / 200 + i); g.fillStyle = "#ffe066"; g.beginPath();
        for (let k = 0; k < 10; k++) { const r = k % 2 ? sz * .45 : sz, aa = k * Math.PI / 5; g.lineTo(Math.cos(aa) * r, Math.sin(aa) * r); }
        g.closePath(); g.fill(); g.restore();
      }
    }
    const hx = e.x * E, hy = e.y * E;                                    // 칼 든 팔과 칼
    g.strokeStyle = "#4a2f3a"; g.lineWidth = E * .07; g.lineCap = "round";
    g.beginPath(); g.moveTo(E * .18, -E * .17); g.lineTo(hx, hy); g.stroke();
    g.beginPath(); g.moveTo(-E * .18, -E * .17); g.lineTo(-E * .24, E * .08); g.stroke();
    const hot = pose.kind === "windup" && pose.strike > 0;
    blade(g, hx, hy, e.a, E * .8, E * .035, pose.feint ? "#aab2c3" : "#d6dcea", hot ? "#ff5a4d" : null);
    if (hot && pose.strike < 1 && !pose.feint) {                         // 공격 궤적 (휘두르는 순간)
      const dk = EK[pose.dir]; g.globalAlpha *= .5; g.strokeStyle = "#ffb3a8"; g.lineWidth = E * .05;
      g.beginPath(); g.moveTo(dk.p0.x * E, dk.p0.y * E); g.lineTo(hx, hy); g.stroke();
    }
    g.restore();
  }
  function glowSpot(g, ex, ey, E, dir, color, pulse) {                  // 빈틈/반격 지점 (적 몸의 방향 쪽)
    const off = {up: [0, -.33], down: [0, .34], left: [-.2, 0], right: [.2, 0]}[dir];
    const x = ex + off[0] * E, y = ey + off[1] * E, r = E * (.14 + .03 * Math.sin(pulse * 8));
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 1.6); gr.addColorStop(0, color); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.save(); g.globalAlpha *= .9; g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 1.6, 0, Math.PI * 2); g.fill(); g.restore();
  }
  function arrowShape(g, len, w) {
    g.beginPath(); g.moveTo(-len / 2, -w / 4); g.lineTo(len * .1, -w / 4); g.lineTo(len * .1, -w / 2); g.lineTo(len / 2, 0);
    g.lineTo(len * .1, w / 2); g.lineTo(len * .1, w / 4); g.lineTo(-len / 2, w / 4); g.closePath();
  }
  function drawCue(g, cx, cy, R, dir, left, dur, color, ring, label, ty) {   // 방향 화살표 + 줄어드는 원(타이밍)
    g.save();
    if (ring) {
      const p = clamp01(left / dur), near = Math.abs(left) <= .15;
      g.lineWidth = Math.max(3, R * .08); g.strokeStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.arc(cx, cy, R * .62, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = near ? "#ffd166" : color; g.globalAlpha = left < 0 ? Math.max(0, 1 + left / .3) : 1;
      g.lineWidth = Math.max(4, R * .12); g.beginPath(); g.arc(cx, cy, R * (.62 + .6 * p), 0, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
    }
    g.translate(cx, cy); g.rotate(ANGLE[dir]); arrowShape(g, R * 1.1, R * .7);
    g.fillStyle = color; g.globalAlpha = .88; g.fill(); g.globalAlpha = 1; g.lineWidth = R * .05; g.strokeStyle = "#fff"; g.stroke();
    g.restore();
    if (label) { g.save(); g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "bold " + Math.round(R * .38) + "px sans-serif"; g.shadowColor = "#000"; g.shadowBlur = 6; g.fillText(label, cx, ty); g.restore(); }
  }

  // 내 칼 (1인칭 3D). 폰 칼끝 방향을 3차원 벡터로 만들어 원근 투영으로 그린다. 칼자루(손잡이, 날밑, 끝장식)도 같이 보인다.
  // 좌표: x=오른쪽, y=앞(깊이), z=위. 손은 화면 오른쪽 아래에 고정되고 칼끝 방향만 폰을 따라간다.
  function renderSword(g, bx, by, bw, bh, lat, fwd, alpha, glowColor) {
    const la = lat * 1.0, v = -fwd * 1.0;                              // pose(-1~1) -> 각도(라디안). 실제 기울기보다 조금 크게 보여 준다
    const d = [Math.sin(la) * Math.cos(v), Math.cos(la) * Math.cos(v), Math.sin(v)];
    const fl = Math.min(bw * 1.1, bh * .85), cx = bx + bw / 2, cy = by + bh * .5;
    const proj = (P) => { const y = Math.max(.12, P[1]); return [cx + fl * P[0] / y, cy - fl * P[2] / y, fl / y]; };
    const H = [.12, .8, -.3];
    const add = (P, dir, t) => [P[0] + dir[0] * t, P[1] + dir[1] * t, P[2] + dir[2] * t];
    let side = [d[1], -d[0], 0]; const sl = Math.hypot(side[0], side[1]);   // 칼날 폭 방향 (수평)
    side = sl < .2 ? [1, 0, 0] : [side[0] / sl, side[1] / sl, 0];
    const quad = (P0, P1, w0, w1, fill, stroke) => {
      const c = [add(P0, side, -w0), add(P0, side, w0), add(P1, side, w1), add(P1, side, -w1)].map(proj);
      g.beginPath(); g.moveTo(c[0][0], c[0][1]); for (let i = 1; i < 4; i++) g.lineTo(c[i][0], c[i][1]); g.closePath();
      g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); }
    };
    const line = (P0, P1, w, color) => { const a = proj(P0), c = proj(P1); g.strokeStyle = color; g.lineCap = "round"; g.lineWidth = Math.max(2, w * (a[2] + c[2]) / 2); g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(c[0], c[1]); g.stroke(); };
    g.save(); g.globalAlpha *= alpha;
    const tip = add(H, d, 1.9), grip0 = add(H, d, -.34), guardL = add(H, side, -.14), guardR = add(H, side, .14);
    line(H, grip0, .045, "#4a2c18"); line(add(H, d, -.1), add(H, d, -.14), .05, "#2b190d");                         // 손잡이 (감싼 무늬)
    line(add(grip0, d, -.01), add(grip0, d, -.03), .075, "#c9a14a");                                                   // 끝장식(포멜)
    // 칼날
    const g0 = proj(H), g1 = proj(tip), gr = g.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
    gr.addColorStop(0, "#f4f8ff"); gr.addColorStop(1, glowColor ? "#9fd8ff" : "#c9d6ea");
    if (glowColor) { g.shadowColor = glowColor; g.shadowBlur = 18; }
    quad(H, tip, .05, .025, gr, "#7f92b3"); g.shadowBlur = 0;
    line(add(H, d, .05), add(tip, d, -.1), .008, "rgba(90,110,150,.7)");                                               // 칼날 중앙 선
    line(guardL, guardR, .03, "#d4af37");                                                                               // 날밑(가드)
    g.restore();
  }
  function drawMySword(g, bx, by, bw, bh, p, now) {
    const cur = p.pose;
    for (let i = 4; i >= 1; i--) {                                       // 잔상: 조금 전 칼 위치. 빨리 움직일수록 진하게
      const then = poseAt(p.hist, now - i * 35); if (!then) continue;
      const diff = Math.hypot(cur.lat - then.lat, cur.fwd - then.fwd), a = Math.min(.4, diff * 1.0) * (1 - i * .18);
      if (a < .03) continue;
      renderSword(g, bx, by, bw, bh, then.lat, then.fwd, a, "#7fc4ff");
    }
    const old = poseAt(p.hist, now - 100) || cur, fast = Math.hypot(cur.lat - old.lat, cur.fwd - old.fwd) > .35;
    renderSword(g, bx, by, bw, bh, cur.lat, cur.fwd, 1, fast ? "#7fc4ff" : null);
  }
  function poseAt(hist, t) {                                             // 기록된 칼 기울기 중 t(ms) 이전의 가장 가까운 값
    for (let i = hist.length - 1; i >= 0; i--) if (hist[i].t <= t) return hist[i];
    return null;
  }
  function drawSpark(g, cx, cy, E, sp, now) {
    if (!sp) return; const age = now - sp.at; if (age > 450) return;
    const q = age / 450; g.save(); g.globalAlpha = 1 - q; g.translate(cx, cy);
    if (sp.type === "clash") {
      g.strokeStyle = sp.v === "perfect" ? "#ffe08a" : "#ffffff"; g.lineWidth = Math.max(2, E * .02);
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2 + .2, r1 = E * (.08 + .35 * q), r2 = r1 + E * .12 * (1 - q); g.beginPath(); g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); g.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); g.stroke(); }
    } else {
      g.strokeStyle = "#ffffff"; g.lineWidth = Math.max(3, E * .05) * (1 - q); g.lineCap = "round";
      g.beginPath(); g.moveTo(-E * .35, E * .3 * (1 - 2 * q)); g.lineTo(E * .35, -E * .3 * (1 - 2 * q)); g.stroke();
    }
    g.restore();
  }
  function wrapText(g, text, x, y, size, color, alpha) {
    g.save(); g.globalAlpha = alpha; g.fillStyle = color; g.textAlign = "center"; g.font = "bold " + size + "px sans-serif";
    g.shadowColor = "#000"; g.shadowBlur = 8; g.fillText(text, x, y); g.restore();
  }


  // ---------- 연출 도우미 ----------
  function drawSkull(g, x, y, r) {                                       // 페인트 표시 (해골)
    g.save(); g.translate(x, y); g.fillStyle = "rgba(240,240,250,.92)";
    g.beginPath(); g.arc(0, -r * .1, r * .8, Math.PI, 0); g.lineTo(r * .55, r * .6); g.lineTo(-r * .55, r * .6); g.closePath(); g.fill();
    g.fillStyle = "#1a1a24"; g.beginPath(); g.arc(-r * .3, -r * .1, r * .2, 0, 7); g.fill(); g.beginPath(); g.arc(r * .3, -r * .1, r * .2, 0, 7); g.fill();
    g.fillRect(-r * .06, r * .2, r * .12, r * .25); g.restore();
  }
  function drawHeart(g, x, y, s, full) {
    g.save(); g.translate(x, y); g.scale(s, s); g.beginPath();
    g.moveTo(0, .35); g.bezierCurveTo(-1, -.25, -.45, -.95, 0, -.45); g.bezierCurveTo(.45, -.95, 1, -.25, 0, .35); g.closePath();
    if (full) { g.fillStyle = "#ff4d6d"; g.fill(); }
    g.lineWidth = .12; g.strokeStyle = "rgba(255,255,255," + (full ? 1 : .45) + ")"; g.stroke(); g.restore();
  }
  function drawBang(g, x, y, E) {                                        // 공격 직전의 느낌표
    const r = E * .07; g.save(); g.fillStyle = "#ff3b30"; g.strokeStyle = "#fff"; g.lineWidth = Math.max(2, r * .18);
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
    g.fillStyle = "#fff"; g.textAlign = "center"; g.font = "bold " + Math.round(r * 1.5) + "px sans-serif"; g.fillText("!", x, y + r * .52); g.restore();
  }
  function drawSlashTrail(g, bx, by, bw, bh, cx, cy, sw, now) {          // 휘두른 방향으로 번쩍이는 베기 궤적
    const age = now - sw.at, DUR = 320; if (age < 0 || age > DUR) return;
    const q = age / DUR, L = Math.min(bw, bh) * 1.05;
    const v = {right: [1, .3], left: [-1, .3], up: [.25, -1], down: [.25, 1]}[sw.dir] || [1, 0], n = Math.hypot(v[0], v[1]), vx = v[0] / n, vy = v[1] / n;
    const sx = cx - vx * L / 2, sy = cy - vy * L / 2, head = ease(Math.min(1, q * 2.4)), tail = Math.max(0, head - .62);
    const fade = 1 - clamp01((q - .35) / .65), w0 = Math.min(bw, bh) * .05 * sw.power, N = 14;
    g.save(); g.lineCap = "round"; g.shadowColor = "#7fd0ff"; g.shadowBlur = w0;
    for (let i = 0; i < N; i++) {                                        // 머리 쪽이 굵고 밝은 꼬리
      const a0 = tail + (head - tail) * i / N, a1 = tail + (head - tail) * (i + 1) / N, k = (i + 1) / N;
      g.strokeStyle = "rgba(255,255,255," + (fade * (.15 + .85 * k)) + ")"; g.lineWidth = Math.max(1, w0 * k * (1 - q * .5));
      g.beginPath(); g.moveTo(sx + vx * L * a0, sy + vy * L * a0); g.lineTo(sx + vx * L * a1, sy + vy * L * a1); g.stroke();
    }
    g.restore();
  }
  function spawnParticles(p, kind, ex, ey, E) {
    const add = (n, f) => { for (let i = 0; i < n; i++) { const q = f(); q.max = q.life; p.parts.push(q); } };
    const colors = ["#ffffff", "#ffe9a8", "#ff9d5c", "#9fd8ff"];
    if (kind === "cut") {                                                // 갈라지는 선을 따라 불꽃이 튄다
      const ang = p.cutAng, ca = Math.cos(ang), sa = Math.sin(ang);
      add(36, () => {
        const along = (Math.random() - .5) * E * .7, sp = E * (.4 + Math.random() * 1.2), sg = Math.random() < .5 ? -1 : 1;
        return {x: ex + ca * along, y: ey + sa * along, vx: -sa * sg * sp + ca * (Math.random() - .5) * E * .6, vy: ca * sg * sp + sa * (Math.random() - .5) * E * .6 - E * .3,
                life: .4 + Math.random() * .5, size: E * (.012 + Math.random() * .022), color: colors[Math.floor(Math.random() * colors.length)]};
      });
    } else {                                                             // 칼이 부딪히는 불꽃
      add(18, () => { const a = Math.random() * Math.PI * 2, sp = E * (.5 + Math.random());
        return {x: ex, y: ey - E * .02, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - E * .2, life: .25 + Math.random() * .3, size: E * (.01 + Math.random() * .018), color: Math.random() < .5 ? "#ffe08a" : "#ffffff"}; });
    }
    if (p.parts.length > 160) p.parts.splice(0, p.parts.length - 160);
  }
  function drawParticles(g, p, dt, E) {
    const grav = E * 2.6;
    for (let i = p.parts.length - 1; i >= 0; i--) {
      const q = p.parts[i]; q.life -= dt; if (q.life <= 0) { p.parts.splice(i, 1); continue; }
      q.vy += grav * dt; q.x += q.vx * dt; q.y += q.vy * dt;
      g.globalAlpha = clamp01(q.life / q.max); g.fillStyle = q.color; g.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    g.globalAlpha = 1;
  }
  // 베어진 적: 베기 선을 따라 둘로 갈라져 벌어지고 떨어진다
  function drawEnemyCut(g, ex, ey, E, e, animNow, pose, p) {
    const age = Math.max(0, animNow - p.killAt) / 1000, q = clamp01(age / .9), ang = p.cutAng, nx = -Math.sin(ang), ny = Math.cos(ang);
    const off = ease(q) * E * .24, drop = q * q * E * .38, rot = q * .32, fade = 1 - clamp01((age - .5) / .5);
    for (const side of [-1, 1]) {
      g.save();
      g.translate(ex, ey); g.rotate(ang); g.beginPath();
      if (side < 0) g.rect(-E * 2, -E * 2, E * 4, E * 2); else g.rect(-E * 2, 0, E * 4, E * 2);
      g.clip(); g.rotate(-ang); g.translate(-ex, -ey);                  // 한쪽 반만 보이게 자른 뒤
      g.translate(nx * off * side, ny * off * side + drop * (side > 0 ? 1 : .55));                 // 벌리고 떨어뜨린다
      g.translate(ex, ey); g.rotate(rot * side * .7); g.translate(-ex, -ey);
      drawEnemy(g, ex, ey, E, {kind: "idle", alpha: fade, dead: true}, e, animNow);
      g.restore();
    }
    if (age < .4) {                                                      // 베인 자국의 흰 빛
      g.save(); g.translate(ex, ey); g.rotate(ang); g.globalAlpha = 1 - age / .4; g.strokeStyle = "#ffffff"; g.lineCap = "round";
      g.shadowColor = "#bfe3ff"; g.shadowBlur = E * .06; g.lineWidth = Math.max(2, E * .03 * (1 - age / .4));
      g.beginPath(); g.moveTo(-E * .6, 0); g.lineTo(E * .6, 0); g.stroke(); g.restore();
    }
  }
  function drawDuelTop(g, bx, by, bw, bh, duel, now) {                   // 거합 안내 글자
    const size = Math.round(Math.min(bw * .09, bh * .07)), cx = bx + bw / 2, since = duel.since + (now - snapAt) / 1000;
    if (duel.state === "wait") {
      if (since < DUEL_READY) {
        wrapText(g, "자세!", cx, by + bh * .17, Math.round(size * 1.6), "#ffffff", 1);
        wrapText(g, "신호가 나면 방향대로 먼저 베요", cx, by + bh * .17 + size * 1.3, Math.round(size * .7), "#cfe0ff", 1);
      } else wrapText(g, "…", cx, by + bh * .13, Math.round(size * 2.2), "rgba(255,255,255,.55)", 1);
    } else if (duel.state === "result") {
      const order = duel.order || [], rt = duel.rt || {}, sz = Math.round(size * .85);
      let y = by + bh * .15;
      order.forEach((n, i) => { wrapText(g, (i + 1) + "등  " + n + "  " + (rt[n] != null ? rt[n].toFixed(2) : "?") + "초", cx, y, sz, i === 0 ? "#ffd166" : "#e6eeff", 1); y += sz * 1.3; });
      names.filter((n) => !order.includes(n)).forEach((n) => { wrapText(g, n + "  놓침", cx, y, sz, "#ff9a9a", 1); y += sz * 1.3; });
    }
  }

  // 한 사람의 장면을 (bx,by,bw,bh) 칸 안에 그린다. 폰은 화면 전체, 노트북은 사람마다 한 칸.
  function drawScene(g, bx, by, bw, bh, name, now) {
    const p = P(name), duel = snap && snap.duel, dt = Math.min(.05, p.lastT ? (now - p.lastT) / 1000 : .016); p.lastT = now;
    const frozen = now < p.stopUntil, animNow = frozen ? p.stopAt : now, dtSim = frozen ? 0 : dt;      // 히트스톱: 베는 순간 화면이 잠깐 멈춘다
    if (isHost || REMOTE || name !== me()) {                             // 서버에서 받은 칼 기울기를 부드럽게 따라간다 (내 센서 값은 그대로)
      const k = 1 - Math.exp(-dt * 18);
      p.pose = {lat: lerp(p.pose.lat, p.target.lat, k), fwd: lerp(p.pose.fwd, p.target.fwd, k)};
    }
    p.hist.push({t: now, lat: p.pose.lat, fwd: p.pose.fwd}); while (p.hist.length && now - p.hist[0].t > 400) p.hist.shift();
    g.save(); g.beginPath(); g.rect(bx, by, bw, bh); g.clip();
    if (p.shake && now - p.shake.at < p.shake.dur) {                     // 화면 흔들림
      const amp = p.shake.amp * (1 - (now - p.shake.at) / p.shake.dur) * Math.min(bw, bh) / 400;
      g.translate((Math.random() - .5) * 2 * amp, (Math.random() - .5) * 2 * amp);
    }
    // 배경: 해질녘 하늘 + 도장 바닥 (흔들려도 가장자리가 비지 않게 조금 크게 그린다)
    const M = 28;
    const sky = g.createLinearGradient(0, by, 0, by + bh * .66); sky.addColorStop(0, "#1b2347"); sky.addColorStop(.7, "#7a3d52"); sky.addColorStop(1, "#d08a5a");
    g.fillStyle = sky; g.fillRect(bx - M, by - M, bw + 2 * M, bh * .66 + M);
    g.fillStyle = "rgba(255,244,214,.22)"; g.beginPath(); g.arc(bx + bw * .8, by + bh * .16, Math.min(bw, bh) * .08, 0, Math.PI * 2); g.fill();
    const floor = g.createLinearGradient(0, by + bh * .66, 0, by + bh); floor.addColorStop(0, "#3a2a22"); floor.addColorStop(1, "#150e0b");
    g.fillStyle = floor; g.fillRect(bx - M, by + bh * .66, bw + 2 * M, bh * .34 + M);
    g.strokeStyle = "rgba(255,220,170,.10)"; g.lineWidth = 2;
    for (let i = -4; i <= 4; i++) { g.beginPath(); g.moveTo(bx + bw / 2 + i * bw * .04, by + bh * .66); g.lineTo(bx + bw / 2 + i * bw * .35, by + bh); g.stroke(); }
    if (duel) { g.fillStyle = "rgba(0,0,12," + (duel.state === "wait" ? .5 : .28) + ")"; g.fillRect(bx - M, by - M, bw + 2 * M, bh + 2 * M); }
    const a = duel ? null : snap && snap.attack;
    const counter = snap && snap.counters && snap.counters[name];
    const E = Math.min(bh * .5, bw * .95), ex = bx + bw / 2, ey = by + bh * .66 - E * .5 + E * .08;
    const left = duel ? 1 : a ? (p.strikeEst - now) / 1000 : 0;          // 공격까지 남은 시간(초). 서버 상태 사이는 보간
    const cLeft = counter ? (p.counterEst - now) / 1000 : 0;
    const v = a && p.verd && p.verd.aid === a.id ? p.verd : null;
    const won = v && SUCCESS.includes(v.v);
    const answered = !!(duel && (duel.answered || []).includes(name));
    // 적의 목표 자세
    let pose = {kind: "idle", alpha: 1}, show = true;
    if (p.killAid !== null) { const age = animNow - p.killAt; if (age < 1000) pose = {kind: "defeated", alpha: 1, q: age / 1000}; else show = false; }
    else if (counter) pose = {kind: "stagger", alpha: 1};
    else if (duel) { if (duel.state === "signal" && !answered) pose = duel.kind === "opening" ? {kind: "exposed", alpha: 1} : {kind: "windup", dir: duel.dir, feint: false, strike: 0, alpha: 1}; }
    else if (a) {
      if (a.kind === "opening") pose = left > 0 ? {kind: "exposed", alpha: 1} : {kind: "windup", dir: "down", strike: clamp01(-left / .12), alpha: 1};
      else if (won) pose = {kind: "stagger", alpha: 1};
      else if (a.feint && left <= 0) pose = {kind: "idle", alpha: 1};
      else pose = {kind: "windup", dir: a.dir, feint: a.feint, strike: left > 0 ? 0 : clamp01(-left / .12), alpha: 1};
    }
    if ((a || duel) && p.appearAt && now - p.appearAt < 350 && p.killAid === null) pose.alpha = Math.min(pose.alpha, (now - p.appearAt) / 350);
    // 목표 칼 동작/기울기/크기 -> 현재 동작이 부드럽게 따라간다
    let t = {x: EK.idle.x, y: EK.idle.y, a: EK.idle.a, lean: 0, scale: 1}, rate = 9;
    if (pose.kind === "windup") {
      const dk = EK[pose.dir]; t = {x: dk.p0.x, y: dk.p0.y, a: dk.p0.a, lean: 0, scale: 1}; rate = 8;
      if (pose.strike > 0) { t = {x: dk.p1.x, y: dk.p1.y, a: dk.p1.a, lean: 0, scale: 1.05}; rate = 26; }
      else if (left < .35) { t.x += (dk.p0.x - dk.p1.x) * .12; t.y += (dk.p0.y - dk.p1.y) * .12; t.scale = .98; }       // 휘두르기 직전 살짝 뒤로 당긴다
      if (pose.feint && left > 0) t.x += Math.sin(animNow / 40) * .015;                                              // 페인트는 칼이 떨린다
    } else if (pose.kind === "exposed") t = {x: .30, y: .30, a: -20, lean: 3, scale: 1};
    else if (pose.kind === "stagger") { t = {x: .30 + Math.sin(animNow / 150) * .05, y: .32, a: -20 + Math.sin(animNow / 150) * 12, lean: Math.sin(animNow / 170) * 9, scale: .97}; rate = 12; }   // 헤롱헤롱: 몸이 휘청휘청
    else if (pose.kind === "defeated") t = {x: .32, y: .30, a: 10, lean: 0, scale: 1};
    if (!p.e) p.e = {x: t.x, y: t.y, a: t.a, lean: 0, scale: 1};
    const k = 1 - Math.exp(-dtSim * rate), e = p.e;
    e.x = lerp(e.x, t.x, k); e.y = lerp(e.y, t.y, k); e.a = lerp(e.a, t.a, k); e.lean = lerp(e.lean, t.lean, k); e.scale = lerp(e.scale, t.scale, k);
    if (p.spawn) { spawnParticles(p, p.spawn, ex, ey, E); p.spawn = null; }
    if (show) {
      if (a && a.kind === "opening" && !won && left > -.05) glowSpot(g, ex, ey, E, a.dir, "#5ee0ff", now / 1000);
      if (counter) glowSpot(g, ex, ey, E, counter.dir, "#ffd166", now / 1000);
      if (pose.kind === "defeated") drawEnemyCut(g, ex, ey, E, e, animNow, pose, p); else drawEnemy(g, ex, ey, E, pose, e, animNow);
    }
    drawSpark(g, ex, ey - E * .02, E, p.spark, animNow);
    drawParticles(g, p, dtSim, E);
    if (p.swing) drawSlashTrail(g, bx, by, bw, bh, ex, ey, p.swing, now);
    drawMySword(g, bx, by, bw, bh, p, now);
    if (phase === "count" && aimingNow) {                                // 처음 4초: 칼끝을 겨눌 목표점
      const ax = bx + bw / 2, ay = by + bh * .5, pr = Math.min(bw, bh) * (.05 + .012 * Math.sin(now / 160));
      g.save(); g.strokeStyle = "#ffd166"; g.lineWidth = 3; g.beginPath(); g.arc(ax, ay, pr * 1.8, 0, Math.PI * 2); g.stroke();
      g.fillStyle = "#ff4d3d"; g.beginPath(); g.arc(ax, ay, pr * .6, 0, Math.PI * 2); g.fill(); g.restore();
    }
    // 방향 안내 (칼 위에 겹쳐 그린다)
    const R = E * .3, cy = ey - E * .02;
    if (show && counter) drawCue(g, ex, cy, R, counter.dir, cLeft, counter.dur || .5, "#ffc83a", true, "반격!", by + bh * .83);      // 원은 반격에만 나온다
    else if (duel) {
      if (show && duel.state === "signal" && !answered) {
        if (duel.kind === "opening") drawCue(g, ex, cy, R * 1.2, duel.dir, 0, 1, "#38bdf8", false, "빈틈! 베어라!", by + bh * .83);      // 빈틈 베기: 파란 화살표
        else drawCue(g, ex, cy, R * 1.2, duel.dir, 0, 1, "#ff4d3d", false, "막아라!", by + bh * .83);                                  // 막기: 빨간 화살표
      }
    }
    else if (show && a && !v && left > -.3) {
      const tag = a.chain ? "연속! " : a.ambush ? "기습! " : "";
      if (a.kind === "opening") drawCue(g, ex, cy, R, a.dir, left, a.dur, "#38bdf8", true, "빈틈! 베어요", by + bh * .83);
      else if (a.feint) { drawCue(g, ex, cy, R, a.dir, left, a.dur, "#9aa3b5", a.ring, "페인트! 참아요", by + bh * .83); drawSkull(g, ex, cy, R * .5); }
      else {
        drawCue(g, ex, cy, R, a.dir, left, a.dur, "#ff5a4d", a.ring, tag + "막아요!", by + bh * .83);
        if (!a.ring && left < .22 && left > -.05) drawBang(g, ex + E * .05, ey - E * .66, E);           // 원이 없을 때의 신호: 공격 직전 느낌표
      }
    }
    // 맞았을 때 붉은 화면
    let hit = 0;
    if (a && !a.feint && !won && left < 0 && (!v || !SUCCESS.includes(v.v))) hit = Math.max(hit, .5 * clamp01(1 + left / .5));
    if (now - p.hitAt < 400) hit = Math.max(hit, .4 * (1 - (now - p.hitAt) / 400));
    if (hit > 0) { const vg = g.createRadialGradient(bx + bw / 2, by + bh / 2, Math.min(bw, bh) * .2, bx + bw / 2, by + bh / 2, Math.max(bw, bh) * .75); vg.addColorStop(0, "rgba(255,0,0,0)"); vg.addColorStop(1, "rgba(255,30,30," + hit + ")"); g.fillStyle = vg; g.fillRect(bx, by, bw, bh); }
    if (duel && duel.state === "wait") {                                 // 정적: 시간이 갈수록 화면 가장자리가 조여 온다
      const since = duel.since + (now - snapAt) / 1000, c = clamp01(since / 3.5), pulse = .06 * Math.sin(now / 150) * c;
      const vg = g.createRadialGradient(bx + bw / 2, by + bh * .5, Math.min(bw, bh) * (.72 - .34 * c), bx + bw / 2, by + bh * .5, Math.max(bw, bh) * .85);
      vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(0,0,0," + (.55 + c * .3 + pulse) + ")"); g.fillStyle = vg; g.fillRect(bx, by, bw, bh);
    }
    if (!duel && p.hp === 1 && p.downUntil <= now) {                     // 체력이 1개 남으면 가장자리가 붉게 뛴다
      const vg = g.createRadialGradient(bx + bw / 2, by + bh / 2, Math.min(bw, bh) * .35, bx + bw / 2, by + bh / 2, Math.max(bw, bh) * .8);
      vg.addColorStop(0, "rgba(255,0,0,0)"); vg.addColorStop(1, "rgba(255,0,30," + (.16 + .1 * Math.sin(now / 220)) + ")"); g.fillStyle = vg; g.fillRect(bx, by, bw, bh);
    }
    if (p.flash && now - p.flash.at < p.flash.dur) { g.fillStyle = "rgba(" + p.flash.rgb + "," + (p.flash.peak * (1 - (now - p.flash.at) / p.flash.dur)) + ")"; g.fillRect(bx, by, bw, bh); }
    if (duel) drawDuelTop(g, bx, by, bw, bh, duel, now);
    // 판정 글자
    if (p.label) { const age = now - p.label.at; if (age < 1000) wrapText(g, p.label.text, bx + bw / 2, by + bh * (.5 - age * .00004), Math.round(Math.min(bw * .1, bh * .07)), p.label.color, Math.min(1, (1000 - age) / 400)); }
    // 기절: 화면이 어두워지고 남은 시간이 보인다
    if (p.downUntil > now) {
      g.fillStyle = "rgba(15,0,0,.6)"; g.fillRect(bx, by, bw, bh);
      wrapText(g, "기절!", bx + bw / 2, by + bh * .42, Math.round(Math.min(bw * .16, bh * .12)), "#ff6b6b", 1);
      wrapText(g, ((p.downUntil - now) / 1000).toFixed(1) + "초 뒤에 일어나요", bx + bw / 2, by + bh * .5, Math.round(Math.min(bw * .07, bh * .05)), "#ffd0d0", 1);
    }
    g.restore();
  }

  function draw() {
    if (!running) return;
    requestAnimationFrame(draw);
    const W = cv.width, H = cv.height, g = ctx, now = performance.now();
    g.clearRect(0, 0, W, H);
    if (phase === "over" || phase === "idle") return;
    if (isHost) {
      const n = Math.max(1, names.length), pad = 8, cw = W / n, top = H * .15;
      const pts = (snap && snap.points) || {}, kills = (snap && snap.kills) || {};
      names.forEach((nm, i) => {
        drawScene(g, cw * i + pad, top, cw - pad * 2, H - top - pad, nm, now);
        g.fillStyle = colors[nm] || "#fff"; g.fillRect(cw * i + pad, top, cw - pad * 2, 6);
        g.textAlign = "center"; g.fillStyle = "#fff"; g.font = "bold " + Math.round(H * .034) + "px sans-serif";
        g.fillText(nm + "  " + (pts[nm] || 0) + "점 · 처치 " + (kills[nm] || 0), cw * i + cw / 2, H * .125, cw - 20);
      });
    } else {
      drawScene(g, 0, 0, W, H, me(), now);
    }
  }
}
