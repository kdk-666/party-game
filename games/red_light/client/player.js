function setupRedLightPlayerUI(ws, role, getName, guide) {
  setupRedLightResult(ws, role, getName);
  setupRedLightArena(ws, role, getName);
  if (window.REMOTE_CONTROLLER_MODE && guide) {
    let queryId = 0, pending = null;
    function finish(value) {
      if (!pending) return;
      const current = pending; pending = null; clearTimeout(current.timer); current.resolve(value);
    }
    ws.addEventListener('message', event => {
      if (!pending) return;
      let message;
      try { message = JSON.parse(event.data); } catch (_) { return; }
      if (message.type === 'remote_motion_status' && message.data?.id === pending.id) finish(message.data.ready === true);
    });
    ws.addEventListener('close', () => finish(null));
    guide.register('red_light', async () => {
      if (!window.remoteControllerConnected) return {ok:false, message:'먼저 휴대폰 컨트롤러를 연결해 주세요.'};
      if (ws.readyState !== WebSocket.OPEN) return {ok:false, message:'서버 연결을 확인해 주세요.'};
      finish(null);
      const id = queryId = (queryId + 1) % 2147483647;
      const ready = await new Promise(resolve => {
        pending = {id, resolve, timer: setTimeout(() => finish(null), 2000)};
        try { ws.send(JSON.stringify({type:'remote_motion_query', data:{id}})); } catch (_) { finish(null); }
      });
      if (ready === null) return {ok:false, message:'센서 상태를 확인하지 못했어요. 연결을 확인하고 다시 눌러 주세요.'};
      window.remoteMotionReady = ready;
      if (!ready) return {ok:false, message:'휴대폰에서 흔들기 센서를 켜고 다시 눌러 주세요.'};
      return {ok:true};
    });
  }
}
