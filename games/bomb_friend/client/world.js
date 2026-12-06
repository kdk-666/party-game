// Shared prototype arena: units are world coordinates, not pixels.
export const WORLD_WIDTH=14, WORLD_DEPTH=14;
export const ARENA={minX:-6.55,maxX:6.55,minZ:-6.55,maxZ:6.55};
export const PLAYER_SPEED=3.4;
export const BOMB_SPEED=4.1; // 약 1.2배 빠르다. 실제 대전에서 조정할 수 있는 시안 값.
export function facingAngle(dx,dz){return Math.atan2(dx,dz)}
export function turnToward(current,target,dt){const diff=Math.atan2(Math.sin(target-current),Math.cos(target-current));return current+diff*Math.min(1,Math.max(0,dt)*12)}
export const BLAST_DURATION=.85;
export function blastAppearance(age,reduceMotion=false){
  const t=Math.max(0,Math.min(1,age/BLAST_DURATION));
  return {active:t<1, radius:reduceMotion?1.15:.35+2.2*t, alpha:(1-t)*.7};
}
export function shadowAppearance(height){
  const t=Math.max(0,Math.min(1,Math.max(0,height)/1.65));
  return {scale:1.05-.42*t, opacity:.34-.18*t};
}
export const CLASSIC='기본 경기장', RICOCHET='반사 놀이터';
const classic=[[-3.675,-2.625,1.8,1.15],[3.675,2.625,1.8,1.15],[3.5,-4.375,1.1,1.1],[-3.5,4.375,1.1,1.1],[0,-4.9,2.1,.65],[0,4.9,2.1,.65],[-4.944,.35,1.2,1.1],[4.944,-.35,1.2,1.1]];
const ricochet=[[-2.363,-1.575,.55,3],[2.363,1.575,.55,3],[0,-4.2,3,.55],[0,4.2,3,.55],[-4.375,0,.6,2.8],[4.375,0,.6,2.8]];
const decorate=(items)=>items.map(([x,z,w,d],i)=>({x,z,w,d,h:1.85,color:['#a1dbc3','#a1dbc3','#f3c576','#f3c576','#efaaa1','#efaaa1','#b2d7ee','#b2d7ee'][i],top:['#e8fff2','#e8fff2','#fff0c8','#fff0c8','#fff0e5','#fff0e5','#f2fbff','#f2fbff'][i]}));
export const MAP_OBSTACLES={[CLASSIC]:decorate(classic),[RICOCHET]:decorate(ricochet)};
export const OBSTACLES=MAP_OBSTACLES[CLASSIC];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function blocked(x,z,r){return OBSTACLES.some(o=>Math.abs(x-o.x)<o.w/2+r && Math.abs(z-o.z)<o.d/2+r)}
export function moveCircle(x,z,dx,dz,r=.48){
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/.09));
  for(let i=0;i<steps;i++){const nx=clamp(x+dx/steps,ARENA.minX,ARENA.maxX);if(!blocked(nx,z,r))x=nx;const nz=clamp(z+dz/steps,ARENA.minZ,ARENA.maxZ);if(!blocked(x,nz,r))z=nz;}
  return {x,z};
}
export function bounceCircle(x,z,vx,vz,dt,r=.40){
  const steps=Math.max(1,Math.ceil(Math.max(Math.abs(vx*dt),Math.abs(vz*dt))/.08));let hits=0;
  for(let i=0;i<steps;i++){
    let nx=x+vx*dt/steps;
    if(nx<ARENA.minX||nx>ARENA.maxX||blocked(nx,z,r)){vx=-vx*.82;hits++;}else x=nx;
    let nz=z+vz*dt/steps;
    if(nz<ARENA.minZ||nz>ARENA.maxZ||blocked(x,nz,r)){vz=-vz*.82;hits++;}else z=nz;
  }
  return {x,z,vx,vz,hits};
}
// BFS over a small grid; 8-neighbour motion prevents the walking bomb getting
// trapped behind solid props. Never cross a diagonally blocked corner.
export function findDirection(x,z,tx,tz,r=.41){
  const cell=.4, ox=Math.ceil(ARENA.minX/cell)*cell,oz=Math.ceil(ARENA.minZ/cell)*cell;
  const nx=Math.floor((ARENA.maxX-ox)/cell)+1,nz=Math.floor((ARENA.maxZ-oz)/cell)+1;
  const at=(i,j)=>({x:ox+i*cell,z:oz+j*cell});
  const free=(i,j)=>{if(i<0||j<0||i>=nx||j>=nz)return false;const p=at(i,j);return !blocked(p.x,p.z,r)};
  function nearest(x,z){
    const cx=Math.max(0,Math.min(nx-1,Math.round((x-ox)/cell))),cz=Math.max(0,Math.min(nz-1,Math.round((z-oz)/cell)));
    let best=null,dist=Infinity;
    for(let ring=0;ring<Math.max(nx,nz);ring++){
      for(let j=Math.max(0,cz-ring);j<=Math.min(nz-1,cz+ring);j++)for(let i=Math.max(0,cx-ring);i<=Math.min(nx-1,cx+ring);i++){
        if(Math.max(Math.abs(i-cx),Math.abs(j-cz))!==ring||!free(i,j))continue;
        const p=at(i,j),d=(p.x-x)**2+(p.z-z)**2;if(d<dist){dist=d;best=[i,j]}
      }
      if(best && ring*cell>Math.sqrt(dist)+cell)return best;
    }
    return best;
  }
  const start=nearest(x,z),goal=nearest(tx,tz);if(!start||!goal)return {x:0,z:0};
  const key=(i,j)=>j*nx+i, startKey=key(...start), goalKey=key(...goal);let queue=[startKey],head=0;const prev=new Map([[startKey,-1]]);
  while(head<queue.length&&!prev.has(goalKey)){const k=queue[head++],i=k%nx,j=Math.floor(k/nx);for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){const a=i+di,b=j+dj,kk=key(a,b);if(!free(a,b)||prev.has(kk)||(di&&dj&&(!free(i+di,j)||!free(i,j+dj))))continue;prev.set(kk,k);queue.push(kk)}}
  if(!prev.has(goalKey))return {x:0,z:0};let path=[],k=goalKey;while(k!==-1){path.push(k);k=prev.get(k)}path.reverse();
  let aim={x:tx,z:tz};for(let n=1;n<path.length;n++){const q=at(path[n]%nx,Math.floor(path[n]/nx));if(Math.hypot(q.x-x,q.z-z)>.48){aim=q;break;}}
  let dx=aim.x-x,dz=aim.z-z,len=Math.hypot(dx,dz);return len>1e-5?{x:dx/len,z:dz/len}:{x:0,z:0};
}
