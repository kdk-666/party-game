const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Element {
  constructor(tag){this.tag=tag;this.children=[];this.hidden=false;this.disabled=false;this.textContent='';this.attributes={};}
  append(...nodes){this.children.push(...nodes);}
  setAttribute(name,value){this.attributes[name]=value;}
  removeAttribute(name){delete this.attributes[name];if(name==='src')this.src='';}
}
const doc={head:new Element('head'),body:new Element('body'),createElement:tag=>new Element(tag)};
let nextTimer=0,timers=new Map(),requests=[],forces=[],created=[],revoked=[],qrRequests=[],fetchImpl=async()=>({ok:true,blob:async()=>({})});
const ctx={document:doc,URL:{createObjectURL(){const u='blob:test-'+(created.length+1);created.push(u);return u;},revokeObjectURL(u){revoked.push(u);}},
  setTimeout(fn,ms){const id=++nextTimer;timers.set(id,{fn,ms});return id;},clearTimeout(id){timers.delete(id);},fetch:(...args)=>{qrRequests.push(args);return fetchImpl(...args)},console};
vm.createContext(ctx);vm.runInContext(fs.readFileSync('web/remote-connection-ui.js','utf8'),ctx);
async function run(){
  const ui=ctx.createRemoteConnectionUi({doc,origin:'https://example.test',requestCode:(id,force)=>{requests.push(id);forces.push(force);return true;}});
  const box=doc.body.children[0],[title,description,button,details]=box.children,[image,,address,code]=details.children;
  assert.ok(box.hidden);assert.equal(address.textContent,'https://example.test/remote-controller?ui=20261206');
  ui.notConnected();assert.equal(box.hidden,false);assert.match(title.textContent,/연결이 필요/);
  ui.disconnected();assert.match(description.textContent,/새로고침하지/);
  button.onclick();const first=requests.at(-1);assert.equal(button.disabled,true);
  ui.error('stale',first+1);assert.equal(button.disabled,true);
  ui.error('실패',first);assert.equal(button.disabled,false);
  button.onclick();const second=requests.at(-1);assert.notEqual(first,second);
  await ui.codeReceived('A'.repeat(43),120,first);assert.equal(details.hidden,true);
  await ui.codeReceived('B'.repeat(43),120,second);
  const qr=JSON.parse(qrRequests.at(-1)[1].body).url;assert.equal(qr,'https://example.test/remote-controller?ui=20261206#'+'B'.repeat(43));
  assert.equal(code.textContent,'B'.repeat(43));assert.equal(image.hidden,false);assert.equal(details.hidden,false);
  const expiry=[...timers.values()].find(t=>t.ms===120000);assert.ok(expiry);expiry.fn();assert.equal(details.hidden,true);assert.match(description.textContent,/만료/);assert.deepEqual(revoked,created);
  button.onclick();const third=requests.at(-1);let resolve;
  fetchImpl=()=>new Promise(r=>{resolve=r;});const pending=ui.codeReceived('C'.repeat(43),120,third);
  ui.connected(true);assert.match(title.textContent,/다시 연결/);resolve({ok:true,blob:async()=>({})});await pending;
  assert.equal(image.hidden,true);assert.equal(created.length,1);
  const toast=[...timers.values()].find(t=>t.ms===4500);toast.fn();assert.equal(box.hidden,false);assert.equal(button.textContent,'휴대폰 다시 연결');
  button.onclick();assert.equal(forces.at(-1),true);const manual=requests.at(-1);ui.disconnected();assert.equal(button.disabled,true);
  fetchImpl=async()=>({ok:true,blob:async()=>({})});await ui.codeReceived('D'.repeat(43),120,manual);assert.equal(code.textContent,'D'.repeat(43));
  ui.terminal('대회 중 재참가 불가');assert.equal(button.hidden,true);assert.match(description.textContent,/재참가/);
}
run().catch(error=>{console.error(error);process.exitCode=1;});
