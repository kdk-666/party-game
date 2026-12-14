import {createBombArena2D} from './arena2d.js';
import {createBombArena3D} from './arena3d.js';
import {sounds,setupSoundButton,primeSound} from './sound.js';
import {setupMusicButton,setMusicDanger,relaxMusic,advanceMusic,primeMusic} from './music.js';
export function primeBombAudio(){primeSound().catch(()=>{});primeMusic()?.catch(()=>{})}
// 서버가 보낸 스냅샷만 사용한다. 승패·폭발 시점은 서버에서 결정한다.
export function connectBombArena2D({canvas,status,mapLabel=null,survivors,soundButton,musicButton,viewer,prefer3d=false,practice=false}) {
  const adapter=window.createBombStateAdapter(), reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let renderer, mode='2d';
  if(prefer3d){
    const probe=document.createElement('canvas');
    if(probe.getContext('webgl2')){
      try{renderer=createBombArena3D(canvas,{reducedMotion});mode='3d'}
      catch(_){const replacement=canvas.cloneNode(false);canvas.replaceWith(replacement);canvas=replacement}
    }
  }
  if(!renderer)renderer=createBombArena2D(canvas,{reducedMotion});
  const stopSound=setupSoundButton(soundButton);const stopMusic=practice?()=>{}:setupMusicButton(musicButton);
  let last=performance.now(),pulse=0,animation=0,phase=null,lastRemaining=15;
  function receive(snapshot){
    const now=performance.now(), effects=adapter.accept(snapshot,now);if(!effects)return false;
    for(const effect of effects){renderer.effect(effect,now);sounds.play(effect.type==='explosion'?'boom':effect.type)}
    if(snapshot.phase==='playing' && (phase!=='playing'||snapshot.remaining>lastRemaining+.5)){sounds.resetTimer();relaxMusic();pulse=0}
    phase=snapshot.phase;lastRemaining=snapshot.remaining;
    if(mapLabel)mapLabel.textContent=snapshot.map_name||'기본 경기장';
    const me=snapshot.players[viewer];if(survivors)survivors.textContent=`생존 ${Object.values(snapshot.players).filter(p=>p.alive&&p.connected).length}명`;
    const hold=Number.isFinite(snapshot.bomb.hold_remaining)?Math.max(1,Math.ceil(snapshot.bomb.hold_remaining-1e-9)):null;
    const held=snapshot.bomb.mode==='held' && hold!==null ? `${snapshot.bomb.holder===viewer?'내 폭탄':snapshot.bomb.holder+' 폭탄'} · 보유 제한 ${hold}초` : null;
    status.textContent=snapshot.phase==='countdown'?'곧 시작!':snapshot.phase==='exploding'?'폭발!':snapshot.phase==='over'?'게임 종료':me&&!me.alive?(snapshot.practice?'잠시 후 부활':'탈락했어요 · 관전 중'):me?.practice_protected?'부활 보호 중':held|| (snapshot.bomb.holder===viewer?'폭탄이 붙었어요! 던지세요!':snapshot.bomb.mode==='idle'?'폭탄을 가져가세요!':snapshot.bomb.mode==='air'?'폭탄이 날아가요!':'폭탄을 조심하세요!');
    return true;
  }
  function draw(now){
    const dt=Math.max(0,Math.min(.1,(now-last)/1000));last=now;advanceMusic(dt);
    const state=adapter.frame(now,viewer);pulse=Math.max(0,pulse-dt);
    if(state){if(state.phase==='playing'&&state.bomb.mode!=='idle'){setMusicDanger(state.remaining);if(!practice&&sounds.updateTimer(state.remaining,dt))pulse=.12}else{relaxMusic();if(state.bomb.mode==='idle'){sounds.resetTimer();pulse=0}}renderer.draw(state,now,{flash:pulse>0,viewer})}
    animation=requestAnimationFrame(draw);
  }
  animation=requestAnimationFrame(draw);
  return {receive,mode,watch:step=>adapter.watch(step),stop(){cancelAnimationFrame(animation);adapter.reset();renderer.reset();renderer.dispose?.();stopSound();stopMusic();relaxMusic()}};
}
