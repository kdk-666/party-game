// 검 쓸어베기 3D 장면. three.js(폭탄 친구 게임의 파일 재사용)와 Kenney Graveyard Kit(CC0) 모델을 쓴다.
// 이 파일은 swordparry.js가 import()로 불러온다. 화면 그리기만 하고 점수와 판정은 서버가 한다.
import * as THREE from '/game-assets/bomb_friend/three.module.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

const BASE = '/game-assets/sword_parry/models/';
const PROPS = ['gravestone-cross', 'gravestone-round', 'gravestone-broken', 'gravestone-wide', 'gravestone-decorative', 'cross', 'pine', 'pine-crooked',
  'rocks', 'pumpkin-carved', 'crypt-large', 'fire-basket', 'lightpost-single', 'iron-fence'];
const SP_POSE_GAIN = 1;                                  // swing.js의 칼 자세 배율과 같다 (칼끝 좌표 = 자세 / 배율)
const SWING_TIME = .2, RETURN_TIME = .22;
const ease = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);

function seeded(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export async function createWave(canvas, onProgress) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'});
  let quality = 1;                                                       // 느리면 해상도를 스스로 낮춘다
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x121a33);
  scene.fog = new THREE.Fog(0x121a33, 14, 52);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, .05, 140);
  const CAM = new THREE.Vector3(0, 3.1, 4.2), LOOK = new THREE.Vector3(0, 1.1, -5.5);      // 내 뒤쪽 위에서 앞(적이 오는 쪽)을 내려다본다
  camera.position.copy(CAM); camera.lookAt(LOOK);
  scene.add(camera);
  const hero = new THREE.Group(); scene.add(hero);           // 나(플레이어). 앞(-z)을 본다

  scene.add(new THREE.HemisphereLight(0x9db4ff, 0x2b2236, 1.15));
  const moon = new THREE.DirectionalLight(0xdfe6ff, 1.5); moon.position.set(3, 8, 7); scene.add(moon);
  const warm = []; // 불 바구니 불빛 (바구니의 자식)

  // 달: 카메라에 붙여 하늘 한쪽에 늘 떠 있게 한다
  const moonDisc = new THREE.Mesh(new THREE.CircleGeometry(3, 32), new THREE.MeshBasicMaterial({color: 0xeef2ff, fog: false}));
  moonDisc.position.set(-14, 17, -70); camera.add(moonDisc);

  // 모델 불러오기
  const loader = new GLTFLoader();
  const load = (name) => new Promise((res, rej) => loader.load(BASE + name + '.glb', res, undefined, rej));
  const names = ['character-skeleton', 'character-zombie', 'character-keeper', ...PROPS];
  let done = 0;
  const models = {};
  await Promise.all(names.map((n) => load(n).then((g) => { models[n] = g; if (onProgress) onProgress(++done / names.length); })));

  // 적 모델: 키를 1.85로 맞춘다
  const kinds = {};
  for (const k of ['skeleton', 'zombie']) {
    const g = models['character-' + k];
    const box = new THREE.Box3().setFromObject(g.scene), h = Math.max(.1, box.max.y - box.min.y);
    kinds[k] = {gltf: g, scale: 1.85 / h, lift: -box.min.y * (1.85 / h)};
  }
  const clip = (g, name) => g.animations.find((a) => a.name === name);

  // ---------- 넓은 3D 맵 (서버가 알려 준 길 점들로 곡선을 만들고, 그 둘레에 언덕과 묘지를 만든다) ----------
  let map = null;
  const smooth01 = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  function buildMap(data) {
    if (map) return;
    const rnd = seeded(77);
    const pts = data.path.map((q) => new THREE.Vector3(q[0], q[1], q[2]));
    let curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    const k = data.path_len / curve.getLength();                          // 곡선 길이를 서버의 길 길이에 맞춘다 (서버 s = 길 위 거리)
    curve = new THREE.CatmullRomCurve3(pts.map((q) => q.clone().multiplyScalar(k)), false, 'centripetal');
    curve.arcLengthDivisions = 600; curve.updateArcLengths();
    const L = data.path_len, N = 420, S = [];
    for (let i = 0; i <= N; i++) { const u = i / N, p = curve.getPointAt(u), t = curve.getTangentAt(u); S.push({x: p.x, y: p.y, z: p.z, tx: t.x, tz: t.z}); }
    function nearest(x, z) { let bi = 0, bd = 1e12; for (let i = 0; i < S.length; i++) { const dx = x - S[i].x, dz = z - S[i].z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } } return {i: bi, d: Math.sqrt(bd)}; }
    const noiseH = (x, z) => Math.sin(x * .07) * Math.cos(z * .05) * 2.6 + Math.sin(x * .19 + z * .13) * .7;
    function heightAt(x, z) { const n = nearest(x, z), w = smooth01((n.d - 7) / 24); return S[n.i].y * (1 - w * .35) + noiseH(x, z) * w; }
    // 땅: 길 둘레는 평평하고 멀어질수록 언덕이 진다
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const q of S) { minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x); minZ = Math.min(minZ, q.z); maxZ = Math.max(maxZ, q.z); }
    const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, size = Math.max(maxX - minX, maxZ - minZ) + 150, seg = 96;
    const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx, z = pos.getZ(i) + cz, n = nearest(x, z), w = smooth01((n.d - 3.5) / 8);
      pos.setXYZ(i, x, heightAt(x, z), z);
      c.setRGB(.15 + (1 - w) * .1, .24 - (1 - w) * .05, .17 - (1 - w) * .02);     // 길 근처는 흙빛, 멀수록 이끼 낀 풀빛
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({vertexColors: true})); scene.add(ground);
    // 길: 땅 위에 깔린 띠
    const rv = [], ri = [], W = 3.4, M = 300;
    for (let i = 0; i <= M; i++) { const u = i / M, p = curve.getPointAt(u), t = curve.getTangentAt(u), nx = -t.z, nz = t.x, nl = Math.hypot(nx, nz) || 1;
      for (const sd of [-1, 1]) rv.push(p.x + sd * W * nx / nl, p.y + .06, p.z + sd * W * nz / nl); if (i < M) { const a = i * 2; ri.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rv, 3)); rg.setIndex(ri); rg.computeVertexNormals();
    const road = new THREE.Mesh(rg, new THREE.MeshLambertMaterial({color: 0x57504a, side: THREE.DoubleSide})); scene.add(road);
    // 소품: 길 둘레에 흩뿌린다. 길 위(5.2m 안)는 비워 둔다
    const objs = [], baskets = [];
    function put(name, x, z, scale, rot) {
      const o = models[name].scene.clone(true); o.position.set(x, heightAt(x, z), z); o.scale.setScalar(scale); o.rotation.y = rot; scene.add(o); objs.push(o); return o;
    }
    function scatter(names, count, dmin, dmax, scale) {
      for (let i = 0; i < count; i++) {
        const q = S[Math.floor(rnd() * S.length)], sd = rnd() > .5 ? 1 : -1, off = dmin + rnd() * (dmax - dmin), nl = Math.hypot(q.tz, q.tx) || 1;
        put(names[Math.floor(rnd() * names.length)], q.x + sd * off * (-q.tz) / nl, q.z + sd * off * q.tx / nl, scale * (.85 + rnd() * .3), rnd() * Math.PI * 2);
      }
    }
    scatter(['gravestone-cross', 'gravestone-round', 'gravestone-broken', 'gravestone-wide', 'gravestone-decorative', 'cross'], 60, 5.6, 28, 1.5);
    scatter(['pine', 'pine-crooked'], 36, 9, 50, 2.5);
    scatter(['rocks'], 14, 6, 36, 1.7);
    scatter(['pumpkin-carved'], 8, 4.6, 9, 1.2);
    for (let i = 4; i < S.length - 4; i += 12) {                           // 길 양옆 울타리 (듬성듬성)
      const q = S[i], nl = Math.hypot(q.tz, q.tx) || 1;
      for (const sd of [-1, 1]) if (((i / 12) + (sd > 0 ? 0 : 1)) % 3 !== 0) put('iron-fence', q.x + sd * 5.2 * (-q.tz) / nl, q.z + sd * 5.2 * q.tx / nl, 1.4, Math.atan2(q.tx, q.tz) + Math.PI / 2);
    }
    for (let i = 0; i < 8; i++) {                                         // 불 바구니(앞의 4개만 불빛)와 가로등
      const q = S[Math.floor((i + .5) / 8 * (S.length - 1))], sd = i % 2 ? 1 : -1, nl = Math.hypot(q.tz, q.tx) || 1;
      const o = put('fire-basket', q.x + sd * 4.4 * (-q.tz) / nl, q.z + sd * 4.4 * q.tx / nl, 1.7, 0);
      baskets.push(o);
    }
    for (let i = 0; i < 5; i++) { const q = S[Math.floor((i + .25) / 5 * (S.length - 1))], nl = Math.hypot(q.tz, q.tx) || 1; put('lightpost-single', q.x + 4.6 * (-q.tz) / nl, q.z + 4.6 * q.tx / nl, 1.6, 0); }
    const end = S[S.length - 1];                                          // 길 끝에는 납골당
    put('crypt-large', end.x + end.tx * 9, end.z + end.tz * 9, 5, Math.atan2(-end.tx, -end.tz) + Math.PI);
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xff9a4d, 9, 11, 1.6); scene.add(l); warm.push(l); }       // 불빛은 항상 4개(개수가 바뀌면 멈칫하므로). 내게서 가까운 불 바구니로 옮겨 다닌다
    map = {curve, L, S, heightAt, objs, baskets, ground};
  }
  const _p = new THREE.Vector3(), _t = new THREE.Vector3();
  function pathAt(sDist, outPos, outTan) {                                // 길 위 sDist 지점의 위치와 (수평) 진행 방향
    const u = Math.max(0, Math.min(1, sDist / map.L));
    map.curve.getPointAt(u, outPos); map.curve.getTangentAt(u, outTan); outTan.y = 0; outTan.normalize();
  }

  // 1인칭 칼 (직접 만든 간단한 모양)
  const rig = new THREE.Group();
  hero.add(rig);
  const steel = new THREE.MeshStandardMaterial({color: 0xdfe8f5, metalness: .85, roughness: .22, emissive: 0x4a6a9a});
  const gold = new THREE.MeshStandardMaterial({color: 0xd4a43a, metalness: .7, roughness: .35});
  const leather = new THREE.MeshStandardMaterial({color: 0x4a2b1b, roughness: .8});
  const blade = new THREE.Mesh(new THREE.BoxGeometry(.09, 1.05, .03), steel); blade.position.y = .62; rig.add(blade);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(.0375, .12, 4), steel); tip.position.y = 1.19; tip.rotation.y = Math.PI / 4; tip.scale.z = .3; tip.scale.x = .8; rig.add(tip);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(.2, .03, .045), gold); guard.position.y = .095; rig.add(guard);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .22, 10), leather); grip.position.y = -.04; rig.add(grip);
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(.05, 10, 8), gold); pommel.position.y = -.17; rig.add(pommel);
  const RIG = {x: .8, y: 1.1, z: -.55};
  const TORSO_GAIN = 1.35;                                           // 몸통 기준 손목 좌우 위치(어깨 너비 1) -> 캐릭터 기준 칼 위치(m). 손을 몸 옆에 두는 자세(약 0.6)가 기본 자리(0.8)가 되도록
  rig.position.set(RIG.x, RIG.y, RIG.z); rig.scale.setScalar(1.9);

  // 베는 궤적(빛줄기): 칼끝과 칼 중간이 실제로 지나간 자리를 띠로 이어 그린다. 칼이 빠르게 움직일 때만 보이고 곧 사라진다.
  const TRAIL_N = 16, TRAIL_LIFE = .26, TRAIL_SPEED = 7;
  const trailPts = [];                                                           // {tip, mid, t}
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(TRAIL_N * 2 * 3), trailCol = new Float32Array(TRAIL_N * 2 * 4);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute('color', new THREE.BufferAttribute(trailCol, 4));
  const trailIdx = []; for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; trailIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  trailGeo.setIndex(trailIdx);
  const trail = new THREE.Mesh(trailGeo, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false}));
  trail.frustumCulled = false; trail.renderOrder = 9; scene.add(trail);
  const tmpTip = new THREE.Vector3(), tmpMid = new THREE.Vector3();
  let lastTip = null, bladeSpeed = 0, onHit = null;
  const bladeDir = {h: 0, v: 0}, HIT_SPEED = 6, hitA = new THREE.Vector3(), hitB = new THREE.Vector3(), hitP = new THREE.Vector3();
  // 칼날 판정: 칼이 빠르게 움직이는 동안, 칼날(손잡이~칼끝)이 지나간 자리가 적의 몸(키 약 1.9m, 반지름 0.75m 기둥)과 겹치면 그 적을 벤 것으로 서버에 알린다
  function bladeHits(nowMs) {
    if (!onHit || bladeSpeed < HIT_SPEED || !map) return;
    rig.updateMatrixWorld(true);
    const ids = [];
    if (info && info.boss && bossRoot.visible && !bossDead && nowMs - bossHitAt > 250) {   // 보스는 언제든 벨 수 있다 (휘청거릴 때가 가장 크게 들어간다)
      const p = bossRoot.position;
      for (let i = 0; i <= 8; i++) {
        hitP.set(0, .1 + 1.15 * i / 8, 0); rig.localToWorld(hitP);
        const dx = hitP.x - p.x, dz = hitP.z - p.z;
        if (dx * dx + dz * dz < 1.2 * 1.2 && hitP.y > p.y - .2 && hitP.y < p.y + 3.2) { const n = Math.hypot(bladeDir.h, bladeDir.v) || 1; onHit([info.boss.id], bladeDir.h / n, bladeDir.v / n); return; }
      }
    }
    for (const [id, en] of enemies) {
      if (en.state !== 'walk' || nowMs - en.born < 500 || nowMs - (en.hitAt || 0) < 500) continue;
      const p = en.root.position;
      for (let i = 0; i <= 8 && !ids.includes(id); i++) {
        hitP.set(0, .1 + 1.15 * i / 8, 0); rig.localToWorld(hitP);
        const dx = hitP.x - p.x, dz = hitP.z - p.z;
        if (dx * dx + dz * dz < .75 * .75 && hitP.y > p.y - .2 && hitP.y < p.y + 2.1) ids.push(id);
      }
    }
    if (!ids.length) return;
    for (const id of ids) enemies.get(id).hitAt = nowMs;
    const n = Math.hypot(bladeDir.h, bladeDir.v) || 1;
    onHit(ids, bladeDir.h / n, bladeDir.v / n);
  }
  function updateTrail(nowMs, dt) {
    hero.updateMatrixWorld(true);
    tmpTip.set(0, 1.25, 0); rig.localToWorld(tmpTip); tmpMid.set(0, .35, 0); rig.localToWorld(tmpMid);
    const localTip = hero.worldToLocal(tmpTip.clone());                         // 걸어가며 움직이는 몸 기준으로 칼끝이 움직이는 빠르기를 잰다
    const speed = lastTip && dt > 0 ? localTip.distanceTo(lastTip) / dt : 0;
    if (lastTip && speed > 0) { bladeDir.h = (localTip.x - lastTip.x); bladeDir.v = (localTip.y - lastTip.y); }
    bladeSpeed = speed; lastTip = localTip;
    if (speed > TRAIL_SPEED) trailPts.push({tip: tmpTip.clone(), mid: tmpMid.clone(), t: nowMs});
    while (trailPts.length && (nowMs - trailPts[0].t) / 1000 > TRAIL_LIFE || trailPts.length > TRAIL_N) trailPts.shift();
    const n = trailPts.length;
    trail.visible = n >= 2;
    if (n < 2) return;
    for (let i = 0; i < TRAIL_N; i++) {                                           // 점이 모자라면 가장 오래된 점을 반복해 접힌 면으로 만든다
      const pt = trailPts[Math.max(0, Math.min(n - 1, i - (TRAIL_N - n)))], age = Math.max(0, 1 - (nowMs - pt.t) / 1000 / TRAIL_LIFE), al = i < TRAIL_N - n ? 0 : age * .85;
      trailPos.set([pt.tip.x, pt.tip.y, pt.tip.z, pt.mid.x, pt.mid.y, pt.mid.z], i * 6);
      trailCol.set([.8, .92, 1, al, .55, .75, 1, al * .25], i * 8);
    }
    trailGeo.attributes.position.needsUpdate = true; trailGeo.attributes.color.needsUpdate = true;
  }

  // 파편
  const shards = [], shardGeo = new THREE.BoxGeometry(.07, .07, .07);
  for (let i = 0; i < 60; i++) {
    const m = new THREE.Mesh(shardGeo, new THREE.MeshBasicMaterial({color: 0xeadfc6, transparent: true}));
    m.visible = false; scene.add(m); shards.push({m, v: new THREE.Vector3(), life: 0});
  }
  let shardNext = 0;
  function burst(pos, h, v, f) {
    for (let i = 0; i < 9; i++) {
      const s = shards[shardNext++ % shards.length];
      s.m.position.copy(pos); s.m.position.y += .5 + Math.random() * 1; s.m.visible = true; s.life = .8; s.m.scale.setScalar(1);
      s.m.material.color.setHex(Math.random() < .5 ? 0xeadfc6 : 0x9fd08a);
      const hx = h * (2 + Math.random() * 3) + (Math.random() - .5) * 2, fz = 1.5 - Math.random() * 3;
      s.v.set(f.R.x * hx + f.T.x * fz, 1 + Math.max(0, v) * 3 + Math.random() * 3, f.R.z * hx + f.T.z * fz);
    }
  }

  // 나: 반투명한 캐릭터 (뒷모습). 적이 몸에 가려지지 않게 반투명으로 그린다
  const keeper = models['character-keeper'];
  const kbox = new THREE.Box3().setFromObject(keeper.scene), ks = 1.85 / Math.max(.1, kbox.max.y - kbox.min.y);
  const heroBody = keeper.scene.clone(true);
  heroBody.scale.setScalar(ks); heroBody.position.y = -kbox.min.y * ks; heroBody.rotation.y = Math.PI;     // 모델은 +z를 보니 돌려서 앞(-z)을 보게 한다
  heroBody.traverse((o) => {
    if (!o.isMesh) return;
    o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .5; o.material.depthWrite = false;
  });
  hero.add(heroBody);
  const heroMixer = new THREE.AnimationMixer(heroBody);
  const heroActs = {};
  for (const n of ['walk', 'idle', 'sprint']) { const c = keeper.animations.find((a) => a.name === n); if (c) { heroActs[n] = heroMixer.clipAction(c); heroActs[n].play(); heroActs[n].setEffectiveWeight(n === 'idle' ? 1 : 0); } }
  let heroMoving = false;
  // 보스를 쓰러뜨리면 춤을 춘다: 모델에 춤 동작이 없어서 달리기 동작(팔다리를 크게 흔듦)을 제자리에서 빠르게 돌리고, 몸을 튀기고 흔들고 가끔 한 바퀴 돈다. 꽃가루도 뿌린다.
  const HERO_BASE_Y = heroBody.position.y, HERO_BASE_ROT = heroBody.rotation.y;
  let dancing = false, danceAt = 0, danceConf = 0;
  const CONFETTI = [0xff5c8a, 0xffd23f, 0x4ee0a1, 0x5cc8ff, 0xc77dff];
  function heroDance(nowMs) {
    if (!dancing) { dancing = true; danceAt = nowMs; heroMoving = null; }
    for (const n of ['walk', 'idle']) if (heroActs[n]) heroActs[n].setEffectiveWeight(0);
    if (heroActs.sprint) { heroActs.sprint.setEffectiveWeight(1); heroActs.sprint.timeScale = 1.6; }
    const t = (nowMs - danceAt) / 1000, ph = (t % 5) / 5, k = ph > .6 ? (ph - .6) / .4 : 0;
    const spin = k > 0 ? Math.PI * 2 * (k * k * (3 - 2 * k)) : 0;                         // 5초마다 한 바퀴 돈다
    heroBody.position.y = HERO_BASE_Y + Math.abs(Math.sin(t * 7)) * .3;                  // 통통 튄다
    heroBody.rotation.y = HERO_BASE_ROT + Math.sin(t * 3.5) * .7 + spin;                 // 좌우로 흔든다
    if (nowMs - danceConf > 120) {                                                       // 꽃가루
      danceConf = nowMs;
      for (let i = 0; i < 3; i++) {
        const s = shards[shardNext++ % shards.length];
        s.m.position.set(hero.position.x + (Math.random() - .5) * 1.6, hero.position.y + 2.6, hero.position.z + (Math.random() - .5) * 1.6);
        s.m.material.color.setHex(CONFETTI[(Math.random() * CONFETTI.length) | 0]); s.m.visible = true; s.life = 1.6; s.m.scale.setScalar(2.4);
        s.v.set((Math.random() - .5) * 2.5, 2 + Math.random() * 2.5, (Math.random() - .5) * 2.5);
      }
    }
  }
  function heroDanceEnd() {
    if (!dancing) return; dancing = false; heroMoving = null;
    heroBody.position.y = HERO_BASE_Y; heroBody.rotation.y = HERO_BASE_ROT;
    if (heroActs.sprint) heroActs.sprint.setEffectiveWeight(0);
  }
  let runWant = 0, runCur = 0;                                       // 제자리 달리기 세기(0~1): 화면에서 몸이 빨리 뛰고 시야가 넓어진다
  function heroAnim(moving) {                                        // 걷는 중에는 걷는 동작, 무리와 싸울 때는 선 자세
    if (moving === heroMoving) return; heroMoving = moving;
    if (heroActs.walk) heroActs.walk.setEffectiveWeight(moving ? 1 : 0);
    if (heroActs.idle) heroActs.idle.setEffectiveWeight(moving ? 0 : 1);
  }

  // 적
  const enemies = new Map();   // id -> {...}
  let info = null, t0 = 0;
  const shadowGeo = new THREE.CircleGeometry(.55, 16), shadowMat = new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: .35, depthWrite: false});
  const byId = new Map();                                              // 적 id -> {m(적 정보), enc(무리 번호)}
  const frameCache = {};                                              // 무리 번호 -> {P(만난 자리), T(앞 방향), R(오른쪽)}
  function frameOf(enc) {
    if (frameCache[enc]) return frameCache[enc];
    const P = new THREE.Vector3(), T = new THREE.Vector3();
    pathAt(info.encounters[enc].s, P, T);
    return (frameCache[enc] = {P, T, R: new THREE.Vector3(-T.z, 0, T.x)});
  }
  // 약점 방향 화살표: 적 머리 위에 떠서 "이 방향으로 베라"고 알려 준다 (화면 기준 위/아래/왼/오른쪽)
  const arrowTex = {};
  function arrowTexture(dir, armed) {                                   // armed: 칼이 닿는 거리 안이면 화살표 안에 칼 모양을 넣는다
    const key = dir + (armed ? '+' : '');
    if (arrowTex[key]) return arrowTex[key];
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.translate(64, 64); g.rotate({right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2}[dir] || 0);
    g.beginPath(); g.moveTo(-46, -15); g.lineTo(6, -15); g.lineTo(6, -38); g.lineTo(50, 0); g.lineTo(6, 38); g.lineTo(6, 15); g.lineTo(-46, 15); g.closePath();
    g.lineWidth = 9; g.strokeStyle = 'rgba(0,0,0,.85)'; g.lineJoin = 'round'; g.stroke(); g.fillStyle = '#fff'; g.fill();
    if (armed) {                                                          // 칼 모양: 칼날, 손잡이 가드, 손잡이 (비스듬히)
      g.setTransform(1, 0, 0, 1, 64, 64); g.rotate(Math.PI / 4); g.fillStyle = '#1b2430'; g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, -34); g.lineTo(7, -22); g.lineTo(7, 10); g.lineTo(-7, 10); g.lineTo(-7, -22); g.closePath(); g.fill(); g.stroke();
      g.fillRect(-17, 10, 34, 7); g.strokeRect(-17, 10, 34, 7); g.fillRect(-4, 17, 8, 15); g.strokeRect(-4, 17, 8, 15);
    }
    return arrowTex[key] = new THREE.CanvasTexture(c);
  }
  function spawn(m, encIdx) {
    const k = kinds[m.kind] || kinds.skeleton;
    const root = new THREE.Group(), body = k.gltf.scene.clone(true);
    body.scale.setScalar(k.scale); body.position.y = k.lift; root.add(body);
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = .02; root.add(sh);
    let arrow = null;
    if (m.weak) {
      arrow = new THREE.Sprite(new THREE.SpriteMaterial({map: arrowTexture(m.weak), color: 0xffd24d, transparent: true, depthTest: false}));
      arrow.scale.set(1.15, 1.15, 1); arrow.position.y = 2.7; arrow.renderOrder = 20; root.add(arrow);
    }
    scene.add(root);
    const mixer = new THREE.AnimationMixer(body), acts = {};
    for (const n of ['walk', 'die', 'attack-melee-right']) { const c = clip(k.gltf, n); if (c) acts[n] = mixer.clipAction(c); }
    if (acts.walk) { acts.walk.timeScale = Math.max(.6, m.speed / 1.8); acts.walk.time = Math.random() * 1.5; acts.walk.play(); }
    const en = {m, encIdx, root, body, mixer, acts, arrow, state: 'walk', at: 0, born: performance.now(), vel: new THREE.Vector3(), base: new THREE.Vector3(), dy: 0};
    enemies.set(m.id, en); return en;
  }
  function ensure(id) {
    let en = enemies.get(id); if (en) return en;
    const r = byId.get(id); return r ? spawn(r.m, r.enc) : null;
  }
  function kill(id, h, v) {
    const en = ensure(id); if (!en || en.state !== 'walk') return;
    en.state = 'dying'; en.at = performance.now(); if (en.arrow) en.arrow.visible = false;
    if (en.acts.walk) en.acts.walk.stop();
    if (en.acts.die) { en.acts.die.setLoop(THREE.LoopOnce, 1); en.acts.die.clampWhenFinished = true; en.acts.die.reset().play(); }
    const f = frameOf(en.encIdx);                                      // 베어낸 방향으로 날아간다 (무리 기준 오른쪽/앞)
    en.vel.copy(f.R).multiplyScalar(h * 4.5).addScaledVector(f.T, 1.5 + Math.abs(v) * 2); en.vy = Math.max(0, v) * 3;
    burst(en.root.position, h, v, f);
  }
  function hurt(id) {
    const en = ensure(id); if (!en || en.state !== 'walk') return;
    en.state = 'attack'; en.at = performance.now(); if (en.arrow) en.arrow.visible = false;
    if (en.acts.walk) en.acts.walk.stop();
    if (en.acts['attack-melee-right']) en.acts['attack-melee-right'].reset().play();
    shake = {at: performance.now(), mag: .09, dur: .35};
  }

  // 칼 움직임
  let pose = {lat: 0, fwd: 0, up: 1}, cur = {lat: 0, fwd: 0, up: 1}, sw = null, shake = null, handTarget = {x: 0, y: 0, ax: null}, hand = {x: 0, y: 0, hx: null}, side = 1, sideCur = 1;
  function swing(h, v) {                                          // (h, v): 휘두른 방향. h는 오른쪽이 +, v는 위쪽이 +
    const n = Math.hypot(h, v) || 1;
    sw = {h: h / n, v: v / n, at: performance.now()};
  }
  const UPV = new THREE.Vector3(0, 1, 0), tipV = new THREE.Vector3(), qTip = new THREE.Quaternion();
  function applySword(now, dt) {
    const k = Math.min(1, dt * 28);
    cur.lat += (pose.lat - cur.lat) * k; cur.fwd += (pose.fwd - cur.fwd) * k; cur.up += (pose.up - cur.up) * k;
    hand.x += (handTarget.x - hand.x) * Math.min(1, dt * 14); hand.y += (handTarget.y - hand.y) * Math.min(1, dt * 14);
    sideCur += (side - sideCur) * Math.min(1, dt * 8);                           // 왼손이면 칼이 몸 왼쪽에 선다
    // 좌우는 몸통 기준: 내 손목이 몸통(어깨 중심)에서 떨어진 만큼 칼이 캐릭터 중심에서 떨어진다. 손이 몸통 가운데면 칼은 캐릭터 정면, 몸통 왼쪽이면 캐릭터 왼쪽이다.
    // 웹캠이 없거나 손목을 놓치면 기본 자리(RIG.x, 쥔 손 쪽)로 천천히 돌아온다.
    const wantHX = handTarget.ax === null || handTarget.ax === undefined ? RIG.x * sideCur : Math.max(-1.9, Math.min(2.0, handTarget.ax * TORSO_GAIN));
    hand.hx = hand.hx === null ? wantHX : hand.hx + (wantHX - hand.hx) * Math.min(1, dt * 10);
    const HX = hand.hx, HY = RIG.y + hand.y * .6;                    // 웹캠이 알려 준 손목 위치만큼 칼자루를 옮긴다
    // 칼 방향 = 폰 칼끝 방향 그대로 (친구 연습장 방식). 칼끝 x=오른쪽, y=위, z=앞(화면 안쪽). 휘두르는 움직임도 이 방향 변화로 그대로 보인다.
    const tx = cur.lat / SP_POSE_GAIN, tz = cur.fwd / SP_POSE_GAIN, ty = cur.up;                    // 칼끝이 위(+)인지 바닥(-)인지도 그대로
    tipV.set(tx, ty, -tz).normalize();
    qTip.setFromUnitVectors(UPV, tipV);
    rig.quaternion.copy(qTip); rig.position.set(HX, HY, RIG.z);
    if (sw && (now - sw.at) / 1000 > SWING_TIME + RETURN_TIME) sw = null;
  }


  // ---------- 보스: 검을 든 큰 해골 기사. 서버가 알려 준 단계(idle/wind/stagger/recover)대로 움직인다 ----------
  const bossRoot = new THREE.Group(), bossBody = new THREE.Group(); bossRoot.add(bossBody); bossRoot.visible = false; scene.add(bossRoot);
  const bossSkel = kinds.skeleton.gltf.scene.clone(true), bossK = kinds.skeleton.scale * 1.8;
  bossSkel.scale.setScalar(bossK); bossSkel.position.y = kinds.skeleton.lift * 1.8;
  const bossMats = [];
  bossSkel.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.emissive = new THREE.Color(0x000000); bossMats.push(o.material); o.material.color.multiplyScalar(.6); } });
  bossBody.add(bossSkel);
  // 투구와 장식: 잡몹 해골과 한눈에 구분되도록 어두운 강철 투구, 뿔, 붉은 깃털, 어깨 갑옷을 씌운다
  const hb = new THREE.Box3().setFromObject(bossSkel), headTop = hb.max.y;      // 해골 키에서 머리 위치를 구해 투구를 씌운다
  const helm = new THREE.Group(); helm.position.set(0, headTop - .78, .05); helm.scale.set(1.55, 1.45, 1.55); bossBody.add(helm);
  const helmMat = new THREE.MeshStandardMaterial({color: 0x2b303a, metalness: .85, roughness: .35, emissive: 0x110000});
  const hDome = new THREE.Mesh(new THREE.SphereGeometry(.74, 22, 14, 0, Math.PI * 2, 0, Math.PI * .6), helmMat); hDome.position.y = .02; helm.add(hDome);
  const hBrim = new THREE.Mesh(new THREE.CylinderGeometry(.77, .77, .1, 22), helmMat); hBrim.position.y = -.02; helm.add(hBrim);
  const hVisor = new THREE.Mesh(new THREE.BoxGeometry(.7, .09, .06), new THREE.MeshBasicMaterial({color: 0xff2a1a})); hVisor.position.set(0, .06, .72); helm.add(hVisor);   // 눈 틈에서 붉은 빛
  for (const sd of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(.15, .95, 10), new THREE.MeshStandardMaterial({color: 0xe8dcc0, roughness: .6})); horn.position.set(sd * .62, .5, 0); horn.rotation.z = -sd * .75; helm.add(horn);
    const pad = new THREE.Mesh(new THREE.SphereGeometry(.45, 14, 10), helmMat); pad.position.set(sd * 1.05, -.95, 0); pad.scale.set(1.1, .8, 1); helm.add(pad);
  }
  const plume = new THREE.Mesh(new THREE.BoxGeometry(.1, .5, .75), new THREE.MeshStandardMaterial({color: 0xb01212, roughness: .7})); plume.position.set(0, .85, -.12); helm.add(plume);
  const bossMixer = new THREE.AnimationMixer(bossSkel), bossIdle = clip(kinds.skeleton.gltf, 'idle'), bossDie = clip(kinds.skeleton.gltf, 'die');
  if (bossIdle) bossMixer.clipAction(bossIdle).play();
  const bossSwordPivot = new THREE.Group(); bossBody.add(bossSwordPivot);
  const bossSteel = new THREE.MeshStandardMaterial({color: 0xb9c4d6, metalness: .8, roughness: .3, emissive: 0x330000});
  const bsBlade = new THREE.Mesh(new THREE.BoxGeometry(.22, 3.1, .07), bossSteel); bsBlade.position.y = 1.7; bossSwordPivot.add(bsBlade);
  const bsGuard = new THREE.Mesh(new THREE.BoxGeometry(.7, .1, .14), gold); bsGuard.position.y = .12; bossSwordPivot.add(bsGuard);
  const bsGrip = new THREE.Mesh(new THREE.CylinderGeometry(.06, .06, .5, 8), leather); bsGrip.position.y = -.15; bossSwordPivot.add(bsGrip);
  const bossHint = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.8, 40), new THREE.MeshBasicMaterial({color: 0xff3030, transparent: true, opacity: .0, side: THREE.DoubleSide, depthWrite: false}));
  bossHint.rotation.x = -Math.PI / 2; bossHint.position.y = .08; bossRoot.add(bossHint);
  const BOSS_IDLE_POSE = [0.9, 1.5, .4, -.25, .35];                      // 칼의 자리/기울기: [x, y, z, 기울기z, 기울기x]
  // 공격이 오는 방향(도, 0 = 오른쪽, 90 = 위, 180 = 왼쪽, 270 = 아래)에 맞춰 칼을 그쪽으로 치켜든다
  function windPose(a) { const r = a * Math.PI / 180, sx = Math.cos(r), sy = Math.sin(r); return [sx * 1.7, 2.0 + sy * 1.0, .5, -sx * 1.25, -.25 * sy - .1]; }
  function strikePose(a) { const r = a * Math.PI / 180, sx = Math.cos(r), sy = Math.sin(r); return [-sx * 1.6, 1.6 - sy * .8, 1.3, sx * 1.2, .6 + .8 * Math.max(0, sy)]; }
  let bossSrv = null, bossT0 = 0, bossAt = null, bossFlash = 0, bossDead = false, bossDeadAt = 0, bossStrikeAt = 0, bossStrikeDir = null, bossHitAt = 0;
  const bossBase = new THREE.Vector3();
  function lerpPose(a, b, k) { return a.map((v, i) => v + (b[i] - v) * k); }
  function setSwordPose(p) { bossSwordPivot.position.set(p[0], p[1], p[2]); bossSwordPivot.rotation.set(p[4], 0, p[3]); }
  function bossSet(b, windTime) {                                        // 서버가 알려 준 보스 상태. 단계가 바뀌면 그 단계의 시작 시각을 맞춘다
    if (!b) return;
    const key = b.phase + ':' + b.ang;
    if (!bossSrv || bossSrv.key !== key) {
      const was = bossSrv && bossSrv.phase;
      if (was === 'wind' && b.phase === 'recover') { bossStrikeAt = performance.now(); bossStrikeDir = bossSrv.ang; }
      bossSrv = {key, phase: b.phase, ang: b.ang, hp: b.hp, at: performance.now() - b.since * 1000};
    }
  }
  function updateBoss(nowMs, dt) {
    if (!info || !info.boss || !map) { bossRoot.visible = false; return; }
    if (!bossRoot.visible) {
      bossRoot.visible = true; pathAt(info.boss.s, bossP, bossT);
      bossBase.set(bossP.x + bossT.x * info.boss.dist, 0, bossP.z + bossT.z * info.boss.dist);
      bossRoot.position.set(bossBase.x, map.heightAt(bossBase.x, bossBase.z), bossBase.z);
      bossRoot.rotation.y = Math.atan2(-bossT.x, -bossT.z);
    }
    bossMixer.update(dt);
    const ph = bossSrv ? bossSrv.phase : 'idle', el = bossSrv ? (nowMs - bossSrv.at) / 1000 : 0;
    let pose = BOSS_IDLE_POSE, tilt = 0, glow = 0, hint = 0;
    if (bossDead) {
      const k = Math.min(1, (nowMs - bossDeadAt) / 900); bossBody.rotation.x = -1.45 * k; bossBody.position.y = -.5 * k; setSwordPose(BOSS_IDLE_POSE); bossSteel.emissive.setHex(0); return;
    }
    if (ph === 'wind' && bossSrv.ang !== null && bossSrv.ang !== undefined) {                                  // 칼을 치켜들어 어느 쪽에서 오는지 보여 준다. 시간이 갈수록 붉게 달아오른다
      const wind = Math.max(.9, el + .0), k = Math.min(1, el / .35);
      pose = lerpPose(BOSS_IDLE_POSE, windPose(bossSrv.ang), k); glow = Math.min(1, el / 1.2); hint = .35 + .35 * Math.sin(nowMs / 90);
    } else if (ph === 'stagger') {                                       // 막혀서 휘청: 뒤로 젖히고 흔들리며 칼이 처진다
      pose = [.5, .7, .2, -.5, .9]; tilt = -.32 + Math.sin(nowMs / 70) * .05; glow = 0;
    }
    if (bossStrikeDir !== null && nowMs - bossStrikeAt < 350) {                   // 못 막았을 때: 칼이 내게 휘둘러진다
      const k = Math.min(1, (nowMs - bossStrikeAt) / 140);
      pose = lerpPose(windPose(bossStrikeDir), strikePose(bossStrikeDir), k);
    } else if (ph !== 'wind') bossStrikeDir = null;
    setSwordPose(pose);
    bossBody.rotation.x += (tilt - bossBody.rotation.x) * Math.min(1, dt * 10);
    bossBody.position.y = ph === 'stagger' ? Math.sin(nowMs / 60) * .04 : 0;
    const fl = nowMs - bossHitAt < 160 ? 1 : 0;                          // 맞은 순간 하얗게 번쩍
    for (const m of bossMats) m.emissive.setRGB(glow * .9 + fl, glow * .1 + fl, glow * .05 + fl);
    bossSteel.emissive.setRGB(.2 + glow * .9, .0, .0);
    bossHint.material.opacity = hint;
    bossRoot.rotation.y = Math.atan2(heroP.x - bossRoot.position.x, heroP.z - bossRoot.position.z);
  }
  const bossP = new THREE.Vector3(), bossT = new THREE.Vector3();

  // ---------- 보스가 던지는 뼈: 걷는 동안 위에서 날아와 내게 떨어진다 (위로 막아야 한다) ----------
  const boneMesh = new THREE.Group();
  { const bm = new THREE.MeshStandardMaterial({color: 0xf2ead2, roughness: .6, emissive: 0x2a1a10});
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.11, .11, 1.3, 10), bm); shaft.rotation.z = Math.PI / 2; boneMesh.add(shaft);
    for (const sx of [-.66, .66]) for (const sz of [-.1, .1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(.17, 10, 8), bm); k.position.set(sx, 0, sz); boneMesh.add(k); } }
  boneMesh.visible = false; scene.add(boneMesh);
  let boneAt = 0, boneWind = 0, boneOn = false;
  const boneFrom = new THREE.Vector3(), boneTo = new THREE.Vector3();
  function updateBone(nowMs, dt) {
    if (!boneOn) return;
    const k = (nowMs - boneAt) / 1000 / boneWind;
    if (k >= 1.05) { boneOn = false; boneMesh.visible = false; return; }
    const e = Math.min(1, k);
    boneTo.copy(hero.position); boneTo.y += 1.7;                                  // 캐릭터는 걸어가는 중이라 목표를 매 프레임 따라간다 (안 그러면 던질 때 자리로 날아가 캐릭터 뒤로 지나친다)
    boneMesh.position.lerpVectors(boneFrom, boneTo, e * e * .55 + e * .45);       // 점점 빨라지며 날아온다
    boneMesh.position.y += Math.sin(Math.PI * e) * 3.2;                          // 위로 솟았다 떨어지는 포물선
    boneMesh.rotation.z += dt * 11; boneMesh.rotation.y += dt * 4;
    boneMesh.visible = true;
  }
  function throwBone(wind) {
    boneOn = true; boneAt = performance.now(); boneWind = wind || 2;
    boneTo.copy(hero.position); boneTo.y += 1.7;
    boneFrom.copy(hero.position).addScaledVector(fwdV, 14); boneFrom.y += 6.5;      // 앞쪽 높은 하늘에서 포물선으로 날아와 내 머리 위로 떨어진다
  }
  function boneEnd(blocked) {
    if (!boneOn) return; boneOn = false; boneMesh.visible = false;
    if (blocked) burst(boneMesh.position, 0, 1, {R: new THREE.Vector3(-fwdV.z, 0, fwdV.x), T: fwdV});
  }

  // ---------- 진행 상태 (서버가 알려 준 값을 부드럽게 따라간다) ----------
  let srv = {s: 0, mode: 'walk', enc: 0, fs: null, at: 0}, sCur = 0, yaw = 0, yawInit = false, aimCur = 0, aimTarget = 0, viewYaw = 0;   // aim: 싸울 때 가장 가까운 적 쪽으로 몸을 돌린 정도(라디안)
  const ePos = new THREE.Vector3(), eTan = new THREE.Vector3();
  const heroP = new THREE.Vector3(), heroT = new THREE.Vector3(0, 0, -1), fwdV = new THREE.Vector3(), tmpV = new THREE.Vector3();
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), CAM_BACK = 4.2, CAM_UP = 3.1, LOOK_AHEAD = 5.5;
  let camInit = false, lightTick = 0, frameEma = .016, lastQ = 0, lastW = 0, lastH = 0;
  const resizeNow = () => { if (lastW) renderer.setSize(lastW, lastH, false); };

  function render(nowMs) {
    const t = info ? (nowMs - t0) / 1000 : 0, dt = Math.min(.05, (nowMs - (render.last || nowMs)) / 1000); render.last = nowMs;
    if (map && info) {
      // 걷는 중에는 걷는 만큼 앞으로, 서버가 알려 준 위치와는 조금씩 맞춘다 (서버 응답을 기다리지 않아도 끊기지 않게)
      const walking = srv.mode === 'walk', spd = srv.spd || info.walk_speed;           // 서버가 알려 준 지금 속도 (달리면 빨라진다)
      const srvS = srv.s + (walking ? spd * (nowMs - srv.at) / 1000 : 0);
      if (walking) sCur += spd * dt;
      if (Math.abs(srvS - sCur) > 8) sCur = srvS;                                        // 크게 어긋나면(처음 시작 등) 바로 맞춘다
      sCur += (srvS - sCur) * Math.min(1, dt * (walking ? 3 : 8));
      if (srv.mode !== 'walk' && Math.abs(sCur - srv.s) < .02) sCur = srv.s;
      sCur = Math.max(0, Math.min(map.L, sCur));
      pathAt(sCur, heroP, heroT);
      const target = Math.atan2(-heroT.x, -heroT.z);
      if (!yawInit) { yaw = target; yawInit = true; } else { let d = target - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * Math.min(1, dt * 6); }
      aimCur += (aimTarget - aimCur) * Math.min(1, dt * 5);
      viewYaw = yaw + aimCur;                                                           // 싸울 때는 가장 가까운 적을 정면으로 바라본다 (옆줄의 적도 칼이 닿게)
      hero.position.copy(heroP); hero.rotation.y = viewYaw;
      const stepping = walking || Math.abs(srv.s - sCur) > .05;                          // 걷거나, 싸우다 적 쪽으로 다가가는 중
      const srvRun = srv.spd > 0 && info.walk_speed ? Math.max(0, Math.min(1, (srv.spd - info.walk_speed) / (info.run_bonus || 2.8))) : 0;
      runCur += (Math.max(runWant, srvRun) - runCur) * Math.min(1, dt * 6);
      if (bossDead && nowMs - bossDeadAt > 900) heroDance(nowMs);                          // 보스가 쓰러진 뒤 춤
      else {
        heroDanceEnd();
        heroAnim(stepping);
        if (heroActs.walk) heroActs.walk.timeScale = 1 + 1.4 * runCur;                    // 달릴수록 다리가 빨리 움직인다
      }
      for (const o of map.objs) o.visible = o.position.distanceToSquared(heroP) < 56 * 56;            // 안개 너머 소품은 그리지 않는다
      // 무리의 적: 무리를 만난 시각(fs)부터 나타나 다가온다
      if (srv.fs !== null && (srv.mode === 'fight' || srv.mode === 'clear') && info.encounters[srv.enc]) {
        const tf = t - srv.fs;
        for (const m of info.encounters[srv.enc].mobs) if (tf >= m.delay - .05 && !enemies.has(m.id) && !spawned.has(m.id)) { spawned.add(m.id); spawn(m, srv.enc); }
      }
      let nearD = 1e9, nearYaw = 0;
      for (const [id, en] of enemies) {
        en.mixer.update(dt);
        const f = frameOf(en.encIdx);
        if (en.state === 'walk') {
          const tf = t - (srv.enc === en.encIdx && srv.fs !== null ? srv.fs : t);
          let d = Math.max(info.hit_z || 1.2, en.m.d0 - en.m.speed * Math.max(0, tf - en.m.delay));
          if (srv.enc === en.encIdx && srv.mode === 'fight') { const adv = Math.max(0, sCur - info.encounters[srv.enc].s), hz = info.hit_z || 1.2; if (d - adv < hz) d = adv + hz; }    // 달려서 앞으로 나아가면 적은 내 앞 0.9m를 지키며 뒤로 물러난다 (몸을 뚫지 않게)
          pathAt(info.encounters[en.encIdx].s + d, ePos, eTan);                          // 적은 무리를 만난 자리에서 길을 따라 d만큼 앞에 선다 (직선이 아니라 길의 곡선을 따라, 길이 휘어도 길 위에 있다)
          en.base.set(ePos.x - eTan.z * en.m.x, 0, ePos.z + eTan.x * en.m.x);
          if (en.arrow) {
            const inRange = Math.hypot(en.base.x - heroP.x, en.base.z - heroP.z) <= (info.reach || 3.2) + .5;       // 칼이 닿는 거리 안인가
            if (en.armed !== inRange) { en.armed = inRange; en.arrow.material.map = arrowTexture(en.m.weak, inRange); en.arrow.material.color.setHex(inRange ? 0x7dffb0 : 0xffd24d); }
          }
          if (en.arrow) { en.arrow.position.y = 2.7 + Math.sin(nowMs / 220 + en.m.id) * .06; if (en.winding) { en.arrow.material.color.setHex(0xff4040); const k = 1.25 + .2 * Math.sin(nowMs / 60); en.arrow.scale.set(k, k, 1); } }   // 공격 준비에 들어가면 화살표가 붉게 깜빡인다
          if (!en.winding && d <= (info.hit_z || 1.2) + .01) {                    // 내 앞에 멈춰 서서 공격 동작을 시작한다 (이때 베면 맞지 않는다)
            en.winding = true; if (en.acts.walk) en.acts.walk.stop(); if (en.acts['attack-melee-right']) en.acts['attack-melee-right'].reset().play();
          }
          if (srv.mode === 'fight' && nowMs - en.born > 300) {                   // 가장 가까운 살아 있는 적의 방향을 잰다
            const ex = en.base.x - heroP.x, ez = en.base.z - heroP.z, dd = Math.hypot(ex, ez);
            if (dd < nearD && dd > .8) { nearD = dd; nearYaw = Math.atan2(-ex, -ez); }
          }
          const rise = Math.min(1, (nowMs - en.born) / 700);                     // 땅에서 솟아오르며 나타난다
          en.root.position.set(en.base.x, map.heightAt(en.base.x, en.base.z) - (1 - rise) * 1.9, en.base.z);
          en.root.rotation.y = Math.atan2(heroP.x - en.base.x, heroP.z - en.base.z);            // 나를 향해 선다
          if (srv.enc !== en.encIdx && srv.mode === 'walk') { scene.remove(en.root); enemies.delete(id); }   // 무리가 끝났는데 남은 적은 물러난다
        } else if (en.state === 'dying') {
          const el = (nowMs - en.at) / 1000;
          en.base.addScaledVector(en.vel, dt); en.vel.multiplyScalar(Math.pow(.02, dt));
          en.vy = (en.vy || 0) - 9 * dt; en.dy = Math.max(0, en.dy + en.vy * dt);
          en.root.position.set(en.base.x, map.heightAt(en.base.x, en.base.z) + en.dy - (el > .7 ? (el - .7) * 1.2 : 0), en.base.z);
          if (el > 1.3) { scene.remove(en.root); enemies.delete(id); }
        } else if (en.state === 'attack') {
          if ((nowMs - en.at) / 1000 > .45) { scene.remove(en.root); enemies.delete(id); }
        }
      }
      if (nearD < 1e8 && srv.mode === 'fight') { let a = nearYaw - yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); aimTarget = Math.max(-.95, Math.min(.95, a)); }   // 최대 약 55도까지 돈다
      else aimTarget = 0;                                                               // 걸을 때는 길을 따라 정면
    }
    for (const s of shards) {
      if (!s.m.visible) continue;
      s.life -= dt; s.v.y -= 9 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += 6 * dt; s.m.material.opacity = Math.max(0, s.life / .8);
      if (s.life <= 0) s.m.visible = false;
    }
    if (map && info) {
      lightTick -= dt;
      if (lightTick <= 0) { lightTick = .4; const near = map.baskets.map((o) => [o.position.distanceToSquared(heroP), o]).sort((a, b) => a[0] - b[0]); warm.forEach((l, i) => { const o = near[i] && near[i][1]; if (o) l.position.set(o.position.x, o.position.y + 1.4, o.position.z); }); }
    }
    for (const l of warm) l.intensity = 8 + Math.sin(nowMs / 120 + l.position.x) * 1.5;
    applySword(nowMs, dt); updateBoss(nowMs, dt); updateBone(nowMs, dt); updateTrail(nowMs, dt); bladeHits(nowMs);
    // 카메라: 내 뒤쪽 위에서 길 앞쪽을 바라본다 (방향은 부드럽게 따라 돈다)
    fwdV.set(-Math.sin(viewYaw), 0, -Math.cos(viewYaw));
    camPos.copy(hero.position).addScaledVector(fwdV, -CAM_BACK); camPos.y += CAM_UP;
    camLook.copy(hero.position).addScaledVector(fwdV, LOOK_AHEAD); camLook.y += 1.1;
    camera.position.copy(camPos); camera.lookAt(camLook);
    camera.translateX(cur.lat * .25);
    if (runCur > .01 || camera.fov !== 62) {                                            // 달리면 시야가 넓어지고 화면이 위아래로 흔들린다
      const fov = 62 + 12 * runCur;
      if (Math.abs(camera.fov - fov) > .05) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.position.y += Math.sin(nowMs / 1000 * 14) * .09 * runCur;
    }
    heroMixer.update(dt);
    if (shake) {
      const el = (nowMs - shake.at) / 1000;
      if (el > shake.dur) shake = null; else { const m = shake.mag * (1 - el / shake.dur); camera.position.x += (Math.random() - .5) * m; camera.position.y += (Math.random() - .5) * m; }
    }
    frameEma += (dt - frameEma) * .05;                                                  // 계속 느리면 해상도를 낮추고, 여유가 생기면 다시 올린다
    if (nowMs - lastQ > 1500 && frameEma > .034 && quality > .6) { quality = Math.max(.6, quality - .2); renderer.setPixelRatio(quality); resizeNow(); lastQ = nowMs; }
    else if (nowMs - lastQ > 6000 && frameEma < .02 && quality < 1) { quality = Math.min(1, quality + .2); renderer.setPixelRatio(quality); resizeNow(); lastQ = nowMs; }
    renderer.render(scene, camera);
    render.stats = {calls: renderer.info.render.calls, tris: renderer.info.render.triangles};
  }
  const spawned = new Set();

  return {
    resize(w, h) { lastW = w; lastH = h; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); },
    start(data, startMs) {
      buildMap(data);
      if (data.reach) rig.scale.setScalar((data.reach - .55) / (1.25 * .974));      // 칼 길이 = 서버가 베는 거리(reach). 칼끝이 닿는 곳까지만 벤다
      for (const en of enemies.values()) scene.remove(en.root);
      enemies.clear(); spawned.clear(); byId.clear();
      for (const k of Object.keys(frameCache)) delete frameCache[k];
      boneOn = false; boneMesh.visible = false;
      info = data; t0 = startMs; bossRoot.visible = false; bossSrv = null; bossDead = false; bossStrikeDir = null; bossBody.rotation.x = 0;
      data.encounters.forEach((e, i) => e.mobs.forEach((m) => byId.set(m.id, {m, enc: i})));
      srv = {s: 0, mode: 'walk', enc: 0, fs: null, at: performance.now()}; sCur = 0; yawInit = false;
    },
    setHitHandler(fn) { onHit = fn; },
    throwBone, boneEnd,
    setRun(v) { runWant = Math.max(0, Math.min(1, v || 0)); },
    getRun() { return runCur; },
    setProgress(p) { if (p) { srv = {s: p.s, spd: p.spd, mode: p.mode, enc: p.enc, fs: p.fs, at: performance.now()}; bossSet(p.boss); } },
    bossHit(hp) { bossHitAt = performance.now(); },
    bossDie() { if (!bossDead) { bossDead = true; bossDeadAt = performance.now(); } },     // 서버가 알려 준 내 진행 상태
    stop() { for (const en of enemies.values()) scene.remove(en.root); enemies.clear(); spawned.clear(); info = null; },
    setPose(lat, fwd, up) { pose = {lat, fwd, up: up === undefined ? Math.sqrt(Math.max(0, 1 - lat * lat - fwd * fwd)) : up}; },
    setHandSide(h) { side = h === "left" ? -1 : 1; },     // 쥔 손: 칼이 서 있는 쪽 (오른손 = 오른쪽)
    setHand(x, y, ax) { handTarget = {x, y, ax: ax === undefined ? null : ax}; },               // 손목 위치(어깨 너비 기준, x 오른쪽 +, y 위 +). 웹캠이 없으면 (0, 0)
    swing, kill, hurt,
     render, stats: () => render.stats,
    shakeNow(mag = .06) { shake = {at: performance.now(), mag, dur: .25}; },
    dispose() { renderer.dispose(); },
  };
}
