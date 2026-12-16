// 검 쓸어베기 움직임 인식 시험 (Node로 실행). 실패하면 종료 코드 1.
// 인식 방법은 친구의 '검 조작 연습장 v20'(motion.mjs, limits.mjs)을 가져온 것이다.
const assert = require("assert");
const {spCreateDetector, spCreateSensor, spPhoneFrame, spMakeGripBasis, spCreateLimiter} = require("../games/sword_parry/client/swing.js");
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;

// 쥐는 자세: 윗면이 위, 화면이 내 왼쪽(서), 내가 북쪽을 본다. 좌표는 (동, 북, 위).
// side(옆 기울임, 오른쪽 +)와 lean(앞 기울임, 앞 +)은 도 단위: 오른쪽으로 기울이면 칼끝이 동쪽, 앞으로 기울이면 북쪽(내려베는 쪽)
const BASE = [[0, -1, 0], [0, 0, 1], [-1, 0, 0]];                    // 폰 x(오른쪽면)=남, y(윗면)=위, z(화면 법선)=서
const rot = (v, k, deg) => { const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), kv = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]], kd = k[0] * v[0] + k[1] * v[1] + k[2] * v[2]; return v.map((x, i) => x * c + kv[i] * s + k[i] * kd * (1 - c)); };
const poseFrame = (side, lean) => BASE.map((v) => rot(rot(v, [0, 1, 0], side), [1, 0, 0], -lean));     // 북 축 +side도 -> 위가 동쪽으로, 동 축 -lean도 -> 위가 북쪽으로

// ---- 기준 자세 ----
let f = poseFrame(0, 0);
assert(near(f[1][2], 1), "윗면이 위");
let b = spMakeGripBasis(f, "right");
assert(near(b.right[0], 1) && near(b.forward[1], 1), "오른손: 오른쪽=동, 앞=북");
b = spMakeGripBasis(BASE.map((v, i) => i === 1 ? v : v.map((x) => -x)), "left");     // 왼손: 화면이 내 오른쪽(동)
assert(near(b.right[0], 1), "왼손도 오른쪽=동");
assert.throws(() => spMakeGripBasis(spPhoneFrame(0, 0, 0), "right"), /세워/, "눕힌 폰은 기준으로 삼지 않는다");

// ---- 감지기: 칼끝 위치가 빠르게 바뀔 때만 방향을 낸다 ----
const tip = (x, z) => ({x, y: Math.sqrt(Math.max(0, 1 - x * x - z * z)), z});
function sweep(det, from, to, t0, ms = 120, step = 8) {
  let out = null;
  for (let t = 0; t <= ms; t += step) {
    const k = t / ms, r = det.push(tip(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k), t0 + t);
    if (r) out = out || r;
  }
  return out;
}
for (const [to, want, want8] of [[[.7, 0], "right", "right"], [[-.7, 0], "left", "left"], [[0, .7], "down", "down"], [[0, -.7], "up", "up"], [[.5, .5], "right", "down-right"], [[-.5, -.5], "left", "up-left"]]) {
  const r = sweep(spCreateDetector(), [0, 0], to, 1000);
  assert(r && r.dir8 === want8 && (r.dir === want || Math.abs(r.dx) === Math.abs(r.dz)), `기대 ${want8}, 실제 ${r && r.dir8}`);
}
assert.strictEqual(sweep(spCreateDetector(), [0, 0], [.7, 0], 0, 2000, 16), null, "천천히 움직이는 건 휘두름이 아님");
assert.strictEqual(sweep(spCreateDetector(), [0, 0], [.05, .03], 0, 100), null, "작은 떨림은 무시");
const d = spCreateDetector();
assert(sweep(d, [0, 0], [.7, 0], 0, 120));
assert.strictEqual(sweep(d, [.7, 0], [0, 0], 125, 60), null, "휘두른 직후 쿨다운 안에서는 다시 세지 않는다");
const hi = spCreateDetector(100), lo = spCreateDetector(0);
assert(sweep(hi, [0, 0], [.2, 0], 0, 100), "민감도 최대면 작은 휘두름도 인식");
assert.strictEqual(sweep(lo, [0, 0], [.2, 0], 0, 100), null, "민감도 최소면 작은 휘두름은 무시");

// ---- 한계 각도: 부드럽게 감속하고, 한 바퀴 돌린 뒤에는 복귀할 때까지 멈춘다 ----
const lim = spCreateLimiter(), base = {x: 0, y: 1, z: 0, ex: 0, ey: 0, ez: 1};
const raw = (deg, side = true) => { const r = deg * Math.PI / 180; return {x: side ? Math.sin(r) : 0, y: Math.cos(r), z: side ? 0 : Math.sin(r), ex: 0, ey: 0, ez: 1}; };
assert(lim.apply(raw(30)).limited === false);
assert(lim.apply(raw(120)).limited === true, "옆 한계(80°)를 넘으면 제한");
assert(lim.apply(raw(160)).locked === true, "150° 넘으면 잠김");
assert(lim.apply(raw(100)).locked === true, "복귀 전까지 잠김 유지");
assert(lim.apply(raw(5)).recovered === true, "기본 자세 근처로 돌아오면 복구");

// ---- 센서 전체: 기준을 잡고 휘두르면 방향 벡터가 나온다 ----
function scenario(motion) {
  const swings = [], poses = [];
  const s = spCreateSensor({onSwing: (dir, sp, alt, vec) => swings.push({dir, vec}), onPose: (lat, fwd) => poses.push([lat, fwd])});
  let t = 0;
  const hold = (p, ms) => { for (let i = 0; i < ms; i += 8) s.feedFrame(poseFrame(...p), t += 8); };
  hold([0, 0], 300); assert(s.zero().ok);
  hold([0, 0], 300);
  assert(poses.slice(-3).every(([a, c]) => Math.abs(a) < .02 && Math.abs(c) < .02), "기준 자세에서 pose=0");
  swings.length = 0;
  motion((to, from, ms = 120) => { for (let i = 0; i <= ms; i += 8) s.feedFrame(poseFrame(from[0] + (to[0] - from[0]) * i / ms, from[1] + (to[1] - from[1]) * i / ms), t += 8); }, hold);
  return {swings, poses};
}
let r = scenario((mv, hold) => { mv([40, 0], [0, 0]); hold([40, 0], 700); });
assert(r.swings.length === 1 && r.swings[0].dir === "right" && r.swings[0].vec.h > .95, JSON.stringify(r.swings));
r = scenario((mv, hold) => { mv([-40, 0], [0, 0]); hold([-40, 0], 700); });
assert(r.swings.length === 1 && r.swings[0].dir === "left" && r.swings[0].vec.h < -.95, JSON.stringify(r.swings));
r = scenario((mv, hold) => { mv([0, 40], [0, 0]); hold([0, 40], 700); });           // 앞으로 기울임 = 내려베기
assert(r.swings.length === 1 && r.swings[0].dir === "down" && r.swings[0].vec.v < -.95, JSON.stringify(r.swings));
r = scenario((mv, hold) => { mv([0, -30], [0, 0]); hold([0, -30], 700); });         // 뒤로 = 올려베기
assert(r.swings.length === 1 && r.swings[0].dir === "up" && r.swings[0].vec.v > .95, JSON.stringify(r.swings));
r = scenario((mv, hold) => { mv([35, 35], [0, 0]); hold([35, 35], 700); });         // 대각선: 벡터가 비스듬하다
assert(r.swings.length === 1 && r.swings[0].vec.h > .5 && r.swings[0].vec.v < -.5, JSON.stringify(r.swings));
assert(r.poses.at(-1)[0] > .3 && r.poses.at(-1)[1] > .3, "칼끝이 오른쪽·앞으로 가면 lat>0, fwd>0");
r = scenario((mv, hold) => { mv([6, 0], [0, 0], 600); });
assert(r.swings.length === 0, "천천히 작은 기울임은 휘두름이 아님");
// 실제 센서 값(alpha, beta, gamma)으로도 같은 기준: 윗면 위(beta 90), 화면이 왼쪽(alpha + gamma = -90)
const es = spCreateSensor({}); es.feed(0, 90, -90, 0); assert(es.zero().ok, "세워 쥔 센서 값으로 기준을 잡는다");
assert(near(spPhoneFrame(0, 90, -90)[2][0], -1), "화면 법선이 서쪽(내 왼쪽)");
// 눕혀 든 상태에서는 기준을 잡지 못하고 기다린다
const flat = spCreateSensor({}); flat.feed(0, 0, 0, 0);
assert(flat.zero().ok === false);
console.log("통과: 검 쓸어베기 움직임 인식");

// ---- 친구 방식 자동 기준 맞추기: 1초 가만히 있어야 잡히고, 움직이면 처음부터 ----
{
  const out = [];
  const s = spCreateSensor({});
  let t = 1000;
  const hold = (p, ms) => { for (let i = 0; i < ms; i += 16) { s.feedFrame(poseFrame(...p), t += 16); } };
  s.feedFrame(poseFrame(0, 0), t);
  s.beginCalibration((r) => out.push(r.stage), 300, t);
  hold([0, 0], 250); assert(out.includes("countdown") && !out.includes("ready"));
  hold([0, 0], 700); assert(!out.includes("ready"), "아직 1초가 안 됐다");
  hold([0, 0], 800); assert(out.at(-1) === "ready" && !s.isCalibrating(), out.join());
  const flat = spCreateSensor({}), o2 = []; let u = 0;
  flat.feedFrame(poseFrame(0, 0), u);
  flat.beginCalibration((r) => o2.push(r.stage), 0, u);
  for (let i = 0; i < 80; i++) flat.feedFrame(poseFrame(i % 2 ? 20 : -20, 0), u += 16);       // 계속 흔들면 기준을 못 잡는다
  assert(!o2.includes("ready"), o2.join());
  const tilt = spCreateSensor({}), o3 = []; let w = 0;
  tilt.feedFrame(poseFrame(0, 0), w);
  tilt.beginCalibration((r) => o3.push(r.stage), 0, w);
  for (let i = 0; i < 140; i++) tilt.feedFrame(poseFrame(45, 0), w += 16);                     // 45° 기울어 있으면 '더 세워 주세요'
  assert(o3.includes("tilt") && !o3.includes("ready"), o3.join());
  console.log("통과: 자동 기준 맞추기");
}

// ---- 손목을 꺾어 칼끝이 바닥을 향해도(앞으로 150~180°) 그대로 반영한다 ----
{
  const poses = [], dbg = [];
  const s = spCreateSensor({onPose: (lat, fwd, up) => poses.push([lat, fwd, up])});
  let t = 0;
  for (let i = 0; i < 40; i++) s.feedFrame(poseFrame(0, 0), t += 16);
  assert(s.zero().ok);
  for (let i = 0; i <= 60; i++) s.feedFrame(poseFrame(0, 175 * i / 60), t += 16);        // 앞으로 175° 꺾기 = 칼끝이 거의 바닥
  const last = poses.at(-1);
  assert(last[2] < -0.95 && Math.abs(last[0]) < .1, "칼끝이 바닥을 향함: " + JSON.stringify(last));
  for (let i = 0; i <= 60; i++) s.feedFrame(poseFrame(0, 175 - 175 * i / 60), t += 16);
  assert(poses.at(-1)[2] > .95, "다시 세우면 위로 돌아온다");
  console.log("통과: 칼끝 아래로 꺾기");
}
