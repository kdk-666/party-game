const assert=require('assert'),fs=require('fs'),path=require('path'),vm=require('vm');
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync(path.join(__dirname,'..','web','remote-orientation.js'),'utf8'),ctx);
const sleep=()=>new Promise(r=>setTimeout(r,5));
function harness() {
  const handlers={}; let lockCalls=[],unlocks=0,exits=0;
  const doc={fullscreenElement:null,documentElement:{},addEventListener:(event,fn)=>{handlers[event]=fn;}};
  const api={async lock(v){lockCalls.push(v);},unlock(){unlocks++;}};
  doc.documentElement.requestFullscreen=async()=>{doc.fullscreenElement=doc.documentElement;handlers.fullscreenchange?.();};
  doc.exitFullscreen=async()=>{exits++;doc.fullscreenElement=null;handlers.fullscreenchange?.();};
  const button={disabled:false,textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(_,fn){this.click=fn;}};
  const container={hidden:false},status={textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v;}};
  const control=ctx.createRemoteOrientation({doc,screenObject:{orientation:api},container,button,status});
  return {doc,api,button,container,status,control,handlers,locks:()=>lockCalls,unlocks:()=>unlocks,exits:()=>exits};
}
async function main(){
  {
    const h=harness();assert(h.container.hidden);h.control.setMode('tilt_ball');assert(!h.container.hidden);assert.equal(h.status.attrs['data-hint'],'default');
    await h.button.click();assert.deepStrictEqual(h.locks(),['portrait-primary']);assert.strictEqual(h.button.attrs['aria-pressed'],'true');
    h.control.setMode('monster_escape');await sleep();assert.deepStrictEqual(h.locks(),['portrait-primary','landscape']);
    h.control.setMode('ring_flight');await sleep();assert.strictEqual(h.locks().length,2);
    await h.button.click();assert.strictEqual(h.button.attrs['aria-pressed'],'false');assert.strictEqual(h.exits(),1);assert(h.unlocks()>0);
  }
  {
    const h=harness();delete h.api.lock;h.control.setMode('tilt_ball');await h.button.click();
    assert.strictEqual(h.doc.fullscreenElement,null);assert(h.status.textContent.includes('직접')||h.status.textContent.includes('돌려'));assert.equal(h.status.attrs['data-hint'],'feedback');
  }
  {
    const h=harness();delete h.api.unlock;h.control.setMode('tilt_ball');await h.button.click();
    assert.strictEqual(h.doc.fullscreenElement,null);assert.strictEqual(h.button.attrs['aria-pressed'],'false');
  }
  {
    const h=harness();h.api.lock=async()=>{throw Error('denied');};h.control.setMode('ring_flight');await h.button.click();
    assert.strictEqual(h.exits(),1);assert.strictEqual(h.button.attrs['aria-pressed'],'false');assert(h.status.textContent.includes('가로'));
  }
  {
    const h=harness();h.doc.documentElement.requestFullscreen=async()=>{throw Error('denied');};h.control.setMode('tilt_ball');await h.button.click();
    assert.strictEqual(h.exits(),0);assert.strictEqual(h.button.attrs['aria-pressed'],'false');
  }
  {
    const h=harness();h.control.setMode('tilt_ball');await h.button.click();h.doc.fullscreenElement=null;h.handlers.fullscreenchange();
    assert.strictEqual(h.button.attrs['aria-pressed'],'false');assert(h.status.textContent.includes('종료'));
  }
  {
    const h=harness();h.doc.fullscreenElement={other:true};h.control.setMode('tilt_ball');await h.button.click();await h.button.click();
    assert.strictEqual(h.exits(),0);assert(h.doc.fullscreenElement);
  }
  {
    const h=harness();let resolve;h.doc.documentElement.requestFullscreen=()=>new Promise(r=>{resolve=()=>{h.doc.fullscreenElement=h.doc.documentElement;r();};});
    h.control.setMode('tilt_ball');const pending=h.button.click();h.control.setMode('color_hunt');assert(h.container.hidden);resolve();await pending;
    assert.strictEqual(h.exits(),1);assert.deepStrictEqual(h.locks(),[]);assert(!h.button.disabled);
  }
  {
    const h=harness();let resolve;h.api.lock=()=>new Promise(r=>{resolve=r;});
    h.control.setMode('tilt_ball');const pending=h.button.click();await sleep();h.control.setMode('monster_escape');resolve();await pending;
    assert.strictEqual(h.exits(),1);assert.strictEqual(h.button.attrs['aria-pressed'],'false');assert(h.status.textContent.includes('다시'));
  }
  {
    const h=harness();h.control.setMode('tilt_ball');await h.button.click();h.api.lock=async()=>{throw Error('denied');};
    h.control.setMode('ring_flight');await sleep();assert.strictEqual(h.exits(),1);assert(h.status.textContent.includes('가로'));assert(!h.button.disabled);
  }
  {
    const h=harness();h.control.setMode('tilt_ball');await h.button.click();h.control.setMode('finger_shoot');await sleep();
    assert(h.container.hidden);assert.strictEqual(h.exits(),1);assert.strictEqual(h.button.attrs['aria-pressed'],'false');
  }
  console.log('remote orientation OK');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
