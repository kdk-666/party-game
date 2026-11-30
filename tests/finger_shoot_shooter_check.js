// 손가락 사격: 조준과 발사 판단(FsShooter)을 가짜 손 동작으로 시험한다. 사용법: node tests/finger_shoot_shooter_check.js
const path = require("path");
const m = require(path.join(__dirname, "..", "games", "finger_shoot", "client", "finger_shoot.js"));
const R = (d) => d * Math.PI / 180;

// 검지를 aim도(오른쪽 0, 위 90) 방향으로 편 손. bend 0~1: 구부림 정도. 구부리면 끝마디가 손바닥 쪽으로 말린다.
function hand(aim, bend, noise = 0) {
  const lm = Array.from({length: 21}, () => ({x: 0.5, y: 0.9, z: 0}));
  const L = 0.09, base = {x: 0.5, y: 0.6};
  const pt = (p, ang, len) => ({x: p.x + Math.cos(R(ang)) * len, y: p.y - Math.sin(R(ang)) * len});
  const j6 = pt(base, aim, L);
  const j7 = pt(j6, aim - bend * 60, L * 0.8);
  const j8 = pt(j7, aim - bend * 130, L * 0.7);
  lm[0] = {x: 0.5, y: 0.9, z: 0}; lm[5] = {...base, z: 0}; lm[6] = {...j6, z: 0}; lm[7] = {...j7, z: 0}; lm[8] = {...j8, z: 0};
  for (const i of [10, 14, 18]) lm[i] = {x: 0.55, y: 0.58, z: 0};
  for (const i of [12, 16, 20]) lm[i] = {x: 0.55, y: 0.68, z: 0};
  if (noise) for (const p of lm) { p.x += (Math.random() - 0.5) * noise; p.y += (Math.random() - 0.5) * noise; }
  return lm;
}
// 손 모양 안정화(client와 같은 규칙): 연속으로 같은 모양이 나와야 바뀐다
function stabilizer() {
  let state = "none", cand = null, cnt = 0;
  return (raw) => {
    if (raw === state) { cand = null; cnt = 0; return state; }
    if (raw === cand) cnt++; else { cand = raw; cnt = 1; }
    const need = state === "point" && raw === "other" ? 4 : raw === "none" ? 3 : 2;
    if (cnt >= need) { state = raw; cand = null; cnt = 0; }
    return state;
  };
}
// 시나리오 실행: seq = [{aim, bend, lost}] 를 fps로 재생. 발사 각도와 시점을 모은다.
function run(seq, fps, noise = 0) {
  const sh = new m.FsShooter(), stab = stabilizer(), shots = []; const dt = 1000 / fps; let t = 1000;
  seq.forEach((f, i) => {
    t += dt;
    const lm = f.lost ? null : hand(f.aim, f.bend, noise);
    const raw = lm ? m.fsClassify(lm) : "none", state = stab(raw);
    const r = sh.update(lm, raw, state, t, true);
    if (r.fire !== null) shots.push({i, angle: r.fire});
  });
  return shots;
}
const hold = (aim, n) => Array.from({length: n}, () => ({aim, bend: 0}));
// 구부리기: 조준이 aim인 상태에서 bend 0 -> 1. 현실처럼 손이 같이 돌아가는(drift) 경우도 만든다.
const bendSeq = (aim, n, drift = 0, upto = 1) => Array.from({length: n}, (_, k) => ({aim: aim + drift * (k + 1) / n, bend: upto * (k + 1) / n}));
let fail = 0;
const check = (name, ok, info) => { console.log((ok ? "통과 " : "실패 ") + name + (info ? "  " + info : "")); if (!ok) fail++; };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

for (const fps of [30, 15, 8]) {
  // 1) 70도로 조준하다 구부림: 한 번만, 구부리기 전 각도(70도 근처)로 발사
  let s = run([...hold(70, 20), ...bendSeq(70, Math.max(3, Math.round(fps / 5)), 0), ...hold(70, 0)], fps);
  check(`[${fps}fps] 구부리면 발사`, s.length === 1, JSON.stringify(s));
  if (s.length) check(`[${fps}fps] 발사 각도가 조준(70도)과 같다`, near(s[0].angle, 70, 4), `각도 ${s[0].angle.toFixed(1)}`);

  // 2) 구부리면서 손이 15도 돌아가도 발사 각도는 구부리기 전 조준
  s = run([...hold(70, 20), ...bendSeq(70, Math.max(3, Math.round(fps / 5)), 15)], fps);
  check(`[${fps}fps] 손이 같이 돌아가도 발사`, s.length === 1, JSON.stringify(s));
  if (s.length) check(`[${fps}fps] 돌아가도 각도는 70도 근처`, near(s[0].angle, 70, 6), `각도 ${s[0].angle.toFixed(1)}`);

  // 3) 살짝만 구부림(끝마디 40%)도 발사
  s = run([...hold(100, 20), ...bendSeq(100, Math.max(3, Math.round(fps / 5)), 0, 0.45)], fps);
  check(`[${fps}fps] 살짝 구부려도 발사`, s.length === 1, JSON.stringify(s));

  // 4) 구부리는 순간 손을 놓쳐도 발사
  s = run([...hold(80, 20), ...bendSeq(80, 2, 0, 0.35), {lost: true}, {lost: true}], fps);
  check(`[${fps}fps] 구부리다 손을 놓쳐도 발사`, s.length === 1, JSON.stringify(s));

  // 5) 구부리지 않으면 발사 안 함 (떨림만)
  s = run(hold(90, 60), fps, 0.006);
  check(`[${fps}fps] 가만히 조준만 하면 발사 안 함`, s.length === 0, JSON.stringify(s));

  // 6) 조준 없이 바로 구부림은 발사 안 함 (준비 안 됨)
  s = run(bendSeq(90, 3, 0), fps);
  check(`[${fps}fps] 조준 안 하고 구부리면 발사 안 함`, s.length === 0, JSON.stringify(s));

  // 7) 연속 발사: 쏘고 다시 펴서 조준한 뒤 다시 쏨 (2번)
  s = run([...hold(60, 20), ...bendSeq(60, 4), ...hold(110, 25), ...bendSeq(110, 4)], fps);
  check(`[${fps}fps] 연속 2번 발사`, s.length === 2, JSON.stringify(s));
  if (s.length === 2) check(`[${fps}fps] 두 번째 각도는 새 조준(110도)`, near(s[1].angle, 110, 5), `각도 ${s[1].angle.toFixed(1)}`);
}

// 9) 손을 빠르게 휘둘러도(구부리지 않고) 발사되지 않는다
for (const fps of [30, 8]) {
  const sweep = Array.from({length: 10}, (_, k) => ({aim: 60 + 8 * k, bend: 0}));
  const s = run([...hold(60, 15), ...sweep, ...hold(132, 10)], fps, 0.004);
  check(`[${fps}fps] 손을 휘둘러도 발사 안 함`, s.length === 0, JSON.stringify(s));
}
// 10) 평소 손가락이 살짝 휘어 있어도(자연스러운 굽음) 조준이 계속 갱신되고 발사되지 않는다
{
  const sh = new m.FsShooter(), stab = stabilizer(); let t = 1000, fired = 0, moved = 0;
  for (let k = 0; k < 60; k++) { t += 33; const lm = hand(70 + (k > 30 ? 20 : 0), 0.12), raw = m.fsClassify(lm), r = sh.update(lm, raw, stab(raw), t, true); if (r.fire !== null) fired++; if (r.aimChanged) moved++; }
  check("살짝 휘어 있는 손가락: 발사 안 함, 조준은 따라감", fired === 0 && sh.aim > 85, `발사 ${fired}, 최종 조준 ${sh.aim.toFixed(0)}`);
}
// 8) 쏜 뒤 손가락을 다시 펴는 동안 총(aim)이 흔들리지 않는다
{
  const sh = new m.FsShooter(), stab = stabilizer(); let t = 1000; const aims = [];
  const seq = [...hold(70, 20), ...bendSeq(70, 4), ...Array.from({length: 6}, (_, k) => ({aim: 70 + 25 * (k + 1) / 6, bend: 1 - (k + 1) / 6}))];
  for (const f of seq) { t += 33; const lm = hand(f.aim, f.bend), raw = m.fsClassify(lm); sh.update(lm, raw, stab(raw), t, true); aims.push(sh.aim); }
  const afterFire = aims.slice(20);
  check("쏘는 동안과 직후에 총 각도가 크게 움직이지 않는다", Math.max(...afterFire) - Math.min(...afterFire) < 6, `범위 ${Math.min(...afterFire).toFixed(1)}~${Math.max(...afterFire).toFixed(1)}`);
}
console.log(fail ? `\n${fail}개 실패` : "\n모두 통과");
process.exit(fail ? 1 : 0);
