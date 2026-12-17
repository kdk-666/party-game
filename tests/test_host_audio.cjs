// Verify role-based sound without requiring audio hardware or a browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = name => fs.readFileSync(path.join(__dirname, '..', 'web', name), 'utf8');

function partyAudio(host) {
  let created = 0, played = 0, resumed = 0, writes = 0;
  class Howl {
    constructor() { created++; }
    play() { played++; return 1; }
    mute() {}
    stop() {}
  }
  const ctx = {
    window: {}, document: {body: {classList: {contains: name => host && name === 'host-page'}}},
    Howl, Howler:{ctx:{state:'suspended',resume(){resumed++;return Promise.resolve();}}},
    localStorage:{getItem(){return null;},setItem(){writes++;}},
  };
  vm.runInNewContext(source('audio-manager.js'), ctx);
  const audio = ctx.window.PartyAudio('/', {bgm:{file:'bgm.mp3',group:'music'},fx:{file:'fx.wav',group:'effects'}});
  audio.preload('bgm');
  audio.enable();
  audio.setMuted('music', false);
  audio.setMuted('effects', false);
  audio.play('bgm');
  audio.play('fx');
  audio.stopAll();
  if (host) {
    assert.equal(created,0,'host must not load Howl tracks');
    assert.equal(played,0);
    assert.equal(resumed,0);
    assert.equal(writes,0,'host must not overwrite player mute preferences');
    assert.equal(audio.isMuted('music'),true);
    assert.equal(audio.isMuted('effects'),true);
  } else {
    assert.equal(created,2);
    assert.equal(played,2);
    assert.equal(resumed,1);
    assert.equal(writes,2);
    assert.equal(audio.isMuted('music'),false);
  }
}
partyAudio(true);
partyAudio(false);

function roulette(role) {
  const handlers={}, gestureHandlers={}, contexts=[], oscillators=[], frames=[];
  class Node {
    constructor() {
      this.children=[]; this.hidden=false; this.offsetWidth=100; this.offsetLeft=0;
      this.classList={add(){},remove(){}};
      this.style={setProperty(){},removeProperty(){}};
      this.selectors=new Map();
    }
    set innerHTML(html) {
      for(const match of html.matchAll(/class="([^"]+)"/g)) {
        this.selectors.set('.'+match[1].split(' ')[0],new Node());
      }
      if(html.includes('<h2>'))this.selectors.set('h2',new Node());
    }
    querySelector(key) { return this.selectors.get(key); }
    appendChild(node){this.children.push(node);return node;}
    append(...nodes){this.children.push(...nodes);}
    replaceChildren(...nodes){this.children=nodes;}
    setAttribute(){}
    addEventListener(){}
    getBoundingClientRect(){return {left:0,top:0,width:100,height:100};}
    animate(){return {cancel(){}};}
  }
  class AudioContext {
    constructor(){this.state='suspended';this.currentTime=0;this.destination={};contexts.push(this);}
    resume(){this.state='running';return Promise.resolve();}
    createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}};}
    createOscillator(){
      const o={frequency:{setValueAtTime(){}},connect(){},start(){oscillators.push(o)},stop(){}};
      return o;
    }
  }
  const document={
    body:new Node(),head:new Node(),createElement(){return new Node();},
    addEventListener(k,fn){(gestureHandlers[k] ||= []).push(fn);}
  };
  const ws={addEventListener(k,fn){(handlers[k] ||= []).push(fn);}};
  const context={document,window:{AudioContext,matchMedia:()=>({matches:true})},
    performance:{now:()=>0},requestAnimationFrame(fn){frames.push(fn);return frames.length;},
    cancelAnimationFrame(){},setTimeout(){return 1;},clearTimeout(){}};
  vm.createContext(context);
  vm.runInContext(source('game-roulette.js'),context);
  context.setupGameRoulette(ws,role);
  for(const fn of gestureHandlers.pointerdown||[])fn();
  const emit=(type,data)=>{for(const fn of handlers.message||[])fn({data:JSON.stringify({type,data})});};
  const overlay=document.body.children[0];
  emit('tournament_intro',{seconds:4});
  assert.equal(overlay.hidden,false,'intro still shows');
  const introCount=oscillators.length;
  emit('game_roulette',{round:1,total_rounds:1,candidates:[{id:'sword_parry',name:'검 쓸어베기'}],winner:'sword_parry',seconds:1});
  assert.equal(overlay.hidden,false,'roulette still shows');
  assert(frames.length>0);
  frames.shift()(1000);
  assert.match(overlay.querySelector('.roulette-result').textContent,/선택 완료/);
  if(role==='host'){
    assert.equal(contexts.length,0,'host must not create roulette or intro audio contexts');
    assert.equal(introCount,0);
    assert.equal(oscillators.length,0);
  } else {
    assert.equal(contexts.length,2);
    assert(introCount>0,'player intro audio plays');
    assert(oscillators.length>introCount,'player roulette sound plays');
  }
}
roulette('host');
roulette('player');
console.log('Host audio silent; player PartyAudio, intro, roulette OK');
