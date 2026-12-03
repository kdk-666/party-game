// Exercise the actual room router and adapter across two different games.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function read(name){return fs.readFileSync(path.join(root,name),'utf8');}
// Exercise the actual display and prediction speed formulas, including launch.
{
  const source=read('games/ring_flight/client/flight.js');
  const formulas=source.slice(source.indexOf('const SPEED_SCALE='),source.indexOf('function loadCourse('));
  const {speedKmh,launchFraction}=vm.runInNewContext(formulas+';({speedKmh,launchFraction})', {T:{MathUtils:{clamp:(v,min,max)=>Math.max(min,Math.min(max,v))}}});
  assert.equal(speedKmh({hits:0,roll:null,slopeSpeed:0}),306);
  assert.equal(speedKmh({hits:0,roll:null,slopeSpeed:-1000}),198);
  assert.equal(speedKmh({hits:42,roll:null,slopeSpeed:1000}),720);
  const p={hits:0,roll:2.1+(6/.9)/2,slopeSpeed:0};
  assert.ok(Math.abs(launchFraction(p)-.5)<1e-9);
  assert.ok(Math.abs(speedKmh(p)-76.5)<1e-9);
}
async function round(role){
  const listeners={},sent=[];
  let panel,frame,ready,stops=0,disposed=0;
  const view={prepare(){},sync(){return {turn:0,climb:.5}},dispose(){disposed++}};
  function element(tag){
    const e={style:{},append(){},remove(){},replaceChildren(){}};
    if(tag==='iframe'){e.contentWindow={flightView:view};frame=e;}
    if(tag==='section')panel=e;
    return e;
  }
  const ws={readyState:1,send(raw){sent.push(JSON.parse(raw))},addEventListener(k,f){(listeners[k]??=[]).push(f)}};
  const document={body:{append(){}},createElement:element,querySelectorAll(){return [
    {dataset:{gameUi:'ring_flight',gameSetup:'setupRingFlight'}},
    {dataset:{gameUi:'other',gameSetup:'other'}}
  ]}};
  const ctx={document,console,WebSocket:{OPEN:1},other(){},addEventListener(){},
    PartyAudio(){return {enable(){},stopAll(){stops++}}}};
  ctx.window=ctx;vm.createContext(ctx);
  vm.runInContext(read('games/ring_flight/client/party.js'),ctx);
  vm.runInContext(read('web/game-router.js'),ctx);
  assert.equal(ctx.setupGameRouter(ws,role,()=>'p',{register(k,f){ready=f}}),true);
  function send(type,data={}){listeners.message.forEach(fn=>fn({data:JSON.stringify({type,data})}));}
  send('round_start',{game_id:'other'});
  send('round_start',{game_id:'ring_flight',game_data:{rings:[],theme:'snow',map_name:'눈꽃 산맥'}});
  if(role==='player'){assert.ok(frame);assert.equal(frame.src,'/game-assets/ring_flight/index.html?theme=snow');assert.equal((await ready()).ok,true);}
  send('flight_start',{token:'test'});
  const players={p:{hits:4,s:500,finish:null,left:false}};
  send('flight_state',{players,left:55});
  assert.equal(panel.hidden,false);
  if(role==='player')assert.equal(sent[0].data.token,'test');
  else assert.equal(sent.length,0);
  send('flight_over',{players,scores:{p:1000},ranks:{p:1},ranking:['p']});
  send('round_result');assert.equal(panel.hidden,true);
  send('round_start',{game_id:'other'});
  if(role==='player'){assert.equal(disposed,1);assert.equal(stops,1);}
}
Promise.all([round('player'),round('host')]).catch(error=>{console.error(error);process.exitCode=1});

// Snapshot-selected next ring is highlighted; past rings are only hidden visually.
{
  let disposed=0;
  class Geometry {dispose(){disposed++;}}
  class Material {constructor(options){this.color=options.color;}dispose(){disposed++;}}
  class Vector3 {constructor(x,y,z){Object.assign(this,{x,y,z});}}
  class Mesh {
    constructor(geometry,material){this.geometry=geometry;this.material=material;this.visible=true;this.parent=null;
      this.scale={setScalar(){}};this.position={set(){}};this.quaternion={setFromUnitVectors(){}};}
    add(child){if(child.parent)child.parent.remove(child);child.parent=this;this.child=child;}
    remove(child){if(this.child===child)this.child=null;child.parent=null;}
  }
  const T={TorusGeometry:Geometry,MeshBasicMaterial:Material,Vector3,Mesh};
  const context={T};vm.createContext(context);
  vm.runInContext(read('games/ring_flight/client/course.js').replace(/import[^\n]*\n/,'').replace('export function','function'),context);
  const children=[];const scene={add(o){children.push(o)},remove(o){children.splice(children.indexOf(o),1)}};
  const data=Array.from({length:3},(_,i)=>[[0,10,i*110],[0,0,1]]);
  const display=context.createCourse(scene,data),[first,second,last]=children;
  assert.equal(first.material.color,0xffe59a);assert.ok(first.child);assert.equal(last.material.color,0xffb96d);
  display.setNext(1);assert.equal(first.visible,false);assert.equal(second.material.color,0xffe59a);assert.ok(second.child);
  display.setNext('2');assert.ok(second.child);display.setNext(4);assert.ok(second.child);
  display.setNext(3);assert.ok(children.every(r=>!r.visible));assert.equal(second.child,null);
  display.setNext(2);assert.equal(last.visible,true);assert.equal(last.material.color,0xffe59a);assert.ok(last.child);
  display.dispose();assert.equal(children.length,0);assert.equal(disposed,6);
}

// Bounded camera-local weather: disabling stops updates, disposal releases GPU resources.
{
  let geometryDisposed=0,materialDisposed=0,added=[],removed=[];
  class BufferGeometry {setAttribute(k,v){this.attribute=v;} dispose(){geometryDisposed++;}}
  class BufferAttribute {constructor(array){this.array=array;this.needsUpdate=false;}setUsage(){}}
  class Material {dispose(){materialDisposed++;}}
  class Object3D {constructor(geometry,material){this.geometry=geometry;this.material=material;this.visible=true;}}
  const T={BufferGeometry,BufferAttribute,ShaderMaterial:Material,LineBasicMaterial:Material,Points:Object3D,LineSegments:Object3D,DynamicDrawUsage:1};
  const context={T};vm.createContext(context);
  vm.runInContext(read('games/ring_flight/client/weather.js').replace(/import[^\n]*\n/,'').replace('export function','function'),context);
  const camera={add:o=>added.push(o),remove:o=>removed.push(o)};
  assert.equal(context.createFlightWeather(camera,'sunny').count,0);
  const close=(a,b)=>assert.ok(Math.abs(a-b)<.0001,`${a} != ${b}`);
  for(const [theme,count] of [['snow',160],['rain',120]]){
    const effect=context.createFlightWeather(camera,theme),object=added.at(-1),attr=object.geometry.attribute;
    assert.equal(effect.count,count);assert.equal(attr.array.length,count*(theme==='snow'?3:6));
    assert.equal(object.visible,false);effect.setActive(true);effect.setEnabled(false);
    const initial=attr.array[1];effect.step(.05,306);assert.equal(attr.array[1],initial);
    effect.setEnabled(true);assert.equal(object.visible,true);
    attr.array[0]=0;attr.array[1]=0;attr.array[2]=-40;
    effect.step(.05,306,{x:0,y:-1,z:0});
    close(attr.array[2],-35.75);close(attr.array[1],theme==='snow'?-.15:-.9);assert.equal(attr.needsUpdate,true);
    if(theme==='rain'){assert.ok(attr.array[5]<attr.array[2]);assert.ok(attr.array[4]>attr.array[1]);}
    // No aircraft movement means no forward motion; banking transforms world-down.
    attr.array[0]=0;attr.array[1]=0;attr.array[2]=-40;
    effect.step(.05,0,{x:1,y:0,z:0});close(attr.array[2],-40);assert.ok(attr.array[0]>0);
    // Existing particles rotate into the new camera coordinates rather than sticking to it.
    attr.array[0]=10;attr.array[1]=0;attr.array[2]=-40;
    const q=Math.SQRT1_2;effect.step(0,0,{x:0,y:0,z:0},{x:0,y:0,z:q,w:q});
    close(attr.array[0],0);close(attr.array[1],10);close(attr.array[2],-40);
    attr.array[2]=-8;effect.step(.05,306,{x:0,y:-1,z:0});close(attr.array[2],-78.75);
    effect.setActive(false);assert.equal(object.visible,false);effect.setEnabled(true);assert.equal(object.visible,false);
    effect.dispose();assert.equal(removed.at(-1),object);
  }
  assert.equal(geometryDisposed,2);assert.equal(materialDisposed,2);
}

// The three landscapes have different shapes, but keep the same safe inner edge.
{
  const context={};vm.createContext(context);
  vm.runInContext(read('games/ring_flight/client/ridges.js').replace(/import[^\n]*\n/,'').replaceAll('export function','function'),context);
  for(const side of [-1,1])for(let s=0;s<=4000;s+=20){
    const samples=['sunny','snow','rain'].map(theme=>context.ridgePoint(s,side,.13,theme));
    assert.equal(samples[0].x,samples[1].x);assert.equal(samples[1].x,samples[2].x);
    // Decorative cones have radius at most 11 m, leaving > 25 m to the flight corridor.
    assert.ok(Math.abs(samples[0].x)-11>95);
    for(const sample of samples)assert.ok(Number.isFinite(sample.y));
  }
  const heights=['sunny','snow','rain'].map(theme=>context.ridgePoint(350,1,.15,theme).y);
  assert.ok(Math.abs(heights[0]-heights[1])>20 && Math.abs(heights[1]-heights[2])>10);
}

// Sensor values straddle the neutral pose in landscape. Positive pitch climbs.
async function landscapeInput() {
  const elements=new Map(), events={};
  function el(id){
    if(!elements.has(id))elements.set(id,{style:{},hidden:false,setAttribute(){},setPointerCapture(){}});
    return elements.get(id);
  }
  const sensorCtx={screen:{orientation:{angle:90}},window:{DeviceOrientationEvent:{},
    addEventListener(k,f){events[k]=f},removeEventListener(k){delete events[k]}},
    document:{getElementById:el,addEventListener(){}},isSecureContext:true,setTimeout:()=>1,clearTimeout(){}};
  vm.createContext(sensorCtx);
  vm.runInContext(read('games/ring_flight/client/mobile.js').replace('export function','function'),sensorCtx);
  const controls=sensorCtx.mobileControls();
  await controls.startTilt();
  events.deviceorientation({beta:0,gamma:-30});assert.equal(controls.climb,0);
  events.deviceorientation({beta:0,gamma:-45});assert.ok(controls.climb>0);
  events.deviceorientation({beta:0,gamma:-15});assert.ok(controls.climb<0);
  el('zero').onclick();events.deviceorientation({beta:0,gamma:-15});assert.equal(controls.climb,0);
  controls.stop();assert.equal(events.deviceorientation,undefined);
}
landscapeInput().catch(error=>{console.error(error);process.exitCode=1});

// A remote laptop displays snapshots but must never send its own controls.
async function remoteFlight() {
  const listeners={},sent=[]; let ready,frame,warning,prepared=0,synced=0;
  const view={prepareRemote(){prepared++},sync(){synced++;return {turn:1,climb:1}},dispose(){}};
  const document={body:{append(){}},createElement(tag){
    const e={style:{},append(){},remove(){},replaceChildren(){}};
    if(tag==='iframe'){e.contentWindow={flightView:view};frame=e;}
    if(tag==='p') warning=e;
    return e;
  }};
  const ws={readyState:1,send(raw){sent.push(JSON.parse(raw))},addEventListener(k,f){(listeners[k]??=[]).push(f)}};
  const ctx={document,console,WebSocket:{OPEN:1},REMOTE_CONTROLLER_MODE:true,remoteControllerConnected:false,addEventListener(){},
    PartyAudio(){return {enable(){},stopAll(){}}}};
  ctx.window=ctx;vm.createContext(ctx);
  vm.runInContext(read('games/ring_flight/client/party.js'),ctx);
  ctx.setupRingFlight(ws,'player',()=> 'p',{register(k,f){ready=f}});
  const send=(type,data={})=>listeners.message.forEach(fn=>fn({data:JSON.stringify({type,data})}));
  send('round_start',{game_id:'ring_flight',game_data:{rings:[]}});
  assert.ok(frame);assert.equal((await ready()).ok,false);
  ctx.remoteControllerConnected=true;
  assert.equal((await ready()).ok,true);
  send('flight_start',{token:'test'});
  send('flight_state',{players:{p:{hits:0,s:0,finish:null,left:false}}});
  assert.ok(prepared>=1);assert.equal(synced,1);assert.equal(sent.length,0);assert.equal(warning.hidden,true);
  ctx.remoteControllerConnected=false;
  send('flight_state',{players:{p:{hits:0,s:1,finish:null,left:false}}});
  assert.equal(warning.hidden,false);assert.equal(sent.length,0);
}
remoteFlight().catch(error=>{console.error(error);process.exitCode=1});
