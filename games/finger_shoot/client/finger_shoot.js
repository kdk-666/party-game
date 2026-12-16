// 손가락 사격 화면. 노트북(host)과 폰(player)이 같은 파일을 쓴다.
// 폰: 후면 카메라 + MediaPipe(Apache-2.0)로 손을 인식한다. 검지 방향 = 조준, 주먹 쥐기 = 발사.
// 노트북: 플레이어별 폰 화면(카메라 영상 자리에 순위)을 나란히 보여 준다.

const FS_FIELD_H = 1.3;                       // game.py의 FIELD_H와 같아야 한다
const FS_COLORS = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b"];
const FS_VENDOR = "/game-assets/finger_shoot/vendor/";

// ---- 손 모양 계산 (화면과 상관없는 순수 계산) ----
function fsDist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function fsExtended(lm, pip, tip) { return fsDist(lm[0], lm[tip]) > fsDist(lm[0], lm[pip]) * 1.08; }
function fsCurled(lm, pip, tip) { return fsDist(lm[0], lm[tip]) < fsDist(lm[0], lm[pip]) * 1.05; }
// 검지가 얼마나 펴졌는지: (뿌리~끝 직선거리) / (마디 세 개 길이의 합). 쭉 펴면 1에 가깝고, 구부릴수록 작아진다.
// 손가락이 카메라 쪽을 향해 짧게 보여도 마디가 같이 짧아지므로 비율은 크게 변하지 않는다.
function fsIndexRatio(lm) {
  const total = fsDist(lm[5], lm[6]) + fsDist(lm[6], lm[7]) + fsDist(lm[7], lm[8]);
  return total > 0 ? fsDist(lm[5], lm[8]) / total : 1;
}
const FS_POINT_MIN = 0.85, FS_BEND_MAX = 0.72, FS_AIM_FREEZE = 0.95;     // 0.95보다 덜 펴지면 조준을 고정한다        // 이보다 펴졌으면 조준, 이보다 구부러졌으면 발사
// "point"(검지로 가리킴) / "fist"(검지를 구부림 = 방아쇠, 주먹도 포함) / "other"
function fsClassify(lm) {
  const others = [[10, 12], [14, 16], [18, 20]].filter(([p, t]) => fsCurled(lm, p, t)).length;
  if (others < 2) return "other";                      // 나머지 세 손가락은 접은 채로
  const r = fsIndexRatio(lm);
  if (r > FS_POINT_MIN) return "point";
  if (r < FS_BEND_MAX) return "fist";
  return "other";
}
// 검지 뿌리(5) -> 끝(8) 방향. 오른쪽 0도, 위쪽 90도
function fsAimVector(lm) { return {x: lm[8].x - lm[5].x, y: -(lm[8].y - lm[5].y)}; }
function fsAngleOf(v) { return Math.atan2(v.y, v.x) * 180 / Math.PI; }
function fsClampAngle(a) { return Math.max(5, Math.min(175, a)); }
// ---- 손 좌표 떨림 제거 (One Euro 필터) ----
// 가만히 있을 때는 강하게 부드럽게(떨림 제거), 빨리 움직일 때는 약하게(늦어지지 않게) 걸어 준다.
function fsAlpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
class FsOneEuro {
  constructor(minCutoff, beta, dCutoff) { this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff; this.reset(); }
  reset() { this.x = null; this.dx = 0; this.t = null; }
  filter(v, t) {
    if (this.t === null) { this.x = v; this.dx = 0; this.t = t; return v; }
    const dt = Math.max((t - this.t) / 1000, 0.001);
    const dxRaw = (v - this.x) / dt;
    this.dx += fsAlpha(this.dCutoff, dt) * (dxRaw - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += fsAlpha(cutoff, dt) * (v - this.x);
    this.t = t;
    return this.x;
  }
}
class FsHandFilter {
  constructor() { this.fx = Array.from({length: 21}, () => new FsOneEuro(1.2, 4, 1)); this.fy = Array.from({length: 21}, () => new FsOneEuro(1.2, 4, 1)); }
  reset() { for (const f of this.fx) f.reset(); for (const f of this.fy) f.reset(); }
  apply(lm, t) { return lm.map((p, i) => ({x: this.fx[i].filter(p.x, t), y: this.fy[i].filter(p.y, t), z: p.z})); }
}
// ---- 조준과 발사 판단 (화면과 상관없는 순수 계산이라 따로 시험할 수 있다) ----
const FS_FIRE_RATIO = 0.78;        // 검지가 이만큼 이하로 펴져 있으면 구부린 것으로 본다 (발사)
const FS_FIRE_DROP = 0.16;         // 또는 최근 0.6초 중 가장 펴졌을 때보다 이만큼 이상 줄어들면 발사 (살짝만 구부려도)
const FS_STRAIGHT = 0.97;          // 이 이상이면 "쭉 편 상태": 발사 각도는 이 상태였던 때의 조준을 쓴다
const FS_ARM_MS = 150, FS_FIRE_WINDOW_MS = 800, FS_COOLDOWN_MS = 500, FS_HOLD_MS = 300;
// 조준 방향은 주로 "뿌리->첫마디(5->6)"로 잡는다. 이 방향은 손가락 끝을 구부려도 거의 변하지 않아서, 구부리는 동안 총이 따라 움직이지 않는다.
// 쭉 펴졌을 때만 "뿌리->끝(5->8)"을 25% 섞어서 먼 곳을 더 정확히 겨눈다.
function fsUnit(lm, a, b) { const x = lm[b].x - lm[a].x, y = -(lm[b].y - lm[a].y), n = Math.hypot(x, y) || 1; return {x: x / n, y: y / n}; }
function fsAimDiv(lm) {          // 첫마디 방향과 끝 방향이 얼마나 벌어졌는지(도). 손가락이 구부러지기 시작하면 길이가 변하기 전에 먼저 커진다.
  const a = fsUnit(lm, 5, 6), b = fsUnit(lm, 5, 8);
  return Math.abs(Math.atan2(a.x * b.y - a.y * b.x, a.x * b.x + a.y * b.y)) * 180 / Math.PI;
}
function fsBlendedAim(lm, ratio) {
  const u6 = fsUnit(lm, 5, 6), u8 = fsUnit(lm, 5, 8), w = 0.25 * Math.max(0, Math.min(1, (ratio - 0.85) / 0.15));
  const x = (1 - w) * u6.x + w * u8.x, y = (1 - w) * u6.y + w * u8.y, n = Math.hypot(x, y) || 1;
  return {x: x / n, y: y / n};
}
const FS_DIV_FREEZE = 6, FS_DIV_FIRE = 18;     // 최근 가장 곧았을 때보다 벌어진 각도가 이만큼 커지면: 조준 고정 / 발사
class FsShooter {
  constructor() { this.aim = 90; this.reset(); }
  reset() {
    this.hvec = null; this.history = []; this.lastPointAt = 0; this.pointSince = 0; this.armed = false;
    this.lastFire = -1e9; this.holdUntil = 0; this.lenRef = 0; this.lastRatio = 1; this.lastBending = false;
  }
  // lm: 손 좌표(없으면 null), raw: 이번 프레임의 손 모양, state: 안정화된 손 모양, now: ms, canFire: 지금 발사해도 되는 때인지
  // 반환: {fire: 발사 각도 또는 null, aimChanged: 조준 각도가 바뀌었는지}
  update(lm, raw, state, now, canFire) {
    let fire = null, aimChanged = false;
    if (lm) {
      const ratio = fsIndexRatio(lm), div = fsAimDiv(lm);
      let dMin = div, best = 0;                                             // 최근 0.6초 중 가장 곧았을 때의 값
      for (const h of this.history) if (now - h.t <= 600) { if (h.d < dMin) dMin = h.d; if (h.r > best) best = h.r; }
      const divRise = div - dMin;
      const bending = ratio < FS_AIM_FREEZE || divRise > FS_DIV_FREEZE;
      if (raw === "point") {
        if (now - this.lastPointAt > 400) { this.pointSince = now; this.lenRef = 0; }   // 새로 조준을 시작함
        const len = fsDist(lm[5], lm[8]), dtp = Math.min(Math.max(now - this.lastPointAt, 0), 500);
        this.lenRef = this.lenRef ? Math.max(len, this.lenRef * Math.exp(-0.25 * dtp / 1000)) : len;
        const u = fsBlendedAim(lm, ratio);
        this.hvec = this.hvec ? {x: this.hvec.x * 0.35 + u.x * 0.65, y: this.hvec.y * 0.35 + u.y * 0.65} : u;
        const a = fsClampAngle(fsAngleOf(this.hvec));
        this.history.push({t: now, a, r: ratio, d: div});
        while (this.history.length && now - this.history[0].t > 1500) this.history.shift();
        // 구부리는 징후가 보이면 화면의 총을 고정한다 (쏜 직후 잠깐도 고정)
        const frozen = bending || len < this.lenRef * 0.88 || now < this.holdUntil;
        if (!frozen && a !== this.aim) { this.aim = a; aimChanged = true; }
        this.lastPointAt = now; this.lastRatio = ratio; this.lastBending = bending;
        if (now - this.pointSince >= FS_ARM_MS) this.armed = true;                        // 조준을 잠깐 유지하면 발사 준비
      }
      // 발사: 깊게 구부렸거나, 최근에 가장 펴졌을 때보다 많이 줄었거나, 끝마디 방향이 많이 벌어졌거나, 주먹.
      // 인식이 느려도 놓치지 않게 한 번만 보여도 인정한다.
      const bent = ratio < FS_FIRE_RATIO || (best > 0 && best - ratio > FS_FIRE_DROP) || divRise > FS_DIV_FIRE || state === "fist";
      if (bent) fire = this.tryFire(now, canFire);
    } else if (this.armed && now - this.lastPointAt < 300 && this.lastBending) {
      fire = this.tryFire(now, canFire);        // 구부리는 순간 손을 놓친 경우(구부린 손가락은 인식이 잘 안 된다)
    }
    return {fire, aimChanged};
  }
  tryFire(now, canFire) {
    if (!canFire || !this.armed || now - this.lastPointAt >= FS_FIRE_WINDOW_MS || now - this.lastFire < FS_COOLDOWN_MS) return null;
    // 발사 각도: 구부리기 시작하기 전(가장 곧았던 때)의 조준에서 조금 더 거슬러 올라간 값
    const h = this.history;
    if (!h.length) return null;
    let dMin = Infinity;
    for (const e of h) if (now - e.t <= 800 && e.d < dMin) dMin = e.d;
    let idx = h.length - 1;
    for (let i = h.length - 1; i >= 0; i--) if (h[i].d <= dMin + 3 && h[i].r >= FS_STRAIGHT) { idx = i; break; }
    let pick = h[idx];
    for (let j = idx; j >= 0; j--) if (h[j].t <= h[idx].t - 60) { pick = h[j]; break; }
    this.armed = false; this.lastFire = now; this.holdUntil = now + FS_HOLD_MS;
    this.aim = pick.a; const rad = pick.a * Math.PI / 180; this.hvec = {x: Math.cos(rad), y: Math.sin(rad)};   // 총도 쏜 각도로 맞춘다
    return pick.a;
  }
}
if (typeof module !== "undefined") module.exports = {FsShooter, fsBlendedAim, fsAimDiv, FsHandFilter, FsOneEuro, fsIndexRatio, fsClassify, fsAimVector, fsAngleOf, fsClampAngle};

function setupFingerShoot(ws, role, getName, preparationGuide) {
  const isHost = role === "host";
  const remote = !isHost && window.REMOTE_CONTROLLER_MODE === true;
  // 배경 음악과 발사 효과음 (공통 PartyAudio, Howler 기반). 내 화면에서만 낸다.
  // BGM: NES Shooter Music "Mercury" (SketchyLogic, CC0). 발사음: 512 Sound Effects sfx_wpn_laser7 (SubspaceAudio, CC0).
  const audio = !isHost && typeof PartyAudio === "function" ? PartyAudio("/game-assets/finger_shoot/audio/", {
    bgm: {file: "bgm.mp3", group: "music", volume: .3, loop: true},
    shoot: {file: "shoot.mp3", group: "effects", volume: .5},
  }) : null;
  if (audio) for (const ev of ["touchend", "pointerup", "click"]) document.addEventListener(ev, () => audio.enable(), {capture: true});
  let root = document.getElementById("fs-screen");
  if (!root) {
    root = document.createElement("div");
    root.id = "fs-screen"; root.className = "fs-screen"; root.hidden = true;
    document.body.appendChild(root);
  }
  root.classList.toggle('fs-remote', remote);
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const send = (obj) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj)); };

  root.innerHTML = isHost
    ? '<div class="fs-hud host" hidden></div><div class="fs-grid"></div><div class="fs-count" hidden></div><div class="fs-card" hidden></div>'
    : '<div class="fs-cam"><canvas class="fs-ov"></canvas><div class="fs-status">손을 보여 주세요</div><div class="fs-rank" hidden></div></div>' +
      '<div class="fs-fieldbox"><canvas class="fs-field"></canvas><div class="fs-hud" hidden></div></div>' +
      '<div class="fs-count" hidden></div><div class="fs-card" hidden></div>';
  const hud = root.querySelector(".fs-hud"), countEl = root.querySelector(".fs-count"), card = root.querySelector(".fs-card");
  const grid = root.querySelector(".fs-grid"), camBox = root.querySelector(".fs-cam");
  const statusEl = root.querySelector(".fs-status"), rankEl = root.querySelector(".fs-rank");
  const myCanvas = root.querySelector(".fs-field"), ovCanvas = root.querySelector(".fs-ov");
  let dbgEl = null;
  if (!isHost && /[?&]fsdebug=1/.test(location.search) && camBox) {
    dbgEl = document.createElement("div"); dbgEl.className = "fs-dbg"; camBox.appendChild(dbgEl);
  }
  const BULLET_SPEED = 5;                            // 총알 속도 (화면 가로 길이/초)
  const bullets = [];                                // {name, angle, t, dist, hit}

  let snapAt = 0;                                    // 마지막 상태를 받은 시각 (표적 시간 보간용)
  let names = [], timeLimit = 45, phase = "idle", snap = null, running = false;
  let practice = false, cameraRequest = null;
  let panels = {};                                   // host: 이름 -> {cv, rank, hits}
  const fx = [];                                     // 명중 효과 {x, y, t, color}
  const lastShot = {};                               // 이름 -> {angle, t, hit}
  const colorOf = (n) => FS_COLORS[Math.max(0, names.indexOf(n)) % FS_COLORS.length];

  // ---------- 순위 ----------
  function ranks(hits) {
    const order = names.slice().sort((a, b) => (hits[b] || 0) - (hits[a] || 0));
    const out = {}; let last = null, lastRank = 0;
    order.forEach((n, i) => { const h = hits[n] || 0; if (h !== last) { lastRank = i + 1; last = h; } out[n] = lastRank; });
    return out;
  }

  // ---------- 그리기 ----------
  function sizeCanvas(cv) {
    const r = Math.min(window.devicePixelRatio || 1, isHost ? 1 : 1.5);       // 화면이 너무 세밀하면 느려져서 상한을 둔다
    const w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  // 해골 표적: 어두운 원판 위에 흰 해골을 canvas로 직접 그린다
  function drawSkull(g, cx, cy, r) {
    g.fillStyle = "#2a1f3d"; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.fillStyle = "#f4f1ea";
    g.beginPath(); g.arc(cx, cy - r * 0.1, r * 0.6, 0, 7); g.fill();                       // 머리
    g.fillRect(cx - r * 0.3, cy + r * 0.3, r * 0.6, r * 0.34);                              // 턱
    g.fillStyle = "#2a1f3d";
    g.beginPath(); g.arc(cx - r * 0.24, cy - r * 0.12, r * 0.17, 0, 7); g.fill();            // 눈
    g.beginPath(); g.arc(cx + r * 0.24, cy - r * 0.12, r * 0.17, 0, 7); g.fill();
    g.beginPath(); g.moveTo(cx, cy + r * 0.02); g.lineTo(cx - r * 0.07, cy + r * 0.17); g.lineTo(cx + r * 0.07, cy + r * 0.17); g.fill();   // 코
    g.strokeStyle = "#2a1f3d"; g.lineWidth = Math.max(1, r * 0.05);
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(cx + i * r * 0.18, cy + r * 0.34); g.lineTo(cx + i * r * 0.18, cy + r * 0.62); g.stroke(); }   // 이빨
  }
  function drawField(cv, aimDeg, color, name) {
    sizeCanvas(cv);
    const g = cv.getContext("2d"), W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    const s = Math.min(W, H / FS_FIELD_H), ox = (W - s) / 2, oy = (H - s * FS_FIELD_H) / 2;
    const X = (x) => ox + x * s, Y = (y) => oy + y * s, now = performance.now();
    const bg = g.createLinearGradient(0, Y(0), 0, Y(FS_FIELD_H));
    bg.addColorStop(0, "#1b2433"); bg.addColorStop(1, "#0d1119");
    g.fillStyle = bg; g.fillRect(ox, oy, s, s * FS_FIELD_H);
    g.strokeStyle = "rgba(255,255,255,.12)"; g.lineWidth = Math.max(1, s * 0.004); g.strokeRect(ox, oy, s, s * FS_FIELD_H);

    // 표적
    if (snap) for (const t of snap.targets) {
      if (t.by && t.by.includes(name)) continue;       // 내가 이미 맞힌 표적은 내 화면에서 사라진다
      // 서버 상태는 초당 20번만 오므로, 그 사이의 시간은 여기서 직접 계산해서 링과 나타나는 효과가 부드럽게 움직이게 한다
      const age = t.age + (now - snapAt) / 1000;
      if (age >= t.life) continue;
      const pop = Math.min(1, age / 0.15), r = t.r * s * (0.4 + 0.6 * pop), cx = X(t.x), cy = Y(t.y);
      const left = Math.max(0, 1 - age / t.life);
      g.globalAlpha = Math.min(1, left * 4);
      if (t.kind === "skull") drawSkull(g, cx, cy, r);
      else {
        const rings = t.kind === "gold" ? [[1, "#fff2a8"], [0.72, "#ffc400"], [0.46, "#fff2a8"], [0.2, "#ff9100"]]
                                        : [[1, "#e8e8e8"], [0.72, "#e5484d"], [0.46, "#e8e8e8"], [0.2, "#e5484d"]];
        rings.forEach(([k, c]) => { g.fillStyle = c; g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.fill(); });
        if (t.kind === "gold") { g.strokeStyle = "#fff"; g.lineWidth = Math.max(1, r * 0.08); g.beginPath(); g.arc(cx, cy, r * 1.08, 0, 7); g.stroke(); }
      }
      g.strokeStyle = t.kind === "skull" ? "#b266ff" : "#ffd166"; g.lineWidth = Math.max(2, s * 0.012);
      g.beginPath(); g.arc(cx, cy, r + s * 0.015, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); g.stroke();
      g.globalAlpha = 1;
    }
    const gx = X(0.5), gy = Y(FS_FIELD_H);
    // 총알: 총구에서 발사 방향으로 날아간다
    for (const b of bullets) {
      if (b.name !== name) continue;
      const d = (now - b.t) / 1000 * BULLET_SPEED;
      if (d < 0 || d > b.dist) continue;
      const ba = b.angle * Math.PI / 180, ux = Math.cos(ba), uy = -Math.sin(ba), tail = Math.min(d, 0.12);
      const bx = gx + ux * (d + 0.2) * s, by = gy + uy * (d + 0.2) * s;
      g.strokeStyle = "rgba(255,224,102,.9)"; g.lineWidth = Math.max(3, s * 0.02); g.lineCap = "round";
      g.beginPath(); g.moveTo(bx - ux * tail * s, by - uy * tail * s); g.lineTo(bx, by); g.stroke();
      g.fillStyle = "#fff"; g.beginPath(); g.arc(bx, by, Math.max(3, s * 0.014), 0, 7); g.fill();
    }
    // 총구 불꽃
    const ls = lastShot[name];
    if (ls && now - ls.t < 120 && now >= ls.t) {
      const fa = ls.angle * Math.PI / 180, k = 1 - (now - ls.t) / 120;
      g.fillStyle = "rgba(255,220,100," + k.toFixed(2) + ")";
      g.beginPath(); g.arc(gx + Math.cos(fa) * s * 0.21, gy - Math.sin(fa) * s * 0.21, s * 0.05 * (0.6 + k), 0, 7); g.fill();
    }
    // 조준 점선
    const a = aimDeg * Math.PI / 180;
    g.setLineDash([s * 0.02, s * 0.03]); g.strokeStyle = color; g.globalAlpha = 0.6; g.lineWidth = Math.max(1, s * 0.006);
    g.beginPath(); g.moveTo(gx, gy); g.lineTo(gx + Math.cos(a) * s * 1.6, gy - Math.sin(a) * s * 1.6); g.stroke();
    g.setLineDash([]); g.globalAlpha = 1;
    // 총
    g.save(); g.translate(gx, gy); g.rotate((90 - aimDeg) * Math.PI / 180);
    g.fillStyle = "#cfd6e3"; g.fillRect(-s * 0.018, -s * 0.17, s * 0.036, s * 0.17);
    g.fillStyle = color; g.fillRect(-s * 0.026, -s * 0.2, s * 0.052, s * 0.04);
    g.restore();
    g.fillStyle = "#2b3345"; g.beginPath(); g.arc(gx, gy, s * 0.07, Math.PI, 0); g.fill();
    g.fillStyle = color; g.beginPath(); g.arc(gx, gy, s * 0.03, 0, 7); g.fill();
    // 명중 효과
    for (const e of fx) {
      if (e.name !== name) continue;
      const k = (now - e.t) / 600;
      if (k < 0 || k > 1) continue;
      g.strokeStyle = e.color; g.globalAlpha = 1 - k; g.lineWidth = Math.max(2, s * 0.012);
      g.beginPath(); g.arc(X(e.x), Y(e.y), s * (0.05 + 0.12 * k), 0, 7); g.stroke();
      if (e.text) {                                    // +1, +2, -1 점수가 떠오른다
        g.fillStyle = e.color; g.font = "bold " + Math.round(s * 0.09) + "px sans-serif"; g.textAlign = "center";
        g.fillText(e.text, X(e.x), Y(e.y) - s * (0.06 + 0.1 * k));
      }
      g.globalAlpha = 1;
    }
  }

  // 느린 폰 자동 경량화: 손 인식에 걸리는 시간(ms)이 길면 화면 갱신을 줄이고 인식용 영상을 작게 만든다.
  // 주소 끝에 ?fsdebug=1 을 붙이면 카메라 왼쪽 위에 인식 시간과 단계가 보인다.
  const perf = {ema: 0, level: 0, fps: 0, n: 0, t0: performance.now(), delegate: "CPU", count: 0, trial: false, cpuMs: 0, locked: false, wantGpu: false};
  const DEBUG = /[?&]fsdebug=1/.test(location.search);
  // CPU로 시작해서 느리면(70ms 이상) GPU를 시험해 보고, 더 빠르면 GPU를 쓴다. 결과는 폰에 저장해서 다음 판부터 바로 쓴다.
  const DELEGATE_KEY = "fsDelegate";
  // 준비 단계는 항상 빠른 CPU로 끝낸다. GPU는 초기화에 몇 초 이상 걸릴 수 있어서, 준비가 끝난 뒤 뒤에서 조용히 바꿔 끼운다.
  function startDelegate() {
    const q = (location.search.match(/[?&]fsdelegate=(gpu|cpu)/i) || [])[1];
    if (q) { perf.locked = true; perf.wantGpu = q.toUpperCase() === "GPU"; return "CPU"; }
    let saved = null;
    try { saved = localStorage.getItem(DELEGATE_KEY); } catch (e) {}
    if (saved === "GPU" || saved === "CPU") { perf.locked = true; perf.wantGpu = saved === "GPU"; }
    return "CPU";
  }
  function onSwitched(m) {
    perf.count = 0; perf.ema = 0;
    if (!m.ok) { perf.locked = true; perf.trial = false; try { localStorage.setItem(DELEGATE_KEY, "CPU"); } catch (e) {} return; }
    perf.delegate = m.delegate;
    if (!perf.trial) perf.locked = true;                 // 되돌린 경우: 더 시험하지 않는다
  }
  function maybeTryGpu() {
    if (perf.locked || !hand.worker) return;
    perf.count++;
    if (perf.count < 20) return;
    if (!perf.trial && perf.delegate === "CPU") {
      if (perf.ema < 70) { perf.locked = true; try { localStorage.setItem(DELEGATE_KEY, "CPU"); } catch (e) {} return; }   // 이미 충분히 빠르다
      perf.cpuMs = perf.ema; perf.trial = true;
      hand.worker.postMessage({type: "switch", delegate: "GPU"});
    } else if (perf.trial && perf.delegate === "GPU") {
      perf.trial = false;
      if (perf.ema < perf.cpuMs * 0.8) { perf.locked = true; try { localStorage.setItem(DELEGATE_KEY, "GPU"); } catch (e) {} }
      else { try { localStorage.setItem(DELEGATE_KEY, "CPU"); } catch (e) {} hand.worker.postMessage({type: "switch", delegate: "CPU"}); }
    }
  }
  function updatePerf(ms) {
    perf.ema = perf.ema ? perf.ema * 0.9 + ms * 0.1 : ms;
    maybeTryGpu();
    perf.level = perf.ema > 160 ? 2 : perf.ema > 90 ? 1 : 0;
    perf.n++;
    const t = performance.now();
    if (t - perf.t0 > 1000) { perf.fps = perf.n; perf.n = 0; perf.t0 = t; }
  }
  let lastDraw = 0;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const now = performance.now();
    if (now - lastDraw < (isHost ? 33 : perf.level >= 2 ? 66 : perf.level === 1 ? 45 : perf.ema > 0 && perf.ema < 60 ? 15 : 30)) return;                 // 화면 그리기는 초당 약 30번으로 제한 (손 인식에 CPU를 남긴다)
    lastDraw = now;
    while (fx.length && now - fx[0].t > 700) fx.shift();
    while (bullets.length && now - bullets[0].t > 2000) bullets.shift();
    if (isHost) {
      for (const n of names) {
        const p = panels[n]; if (!p) continue;
        drawField(p.cv, snap && snap.aims[n] !== undefined ? snap.aims[n] : 90, colorOf(n), n);
      }
    } else {
      drawField(myCanvas, hand.aim, colorOf(getName()), getName());
      const sk = hand.skel;                           // 뼈대는 화면을 그릴 때마다 손의 이동 방향으로 조금 앞서 그린다
      if (sk) {
        const age = Math.min(now - sk.t, 250) / 1000, lim = (v) => Math.max(-0.25, Math.min(0.25, v));
        drawHandOverlay(sk.lm, sk.state, lim(sk.vx * age), lim(sk.vy * age));
      }
    }
  }

  function show() { root.hidden = false; if (!running) { running = true; requestAnimationFrame(frame); } }
  function hide() {
    practice = false; root.classList.remove("fs-practice", "fs-practice-shared");
    root.hidden = true; running = false; phase = "idle"; snap = null;
    if (audio) audio.stopAll();
    if (cameraButton) cameraButton.hidden = true;
    stopTracking(); card.hidden = true; countEl.hidden = true; hud.hidden = true;
  }

  // ---------- 상태 처리 ----------
  function buildPanels() {
    grid.innerHTML = ""; panels = {};
    grid.className = "fs-grid n" + names.length;
    names.forEach((n) => {
      const el = document.createElement("div"); el.className = "fs-panel";
      el.innerHTML = '<div class="fs-top"><b class="fs-rankbig">-</b><span class="fs-name"><i style="background:' + colorOf(n) + '"></i>' + esc(n) + '</span><span class="fs-hits">0점</span></div><canvas class="fs-field"></canvas>';
      grid.appendChild(el);
      panels[n] = {cv: el.querySelector("canvas"), rank: el.querySelector(".fs-rankbig"), hits: el.querySelector(".fs-hits")};
    });
  }
  function onCount(d) {
    names = d.names || names; timeLimit = d.time_limit || timeLimit; phase = "count";
    card.hidden = true; if (isHost) buildPanels();
    countEl.hidden = false; countEl.textContent = d.n;
    countEl.style.animation = "none"; void countEl.offsetWidth; countEl.style.animation = "";
    if (audio) audio.play("bgm");
    show();
    if (!isHost && hand.video && hand.video.parentNode !== camBox) { hand.video.classList.add("live"); camBox.prepend(hand.video); }   // 카메라 화면은 인식 속도와 상관없이 부드러운 실시간 영상으로 보여 준다
  }
  function onState(d) {
    if (phase !== "play") { phase = "play"; countEl.hidden = true; }
    snap = d; snapAt = performance.now();
    const now = performance.now(), me = isHost ? null : getName();
    for (const e of d.events || []) {
      lastShot[e.name] = {angle: e.angle, t: now, hit: e.type === "hit"};
      if (audio && e.name === me) audio.play("shoot");   // 내 발사음만
      const hitDist = e.type === "hit" ? Math.max(0, Math.hypot(e.x - 0.5, e.y - FS_FIELD_H) - 0.2) : 1.6;
      bullets.push({name: e.name, angle: e.angle, t: now, dist: hitDist, hit: e.type === "hit"});
      if (e.type === "hit") {
        const v = e.value || 1, bad = v < 0;
        fx.push({x: e.x, y: e.y, t: now + hitDist / BULLET_SPEED * 1000, name: e.name,
                 color: bad ? "#ff3b5c" : e.kind === "gold" ? "#ffd23f" : colorOf(e.name), text: (v > 0 ? "+" : "") + v});
        if (e.name === me && navigator.vibrate) navigator.vibrate(bad ? [80, 40, 80] : 60);
      }
    }
    const rk = d.ranks || ranks(d.hits);
    hud.hidden = false; hud.textContent = "남은 시간 " + Math.ceil(d.left) + "초";
    if (isHost) {
      for (const n of names) { const p = panels[n]; if (!p) continue; p.rank.textContent = rk[n] + "등"; p.hits.textContent = (d.hits[n] || 0) + "점"; }
    } else {
      rankEl.hidden = false; rankEl.textContent = (rk[me] || "-") + "등 · " + (d.hits[me] || 0) + "점";
    }
  }
  function onOver(d) {
    if (audio) audio.fadeOut("bgm", 1200);
    phase = "over"; stopTracking(); hud.hidden = true; countEl.hidden = true;
    const me = isHost ? null : getName();
    const rows = d.ranking.map((n, i) => '<div class="fs-row' + (n === me ? ' me' : '') + '"><b>' + (i + 1) + '등</b><span><i style="background:' + colorOf(n) + '"></i>' +
      esc(n) + (n === me ? ' <small>나</small>' : '') + '</span><span>사격 ' + d.results[n].hits + '점 · 빗나감 ' + (d.results[n].misses || 0) + '</span><strong>' + (d.scores[n] || 0).toLocaleString("ko-KR") + '점</strong></div>').join("");
    card.innerHTML = '<h2>🎯 손가락 사격 결과</h2><p>' + (d.winner ? '우승: <b>' + esc(d.winner) + '</b>' : '아무도 맞히지 못했어요') + '</p>' + rows +
      '<p class="fs-foot">잠시 후 대회 점수를 집계해요 →</p>';
    card.hidden = false;
  }

  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data), d = msg.data || {};
    if (msg.type === "round_start" && d.game_id === "finger_shoot" && d.practice) {
      hide(); practice = true;
      root.classList.add("fs-practice");
      if (isHost || remote) root.classList.add("fs-practice-shared");
      names = d.players || []; if (isHost) buildPanels();
      phase = "play"; show();
      if (!isHost) { cameraButton.hidden = false; warmup(); }
    } else if (msg.type === "practice_end" && practice) {
      practice = false; root.classList.remove("fs-practice", "fs-practice-shared");
      phase = "count"; snap = null; fx.length = 0; bullets.length = 0;
      for (const name of Object.keys(lastShot)) delete lastShot[name];
      cameraButton && (cameraButton.hidden = true);
      if (!isHost && !hand.tracking) ensureCamera();
    } else if (msg.type === "fs_count") onCount(d);
    else if (msg.type === "fs_state") onState(d);
    else if (msg.type === "fs_over") onOver(d);
    else if (["round_start", "round_result", "return_lobby", "match_cancelled", "match_error", "game_cancelled"].includes(msg.type)) {
      hide();
      if (!isHost && msg.type === "round_start" && d.game_id === "finger_shoot") warmup();   // 설명 화면이 떠 있는 동안 손 인식 엔진을 미리 불러온다
    }
  });
  ws.addEventListener("close", () => { stopTracking(); });

  // ---------- 폰: 카메라와 손 인식 ----------
  // 손 인식은 Web Worker(hand_worker.js)에서 돌린다. 화면 그리기와 통신이 인식 때문에 멈추지 않는다.
  // 인식에 보낸 프레임을 따로 찍어 두었다가(snap) 결과가 오면 그 프레임 위에 뼈대를 그린다 -> 항상 위치가 맞는다.
  const hand = {video: null, stream: null, pendingStream: null, epoch: 0, worker: null, ready: null, tracking: false, busy: false, id: 0,
                snap: document.createElement("canvas"), aim: 90, vec: null, shooter: new FsShooter(), filter: new FsHandFilter(), lostN: 0, lenRef: 0, holdUntil: 0, next: null, grabbing: false, inflight: null, pre: null, skel: null, skelPrev: null,
                state: "none", pointSince: 0, lastPointAt: 0, armed: false, cand: null, cnt: 0, lastFire: 0, history: [], lastAimSend: 0, lastVideoTime: -1};
  const LABEL = {none: "손을 보여 주세요 🖐", other: "검지로 가리켜 보세요 ☝️", point: "조준 중", fist: "발사! 🔫"};
  const POINT_MIN_MS = 150, AIM_LOOKBACK_MS = 200, COOLDOWN_MS = 500;

  // 모델과 손 인식 엔진을 미리 불러온다 (카메라 권한이 필요 없으므로 설명 화면에서 미리 시작해 대기 시간을 줄인다)
  function warmup() {
    if (hand.ready) return hand.ready;
    hand.ready = new Promise((resolve, reject) => {
      let w;
      try { w = new Worker(FS_VENDOR.replace("vendor/", "") + "hand_worker.js"); } catch (e) { reject(e); return; }
      hand.worker = w;
      const timer = setTimeout(() => reject(new Error("timeout")), 90000);
      w.onmessage = (e) => {
        const m = e.data;
        if (m.type === "ready") {
          clearTimeout(timer); perf.delegate = m.delegate || "CPU"; resolve();
          if (perf.wantGpu) { perf.wantGpu = false; w.postMessage({type: "switch", delegate: "GPU"}); }      // 저장된 GPU 선택은 준비가 끝난 뒤 뒤에서 적용
        }
        else if (m.type === "error") { clearTimeout(timer); reject(new Error(m.message)); }
        else if (m.type === "result") onDetect(m);
        else if (m.type === "switched") onSwitched(m);
      };
      w.onerror = (e) => { clearTimeout(timer); reject(new Error(e.message || "worker error")); };
      w.postMessage({type: "init", delegate: startDelegate()});
    });
    hand.ready.catch(() => {});
    return hand.ready;
  }

  async function prepareCamera() {
    if (hand.stream && hand.tracking) return {ok: true};
    let stream = null, cancelled = false;
    const epoch = hand.epoch;
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return {ok: false, message: "이 브라우저에서 카메라를 쓸 수 없어요. HTTPS 주소로 접속했는지 확인해 주세요."};
      // 모델 불러오기와 카메라 켜기를 동시에 한다 (느린 폰에서 대기 시간이 절반 가까이 줄어든다)
      const camP = navigator.mediaDevices.getUserMedia({
        video: {facingMode: remote ? "user" : "environment", width: {ideal: 480}, height: {ideal: 360}}, audio: false});
      camP.then((st) => {
        if (cancelled || epoch !== hand.epoch) st.getTracks().forEach(t => t.stop());
        else { stream = st; hand.pendingStream = st; }
      }, () => {});
      await Promise.all([warmup(), camP]);
      if (epoch !== hand.epoch) throw new Error('cancelled');
      hand.pendingStream = null; hand.stream = stream;
      const v = document.createElement("video");
      v.setAttribute("playsinline", ""); v.muted = true; v.srcObject = stream;
      v.className = "fs-video"; document.body.appendChild(v);   // 거의 안 보이게 두고, 영상은 캔버스에 직접 그린다
      hand.video = v;
      if (practice) { v.classList.add("live"); camBox.prepend(v); }
      const timeout = (ms, msg) => new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms));
      await Promise.race([v.play(), timeout(8000, "play")]);
      // 첫 영상 프레임이 실제로 들어오는지 확인한다 (가끔 카메라가 켜졌다고 하고 영상이 안 오는 폰이 있다)
      await Promise.race([new Promise((res) => { const chk = () => (v.readyState >= 2 && v.videoWidth ? res() : setTimeout(chk, 100)); chk(); }), timeout(8000, "noframe")]);
      if (epoch !== hand.epoch) throw new Error('cancelled');
      startTracking();
      return {ok: true};
    } catch (e) {
      cancelled = true;
      if (stream && stream !== hand.stream) stream.getTracks().forEach((t) => t.stop());
      if (epoch === hand.epoch) stopTracking();
      const denied = e && (e.name === "NotAllowedError" || e.name === "SecurityError");
      const noFrame = e && (e.message === "play" || e.message === "noframe");
      return {ok: false, message: denied ? "카메라 권한이 거부됐어요. 설정에서 허용한 뒤 다시 시도해 주세요."
        : noFrame ? "카메라 영상이 나오지 않아요. 다른 앱이 카메라를 쓰고 있지 않은지 확인하고 다시 시도해 주세요."
        : "카메라나 손 인식을 시작하지 못했어요. 다시 시도해 주세요."};
    }
  }
  function ensureCamera() {
    if (!cameraRequest) cameraRequest = prepareCamera().finally(() => { cameraRequest = null; });
    return cameraRequest;
  }
  const cameraButton = isHost ? null : document.createElement("button");
  if (cameraButton) {
    cameraButton.className = "fs-practice-camera";
    cameraButton.textContent = "카메라 켜기"; cameraButton.hidden = true;
    camBox.appendChild(cameraButton);
    cameraButton.addEventListener("click", async () => {
      cameraButton.disabled = true;
      const result = await ensureCamera();
      cameraButton.disabled = false;
      if (result.ok) cameraButton.hidden = true;
      else if (practice) statusEl.textContent = result.message;
    });
  }
  if (!isHost && preparationGuide) preparationGuide.register("finger_shoot", ensureCamera);

  function startTracking() { if (hand.tracking) return; hand.tracking = true; hand.busy = false; requestAnimationFrame(trackLoop); }
  function stopTracking() {
    hand.epoch++;
    if (hand.pendingStream) hand.pendingStream.getTracks().forEach(t => t.stop());
    hand.pendingStream = null;
    hand.tracking = false; hand.busy = false; hand.grabbing = false; clearTimeout(hand.pre);
    if (hand.next) { try { hand.next.bmp.close(); } catch (e) {} hand.next = null; }
    hand.skel = null; hand.skelPrev = null; hand.filter.reset(); hand.lostN = 0; hand.shooter.reset();
    if (hand.stream) hand.stream.getTracks().forEach((t) => t.stop());
    if (hand.video) { hand.video.srcObject = null; hand.video.remove(); }
    if (ovCanvas) ovCanvas.getContext("2d").clearRect(0, 0, ovCanvas.width, ovCanvas.height);
    if (hand.worker) { try { hand.worker.postMessage({type: "close"}); hand.worker.terminate(); } catch (e) {} }
    hand.stream = null; hand.video = null; hand.worker = null; hand.ready = null; hand.vec = null; hand.history = [];
  }

  // 카메라 영상 위에 인식된 손(뼈대와 조준선)을 그려서, 손이 잘 잡히는지 눈으로 확인할 수 있게 한다
  const BONES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
  function drawHandOverlay(lm, state, dx, dy) {
    if (!ovCanvas) return;
    const cw = ovCanvas.clientWidth, ch = ovCanvas.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    if (ovCanvas.width !== Math.round(cw * dpr) || ovCanvas.height !== Math.round(ch * dpr)) { ovCanvas.width = Math.round(cw * dpr); ovCanvas.height = Math.round(ch * dpr); }
    const g = ovCanvas.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cw, ch);
    const vw = hand.snap.width || 480, vh = hand.snap.height || 360;
    const sc = Math.max(cw / vw, ch / vh), ox = (cw - vw * sc) / 2, oy = (ch - vh * sc) / 2;   // 화면을 꽉 채우도록 확대(cover)
    if (!lm) return;
    const P = (p) => [ox + (p.x + dx) * vw * sc, oy + (p.y + dy) * vh * sc];
    const color = state === "point" ? "#3ddc84" : state === "fist" ? "#ff5252" : "#ffd54f";
    g.strokeStyle = color; g.lineWidth = 3; g.lineCap = "round";
    for (const [a, b] of BONES) { const [x1, y1] = P(lm[a]), [x2, y2] = P(lm[b]); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    g.fillStyle = "#fff";
    for (const i of [4, 8, 12, 16, 20]) { const [x, y] = P(lm[i]); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    if (state === "point") {                           // 조준선: 검지 방향으로 길게
      const [x1, y1] = P(lm[5]), [x2, y2] = P(lm[8]);
      g.setLineDash([8, 8]); g.strokeStyle = "#3ddc84"; g.beginPath(); g.moveTo(x2, y2); g.lineTo(x2 + (x2 - x1) * 4, y2 + (y2 - y1) * 4); g.stroke(); g.setLineDash([]);
    }
  }

  // 영상 프레임을 찍어서 Worker에 보낸다. 한 번에 하나만 인식시키되, 다음 프레임은 결과가 올 즈음에 미리 찍어 둔다.
  // (예전에는 결과가 온 뒤에야 찍어서, 인식 시간에 찍는 시간이 매번 더해졌다)
  function grab() {
    const v = hand.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    // 느린 폰은 인식용 영상을 줄여서 보낸다 (모델은 어차피 작은 크기로 줄여서 쓴다)
    const maxW = perf.level >= 2 ? 224 : (perf.level === 0 && perf.ema < 55 ? v.videoWidth : 320),   // 빠른 폰은 원래 해상도로 보내서 더 정확하게
           k = Math.min(1, maxW / v.videoWidth);
    const sw = Math.round(v.videoWidth * k), sh = Math.round(v.videoHeight * k);
    if (hand.snap.width !== sw || hand.snap.height !== sh) { hand.snap.width = sw; hand.snap.height = sh; }
    const ctx = hand.snap.getContext('2d');
    if (remote) { ctx.save(); ctx.translate(sw, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0, sw, sh);
    if (remote) ctx.restore();
    const ts = performance.now(), w = hand.worker;
    hand.lastVideoTime = v.currentTime;
    hand.grabbing = true;
    return createImageBitmap(hand.snap).then((bmp) => { hand.grabbing = false; return {bmp, ts, w}; }, (e) => { hand.grabbing = false; throw e; });
  }
  function sendFrame(f) {
    if (!hand.tracking || f.w !== hand.worker) { f.bmp.close(); return; }
    const id = ++hand.id;
    hand.inflight = {id, ts: f.ts}; hand.busy = true;
    f.w.postMessage({type: "detect", id, ts: f.ts, bitmap: f.bmp}, [f.bmp]);
    clearTimeout(hand.pre);
    hand.pre = setTimeout(prefetch, Math.max(0, (perf.ema || 60) - 40));     // 결과가 오기 약 40ms 전에 다음 프레임을 준비한다
  }
  function prefetch() {
    if (!hand.tracking || !hand.busy || hand.next || hand.grabbing) return;
    const p = grab();
    if (!p) return;
    p.then((f) => {
      if (!hand.tracking) { f.bmp.close(); return; }
      if (hand.busy) hand.next = f; else sendFrame(f);
    }).catch(() => {});
  }
  function trackLoop() {
    if (!hand.tracking || !hand.video) return;
    requestAnimationFrame(trackLoop);
    if (hand.busy || hand.grabbing || hand.video.currentTime === hand.lastVideoTime) return;
    if (hand.next) { const f = hand.next; hand.next = null; sendFrame(f); return; }
    const p = grab();
    if (!p) return;
    p.then(sendFrame).catch(() => {});
  }

  // 손 모양이 프레임마다 깜빡이지 않게: 같은 모양이 몇 번 연속으로 나와야 바뀐 것으로 본다.
  // 조준 중(point)에서 빠져나오는 것은 더 신중하게(4번), 손이 사라지는 것은 3번, 나머지는 2번.
  function stabilize(raw) {
    if (raw === hand.state) { hand.cand = null; hand.cnt = 0; return hand.state; }
    if (raw === hand.cand) hand.cnt++; else { hand.cand = raw; hand.cnt = 1; }
    const need = hand.state === "point" && raw === "other" ? 4 : raw === "none" ? 3 : 2;
    if (hand.cnt >= need) { hand.cand = null; hand.cnt = 0; return raw; }
    return hand.state;
  }

  // Worker가 손 인식 결과를 돌려주면 호출된다
  function onDetect(m) {
    hand.busy = false;
    const fr = hand.inflight;
    updatePerf(m.ms || 0);
    if (DEBUG && dbgEl) dbgEl.textContent = perf.delegate + " " + Math.round(perf.ema) + "ms · " + perf.fps + "fps · 단계 " + perf.level + (perf.trial ? " (시험중)" : "");
    if (!hand.tracking || !fr || m.id !== fr.id) return;
    if (hand.next) { const nf = hand.next; hand.next = null; sendFrame(nf); }   // 미리 찍어 둔 다음 프레임을 바로 보낸다
    const now = performance.now();
    let lm = m.lm;
    if (lm) { lm = hand.filter.apply(lm, (fr && fr.ts) || now); hand.lostN = 0; }      // 좌표 떨림 제거
    else if (++hand.lostN >= 3) hand.filter.reset();                                     // 손을 놓쳤다가 다시 잡으면 필터를 새로 시작한다
    const raw = lm ? fsClassify(lm) : "none";
    const state = stabilize(raw);                       // 화면 표시와 발사 판정에는 안정화된 모양을 쓴다 (프레임당 한 번만 호출)
    const res = hand.shooter.update(lm, raw, state, now, phase === "play");
    hand.aim = hand.shooter.aim;
    if (res.fire !== null) send({type: "fs_shoot", data: {angle: res.fire}});
    if (phase === "play" && (res.aimChanged || res.fire !== null || (remote && lm && state === 'point')) && now - hand.lastAimSend > (remote ? 200 : 100)) { hand.lastAimSend = now; send({type: "fs_aim", data: {angle: hand.aim}}); }
    // 뼈대는 손이 움직이던 방향으로 조금 앞서 그려서(최대 0.25초) 덜 늦어 보이게 한다. 조준 각도에는 예측을 쓰지 않는다.
    if (lm) {
      const cx = (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5, cy = (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5, tcap = (fr && fr.ts) || now;
      let vx = 0, vy = 0;
      const pv = hand.skelPrev;
      if (pv && tcap - pv.t > 20 && tcap - pv.t < 600) {
        const k = 1000 / (tcap - pv.t), o = hand.skel || {vx: 0, vy: 0};
        vx = o.vx * 0.5 + (cx - pv.cx) * k * 0.5; vy = o.vy * 0.5 + (cy - pv.cy) * k * 0.5;
      }
      hand.skelPrev = {cx, cy, t: tcap};
      hand.skel = {lm, state, t: tcap, vx, vy};
    } else { hand.skel = null; hand.skelPrev = null; drawHandOverlay(null, state, 0, 0); }
    const color = state === "point" ? "#3ddc84" : state === "fist" ? "#ff5252" : state === "other" ? "#ffd54f" : "rgba(0,0,0,.55)";
    statusEl.style.background = color; statusEl.style.color = state === "none" ? "#fff" : "#111";
    if (state !== hand.state) { hand.state = state; statusEl.textContent = LABEL[state]; }
  }
}
