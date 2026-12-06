// Movement sounds are synthesized. Explosion uses a CC0 game SFX (see SOUND-LICENSE.txt).
// Browser audio is primed on the user's start/ready gesture.
// The fuse accelerates continuously; at zero it keeps beeping until attachment.
export function fuseInterval(remaining){const progress=Math.max(0,Math.min(1,1-remaining/15));return .36+1.04*Math.pow(1-progress,1.6)}
function createSound(){
  let ctx=null, master=null, blastBuffer=null, enabled=false, lastBounce=-Infinity, nextBeep=0;
  function prepare(){
    const Audio=window.AudioContext||window.webkitAudioContext;
    if(!Audio)return Promise.reject(new Error('Web Audio unavailable'));
    if(!ctx){ctx=new Audio();master=ctx.createGain();master.gain.value=.4;master.connect(ctx.destination)}
    return ctx.state==='running'?Promise.resolve():ctx.resume();
  }
  async function enable(ready=false){
    await prepare();
    if(ctx.state!=='running')throw new Error('Audio is not running');
    if(!blastBuffer){const response=await fetch(new URL('./bomb-explosion.mp3',import.meta.url));if(!response.ok)throw new Error('Explosion sound unavailable');blastBuffer=await ctx.decodeAudioData(await response.arrayBuffer())}
    enabled=true;master.gain.setValueAtTime(.4,ctx.currentTime);if(ready)play('ready');
  }
  function disable(){enabled=false;if(master&&ctx)master.gain.setValueAtTime(0,ctx.currentTime)}
  function tone(start,end,duration,volume,wave='sine'){
    const now=ctx.currentTime,osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type=wave;osc.frequency.setValueAtTime(start,now);osc.frequency.exponentialRampToValueAtTime(end,now+duration);
    gain.gain.setValueAtTime(volume,now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);
    osc.connect(gain);gain.connect(master);osc.start(now);osc.stop(now+duration);
  }
  function fuseBeep(){
    const t=ctx.currentTime,osc=ctx.createOscillator(),gain=ctx.createGain();
    osc.type='sine';osc.frequency.setValueAtTime(1600,t);
    gain.gain.setValueAtTime(.001,t);gain.gain.linearRampToValueAtTime(.20,t+.006);
    gain.gain.setValueAtTime(.20,t+.085);gain.gain.linearRampToValueAtTime(.001,t+.11);
    osc.connect(gain);gain.connect(master);osc.start(t);osc.stop(t+.12);
  }
  function play(kind){
    if(!enabled||!ctx||ctx.state!=='running')return;
    try {
      if(kind==='bounce'){if(ctx.currentTime-lastBounce<.12)return;lastBounce=ctx.currentTime;tone(440,185,.12,.30,'triangle')}
      else if(kind==='attach')tone(390,650,.14,.24,'sine');
      else if(kind==='throw')tone(530,200,.20,.22,'triangle');
      else if(kind==='ready')tone(480,620,.09,.14,'sine');
      else if(kind==='tick')fuseBeep();
      else if(kind==='boom'&&blastBuffer){
        const source=ctx.createBufferSource(),gain=ctx.createGain();source.buffer=blastBuffer;gain.gain.value=.9;source.connect(gain);gain.connect(master);source.start();
      }
    } catch(_) { /* Unsupported or interrupted audio must not break gameplay. */ }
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
  async function start(){
    if(pending)return;pending=true;button.disabled=true;
    try{await sounds.enable();if(!alive||!soundWanted)sounds.disable()}
    catch(_){if(alive)button.textContent='효과음 켜기 · 터치'}
    finally{pending=false;button.disabled=false;if(alive&&sounds.isEnabled())render()}
  }
  button.addEventListener('click',()=>{if(pending)return;if(sounds.isEnabled()){soundWanted=false;sounds.disable();render()}else{soundWanted=true;start()}});
  render();
  // A suspended context may keep resume() pending until a user gesture; never lock the retry button.
  if(soundWanted && (gesturePrimed || navigator.userActivation?.hasBeenActive || sounds.isEnabled()))start();
  return ()=>{alive=false;sounds.disable()};
}
