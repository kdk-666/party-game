// 검 패링 화면(swordparry.js)을 가짜 화면(DOM·canvas)으로 돌려 보는 스모크 시험.
// 서버가 보낼 만한 상태(공격, 페인트, 연속, 베기, 맞음, 기절, 거합 대기·신호·결과)를 흘려 넣고 매 장면을 여러 프레임 그려서
// 정의되지 않은 함수나 오타 같은 오류가 없는지 본다. 사용법: node tests/sword_parry_client_smoke.js
const fs = require("fs"), path = require("path"), vm = require("vm");
const code = fs.readFileSync(path.join(__dirname, "..", "games", "sword_parry", "client", "swordparry.js"), "utf8");

let drawn = 0;
const grad = {addColorStop() {}};
const ctx = new Proxy({}, {
  get(t, k) {
    if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad;
    if (k === "measureText") return () => ({width: 10});
    if (k in t) return t[k];
    return () => { drawn++; };
  },
  set(t, k, v) { t[k] = v; return true; },
});
class Stub {
  constructor(leaf) { this.hidden = false; this.style = {}; this.children = leaf ? [] : [new Stub(1), new Stub(1)]; this.textContent = ""; this.innerHTML = ""; this.clientWidth = 390; this.clientHeight = 780; this.width = 390; this.height = 780; this.onclick = null; this.className = ""; this.dataset = {}; }
  querySelector() { return new Stub(); }
  appendChild() {} prepend() {} addEventListener() {} removeAttribute() {} getContext() { return ctx; }
}
const rafQueue = [];
const sandbox = {
  console, performance, setTimeout, clearTimeout, setInterval, clearInterval, Math, JSON, Date, Array, Object, String, Number, Promise,
  requestAnimationFrame: (f) => { rafQueue.push(f); return rafQueue.length; },
  navigator: {vibrate() {}}, location: {search: ""}, WebSocket: {OPEN: 1},
  document: {getElementById: () => null, createElement: () => new Stub(), body: new Stub(), addEventListener() {}, removeEventListener() {}},
  spCreateSensor: () => ({isOn: () => false, start() {}, request: async () => ({ok: false}), zero() {}, setBlade() {}}),
};
sandbox.window = sandbox; sandbox.devicePixelRatio = 1; sandbox.addEventListener = () => {};
vm.createContext(sandbox);
vm.runInContext(code, sandbox);

function run(role) {
  const listeners = [];
  const ws = {readyState: 1, send() {}, addEventListener: (t, f) => { if (t === "message") listeners.push(f); }};
  const names = role === "host" ? ["우니", "가", "나", "다"] : ["우니", "가"];
  sandbox.setupSwordParry(ws, role, () => "우니", {register() {}});
  const emit = (type, data) => listeners.forEach((f) => f({data: JSON.stringify({type, data})}));
  const frames = (n) => { for (let i = 0; i < n; i++) { const q = rafQueue.splice(0); q.forEach((f) => f()); } };
  const base = (o) => Object.assign({t: 5, index: 6, total: 14, attack: null, counters: {}, points: {"우니": 6, "가": 3, "나": 1, "다": -1},
    kills: {"우니": 1, "가": 0, "나": 0, "다": 0}, poses: {"우니": [.2, -.1], "가": [-.3, .1], "나": [0, 0], "다": [.4, 0]},
    hp: {"우니": 3, "가": 2, "나": 3, "다": 0}, down: {"다": 2.2}, duel: null, events: []}, o);
  const atk = (o) => Object.assign({id: 6, kind: "attack", dir: "left", feint: false, dur: .8, ring: false, chain: false, ambush: false, left: .2}, o);
  const sw = (n, dir) => ({type: "swing", name: n, dir});
  const duel = (o) => Object.assign({round: 1, rounds: 3, state: "wait", since: 2, dir: null, left: null, answered: [], order: [], foul: [], rt: {}}, o);
  const verdict = (name, v, kind = "attack", extra = {}) => Object.assign({type: "verdict", id: 6, kind, name, verdict: v, delta: 1, dt: 0}, extra);
  emit("sp_count", {n: 6, names, attacks: 14});
  emit("sp_count", {n: 2, names, attacks: 14});
  frames(3);
  const scenes = [
    base({attack: atk()}),
    base({attack: atk({ring: true})}),
    base({attack: atk({feint: true, dir: "up"})}),                                  // 페인트(해골 표시)
    base({attack: atk({chain: true, dir: "right", left: .1}), events: [sw("우니", "left")]}),
    base({attack: atk({ambush: true, left: .05})}),
    base({attack: atk({kind: "opening", ring: true, left: .4, dir: "up"}), events: [sw("우니", "up"), verdict("우니", "perfect", "opening")]}),
    base({attack: atk({left: 0}), events: [sw("가", "left"), verdict("가", "good"), sw("우니", "right"), verdict("우니", "perfect")]}),
    base({counters: {"우니": {dir: "right", left: .3, dur: .5}}, events: [sw("우니", "right"), {type: "verdict", id: 6, kind: "counter", name: "우니", verdict: "counter", grade: "perfect", delta: 3, dt: null}]}),
    base({attack: atk({left: -.1}), events: [{type: "hurt", name: "우니", hp: 1}, verdict("우니", "miss"), verdict("가", "wrong"), verdict("나", "feint_hit"), verdict("다", "stunned")]}),
    base({events: [{type: "hurt", name: "다", hp: 0}, {type: "ko", name: "다", time: 3}]}),
    base({events: [{type: "revive", name: "다", hp: 1}], hp: {"우니": 3, "가": 3, "나": 3, "다": 1}, down: {}}),
    base({index: 14, events: [{type: "duel_intro", rounds: 3}]}),
    base({index: 14, events: [{type: "duel_round", round: 1, rounds: 3}], duel: duel({since: .3})}),
    base({index: 14, duel: duel({since: 3})}),
    base({index: 14, events: [{type: "duel_foul", name: "우니", round: 1, delta: -1}], duel: duel({since: 3, foul: ["우니"]})}),
    base({index: 14, events: [{type: "signal", round: 1, dir: "up"}], duel: duel({state: "signal", dir: "up", left: 1.5})}),
    base({index: 14, events: [sw("우니", "up"), {type: "duel_hit", name: "우니", round: 1, rank: 0, rt: .31, delta: 4}, sw("가", "left"), {type: "duel_wrong", name: "가", round: 1, delta: -1}],
      duel: duel({state: "signal", dir: "up", left: 1, answered: ["우니"], order: ["우니"], rt: {"우니": .31}})}),
    base({index: 14, events: [{type: "duel_miss", name: "가", round: 1, delta: -1}, {type: "duel_result", round: 1, order: ["우니"], rt: {"우니": .31}, winner: "우니"}],
      duel: duel({state: "result", dir: "up", answered: ["우니"], order: ["우니"], rt: {"우니": .31}})}),
    base({index: 14, events: [{type: "duel_round", round: 2, rounds: 3}], duel: duel({round: 2, since: .2})}),
  ];
  scenes.forEach((s, i) => { emit("sp_state", s); try { frames(6); } catch (e) { throw new Error(role + " 장면 " + i + ": " + e.message + "\n" + e.stack); } });
  emit("sp_over", {winner: "우니", ranking: names, scores: {"우니": 1000, "가": 700, "나": 500, "다": 300},
    results: Object.fromEntries(names.map((n) => [n, {points: 5, bad: 1, perfect: 1, kills: 1, kos: 1, avg_error_ms: 120}]))});
  frames(2);
  emit("return_lobby", {});
}
run("player");
run("host");
if (drawn < 1000) { console.error("그려진 것이 거의 없다: " + drawn); process.exit(1); }
console.log("통과: 검 패링 화면이 모든 장면에서 오류 없이 그려졌다 (그리기 호출 " + drawn + "번)");
