function setupRedLightPlayerUI(ws, role, getName, guide) {
  setupRedLightResult(ws, role, getName);
  setupRedLightArena(ws, role, getName);
  if (window.REMOTE_CONTROLLER_MODE && guide) {
    let pose, active=false, epoch=0, practice=false;
    const panel=document.createElement('div');panel.hidden=true;panel.style.cssText='position:fixed;bottom:8px;left:8px;z-index:9999;background:white;padding:8px;border-radius:8px';document.body.append(panel);
    function positionPanel(live){Object.assign(panel.style,{top:live?'88px':'auto',right:live?'8px':'auto',bottom:live?'auto':'8px',left:live?'auto':'8px'});}
    ws.addEventListener('message',async event=>{const m=JSON.parse(event.data);if(m.type==='round_start'){active=m.data?.game_id==='red_light';practice=m.data?.practice===true;positionPanel(false);panel.hidden=!active;if(active&&!pose){const token=++epoch;try{const mod=await import('/game-assets/red_light/pose-client.mjs');if(token===epoch&&active)pose=mod.attachPose(ws,panel);}catch(e){panel.textContent='웹캠 모듈 로딩 실패';}}else if(!active){epoch++;pose?.stop();}}else if(m.type==='practice_end'){practice=false;}else if(m.type==='state'&&active&&!practice){positionPanel(true);}else if(m.type==='eliminated'&&!practice&&active&&m.data?.name===getName()){active=false;epoch++;panel.hidden=true;pose?.stop();}else if(['game_over','round_result','return_lobby','match_cancelled','match_error','game_cancelled'].includes(m.type)){active=false;epoch++;panel.hidden=true;pose?.stop();}});
    ws.addEventListener('close',()=>{active=false;epoch++;panel.hidden=true;pose?.stop();});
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
      if (!pose?.ready()) return {ok:false,message:"노트북 웹캠을 켜 주세요."};
      return {ok:true};
    });
  }
}
