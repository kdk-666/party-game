// 제자리 달리기 인식 시험 (Node). 가짜 자세로 어깨·머리를 위아래로 흔들어 본다. (실제 사람 영상으로 시험한 것은 아님)
const assert = require("assert");
const {spCreateRunDetector} = require("../games/sword_parry/client/wrist.js");
function pose(bob) {
  const p = Array.from({length: 33}, () => ({x: .5, y: .5, z: 0, visibility: 1}));
  p[0] = {x: .5, y: .25 + bob, z: 0, visibility: 1}; p[11] = {x: .58, y: .4 + bob, z: 0, visibility: 1}; p[12] = {x: .42, y: .4 + bob, z: 0, visibility: 1};
  return p;
}
function sim(freq, amp, fps, secs, hide) {
  const d = spCreateRunDetector(); let last = 0;
  for (let t = 0; t < secs * 1000; t += 1000 / fps) { d.update(hide && t > hide ? null : pose(amp * Math.sin(2 * Math.PI * freq * t / 1000)), t); last = d.level(t); }
  return last;
}
assert.strictEqual(sim(0, 0, 8, 3), 0, "서 있으면 0");
assert(sim(2.5, .03, 8, 3) > .9, "초당 2.5번 뛰면 전속력");
assert(sim(2, .03, 15, 3) > .9, "프레임이 많아도 인식");
assert.strictEqual(sim(.5, .02, 8, 3), 0, "천천히 끄덕이거나 숙이는 것은 달리기가 아니다");
assert.strictEqual(sim(2.5, .03, 8, 4, 2500), 0, "사람이 사라지면 0으로 돌아온다");
assert(sim(2.5, .008, 8, 3) > .3, "움직임이 작은 달리기도 인식한다");
assert.strictEqual(sim(2.5, .002, 8, 3), 0, "아주 작은 떨림은 달리기가 아니다");
console.log("통과: 제자리 달리기 인식");
