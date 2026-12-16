// BGM stays independent from effects. Volume follows the hidden fuse, never individual beeps.
const baseVolume=.22, dangerVolume=.16;
let music, currentVolume=baseVolume, targetVolume=baseVolume, musicWanted;
function getMusic() {
  if (!music && window.PartyAudio) {
    music = window.PartyAudio('/game-assets/bomb_friend/', {
      bgm: {file:'bgm.mp3', loop:true, volume:baseVolume, group:'music'}
    });
    musicWanted = !music.isMuted('music');
  }
  return music;
}
export async function primeMusic() {
  const audio = getMusic();
  if (audio && musicWanted) {
    audio.preload('bgm');
    audio.enable();
  }
}
export function setMusicDanger(remaining){const safe=Math.max(0,Math.min(1,remaining/15));targetVolume=dangerVolume+(baseVolume-dangerVolume)*safe}
export function relaxMusic(){targetVolume=baseVolume}
export function advanceMusic(dt){currentVolume+=(targetVolume-currentVolume)*(1-Math.exp(-2*Math.max(0,Math.min(.1,dt))));
  if (playing) music.play('bgm',currentVolume);
}
let playing=false;
export function setupMusicButton(button) {
  const audio = getMusic();
  currentVolume=targetVolume=baseVolume;
  function update() {
    playing=!!audio && musicWanted;
    if (playing) {
      audio.enable();
      audio.play('bgm',currentVolume);
    } else audio?.pause('bgm');
    button.textContent=playing?'BGM 끄기':'BGM 켜기';
    button.setAttribute('aria-pressed',String(playing));
  }
  function toggle() {
    musicWanted=!musicWanted;
    audio?.setMuted('music',!musicWanted,false);
    update();
  }
  button.addEventListener('click',toggle);
  update();
  return () => {
    button.removeEventListener('click',toggle);
    playing=false;
    audio?.stopAll();
  };
}
