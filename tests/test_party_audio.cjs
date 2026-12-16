// Run from the project root with node tests/test_party_audio.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const calls = [];
class MockHowl {
  constructor(options) { this.file = options.src[0]; }
  play(id) { calls.push(['play',id]); return id ?? 42; }
  pause(id) { calls.push(['pause',id]); }
  stop() { calls.push(['stop']); }
  volume(value,id) { calls.push(['volume',value,id]); }
  mute() {}
}
const ctx = {window:{}, Howl:MockHowl, localStorage:{getItem(){return null}}};
vm.runInNewContext(fs.readFileSync('web/audio-manager.js','utf8'),ctx);
const audio = ctx.window.PartyAudio('/',{bgm:{file:'bgm.mp3',loop:true,group:'music'}});
audio.preload('bgm');
audio.play('bgm');
assert.equal(calls.length,0);
audio.enable();
audio.play('bgm');
audio.play('bgm');
audio.pause('bgm');
audio.pause('bgm');
audio.play('bgm',.22);
audio.pause('bgm');
audio.stopAll();
audio.play('bgm');
assert.deepEqual(calls,[
  ['play',undefined],['pause',42],['play',42],['volume',.22,42],
  ['pause',42],['stop'],['play',undefined]
]);
for (const [game, names] of Object.entries({
  red_light:['step','rival','out','red'],
  bomb_friend:['bounce','attach','throw','ready','tick']
})) {
  for(const name of names){
    const wav=fs.readFileSync('games/'+game+'/client/'+name+'.wav');
    assert.equal(wav.toString('ascii',0,4),'RIFF');
    assert.equal(wav.readUInt32LE(4)+8,wav.length);
  }
}
console.log('PartyAudio loop, pause, cleanup and WAV assets OK');
