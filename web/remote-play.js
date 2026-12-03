// The laptop owns the player session; the paired phone sends input directly to the server.
window.remoteControllerConnected = false;
window.remoteMotionReady = false;
let remoteFrame = null, remoteBindingKey = null, directBound = false, activeGame = null;
function notifyControllerGame() {
  if (directBound && remoteFrame && activeGame) remoteFrame.contentWindow.postMessage({type: 'set_remote_game', game: activeGame}, location.origin);
}

ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.type === 'join_ok' && !remoteFrame) {
    remoteBindingKey = message.data && message.data.remote_bind_key;
    document.querySelector('#player-waiting .waiting-tip').textContent = '먼저 휴대폰을 연결한 뒤 호스트가 게임을 시작해요.';
    remoteFrame = document.createElement('iframe');
    remoteFrame.title = '휴대폰 컨트롤러 연결';
    remoteFrame.src = '/remote-display';
    remoteFrame.style.cssText = 'display:block;width:100%;height:720px;border:0;margin-top:16px';
    document.getElementById('player-waiting').appendChild(remoteFrame);
  } else if (['return_lobby', 'match_cancelled', 'match_error', 'game_cancelled'].includes(message.type)) {
    activeGame = null; window.remoteMotionReady = false;
  } else if (message.type === 'remote_motion_update' && activeGame === 'red_light' && directBound) {
    window.remoteMotionReady = message.data && message.data.ready === true;
  } else if (message.type === 'round_start') {
    const game = message.data && message.data.game_id;
    activeGame = game;
    window.remoteMotionReady = false;
    notifyControllerGame();
    if (game === 'tilt_ball') {
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '휴대폰 기울기 센서 또는 방향 버튼으로 공을 움직여 미로를 통과하세요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰 연결 상태를 확인한 뒤 준비 완료를 누르세요.';
    } else if (game === 'monster_escape') {
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '휴대폰 조이스틱으로 이동하고 벽 넘기 버튼을 사용하세요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰 연결 상태를 확인한 뒤 준비 완료를 누르세요.';
    } else if (game === 'ring_flight') {
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '휴대폰을 기울여 비행하며 링을 통과하세요. 필요하면 터치 조작으로 바꿀 수 있어요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰을 연결하고 가로로 잡은 뒤 준비 완료를 누르세요.';
    } else if (game === 'finger_shoot') {
      const rules = document.getElementById('guide-rules');
      rules.replaceChildren();
      for (const text of ['나머지 손가락을 접고 검지를 편 채 노트북 카메라에 보여 조준하세요.', '검지를 구부리거나 주먹을 쥐어 발사해요. 휴대폰 발사 버튼도 사용할 수 있어요.', '노란 표적은 2점, 해골은 -1점이에요.']) {
        const item = document.createElement('li'); item.textContent = text; rules.appendChild(item);
      }
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '준비 완료를 누르고 노트북 카메라를 허용하세요. 밝은 곳에서 손 전체가 화면에 들어오게 해 주세요.';
    } else if (game === 'red_light') {
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '초록불에는 휴대폰을 흔들고 빨간불에는 멈추세요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰에서 흔들기 센서를 켜고 준비 완료를 누르세요.';
    } else {
      document.getElementById('msg').textContent = '이 게임의 원격 컨트롤러는 아직 지원하지 않아요.';
    }
  }
});
window.addEventListener('message', event => {
  if (!remoteFrame || event.origin !== location.origin || event.source !== remoteFrame.contentWindow) return;
  const message = event.data;
  if (!message || message.source !== 'remote-controller') return;
  if (message.type === 'display_ready' && remoteBindingKey) {
    remoteFrame.contentWindow.postMessage({type: 'bind_remote', key: remoteBindingKey}, location.origin);
    remoteBindingKey = null;
  } else if (message.type === 'direct_bound') {
    directBound = true;
    notifyControllerGame();
  } else if (message.type === 'controller_connected') {
    window.remoteControllerConnected = directBound;
  } else if (message.type === 'controller_disconnected' || message.type === 'bind_error') {
    window.remoteControllerConnected = false;
    window.remoteMotionReady = false;
  }
});
ws.addEventListener('close', () => {
  window.remoteControllerConnected = false;
  window.remoteMotionReady = false;
  if (remoteFrame) remoteFrame.remove();
});
