// Compact mascot gait: two alternating steps per cycle.
export function advanceGait(phase,distance,effort){
 const stride=.65+.95*Math.max(0,Math.min(1,effort));
 return (phase+Math.max(0,distance)*2*Math.PI/stride)%(2*Math.PI);
}
export function limbPose(phase,index,effort,moving){
 if(!moving)return {upper:0,lower:0,end:0};
 const arm=index%2===0,side=index<2?1:-1;
 const wave=Math.sin(phase)*side, lift=Math.pow(Math.max(0,Math.cos(phase)*side),1.5);
 if(arm)return {upper:-wave*(.32+.24*effort)-.06,lower:.30+.15*lift,end:0};
 const upper=wave*(.32+.18*effort);
 const lower=-lift*(.18+.24*effort);
 return {upper,lower,end:-(upper+lower)*.65};
}
