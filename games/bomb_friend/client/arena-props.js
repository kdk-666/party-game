import * as THREE from './three.module.js';
import {wallPalette} from './wall-palette.js';
import {OBSTACLES} from './world.js';

// Decorative geometry stays inside the obstacle footprints used by server collision.
function roundedBlock(width,height,depth,color){
  const bevel=Math.min(.045,height*.2,width*.06,depth*.06),r=Math.min(.16,width*.20,depth*.20);
  const left=-width/2+bevel,right=width/2-bevel,bottom=-depth/2+bevel,top=depth/2-bevel;
  const s=new THREE.Shape();s.moveTo(left+r,bottom);s.lineTo(right-r,bottom);s.quadraticCurveTo(right,bottom,right,bottom+r);s.lineTo(right,top-r);s.quadraticCurveTo(right,top,right-r,top);s.lineTo(left+r,top);s.quadraticCurveTo(left,top,left,top-r);s.lineTo(left,bottom+r);s.quadraticCurveTo(left,bottom,left+r,bottom);
  const geo=new THREE.ExtrudeGeometry(s,{depth:height-2*bevel,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:2,curveSegments:4,steps:1});
  geo.rotateX(-Math.PI/2);geo.translate(0,bevel,0);
  return new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.82}));
}
function panel(w,h,color){return new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color,side:THREE.DoubleSide}))}
export function createArenaProps(scene,obstacles=OBSTACLES){
  // A padded, layered border and corner posts make the edge read as a soft arena wall.
  for(const [x,z,w,d] of [[0,-7.2,14.7,.35],[0,7.2,14.7,.35],[-7.2,0,.35,14.7],[7.2,0,.35,14.7]]){
    const rail=roundedBlock(w,.64,d,'#4c987c');rail.position.set(x,0,z);scene.add(rail);
    const trim=roundedBlock(w*.99,.13,d*.88,'#a4dfc3');trim.position.set(x,.57,z);scene.add(trim);
  }
  const postGeo=new THREE.SphereGeometry(.25,12,8),postMat=new THREE.MeshStandardMaterial({color:'#ffe3a3',roughness:.8});
  for(const x of [-7.2,7.2])for(const z of [-7.2,7.2]){const post=new THREE.Mesh(postGeo,postMat);post.position.set(x,.62,z);post.scale.y=.75;scene.add(post)}
  obstacles.forEach((o,index)=>{
    const group=new THREE.Group();group.position.set(o.x,0,o.z);
    const palette=wallPalette(o);
    const base=roundedBlock(o.w,.22,o.d,palette.edge);group.add(base);
    const body=roundedBlock(o.w*.96,o.h-.35,o.d*.96,palette.body);body.position.y=.17;group.add(body);
    const cap=roundedBlock(o.w,.22,o.d,palette.top);cap.position.y=o.h-.22;group.add(cap);
    // Each family gets a distinct face: bumper stripes, friendly dials, or a control panel.
    const sign=panel(o.w*.62,.36,'#fff9e9');sign.position.set(0,o.h*.56,o.d*.48+.006);group.add(sign);
    const count=o.d<.8?3:2;
    for(let n=0;n<count;n++){
      const dot=new THREE.Mesh(new THREE.CircleGeometry(o.d<.8?.065:.095,12),new THREE.MeshBasicMaterial({color:o.d<.8?'#e77f6c':n?'#55796b':'#55796b'}));
      dot.position.set((n-(count-1)/2)*o.w*.16,o.h*.56,o.d*.48+.012);group.add(dot);
    }
    // A shallow top inlay makes the prop readable from the top-down camera.
    const inlay=roundedBlock(o.w*.52,.045,o.d*.52,index%2?'#f5d493':'#fff7d7');inlay.position.y=o.h+.008;group.add(inlay);
    if(o.color==='#f3c576'){
      // Yellow posts have a raised round button.
      const button=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,.06,16),new THREE.MeshStandardMaterial({color:'#f2ae4f',roughness:.7}));button.position.y=o.h+.08;group.add(button);
    }else if(o.color==='#b2d7ee'){
      // Blue blocks have three small cooling slots.
      for(let k=-1;k<=1;k++){const slot=panel(o.w*.25,.035,'#81b9d5');slot.rotation.x=-Math.PI/2;slot.position.set(0,o.h+.057,k*o.d*.07);group.add(slot)}
    }else if(o.color==='#efaaa1'){
      // Coral bumpers use safety stripes across their padded top.
      for(let k=-1;k<=1;k++){const stripe=panel(.07,o.d*.25,'#e99480');stripe.rotation.x=-Math.PI/2;stripe.position.set(k*o.w*.12,o.h+.057,0);group.add(stripe)}
    }else{
      const dot=new THREE.Mesh(new THREE.CylinderGeometry(.075,.075,.04,12),new THREE.MeshStandardMaterial({color:'#79bea3',roughness:.7}));dot.position.y=o.h+.07;group.add(dot);
    }
    scene.add(group);
  });
}
