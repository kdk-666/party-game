// Presentation state only: game input and camera handling remain in their game controllers.
function createControllerUi({root, header, gameLabel, phaseLabel, playerLabel, waiting, finished, finishTitle, onWaiting}) {
  const titles = {tilt_ball:'공 굴리기', monster_escape:'좀비 피하기', ring_flight:'링 플라이트', red_light:'무궁화 꽃이 피었습니다', color_hunt:'컬러헌트', finger_shoot:'손가락 사격'};
  const labels = {waiting:'대기 중', prepare:'게임 준비', starting:'곧 시작', playing:'게임 진행 중', finished:'게임 종료'};
  let connected = false, currentGame = 'waiting', state = {phase:'waiting', game:null, seq:-1};
  titles.sword_parry = '검 패링';   // 다른 게임 제목 줄과 겹치지 않게 따로 추가
  function render() {
    const idle = connected && currentGame === 'waiting';
    const relevant = state.game === currentGame && currentGame !== 'waiting';
    const phase = relevant ? state.phase : (idle ? 'waiting' : 'prepare');
    const end = connected && relevant && phase === 'finished' && currentGame !== 'color_hunt';
    root.dataset.controllerPhase = end ? 'finished' : phase;
    root.dataset.controllerGame = currentGame;
    header.hidden = !connected || idle;
    waiting.hidden = !idle;
    finished.hidden = !end;
    gameLabel.textContent = titles[currentGame] || '게임 컨트롤러';
    phaseLabel.textContent = labels[phase] || '게임 준비';
    finishTitle.textContent = (titles[currentGame] || '게임') + ' 종료';
  }
  function setPhase(next) {
    if (!next || !Number.isSafeInteger(next.seq) || next.seq <= state.seq || !Object.prototype.hasOwnProperty.call(labels, next.phase)) return false;
    state = {phase:next.phase, game:typeof next.game === 'string' ? next.game : null, seq:next.seq};
    if (connected && next.phase === 'waiting') onWaiting();
    render();
    return true;
  }
  return {
    connect(name, phase) {
      connected = true; currentGame = 'waiting'; state = {phase:'waiting',game:null,seq:-1};
      playerLabel.textContent = typeof name === 'string' && name ? name : '플레이어';
      setPhase(phase); render();
    },
    disconnect() { connected = false; currentGame = 'waiting'; state = {phase:'waiting',game:null,seq:-1}; render(); },
    setMode(game) { currentGame = typeof game === 'string' ? game : 'waiting'; render(); },
    isFinished(game) { return state.phase === 'finished' && state.game === game; },
    setPhase,
  };
}
