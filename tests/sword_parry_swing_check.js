// 검 패링 움직임 인식 시험 (Node로 실행). 실패하면 종료 코드 1.
const assert = require("assert");
const {spCreateDetector, spCreateSensor, spRot} = require("../games/sword_parry/client/swing.js");

// ---- 감지기: 기울기(lat, fwd)가 빠르게 변할 때만 방향을 낸다 ----
function sweep(det, from, to, t0, ms = 160, step = 16) {
  let out = null;
  for (let t = 0; t <= ms; t += step) {
    const k = t / ms, r = det.push(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, t0 + t);
    if (r) out = out || r;
  }
  return out;
}
for (const [to, want] of [[[0.9, 0], "right"], [[-0.9, 0], "left"], [[0, 0.9], "down"], [[0, -0.9], "up"], [[0.8, 0.2], "right"], [[0.2, -0.8], "up"]]) {
  const r = sweep(spCreateDetector(), [0, 0], to, 1000);
  assert(r && r.dir === want, `기대 ${want}, 실제 ${r && r.dir}`);
}
assert.strictEqual(sweep(spCreateDetector(), [0, 0], [0.8, 0], 0, 1500, 16), null, "천천히 움직이는 건 휘두름이 아님");
assert.strictEqual(sweep(spCreateDetector(), [0, 0], [0.1, 0.05], 0, 100, 16), null, "작은 떨림은 무시");
const d = spCreateDetector();
assert(sweep(d, [0, 0], [0.9, 0], 0));
assert.strictEqual(sweep(d, [0.9, 0], [0, 0], 20, 60), null, "휘두른 직후(0.12초 안) 튕겨 돌아오는 동작은 다시 세지 않는다");
for (let t = 800; t < 1100; t += 16) d.push(0, 0, t);
assert(sweep(d, [0, 0], [-0.9, 0], 1200).dir === "left");
// 휘두른 뒤 충분히 지나면(반격처럼) 반대 방향도 정상 감지한다
const d2 = spCreateDetector();
assert(sweep(d2, [0, 0], [0.9, 0], 0).dir === "right");
for (let t = 200; t < 900; t += 16) d2.push(0.9, 0, t);
assert(sweep(d2, [0.9, 0], [0, 0], 1000).dir === "left");

// ---- 회전 행렬: 평평하게 눕힌 폰(0,0,0)의 윗면은 북쪽, 베타를 키우면 윗면이 하늘로 ----
const near = (a, b) => Math.abs(a - b) < 1e-9;
let R = spRot(0, 0, 0); assert(near(R[1][1], 1) && near(R[2][1], 0));            // 윗면(0,1,0) -> 북(0,1,0)
R = spRot(0, 90, 0); assert(near(R[2][1], 1));                                    // 윗면이 하늘로
R = spRot(90, 0, 0); assert(near(R[0][1], -1));                                   // alpha=90: 윗면이 서쪽 (반시계)

// ---- 센서: 칼끝을 정면으로 든 자세를 기준으로 좌/우/위/아래 ----
// 폰을 평평하게(윗면=칼끝이 수평 정면) 든 자세 (0,0,gamma): gamma는 칼끝 축 회전(화면이 어느 쪽을 보는지)이라 결과에 영향이 없어야 한다.
function scenario(gamma, blade) {
  const swings = [], poses = [];
  const s = spCreateSensor({onSwing: (dir) => swings.push(dir), onPose: (lat, fwd) => poses.push([lat, fwd])});
  if (blade) s.setBlade(blade);
  let t = 0;
  const hold = (a, b, g, ms) => { for (let i = 0; i < ms; i += 16) s.feed(a, b, g, t += 16); };
  const move = (a0, b0, a1, b1, ms = 160) => { for (let i = 0; i <= ms; i += 16) s.feed(a0 + (a1 - a0) * i / ms, b0 + (b1 - b0) * i / ms, gamma, t += 16); };
  hold(0, 0, gamma, 300); s.zero(); hold(0, 0, gamma, 300);
  assert(poses.slice(-3).every(([a, b]) => Math.abs(a) < 0.02 && Math.abs(b) < 0.02), "기준 자세에서 pose=0");
  swings.length = 0;
  // 휘두른 뒤 바로 제자리로 되돌리는 동작(opposite)은 세지 않는다
  move(0, 0, 0, 40); move(0, 40, 0, 0); hold(0, 0, gamma, 700);        // 칼끝 올리기 -> 위
  move(0, 0, 0, -40); move(0, -40, 0, 0); hold(0, 0, gamma, 700);     // 칼끝 내리기 -> 아래
  move(0, 0, -40, 0); move(-40, 0, 0, 0); hold(0, 0, gamma, 700);     // alpha 감소 = 시계 방향 = 칼끝이 오른쪽
  move(0, 0, 40, 0); move(40, 0, 0, 0); hold(0, 0, gamma, 700);       // 칼끝이 왼쪽
  return {swings: swings.filter((_, i) => i % 1 === 0), poses};
}
for (const g of [0, 90, -90, 45]) {
  const r = scenario(g);
  assert.deepStrictEqual(r.swings, ["up", "down", "right", "left"], `gamma=${g}: ${JSON.stringify(r.swings)}`);
}
// pose 값: 칼끝이 오른쪽으로 가면 lat > 0, 아래로 가면 fwd > 0
{
  const poses = [];
  const s = spCreateSensor({onPose: (lat, fwd) => poses.push([lat, fwd])});
  for (let t = 0; t < 200; t += 16) s.feed(0, 0, 0, t);
  s.zero();
  s.feed(-20, 0, 0, 300); assert(poses[poses.length - 1][0] > 0.3 && Math.abs(poses[poses.length - 1][1]) < 0.05, "오른쪽 -> lat>0");
  s.feed(0, -20, 0, 600); assert(poses[poses.length - 1][1] > 0.3 && Math.abs(poses[poses.length - 1][0]) < 0.05, "아래 -> fwd>0");
}
// 다른 면을 칼끝으로 골라도 같은 규칙: 오른쪽 면이 칼끝인 가로 자세 (폰을 시계 방향으로 눕힌 상태 alpha=-90 이면 오른쪽 면이 북쪽)
for (const blade of ["right", "left", "bottom"]) {
  const swings = [];
  const s = spCreateSensor({onSwing: (dir) => swings.push(dir)});
  s.setBlade(blade);
  const base = {right: 90, left: -90, bottom: 180}[blade];                     // 그 면이 정면(북)을 향하게 하는 alpha
  let t = 0;
  const hold = (a, b, ms) => { for (let i = 0; i < ms; i += 16) s.feed(a, b, 0, t += 16); };
  hold(base, 0, 300); s.zero(); hold(base, 0, 300);
  for (let i = 0; i <= 160; i += 16) s.feed(base - 40 * i / 160, 0, 0, t += 16);   // 시계 방향 = 오른쪽
  assert.deepStrictEqual(swings, ["right"], blade + ": " + JSON.stringify(swings));
}
// 칼끝이 하늘을 향한 채(수직으로 세운 칼) 기준을 잡아도 동작한다
{
  const swings = [], s = spCreateSensor({onSwing: (dir) => swings.push(dir)});
  let t = 0; for (let i = 0; i < 300; i += 16) s.feed(0, 90, 0, t += 16);
  s.zero(); for (let i = 0; i < 300; i += 16) s.feed(0, 90, 0, t += 16);
  assert.strictEqual(swings.length, 0);
  for (let i = 0; i <= 160; i += 16) s.feed(0, 90 - 40 * i / 160, 0, t += 16);   // 윗면이 하늘 -> 정면 쪽으로 눕는 움직임
  assert.strictEqual(swings.length, 1);
}
console.log("ok");
