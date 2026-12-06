const assert=require('node:assert/strict');const fs=require('node:fs');
(async()=>{
  const src=fs.readFileSync('games/bomb_friend/client/player-motion.js');
  const {createPlayerMotion}=await import('data:text/javascript;base64,'+src.toString('base64'));
  const p={x:0,z:0,dx:0,dz:1},copy=JSON.stringify(p);
  const m=createPlayerMotion();let v=m.step(p,0);assert.equal(v.weight,0);
  for(let i=1;i<=20;i++)v=m.step({...p,x:i*.02,dx:1,dz:0},i*50);
  assert.ok(v.weight>.99);assert.ok(Math.abs(v.angle-Math.PI/2)<.001);assert.ok(v.bob>=0&&v.bob<=.07);
  for(let i=21;i<=40;i++)v=m.step({...p,x:.4,dx:1,dz:0},i*50);
  assert.ok(v.weight<.001,'settles after player stops');assert.equal(JSON.stringify(p),copy);
  const reduced=createPlayerMotion({reducedMotion:true});reduced.step(p,0);v=reduced.step({...p,x:.1,dx:1,dz:0},50);
  assert.equal(v.angle,Math.PI/2);assert.equal(v.bob,0);assert.equal(v.tilt,0);assert.equal(v.weight,0);
  m.reset();m.step(p,0);v=m.step({...p,x:5},50);assert.equal(v.weight,0,'teleport does not create running animation');
  m.reset();m.step({...p,dx:.01,dz:-1},0);v=m.step({...p,dx:-.01,dz:-1},50);assert.ok(Math.abs(v.angle-Math.PI)<.1);
  console.log('player motion, stop, teleport, short turn and reduced motion OK');
})().catch(e=>{console.error(e);process.exit(1)});
