// 검 쓸어베기 화면 (게임 ID는 sword_parry). 노트북(host)은 점수판만, 플레이어 화면은 3D 묘지에서 적을 벤다.
// 3D 그리기는 wave3d.js(three.js)가 하고, 폰 움직임 인식은 swing.js가 한다.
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
  const ARROW = {up: "↑", down: "↓", left: "←", right: "→"};
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

  root.innerHTML =
    '<canvas></canvas><div class="sp-aim" hidden></div><div class="sp-flash"></div><div class="sp-hud' + (isHost ? ' host' : '') + '" hidden><span data-k="a"></span><span data-k="b"></span><span data-k="c"></span></div>' +
    '<div class="sp-board" hidden></div><div class="sp-pop"></div>' +
    '<div class="sp-count" hidden></div><div class="sp-detect"></div>' +
    '<button class="sp-flip" hidden>🎯 지금 자세를 기준으로 (영점)</button>' +
    '<div class="sp-speed"><b>🏃 달리는 중!</b></div><div class="sp-banner" hidden></div><div class="sp-card" hidden></div>';
  const cv = root.querySelector("canvas"), aimEl = root.querySelector(".sp-aim"), flashEl = root.querySelector(".sp-flash"), pop = root.querySelector(".sp-pop");
  const hud = root.querySelector(".sp-hud"), hudA = hud.children[0], hudB = hud.children[1], hudC = hud.children[2], board = root.querySelector(".sp-board");
  const countEl = root.querySelector(".sp-count"), detectEl = root.querySelector(".sp-detect");
  const speedEl = root.querySelector(".sp-speed"), zeroBtn = root.querySelector(".sp-flip"), banner = root.querySelector(".sp-banner"), card = root.querySelector(".sp-card");

  // 효과음 (Howler 기반 공통 모듈 PartyAudio). 내 화면에서만 내 소리를 낸다
  const audio = !isHost && typeof PartyAudio === "function" ? PartyAudio("/game-assets/sword_parry/audio/", {
    swing: {file: "swing.mp3", group: "effects", volume: .6},
    clash: {file: "clash.mp3", group: "effects", volume: .8},
    slash: {file: "slash.mp3", group: "effects", volume: .9},
    bgm: {file: "bgm.mp3", group: "music", volume: .4, loop: true},      // Intense Fight (Pro Sensory, CC0)
  }) : null;
  if (audio) for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, () => audio.enable(), {capture: true});

  // 웹캠 손목 추적(원격 모드의 노트북 화면에서만): 손목 위치로 칼자루를 옮기고, 쥔 손(왼/오른)을 자동으로 구분해 폰에 알린다
  let wrist = null, camBox = null, handPref = "right", camOff = false;     // handPref: 직접 고른 쥔 손
  // 쥔 손은 직접 고른다(기본 오른손). 자동 인식은 정확도가 낮아 뺐다. 아래 두 함수는 호출하는 곳을 그대로 두려고 남겨 둔 빈 함수다.
  const autoHandOn = () => {}, autoHandLock = () => {};
  if (!isHost && REMOTE && typeof spCreateWrist === "function") {
    camBox = document.createElement("div"); camBox.className = "sp-cam";
    camBox.innerHTML = '<video autoplay playsinline muted hidden></video><div class="sp-cam-state"></div><button class="sp-cam-on">📷 웹캠 켜기 (손목 추적)</button><div class="sp-cam-btns"><button data-m="left">왼손</button><button data-m="right">오른손</button></div>';
    root.appendChild(camBox);
    const stateEl = camBox.querySelector(".sp-cam-state"), btns = [...camBox.querySelectorAll("button")];
    const mark = () => btns.forEach((b) => b.classList.toggle("on", b.dataset.m === wrist.getMode()));
    wrist = spCreateWrist({
      video: camBox.querySelector("video"),
      onStatus: (t) => { stateEl.textContent = t; },
      onHand: (h) => { sendHand(h); mark(); if (world) world.setHandSide(h); },
      onRun: sendRun,
    });
    btns.forEach((b) => { b.onclick = () => { handPref = b.dataset.m; wrist.setMode(b.dataset.m); sendHand(wrist.hand()); if (world) world.setHandSide(wrist.hand()); mark(); }; });
    const onBtn = camBox.querySelector(".sp-cam-on");
    onBtn.onclick = () => { if (wrist.isOn()) { camOff = true; wrist.stop(); onBtn.textContent = "📷 웹캠 켜기 (손목 추적)"; } else { camOff = false; startCam(); onBtn.textContent = "📷 웹캠 끄기 (렉이 심하면)"; } };
    mark();
  }
  // 제자리 달리기 세기(0~1)를 서버에 알린다. 값이 바뀌면 바로, 안 바뀌어도 0.3초마다 (서버는 0.8초 넘게 못 받으면 멈춘 것으로 본다)
  let lastRun = 0, lastRunAt = 0;
  function sendRun(v) {
    if (phase !== "play") return;
    const r = Math.round(v * 20) / 20, now = performance.now();
    if (r === lastRun && now - lastRunAt < 300) return;
    lastRun = r; lastRunAt = now; send({type: "sp_run", data: {v: r}});
  }
  function sendHand(h) { send({type: "sp_hand", data: {hand: h}}); }          // 서버가 폰 컨트롤러에 전해, 다음 기준 맞추기부터 그 손 기준으로 읽는다
  function startCam() { if (wrist && !camOff && !wrist.isOn()) wrist.start(); }

  let phase = "idle", names = [], colors = {}, running = false, zeroed = false, aimingNow = false, practice = false;
  let lastProg = null, encTotal = 0;
  let world = null, worldLoading = null, shown = false, lastPoints = {}, lastKills = {}, lastCombo = {};
  const send = (obj) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };
  const me = () => (isHost ? null : getName());

  // 3D 장면은 처음 필요할 때 불러온다 (게임 설명 화면에서 미리 시작해 두면 기다림이 없다)
  function loadWorld() {
    if (isHost || worldLoading) return worldLoading;
    worldLoading = import("/game-assets/sword_parry/wave3d.js").then((m) => m.createWave(cv, (p) => { if (!world) banner.textContent = "3D 장면 불러오는 중 " + Math.round(p * 100) + "%"; }))
      .then((w) => { world = w; w.setHitHandler((ids, h, v) => { if (phase === "play") send({type: "sp_hit", data: {ids, h: Math.round(h * 100) / 100, v: Math.round(v * 100) / 100}}); }); if (wrist) w.setHandSide(wrist.hand()); banner.hidden = true; resize(); return w; })
      .catch((err) => { console.error("[검 쓸어베기] 3D 장면 실패", err); banner.textContent = "3D 장면을 불러오지 못했어요. 새로고침해 주세요."; banner.hidden = false; worldLoading = null; });
    return worldLoading;
  }
  function resize() {
    if (world && cv.clientWidth) world.resize(cv.clientWidth, cv.clientHeight);
  }
  window.addEventListener("resize", resize);
  function loop() {
    if (!running) return;
    if (world) { const o = wrist && wrist.offset(); world.setHand(o ? o.x : 0, o ? o.y : 0, o ? o.ax : null); world.setRun(phase === "play" && wrist ? wrist.runLevel() : 0); guardHint(); world.render(performance.now()); const r = world.getRun(); speedEl.style.opacity = r < .05 ? 0 : Math.min(1, r * 1.2); speedEl.classList.toggle("fast", r > .5); }
    requestAnimationFrame(loop);
  }
  function show() {
    root.hidden = false;
    if (typeof spPreloadVision === "function" && !isHost && !camOff) spPreloadVision().catch(() => {});   // 준비 화면이 뜨자마자 모델 내려받기 시작
    if (!isHost) loadWorld();
    if (!running) { running = true; resize(); requestAnimationFrame(loop); }
    startCam();                                                       // 화면이 뜨면 웹캠도 시도한다 (권한을 한 번 허용하면 이후 자동)
  }
  function hide() { if (wrist) wrist.stop(); clearTimeout(popTimer); if (audio) audio.stopAll(); if (world) world.stop(); root.hidden = true; running = false; phase = "idle"; card.hidden = true; countEl.hidden = true; hud.hidden = true; zeroBtn.hidden = true; board.hidden = true; aimEl.hidden = true; }

  // ---------- 폰 움직임 (인식 계산은 swing.js) ----------
  let lastPoseSent = 0, lastPoseVal = [9, 9];
  const sensor = spCreateSensor({onSwing: (dir, strength, alt, vec) => onSwing(dir, vec), onPose: (lat, fwd, up) => onPose(lat, fwd, up)});
  function onPose(lat, fwd, up) {                                      // 내 칼은 서버 답을 기다리지 않고 센서 값 그대로 그린다
    if (up === undefined) up = Math.sqrt(Math.max(0, 1 - lat * lat - fwd * fwd));
    if (world) world.setPose(lat, fwd, up);
    blade = {lat, up};
    const now = performance.now();
    if ((phase === "count" || phase === "play") && now - lastPoseSent >= 50 &&
        (Math.abs(lat - lastPoseVal[0]) > .015 || Math.abs(fwd - lastPoseVal[1]) > .015 || now - lastPoseSent > 400)) {
      lastPoseSent = now; lastPoseVal = [lat, fwd];
      send({type: "sp_pose", data: {x: Math.round(lat * 100) / 100, y: Math.round(fwd * 100) / 100, z: Math.round(up * 100) / 100}});
    }
  }
  const DIRV = {left: {h: -1, v: 0}, right: {h: 1, v: 0}, up: {h: 0, v: 1}, down: {h: 0, v: -1}};
  function onSwing(dir, vec) {
    vec = vec || DIRV[dir];                                          // 휘두른 방향 벡터 (h: 오른쪽 +, v: 위쪽 +). 4방향이 아니라 휘두른 그대로 보낸다
    detectEl.textContent = "감지: " + ARROW[dir];
    if (phase === "play" && world && !aimingNow) world.swing(vec.h, vec.v);       // 내 칼은 서버 답을 기다리지 않고 바로 휘두른다
    if (phase === "play" || phase === "count") send({type: "sp_swing", data: {dir, h: vec.h, v: vec.v}});
    if (navigator.vibrate) navigator.vibrate(15);
  }
  function stopSensor() { /* 센서는 켜 둔다: 다음 판에도 다시 켤 필요가 없게 */ }
  async function prepareSensor() {
    if (REMOTE) {                                                  // 원격 모드: 폰 컨트롤러가 센서를 읽는다
      if (!window.remoteControllerConnected) return {ok: false, message: "먼저 휴대폰 컨트롤러를 연결해 주세요."};
      loadWorld(); startCam();                                      // 준비 완료 버튼을 누른 동작 안에서 웹캠을 켠다 (카메라 권한 요청)
      return waitCam();
    }
    if (sensor.isOn()) { loadWorld(); startCam(); return waitCam(); }
    const r = await sensor.request();                               // 준비 완료 버튼 = 사용자 터치 (iPhone 권한)
    if (r.ok) { loadWorld(); startCam(); return waitCam(); }
    return r;
  }
  // 웹캠과 자세 모델이 준비될 때까지 기다렸다가 준비 완료로 넘어간다. 웹캠을 껐거나 못 쓰면 기다리지 않는다 (폰 센서만으로 진행).
  async function waitCam() {
    const t0 = performance.now();
    while (wrist && !camOff && wrist.isLoading() && !wrist.isReady()) {
      if (performance.now() - t0 > 30000) return {ok: false, message: "웹캠 준비가 오래 걸려요. 잠시 뒤 다시 눌러 주세요. (웹캠 끄기를 누르면 건너뛸 수 있어요)"};
      await new Promise((r) => setTimeout(r, 150));
    }
    return {ok: true};
  }
  // 센서 자동 켜기: Android는 권한이 필요 없어 바로 켠다. iPhone은 화면을 처음 터치하는 순간 권한을 요청한다.
  if (!isHost && !REMOTE) {
    const needAsk = typeof (window.DeviceOrientationEvent || {}).requestPermission === "function";
    if (!needAsk) sensor.start();
    else {
      const once = () => { if (sensor.isOn()) { cleanup(); return; } sensor.request().then((r) => { if (r.ok) cleanup(); }); };
      const cleanup = () => { for (const ev of ["touchend", "pointerup", "click"]) document.removeEventListener(ev, once, true); };
      for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, once, true);
    }
  }
  if (!isHost && preparationGuide) preparationGuide.register("sword_parry", prepareSensor);
  zeroBtn.onclick = () => { sensor.zero(); { const r = sensor.zero(); detectEl.textContent = r.ok ? "기준을 다시 맞췄어요." : r.message; } };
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
      '<li>폰 <b>윗면은 위로, 화면은 내 왼쪽</b>(왼손이면 오른쪽)으로 쥐고 노트북을 봐요. 카운트다운 앞 4초 동안 가만히 있으면 그 자세가 기준이에요.</li>' +
      '<li><b>칼끝을 기울이는 방향</b>이 휘두르는 방향이에요(대각선도 OK): 옆으로 쓸기, 앞으로 내려치기, 뒤로 올려치기. 화면의 칼도 똑같이 움직여요.</li></ul>';
    return el;
  }

  // ---------- 화면 연출 ----------
  let popTimer = null;
  function popup(text, color) {
    pop.textContent = text; pop.style.color = color || "#fff"; pop.classList.remove("on"); void pop.offsetWidth; pop.classList.add("on");
  }
  // 보스 표시줄(체력과 막는 방향 안내)
  const bossBox = document.createElement("div"); bossBox.className = "sp-boss"; bossBox.hidden = true;
  bossBox.innerHTML = '<div class="sp-boss-name">해골 기사</div><div class="sp-boss-bar"><i></i></div><div class="sp-boss-hint"></div>';
  root.appendChild(bossBox);
  const bossFill = bossBox.querySelector("i"), bossHintEl = bossBox.querySelector(".sp-boss-hint");
  const BOSS_HINT = "공격 방향과 칼날이 수직이 되게 들고 버텨요! 옆에서 오면 칼을 세우고, 위에서 오면 눕혀요";
  let lastDeflect = 0, bossHpMax = 5, bossActive = false, windAng = null, blade = {lat: 0, up: 1};
  // 막기 안내: 막으려면 칼날을 공격 방향과 수직으로 (game.py의 blade_blocks와 같은 계산). 필요한 칼 모양과 지금 칼 모양을 보여 준다.
  const GUARD_TOL = 40, GUARD_TOL_UP = 55, GUARD_MIN = .45;        // game.py의 GUARD_TOL, GUARD_TOL_UP, GUARD_MIN과 같아야 한다
  const shapeOf = (phi) => { phi = ((phi % 180) + 180) % 180; return phi < 22.5 || phi >= 157.5 ? "─ (눕힘)" : phi < 67.5 ? "╱" : phi < 112.5 ? "│ (세움)" : "╲"; };
  function guardHint() {
    if (windAng === null || isHost) return;
    const need = windAng + 90, m = Math.hypot(blade.lat, blade.up), phi = Math.atan2(blade.up, blade.lat) * 180 / Math.PI;
    let diff = (((phi - need) % 180) + 180) % 180; diff = Math.min(diff, 180 - diff);
    const ok = m >= GUARD_MIN && diff <= (windAng >= 60 && windAng <= 120 ? GUARD_TOL_UP : GUARD_TOL);
    bossHintEl.textContent = (ok ? "✔ 막는 중! 그대로 버텨요" : "칼을 " + shapeOf(need) + " 모양으로!") + "  (지금 " + (m < GUARD_MIN ? "앞으로 뻗음" : shapeOf(phi)) + ")";
    bossHintEl.style.color = ok ? "#7dffb0" : "#ff8a8a";
  }
  const warnEl = document.createElement("div"); warnEl.className = "sp-warn"; warnEl.hidden = true; root.appendChild(warnEl);   // 화면 가장자리에 붉게 뜨는 공격 방향 표시
  function warn(ang) {                                                 // ang: 공격이 오는 방향(도). 그쪽 화면 가장자리가 붉게 빛나고 화살표가 안쪽을 가리킨다
    windAng = ang === null || ang === undefined ? null : ang;
    if (ang === null || ang === undefined) { warnEl.hidden = true; return; }
    const r = ang * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
    warnEl.style.background = "radial-gradient(ellipse at " + (50 + 62 * c) + "% " + (50 - 62 * s) + "%, rgba(255,30,30,.9), rgba(255,30,30,0) 52%)";
    warnEl.innerHTML = '<b style="left:' + (50 + 36 * c) + '%;top:' + (50 - 36 * s) + '%;transform:translate(-50%,-50%) rotate(' + (180 - ang) + 'deg)">➤</b>';
    warnEl.hidden = false;
  }
  function bossUi(show, hp, hint, color) {
    bossBox.hidden = !show; if (!show) return;
    if (hp !== null && hp !== undefined) bossFill.style.width = Math.max(0, hp / bossHpMax * 100) + "%";
    if (hint !== undefined) { bossHintEl.textContent = hint; bossHintEl.style.color = color || "#ffd166"; }
  }
  function flash() { flashEl.classList.remove("on"); void flashEl.offsetWidth; flashEl.classList.add("on"); }
  function drawHud(d) {
    if (isHost) return;
    const n = me(), pts = d.points || {}, kills = d.kills || {};
    hudA.textContent = practice ? "연습 중" : "점수 " + (pts[n] || 0);
    hudB.textContent = practice ? "" : "처치 " + (kills[n] || 0);
    hudC.textContent = !practice && (d.combo && d.combo[n] > 1) ? d.combo[n] + " 콤보!" : (!practice && lastProg && encTotal ? "무리 " + Math.min(lastProg.enc + (lastProg.mode === "walk" ? 0 : 1), encTotal) + "/" + encTotal : "");
  }
  function drawBoard(d) {                       // 노트북(호스트) 화면: 모두의 점수
    const pts = d.points || {}, kills = d.kills || {};
    board.innerHTML = names.slice().sort((a, b) => (pts[b] || 0) - (pts[a] || 0)).map((n, i) =>
      '<div class="sp-brow" style="border-color:' + (colors[n] || "#fff") + '"><b>' + (i + 1) + '</b><span>' + esc(n) + '</span><em>' + (pts[n] || 0) + '점 · 처치 ' + (kills[n] || 0) + '</em></div>').join("");
    board.hidden = false;
  }

  // ---------- 서버 메시지 ----------
  function onCount(d) {
    names = d.names || names; names.forEach((n, i) => { colors[n] = COLORS[i % COLORS.length]; });
    autoHandOn();
    if (wrist && wrist.isOn()) sendHand(wrist.hand());              // 기준 맞추기 전에 쥔 손을 폰에 다시 알린다
    if (phase !== "count") { phase = "count"; if (audio) audio.play("bgm"); zeroed = false; practice = false; if (world) world.stop(); lastPoints = {}; }
    aimingNow = d.n > 4;                                           // 앞 4초: 칼끝을 정면으로 향하게 잡는 시간
    if (!aimingNow && !zeroed) { zeroed = true; if (wrist) wrist.recalibrate(); if (!isHost && sensor.isOn()) sensor.zero(); }   // 4초가 되는 순간의 자세를 기준(손목 위치 포함)으로 삼는다
    card.hidden = true; hud.hidden = true; countEl.hidden = false; aimEl.hidden = isHost || !aimingNow;
    if (!isHost && !sensor.isOn() && !REMOTE) detectEl.textContent = "센서가 꺼져 있어요. 새로고침 후 다시 준비해 주세요.";
    countEl.innerHTML = d.n + '<small>' + (aimingNow ? '검 든 손으로 폰을 좌우로 살짝 흔들어 손을 알려 주세요 → 그다음 윗면을 위로 세우고 가만히…' : '곧 시작! 휘둘러 보세요') + '</small>';
    show();
  }
  function onPlay(d) {
    autoHandLock();
    phase = "play"; aimingNow = false; countEl.hidden = true; aimEl.hidden = true; zeroBtn.hidden = true; hud.hidden = false; card.hidden = true;
    names = d.names || names; names.forEach((n, i) => { colors[n] = COLORS[i % COLORS.length]; });
    if (isHost) { drawBoard({points: {}, kills: {}}); return; }
    const t0 = performance.now(); encTotal = (d.encounters || []).length; lastProg = null; bossHpMax = d.boss ? d.boss.hp : 5; bossActive = false; bossUi(false); warn(null);
    loadWorld().then((w) => { if (w && phase === "play") w.start(d, t0); });
  }
  function onState(d) {
    const mine = me();
    if (practice) {
      aimingNow = !!d.aim; aimEl.hidden = isHost || !aimingNow;
      if (!d.aim && !zeroed) { zeroed = true; if (wrist) wrist.recalibrate(); if (!isHost && sensor.isOn()) sensor.zero(); }
    }
    if (phase !== "play") { phase = "play"; hud.hidden = false; }
    if (isHost) drawBoard(d);
    if (world && mine && (REMOTE || isHost) && d.poses && d.poses[mine]) world.setPose(d.poses[mine][0], d.poses[mine][1], d.poses[mine][2]);
    if (world && mine && d.prog && d.prog[mine]) { world.setProgress(d.prog[mine]); lastProg = d.prog[mine]; }
    if (wrist && mine && d.poses && d.poses[mine]) wrist.notePhone(d.poses[mine][0], d.poses[mine][1]);
    drawHud(d);
    for (const ev of d.events || []) {
      if (ev.name !== mine) continue;
      if (ev.type === "swing") {
        if (wrist) wrist.noteSwing();                               // 휘두른 순간 더 움직인 손목이 검을 쥔 손
        if (REMOTE && world && !d.aim) world.swing(ev.h, ev.v);        // 원격 모드: 폰 센서가 직접 닿지 않으니 서버가 인정한 휘두름으로 칼을 휘두른다
        if (audio) audio.play("swing");
      } else if (ev.type === "cut") {
        if (world) for (const id of ev.ids) world.kill(id, ev.h, ev.v);
        if (audio) audio.play("slash");
        popup("+" + ev.gain + (ev.ids.length > 1 ? "  " + ev.ids.length + "명 쓸어베기!" : ""), ev.ids.length > 1 ? "#ffd166" : "#fff");
      } else if (ev.type === "deflect") {
        const nowD = performance.now();
        if (nowD - lastDeflect > 1500) { lastDeflect = nowD; popup("머리 위 화살표 방향으로 베야 쓰러져요", "#ffb454"); }
      } else if (ev.type === "bone_throw") {
        if (world) world.throwBone(ev.wind); warn(90); popup("보스가 뼈를 던졌다!", "#ffd166"); bossUi(true, undefined, "위에서 뼈가 떨어져요! 칼을 가로로 눕히고 버텨서 막아요", "#ff8a8a");
      } else if (ev.type === "bone_block") {
        if (world) world.boneEnd(true); warn(null); if (!bossActive) bossUi(false); popup("뼈를 막았다! +5", "#7dffb0"); if (audio) audio.play("clash");
      } else if (ev.type === "bone_hit") {
        if (world) world.boneEnd(false); warn(null); if (!bossActive) bossUi(false); popup("-10 뼈에 맞았다!", "#ff6b6b"); flash(); if (audio) audio.play("clash"); if (world) world.shakeNow(.1);
      } else if (ev.type === "boss_start") {
        bossActive = true;
        popup("보스 등장!", "#ff6b6b"); bossUi(true, bossHpMax, "보스의 칼 방향을 보고 막아요");
      } else if (ev.type === "boss_wind") {
        bossUi(true, undefined, BOSS_HINT, "#ff8a8a"); warn(ev.ang); if (audio) audio.play("swing");
      } else if (ev.type === "boss_block") {
        warn(null); popup("막았다! 지금 베어요!", "#7dffb0"); bossUi(true, undefined, "보스가 휘청! 칼로 베어요", "#7dffb0"); if (audio) audio.play("clash"); if (world) world.shakeNow(.05);
      } else if (ev.type === "boss_hurt") {
        warn(null); popup("-25 맞았다!", "#ff6b6b"); flash(); bossUi(true, undefined, ""); if (audio) audio.play("clash"); if (world) world.shakeNow(.12);
      } else if (ev.type === "boss_dmg") {
        bossUi(true, ev.hp); if (world) world.bossHit(ev.hp); if (audio) audio.play(ev.full ? "slash" : "clash"); if (ev.full) popup("+" + ev.gain, "#fff");
      } else if (ev.type === "boss_recover") {
        bossUi(true, undefined, "");
      } else if (ev.type === "boss_dead") {
        bossActive = false; warn(null); popup("보스 격파! +100", "#ffd166"); bossUi(false); if (world) world.bossDie(); if (audio) audio.play("slash");
      } else if (ev.type === "encounter") {
        popup("적 무리 출현!", "#ffd166");
      } else if (ev.type === "hurt") {
        if (world) world.hurt(ev.id);
        if (audio) audio.play("clash");
        flash(); popup("맞았다! -15", "#ff6b6b");
        if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
      }
    }
  }
  function onOver(d) {
    if (audio) audio.fadeOut("bgm", 1200);
    phase = "over"; stopSensor(); hud.hidden = true; countEl.hidden = true; zeroBtn.hidden = true; aimEl.hidden = true; board.hidden = true; detectEl.textContent = "";
    if (world) world.stop();
    const who = me();
    const rows = d.ranking.map((n, i) => {
      const r = d.results[n], score = d.scores && Number.isFinite(d.scores[n]) ? d.scores[n] : 0;
      return '<div class="sp-row' + (n === who ? ' is-me' : '') + '"><b>' + (i + 1) + '등</b><span class="who">' + esc(n) + (n === who ? ' (나)' : '') +
        '<small>' + r.points + '점 · 처치 ' + (r.kills || 0) + ' · 최대 콤보 ' + (r.best_combo || 0) + ' · 맞음 ' + (r.hits || 0) + '</small></span>' +
        '<span class="pts">' + score.toLocaleString("ko-KR") + '</span></div>';
    }).join("");
    card.innerHTML = '<h2>검 쓸어베기 결과</h2><p>' + (d.winner == null ? '우승자 없음' : '우승: ' + esc(d.winner)) + '</p>' + rows +
      '<p style="margin-top:14px">잠시 후 대회 점수를 집계해요 →</p>';
    card.hidden = false;
  }
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data), d = msg.data || {};
    if (msg.type === "sp_practice_intro") {                               // 준비 화면의 연습 시작(또는 연습 일정표가 처음부터 다시)
      const first = !practice;
      practice = true; names = d.names || names; names.forEach((n, i) => { colors[n] = COLORS[i % COLORS.length]; });
      phase = "play"; if (first) zeroed = false; aimingNow = true; card.hidden = true; countEl.hidden = true; zeroBtn.hidden = true; banner.hidden = true;
      root.classList.add("sp-practice"); if (isHost || REMOTE) root.classList.add("sp-practice-shared");
      show(); hud.hidden = false;
      const t0 = performance.now(); encTotal = 0; lastProg = null;
      autoHandOn();
      if (wrist && wrist.isOn()) sendHand(wrist.hand());
      if (!isHost) loadWorld().then((w) => { if (w && practice) { w.start(d, t0); resize(); } });
    }
    else if (msg.type === "sp_practice_state" && practice) onState(d);
    else if (msg.type === "practice_end" && practice) {                   // 연습 끝: 곧 진짜 카운트다운이 시작된다
      practice = false; aimingNow = false; root.classList.remove("sp-practice", "sp-practice-shared");
      if (world) world.stop();
      root.hidden = true; running = false; phase = "idle"; board.hidden = true; aimEl.hidden = true;
      if (audio) audio.stopAll();
    }
    else if (msg.type === "sp_count") onCount(d);
    else if (msg.type === "sp_poses") { if (wrist && d.poses && d.poses[me()]) wrist.notePhone(d.poses[me()][0], d.poses[me()][1]); if (world && !isHost && REMOTE && d.poses && d.poses[me()]) world.setPose(d.poses[me()][0], d.poses[me()][1], d.poses[me()][2]); }
    else if (msg.type === "sp_test_swing") { if (audio && d.name === me()) audio.play("swing"); if (world && REMOTE && d.name === me()) world.swing(d.h, d.v); }
    else if (msg.type === "sp_play") onPlay(d);
    else if (msg.type === "sp_state") onState(d);
    else if (msg.type === "sp_over") onOver(d);
    else if (msg.type === "round_start" && d.game_id === "sword_parry") {   // 게임 설명 화면(다른 코드가 그린 뒤)에 폰 잡는 법을 끼워 넣고, 3D 모델을 미리 불러온다
      if (!isHost) loadWorld();
      setTimeout(() => {
        const extra = document.getElementById("guide-extra");
        if (extra && !extra.querySelector(".sp-grip")) extra.prepend(gripFigure());
      }, 0);
    }
    else if (["round_start", "round_result", "return_lobby", "match_cancelled", "match_error", "game_cancelled"].includes(msg.type)) { practice = false; root.classList.remove("sp-practice", "sp-practice-shared"); hide(); }
  });
  ws.addEventListener("close", () => {
    stopSensor();
    if (!root.hidden && !isHost) { banner.textContent = "서버 연결이 끊겼어요. 새로고침해 주세요"; banner.hidden = false; }
  });
}
