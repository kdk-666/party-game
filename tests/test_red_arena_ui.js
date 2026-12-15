const assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
// Browser-only imports are not executed by this DOM/Canvas unit harness.
// Node 18 VM dynamic import can crash without experimental VM modules.
function browserScript(source) {
  return source.replace(/\bimport\(('[^']+'|"[^"]+")\)/g, 'loadBrowserModule($1)');
}
const source = fs.readFileSync(path.join(__dirname, '..', 'games/red_light/client/arena.js'), 'utf8');
function element() {
  const classes = new Set();
  return {hidden: false, textContent: '', innerHTML: '', className: '', dataset: {}, style: {}, children: [],
    classList: {add(n) { classes.add(n); }, remove(n) { classes.delete(n); }, toggle(n,v) { if (v) classes.add(n); else classes.delete(n); }, contains(n) { return classes.has(n); }},
    setAttribute() {}, append(...items) { this.children.push(...items); }, replaceChildren(...items) { this.children = items; }};
}
function harness(role = 'player', height = 380, remote = false) {
  const listeners = {}, drawn = [], nodes = {}, callbacks = new Map(); let now = 1000, next = 0, root;
  const ctx = new Proxy({}, {get(target, key) { if (key === 'fillText') return (...args) => drawn.push(args); return target[key] || (() => {}); }, set(target, key, value) { target[key] = value; return true; }});
  const canvas = element(); canvas.getContext = () => ctx; canvas.getBoundingClientRect = () => ({width: 390, height});
  const keys = ['signal', 'signal-title', 'signal-hint', 'time', 'my-card', 'my-distance', 'my-status', 'player-count', 'players', 'overlay-message', 'clock-label', 'transition'];
  keys.forEach(key => { nodes[key] = element(); });
  const document = {createElement() { const e = element(); if (!root) { root = e; root.querySelector = s => s === 'canvas' ? canvas : s === '.rl-board' ? element() : nodes[s.match(/data-k="([^"]+)"/)[1]]; } return e; }, body: {appendChild() {}}};
  const ws = {addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }};
  const context = {document, window: {devicePixelRatio: 1, REMOTE_CONTROLLER_MODE:remote, remoteControllerConnected:true, remoteMotionReady:true}, performance: {now: () => now},
    requestAnimationFrame(fn) { const id = ++next; callbacks.set(id, fn); return id; }, cancelAnimationFrame(id) { callbacks.delete(id); },
    Math, Number, String, Object, Array, JSON, Set,
    loadBrowserModule: () => new Promise(() => {})};
  vm.createContext(context); vm.runInContext(browserScript(source), context);
  context.setupRedLightArena(ws, role, () => role === 'player' ? '민지' : null);
  const event = (type, data = {}) => (listeners.message || []).forEach(fn => fn({data: JSON.stringify({type, data})}));
  const tick = () => { const pending = [...callbacks]; callbacks.clear(); pending.forEach(([, fn]) => fn(now)); };
  return {nodes, window:context.window, get root() { return root; }, event, tick, drawn, setTime(t) { now = t; }, close() { (listeners.close || []).forEach(fn => fn()); }, callbacks};
}
const practiceUI = harness();
practiceUI.event('round_start',{game_id:'red_light',practice:true,players:['민지']});
practiceUI.event('practice_rl_state',{state:'green',remaining:40,dist:{'민지':20}});
assert.strictEqual(practiceUI.nodes.time.textContent,'00:40');
practiceUI.event('practice_end');
assert(!practiceUI.root.hidden && !practiceUI.nodes.transition.hidden);
assert.strictEqual(practiceUI.nodes.time.textContent,'--:--');
practiceUI.event('countdown',{seconds:3});
assert(practiceUI.nodes.transition.textContent.endsWith('3'));
practiceUI.setTime(2100); practiceUI.tick();
assert(practiceUI.nodes.transition.textContent.endsWith('2'));
practiceUI.event('state',{state:'green',remaining:60,dist:{'민지':60}});
assert(practiceUI.nodes.transition.hidden && practiceUI.nodes.time.textContent==='01:00');
const h = harness();
h.event('round_start', {game_id: 'red_light', players: ['민지', '서연']});
assert(h.root.hidden && h.root.className.includes('is-player'));
h.event('countdown'); assert(!h.root.hidden);
h.event('state', {state: 'green', dist: {'민지': 7.3, '서연': 3.1}, alive: ['민지','서연'], connected: ['민지','서연'], eliminated: [], arrived: [], start_distance: 10, remaining: 47.2});
assert.strictEqual(h.nodes['time'].textContent, '00:48');
assert.strictEqual(h.nodes['my-distance'].textContent, '7.3 m');
assert(h.nodes['signal-title'].textContent.includes('초록불'));
assert(h.root.dataset.state === 'green' && h.nodes['overlay-message'].hidden);
assert.strictEqual(h.nodes['players'].children.length, 2);
assert(h.nodes['players'].children[0].children[1].textContent.includes('(나)'));
assert.strictEqual(h.nodes['players'].children[1].children[2].textContent, '3.1m');
h.tick();
const mine = h.drawn.find(call => call[0] === '민지 · 나'), other = h.drawn.find(call => call[0] === '서연');
assert(mine && other && other[2] < mine[2], '가까운 참가자가 술래 쪽 위에 그려진다');
h.setTime(2200); h.tick(); assert.strictEqual(h.nodes['time'].textContent, '00:46');
h.event('eliminated', {name: '민지', alive: ['서연']});
h.event('state', {state: 'red', dist: {'민지': 7.3, '서연': 3.1}, alive: ['서연'], connected: ['민지','서연'], eliminated: ['민지'], arrived: [], remaining: 45});
assert.strictEqual(h.nodes['signal-title'].textContent, '탈락했어요');
assert(!h.nodes['overlay-message'].hidden && h.nodes['overlay-message'].textContent.includes('탈락'));
assert.strictEqual(h.root.dataset.state, 'red');
h.event('state', {state: 'green', alive: ['서연'], eliminated: ['민지']});
assert.strictEqual(h.nodes['signal-title'].textContent, '탈락했어요', '신호가 바뀌어도 탈락 상태 유지');
h.event('player_left', {name: '서연'});
assert.strictEqual(h.nodes['players'].children[1].children[2].textContent, '나감');
h.event('game_over'); assert(h.root.hidden && h.callbacks.size === 0);
h.event('round_start', {game_id: 'red_light', players: ['민지']}); h.event('countdown'); h.event('state', {state:'green', connected:['민지'], dist:{'민지':9}, remaining:50});
h.setTime(3200); h.close(); assert(h.nodes['signal-title'].textContent.includes('연결이 끊겼어요') && h.callbacks.size === 0);
const frozen = h.nodes['time'].textContent; h.setTime(9000); h.tick(); assert.strictEqual(h.nodes['time'].textContent, frozen);
const host = harness('host'); host.event('round_start', {players:['민지']}); host.event('countdown'); host.event('state', {state:'red', dist:{'민지':4}, connected:['민지'], remaining:9});
assert(host.root.className.includes('is-host') && host.nodes['my-card'].hidden && host.nodes['signal-title'].textContent.includes('빨간불'));
assert(host.nodes['time'].classList.contains('low'));
const tall = harness('player', 780); tall.event('round_start', {players:['민지', '서연']}); tall.event('countdown');
tall.event('state', {state:'green', dist:{'민지':60, '서연':12}, connected:['민지','서연'], remaining:20}); tall.tick();
const tallMine = tall.drawn.find(call => call[0] === '민지 · 나'), tallOther = tall.drawn.find(call => call[0] === '서연');
assert(tallMine && tallOther && tallMine[2] > 1000 && tallMine[2] > tallOther[2], '긴 휴대폰에서도 위치가 경기장 전체에 비례한다');
const odd = harness('host'); odd.event('round_start', {players:['__proto__', '<img src=x>']}); odd.event('countdown');
odd.event('dist', JSON.parse('{"dist":{"__proto__":4,"<img src=x>":2},"connected":["__proto__","<img src=x>"],"remaining":30}'));
assert.strictEqual(odd.nodes['players'].children[0].children[2].textContent, '4.0m');
assert.strictEqual(odd.nodes['players'].children[1].children[1].textContent, '<img src=x>', '닉네임은 HTML이 아닌 텍스트');
const remote = harness('player',380,true);
remote.event('round_start', {players:['민지']}); remote.event('countdown');
remote.event('state',{state:'green', connected:['민지'], dist:{'민지':10}});
assert(remote.root.className.includes('is-remote') && remote.nodes['overlay-message'].hidden);
remote.window.remoteMotionReady=false; remote.event('dist',{dist:{'민지':10}});
assert(remote.nodes['overlay-message'].textContent.includes('센서'));
remote.window.remoteControllerConnected=false; remote.event('dist',{dist:{'민지':10}});
assert(remote.nodes['overlay-message'].textContent.includes('휴대폰 연결'));
remote.event('eliminated',{name:'민지'});
assert(remote.nodes['overlay-message'].textContent.includes('탈락'), '탈락은 센서 알림보다 우선');
// Readiness queries the server: off fails; enabling and retrying succeeds.
async function remoteReady() {
  const playerSource=fs.readFileSync(path.join(__dirname,'..','games/red_light/client/player.js'),'utf8');
  let ready, sensor=false; const listeners={message:new Set(),close:new Set()};
  // Match the real game router socket: it exposes addEventListener, not removeEventListener.
  const ws={readyState:1, addEventListener(type,fn){listeners[type].add(fn);},
    send(raw){const msg=JSON.parse(raw);if(msg.type==='remote_motion_query')queueMicrotask(()=>{for(const fn of listeners.message)fn({data:JSON.stringify({type:'remote_motion_status',data:{id:msg.data.id,ready:sensor}})});});}};
  const ctx={document:{createElement:element,body:{append(){}}},window:{REMOTE_CONTROLLER_MODE:true,remoteControllerConnected:false,remoteMotionReady:false},
    WebSocket:{OPEN:1},setTimeout,clearTimeout,JSON,setupRedLightResult(){},setupRedLightArena(){}};
  vm.createContext(ctx);vm.runInContext(playerSource,ctx);
  ctx.setupRedLightPlayerUI(ws,'player',()=> '민지',{register(id,hook){ready=hook}});
  assert.strictEqual((await ready()).ok,false, '휴대폰 미연결은 차단');
  ctx.window.remoteControllerConnected=true;
  assert.strictEqual((await ready()).ok,false, '센서가 꺼져 있으면 차단');
  sensor=true;
  assert.strictEqual((await ready()).ok,false, '웹캠이 준비되지 않으면 센서만으로 시작할 수 없다');
  sensor=false;
  assert.strictEqual((await ready()).ok,false, '센서가 다시 꺼지면 차단');
}
remoteReady().catch(error=>{console.error(error);process.exitCode=1});

// Status updates use the owner WebSocket, not an iframe notification that can be lost.
function statusOrder() {
  const source=fs.readFileSync(path.join(__dirname,'..','web/remote-play.js'),'utf8');
  const handlers={}, wsHandlers={}, frameWindow={postMessage(){}};
  const ws={addEventListener(type,fn){wsHandlers[type]=fn;}};
  const window={addEventListener(type,fn){handlers[type]=fn;}};
  const waiting={appendChild(){}};
  const rules={replaceChildren(){}};
  const document={querySelector(){return {textContent:''}},getElementById(id){return id==='player-waiting'?waiting:rules;},
    createElement(tag){return tag==='iframe'?{contentWindow:frameWindow,style:{},remove(){}}:{textContent:''};}};
  const location={origin:'https://example.test'};
  const createRemoteConnectionUi=()=>({connected(){},notConnected(){},disconnected(){},terminal(){},codeReceived(){},error(){}});
  const ctx={window,document,ws,location,JSON,createRemoteConnectionUi};vm.createContext(ctx);vm.runInContext(source,ctx);
  wsHandlers.message({data:JSON.stringify({type:'join_ok',data:{remote_bind_key:'x'}})});
  const emit=data=>handlers.message({origin:location.origin,source:frameWindow,data:{source:'remote-controller',...data}});
  emit({type:'direct_bound'});
  wsHandlers.message({data:JSON.stringify({type:'round_start',data:{game_id:'red_light'}})});
  emit({type:'motion_status',ready:true});assert.strictEqual(window.remoteMotionReady,false);
  wsHandlers.message({data:JSON.stringify({type:'remote_motion_update',data:{game:'red_light',ready:true}})});
  assert.strictEqual(window.remoteMotionReady,true);
  emit({type:'controller_connected'});assert.strictEqual(window.remoteControllerConnected,true);
  wsHandlers.message({data:JSON.stringify({type:'remote_motion_update',data:{game:'red_light',ready:false}})});
  assert.strictEqual(window.remoteMotionReady,false);
  emit({type:'controller_disconnected'});assert.strictEqual(window.remoteMotionReady,false);
}
statusOrder();
console.log('red light arena UI OK');
