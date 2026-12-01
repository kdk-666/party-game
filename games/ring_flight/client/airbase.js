import * as T from './vendor/three.module.js';

import {mountainPass} from './ridges.js';

export const railLength=340/3.6*2, railStart=-70-railLength;
// Straight tunnel, rounded transition, then an inclined exit and hinged ramp.
const bend=.62, blend=.12, grade=20/(railLength*(1-bend-blend/2));
export function railHeight(u){
  const d=Math.max(0,u-bend);
  return 8+grade*railLength*(d<blend?d*d/(2*blend):d-blend/2);
}
export const railPitch=u=>Math.atan(grade*T.MathUtils.clamp((u-bend)/blend,0,1));

const bays=11, lampOffset=.34;
// u measures actual rail distance. The gap appears first; ambient light follows.
export function doorOpening(u){return T.MathUtils.smoothstep(u,.22,.96);}
export function incomingLight(u){return doorOpening(u)*T.MathUtils.smoothstep(u,.38,1);}
export function launchLight(distance){
  const u=T.MathUtils.clamp((distance-railStart)/railLength,0,1);
  const daylight=incomingLight(u);
  const d=Math.abs((u*bays-lampOffset)-Math.round(u*bays-lampOffset));
  return {daylight,reflection:(1-daylight)*Math.exp(-18*d*d)};
}

export function buildAirbase(){
  const base=new T.Group(), parts=[], lamps=[];
  base.add(mountainPass());
  function box(x,y,s,w,h,d,color,pitch=0){
    parts.push({x,y,s,w,h,d,color,pitch});
  }
  const steel=0x35485a, deck=0x708393, stripe=0xefab44;
  for(let i=0;i<28;i++){
    const u=(i+.5)/28,s=railStart+railLength*u,y=railHeight(u),pitch=railPitch(u);
    box(0,y-.55,s,20,1.1,railLength/28+.5,steel,pitch);
    for(const side of [-1,1]){
      box(side*7,y+.12,s,.36,.22,railLength/28+.5,stripe,pitch);
      if(i%3===0)box(side*9,y+.26,s,1,.36,1,0xa6fff3,pitch);
    }
  }
  // Covered launch bay opens onto the ascending section of the rails.
  for(const side of [-1,1]){
    box(side*13,14,railStart+15,2,22,65,steel);
    for(let i=0;i<5;i++)box(side*11.7,13,railStart+i*7,.8,15,1.4,deck);
  }
  box(0,24,railStart+15,28,2,65,deck);
  for(let i=0;i<3;i++){
    const lamp=new T.Mesh(new T.BoxGeometry(2,.55,.35),new T.MeshBasicMaterial());
    lamp.position.set((i-1)*2.8,18,-(railStart+45));base.add(lamp);lamps.push(lamp);
  }
  box(0,0,-65,66,5,110,deck);
  for(const s of [170,200,230,260,295]){
    const cx=24*Math.sin(s/106)+11*Math.sin(s/57);
    for(const side of [-1,1]){
      box(cx+side*27,21,s,24,3,23,deck);
      box(cx+side*16,27,s,1.6,12,2.4,stripe);
      box(cx+side*30,12,s,3,18,4,steel);
    }
    box(cx,16,s,53,1.7,3,steel);
  }
  // Service docks alternate sides; the final open stretch clears the flight path.
  for(const [s,side] of [[480,1],[1250,-1]]){
    const x=side*66;
    box(x,26,s,20,3,48,deck);
    box(x,18,s,12,15,32,steel);
    box(x+side*3,32,s+8,9,9,14,deck);
    box(x+side*3,36,s+.8,8,1,.4,0x99cecf);
    for(const offset of [-17,-5,7,19])box(x-side*9,28,s+offset,.5,1,3,stripe);
  }
  // Lighting ribs follow the ramp, ending just before release.
  const tubes=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xd8ffff,fog:false}),2*bays);
  const tubePose=new T.Object3D();
  for(let i=0;i<bays;i++){
    const u=i/bays,s=railStart+railLength*u,y=railHeight(u);
    for(const side of [-1,1]){
      const t=(i+lampOffset)/bays;
      tubePose.position.set(side*10.1,railHeight(t)+4.8,-(railStart+t*railLength));
      tubePose.rotation.x=railPitch(t);tubePose.scale.set(.32,.36,6.5);tubePose.updateMatrix();
      tubes.setMatrixAt(2*i+(side===1?1:0),tubePose.matrix);
      if(i<11)box(side*11.8,y+6,s,1,13,railLength/bays+.6,steel,railPitch(u));
      box(side*11,y+5.7,s,1,12,1.8,steel);
      box(side*9,y+10,s,4,.55,1.7,deck);
      box(side*7.5,y+9.65,s,2.9,.22,1,0xffcf77);
      box(side*10.3,y+3.3,s,.25,2.2,.7,0x75ffe1);
    }
    box(0,y+11.4,s,22,.8,2,steel);
    box(0,y+10.92,s,7,.17,1,0xd9ffff);
    if(i<11)box(0,y+12.5,s,25,1,railLength/bays+1,steel,railPitch(u));
  }
  tubes.layers.enable(2);base.add(tubes);
  // Distant carrier silhouette: flight deck, underslung hull and control island.
  for(const side of [-1,1]){
    const x=side*132,s=side===1?300:130;
    box(x,28,s,73,3,108,deck);box(x,21,s,48,12,84,steel);
    box(x+21,39,s+6,11,19,19,steel);box(x+21,49,s+6,18,4,24,deck);
    box(x+21,49.6,s-6.1,15,1,.4,0x93e9ea);
    box(x+21,57,s+6,1,15,1,stripe);
    for(let i=0;i<6;i++)box(x,29.6,s-36+i*12,1,.18,6,0xffdc87);
  }
  const sky=new T.Mesh(new T.SphereGeometry(3200,32,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 direction;void main(){
      vec3 d=normalize(direction);float h=smoothstep(-.03,.60,d.y);
      vec3 color=mix(vec3(.79,.87,.88),vec3(.09,.36,.64),h);
      float sun=max(0.,dot(d,normalize(vec3(-.48,.20,-1.))));
      color+=vec3(.35,.19,.075)*pow(sun,26.)+vec3(.7,.62,.4)*smoothstep(.9993,.9998,sun);
      gl_FragColor=vec4(color,1.);
    }`
  }));
  sky.frustumCulled=false;sky.onBeforeRender=(renderer,scene,camera)=>{sky.position.copy(camera.position);sky.updateMatrixWorld();};sky.scale.setScalar(.21);sky.renderOrder=-10;base.add(sky);
  const loader=new T.TextureLoader();
  const skin=loader.load('./art/deck-panels.jpg');
  skin.wrapS=skin.wrapT=T.RepeatWrapping;skin.colorSpace=T.SRGBColorSpace;
  const alloy=new T.MeshStandardMaterial({map:skin,roughness:.78,metalness:.12});
  alloy.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vec3 dims=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      vec2 faceSize=abs(normal.y)>.5?dims.xz:(abs(normal.x)>.5?dims.zy:dims.xy);
      vMapUv=uv*max(vec2(.18),faceSize/7.);
    `);
  };
  const layout=new T.InstancedMesh(new T.BoxGeometry(),alloy,parts.length);
  const pose=new T.Object3D();
  parts.forEach(({x,y,s,w,h,d,color,pitch},i)=>{
    pose.position.set(x,y,-s);pose.scale.set(w,h,d);pose.rotation.x=pitch;
    pose.updateMatrix();layout.setMatrixAt(i,pose.matrix);const shade=s>=railStart-40 && s<railStart+railLength && Math.abs(x)<20
      ? .12+.88*launchLight(s).daylight : 1;
    layout.setColorAt(i,new T.Color(color).multiplyScalar(shade));
  });
  base.add(layout);
  const mist=loader.load('./art/cloud.png');mist.colorSpace=T.SRGBColorSpace;
  const clouds=new T.InstancedMesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({
    map:mist,transparent:true,depthWrite:false,side:T.DoubleSide
  }),112);
  for(let i=0;i<112;i++){
    const s=(111-i)*23-250;
    pose.position.set(Math.sin(i*9.2)*420,-16+8*Math.cos(i*4),-s);
    pose.scale.set(95+i%37,21+i%12,1);pose.rotation.set(-.34,Math.sin(i)*.28,0);
    pose.updateMatrix();clouds.setMatrixAt(i,pose.matrix);
  }
  base.add(clouds);
  const doorU=1, doorS=railStart+railLength*doorU;
  const gate=new T.Group(), doorY=railHeight(doorU)-.5;
  gate.position.set(0,doorY,-doorS);
  const panelMaterial=new T.MeshStandardMaterial({color:0x283745,roughness:.85});
  for(let row=0;row<8;row++){
    const panel=new T.Mesh(new T.BoxGeometry(26,1.68,.65),panelMaterial);
    panel.position.y=.84+row*1.66;gate.add(panel);
    const seam=new T.Mesh(new T.BoxGeometry(26,.07,.1),new T.MeshBasicMaterial({color:0x131d25}));
    seam.position.set(0,row*1.66+.12,.38);gate.add(seam);
  }
  base.add(gate);
  const falloff=document.createElement('canvas');falloff.width=64;falloff.height=128;
  const ctx=falloff.getContext('2d'), pixels=ctx.createImageData(64,128);
  for(let y=0;y<128;y++)for(let x=0;x<64;x++){
    const i=4*(64*y+x), edge=Math.sin(Math.PI*(x+.5)/64);
    pixels.data.set([255,255,255,Math.round(255*edge**.8*(1-y/128)**1.4)],i);
  }
  ctx.putImageData(pixels,0,0);
  const spill=new T.Mesh(new T.PlaneGeometry(18,1),new T.MeshBasicMaterial({
    map:new T.CanvasTexture(falloff),color:0xffdf9d,transparent:true,opacity:0,depthWrite:false
  }));
  base.add(spill);
  const glow=new T.Color();
  let lit=-1;
  return {base,signal(time,u=0){
    const count=Math.min(bays,Math.max(0,Math.floor((time-1.1)/.064)+1));
    if(count!==lit){
      for(let i=0;i<2*bays;i++)tubes.setColorAt(i,glow.setScalar(i<2*count?1:0));
      tubes.instanceColor.needsUpdate=true;lit=count;
    }
    const opening=doorOpening(u);
    gate.rotation.x=opening*(-Math.PI/2+railPitch(1));
    const reach=opening*29;
    const mid=doorS-reach/2;
    const spillU=(mid-railStart)/railLength;
    spill.rotation.x=-Math.PI/2+railPitch(spillU);
    spill.position.set(0,railHeight(spillU)+.17,-mid);
    spill.scale.y=Math.max(.001,reach);
    spill.material.opacity=.37*opening;
    layout.material.color.setScalar(.018+.025*count/bays+.957*incomingLight(u));
    lamps.forEach((l,i)=>l.material.color.setHex(time>=(i+1)/4?0x68ffda:0x090b0c));
  }};
}
