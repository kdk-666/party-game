const assert=require('node:assert/strict');
(async()=>{
  const {holdGauge}=await import('../games/bomb_friend/client/hold-gauge.js');
  const {RingGeometry}=await import('../games/bomb_friend/client/three.module.js');
  assert.deepEqual(holdGauge({hold_remaining:5}),{ratio:1,color:'#65bfa1'});
  assert.deepEqual(holdGauge({hold_remaining:2.5}),{ratio:.5,color:'#65bfa1'});
  assert.deepEqual(holdGauge({hold_remaining:1}),{ratio:.2,color:'#e75d4a'});
  assert.deepEqual(holdGauge({hold_remaining:0}),{ratio:0,color:'#e75d4a'});
  assert.equal(holdGauge({hold_remaining:6}).ratio,1);
  assert.equal(holdGauge({hold_remaining:-1}).ratio,0);
  assert.deepEqual(holdGauge({}),{ratio:1,color:'#f38255'});
  assert.deepEqual(holdGauge({hold_remaining:NaN}),{ratio:1,color:'#f38255'});
  const ring=new RingGeometry(.70,.88,80); assert.equal(ring.index.count,80*6);
  ring.setDrawRange(0,Math.ceil(holdGauge({hold_remaining:2.5}).ratio*80)*6);assert.equal(ring.drawRange.count,240);ring.dispose();
  console.log('hold gauge proportion, urgent color, fallback and 3D segments OK');
})().catch(e=>{console.error(e);process.exit(1)});
