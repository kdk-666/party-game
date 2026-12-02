const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const {performance} = require('perf_hooks');
const source = fs.readFileSync(path.join(__dirname,'..','web','remote-color-sync.js'),'utf8');
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
function harness(fetch) {
  let mode='tilt_ball'; const delivered=[];
  const ctx={document:{hidden:false},performance,AbortController,setTimeout,clearTimeout,fetch};
  vm.createContext(ctx);vm.runInContext(source,ctx);
  const sync=ctx.createRemoteColorSync({base:'',isOpen:()=>true,getMode:()=>mode,
    setMode:(game)=>{mode=game;},dispatch:event=>delivered.push(event)});
  return {sync,delivered,getMode:()=>mode};
}
const round=(index,token,seconds=20)=>({type:'ch_round',data:{index,total:3,round_token:token,seconds}});
async function main() {
  {
    const h=harness(async()=>{throw Error('offline')});
    h.sync.onEvent(round(1,'a'),1,null);
    h.sync.onEvent(round(1,'a'),1,null); // websocket + poll duplicates never reset camera
    assert.strictEqual(h.delivered.length,1);
    h.sync.onEvent(round(2,'b'),1,null);
    h.sync.onEvent({type:'ch_round_result',data:{}},1,'a'); // stale result after next round
    assert.strictEqual(h.delivered.length,2);
    h.sync.onEvent(round(1,'new'),2,null);
    h.sync.onEvent(round(3,'old'),1,null); // older run cannot roll back the new game
    assert.deepStrictEqual(h.delivered.map(e=>e.data.round_token),['a','b','new']);
    h.sync.onEvent({type:'ch_round_result',data:{}},2,'new');
    h.sync.onEvent(round(1,'new'),2,null); // a late HTTP response cannot reopen an ended round
    assert.strictEqual(h.delivered.length,4);
    h.sync.stop();
  }
  {
    let sent;
    const h=harness(async(url,opts)=>{ sent={url,opts}; return {ok:true,status:200,json:async()=>({game:'color_hunt',name:'가람',run:3,event:round(1,'fast',8)})}; });
    h.sync.start('x'.repeat(43)); await sleep(30);
    assert.strictEqual(sent.url,'/remote-color-state');
    assert.strictEqual(sent.opts.method,'POST');
    assert(!sent.url.includes('x'.repeat(43)));
    assert.strictEqual(JSON.parse(sent.opts.body).token,'x'.repeat(43));
    assert.strictEqual(h.getMode(),'color_hunt');
    assert.strictEqual(h.delivered.length,1);
    assert.strictEqual(h.delivered[0].data.round_token,'fast');
    assert(h.delivered[0].data.seconds<=8); // conservative correction for HTTP RTT
    h.sync.onEvent(round(1,'fast',25),3,null);
    assert.strictEqual(h.delivered.length,1);
    h.sync.stop();
  }
  {
    let resolveFetch, called=false;
    const h=harness(()=>{called=true;return new Promise(resolve=>{resolveFetch=resolve;});});
    h.sync.start('y'.repeat(43));
    for(let i=0;i<20&&!called;i++) await sleep(5);
    assert(called);
    h.sync.gameModeReceived('red_light');
    resolveFetch({ok:true,status:200,json:async()=>({game:'color_hunt',name:'가람',run:4,event:round(1,'stale')})});
    await sleep(20);
    assert.strictEqual(h.delivered.length,0); // HTTP response predating mode change is ignored
    h.sync.stop();
  }
  console.log('remote color sync OK');
}
main().catch(err=>{console.error(err);process.exitCode=1;});
