// The laptop owns the player session; the paired phone sends input directly to the server.
window.remoteControllerConnected = false;
window.remoteMotionReady = false;
let remoteFrame = null, remoteBindingKey = null, directBound = false, phonePaired = false, everConnected = false, displayUsable = true, activeGame = null;
const remoteUi=createRemoteConnectionUi({doc:document,origin:location.origin,requestCode(requestId,force){
  if(!remoteFrame || !displayUsable || !directBound || ws.readyState!==WebSocket.OPEN)return false;
  remoteFrame.contentWindow.postMessage({type:'request_pairing',request_id:requestId,force:force===true},location.origin);return true;
}});
function setWaitingTip(text){const tip=document.querySelector('#player-waiting .waiting-tip');if(tip)tip.textContent=text;}
function markPhoneConnected(){
  if(!directBound || !phonePaired)return;
  setWaitingTip('휴대폰이 연결됐어요. 호스트가 게임을 시작할 때까지 기다려 주세요.');
  window.remoteControllerConnected=true;remoteUi.connected(everConnected);everConnected=true;
}
function notifyControllerGame() {
  if (directBound && remoteFrame && activeGame) remoteFrame.contentWindow.postMessage({type: 'set_remote_game', game: activeGame}, location.origin);
}

ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.type === 'join_ok' && !remoteFrame) {
    remoteBindingKey = message.data && message.data.remote_bind_key;
    setWaitingTip('먼저 휴대폰을 연결한 뒤 호스트가 게임을 시작해요.');
    remoteFrame = document.createElement('iframe');
    remoteFrame.title = '휴대폰 컨트롤러 연결';
    // A new URL prevents an older cached pairing iframe from producing a stale first QR.
    remoteFrame.src = '/remote-display?ui=20261206';
    remoteFrame.style.cssText = 'display:block;width:100%;height:540px;border:0';
    document.getElementById('player-waiting').classList?.add('remote-pairing');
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
    if(directBound && !phonePaired)remoteUi.notConnected();
    if (game === 'tilt_ball') {
      if (message.data.practice) return;
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '휴대폰 기울기 센서 또는 방향 버튼으로 공을 움직여 미로를 통과하세요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰 연결 상태를 확인한 뒤 준비 완료를 누르세요.';
    } else if (game === 'bomb_friend') {
      if (message.data.practice) return;
      const rules = document.getElementById('guide-rules');
      rules.replaceChildren();
      for (const text of ['휴대폰 조이스틱으로 이동하고 던지기 버튼으로 폭탄을 던지세요.', '발밑 원은 5초 보유 제한이에요. 원이 사라지기 전에 던지세요.', '폭탄 깜빡임과 경고음은 폭발 임박 신호예요. 발밑 원이 남아도 폭탄 자체 시간이 끝나면 터질 수 있어요.']) {
        const item = document.createElement('li'); item.textContent = text; rules.appendChild(item);
      }
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰 연결 상태를 확인한 뒤 준비 완료를 누르세요.';
    } else if (game === 'monster_escape') {
      if (message.data.practice) return; // Preserve full instructions beside live practice.
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '휴대폰 조이스틱으로 이동하고 벽 넘기 버튼을 사용하세요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰 연결 상태를 확인한 뒤 준비 완료를 누르세요.';
    } else if (game === 'ring_flight') {
      if (message.data.practice) return;
      const rules = document.getElementById('guide-rules');
      const instruction = document.createElement('li');
      instruction.textContent = '휴대폰을 기울여 비행하며 링을 통과하세요. 필요하면 터치 조작으로 바꿀 수 있어요.';
      rules.replaceChildren(instruction);
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = '휴대폰을 연결하고 가로로 잡은 뒤 준비 완료를 누르세요.';
    } else if (game === 'finger_shoot') {
      const rules = document.getElementById('guide-rules');
      rules.replaceChildren();
      for (const text of ['나머지 손가락을 접고 검지를 편 채 노트북 카메라에 보여 조준하세요.', '검지만 살짝 구부려 발사해요. 휴대폰 발사 버튼도 사용할 수 있어요.', '노란 표적은 2점, 해골은 -1점이에요.']) {
        const item = document.createElement('li'); item.textContent = text; rules.appendChild(item);
      }
      if (message.data.practice) {
        rules.lastElementChild.remove();
        for (const [kind, label, score] of [['normal','일반 표적','+1점'],['gold','황금 표적','+2점'],['skull','해골 표적','-1점']]) {
          const item = document.createElement('li'); item.className = 'fs-guide-score';
          const icon = document.createElement('span'); icon.className = 'fs-score-icon ' + kind; icon.textContent = kind === 'skull' ? '☠' : '';
          const name = document.createElement('strong'); name.textContent = label;
          const value = document.createElement('b'); value.textContent = score;
          item.append(icon, name, value); rules.appendChild(item);
        }
      }
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = message.data.practice ? '오른쪽 아래 카메라 켜기 버튼으로 연습하세요. 밝은 곳에서 손 전체가 화면에 들어오게 해 주세요.' : '준비 완료를 누르고 노트북 카메라를 허용하세요. 밝은 곳에서 손 전체가 화면에 들어오게 해 주세요.';
    } else if (game === 'sword_parry') {
      const rules = document.getElementById('guide-rules');
      rules.replaceChildren();
      for (const text of ['폰을 칼처럼 휘둘러 몰려오는 해골과 좀비를 베어요.', '좌우로 휘두르면 앞의 적을 옆으로 쓸어 베고, 위·아래는 가운데 적을 멀리서 베요.', '적이 몸에 닿으면 -15점! 여러 명을 한 번에 베면 보너스예요.']) {
        const item = document.createElement('li'); item.textContent = text; rules.appendChild(item);
      }
      const tip = document.querySelector('#guide-extra .guide-tip');
      if (tip) tip.textContent = message.data.practice ? '폰 윗면은 위로, 화면은 내 왼쪽으로 쥐고 4초 기다리면 기준이 잡혀요. 그 뒤 칼끝을 기울여 걸어오는 적을 베어 연습하세요.' : '휴대폰에서 센서를 켠 뒤 준비 완료를 누르세요. 시작 전 앞 4초 동안 윗면을 위로 세우고 화면을 내 왼쪽으로 향해 가만히 있어요.';
    } else if (game === 'color_hunt') {
      return;
    } else if (game === 'red_light') {
      if (message.data.practice) return;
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
  if(message.type==='display_disconnected'){
    displayUsable=false;directBound=false;phonePaired=false;window.remoteControllerConnected=false;window.remoteMotionReady=false;
    setWaitingTip('휴대폰 연결 창이 끊겼어요. 호스트에게 알려 주세요.');
    remoteUi.terminal('휴대폰 연결 창이 끊겼어요. 대회 중에는 새로고침하지 말고 호스트에게 알려 주세요. 대회가 끝나면 노트북을 새로고침해 다시 참가해 주세요.');
    return;
  }
  if(!displayUsable)return;
  if (message.type === 'display_height' && Number.isFinite(message.height)) {
    remoteFrame.style.height = Math.max(100, Math.min(1200, Math.ceil(message.height) + 2)) + 'px';
  } else if (message.type === 'display_ready' && remoteBindingKey) {
    remoteFrame.contentWindow.postMessage({type: 'bind_remote', key: remoteBindingKey}, location.origin);
    remoteBindingKey = null;
  } else if (message.type === 'direct_bound') {
    directBound = true;
    notifyControllerGame();
    if(phonePaired)markPhoneConnected();else if(activeGame)remoteUi.notConnected();
  } else if (message.type === 'controller_connected') {
    remoteFrame.style.height='116px';phonePaired=true;markPhoneConnected();
  } else if (message.type === 'controller_disconnected') {
    remoteFrame.style.height='540px';phonePaired=false;window.remoteControllerConnected=false;window.remoteMotionReady=false;
    setWaitingTip('휴대폰 연결이 끊겼어요. 새 QR 코드로 다시 연결해 주세요.');
    if(everConnected)remoteUi.disconnected();else if(activeGame && directBound)remoteUi.notConnected();
  } else if(message.type==='pairing_code') {
    remoteUi.codeReceived(message.code,message.expires_in,message.request_id);
  } else if(message.type==='pairing_refresh_error') {
    remoteUi.error(message.message,message.request_id);
  } else if(message.type==='bind_error') {
    displayUsable=false;directBound=false;window.remoteControllerConnected=false;window.remoteMotionReady=false;
    remoteUi.terminal('휴대폰 연결 창을 참가자에 연결하지 못했어요. 대회 중에는 호스트에게 알려 주세요. 대회가 끝나면 노트북을 새로고침해 다시 참가해 주세요.');
  }
});
ws.addEventListener('close', () => {
  window.remoteControllerConnected = false;
  window.remoteMotionReady = false;directBound=false;phonePaired=false;displayUsable=false;
  setWaitingTip('노트북의 서버 연결이 끊겼어요. 호스트에게 알려 주세요.');
  if (remoteFrame) {remoteFrame.remove();remoteFrame=null;}
  remoteUi.terminal('노트북의 서버 연결이 끊겼어요. 대회 중에는 재참가할 수 없으니 호스트에게 알리고 대회가 끝나면 노트북을 새로고침해 다시 참가해 주세요.');
});
