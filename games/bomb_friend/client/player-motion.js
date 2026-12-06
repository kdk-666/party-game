// Display-only animation; never changes or extrapolates authoritative player positions.
export function createPlayerMotion({reducedMotion=false,index=0}={}){
  let angle=null,lastX=null,lastZ=null,lastTime=null,lastMoved=-Infinity,weight=0,phase=index*1.4;
  function reset(){angle=null;lastX=null;lastZ=null;lastTime=null;lastMoved=-Infinity;weight=0;phase=index*1.4}
  function step(player,now){
    const dt=lastTime===null?0:Math.max(0,Math.min(.1,(now-lastTime)/1000));lastTime=now;
    if(lastX!==null){const distance=Math.hypot(player.x-lastX,player.z-lastZ);if(distance>1){lastMoved=-Infinity;weight=0;lastX=player.x;lastZ=player.z}else if(distance>.001){lastMoved=now;lastX=player.x;lastZ=player.z}}
    else{lastX=player.x;lastZ=player.z}
    const valid=Number.isFinite(player.dx)&&Number.isFinite(player.dz)&&Math.hypot(player.dx,player.dz)>1e-5;
    const target=valid?Math.atan2(player.dx,player.dz):(angle??0);
    if(angle===null)angle=target;
    const delta=Math.atan2(Math.sin(target-angle),Math.cos(target-angle));
    if(reducedMotion){angle+=delta;weight=0;return {angle,weight:0,gait:0,bob:0,tilt:0}}
    angle+=delta*(1-Math.exp(-10*dt));
    weight+=((now-lastMoved<120?1:0)-weight)*(1-Math.exp(-9*dt));
    phase+=dt*12;
    return {angle,weight,gait:phase,bob:.07*Math.abs(Math.sin(phase))*weight,tilt:.07*Math.sin(phase)*weight};
  }
  return {step,reset};
}
