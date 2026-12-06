// Original block-shaped particles: bright flames followed by dark rising smoke.
// Pure functions are shared by the 3D renderer and the 2D fallback.
export const EXPLOSION_DURATION=1.8;
export const PARTICLE_COUNT=42;
const flames=['#fff1a0','#ffcc46','#ff942e','#ee592b'];
const smoke=['#202126','#292a30','#37383c','#49494b'];
function rand(n){const v=Math.sin(n*127.1+53.7)*43758.5453;return v-Math.floor(v)}
export function explosionParticle(index,age,reduced=false){
  const isSmoke=index>=18, k=isSmoke?index-18:index;
  const angle=(k/(isSmoke?24:18))*Math.PI*2+rand(index+5)*.34;
  const delay=isSmoke?rand(index+2)*.065:rand(index+3)*.055;
  const life=isSmoke?1.18+rand(index+8)*.24:.78+rand(index+8)*.22;
  const u=(age-delay)/life;
  if(u<0||u>=1)return {visible:false};
  const motion=reduced?.45:u;
  const growth=1-Math.pow(1-motion,2);
  const spread=(isSmoke?.22+growth*1.5:.22+growth*1.75)*(.6+rand(index+12)*.7);
  const x=Math.cos(angle)*spread,z=Math.sin(angle)*spread;
  const y=isSmoke?.18+growth*(1.4+rand(index+14)*1.6):.1+Math.sin(motion*Math.PI)*(0.45+rand(index+15));
  const opacity=Math.min(1,u*8)*Math.min(1,(1-u)*(isSmoke?2.8:3));
  const size=isSmoke?(.27+growth*.36)*(.8+rand(index+16)*.6):(.25+(1-motion)*.32)*(.75+rand(index+16)*.5);
  return {visible:true,x,y,z,opacity,size,color:(isSmoke?smoke:flames)[k%4],smoke:isSmoke};
}
