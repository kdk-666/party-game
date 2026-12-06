import {MAP_OBSTACLES,CLASSIC,ARENA} from './world.js';
// Approximation for display only. Server remains authoritative and actual tick timing may differ.
const R=.42,DT=.05;
function blocked(obs,x,z){return obs.some(o=>Math.abs(x-o.x)<o.w/2+R&&Math.abs(z-o.z)<o.d/2+R)}
function spawn(obs,p){
  let x=p.x,z=p.z;const dx=p.dx*.65,dz=p.dz*.65,steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.09));
  for(let i=0;i<steps;i++){const nx=Math.max(ARENA.minX,Math.min(ARENA.maxX,x+dx/steps));if(!blocked(obs,nx,z))x=nx;const nz=Math.max(ARENA.minZ,Math.min(ARENA.maxZ,z+dz/steps));if(!blocked(obs,x,nz))z=nz}
  return {x,z};
}
function bounce(obs,b){
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(b.vx*DT),Math.abs(b.vz*DT))/.08));let hit=false;
  for(let i=0;i<steps;i++){
    const nx=b.x+b.vx*DT/steps;if(nx<ARENA.minX||nx>ARENA.maxX||blocked(obs,nx,b.z)){b.vx=-b.vx*.82;hit=true}else b.x=nx;
    const nz=b.z+b.vz*DT/steps;if(nz<ARENA.minZ||nz>ARENA.maxZ||blocked(obs,b.x,nz)){b.vz=-b.vz*.82;hit=true}else b.z=nz;
  }
  return hit;
}
export function getAimPreview(state){
  if(!state||state.phase!=='playing'||state.remaining<=0||state.bomb?.mode!=='held')return null;
  const p=state.players?.[state.bomb.holder];if(!p||!p.alive||!p.connected||!['x','z','dx','dz'].every(k=>Number.isFinite(p[k]))||Math.hypot(p.dx,p.dz)<1e-5)return null;
  const obs=MAP_OBSTACLES[state.map_name||CLASSIC];if(!obs)return null;
  const origin=spawn(obs,p);let b={...origin,y:1.15,vx:p.dx*7,vz:p.dz*7,vy:4.1};const points=[{x:b.x,z:b.z,hit:false}];
  for(let i=0;i<40;i++){
    const hit=bounce(obs,b);b.y+=b.vy*DT;b.vy-=9*DT;points.push({x:b.x,z:b.z,hit});if(b.y<=.46)break;
  }
  return points;
}
// Stationary holders do not need to run the collision simulation every frame.
export function createAimPreview(){
  let key=null,result=null;
  return state=>{
    const p=state?.players?.[state?.bomb?.holder];
    if(state?.phase!=='playing'||state.remaining<=0||state.bomb?.mode!=='held'||!p||!p.alive||!p.connected){key=null;result=null;return null}
    const next=[state.map_name||CLASSIC,p.x,p.z,p.dx,p.dz];
    if(key&&next.every((v,i)=>v===key[i]))return result;
    key=next;result=getAimPreview(state);return result;
  };
}
