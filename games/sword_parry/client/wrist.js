// 웹캠 손목 추적 + 검 쥔 손(왼손/오른손) 자동 구분.
// 친구의 '검 조작 연습장 v20'(wrist-camera.mjs, camera-math.mjs)의 손목 위치 계산을 가져와 게임에 맞게 합쳤다.
//  - MediaPipe Pose(Google, Apache-2.0)로 어깨와 양 손목을 찾는다. 영상은 이 브라우저 안에서만 처리하고 서버로 보내지 않는다.
//  - 손목 위치: 어깨 중심 기준으로 어깨 너비를 1로 잰 상대 위치(x 오른쪽 +, y 위 +, z 앞 +).
//  - 쥔 손 구분: 폰을 쥐고 든 손목이 반대 손목보다 훨씬 높으면 그 손, 휘두를 때는 더 많이 움직인 손목이 그 손.
// MediaPipe 코드와 포즈 모델은 저장소에 들어 있다(vendor/mediapipe). 인터넷은 필요 없다.

// 친구가 쓰던 MediaPipe 파일(JS, WASM)과 포즈 모델을 vendor/mediapipe/ 에 그대로 넣어 두고 쓴다 (인터넷 없이 동작).
const SP_MP_URL = "/game-assets/sword_parry/vendor/mediapipe";
const SP_POSE_MODEL = SP_MP_URL + "/pose_landmarker_lite.task";
const SP_HAND_MODEL = SP_MP_URL + "/hand_landmarker.task";            // 손 모양(손가락 21점) 분석용

// MediaPipe 좌표는 거울상이 아니다: 화면에서 왼쪽에 보이는 쪽이 사람의 오른쪽. 그래서 어깨 중심에서 손목을 뺀 값이 +이면 사람의 오른쪽.
function spWristSample(lm, hand, aspect, minVis) {
  aspect = aspect || 4 / 3; minVis = minVis || .55;
  const a = lm && lm[11], b = lm && lm[12], w = lm && lm[hand === "left" ? 15 : 16];
  if (![a, b, w].every((v) => v && [v.x, v.y, v.z, v.visibility].every(Number.isFinite) && v.visibility >= minVis)) return null;
  const span = Math.hypot(a.x - b.x, (a.y - b.y) / aspect);
  if (span < .075) return null;
  return {x: ((a.x + b.x) / 2 - w.x) / span, y: ((a.y + b.y) / 2 - w.y) / aspect / span, z: (w.z - (a.z + b.z) / 2) / span, vis: w.visibility};
}
function spWristOffset(sample, base) {
  const c = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  return {x: c((sample.x - base.x) * 1.7, -2.2, 2.2), y: c((sample.y - base.y) * 1.4, -1.2, 1.2)};       // 위아래는 영점 기준. 좌우는 화면이 몸통 기준(ax)을 따로 쓴다
}
// 약 1초간 거의 움직이지 않은 손목 위치의 평균을 기준 자세로 삼는다
function spWristBaseline(samples, t) {
  const r = samples.filter((v) => t - v.t <= 1150 && t >= v.t);
  if (r.length < 5 || t - r[r.length - 1].t > 260 || r[r.length - 1].t - r[0].t < 880) return null;
  const avg = {}; for (const k of ["x", "y", "z"]) avg[k] = r.reduce((s, v) => s + v.p[k], 0) / r.length;
  return r.every((v) => Math.hypot(v.p.x - avg.x, v.p.y - avg.y) < .085 && Math.abs(v.p.z - avg.z) < .25) ? avg : null;
}

// ---- 손 모양 분석: 폰을 쥔 손은 손가락이 말려 있고, 반대 손은 펴져 있거나 내려가 있다 ----
// 손가락 끝이 손목에서 떨어진 거리 / 손가락 뿌리가 손목에서 떨어진 거리의 평균. 작을수록 꽉 쥔 손 (주먹 ≈ 1.0, 활짝 편 손 ≈ 1.8~2).
function spGripRatio(h) {
  if (!h || h.length < 21) return null;
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let s = 0, n = 0;
  for (const [tip, mcp] of [[8, 5], [12, 9], [16, 13], [20, 17]]) { const base = d(h[mcp], h[0]); if (base < 1e-6) return null; s += d(h[tip], h[0]) / base; n++; }
  return s / n;
}
// 손 인식은 '왼손/오른손' 이름표가 거울상 때문에 헷갈리기 쉬워서 믿지 않는다. 대신 자세 인식이 찾은 손목(15왼, 16오른)과 가장 가까운 손을 그 손으로 본다.
function spGripBySide(hands, poseLm) {
  const out = {left: null, right: null};
  if (!hands || !hands.length || !poseLm) return out;
  for (const [side, idx] of [["left", 15], ["right", 16]]) {
    const w = poseLm[idx]; if (!w || !Number.isFinite(w.x)) continue;
    let best = null, bd = .12;                                                   // 화면 폭의 12% 안에 있는 손만
    for (const h of hands) { const dist = Math.hypot(h[0].x - w.x, h[0].y - w.y); if (dist < bd) { bd = dist; best = h; } }
    if (best) out[side] = spGripRatio(best);
  }
  if (out.left !== null && out.right !== null && out.left === out.right) return {left: null, right: null};   // 같은 손을 둘이 가리키면 믿지 않는다
  return out;
}

// ---- 쥔 손 구분 (화면과 상관없는 순수 계산) ----
// push(t, L, R): 매 프레임 양 손목의 샘플(보이지 않으면 null)을 넣는다. noteSwing(t): 폰이 휘두름을 알렸을 때 부른다. hand()는 지금 판단.
const SP_GRIP_GAP = .25, SP_GRIP_MAX = 1.6, SP_GRIP_ALONE = 1.3;
const SP_RAISE_GAP = .15, SP_HOLD_MS = 500, SP_SWING_MIN = .35, SP_PHONE_WINDOW = 2500, SP_PHONE_MIN = .5, SP_LATCH_MS = 10000;
function spCreateHandTracker(initial) {
  let gripAt = -Infinity, gcand = null, gcandSince = 0;
  let hand = initial || "right", cand = null, candSince = 0, hist = {left: [], right: []}, mode = "auto", changed = null, phone = [], latchUntil = -Infinity;
  const set = (h) => { if (h !== hand) { hand = h; if (changed) changed(h); } cand = null; };
  const travel = (side, t, win) => { const a = hist[side].filter((v) => t - v.t <= (win || 350)); if (a.length < 2) return 0; let d = 0; for (let i = 1; i < a.length; i++) d += Math.hypot(a[i].x - a[i - 1].x, a[i].y - a[i - 1].y); return d; };
  return {
    onChange(f) { changed = f; },
    setMode(m) { mode = m; if (m === "left" || m === "right") set(m); },       // "auto" | "left" | "right"
    getMode() { return mode; },
    // 폰이 보낸 칼 자세(lat, fwd)가 움직인 양을 넣는다. 폰이 움직이는 동안 더 많이 움직인 손목이 폰을 쥔 손 (가장 믿을 만한 단서).
    // 손 모양: gl, gr = 왼/오른손의 쥠 정도(작을수록 꽉 쥠, 안 보이면 null). 한쪽만 꽉 쥐고 있으면 그 손이 폰을 쥔 손.
    pushGrip(t, gl, gr) {
      if (mode !== "auto" || (gl === null && gr === null)) return hand;
      let want = null;
      if (gl !== null && gr !== null) { if (Math.abs(gl - gr) >= SP_GRIP_GAP && Math.min(gl, gr) < SP_GRIP_MAX) want = gl < gr ? "left" : "right"; }
      else { const g = gl !== null ? gl : gr; if (g < SP_GRIP_ALONE) want = gl !== null ? "left" : "right"; }
      if (want) gripAt = t;
      if (t < latchUntil) return hand;                                          // 폰 움직임으로 막 판단했다면 그쪽이 우선
      if (!want || want === hand) { gcand = null; return hand; }
      if (gcand !== want) { gcand = want; gcandSince = t; } else if (t - gcandSince >= SP_HOLD_MS) set(want);
      return hand;
    },
    pushPhone(t, lat, fwd) {
      const last = phone.length ? phone[phone.length - 1] : null;
      if (last) phone.push({t, d: Math.hypot(lat - last.lat, fwd - last.fwd), lat, fwd}); else phone.push({t, d: 0, lat, fwd});
      while (phone.length && t - phone[0].t > SP_PHONE_WINDOW) phone.shift();
      if (mode !== "auto") return hand;
      const moved = phone.reduce((s, v) => s + v.d, 0);
      if (moved < SP_PHONE_MIN) return hand;
      const l = travel("left", t, SP_PHONE_WINDOW), r = travel("right", t, SP_PHONE_WINDOW), big = Math.max(l, r), small = Math.min(l, r);
      if (big >= .5 && big >= small * 1.6) { latchUntil = t + SP_LATCH_MS; set(r > l ? "right" : "left"); }
      return hand;
    },
    hand() { return hand; },
    push(t, L, R) {
      if (L) { hist.left.push({t, x: L.x, y: L.y}); } if (R) { hist.right.push({t, x: R.x, y: R.y}); }
      for (const s of ["left", "right"]) while (hist[s].length && t - hist[s][0].t > 1000) hist[s].shift();
      if (mode !== "auto" || !L || !R) return hand;
      const gap = R.y - L.y, want = gap > SP_RAISE_GAP ? "right" : gap < -SP_RAISE_GAP ? "left" : null;     // 쥔 손이 더 높이 들려 있다
      if (t < latchUntil || t - gripAt < 1200) return hand;                      // 폰 움직임·손 모양 단서가 있으면 높이 단서는 쉰다
      if (!want || want === hand) { cand = null; return hand; }
      if (cand !== want) { cand = want; candSince = t; } else if (t - candSince >= SP_HOLD_MS) set(want);
      return hand;
    },
    noteSwing(t) {                                                              // 휘두르는 순간 더 많이 움직인 손목이 검을 쥔 손
      if (mode !== "auto") return hand;
      const l = travel("left", t), r = travel("right", t), big = Math.max(l, r), small = Math.min(l, r);
      if (big >= SP_SWING_MIN && big >= small * 2) { latchUntil = t + SP_LATCH_MS; set(r > l ? "right" : "left"); }
      return hand;
    },
  };
}

// ---- 제자리 달리기 인식 ----
// 친구가 만든 '무궁화 꽃이 피었습니다'(games/red_light/client/motion.mjs, Motion 클래스)의 달리기 계산을 일반 스크립트로 옮겼다.
// 머리·어깨(코 0, 어깨 11·12)가 함께 위아래로 반복해서 움직이면 달리는 것으로 본다. 손목만 흔드는 것(칼 휘두름)은 세지 않는다.
// update(lm, t): 자세 인식 결과(없으면 null)와 시각(ms)을 넣는다. level(t): 달리기 세기 0(안 달림) ~ 1(전속력).
const SP_FRAME_MS = 120;           // 자세 인식 최소 간격. 줄이면 달리기를 더 잘 알아보지만 3D 화면이 끊길 수 있다
const SP_RUN_MAX = 4, SP_RUN_THRESHOLD = .24;
const SP_RUN_REQUIRED = .55, SP_RUN_MAINTAIN = .4, SP_RUN_MIN = .3;      // 위아래 흔들림 세기(어깨 너비/초): 이 값 넘으면 전속력 / 이미 달리는 중이면 유지 / 이보다 작으면 안 달리는 걸로 본다 (예전: .85 / .65 / 없음. 잘 인식 안 돼서 낮췄다)
function spCreateRunDetector() {
  let prev = null, time = 0, lastSeen = -Infinity, fresh = false, vertical = [], fullSpeed = false, last = {rms: 0, flips: 0};
  const reset = () => { prev = null; time = 0; fresh = false; vertical = []; fullSpeed = false; };
  function update(p, t) {
    const ok = (i) => p && p[i] && (p[i].visibility === undefined ? 1 : p[i].visibility) >= .5 && p[i].x >= 0 && p[i].x <= 1 && p[i].y >= 0 && p[i].y <= 1;
    const core = [0, 11, 12].filter(ok), wasFresh = fresh; fresh = false;
    if (core.length < 2) { if (t - lastSeen > 400) reset(); return; }          // 잠깐 놓친 것은 봐주고, 오래 안 보이면 처음부터
    lastSeen = t; fresh = true;
    const ids = [0, 11, 12].filter(ok);
    const scale = ok(11) && ok(12) ? Math.max(.06, Math.hypot(p[11].x - p[12].x, p[11].y - p[12].y)) : (prev ? prev.scale : Math.max(.06, Math.hypot(p[core[0]].x - p[core[1]].x, p[core[0]].y - p[core[1]].y) * 1.4));
    const old = prev, dt = (t - time) / 1000; prev = {p, ids, scale}; time = t;
    if (!old || !wasFresh || dt <= 0 || dt > .5) return;
    const dy = (i) => (p[i].y - old.p[i].y) / ((scale + old.scale) / 2) / dt;           // 어깨 너비를 1로 잰 위아래 속도
    const shared = core.filter((i) => old.ids.includes(i)).map(dy);
    const v = shared.length >= 2 && (shared.every((x) => x > 0) || shared.every((x) => x < 0)) ? shared.reduce((a, b) => a + b, 0) / shared.length : 0;
    vertical.push({t, v, dt}); vertical = vertical.filter((x) => t - x.t <= 1000);
  }
  function level(t) {
    const recent = vertical.filter((x) => t - x.t <= 1000), duration = recent.reduce((a, x) => a + x.dt, 0);
    const rms = Math.sqrt(recent.reduce((a, x) => a + x.v * x.v * x.dt, 0) / Math.max(.001, duration));
    const floor = Math.max(.12, SP_RUN_THRESHOLD * .35), strength = Math.max(0, rms - floor);
    const positive = recent.some((x) => x.v > floor), negative = recent.some((x) => x.v < -floor);
    let flips = 0, sign = 0;                                                      // 위→아래→위처럼 방향이 두 번 이상 바뀌어야 달리기 (천천히 끄덕이거나 숙이는 것은 제외)
    for (const x of recent) { const sg = x.v > floor ? 1 : x.v < -floor ? -1 : 0; if (sg && sg !== sign) { if (sign) flips++; sign = sg; } }
    const valid = t - lastSeen <= 400 && recent.length > 0, repeat = positive && negative && duration >= .3 && flips >= 2;
    const required = Math.max(SP_RUN_REQUIRED, floor + .15), maintain = Math.max(SP_RUN_MAINTAIN, floor + .10);
    last = {rms, flips};
    fullSpeed = valid && repeat && rms >= (fullSpeed ? maintain : required);
    if (!valid || !repeat || rms < SP_RUN_MIN) return 0;
    const cap = fullSpeed ? SP_RUN_MAX : .75 + (SP_RUN_MAX - .75) * Math.min(1, strength / (required - floor));
    return Math.max(0, Math.min(1, cap / SP_RUN_MAX));
  }
  return {update, level, reset, info: () => last};
}

// ---- 웹캠 + 모델 ----
// spCreateWrist({video, onStatus(text), onHand(hand)}) -> {start(), stop(), isOn(), noteSwing(), recalibrate(), setMode(m), getMode(), hand(), offset()}
// 자세 인식 라이브러리와 모델 파일을 미리 내려받아 둔다 (웹캠 권한 창이 떠 있는 동안, 또는 준비 화면이 뜨자마자 시작해 기다리는 시간을 줄인다)
let spVisionLib = null;
function spPreloadVision() {
  if (spVisionLib) return spVisionLib;
  for (const f of ["/pose_landmarker_lite.task", "/hand_landmarker.task", "/vision_wasm_internal.wasm"]) { try { fetch(SP_MP_URL + f).then((r) => r.arrayBuffer()).catch(() => {}); } catch (e) {} }
  spVisionLib = import(SP_MP_URL + "/vision_bundle.mjs").then(async (m) => Object.assign({}, m, {files: await m.FilesetResolver.forVisionTasks(SP_MP_URL)})).catch((e) => { spVisionLib = null; throw e; });
  return spVisionLib;
}

function spCreateWrist(opt) {
  const video = opt.video, say = (s) => { if (opt.onStatus) opt.onStatus(s); };
  const tracker = spCreateHandTracker("right"); tracker.setMode("right");       // 기본은 오른손 고정. 자동 구분은 버튼으로 켠다 (틀리면 좌우가 뒤집히므로)
  const runDet = spCreateRunDetector(); let runLevel = 0;
  let runShown = 0, lastDrift = 0, handModel = null, lastHandAt = -Infinity, grip = {left: null, right: null};
  let stream = null, model = null, starting = false, gen = 0, raf = 0, base = null, samples = [], latest = null, lastSeen = -Infinity, lastFrame = -Infinity, lastVideo = -1, noBaseSince = 0, dbg = "", usingGpu = false, poseMaker = null, nextAt = 0, handOn = false, frameNo = 0;
  tracker.onChange((h) => { base = null; samples = []; latest = null; if (opt.onHand) opt.onHand(h); });
  function stop() {
    runDet.reset(); runLevel = 0; gen++; starting = false; cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null; if (model) { try { model.close(); } catch (e) {} } model = null;
    if (handModel) { try { handModel.close(); } catch (e) {} } handModel = null; grip = {left: null, right: null};
    video.srcObject = null; video.hidden = true; base = null; samples = []; latest = null;
    say("웹캠 꺼짐 · 폰 센서만 사용");
  }
  async function start() {
    if (starting || stream) return;
    const token = ++gen; starting = true; say("웹캠 및 자세 모델 준비 중…");
    let acquired = null, loaded = null;
    try {
      const libP = spPreloadVision();                                                   // 권한 창이 떠 있는 동안 라이브러리와 모델도 같이 받는다
      libP.catch(() => {});
      acquired = await navigator.mediaDevices.getUserMedia({video: {width: {ideal: 384}, height: {ideal: 288}, frameRate: {ideal: 20, max: 30}}, audio: false});
      if (token !== gen) { acquired.getTracks().forEach((t) => t.stop()); return; }
      stream = acquired; video.srcObject = stream; video.hidden = false; await video.play();
      const {PoseLandmarker, HandLandmarker, files} = await libP;
      const mk = (delegate) => PoseLandmarker.createFromOptions(files, {baseOptions: {modelAssetPath: SP_POSE_MODEL, delegate}, runningMode: "VIDEO", numPoses: 1});
      poseMaker = mk;
      try { loaded = await mk("GPU"); usingGpu = true; }                            // 그래픽카드로 계산하면 3D 화면이 덜 끊긴다. 안 되면 CPU
      catch (e) { usingGpu = false; loaded = await mk("CPU"); }
      if (token !== gen) { loaded.close(); return; }
      // 손 모양 분석(쥔 손 자동 인식)은 정확도가 낮아 쓰지 않는다. 쥔 손은 화면 버튼으로 고른다.
      model = loaded; starting = false; say("어깨와 양 손목이 보이게 서 주세요.");
      raf = requestAnimationFrame(loop);
    } catch (e) {
      if (token === gen) { stop(); say("웹캠을 쓸 수 없어요(" + (e && e.message ? e.message : e) + ") · 폰 센서만 사용"); }
      else { if (acquired) acquired.getTracks().forEach((t) => t.stop()); if (loaded) loaded.close(); }
    }
  }
  function loop() {
    if (!model) return;
    raf = requestAnimationFrame(loop);
    const t = performance.now();
    if (video.readyState < 2 || t < nextAt || video.currentTime === lastVideo) return;                  // 계산이 오래 걸리면 간격을 늘려 화면(3D)이 끊기지 않게 한다
    lastFrame = t; lastVideo = video.currentTime;
    let lm = null;
    const c0 = performance.now();
    try { lm = model.detectForVideo(video, t).landmarks[0]; }
    catch (e) {
      if (usingGpu && poseMaker) {                                                  // GPU 계산이 실패하면 CPU로 바꿔서 계속한다
        cancelAnimationFrame(raf); usingGpu = false; const old = model; model = null; try { old.close(); } catch (e2) {}
        poseMaker("CPU").then((m) => { model = m; raf = requestAnimationFrame(loop); }).catch((e3) => { stop(); say("인식 오류: " + e3.message); });
        return;
      }
      stop(); say("인식 오류: " + e.message); return;
    }
    runDet.update(lm, t); { const lv = runDet.level(t); runLevel = lv >= runLevel ? lv : Math.max(lv, runLevel * .8); }       // 오르는 건 바로, 내려가는 건 한 프레임에 20%씩만 (프레임이 한두 번 놓쳐도 끊기지 않게)
    if (opt.onRun) opt.onRun(runLevel);       // 제자리 달리기 세기를 알린다
    const aspect = video.videoWidth / video.videoHeight || 4 / 3;
    const L = spWristSample(lm, "left", aspect, .3), R = spWristSample(lm, "right", aspect, .3);     // 폰에 가려진 손목도 놓치지 않게 기준을 낮춘다
    if (handModel && handOn && t - lastHandAt >= 400 && ++frameNo % 3 === 0) {      // 손 모양은 쥔 손을 정하는 동안(연습·카운트다운)만, 3프레임에 한 번씩 (노트북 부담을 줄인다)
      lastHandAt = t;
      try { grip = spGripBySide(handModel.detectForVideo(video, t).landmarks, lm); } catch (e) { handModel = null; }
      tracker.pushGrip(t, grip.left, grip.right);
    }
    const h = tracker.push(t, L, R), p0 = h === "left" ? L : R, p = p0 && p0.vis >= .55 ? p0 : null;
    dbg = (L ? "왼높이 " + L.y.toFixed(1) : "왼 안보임") + " · " + (R ? "오른높이 " + R.y.toFixed(1) : "오른 안보임") + (handModel ? " · 손모양 왼 " + (grip.left === null ? "-" : grip.left.toFixed(1)) + " 오른 " + (grip.right === null ? "-" : grip.right.toFixed(1)) : "");
    if (p) {
      latest = p; lastSeen = t; samples.push({t, p}); samples = samples.filter((v) => t - v.t <= 1200); if (!base) base = spWristBaseline(samples, t);
      else {                                                                         // 손목을 1초쯤 가만히 두고 있으면 기준 위치를 천천히 그쪽으로 옮긴다 (칼이 한쪽으로 밀려 있는 것을 자동으로 바로잡는다)
        const rs = samples.filter((v) => t - v.t <= 1000);
        if (rs.length >= 4 && rs[rs.length - 1].t - rs[0].t >= 800) {
          const xs = rs.map((v) => v.p.x), ys = rs.map((v) => v.p.y);
          if (Math.max(...xs) - Math.min(...xs) < .08 && Math.max(...ys) - Math.min(...ys) < .08) { const k = Math.min(.3, (t - (lastDrift || t)) / 1000) * .4; base.x += (p.x - base.x) * k; base.y += (p.y - base.y) * k; }
        }
        lastDrift = t;   // (드리프트 보정 시간 간격은 0.3초까지만 센다)
      }
      if (!base) { if (!noBaseSince) noBaseSince = t; else if (t - noBaseSince > 2500) base = {x: p.x, y: p.y, z: p.z}; } else noBaseSince = 0;   // 가만히 있지 못해도 2.5초 뒤에는 지금 위치를 기준으로 삼는다
    }
    else samples = [];
    nextAt = performance.now() + Math.max(SP_FRAME_MS, (performance.now() - c0) * 3);       // 기본 약 8프레임/초(달리기 인식에는 이 정도는 필요), 느린 PC면 더 줄인다
    say(!lm ? "사람이 보이지 않아요" : (tracker.getMode() === "auto" ? "자동 · " : "") + (h === "right" ? "오른손" : "왼손") + (runLevel > .05 ? " · 달리기 " + Math.round(runLevel * 100) + "%" : "") + " (흔들림 " + runDet.info().rms.toFixed(2) + "/" + SP_RUN_MIN + ")" + (p ? (base ? " 손목 추적 중" : " · 가만히 서 있으면 위치를 잡아요") : " · 손목이 가려졌어요") + "\n" + dbg);
  }
  return {
    start, stop, isOn: () => !!stream, isReady: () => !!model, isLoading: () => !!starting, runLevel: () => runLevel, setHandDetect(on) { handOn = !!on; if (!on) grip = {left: null, right: null}; }, notePhone: (lat, fwd) => tracker.pushPhone(performance.now(), lat, fwd), noteSwing: () => tracker.noteSwing(performance.now()),
    recalibrate() { base = null; samples = []; noBaseSince = 0; },                                 // 지금 자세를 손목 기준으로 다시 잡는다
    setMode(m) { tracker.setMode(m); }, getMode: () => tracker.getMode(), hand: () => tracker.hand(),
    offset() { return base && latest && performance.now() - lastSeen < 450 ? Object.assign(spWristOffset(latest, base), {ax: latest.x}) : null; },     // ax: 어깨 중심에서 잰 손목의 좌우 위치(몸통 기준, 영점과 무관)
  };
}
if (typeof module !== "undefined") module.exports = {spCreateRunDetector, spGripRatio, spGripBySide, spWristSample, spWristOffset, spWristBaseline, spCreateHandTracker};
