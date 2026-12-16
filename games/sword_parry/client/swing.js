// 검 쓸어베기의 폰 움직임 인식. 노트북/폰 게임 화면(swordparry.js)과 원격 컨트롤러 페이지(remote-controller.html)가 함께 쓴다.
//
// 친구가 만든 '검 조작 연습장 v20'(sword-control-lab, motion.mjs / limits.mjs)의 인식 방법을 가져와 합쳤다.
//  - 쥐는 법: 폰 윗면이 칼끝(위), 오른손이면 화면이 내 왼쪽, 왼손이면 화면이 내 오른쪽을 향한다. 노트북을 정면으로 보고 선다.
//  - 기준(zero): 그 자세의 폰 회전 전체(3축)를 기준으로 삼는다. 칼끝 좌표 x=오른쪽, y=위, z=앞.
//  - 칼 자세: 칼끝이 옆(x)·앞(z, 내려베는 쪽)으로 얼마나 기울었는지. 한계 각도 근처에서 부드럽게 감속한다(GripLimiter).
//  - 휘두름: 짧은 시간에 칼끝이 충분히 크고 빠르게 움직이면 방향을 판정한다(SwingDetector, 8방향 + 방향 벡터).
// 화면에는 onPose(lat, fwd) -> lat: 칼끝이 오른쪽(+), fwd: 칼끝이 앞/아래(+). 값 범위 -1~1.
// 허용 범위·민감도 숫자는 게임 조절용 초기값이다(실제 관절 범위를 잰 값이 아님).

const SP_RAD = Math.PI / 180;
const spClamp = (x, a, b) => Math.max(a, Math.min(b, x));
const spDot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
const spCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const spNorm = (a) => { const n = Math.hypot(...a); return n > 1e-8 ? a.map((v) => v / n) : null; };
const spAngle = (a, b) => Math.acos(spClamp(spDot(a, b), -1, 1));
const spDeg = (r) => r * 180 / Math.PI;

// 폰 회전(W3C Z-X-Y)의 세 축(열): [오른쪽면 x, 윗면 y, 화면 법선 z]을 지구 좌표로 쓴 것
function spPhoneFrame(alpha, beta, gamma) {
  if (![alpha, beta, gamma].every(Number.isFinite)) return null;
  const [a, b, g] = [alpha, beta, gamma].map((v) => v * SP_RAD);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  return [
    [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    [-sa * cb, ca * cb, sb],
    [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg],
  ];
}
// 기준 자세에서 칼날(옆으로 선 날)이 향하는 쪽을 폰 좌표로 저장해 두고, 비틀기(roll)를 계산하는 데 쓴다
function spMakeGripBasis(frame, hand) {
  const up = spNorm(frame[1]);
  if (!up || up[2] < Math.cos(Math.PI / 3)) throw Error("폰 윗면을 위로 향하게 세워 주세요.");
  const right = spNorm(frame[2].map((v) => v * (hand === "left" ? 1 : -1)));     // 오른손: 화면 법선이 내 왼쪽 -> 반대가 오른쪽
  const forward = right && spNorm(spCross(up, right));
  if (!right || !forward) throw Error("기본 자세를 다시 잡아 주세요.");
  return {up, right, forward};
}
const spMapTip = (tip, b) => ({x: spClamp(spDot(tip, b.right), -1, 1), y: spClamp(spDot(tip, b.up), -1, 1), z: spClamp(spDot(tip, b.forward), -1, 1)});
function spMakeEdgeLocal(frame, basis) {
  const edge = spNorm([spDot(frame[0], basis.forward), 0, spDot(frame[2], basis.forward)]);
  if (!edge) throw Error("칼날 기준을 다시 잡아 주세요.");
  return edge;
}
function spMapFrame(frame, basis, edgeLocal) {
  const p = spMapTip(frame[1], basis);
  const edge = spNorm([0, 1, 2].map((i) => frame[0][i] * edgeLocal[0] + frame[2][i] * edgeLocal[2]));
  const e = spMapTip(edge, basis);
  return {...p, ex: e.x, ey: e.y, ez: e.z};
}

// ---- 회전 범위 제한 (limits.mjs): 한계 근처에서 부드럽게 감속, 한 바퀴 넘게 돌리면 복귀할 때까지 멈춤 ----
const SP_LIMITS = {side: 80, front: 110, back: 30, roll: 110};
const SP_UP = [0, 1, 0], SP_FRONT = [0, 0, 1];
const spAdd = (a, b) => a.map((v, i) => v + b[i]), spMul = (a, s) => a.map((v) => v * s);
const spPack = (t, e) => ({x: t[0], y: t[1], z: t[2], ex: e[0], ey: e[1], ez: e[2]});
function spSoftCap(a, limit, width = 12) {
  const w = Math.min(width, limit * .5), start = limit - w, end = limit + w;
  if (a <= start) return a;
  if (a >= end) return limit;
  const d = a - start;
  return start + d - d * d / (4 * w);
}
function spDirectionalLimit(x, z, L) {
  const n = Math.hypot(x, z);
  if (n < 1e-8) return L.side;
  const a = x / n, b = z / n;
  return 1 / Math.hypot(a / L.side, b / (b >= 0 ? L.front : L.back));
}
function spTransport(v, t) {
  const k = spCross(SP_UP, t), c = spDot(SP_UP, t);
  return spNorm(spAdd(spAdd(v, spCross(k, v)), spMul(spCross(k, spCross(k, v)), 1 / (1 + c))));
}
function spSpin(v, axis, r) {
  return spNorm(spAdd(spAdd(spMul(v, Math.cos(r)), spMul(spCross(axis, v), Math.sin(r))), spMul(axis, spDot(axis, v) * (1 - Math.cos(r)))));
}
const spWrap = (a) => ((a + 180) % 360 + 360) % 360 - 180;
function spCreateLimiter() {
  let last, locked, lastRoll, unwrapped;
  const reset = () => { last = spPack(SP_UP, SP_FRONT); locked = false; lastRoll = null; unwrapped = 0; };
  reset();
  function apply(raw, L = SP_LIMITS) {
    const t = [raw.x, raw.y, raw.z], e = [raw.ex, raw.ey, raw.ez], theta = spDeg(Math.acos(spClamp(t[1], -1, 1)));
    if (theta >= 150) locked = true;                              // 한 바퀴 가까이 돌면 반대편으로 튀지 않게 마지막 자세를 유지
    if (locked) {
      if (theta > 25) return {...last, locked: true, recovered: false, limited: true};
      reset();
      return {...apply(raw, L), recovered: true};
    }
    const a = spSoftCap(theta, spDirectionalLimit(t[0], t[2], L)), h = Math.hypot(t[0], t[2]);
    const mapped = h > 1e-8 ? [t[0] / h * Math.sin(a * SP_RAD), Math.cos(a * SP_RAD), t[2] / h * Math.sin(a * SP_RAD)] : SP_UP.slice();
    const b = spTransport(SP_FRONT, t);
    const rawRoll = spDeg(Math.atan2(spDot(spCross(b, e), t), spDot(b, e)));
    unwrapped = lastRoll === null ? rawRoll : unwrapped + spWrap(rawRoll - lastRoll);
    lastRoll = rawRoll;
    const roll = Math.sign(unwrapped) * spSoftCap(Math.abs(unwrapped), L.roll, 12);
    last = spPack(mapped, spSpin(spTransport(SP_FRONT, mapped), mapped, roll * SP_RAD));
    return {...last, locked: false, recovered: false, limited: Math.abs(theta - a) > .2};
  }
  return {apply, reset};
}

// ---- 휘두름 감지 (motion.mjs의 SwingDetector) ----
// 민감도 0~100: 높을수록 작고 느린 휘두름도 인식한다. 기본 50.
function spSensitivity(value = 50) {
  const f = spClamp(value, 0, 100) / 100;
  return {minAngle: 16 - f * 9, speed: 210 - f * 115, releaseSpeed: 50, cooldown: 240};
}
const SP_DIRS8 = ["right", "down-right", "down", "down-left", "left", "up-left", "up", "up-right"];
const spDir8 = (dx, dz) => SP_DIRS8[(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8];
const spVec = (p) => [p.x, p.y, p.z];
function spCreateDetector(sens = 50) {
  let config = spSensitivity(sens), hist, armed, until, last;
  const reset = () => { hist = []; armed = true; until = -Infinity; last = null; };
  reset();
  return {
    reset, setSensitivity(v) { config = spSensitivity(v); reset(); },
    // push(p, t): p는 칼끝 {x(오른쪽), y(위), z(앞)}, t는 ms. 휘두르면 {dir(4방향), dir8, speed, dl, df, dx, dz}를 돌려준다.
    push(p, t) {
      if (!last || t <= last.t || t - last.t > 280) { reset(); last = {p, t}; hist.push({p, t}); return null; }
      const prev = last; last = {p, t};
      const instant = spDeg(spAngle(spVec(prev.p), spVec(p))) / ((t - prev.t) / 1000);
      hist.push({p, t}); while (hist.length > 1 && t - hist[0].t > 150) hist.shift();
      const q = hist[0], dt = (t - q.t) / 1000;
      if (!armed && t >= until && instant < config.releaseSpeed) { armed = true; hist = [{p, t}]; return null; }   // 한 번 휘두른 뒤 멈춰야 다시 감지 (되돌아오는 동작 무시)
      if (!armed || dt < .035 || t < until) return null;
      const dist = spDeg(spAngle(spVec(q.p), spVec(p))), speed = dist / dt, dx = p.x - q.p.x, dz = p.z - q.p.z;
      if (dist < config.minAngle || speed < config.speed || Math.hypot(dx, dz) < .075) return null;   // 비틀기만 하거나 방향이 애매하면 무시
      armed = false; until = t + config.cooldown; hist = [{p, t}];
      const dir8 = spDir8(dx, dz), dir = Math.abs(dx) >= Math.abs(dz) ? (dx > 0 ? "right" : "left") : (dz > 0 ? "down" : "up");   // z가 앞으로 가면 내려베기
      return {dir, dir8, speed: Math.round(spClamp(speed, 0, 5000)), dl: dx, df: dz, dx, dz};
    },
  };
}

// 친구 motion.mjs의 calibrationFrame: 폰 회전 전체(세 축)가 1초 동안 4° 안에서 가만히 있을 때만 기준 자세로 삼는다.
function spCalibrationFrame(samples, now, start) {
  const recent = samples.filter((s) => s.t >= start && s.t >= now - 1150 && s.t <= now);
  if (recent.length < 2 || now - recent[recent.length - 1].t > 180) return {frame: null, progress: 0, reason: "signal"};
  const last = recent[recent.length - 1];
  const stable = [];
  for (let i = recent.length - 1; i >= 0; i--) {
    if (recent[i].frame.some((a, j) => spDeg(spAngle(a, last.frame[j])) > 4)) break;
    stable.unshift(recent[i]);
  }
  const progress = spClamp((last.t - stable[0].t) / 1000, 0, 1);
  if (last.frame[1][2] < Math.cos(Math.PI / 6)) return {frame: null, progress: 0, reason: "tilt"};      // 윗면이 수직에서 30° 넘게 기울면 다시
  if (progress < 1 || stable.length < 8) return {frame: null, progress, reason: "steady"};
  const avg = (j) => spNorm([0, 1, 2].map((i) => stable.reduce((s, v) => s + v.frame[j][i], 0)));
  const y = avg(1), z0 = avg(2), x = y && z0 && spNorm(spCross(y, z0)), z = x && spNorm(spCross(x, y));
  return {frame: x && z ? [x, y, z] : null, progress: 1, reason: "ready"};
}

// 휘두른 방향을 (가로 h, 세로 v) 길이 1짜리 벡터로 바꾼다. h는 오른쪽이 +, v는 위쪽이 +. (감지기의 dl은 오른쪽 +, df는 앞/아래쪽 +)
function spSwingVector(r) {
  const n = Math.hypot(r.dl, r.df) || 1;
  return {h: Math.round(r.dl / n * 100) / 100, v: Math.round(-r.df / n * 100) / 100};
}

// ---- 폰 센서 ----
// spCreateSensor({onSwing(dir, strength, alt, vec), onPose(lat, fwd)}) -> {request(), start(), stop(), isOn(), hasSignal(), zero(), setHand(h), getHand(), setSensitivity(v), setBlade(), getBlade(), feed(alpha, beta, gamma, t)}
// request(): 버튼을 누른 동작 안에서 부른다 (iPhone 권한 요청). 결과는 {ok, message}.
const SP_FREE_ROTATION = true;     // 제한 없는 자유 회전: 손목을 꺾어 칼끝이 바닥을 향하는 자세(180°)까지 그대로 반영한다. false면 친구의 회전 제한(앞 110°, 뒤 30°)을 쓴다
const SP_POSE_GAIN = 1;            // 칼 자세 = 칼끝 좌표(x, z) 그대로. 화면 칼이 이 값으로 폰 칼끝 방향을 그대로 따라간다
function spCreateSensor(opt) {
  const det = spCreateDetector(50), limiter = spCreateLimiter();       // 민감도 50: 친구 연습장의 기본값 그대로
  let calib = null, samples = [];
  let on = false, have = false, frame = null, basis = null, edgeLocal = null, hand = "right", suppressUntil = 0;
  try { const saved = localStorage.getItem("spHand"); if (saved === "left" || saved === "right") hand = saved; } catch (e) {}
  function zero() {                                               // 지금 쥔 자세를 기준으로 삼는다 (칼끝이 위, 화면이 옆). 실패하면 이전 기준 유지
    if (!frame) return {ok: false, message: "센서 신호가 아직 없어요."};
    calib = null;
    try {
      const b = spMakeGripBasis(frame, hand);
      edgeLocal = spMakeEdgeLocal(frame, b); basis = b;
    } catch (e) { return {ok: false, message: e.message}; }
    limiter.reset(); det.reset();
    return {ok: true};
  }
  // 자동 기준 맞추기 (친구 phone.mjs): 잠깐 기다린 뒤 1초 동안 가만히 있으면 평균 자세를 기준으로 삼는다. 15초 안에 안 되면 실패.
  function beginCalibration(cb, delayMs, now) {
    const t = now === undefined ? performance.now() : now; basis = null; edgeLocal = null; limiter.reset(); det.reset(); samples = [];
    calib = {start: t + (delayMs || 0), deadline: t + 15000, cb: cb || (() => {})};
  }
  function tickCalibration(now) {
    if (now < calib.start) { calib.cb({stage: "countdown", progress: 0, seconds: Math.ceil((calib.start - now) / 1000)}); return; }
    if (now >= calib.deadline) { const cb = calib.cb; calib = null; cb({stage: "failed", progress: 0}); return; }
    const r = spCalibrationFrame(samples, now, calib.start);
    if (!r.frame) { calib.cb({stage: r.reason, progress: r.progress}); return; }
    try { const b = spMakeGripBasis(r.frame, hand); edgeLocal = spMakeEdgeLocal(r.frame, b); basis = b; }
    catch (e) { calib.cb({stage: "error", progress: 0, message: e.message}); return; }
    const cb = calib.cb; calib = null; limiter.reset(); det.reset(); cb({stage: "ready", progress: 1});
  }
  function feed(alpha, beta, gamma, t) { feedFrame(spPhoneFrame(alpha || 0, beta, gamma), t); }   // deviceorientation 값 하나를 처리한다
  function feedFrame(fr, t) {                                       // 회전 축 세 개(열)로 직접 넣는다 (시험에서도 쓴다)
    frame = fr; have = true;
    if (!frame) return;
    samples.push({t, frame}); while (samples.length && t - samples[0].t > 1250) samples.shift();
    if (calib) tickCalibration(t);
    if (!basis && calib) return;                                   // 자동 기준 맞추는 중에는 칼을 움직이지 않는다
    if (!basis) { const z = zero(); if (!z.ok) { if (opt.onDebug) opt.onDebug({state: "wait", message: z.message, angle: 0}); return; } }   // 아직 세워 쥐지 않았으면 기준을 잡을 수 있을 때까지 기다린다
    const raw = spMapFrame(frame, basis, edgeLocal);
    const p = SP_FREE_ROTATION ? {...raw, locked: false, recovered: false, limited: false} : limiter.apply(raw, SP_LIMITS);
    if (p.locked || p.recovered) { det.reset(); suppressUntil = t + 250; }
    if (opt.onDebug) opt.onDebug({state: p.locked ? "locked" : "ok", angle: Math.round(spDeg(Math.acos(spClamp(p.y, -1, 1)))), x: p.x, z: p.z});
    if (opt.onPose) opt.onPose(spClamp(p.x * SP_POSE_GAIN, -1, 1), spClamp(p.z * SP_POSE_GAIN, -1, 1), spClamp(p.y, -1, 1));
    if (p.locked || p.recovered || t < suppressUntil) return;
    const r = det.push(p, t);
    if (r && opt.onSwing) opt.onSwing(r.dir, r.speed, null, spSwingVector(r));
  }
  function onOrientation(e) { if (Number.isFinite(e.beta) && Number.isFinite(e.gamma)) feed(Number.isFinite(e.alpha) ? e.alpha : 0, e.beta, e.gamma, performance.now()); }
  return {
    async request() {
      if (!window.DeviceOrientationEvent) return {ok: false, message: "이 브라우저에서 움직임 센서를 사용할 수 없어요."};
      const asks = [window.DeviceOrientationEvent, window.DeviceMotionEvent].filter((E) => E && typeof E.requestPermission === "function");
      for (const E of asks) {                                       // iPhone: 버튼을 누른 동작 안에서 요청해야 한다
        try { if (await E.requestPermission() !== "granted") return {ok: false, message: "센서 권한이 거부됐어요. 설정에서 허용한 뒤 다시 시도해 주세요."}; }
        catch (e) { return {ok: false, message: "센서 권한을 요청하지 못했어요. 다시 시도해 주세요."}; }
      }
      this.start();
      return {ok: true};
    },
    start() { if (!on) { on = true; window.addEventListener("deviceorientation", onOrientation); } },
    stop() { on = false; window.removeEventListener("deviceorientation", onOrientation); },
    isOn() { return on; },
    hasSignal() { return have; },
    zero, beginCalibration, isCalibrating: () => !!calib,
    setHand(h) { if (h === "left" || h === "right") { hand = h; try { localStorage.setItem("spHand", h); } catch (e) {} } },   // 다음 기준 맞추기(zero)부터 적용한다. 휘두르는 도중에 기준이 바뀌지 않게
    getHand() { return hand; },
    setSensitivity(v) { det.setSensitivity(v); },
    setBlade() {}, getBlade() { return "top"; },                    // 예전 칼끝 면 고르기는 없어졌다 (윗면 고정)
    feed, feedFrame,
  };
}

// ---- 쥐는 손 고르기 화면 (DOM 사용) ----
// spCalibrate(sensor, container) -> Promise<{ok}>. 오른손/왼손을 고르게 한다. 기본은 오른손.
function spCalibrate(sensor, container) {
  return new Promise((resolve) => {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;inset:0;z-index:9000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:20px;box-sizing:border-box;text-align:center;background:rgba(8,12,28,.97);color:#fff;font-family:sans-serif";
    box.innerHTML =
      '<div style="font-size:22px;font-weight:bold">검을 쥘 손을 골라요</div>' +
      '<div style="font-size:16px;color:#bcd0ff;max-width:320px;line-height:1.5">폰 <b>윗면은 위</b>로, 화면은 <b id="spc-side"></b>을 향하게 쥐고 노트북을 정면으로 봐요.</div>' +
      '<div style="display:flex;gap:12px"><button data-h="right">오른손</button><button data-h="left">왼손</button></div>';
    container.appendChild(box);
    const buttons = [...box.querySelectorAll("button")], side = box.querySelector("#spc-side");
    const mark = () => { side.textContent = sensor.getHand() === "left" ? "내 오른쪽" : "내 왼쪽"; buttons.forEach((b) => {
      const sel = b.dataset.h === sensor.getHand();
      b.style.cssText = "font-size:18px;font-weight:bold;border-radius:12px;padding:14px 22px;color:#fff;border:2px solid " + (sel ? "#ffd166" : "#7f9be0") + ";background:" + (sel ? "#6b5a1f" : "#33457a");
    }); };
    mark();
    buttons.forEach((b) => { b.onclick = () => { sensor.setHand(b.dataset.h); mark(); }; });
    const ok = document.createElement("button");
    ok.textContent = "이 손으로 정했어요";
    ok.style.cssText = "margin-top:4px;padding:12px 26px;font-size:18px;font-weight:bold;border-radius:14px;border:0;background:#2f7a4f;color:#fff";
    ok.onclick = () => { box.remove(); resolve({ok: true}); };
    box.appendChild(ok);
  });
}
if (typeof module !== "undefined") module.exports = {spCalibrationFrame, spCreateDetector, spCreateSensor, spCalibrate, spPhoneFrame, spMakeGripBasis, spCreateLimiter, spSensitivity};
