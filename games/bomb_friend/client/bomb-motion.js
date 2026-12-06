// Visual only: never modifies or predicts server-authoritative position, collision or timing.
export function createBombMotion({reducedMotion=false}={}) {
  let angle=null,lastTime=null,runWeight=0,phase=0,lean=0,lastMode=null,impactAt=-Infinity,wakeWeight=0;
  const smooth=(rate,dt)=>1-Math.exp(-rate*dt);
  function reset(){angle=null;lastTime=null;runWeight=0;phase=0;lean=0;lastMode=null;impactAt=-Infinity;wakeWeight=0}
  function impact(now){if(Number.isFinite(now))impactAt=now}
  function step(b,now){
    const dt=lastTime===null?0:Math.max(0,Math.min(.1,(now-lastTime)/1000));lastTime=now;
    const valid=Number.isFinite(b.dx)&&Number.isFinite(b.dz)&&Math.hypot(b.dx,b.dz)>1e-5;
    const target=valid?Math.atan2(b.dx,b.dz):(angle??0);
    if(angle===null || (b.mode==='idle'&&lastMode!=='idle')){angle=target;runWeight=0;lean=0;wakeWeight=0}
    lastMode=b.mode;
    const delta=Math.atan2(Math.sin(target-angle),Math.cos(target-angle));
    if(reducedMotion){angle+=delta;runWeight=0;wakeWeight=0;return {angle,bob:0,lean:0,gait:0,runWeight:0,squash:0,wakeWeight:0,wakeLean:0}}
    angle+=delta*smooth(8,dt);
    runWeight+=((b.mode==='chase'?1:0)-runWeight)*smooth(9,dt);
    phase+=dt*19;
    const progress=Number.isFinite(b.idle_progress)?Math.max(0,Math.min(1,b.idle_progress)):0;
    const wakeTarget=b.mode==='idle'?Math.max(0,(progress-2/3)*3):0;
    if(b.mode==='held'||b.mode==='air')wakeWeight=0;else wakeWeight+=(wakeTarget-wakeWeight)*smooth(12,dt);
    const wakeLean=.045*Math.sin(phase*.48)*wakeWeight;
    const targetLean=Math.max(-.13,Math.min(.13,-delta*.10))*runWeight;
    lean+=(targetLean-lean)*smooth(9,dt);
    const age=(now-impactAt)/1000,squash=age>=0&&age<.42?.18*Math.exp(-7*age)*Math.cos(19*age):0;
    return {angle,bob:.045*Math.abs(Math.sin(phase))*runWeight+.027*Math.abs(Math.sin(phase*.48))*wakeWeight,lean,gait:phase,runWeight,squash,wakeWeight,wakeLean};
  }
  return {step,reset,impact};
}
