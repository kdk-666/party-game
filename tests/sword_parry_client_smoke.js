// 검 쓸어베기 화면(swordparry.js)을 가짜 화면(DOM)과 가짜 3D 장면으로 돌려 보는 스모크 시험.
// 서버가 보낼 만한 메시지(카운트다운, 시작, 상태, 베기, 맞음, 연습, 결과)를 흘려 넣고 오류가 없는지, 3D 장면에 올바른 호출이 가는지 본다.
// 사용법: node tests/sword_parry_client_smoke.js
const fs = require("fs"), path = require("path"), vm = require("vm");
let code = fs.readFileSync(path.join(__dirname, "..", "games", "sword_parry", "client", "swordparry.js"), "utf8");
code = code.replace('import("/game-assets/sword_parry/wave3d.js")', "Promise.resolve(globalThis.__fakeModule)");   // vm 안에서는 import()를 못 쓰니 가짜 모듈로 바꾼다

const calls = [];
const fakeWorld = new Proxy({}, {get: (t, k) => k === "then" ? undefined : (...a) => { calls.push([k, ...a]); }});   // then을 막지 않으면 Promise가 이 객체를 기다리며 멈춘다
class Stub {
  constructor(leaf) { this.classList = {add() {}, remove() {}, toggle() {}}; this.hidden = false; this.style = {}; this.children = leaf ? [] : [new Stub(1), new Stub(1), new Stub(1)]; this.textContent = ""; this.innerHTML = ""; this.clientWidth = 390; this.clientHeight = 600; this.offsetWidth = 1; }
  querySelector() { return new Stub(); }
  appendChild() {} prepend() {} addEventListener() {} removeAttribute() {}
}
const rafQueue = [];
const sandbox = {
  console, performance, setTimeout, clearTimeout, setInterval, clearInterval, Math, JSON, Date, Array, Object, String, Number, Promise,
  requestAnimationFrame: (f) => { rafQueue.push(f); return rafQueue.length; },
  navigator: {vibrate() {}}, location: {search: ""}, WebSocket: {OPEN: 1},
  document: {getElementById: () => null, createElement: () => new Stub(), body: new Stub(), addEventListener() {}, removeEventListener() {}},
  spCreateSensor: () => ({isOn: () => true, start() {}, request: async () => ({ok: true}), zero() {}, setBlade() {}}),
  __fakeModule: {createWave: async () => fakeWorld},
};
sandbox.window = sandbox; sandbox.devicePixelRatio = 1; sandbox.addEventListener = () => {};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

async function run(role, remote) {
  sandbox.REMOTE_CONTROLLER_MODE = remote;
  calls.length = 0;
  const listeners = [];
  const ws = {readyState: 1, send() {}, addEventListener: (t, f) => { if (t === "message") listeners.push(f); }};
  const names = ["우니", "가"];
  sandbox.setupSwordParry(ws, role, () => "우니", {register() {}});
  const emit = (type, data) => listeners.forEach((f) => f({data: JSON.stringify({type, data})}));
  const frames = (n) => { for (let i = 0; i < n; i++) rafQueue.splice(0).forEach((f) => f()); };
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const enc = [{s: 10, mobs: [{id: 0, x: 0, d0: 12, delay: 0, speed: 2, kind: "skeleton"}, {id: 1, x: 1.7, d0: 12, delay: 1, speed: 2, kind: "zombie"}]}];
  const path = [[0, 0, 0], [0, 0, -30], [10, 1, -60]];
  emit("round_start", {game_id: "sword_parry"});
  emit("sp_count", {n: 6, names}); await tick(); frames(2);
  emit("sp_count", {n: 2, names}); frames(2);
  emit("sp_play", {encounters: enc, path, path_len: 170, walk_speed: 3.2, duration: 150, hit_z: 1.4, names}); await tick(); frames(2);
  const base = (o) => Object.assign({t: 5, points: {"우니": 10, "가": 0}, kills: {"우니": 1, "가": 0}, hits: {"우니": 0, "가": 0}, combo: {"우니": 2, "가": 0}, poses: {"우니": [.2, -.1, .97], "가": [0, 0, 1]}, prog: {"우니": {s: 10, mode: "fight", enc: 0, fs: 1.2}, "가": {s: 4, mode: "walk", enc: 0, fs: null}}, events: []}, o);
  emit("sp_state", base({events: [{type: "swing", name: "우니", h: -.7, v: .7}, {type: "cut", name: "우니", h: -.7, v: .7, ids: [0, 1], gain: 25, points: 35, combo: 2}]})); frames(2);
  emit("sp_state", base({events: [{type: "hurt", name: "우니", id: 1, points: 20}]})); frames(2);
  emit("sp_state", base({events: [{type: "deflect", name: "우니", ids: [0, 2], combo: 0}]})); frames(2);          // 약점이 아닌 방향으로 베면 안내만 뜬다
  for (const ev of [{type: "bone_throw", wind: 2}, {type: "bone_block", points: 5}, {type: "bone_throw", wind: 2}, {type: "bone_hit", points: -5}, {type: "boss_start"}, {type: "boss_wind", ang: 135, wind: 1.5}, {type: "boss_block"}, {type: "boss_dmg", hp: 4, points: 20}, {type: "boss_hurt", points: 0}, {type: "boss_recover"}, {type: "boss_dead", points: 120}]) {
    emit("sp_state", base({events: [Object.assign({name: "우니"}, ev)]})); frames(1);
  }
  emit("sp_state", base({events: [{type: "cut", name: "가", h: 1, v: 0, ids: [1], gain: 10, points: 10, combo: 1}]})); frames(2);
  const names3d = calls.map((c) => c[0]);
  if (role === "player") {
    for (const k of ["start", "kill", "hurt", "setProgress", "bossHit", "bossDie", "throwBone", "boneEnd"]) if (!names3d.includes(k)) throw new Error(role + ": 3D 호출 없음: " + k);
    if (calls.filter((c) => c[0] === "kill").length !== 2) throw new Error("내가 벤 적 2명만 쓰러져야 한다: " + JSON.stringify(calls.filter((c) => c[0] === "kill")));
    const kill = calls.find((c) => c[0] === "kill");
    if (kill[2] !== -.7 || kill[3] !== .7) throw new Error("벤 방향 벡터(h, v)가 3D 장면에 전달돼야 한다: " + JSON.stringify(kill));
    if (remote && !names3d.includes("swing")) throw new Error("원격 모드: 서버가 인정한 휘두름으로 칼이 움직여야 한다");
  }
  emit("sp_over", {winner: "우니", ranking: names, scores: {"우니": 1000, "가": 700}, results: {"우니": {points: 20, kills: 2, hits: 1, best_combo: 2}, "가": {points: 10, kills: 1, hits: 0, best_combo: 1}}});
  frames(2);
  // 연습 판
  emit("sp_practice_intro", {names, unified_preparation: true, encounters: enc, path, path_len: 170, walk_speed: 3.2, aim: 4, hit_z: 1.4}); await tick(); frames(2);
  emit("sp_practice_state", base({practice: true, aim: true, left: 30})); frames(2);
  emit("sp_practice_state", base({practice: true, aim: false, left: 20, events: [{type: "cut", name: "우니", h: 0, v: 1, ids: [0], gain: 10, points: 10, combo: 1}]})); frames(2);
  emit("practice_end", {});
  emit("return_lobby", {});
}
(async () => {
  await run("player", false);
  await run("player", true);
  await run("host", false);
  console.log("통과: 검 쓸어베기 화면이 모든 메시지를 오류 없이 처리했다");
})().catch((e) => { console.error(e.stack || e); process.exit(1); });
