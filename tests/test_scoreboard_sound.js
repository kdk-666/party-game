const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'web', 'scoreboard.js'), 'utf8');

function harness({reduced = false, unsupported = false, role = 'player'} = {}) {
  const listeners = {}, documentListeners = {}, oscillators = [], contexts = [], storage = new Map();
  class Element {
    constructor() { this.className=''; this.textContent=''; this.children=[]; this.hidden=false; }
    setAttribute() {} appendChild(child) { this.children.push(child); return child; }
    append(...children) { this.children.push(...children); } replaceChildren(...children) { this.children=[...children]; }
    set innerHTML(value) { this.children = Array.from(value.matchAll(/class="([^"]+)"/g), m => { const node=new Element();node.className=m[1];return node; }); }
    all() { return [this,...this.children.flatMap(child=>child.all())]; }
    querySelector(selector) { return this.all().find(e=>e.className.split(' ').includes(selector.slice(1))) || null; }
  }
  function param() { return {events:[],setValueAtTime(...x){this.events.push(['set',...x])},linearRampToValueAtTime(...x){this.events.push(['linear',...x])},exponentialRampToValueAtTime(...x){this.events.push(['exp',...x])},cancelScheduledValues(...x){this.events.push(['cancel',...x])},setTargetAtTime(...x){this.events.push(['target',...x])}}; }
  class AudioContext {
    constructor() { this.state='suspended';this.currentTime=10;this.destination={};contexts.push(this); }
    resume() { this.state='running'; return Promise.resolve(); }
    createGain() { return {gain:param(),connect(){},disconnect(){}}; }
    createOscillator() {
      const osc={frequency:param(),starts:[],stops:[],connect(){},disconnect(){},start(t){this.starts.push(t)},stop(t){this.stops.push(t)}};
      oscillators.push(osc);return osc;
    }
  }
  const document={hidden:false,createElement:()=>new Element(),body:{appendChild(node){this.root=node}},addEventListener(type,fn){(documentListeners[type] ||= []).push(fn)}};
  const window={matchMedia:()=>({matches:reduced}),localStorage:{getItem:key=>storage.get(key) || null},...(unsupported?{}:{AudioContext})};
  const ws={addEventListener(type,fn){(listeners[type] ||= []).push(fn)}};
  const context={document,window,performance:{now:()=>1000},clearInterval(){},setInterval(){return 1},requestAnimationFrame(){return 1},cancelAnimationFrame(){},Math,Number,Array,JSON};
  vm.createContext(context);vm.runInContext(source,context);context.setupScoreboard(ws,role,()=> '민지');
  return {contexts,oscillators,storage,document,root:document.body.root,
    gesture(type='pointerdown'){ for(const fn of documentListeners[type]||[])fn({isTrusted:true}); },
    event(type,data={}){for(const fn of listeners.message||[])fn({data:JSON.stringify({type,data})})},
    close(){for(const fn of listeners.close||[])fn()}};
}
const payload={round:1,total_rounds:2,seconds:6,standings:[{name:'민지',score:1000,rank:1,connected:true}],scores:{'민지':1000}};
const h=harness();
h.event('round_result',payload);
assert.strictEqual(h.contexts.length,0,'without interaction no AudioContext is created');
assert.strictEqual(h.oscillators.length,0);
h.gesture();assert.strictEqual(h.contexts[0].state,'running');
h.event('round_result',payload);
assert.strictEqual(h.oscillators.length,1,'one sound per scoreboard, not per player');
const first=h.oscillators[0];assert.strictEqual(first.starts.length,1);assert.strictEqual(first.frequency.events.length,15);
assert(Math.abs((first.stops[0]-first.starts[0])-1.8)<.001);
h.event('match_standings_update',{standings:payload.standings,winners:['민지']});
assert.strictEqual(h.oscillators.length,1,'standings update must not replay sound');
h.storage.set('party-audio-music','1');
h.event('match_over',{seconds:4,standings:payload.standings,winners:['민지']});
assert.strictEqual(first.stops.length,2,'final screen stops an interrupted tally');
h.storage.set('party-audio-effects','1');h.event('round_result',payload);assert.strictEqual(h.oscillators.length,1,'effects mute is respected');
h.storage.set('party-audio-effects','0');
h.event('round_result',{...payload,scores:{'민지':0}});assert.strictEqual(h.oscillators.length,1,'no increase means no cue');
h.document.hidden=true;h.event('round_result',payload);assert.strictEqual(h.oscillators.length,1,'hidden tab is silent');
h.document.hidden=false;h.contexts[0].state='suspended';h.event('round_result',payload);assert.strictEqual(h.oscillators.length,1,'blocked audio is not queued');
h.gesture();assert.strictEqual(h.oscillators.length,1,'gesture must not play a stale sound');
h.event('round_result',payload);assert.strictEqual(h.oscillators.length,2);
const second=h.oscillators[1];h.document.hidden=true;h.gesture('visibilitychange');assert.strictEqual(second.stops.length,2,'hiding the tab cancels audio');
h.document.hidden=false;h.event('round_result',payload);assert.strictEqual(h.oscillators.length,3);
const third=h.oscillators[2];h.close();assert.strictEqual(third.stops.length,2,'disconnect cancels audio');
const reduced=harness({reduced:true});reduced.gesture();reduced.event('round_result',payload);assert.strictEqual(reduced.oscillators.length,0,'no tally sound when animation is reduced');
const noAudio=harness({unsupported:true});noAudio.gesture();noAudio.event('round_result',payload);assert.strictEqual(noAudio.root.hidden,false,'scoring works even without Web Audio');
const c=harness();
const final={seconds:10,standings:payload.standings,winners:['민지']};
c.event('match_over',final);assert.strictEqual(c.oscillators.length,0,'no autoplay before user gesture');
c.gesture();c.storage.set('party-audio-effects','1');c.event('match_over',final);
assert.strictEqual(c.oscillators.length,2,'music plays separately from effect mute');
const music=c.oscillators[0], bass=c.oscillators[1];assert.strictEqual(music.type,'sine');assert.strictEqual(bass.type,'triangle');assert(music.frequency.events.length>10);
c.event('match_standings_update',{standings:payload.standings,winners:['민지']});
assert.strictEqual(c.oscillators.length,2,'standings updates do not restart music');
c.event('match_standings_update',{standings:[],winners:[]});
assert.strictEqual(music.stops.length,2,'music stops if there are no winners');assert.strictEqual(bass.stops.length,2);
c.storage.set('party-audio-music','1');c.event('match_over',final);assert.strictEqual(c.oscillators.length,2,'music mute is respected');
c.storage.set('party-audio-music','0');c.event('match_over',{...final,winners:[]});assert.strictEqual(c.oscillators.length,2,'no celebration music without winners');
c.event('match_over',final);assert.strictEqual(c.oscillators.length,4);
const nextMusic=c.oscillators[2],nextBass=c.oscillators[3];c.event('return_lobby');assert.strictEqual(nextMusic.stops.length,2,'returning to lobby stops music');assert.strictEqual(nextBass.stops.length,2);
const host=harness({role:'host'});
host.gesture();host.gesture('touchend');host.gesture('keydown');
host.event('round_result',payload);
assert.strictEqual(host.root.hidden,false,'host still shows round scores');
host.event('match_over',final);
assert.strictEqual(host.root.hidden,false,'host still shows final scores');
assert.strictEqual(host.contexts.length,0,'host never creates a score audio context');
assert.strictEqual(host.oscillators.length,0,'host never plays score or celebration sound');
console.log('scoreboard sound OK (player and silent host)');
