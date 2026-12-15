export const DISTANCE=60, MAX_SPEED=4, TIME_LIMIT=60;
export const speedFromPhone=a=>MAX_SPEED*Math.pow(Math.min(1,Math.max(0,(a-.15)/6.85)),.88);
export const worldZ=remaining=>10-(DISTANCE-remaining);
export class SpeedRamp {
 constructor(){this.reset()}
 reset(){this.speed=0;this.last=null}
 update(t,target){if(!Number.isFinite(target)||target<=0){this.reset();return 0}const dt=this.last===null?0:Math.min(.15,Math.max(0,(t-this.last)/1000));this.last=t;this.speed=target>=this.speed?Math.min(target,this.speed+(MAX_SPEED/.15)*dt):Math.max(target,this.speed-3*dt);return this.speed}
}
