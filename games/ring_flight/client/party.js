function setupRingFlight(ws, role, getName, guide) {
  const host = role === 'host';
  const remote = !host && !!window.REMOTE_CONTROLLER_MODE;
  const panel = document.createElement('section');
  panel.style.cssText = 'position:fixed;inset:0;z-index:35;background:#0c1a26;color:#e0ffff;padding:1rem;overflow:auto;font:18px system-ui';
  panel.hidden = true;
  document.body.append(panel);
  let frame, token, audio, course, remoteWarning, mapName='바람 협곡', practice=false;

  function stop() {
    token = null;
    practice = false;
    panel.className = "";
    frame?.contentWindow?.flightView?.dispose();
    frame?.remove();
    frame = null;
    remoteWarning = null;
    audio?.stopAll();
    audio = null;
    panel.replaceChildren();
    panel.hidden = true;
  }

  function prepare(theme='sunny') {
    stop();
    if (host) return;
    frame = document.createElement('iframe');
    frame.allow = 'accelerometer; gyroscope; autoplay';
    frame.title = '링 플라이트 조종석';
    frame.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0';
    const safeTheme = ['sunny','snow','rain'].includes(theme) ? theme : 'sunny';
    frame.src = '/game-assets/ring_flight/index.html?theme='+encodeURIComponent(safeTheme);
    panel.append(frame);
    if (remote) {
      remoteWarning = document.createElement('p');
      remoteWarning.textContent = '휴대폰 연결을 확인해 주세요. 오른쪽 위에서 새 QR을 만들 수 있어요.';
      remoteWarning.style.cssText = 'position:absolute;z-index:2;top:12%;left:50%;transform:translateX(-50%);max-width:calc(100% - 32px);padding:12px 18px;border:1px solid #e2b66f;border-radius:10px;background:#20282e;color:#fff;font:14px system-ui;text-align:center';
      remoteWarning.hidden = true;
      panel.append(remoteWarning);
    }
    audio = PartyAudio('/game-assets/ring_flight/audio/', Object.fromEntries(
      ['engine','rail','wind'].map(name => [name,{file:name+'.wav',group:'effects',loop:true}])
    ));
  }

  guide?.register('ring_flight', async () => {
    const view = frame?.contentWindow?.flightView;
    if (!view) return {ok:false,message:'조종석을 불러오는 중이거나 WebGL을 실행할 수 없어요. 잠시 뒤 다시 눌러 주세요.'};
    if (remote && !window.remoteControllerConnected) return {ok:false,message:'먼저 휴대폰 컨트롤러를 연결해 주세요.'};
    audio.enable();
    if (remote) view.prepareRemote();
    else await view.prepare();
    return {ok:true};
  });

  function element(tag,cls,text) {
    const node=document.createElement(tag);
    node.className=cls;
    if(text!==undefined)node.textContent=text;
    return node;
  }

  function showLive(data) {
    const rows=Object.entries(data.players).map(([name,p])=>{
      const state=p.left?'이탈':p.finish!=null?'완주':Math.round(Math.max(0,p.s))+' m';
      return element('p','',name+'　'+p.hits+'/42　'+state);
    });
    panel.replaceChildren(element('h2','','링 플라이트 · '+mapName),...rows);
  }

  function showResult(data) {
    const card=element('article','rf-report');
    const heading=element('h2','rf-title','링 플라이트 결과');
    const grid=element('div','rf-layout');
    const winners=data.ranking.filter(name=>data.ranks[name]===1);
    const mine=host?null:getName();
    const focus=data.players[mine] && !host?mine:winners[0];
    const ties=rank=>Object.values(data.ranks).filter(value=>value===rank).length>1;
    const place=rank=>rank==null?'이탈':(ties(rank)?'공동 ':'')+rank+'위';
    const summary=element('div','rf-summary');
    if(focus!=null){
      const count=data.players[focus].hits;
      const gauge=element('div','rf-gauge');
      gauge.style.backgroundImage='conic-gradient(from 210deg,#73f3d4 '+(count/42*100)+'%,#29404b 0)';
      const dial=element('div','rf-dial');
      dial.append(element('strong','',String(count)),element('small','','통과 링 / 42'));
      gauge.append(dial);
      const detail=element('div','rf-detail');
      detail.append(element('small','',host?'이번 비행 우승':'내 비행 결과'),
        element('strong','',host?winners.join(' · '):place(data.ranks[focus])),
        element('span','',host?place(1):focus));
      summary.append(gauge,detail);
    }
    const list=element('ol','rf-roster');
    for(const name of data.ranking){
      const row=element('li','rf-row'+(name===mine?' rf-mine':''));
      const who=element('div','rf-who');
      who.append(element('strong','',name),element('small','',data.players[name].hits+' / 42 링'));
      if(name===mine)who.append(element('small','rf-me','나'));
      row.append(element('b','rf-place'+(data.ranks[name]===1?' rf-first':''),place(data.ranks[name])),
        who,element('b','rf-points','+'+data.scores[name].toLocaleString('ko-KR')+'점'));
      list.append(row);
    }
    grid.append(summary,list);
    card.append(heading,grid,element('p','rf-foot','잠시 후 대회 점수판으로 이동해요.'));
    panel.replaceChildren(card);
  }

  ws.addEventListener('message', event => {
    const {type,data={}} = JSON.parse(event.data);
    if (type==='round_start') {
      if (data.game_id==='ring_flight') {
        const gameData=data.game_data || {};
        mapName=typeof gameData.map_name==='string' ? gameData.map_name : '바람 협곡';
        prepare(gameData.theme);course=gameData.rings;
        practice=!!data.practice;
      } else stop();
    } else if (type==='flight_practice_start' && practice) {
      token=data.token;
      panel.className=host || remote ? 'rf-practice rf-practice-shared' : 'rf-practice';
      panel.hidden=false;
    } else if (type==='practice_end' && practice) {
      token=null; practice=false; panel.hidden=true; panel.className='';
      audio?.stopAll();
    } else if (type==='flight_start') {
      token=data.token;
      panel.hidden=false;
    } else if (type==='flight_state' && token) {
      if (host) showLive(data);
      else {
        const view=frame?.contentWindow?.flightView;
        const pilot=data.players[getName()];
        if (remoteWarning && pilot) remoteWarning.hidden = practice || window.remoteControllerConnected || pilot.finish != null;
        if (!view || !pilot) return;
        if (remote) view.prepareRemote();
        const input=view.sync(pilot,audio,course);
        if (!remote && !pilot.left && pilot.finish==null && ws.readyState===WebSocket.OPEN)
          ws.send(JSON.stringify({type:'flight_input',data:{...input,token}}));
      }
    } else if (type==='flight_over') {
      stop();panel.hidden=false;showResult(data);
    } else if (['round_result','match_error','match_cancelled','game_cancelled','match_over','return_lobby'].includes(type)) stop();
  });
  ws.addEventListener('close',stop);
  window.addEventListener('pagehide',stop);
}
