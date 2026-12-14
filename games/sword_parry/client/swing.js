// 검 패링의 폰 움직임 인식. 노트북/폰 게임 화면(swordparry.js)과 원격 컨트롤러 페이지(remote-controller.html)가 함께 쓴다.
//
// 폰을 칼처럼 쥐고, '칼끝(폰의 한 면)이 어느 쪽을 가리키는지'를 계속 읽는다.
//  - 칼끝 방향은 폰의 회전(deviceorientation)에서 계산하므로, 폰을 세로로 잡든 가로로 잡든, 화면이 어느 쪽을 보든 상관없다.
//    (칼끝을 축으로 폰을 돌려도 칼끝 방향은 그대로다.)
//  - 기준(zero): 칼끝을 정면(노트북)으로 향하게 든 자세. 그 자세에서 칼끝이 얼마나 옆/위아래로 움직였는지가 기울기(pose)다.
//    lat = 칼끝이 오른쪽으로 간 정도, fwd = 칼끝이 아래로 내려간 정도 (둘 다 -1~1).
//  - 휘두름(swing): 칼끝이 빠르게 움직이면 방향을 판정한다. 칼끝이 왼쪽/오른쪽/위/아래.
// 칼끝이 될 폰의 면은 spCalibrate()에서 고른다 (기본: 윗면).

const SP_LEAN_MAX = 0.8;          // 이만큼(라디안, 약 46도) 기울면 pose가 1이 된다

// ---- 휘두름 감지 (화면과 상관없는 순수 계산) ----
// push(lat, fwd, t): 라디안 단위 기울기와 시각(ms)을 계속 넣는다. 짧은 시간(WIN ms)에 충분히 크고 빠르게 변하면 방향을 돌려준다.
function spCreateDetector(opt) {
  opt = opt || {};
  const SPEED = opt.speed || 2.6, MIN = opt.minDisp || 0.19, WIN = opt.window || 130, CD = opt.cooldown || 200, BACK = opt.backMs || 120;     // 반격은 막은 직후 바로 휘두르므로 연달아 휘두르기 쉽게 한다
  const OPP = {left: "right", right: "left", up: "down", down: "up"};
  const hist = []; let coolUntil = -1e12, armed = true, lastT = -1e12, lastDir = null, lastDirAt = -1e12;
  return {
    push(lat, fwd, t) {
      if (t - lastT > 300 && t >= coolUntil) armed = true;      // 입력이 한동안 끊겼다가 다시 들어오면 새로 시작
      lastT = t;
      hist.push({t, lat, fwd});
      while (hist.length && t - hist[0].t > WIN) hist.shift();
      if (hist.length < 2) return null;
      const a = hist[0], dt = (t - a.t) / 1000;
      if (dt < 0.03) return null;
      const dl = lat - a.lat, df = fwd - a.fwd, d = Math.hypot(dl, df), sp = d / dt;
      if (sp < 2.0 && t >= coolUntil) armed = true;          // 한 번 휘두른 뒤 움직임이 잦아들어야 다시 감지한다 (되돌아오는 동작 무시)
      if (!armed || t < coolUntil || sp < SPEED || d < MIN) return null;
      const hor = dl > 0 ? "right" : "left", ver = df > 0 ? "down" : "up";
      const dir = Math.abs(dl) >= Math.abs(df) ? hor : ver;
      const small = Math.min(Math.abs(dl), Math.abs(df)), big = Math.max(Math.abs(dl), Math.abs(df));
      const alt = small >= big * 0.5 ? (dir === hor ? ver : hor) : null;        // 대각선 휘두름이면 두 번째 방향도 함께 보낸다
      armed = false; coolUntil = t + CD;
      if (lastDir && dir === OPP[lastDir] && t - lastDirAt < BACK) return null;       // 휘두른 직후 칼을 제자리로 되돌리는 동작은 휘두름이 아니다
      lastDir = dir; lastDirAt = t;
      return {dir, alt, strength: sp, dl, df};
    },
  };
}

// ---- 폰 센서 ----
const SP_BLADES = {top: [0, 1, 0], bottom: [0, -1, 0], right: [1, 0, 0], left: [-1, 0, 0]};   // 폰 기준 축 (x=오른쪽 면, y=윗면)
function spRot(alphaDeg, betaDeg, gammaDeg) {                       // W3C deviceorientation: R = Rz(alpha) * Rx(beta) * Ry(gamma), 폰 -> 지구(동, 북, 위)
  const d = Math.PI / 180, a = alphaDeg * d, b = betaDeg * d, g = gammaDeg * d;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  const mul = (A, B) => A.map((r, i) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return mul(mul([[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]], [[1, 0, 0], [0, cb, -sb], [0, sb, cb]]), [[cg, 0, sg], [0, 1, 0], [-sg, 0, cg]]);
}
const spApply = (R, v) => [R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2], R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2], R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2]];
const spDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const spCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const spNorm = (a) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };

// spCreateSensor({onSwing(dir), onPose(lat, fwd)}) -> {request(), start(), stop(), isOn(), hasSignal(), zero(), setBlade(name), getBlade(), feed(alpha, beta, gamma, t)}
// request(): 버튼을 누른 동작 안에서 부른다 (iPhone 권한 요청). 결과는 {ok, message}.
function spCreateSensor(opt) {
  const det = spCreateDetector();
  let on = false, have = false, R = null, basis = null;
  let blade = "top";
  try { const saved = localStorage.getItem("spBlade"); if (SP_BLADES[saved]) blade = saved; } catch (e) {}
  const tip = () => spApply(R, SP_BLADES[blade]);
  function zero() {                                               // 지금 칼끝 방향을 '정면'으로 삼는다
    if (!R) return;
    const f = spNorm(tip()), up = [0, 0, 1];
    let r = spCross(f, up);
    if (Math.hypot(r[0], r[1], r[2]) < 0.25) {                    // 칼끝이 거의 수직: 폰의 다른 축으로 좌우 방향을 정한다
      const side = spApply(R, blade === "right" || blade === "left" ? [0, 1, 0] : [1, 0, 0]);
      r = spCross(f, spCross(side, f));
    }
    r = spNorm(r);
    basis = {f, r, u: spNorm(spCross(r, f))};
    det.push(0, 0, -1e9);                                         // 감지기 기록을 비운다
  }
  function feed(alpha, beta, gamma, t) {                            // deviceorientation 값 하나를 처리한다 (시험에서도 직접 부른다)
    R = spRot(alpha || 0, beta, gamma); have = true;
    if (!basis) zero();
    const w = spNorm(tip());
    const lat = Math.atan2(spDot(w, basis.r), spDot(w, basis.f)), v = Math.atan2(spDot(w, basis.u), spDot(w, basis.f));
    const fwd = -v;                                                // 칼끝이 내려가면 +
    if (opt.onPose) opt.onPose(Math.max(-1, Math.min(1, lat / SP_LEAN_MAX)), Math.max(-1, Math.min(1, fwd / SP_LEAN_MAX)));
    const r = det.push(lat, fwd, t);
    if (r && opt.onSwing) opt.onSwing(r.dir, r.strength, r.alt);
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
    zero,
    setBlade(name) { if (SP_BLADES[name]) { blade = name; try { localStorage.setItem("spBlade", name); } catch (e) {} basis = null; if (R) zero(); } },
    getBlade() { return blade; },
    feed,
  };
}

// ---- 칼끝 고르기 화면 (DOM 사용) ----
// spCalibrate(sensor, container) -> Promise<{ok}>. 폰의 어느 면이 칼끝인지 누르게 한다. 기본은 윗면(세로로 쥔 칼).
function spCalibrate(sensor, container) {
  return new Promise((resolve) => {
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;inset:0;z-index:9000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:20px;box-sizing:border-box;text-align:center;background:rgba(8,12,28,.97);color:#fff;font-family:sans-serif";
    box.innerHTML =
      '<div style="font-size:22px;font-weight:bold">칼끝이 될 폰의 면을 눌러요</div>' +
      '<div style="font-size:16px;color:#bcd0ff;max-width:320px;line-height:1.5">보통은 <b>윗면(↑)</b>이에요. 폰을 가로로 쥐면 칼끝으로 쓸 옆면을 골라요.</div>' +
      '<div style="position:relative;width:260px;height:300px;margin:6px 0">' +
      '<div style="position:absolute;left:80px;top:70px;width:100px;height:160px;border:3px solid #7f9be0;border-radius:16px;background:#151b2e"><div style="margin-top:58px;font-size:13px;color:#9fb2de">화면</div></div>' +
      '<button data-b="top" style="position:absolute;left:95px;top:6px;width:70px;height:54px">↑ 윗면</button>' +
      '<button data-b="bottom" style="position:absolute;left:95px;top:240px;width:70px;height:54px">↓ 아랫면</button>' +
      '<button data-b="left" style="position:absolute;left:2px;top:123px;width:70px;height:54px">← 왼쪽면</button>' +
      '<button data-b="right" style="position:absolute;left:188px;top:123px;width:70px;height:54px">오른쪽면 →</button></div>' +
      '<div style="font-size:15px;color:#ffd166;max-width:320px;line-height:1.5">고른 뒤에는 <b>칼끝이 정면(노트북)</b>을 향하게 들고 5초간 가만히 있으면 기준이 맞춰져요.</div>';
    container.appendChild(box);
    const buttons = [...box.querySelectorAll("button")];
    const mark = () => buttons.forEach((b) => {
      const on = b.dataset.b === sensor.getBlade();
      b.style.cssText += ";font-size:14px;font-weight:bold;border-radius:12px;border:2px solid " + (on ? "#ffd166" : "#7f9be0") + ";background:" + (on ? "#6b5a1f" : "#33457a") + ";color:#fff;padding:0";
    });
    mark();
    buttons.forEach((b) => { b.onclick = () => { sensor.setBlade(b.dataset.b); mark(); }; });
    const ok = document.createElement("button");
    ok.textContent = "이 면으로 정했어요";
    ok.style.cssText = "margin-top:4px;padding:12px 26px;font-size:18px;font-weight:bold;border-radius:14px;border:0;background:#2f7a4f;color:#fff";
    ok.onclick = () => { box.remove(); resolve({ok: true}); };
    box.appendChild(ok);
  });
}
if (typeof module !== "undefined") module.exports = {spCreateDetector, spCreateSensor, spCalibrate, spRot, SP_LEAN_MAX};
