const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nodes = new Map();
function makeElement() {
  return {textContent: '', hidden: false, children: [],
    replaceChildren() { this.children = []; },
    append(child) { this.children.push(child); },
    addEventListener(type, fn) { this[type] = fn; }};
}
const document = {
  getElementById(id) { if (!nodes.has(id)) nodes.set(id, makeElement()); return nodes.get(id); },
  createElement: makeElement
};
let handler, onClose, timers = 0;
const ws = {addEventListener(type, fn) { if (type === 'message') handler = fn; else if(type === 'close') onClose = fn; }};
const context = {document, setInterval() { timers++; return 1; }, clearInterval() { timers--; }};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../web/host-monitor.js'), 'utf8'), context);
context.setupHostMonitor(ws);
const send = (type, data = {}) => handler({data: JSON.stringify({type, data})});
const value = id => nodes.get(id).textContent;
const table = () => nodes.get('monitor-rows').children.map(row => row.children.map(cell => cell.textContent));
send('lobby', {players: ['민지', '준혁']});
send('tournament_intro');
send('game_roulette', {round: 1, total_rounds: 8, winner: 'monster_escape'});
assert.equal(value('monitor-round'), '1 / 8 라운드');
assert.equal(value('monitor-game-title'), '게임 선택 중');
assert.equal(table().length, 2);
send('round_start', {round: 1, total_rounds: 8, game_name: '좀비 피하기', token: 'a', players: ['민지', '준혁'], ready: [], remaining: 60});
assert.equal(value('monitor-game-title'), '좀비 피하기');
assert.equal(value('monitor-ready-count'), '0 / 2명 준비 완료');
assert.equal(timers, 1);
send('preparation_update', {token: 'wrong', players: [], ready: [], remaining: 2});
assert.equal(value('monitor-ready-count'), '0 / 2명 준비 완료');
send('preparation_update', {token: 'a', players: ['민지', '준혁'], ready: ['민지'], remaining: 42});
assert.equal(value('monitor-ready-count'), '1 / 2명 준비 완료');
assert.equal(table()[0][2], '준비 완료');
send('practice_me_state');
assert.equal(value('monitor-phase'), '준비 중');
send('practice_end');
assert.equal(timers, 0);
send('countdown');
assert.equal(value('monitor-phase'), '게임 진행 중');
assert(nodes.get('monitor-preparation').hidden);
send('me_state', {unnecessary: 'heavy state packet'});
assert.equal(value('monitor-phase'), '게임 진행 중');
send('me_over');
assert.equal(value('monitor-phase'), '게임 종료');
const standings = [{name: '민지', score: 3, rank: 1, connected: true}, {name: '준혁', score: 1, rank: 2, connected: true}];
send('round_result', {round: 1, total_rounds: 8, standings});
assert.deepEqual(table()[0], ['1위', '민지', '참가 중', '3점']);
send('game_roulette', {round: 2, total_rounds: 8});
assert.equal(table()[0][3], '3점');
send('round_start', {round: 2, total_rounds: 8, game_name: '폭탄 친구', token: 'b', players: ['민지', '준혁'], ready: ['준혁'], remaining: 55});
assert.equal(table()[1][2], '준비 완료');
assert.equal(table()[0][3], '3점');
send('countdown');
send('match_over', {standings, winners: ['민지']});
assert.equal(value('monitor-winners'), '우승 · 민지');
assert.equal(value('monitor-score-title'), '최종 점수');
send('match_standings_update', {standings: [{name:'준혁', score:1, rank:1, connected:true},{name:'민지', score:3, rank:null, connected:false}], winners:['준혁']});
assert.equal(value('monitor-winners'), '우승 · 준혁');
assert.equal(table()[1][2], '이탈');
send('return_lobby');
assert(nodes.get('monitor-winners').hidden);
assert.equal(timers, 0);
send('round_start', {game_name: '링 플라이트', token: 'c', players: ['준혁'], ready: [], remaining: 60});
send('match_error', {message:'오류 발생'});
assert.equal(value('monitor-detail'), '오류 발생');
nodes.get('host-back').click();
assert.equal(value('monitor-score-title'), '누적 점수');
send('round_start', {game_name:'검 쓸어베기', token:'d', players:['준혁'], ready:[], remaining:60});
onClose();
assert.equal(value('monitor-phase'), '서버 연결 끊김');
assert.equal(timers, 0);
console.log('Host monitor transitions, preparation, standings, reset and disconnect OK');
