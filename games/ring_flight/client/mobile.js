export function mobileControls(){
  const el=id=>document.getElementById(id);
  const state={active:false,turn:0,climb:0};
  const neutral=()=>{state.turn=0;state.climb=0;};
  let mode='', baseline=null, rotation=null, timer, attempt=0, pointer=null;
  const angle=()=>screen.orientation?.angle ?? window.orientation ?? 0;
  const clamp=x=>Math.max(-1,Math.min(1,x));
  function axis(d){return Math.abs(d)<2?0:clamp((d-Math.sign(d)*2)/23);}
  function stop(){
    attempt++;clearTimeout(timer);neutral();baseline=null;mode='';pointer=null;
    state.active=false;window.removeEventListener('deviceorientation',orientation);
    el('knob').style.transform='';el('pad').hidden=true;el('zero').hidden=true;
  }
  function fly(which){
    mode=which;state.active=true;
    el('pad').hidden=which!=='touch';el('zero').hidden=which!=='tilt';
    el('controls').textContent=which==='tilt'?'터치 조종':'기울기 조종';
    el('inputMode').textContent=which==='tilt'?'기울기 조종':'터치 조종 · 위로 밀면 상승';
  }
  function orientation(e){
    if(!Number.isFinite(e.beta)||!Number.isFinite(e.gamma))return;
    const a=angle()*Math.PI/180,b=e.beta*Math.PI/180,g=e.gamma*Math.PI/180;
    const right=Math.sin(g)*Math.cos(b), down=Math.sin(b);
    const x=Math.asin(clamp(right*Math.cos(a)+down*Math.sin(a)))*180/Math.PI;
    // Both gravity components distinguish the two sides of vertical.
    const top=down*Math.cos(a)-right*Math.sin(a);
    const normal=Math.cos(b)*Math.cos(g);
    const y=Math.atan2(top,normal)*180/Math.PI;
    if(!baseline||rotation!==angle()){baseline={x,y};rotation=angle();}
    clearTimeout(timer);if(mode!=='tilt')fly('tilt');
    const pitchDelta=((y-baseline.y+540)%360)-180;
    state.turn=axis(x-baseline.x);
    state.climb=axis(pitchDelta);
    const label=state.climb>0?'상승':state.climb<0?'하강':'중립';
    el('inputMode').textContent='기울기 조종 · '+label;
  }
  function startTouch(){stop();fly('touch');}
  async function startTilt(){
    stop();
    const token=attempt;
    try{
      const sensor=window.DeviceOrientationEvent;
      if(!isSecureContext || !sensor)return startTouch();
      if(sensor.requestPermission && await sensor.requestPermission()!=='granted'){
        if(token===attempt)startTouch();
        return;
      }
      if(token!==attempt)return;
      mode='pending';
      window.addEventListener('deviceorientation',orientation);
      timer=setTimeout(startTouch,3500);
    }catch{if(token===attempt)startTouch();}
  }
  el('controls').onclick=()=>mode==='touch'?startTilt():startTouch();
  let feedbackTimer;
  el('zero').onclick=()=>{
    if(mode!=='tilt')return;
    baseline=null;neutral();
    el('zero').setAttribute('data-set','yes');
    clearTimeout(feedbackTimer);
    feedbackTimer=setTimeout(()=>el('zero').setAttribute('data-set','no'),500);
  };
  const pad=el('pad');
  function drag(e){
    if(e.pointerId!==pointer)return;
    const r=pad.getBoundingClientRect();
    state.turn=clamp((e.clientX-r.left-r.width/2)/32);
    state.climb=clamp((r.top+r.height/2-e.clientY)/32);
    el('knob').style.transform='translate('+state.turn*29+'px,'+(-state.climb*29)+'px)';
  }
  pad.onpointerdown=e=>{if(pointer!==null)return;pointer=e.pointerId;pad.setPointerCapture(pointer);drag(e);};
  pad.onpointermove=drag;
  pad.onlostpointercapture=()=>{pointer=null;neutral();el('knob').style.transform='';};
  document.addEventListener('visibilitychange',()=>{if(document.hidden && mode!=='remote')startTouch();});
  state.startRemote=()=>{stop();state.active=true;mode='remote';document.body.classList.add('remote-mode');};
  state.startTilt=startTilt;
  state.startTouch=startTouch;
  state.waiting=()=>mode==='pending';
  state.stop=()=>{stop();document.body?.classList?.remove('remote-mode');clearTimeout(feedbackTimer);};
  return state;
}
