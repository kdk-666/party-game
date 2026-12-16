// 웹캠 손목 추적과 쥔 손 자동 구분 시험 (Node). 친구의 camera-math.mjs 계산을 가져온 것.
const assert = require("assert");
const {spWristSample, spWristOffset, spWristBaseline, spCreateHandTracker, spGripRatio, spGripBySide} = require("../games/sword_parry/client/wrist.js");
const lm = (over = {}) => { const a = Array.from({length: 33}, () => ({x: .5, y: .5, z: 0, visibility: 1}));
  a[11] = {x: .55, y: .4, z: 0, visibility: 1}; a[12] = {x: .45, y: .4, z: 0, visibility: 1}; return Object.assign(a, over); };
// 거울상이 아닌 영상: 화면 왼쪽(x 작음)이 사람의 오른쪽. 오른쪽 손목(16)이 화면 x=.35에 있으면 사람 기준 오른쪽(+)
let s = spWristSample(lm({16: {x: .35, y: .4, z: 0, visibility: 1}}), "right");
assert(s && s.x > 0 && Math.abs(s.y) < 1e-9, JSON.stringify(s));
s = spWristSample(lm({15: {x: .35, y: .4, z: 0, visibility: 1}}), "left");
assert(s && s.x > 0, "같은 위치라도 왼손 샘플은 왼손 랜드마크(15)를 쓴다");
s = spWristSample(lm({16: {x: .45, y: .2, z: 0, visibility: 1}}), "right"); assert(s.y > 0, "손목이 어깨보다 위면 y>0");
assert.strictEqual(spWristSample(lm({16: {x: .4, y: .4, z: 0, visibility: .2}}), "right"), null, "안 보이면 무시");
assert.strictEqual(spWristSample(lm({11: {x: .5, y: .4, z: 0, visibility: 1}, 12: {x: .49, y: .4, z: 0, visibility: 1}}), "right"), null, "어깨가 너무 좁으면 무시");
const off = spWristOffset({x: 1, y: .5}, {x: 0, y: 0}); assert(off.x > 1 && off.y > .6);
// 기준 위치: 1초 가까이 가만히 있어야 잡힌다
const still = []; for (let t = 0; t <= 1000; t += 66) still.push({t, p: {x: .3, y: .1, z: 0}});
assert(spWristBaseline(still, 1000), "가만히 있으면 기준이 잡힌다");
assert.strictEqual(spWristBaseline(still.map((v, i) => ({...v, p: {...v.p, x: v.p.x + (i % 2) * .3}})), 1000), null, "흔들리면 못 잡는다");
// 쥔 손 구분: 한 손만 높이 들면 그 손
const run = (tr, fr) => { let t = 0; for (const [L, R, ms] of fr) for (let i = 0; i < ms; i += 66) tr.push(t += 66, L, R); return t; };
const lo = {x: -.5, y: -1, z: 0}, hi = {x: .5, y: .3, z: 0};
let tr = spCreateHandTracker("right"), changes = [];
tr.onChange((h) => changes.push(h));
run(tr, [[lo, hi, 1500]]); assert.strictEqual(tr.hand(), "right"); assert.deepStrictEqual(changes, []);
run(tr, [[hi, lo, 300]]); assert.strictEqual(tr.hand(), "right", "잠깐(0.6초 미만)은 바꾸지 않는다");
run(tr, [[hi, lo, 1200]]); assert.strictEqual(tr.hand(), "left"); assert.deepStrictEqual(changes, ["left"]);
run(tr, [[{x: -.5, y: -.4, z: 0}, {x: .5, y: -.4, z: 0}, 1500]]); assert.strictEqual(tr.hand(), "left", "높이가 비슷하면 그대로");
run(tr, [[hi, null, 1500]]); assert.strictEqual(tr.hand(), "left", "한쪽이 안 보이면 그대로");
// 휘두르면 더 많이 움직인 손목이 검 쥔 손
tr = spCreateHandTracker("left");
let t = 0; for (let i = 0; i < 6; i++) tr.push(t += 50, {x: -.5, y: -1, z: 0}, {x: .5 + i * .15, y: .3, z: 0});
assert.strictEqual(tr.noteSwing(t), "right");
tr = spCreateHandTracker("right"); t = 0; for (let i = 0; i < 6; i++) tr.push(t += 50, {x: -.5 - i * .15, y: .3, z: 0}, {x: .5, y: -1, z: 0});
assert.strictEqual(tr.noteSwing(t), "left");
tr = spCreateHandTracker("right"); t = 0; for (let i = 0; i < 6; i++) tr.push(t += 50, {x: -.5 - i * .15, y: .3, z: 0}, {x: .5 + i * .14, y: .3, z: 0});
assert.strictEqual(tr.noteSwing(t), "right", "둘 다 비슷하게 움직이면 바꾸지 않는다");
// 직접 고르면 자동 판단을 끈다
tr = spCreateHandTracker("right"); tr.setMode("left"); assert.strictEqual(tr.hand(), "left");
run(tr, [[lo, hi, 2000]]); assert.strictEqual(tr.hand(), "left", "수동 선택은 유지");
console.log("통과: 웹캠 손목 추적과 쥔 손 구분");

// 폰이 움직이는 동안 더 많이 움직인 손목이 폰을 쥔 손 (높이 단서가 틀려도 이긴다)
{
  const tr = spCreateHandTracker("right"); tr.setMode("auto");
  let t = 0;
  // 왼손(L)이 낮게 들려 있고 오른손(R)이 높이 올라 있다 = 높이 단서는 '오른손'. 그러나 폰은 왼손이 흔든다.
  for (let i = 0; i < 40; i++) {
    t += 66;
    tr.push(t, {x: -.5 + Math.sin(i) * .3, y: -.6, z: 0}, {x: .5, y: .2, z: 0});
    tr.pushPhone(t, Math.sin(i) * .5, 0);
  }
  assert.strictEqual(tr.hand(), "left", "폰을 흔드는 쪽 손목이 왼쪽이면 왼손");
  for (let i = 0; i < 30; i++) { t += 66; tr.push(t, {x: -.5, y: -.6, z: 0}, {x: .5, y: .2, z: 0}); }
  assert.strictEqual(tr.hand(), "left", "판단 직후 높이 단서가 뒤집지 못한다");
  const still = spCreateHandTracker("right"); still.setMode("auto"); t = 0;
  for (let i = 0; i < 40; i++) { t += 66; still.push(t, {x: -.5 + Math.sin(i) * .3, y: -.6, z: 0}, {x: .5, y: -.6, z: 0}); still.pushPhone(t, 0, 0); }
  assert.strictEqual(still.hand(), "right", "폰이 안 움직이면 손목 움직임만으로 바꾸지 않는다");
  // 손목이 폰에 가려져 낮은 신뢰도로만 보여도 샘플이 나온다
  const lm = Array.from({length: 33}, () => ({x: .5, y: .5, z: 0, visibility: 1}));
  lm[11] = {x: .55, y: .4, z: 0, visibility: 1}; lm[12] = {x: .45, y: .4, z: 0, visibility: 1}; lm[15] = {x: .6, y: .6, z: 0, visibility: .35};
  assert.strictEqual(spWristSample(lm, "left", 4 / 3), null);
  assert(spWristSample(lm, "left", 4 / 3, .3), "낮춘 기준에서는 잡힌다");
  console.log("통과: 폰 움직임으로 쥔 손 구분");
}

// 손 모양: 말린 손은 비율이 작고 편 손은 크다. 이름표 대신 자세 인식의 손목과 가까운 손으로 왼/오른을 정한다
{
  const hand = (wx, wy, ext) => { const h = Array.from({length: 21}, () => ({x: wx, y: wy}));
    for (const [tip, mcp] of [[8, 5], [12, 9], [16, 13], [20, 17]]) { h[mcp] = {x: wx, y: wy - .05}; h[tip] = {x: wx, y: wy - .05 * ext}; } return h; };
  assert(Math.abs(spGripRatio(hand(.5, .5, 1)) - 1) < 1e-9, "주먹 ≈ 1");
  assert(spGripRatio(hand(.5, .5, 1.9)) > 1.8, "편 손은 큼");
  assert.strictEqual(spGripRatio(null), null);
  const pose = Array.from({length: 33}, () => ({x: .5, y: .5})); pose[15] = {x: .65, y: .6}; pose[16] = {x: .3, y: .6};     // 왼손목은 화면 오른쪽, 오른손목은 왼쪽
  const g = spGripBySide([hand(.66, .6, 1.1), hand(.31, .61, 1.9)], pose);
  assert(g.left < 1.3 && g.right > 1.7, JSON.stringify(g));
  assert.deepStrictEqual(spGripBySide([hand(.9, .1, 1)], pose), {left: null, right: null}, "손목에서 먼 손은 무시");
  // 왼손은 꽉 쥐고 오른손은 편 상태가 이어지면 (높이 단서가 오른손을 가리켜도) 왼손
  const tr = spCreateHandTracker("right"); tr.setMode("auto"); let t = 0;
  for (let i = 0; i < 30; i++) { t += 130; tr.push(t, {x: -.5, y: -.6, z: 0}, {x: .5, y: .2, z: 0}); tr.pushGrip(t, 1.1, 1.9); }
  assert.strictEqual(tr.hand(), "left", "손 모양이 높이 단서보다 우선");
  // 한쪽 손만 보이고 꽉 쥐고 있으면 그 손
  const one = spCreateHandTracker("right"); one.setMode("auto"); t = 0;
  for (let i = 0; i < 20; i++) { t += 130; one.pushGrip(t, 1.1, null); }
  assert.strictEqual(one.hand(), "left");
  // 폰 움직임이 방금 판단한 뒤에는 손 모양이 뒤집지 못한다
  const both = spCreateHandTracker("right"); both.setMode("auto"); t = 0;
  for (let i = 0; i < 40; i++) { t += 66; both.push(t, {x: -.5 + Math.sin(i) * .3, y: -.6, z: 0}, {x: .5, y: -.6, z: 0}); both.pushPhone(t, Math.sin(i) * .5, 0); }
  assert.strictEqual(both.hand(), "left");
  for (let i = 0; i < 10; i++) { t += 130; both.pushGrip(t, 1.9, 1.1); }
  assert.strictEqual(both.hand(), "left", "폰 움직임 판단 직후(10초)에는 유지");
  console.log("통과: 손 모양 분석");
}
