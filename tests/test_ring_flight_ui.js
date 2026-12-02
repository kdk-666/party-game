// Exercise the actual room router and adapter across two different games.
const assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
function read(name){return fs.readFileSync(path.join(root,name),'utf8');}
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
  send('round_start',{game_id:'ring_flight',game_data:{rings:[]}});
  if(role==='player'){assert.ok(frame);assert.equal((await ready()).ok,true);}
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
