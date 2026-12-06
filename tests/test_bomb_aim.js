const assert=require('node:assert/strict');
(async()=>{
  const {getAimPreview,createAimPreview}=await import('../games/bomb_friend/client/aim-preview.js');
  const base={phase:'playing',remaining:10,map_name:'반사 놀이터',players:{가:{x:-3,z:2,dx:1,dz:0,alive:true,connected:true}},bomb:{mode:'held',holder:'가'}};
  const before=JSON.stringify(base),points=getAimPreview(base);assert.ok(points&&points.length>2&&points.length<=41);assert.ok(points.some(p=>p.hit));assert.equal(JSON.stringify(base),before);
  const preview=createAimPreview(),first=preview(base);assert.equal(preview(base),first);assert.notEqual(preview({...base,players:{가:{...base.players.가,x:-2.9}}}),first);assert.equal(preview({...base,bomb:{mode:'air'}}),null);
  for(const s of [{...base,phase:'exploding'},{...base,remaining:0},{...base,bomb:{mode:'air'}},{...base,map_name:'invalid'},{...base,players:{가:{...base.players.가,alive:false}}},{...base,players:{가:{...base.players.가,connected:false}}}])assert.equal(getAimPreview(s),null);
  console.log('trajectory visibility, map handling, reflection and no state mutation OK');
})().catch(e=>{console.error(e);process.exit(1)});
