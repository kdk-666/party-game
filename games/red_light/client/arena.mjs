import {worldZ,DISTANCE,MAX_SPEED} from "./race.mjs";
import {advanceGait,limbPose} from './run-animation.mjs';
import * as T from './three.module.mjs';
export function createArena(host, read) {
let stopped=false, frame;
const scene=new T.Scene();const sky=document.createElement("canvas");sky.width=2;sky.height=256;const sk=sky.getContext("2d");const gradient=sk.createLinearGradient(0,0,0,256);gradient.addColorStop(0,"#42b5f5");gradient.addColorStop(1,"#c7f0ff");sk.fillStyle=gradient;sk.fillRect(0,0,2,256);scene.background=new T.CanvasTexture(sky);scene.background.colorSpace=T.SRGBColorSpace;scene.fog=new T.Fog(0xbceaff,125,390);
const camera=new T.PerspectiveCamera(58,1,.1,420);const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.outputColorSpace=T.SRGBColorSpace;host.append(renderer.domElement);
renderer.toneMapping=T.NeutralToneMapping;renderer.toneMappingExposure=1.05;scene.add(new T.HemisphereLight(0xe8f7ff,0xffd9a3,1.65));const sun=new T.DirectionalLight(0xfff4df,2.1);sun.position.set(-8,16,8);sun.castShadow=true;Object.assign(sun.shadow.camera,{left:-18,right:18,top:18,bottom:-18});sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.015;sun.shadow.bias=-.0002;scene.add(sun);
function mesh(g,c,x,y,z,parent=scene){const m=new T.Mesh(g,new T.MeshStandardMaterial({color:c,roughness:.48,metalness:.02}));m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m}
const box=(w,h,d,c,x,y,z,p)=>mesh(new T.BoxGeometry(w,h,d),c,x,y,z,p);const ball=(r,c,x,y,z,p)=>mesh(new T.SphereGeometry(r,24,16),c,x,y,z,p);
const glow=(w,h,d,color,x,y,z,p=scene)=>{const m=box(w,h,d,color,x,y,z,p);m.material.emissive.setHex(color);m.material.emissiveIntensity=1.4;return m};
// Original sandy playground and rounded mascot, no external character assets.
const strips=[],lamps=[];
// Coordinated outdoor arena: sandstone, teal and warm coral.
// Ocean surrounds the elevated beach court.
const sea=mesh(new T.PlaneGeometry(800,800),0x27b9ce,0,-1.4,-70);sea.rotation.x=-Math.PI/2;sea.castShadow=false;sea.material.roughness=.36;sea.receiveShadow=false;
// World-space animated ripples, sun glints and distance-softened water.
const waterTime={value:0};
sea.material.onBeforeCompile=shader=>{
 shader.uniforms.waterTime=waterTime;
 shader.vertexShader='varying vec3 waterWorld;\n'+shader.vertexShader;
 shader.vertexShader=shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nwaterWorld=(modelMatrix*vec4(transformed,1.0)).xyz;');
 shader.fragmentShader='uniform float waterTime; varying vec3 waterWorld;\n'+shader.fragmentShader;
 shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
 vec2 p=waterWorld.xz; float t=waterTime;
 float w=sin(p.x*.55+p.y*.84-t*1.4)+.48*sin(p.x*1.2-p.y*.38+t*.9)+.22*sin(p.y*2.4+p.x*.7-t*2.0);
 float detail=1.0-smoothstep(45.0,180.0,length(cameraPosition.xz-p));
 diffuseColor.rgb*=1.0+w*.065*detail;
 float glint=pow(max(0.0,sin(p.x*1.7+p.y*1.15-t*1.3)*sin(p.y*.66-p.x*.25+t*.55)),12.0);
 diffuseColor.rgb+=vec3(.25,.34,.32)*glint*detail;
 `);
};
const deck=box(46,1.1,98,0xf5e4c9,0,-.65,-20);deck.castShadow=false;
const sand=document.createElement('canvas');sand.width=sand.height=512;const sc=sand.getContext('2d');let seed=37;function rand(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
sc.fillStyle='#ecd5ae';sc.fillRect(0,0,512,512);for(let i=0;i<180;i++){const x=rand()*512,y=rand()*512,r=15+rand()*65;const g=sc.createRadialGradient(x,y,0,x,y,r);g.addColorStop(0,i%2?'#c18a3509':'#fff2ce18');g.addColorStop(1,'#ecd5ae00');sc.fillStyle=g;sc.fillRect(x-r,y-r,r*2,r*2);}for(let i=0;i<10000;i++){sc.fillStyle=rand()<.5?'#c18a3518':'#fff1cc30';sc.fillRect(rand()*512,rand()*512,1+rand()*2,1+rand()*2)}const tex=new T.CanvasTexture(sand);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(4,9);tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());const field=box(28,.12,80,0xffffff,0,-.06,-20);field.material.map=tex;field.material.bumpMap=tex;field.material.bumpScale=.045;
const teal=0x36a9e8,cream=0xfff8ec,navy=0x245b93;
// Elliptical bowl: continuous curved architecture, no repeated decoration.
function ovalBand(rx,rz,width,y,height,color){
 const shape=new T.Shape();shape.absellipse(0,0,rx+width,rz+width,0,Math.PI*2,false,0);
 const hole=new T.Path();hole.absellipse(0,0,rx,rz,0,Math.PI*2,true,0);shape.holes.push(hole);
 const g=new T.ExtrudeGeometry(shape,{depth:height,bevelEnabled:true,bevelThickness:.12,bevelSize:.12,bevelSegments:3,curveSegments:64});
 const m=mesh(g,color,0,y,-20);m.rotation.x=-Math.PI/2;return m;
}
// Broad oval sand surface and layered seating bowl.
field.visible=false;
const oval=mesh(new T.CircleGeometry(1,128),0xffffff,0,.002,-20);oval.rotation.x=-Math.PI/2;oval.scale.set(22,52,1);oval.material.map=tex;oval.material.bumpMap=tex;oval.material.bumpScale=.045;oval.material.roughness=.9;oval.castShadow=false;
// Open-ended resort court: low cream retaining walls and coral padded rails.
for(const side of [-1,1]){
 const x=side*22;
 box(1.8,.85,86,0xfff3dc,x,.42,-17);
 const rail=mesh(new T.CapsuleGeometry(.55,84,8,16),0xe8a28a,x,1.12,-17);rail.rotation.x=Math.PI/2;
 for(const z of [15,-8,-31,-54]){const post=mesh(new T.CylinderGeometry(.65,.8,1.65,24),0xfff3dc,x,.82,z);ball(.65,0x36b9bd,x,1.65,z);}
}
box(24,.018,.22,0xffffff,0,.018,worldZ(DISTANCE));
box(24,.018,.35,0xffffff,0,.018,worldZ(0));
function mascot(color){const g=new T.Group();scene.add(g);const torso=new T.Group();g.add(torso);const body=mesh(new T.CapsuleGeometry(.55,.68,12,32),color,0,1.23,0,torso);body.scale.set(1,1,.86);const belly=ball(.43,0xffefd5,0,1.27,-.39,torso);belly.scale.set(.88,1.05,.29);for(const x of [-.15,.15]){const eye=ball(.065,0x273548,x,1.48,-.50,torso);eye.scale.set(.8,1.3,.65);ball(.018,0xffffff,x-.015,1.50,-.54,torso);}const limbs=[];for(const side of [-1,1])for(const arm of [true,false]){const pivot=new T.Group();pivot.position.set(side*(arm?.56:.27),arm?1.38:.60,0);g.add(pivot);const joint=new T.Group();joint.position.y=arm?-.23:-.22;pivot.add(joint);const end=new T.Group();end.position.y=arm?-.17:-.20;joint.add(end);if(arm){pivot.rotation.z=side*.24;mesh(new T.CapsuleGeometry(.15,.22,8,20),color,0,-.17,0,pivot);const hand=ball(.18,color,0,-.11,0,joint);hand.scale.set(.9,1.25,1);}else{mesh(new T.CapsuleGeometry(.17,.15,8,20),color,0,-.13,0,pivot);const shoe=ball(.23,0xfff1d9,0,-.03,-.09,end);shoe.scale.set(.85,.60,1.35);}pivot.userData.joint=joint;pivot.userData.end=end;limbs.push(pivot);}return {g,limbs,torso};}
const player=mascot(0x35a9d8);player.g.scale.setScalar(1.55);
const sentinelPerson=mascot(0xf0a43d);const sentinel=sentinelPerson.g;sentinel.scale.setScalar(5.2);sentinel.position.set(0,0,worldZ(0)-5);
const sentinelEye=glow(.35,.12,.12,0x45e6bd,0,1.48,-.53,sentinel);
// Pooled cartoon elimination effect, independent of game timing.
function eliminationEffect(runner){
const beam=new T.Mesh(new T.CylinderGeometry(.095,.095,1,12),new T.MeshBasicMaterial({color:0xff2244,transparent:true}));scene.add(beam);beam.visible=false;
const core=new T.Mesh(new T.CylinderGeometry(.035,.035,1,10),new T.MeshBasicMaterial({color:0xfff5db}));scene.add(core);core.visible=false;
function fx(g,c){const m=new T.Mesh(g,new T.MeshBasicMaterial({color:c,transparent:true,depthWrite:false}));scene.add(m);m.visible=false;return m;}
const flash=fx(new T.SphereGeometry(1,16,12),0xffe6a0);const ring=fx(new T.RingGeometry(.85,1,48),0xffc36b);ring.rotation.x=-Math.PI/2;
const burst=[];for(let i=0;i<84;i++){const smoke=i>=60;const m=fx(new T.SphereGeometry(smoke?.35:.13,8,6),smoke?0x998b79:[0xffa329,0xffe26a,0xffffff,0xff6340][i%4]);burst.push({m,v:new T.Vector3(),smoke});}
let eliminatedAt=null,burstStarted=false;const origin=new T.Vector3();
function update(t,dt){if(eliminatedAt===null)return;const age=(t-eliminatedAt)/1000;const a=sentinelEye.getWorldPosition(new T.Vector3()),b=runner.g.position.clone().add(new T.Vector3(0,1.7,0));if(age<.3)sentinelEye.material.emissiveIntensity=6;for(const m of [beam,core]){m.visible=age>=.08&&age<.30;m.position.copy(a).add(b).multiplyScalar(.5);m.scale.y=a.distanceTo(b);m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());}if(age>=.24&&!burstStarted){burstStarted=true;runner.g.visible=false;origin.copy(b);for(const p of burst){p.m.visible=true;p.m.position.copy(origin);p.m.scale.setScalar(.8+rand());p.v.set((rand()-.5)*(p.smoke?3:12),2+rand()*(p.smoke?3:7),(rand()-.5)*(p.smoke?3:12));}}if(!burstStarted)return;const u=age-.24;flash.visible=u<.22;flash.position.copy(origin);flash.scale.setScalar(.6+Math.min(1,u/.22)*2.6);flash.material.opacity=Math.max(0,1-u/.22);ring.visible=u<.65;ring.position.set(origin.x,.06,origin.z);ring.scale.setScalar(.5+u*9);ring.material.opacity=Math.max(0,1-u/.65);for(const p of burst){const life=p.smoke?1.5:.85;p.v.y+=(p.smoke?.3:-10)*dt;p.m.position.addScaledVector(p.v,dt);if(p.smoke)p.m.scale.addScalar(dt*1.4);p.m.material.opacity=Math.max(0,1-u/life)*(p.smoke?.45:1);p.m.visible=u<life;}}

return {update,reset(){eliminatedAt=null;burstStarted=false;for(const m of [beam,core,flash,ring])m.visible=false;runner.g.visible=true;for(const b of burst)b.m.visible=false;},start(){eliminatedAt=performance.now();burstStarted=false;}};
}
const ownEffect=eliminationEffect(player);
const listeners=new AbortController();
host.addEventListener("runner-reset",()=>ownEffect.reset(),{signal:listeners.signal});
host.addEventListener("runner-eliminated",()=>ownEffect.start(),{signal:listeners.signal});
const drone=new T.Group();const eye=sentinelEye;
const dust=[];for(let i=0;i<18;i++){const m=ball(.13,0xd8b37b,0,0,0);m.material.transparent=true;m.material.depthWrite=false;m.castShadow=false;m.visible=false;dust.push({m,life:0});}let dustIndex=0;function puff(z){for(let i=0;i<3;i++){const d=dust[dustIndex++%dust.length];d.life=.42;d.m.visible=true;d.m.position.set((rand()-.5)*.9,.13,z+.4+rand()*.5);d.m.scale.setScalar(.6);}}host.addEventListener('runner-step',()=>puff(player.g.position.z),{signal:listeners.signal});
for(let remaining=0;remaining<=DISTANCE;remaining+=10){const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;const ctx=canvas.getContext('2d');ctx.fillStyle='#65452b';ctx.font='bold 76px sans-serif';ctx.textAlign='center';ctx.fillText(`${remaining} m`,256,90);const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;const marker=new T.Mesh(new T.PlaneGeometry(3.8,.95),new T.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));marker.rotation.x=-Math.PI/2;marker.position.set(-5,.045,worldZ(remaining)+.65);scene.add(marker)}
const scan=new T.Mesh(new T.PlaneGeometry(27,65),new T.MeshBasicMaterial({color:0xff334f,transparent:true,opacity:.13,depthWrite:false,side:T.DoubleSide}));scan.rotation.x=-Math.PI/2;scan.position.set(0,.09,-20);scene.add(scan);scan.visible=false;
const gate=new T.Group();scene.add(gate);gate.position.z=worldZ(0)-1;
// Open finish arch: broad rounded coral frame with ivory inset and brand plaque.
const stageZ=worldZ(0)-5;
const archZ=stageZ-2;
// Sculpted event portal: beveled rectangular frame, open ocean view.
function portal(outer,inner,color,depth,z){
 const sh=new T.Shape();
 const trace=(w,h,r,reverse=false)=>{const x=w/2;const q=new T.Path();q.moveTo(-x,0);q.lineTo(-x,h-r);q.quadraticCurveTo(-x,h,-x+r,h);q.lineTo(x-r,h);q.quadraticCurveTo(x,h,x,h-r);q.lineTo(x,0);return q;};
 const o=trace(...outer),i=trace(...inner);const pts=o.getPoints(24).concat(i.getPoints(24).reverse());sh.setFromPoints(pts);sh.closePath();
 const g=new T.ExtrudeGeometry(sh,{depth,bevelEnabled:true,bevelThickness:.32,bevelSize:.32,bevelSegments:5,curveSegments:24});return mesh(g,color,0,.15,z);
}
portal([40,19,7],[33,15.5,5],0xc95e49,2.5,archZ-1.25);
portal([39.2,18.6,6.8],[33.8,15.9,5.2],0xf49a76,.32,archZ+1.25);
function roundedPanel(w,h,d,r,color,x,y,z){const sh=new T.Shape();const l=-w/2,b=-h/2;sh.moveTo(l+r,b);sh.lineTo(l+w-r,b);sh.quadraticCurveTo(l+w,b,l+w,b+r);sh.lineTo(l+w,b+h-r);sh.quadraticCurveTo(l+w,b+h,l+w-r,b+h);sh.lineTo(l+r,b+h);sh.quadraticCurveTo(l,b+h,l,b+h-r);sh.lineTo(l,b+r);sh.quadraticCurveTo(l,b,l+r,b);return mesh(new T.ExtrudeGeometry(sh,{depth:d,bevelEnabled:true,bevelThickness:.15,bevelSize:.15,bevelSegments:4,curveSegments:12}),color,x,y,z);}
for(const x of [-18.25,18.25]){roundedPanel(5.3,2.1,4,.65,0xfff5df,x,1.05,archZ-2);roundedPanel(3.3,1.15,.4,.3,0xfff5df,x,8,archZ+1.7);}
roundedPanel(22,5.4,1.1,1.1,0xfff5df,0,18.5,archZ+1.1);
const logo=document.createElement('canvas');logo.width=1536;logo.height=384;const lc=logo.getContext('2d');lc.textAlign='center';lc.textBaseline='middle';lc.fillStyle='#174963';lc.font='900 172px sans-serif';lc.fillText('RELAY MINI',768,145);lc.fillStyle='#c95e49';lc.font='bold 76px sans-serif';lc.fillText('F I N I S H',768,285);const lt=new T.CanvasTexture(logo);lt.colorSpace=T.SRGBColorSpace;lt.anisotropy=renderer.capabilities.getMaxAnisotropy();
const plaque=new T.Mesh(new T.PlaneGeometry(21,5.25),new T.MeshBasicMaterial({map:lt,transparent:true,depthWrite:false}));plaque.position.set(0,18.5,archZ+2.4);scene.add(plaque);
// Checker finish stripe, separate from the start line.
for(let i=0;i<24;i++)for(let j=0;j<2;j++)box(1.4,.022,.85,(i+j)%2?0xe58b72:0xfff8ec,(i-11.5)*1.4,.032,worldZ(0)+(j-.5)*.85);
sentinel.position.y=0;
// Distinct procedural cloud silhouettes with softly shaded interiors and crisp soft edges.
const clouds=[];
for(const [idx,x,y,z,w,h] of [[0,-90,48,-170,65,19],[1,65,63,-205,82,25],[2,120,30,-240,52,13]]){
 const c=document.createElement('canvas');c.width=768;c.height=256;const ctx=c.getContext('2d');
 const lobes=[[[.17,.65,.13,.20],[.32,.51,.18,.31],[.51,.43,.20,.37],[.69,.57,.16,.25],[.83,.68,.11,.17]],[[.15,.68,.11,.15],[.29,.59,.15,.23],[.45,.43,.18,.35],[.61,.49,.18,.30],[.78,.63,.16,.19]],[[.20,.66,.16,.17],[.39,.55,.21,.26],[.61,.57,.19,.23],[.80,.68,.12,.14]]][idx];
 ctx.filter='blur(5px)';ctx.beginPath();for(const [cx,cy,rx,ry] of lobes){ctx.moveTo((cx+rx)*768,cy*256);ctx.ellipse(cx*768,cy*256,rx*768,ry*256,0,0,Math.PI*2);}const grad=ctx.createLinearGradient(0,30,0,220);grad.addColorStop(0,'#ffffff');grad.addColorStop(.55,'#ffffff');grad.addColorStop(1,'#d7eaf4');ctx.fillStyle=grad;ctx.fill();
 const texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;const sprite=new T.Sprite(new T.SpriteMaterial({map:texture,transparent:true,depthWrite:false,fog:false}));sprite.position.set(x,y,z);sprite.scale.set(w,h,1);scene.add(sprite);clouds.push({sprite,x});
}
// Low-cost contact shading below the two mascots.
const ac=document.createElement('canvas');ac.width=ac.height=128;const ax=ac.getContext('2d');const ag=ax.createRadialGradient(64,64,8,64,64,64);ag.addColorStop(0,'rgba(77,48,23,.36)');ag.addColorStop(1,'rgba(77,48,23,0)');ax.fillStyle=ag;ax.fillRect(0,0,128,128);const at=new T.CanvasTexture(ac);function contact(size){const m=new T.Mesh(new T.PlaneGeometry(size,size),new T.MeshBasicMaterial({map:at,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));m.rotation.x=-Math.PI/2;scene.add(m);return m;}const playerContact=contact(3.4),sentinelContact=contact(10);sentinelContact.position.set(0,.035,stageZ);
const doors=[];
// Limit expensive shadow updates to the player's vicinity.
sun.target.position.set(0,0,10);scene.add(sun.target);
let gait=0,lastHit=0,flashUntil=0,last=performance.now(),z=10;function draw(t){if(stopped)return;frame=requestAnimationFrame(draw);const dt=Math.min(.05,(t-last)/1000);last=t;waterTime.value=t*.001;for(const c of clouds)c.sprite.position.x=c.x+Math.sin(t*.000035)*6;const {distance,speed,signal,hit,spectateIndex=-1,others=[]}=read();const target=worldZ(Number.isFinite(distance)?distance:DISTANCE);const previousZ=z;const reset=Math.abs(target-z)>5;z=reset?target:T.MathUtils.lerp(z,target,1-Math.exp(-dt*12));player.g.position.z=z;sun.position.z=z+8;sun.target.position.z=z;const red=signal.startsWith('빨간불')||signal==='탈락',done=signal.includes('도착');const moving=speed>.05&&!red&&!done;const effort=T.MathUtils.clamp(speed/MAX_SPEED,0,1);if(reset)gait=0;else if(moving){const old=gait;gait=advanceGait(gait,Math.max(0,previousZ-z),effort);if(gait<old||Math.floor(gait/Math.PI)!==Math.floor(old/Math.PI))host.dispatchEvent(new Event("runner-step"));}const blend=1-Math.exp(-dt*22);if(!red){player.limbs.forEach((l,i)=>{const pose=limbPose(gait,i,effort,moving);l.rotation.x=T.MathUtils.lerp(l.rotation.x,pose.upper,blend);l.userData.joint.rotation.x=T.MathUtils.lerp(l.userData.joint.rotation.x,pose.lower,blend);l.userData.end.rotation.x=T.MathUtils.lerp(l.userData.end.rotation.x,pose.end,blend)});player.g.position.y=T.MathUtils.lerp(player.g.position.y,moving?Math.max(0,Math.cos(gait*2))*.028:0,blend);}if(!red){const squash=moving?Math.cos(gait*2)*.018:0;player.torso.scale.set(1-squash*.5,1+squash,1-squash*.5);player.torso.rotation.y=moving?Math.sin(gait)*.045:0;player.torso.rotation.z=moving?Math.cos(gait)*.018:0;}sentinel.rotation.y=T.MathUtils.lerp(sentinel.rotation.y,red?Math.PI:0,1-Math.exp(-dt*7));if(hit>lastHit)flashUntil=t+350;lastHit=hit;host.classList.toggle("violation",t<flashUntil);sentinelEye.material.color.setHex(red?0xff334f:0x45e6bd);sentinelEye.material.emissive.setHex(red?0xff334f:0x45e6bd);sentinelEye.material.emissiveIntensity=t<flashUntil?4:1.4;const hue=red?0xff334f:0x45e6bd;eye.material.color.setHex(hue);eye.material.emissive.setHex(hue);scan.visible=red;for(const l of lamps){l.color.setHex(red?0xff3030:0x80cfff);l.intensity=Math.abs(l.position.z-z)<18?(red?48:24):0;}scan.material.opacity=.10+.04*Math.sin(t*.009);drone.position.y=3.6+.12*Math.sin(t*.003);for(const strip of strips){strip.material.emissive.setHex(red?0xff334f:0x39cfe8);strip.material.emissiveIntensity=red?1.4:.6+1.2*Math.exp(-Math.abs(strip.position.z-z)*.45)}doors.forEach((door,i)=>door.position.x=T.MathUtils.lerp(door.position.x,(i?1:-1)*(done?4.6:1.52),.1));for(const d of dust){if(d.life>0){d.life-=dt;d.m.visible=d.life>0;d.m.material.opacity=Math.max(0,d.life/.42)*.55;d.m.position.y+=dt*.45;d.m.scale.addScalar(dt*2);}}camera.position.set(0,4.8,z+8.4);camera.lookAt(0,1.9,z-8);camera.fov=60;camera.updateProjectionMatrix();const w=host.clientWidth,h=host.clientHeight;if(w&&h&&(renderer.domElement.width!==Math.floor(w*renderer.getPixelRatio())||renderer.domElement.height!==Math.floor(h*renderer.getPixelRatio()))){renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix()}ownEffect.update(t,dt);playerContact.position.set(0,.035,z);playerContact.visible=player.g.visible;for(let i=0;i<rivals.length;i++){const r=rivals[i],o=others[i];if(!o||o.disconnected){if(r.out)r.effect.reset();r.out=false;r.initialized=false;r.g.visible=false;continue;}if(o.out&&!r.out){r.g.position.set((i+1)*3,0,worldZ(o.distance));r.effect.start();host.dispatchEvent(new Event("rival-eliminated"));}else if(!o.out&&r.out){r.effect.reset();r.initialized=false;}r.out=o.out;if(!r.out)r.g.visible=true;if(o&&!r.out){const target=worldZ(o.distance),previous=r.g.position.z;const reset=!r.initialized||Math.abs(target-previous)>5;r.initialized=true;const next=reset?target:T.MathUtils.lerp(previous,target,1-Math.exp(-dt*12));const delta=Math.max(0,previous-next);r.g.position.x=(i+1)*3;r.g.position.z=next;const moving=!reset&&signal==='초록불'&&delta>dt*.05;const effort=T.MathUtils.clamp(delta/Math.max(dt,.001)/MAX_SPEED,0,1);if(reset)r.phase=0;else if(moving)r.phase=advanceGait(r.phase||0,delta,effort);if(!red){r.limbs.forEach((l,j)=>{const p=limbPose(r.phase||0,j,effort,moving);l.rotation.x=T.MathUtils.lerp(l.rotation.x,p.upper,blend);l.userData.joint.rotation.x=T.MathUtils.lerp(l.userData.joint.rotation.x,p.lower,blend);l.userData.end.rotation.x=T.MathUtils.lerp(l.userData.end.rotation.x,p.end,blend);});r.g.position.y=T.MathUtils.lerp(r.g.position.y,moving?Math.max(0,Math.cos(r.phase*2))*.028:0,blend);const squash=moving?Math.cos(r.phase*2)*.018:0;r.torso.scale.set(1-squash*.5,1+squash,1-squash*.5);r.torso.rotation.y=moving?Math.sin(r.phase)*.045:0;r.torso.rotation.z=moving?Math.cos(r.phase)*.018:0;}}r.effect.update(t,dt);}const watched=rivals[spectateIndex];if(watched&&watched.g.visible&&!watched.out){const {x,z}=watched.g.position;camera.position.set(x,4.8,z+8.4);camera.lookAt(x,1.9,z-8);}renderer.render(scene,camera)}
const rivals=[0xf36c88,0xf6b53f,0x8e78e8].map(c=>{const r=mascot(c);r.effect=eliminationEffect(r);r.out=false;return r;});frame=requestAnimationFrame(draw);
return ()=>{listeners.abort();stopped=true;cancelAnimationFrame(frame);scene.traverse(o=>{o.geometry?.dispose();if(o.material){for(const v of Object.values(o.material))if(v?.isTexture)v.dispose();o.material.dispose();}});renderer.dispose();renderer.domElement.remove();};
}
