// Movement sounds are synthesized. Explosion uses a CC0 game SFX (see SOUND-LICENSE.txt).
// Browser audio is primed on the user's start/ready gesture.
// The fuse accelerates continuously; at zero it keeps beeping until attachment.
export function fuseInterval(remaining){const progress=Math.max(0,Math.min(1,1-remaining/15));return .36+1.04*Math.pow(1-progress,1.6)}
function createSound(){
  let audio, enabled=false, lastBounce=-Infinity, nextBeep=0;
  async function prepare(){
    if (!window.PartyAudio) throw new Error('PartyAudio unavailable');
    if (!audio) {
      const tracks={boom:{file:'bomb-explosion.mp3',volume:.36,group:'effects'}};
      for (const name of ['bounce','attach','throw','tick','ready']) {
        tracks[name]={file:name+'.wav',volume:.4,group:'effects'};
      }
      audio=window.PartyAudio('/game-assets/bomb_friend/',tracks);
      for (const name of Object.keys(tracks)) audio.preload(name);
    }
    audio.enable();
  }
  async function enable(ready=false, explicit=false){
    await prepare();
    if (explicit) audio.setMuted('effects',false,false);
    enabled=!audio.isMuted('effects');
    if(ready) play('ready');
  }
  function disable(){enabled=false;audio?.stopAll();resetTimer();lastBounce=-Infinity}
  function play(kind){
    if(!enabled)return;
    if(kind==='bounce'){
      const now=performance.now();
      if(now-lastBounce<120)return;
      lastBounce=now;
    }
    audio.play(kind);
  }
  function updateTimer(remaining,dt){const interval=fuseInterval(remaining);nextBeep=Math.min(nextBeep,interval)-Math.max(0,dt);if(nextBeep<=0){play('tick');nextBeep+=interval;return true}return false}
  function resetTimer(){nextBeep=0}
  return {enable,prepare,disable,play,updateTimer,resetTimer,isEnabled:()=>enabled};
}
export const sounds=createSound();
let soundWanted=true,gesturePrimed=false;
export function primeSound(){gesturePrimed=true;return sounds.prepare()}
export function setupSoundButton(button){
  let pending=false,alive=true;
  function render(){button.textContent=sounds.isEnabled()?'효과음 끄기':'효과음 켜기';button.setAttribute('aria-pressed',String(sounds.isEnabled()))}
  async function start(explicit=false){
    if(pending)return;pending=true;button.disabled=true;
    try{await sounds.enable(false,explicit);if(!alive||!soundWanted)sounds.disable()}
    catch(_){if(alive)button.textContent='효과음 켜기 · 터치'}
    finally{pending=false;button.disabled=false;if(alive&&sounds.isEnabled())render()}
  }
  button.addEventListener('click',()=>{if(pending)return;if(sounds.isEnabled()){soundWanted=false;sounds.disable();render()}else{soundWanted=true;start(true)}});
  render();
  // A suspended context may keep resume() pending until a user gesture; never lock the retry button.
  if(soundWanted && (gesturePrimed || navigator.userActivation?.hasBeenActive || sounds.isEnabled()))start();
  return ()=>{alive=false;sounds.disable()};
}
