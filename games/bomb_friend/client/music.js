// BGM stays independent from effects. Volume follows the hidden fuse, never individual beeps.
const baseVolume=.22, dangerVolume=.16;
let track=null,currentVolume=baseVolume,targetVolume=baseVolume,musicWanted=true,priming=null;
function getTrack(){if(!track){track=new Audio(new URL('./bgm.mp3',import.meta.url));track.preload='auto';track.loop=true;track.volume=currentVolume}return track}
export function primeMusic(){
  if(!musicWanted||priming)return priming;
  const audio=getTrack();if(!audio.paused)return Promise.resolve();
  audio.volume=0;
  // Called directly in the real start/ready gesture; it remains silent during the guide.
  priming=audio.play().then(()=>{audio.pause();audio.currentTime=0}).catch(()=>{}).finally(()=>{audio.volume=currentVolume;priming=null});
  return priming;
}
export function setMusicDanger(remaining){const safe=Math.max(0,Math.min(1,remaining/15));targetVolume=dangerVolume+(baseVolume-dangerVolume)*safe}
export function relaxMusic(){targetVolume=baseVolume}
export function advanceMusic(dt){currentVolume+=(targetVolume-currentVolume)*(1-Math.exp(-2*Math.max(0,Math.min(.1,dt))));if(track&&!priming)track.volume=currentVolume}
export function setupMusicButton(button){
  const audio=getTrack();let pending=false,alive=true;
  function render(){const on=!audio.paused;button.textContent=on?'BGM 끄기':'BGM 켜기';button.setAttribute('aria-pressed',String(on))}
  async function start(){
    if(pending)return;pending=true;button.disabled=true;
    try{if(priming)await priming;if(!alive||!musicWanted)return;await audio.play();if(!alive||!musicWanted)audio.pause()}
    catch(_){if(alive)button.textContent='BGM 켜기 · 터치'}
    finally{pending=false;button.disabled=false;if(alive&&!audio.paused)render()}
  }
  button.addEventListener('click',()=>{if(pending)return;if(!audio.paused){musicWanted=false;audio.pause();render()}else{musicWanted=true;start()}});
  render();if(musicWanted)start();
  return ()=>{alive=false;audio.pause()};
}
