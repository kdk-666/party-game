const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const source=fs.readFileSync('games/bomb_friend/client/bomb-motion.js');
  const {createBombMotion}=await import('data:text/javascript;base64,'+source.toString('base64'));
  const b={x:2,z:3,dx:0,dz:1,mode:'chase'},initial=JSON.stringify(b);
  function simulate(fps){const m=createBombMotion();m.step(b,0);let p;for(let i=1;i<=fps;i++)p=m.step({...b,dx:1,dz:0},i*1000/fps);return p}
  const a=simulate(30),c=simulate(60);assert.ok(Math.abs(a.angle-c.angle)<1e-9);assert.ok(Math.abs(a.angle-Math.PI/2)<.001);
  assert.equal(JSON.stringify(b),initial);
  const m=createBombMotion();m.step({...b,dx:.01,dz:-1},0);const p=m.step({...b,dx:-.01,dz:-1},16);
  assert.ok(Math.abs(p.angle-Math.PI)<.1,'turn across ±π must take the short route');
  const reduced=createBombMotion({reducedMotion:true});reduced.step(b,0);
  const r=reduced.step({...b,dx:1,dz:0},16);assert.equal(r.angle,Math.PI/2);assert.equal(r.bob,0);assert.equal(r.lean,0);assert.equal(r.runWeight,0);
  reduced.reset();assert.equal(reduced.step({...b,dx:-1,dz:0},1000).angle,-Math.PI/2);
  const idle=m.step({...b,mode:'idle',dx:0,dz:1},1000);assert.equal(idle.angle,0);assert.equal(idle.bob,0);
  m.impact(1100);const squashed=m.step({...b,mode:'air'},1100);assert.ok(squashed.squash>.1);
  assert.equal(m.step({...b,mode:'air'},1600).squash,0);
  reduced.impact(2000);assert.equal(reduced.step({...b,mode:'air'},2000).squash,0);
  const wake=createBombMotion();wake.step({...b,mode:'idle',idle_progress:0},0);
  assert.equal(wake.step({...b,mode:'idle',idle_progress:.6},50).wakeWeight,0);
  const waking=wake.step({...b,mode:'idle',idle_progress:.95},100);assert.ok(waking.wakeWeight>0&&Math.abs(waking.wakeLean)<.045);
  assert.ok(wake.step({...b,mode:'chase'},150).wakeWeight>0);
  assert.equal(wake.step({...b,mode:'held'},200).wakeWeight,0);
  assert.equal(reduced.step({...b,mode:'idle',idle_progress:.99},2100).wakeWeight,0);
  console.log('frame-independent turning, short route, reduced motion and reset OK');
})().catch(e=>{console.error(e);process.exit(1)});
