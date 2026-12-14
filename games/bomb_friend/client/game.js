function setupBombFriend(ws,role,getName){
  const host=role==='host',remote=!host&&!!window.REMOTE_CONTROLLER_MODE;
  let root=null,controller=null,loading=null,epoch=0,latest=null,playing=false,keys=new Set(),timer=null;
  const entry=document.querySelector('script[data-game-ui="bomb_friend"]');
  const moduleUrl=new URL('arena2d-controller.js',entry.src).href;
  let audioModule=null,activeBomb=false,practice=false;
  import(moduleUrl).then(m=>{audioModule=m}).catch(()=>{});
  document.addEventListener('click',event=>{
    if((host&&event.target.closest('#start'))||(!host&&activeBomb&&event.target.closest('#guide-ready')))audioModule?.primeBombAudio();
  },true);
  function send(type,data={}){if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type,data}))}
  function move(){if(!playing||host||remote)return;const x=(keys.has('arrowright')||keys.has('d')?1:0)-(keys.has('arrowleft')||keys.has('a')?1:0),z=(keys.has('arrowdown')||keys.has('s')?1:0)-(keys.has('arrowup')||keys.has('w')?1:0);send('bomb_move',{x,z})}
  function cleanup(){epoch++;playing=false;clearInterval(timer);timer=null;keys.clear();controller?.stop();controller=null;loading=null;latest=null;if(root){root.remove();root=null}}
  function ensure(){
    if(loading)return loading;const version=epoch;
    root=document.createElement('section');root.className='bf-screen';root.classList.toggle('bf-practice',practice);root.classList.toggle('bf-shared',host||remote);
    root.innerHTML='<div class="bf-wrap"><div class="bf-head"><h1>💣 폭탄 친구</h1><div><button data-music>BGM 켜기</button><button data-sound>효과음 켜기</button></div></div><div class="bf-status"><span data-status>준비 중</span><span class="bf-map" data-map></span><span aria-hidden="true"></span></div><div class="bf-stage"><canvas width="800" height="600" aria-label="폭탄 경기장"></canvas></div><div class="bf-aim" data-aim hidden>점선: 예상 경로 · 원: 예상 착지</div><div class="bf-control" hidden><button class="bf-throw" data-throw>던지기</button><span data-hint>방향키 또는 WASD로 이동 · 스페이스로 던지기</span></div><p class="bf-result" data-result></p></div>';
    if(practice){root.querySelector('h1').textContent+=' · 연습';root.querySelector('[data-music]').hidden=true;}
    document.body.appendChild(root);const localRoot=root;
    const throwButton=root.querySelector('[data-throw]');
    throwButton.addEventListener('click',()=>send('bomb_throw'));
    loading=import(moduleUrl).then(m=>{
      if(version!==epoch)return;
      controller=m.connectBombArena2D({canvas:localRoot.querySelector('canvas'),status:localRoot.querySelector('[data-status]'),mapLabel:localRoot.querySelector('[data-map]'),soundButton:localRoot.querySelector('[data-sound]'),musicButton:localRoot.querySelector('[data-music]'),viewer:getName(),prefer3d:true,practice});
      localRoot.dataset.renderMode=controller.mode;if(latest)controller.receive(latest);
    }).catch(()=>{if(version===epoch)localRoot.querySelector('[data-status]').textContent='화면을 불러오지 못했어요.'});
    return loading;
  }
  window.addEventListener('keydown',e=>{if(!playing||host||remote)return;const k=e.key.toLowerCase();if(['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k))e.preventDefault();keys.add(k);if(e.code==='Space'&&!e.repeat)send('bomb_throw');move()});
  window.addEventListener('keyup',e=>{keys.delete(e.key.toLowerCase());move()});window.addEventListener('blur',()=>{keys.clear();move()});
  ws.addEventListener('message',event=>{
    const msg=JSON.parse(event.data),data=msg.data||{};
    if(msg.type==='round_start'){cleanup();activeBomb=data.game_id==='bomb_friend';practice=activeBomb&&data.practice===true;return}
    if(['return_lobby','match_cancelled','match_error','round_result','match_over','game_cancelled'].includes(msg.type)){cleanup();activeBomb=false;return}
    if(msg.type==='practice_end'){if(practice)cleanup();practice=false;return}
    if(msg.type==='countdown' && activeBomb){ensure();return}
    if(msg.type==='bomb_state'||(msg.type==='practice_bomb_state'&&practice)){
      latest=data;playing=data.phase==='playing'||data.phase==='exploding';if(!root)ensure();else if(controller)controller.receive(data);
      if(!host&&!remote&&!timer)timer=setInterval(move,100);
      if(root){root.querySelector('[data-aim]').hidden=!(data.phase==='playing'&&data.bomb?.mode==='held'&&data.remaining>0);const me=data.players?.[getName()];root.querySelector('.bf-control').hidden=host||remote||data.phase!=='playing'||!me?.alive;root.querySelector('[data-throw]').disabled=data.phase!=='playing'||!me?.alive||data.bomb?.mode!=='held'||data.bomb?.holder!==getName()||data.remaining<=0;root.classList.toggle('bf-carrying',data.phase==='playing'&&me?.alive&&data.bomb?.mode==='held'&&data.bomb?.holder===getName())}
    }else if(msg.type==='bomb_over'){
      playing=false;if(root){root.querySelector('[data-result]').textContent=data.winners?.length?`🏆 ${data.winners.join(' · ')} 우승!`:'생존자가 없어요';root.querySelector('[data-throw]').disabled=true;root.querySelector('.bf-control').hidden=true;root.querySelector('[data-aim]').hidden=true}
    }
  });
}
