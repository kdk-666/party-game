import * as T from './vendor/three.module.js';

import {flightEffects} from './effects.js';
import {createFlightWeather} from './weather.js';
import {createCourse} from './course.js';
import {mobileControls} from './mobile.js';
import {incomingLight,launchLight,buildAirbase,railStart,railLength,railHeight,railPitch} from './airbase.js';

import {buildCockpit} from './cockpit.js';
const el = id => document.getElementById(id);
const status = el('status');
const canvas = document.querySelector('canvas');
let renderer;
try {
  renderer = new T.WebGLRenderer({canvas, antialias:true});
} catch (error) {
  status.textContent = 'WebGL 2 초기화 실패 · 브라우저의 그래픽 가속 설정을 확인하세요.';
  throw error;
}
const drawCockpit=buildCockpit();
const scene = new T.Scene();
const controls=mobileControls();
const effects=flightEffects(scene);
const requestedTheme=new URLSearchParams(location.search).get('theme');
const theme=['sunny','snow','rain'].includes(requestedTheme)?requestedTheme:'sunny';
const fogColors={sunny:0xc5e3d5,snow:0xe0eff8,rain:0x8caab0};
scene.background = new T.Color(fogColors[theme]);
scene.fog = new T.FogExp2(fogColors[theme], theme==='rain'?.0031:.0027);
const lightingPalette={sunny:[0xffedd4,0xaf7154,2.0,0xffdeb0,2.4],snow:[0xe8f6ff,0x91b5ce,1.8,0xd5f0ff,1.8],rain:[0xcce8db,0x406b59,1.7,0xc5eadb,1.65]}[theme];
scene.add(new T.HemisphereLight(lightingPalette[0],lightingPalette[1],lightingPalette[2]));
const sun = new T.DirectionalLight(lightingPalette[3],lightingPalette[4]);
sun.position.set(-100,160,60);
scene.add(sun);
const station=buildAirbase(theme);
scene.add(station.base);
const camera=new T.PerspectiveCamera(78,1,.4,850);
scene.add(camera);
const weather=createFlightWeather(camera,theme), weatherButton=el('weather-toggle');
let weatherEnabled=true, weatherWasActive=false;
const weatherPreviousRotation=new T.Quaternion(), weatherInverse=new T.Quaternion(), weatherRotation=new T.Quaternion(), weatherDown=new T.Vector3();
try { weatherEnabled=localStorage.getItem('ring-flight-weather')!=='off'; } catch (_) {}
function updateWeather(){
  weather.setEnabled(weatherEnabled);weatherButton.hidden=weather.count===0;
  weatherButton.textContent=weatherEnabled?'날씨 효과 끄기':'날씨 효과 켜기';
  weatherButton.setAttribute('aria-pressed',String(weatherEnabled));
}
weatherButton.addEventListener('click',()=>{
  weatherEnabled=!weatherEnabled;weatherWasActive=false;try{localStorage.setItem('ring-flight-weather',weatherEnabled?'on':'off');}catch(_){}
  updateWeather();
});
updateWeather();
el('course-name').textContent={sunny:'바람 협곡',snow:'눈꽃 산맥',rain:'비구름 계곡'}[theme];
const pilot={x:0,y:10.4,s:railStart,pitch:0,yaw:0,bank:0,roll:0,hits:0,slopeSpeed:0};
const planes=[pilot], cameras=[camera];
let previous=0, courseLoaded=false, courseDisplay=null;
const SPEED_SCALE=.9, LAUNCH_DURATION=6/SPEED_SCALE;
function launchFraction(p){return T.MathUtils.clamp((p.roll-2.1)/LAUNCH_DURATION,0,1);}
function speedKmh(p){
  const cruise=Math.min(680,340+8*p.hits);
  if(p.roll!==null)return SPEED_SCALE*cruise*launchFraction(p)**2;
  return SPEED_SCALE*T.MathUtils.clamp(cruise+p.slopeSpeed,220,800);
}
function loadCourse(course){
  courseDisplay=createCourse(scene,course);
  courseLoaded=true;
}
function resize(){
  if(!canvas.clientWidth || !canvas.clientHeight)return;
  const h=Math.min(720,Math.round(canvas.clientHeight*devicePixelRatio));
  renderer.setSize(Math.round(canvas.clientWidth*h/canvas.clientHeight),h,false);
}
// Predict only the short interval between server snapshots. Only the server awards hits.
function predict(p,dt){
  if(p.roll!==null){
    p.roll+=dt;
    const u=launchFraction(p)**3;
    p.s=railStart+railLength*u;p.y=railHeight(u)+2.4;p.pitch=railPitch(u);
    station.signal(p.roll,u);
    return;
  }
  p.pitch+=(controls.climb*1.08-p.pitch)*(1-Math.exp(-4*dt));
  p.bank+=(-controls.turn*.56-p.bank)*(1-Math.exp(-7*dt));
  p.yaw+=(-p.bank*.83/.56-p.yaw)*(1-Math.exp(-4.5*dt));
  const travel=speedKmh(p)/3.6*dt;
  p.s+=travel*Math.cos(p.pitch)*Math.cos(p.yaw);
  p.x+=travel*Math.cos(p.pitch)*Math.sin(p.yaw);
  p.y+=travel*Math.sin(p.pitch);
}
// Fade the opaque scene underneath the fluorescent strips and instrument lights.
const shadeScene=new T.Scene();
const shadeMaterial=new T.MeshBasicMaterial({color:0,transparent:true,depthTest:false,depthWrite:false});
const shadeCamera=new T.OrthographicCamera(-1,1,1,-1,.01,2);
shadeCamera.position.z=1;
shadeScene.add(new T.Mesh(new T.PlaneGeometry(2,2),shadeMaterial));
// Keep the rendered camera continuous while the simulation adopts a new snapshot.
const axes=['x','y','s','pitch','yaw','bank'];
const offset={x:0,y:0,s:0,pitch:0,yaw:0,bank:0};
function frame(t){
  const elapsed=previous?t-previous:0;previous=t;
  const dt=Math.min(elapsed/1000,.08);
  if(disposed)return;
  station.tick(dt);
  const n=1,cols=1,rows=1;
  renderer.setScissorTest(true);
  const hits=[];
  planes.forEach((p,i)=>{
    const before=displayedHits;
    if(authority && !p.done && t-lastState<150)predict(p,dt);
    if(authority){
      p.hits=authority.hits;
      p.done=authority.finish!==null;
      displayedHits=p.hits;
    }
    const camera=cameras[i];
    const decay=Math.exp(-dt/.055);
    for(const axis of axes)offset[axis]*=decay;
    camera.position.set(p.x+offset.x,p.y+offset.y,-p.s-offset.s);
    camera.rotation.set(p.pitch+offset.pitch,-p.yaw-offset.yaw,p.bank+offset.bank,'YXZ');
    hits.push(p.hits>before);
  });
  const pilot=planes[0];
  const launchIntro=authority && pilot.roll!==null;
  const blackout=launchIntro && pilot.roll<1.1;
  const distance=(pilot.s-railStart)/railLength;
  // The covered bay ends near 30% of the launch rail; weather begins outside.
  const weatherActive=!!authority && !pilot.done && (pilot.roll===null || distance>=.30);
  weather.setActive(weatherActive);
  if(weatherActive && weatherEnabled){
    if(!weatherWasActive)weatherPreviousRotation.copy(camera.quaternion);
    weatherInverse.copy(camera.quaternion).invert();
    weatherRotation.copy(weatherInverse).multiply(weatherPreviousRotation);
    weatherDown.set(0,-1,0).applyQuaternion(weatherInverse);
    // Stop the relative forward motion when prediction stops on a stale snapshot.
    weather.step(dt,t-lastState<150?speedKmh(pilot):0,weatherDown,weatherRotation);
    weatherPreviousRotation.copy(camera.quaternion);weatherWasActive=true;
  }else weatherWasActive=false;
  const reveal=launchIntro?T.MathUtils.smoothstep(distance,.22,.92):1;
  document.body.classList.toggle('blackout',blackout);
  if(authority)document.body.classList.add('flight-started');
  document.body.style.setProperty('--intro-ui',reveal.toFixed(3));
  const bayExposure=pilot.roll!==null
    ? (.22+.78*incomingLight(distance))*T.MathUtils.smoothstep(pilot.roll,1.1,2.05) : 1;
  const backgroundVisibility=reveal*bayExposure;
  effects.step(cameras,planes,planes.map(speedKmh),hits,dt,true);
  planes.forEach((p,i)=>{
    const camera=cameras[i];
    const w=canvas.width/cols,h=canvas.height/rows,x=i%cols*w,y=(rows-1-Math.floor(i/cols))*h;
    if(camera.aspect!==w/h){camera.aspect=w/h;camera.updateProjectionMatrix();}
    renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);const mask=camera.layers.mask,background=scene.background;
    renderer.render(scene,camera);
    const lighting=p.roll!==null ? launchLight(p.s) : {daylight:1,reflection:0};
    const reflection=lighting.reflection*(p.roll===null?1:Math.min(1,Math.max(0,(p.roll-.85)*2)));
    const speed=p.done?0:speedKmh(p);
    drawCockpit(renderer,speed,p.bank,p.pitch,lighting.daylight,reflection);
    if(backgroundVisibility<1){
      renderer.autoClear=false;shadeMaterial.opacity=1-backgroundVisibility;
      renderer.render(shadeScene,shadeCamera);
      camera.layers.set(2);scene.background=null;renderer.clearDepth();
      renderer.render(scene,camera);
      camera.layers.mask=mask;scene.background=background;
      drawCockpit(renderer,speed,p.bank,p.pitch,lighting.daylight,reflection,true);
      renderer.autoClear=true;
    }
    if(i===0){
      const speed=p.done?0:speedKmh(p);
      if(audio && controls.active && !p.done && !document.hidden){
        const v=Math.min(1,speed/800);
        audio.play('engine',.16+.26*v);audio.rate('engine',.76+.77*v);
        audio.play('rail',p.roll===null?0:.8*v);audio.rate('rail',.65+1.6*v);
        audio.play('wind',p.roll===null?.12+.40*v+.34*Math.max(0,-Math.sin(p.pitch)):.025*v);
      }else audio?.stopAll();
      el('airspeed').textContent=p.done?'완주 · '+p.hits+'/42':Math.round(speed)+' km/h · '+p.hits+'/42';
    }

  });
  requestAnimationFrame(frame);
}
let authority=null,lastState=0,displayedHits=0,audio=null,disposed=false,remoteMode=false;
const observer=new ResizeObserver(resize);
observer.observe(canvas);
resize();
window.flightView={
  prepareRemote(){
    if (!remoteMode) { remoteMode=true; controls.startRemote(); }
  },
  async prepare(){
    await controls.startTilt();
    if(!controls.active && !controls.waiting())controls.startTouch();
  },
  sync(state,scope,course){
    if(!courseLoaded){
      loadCourse(course);
      if(!controls.active && !controls.waiting())controls.startTouch();
    }
    // Predict from the server's current attitude when input is on a separate phone.
    if (remoteMode) {
      controls.turn=T.MathUtils.clamp(-state.bank/.56,-1,1);
      controls.climb=T.MathUtils.clamp(state.pitch/1.08,-1,1);
    }
    const smooth=authority && performance.now()-lastState<250 && state.finish===null && state.s>=authority.s && (state.roll===null)===(authority.roll===null);
    for(const axis of axes){
      offset[axis]=smooth ? pilot[axis]+offset[axis]-state[axis] : 0;
    }
    courseDisplay?.setNext(state.next);
    authority=state;audio=scope;
    lastState=performance.now();
    Object.assign(planes[0],state,{done:state.finish!==null});
    if(state.roll!==null)station.signal(state.roll,launchFraction(planes[0])**3);
    return {turn:controls.turn,climb:controls.climb};
  },
  dispose(){
    disposed=true;controls.stop();observer.disconnect();audio?.stopAll();weather.dispose();courseDisplay?.dispose();station.dispose();
    renderer.dispose();renderer.forceContextLoss();
  }
};
el('sound').onclick=()=>{
  if(!audio)return;
  const muted=!audio.isMuted('effects');
  audio.setMuted('effects',muted);
  el('sound').textContent=muted?'소리 꺼짐':'소리 켬';
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)audio?.stopAll();});
requestAnimationFrame(frame);
