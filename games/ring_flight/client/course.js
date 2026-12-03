import * as T from './vendor/three.module.js';

// Display only: server snapshots remain authoritative for crossings and scores.
export function createCourse(scene, course){
  const geometry=new T.TorusGeometry(10,.65,8,48), haloGeometry=new T.TorusGeometry(10,.12,5,48);
  const future=new T.MeshBasicMaterial({color:0x42dcd1});
  const finish=new T.MeshBasicMaterial({color:0xffb96d});
  const active=new T.MeshBasicMaterial({color:0xffe59a});
  const haloMaterial=new T.MeshBasicMaterial({color:0xffe8ac,transparent:true,opacity:.32,depthWrite:false});
  const halo=new T.Mesh(haloGeometry,haloMaterial);halo.scale.setScalar(1.18);
  const forward=new T.Vector3(0,0,-1);
  const rings=course.map(([[x,y,s],[nx,ny,ns]],index)=>{
    const ring=new T.Mesh(geometry,index===course.length-1?finish:future);
    ring.position.set(x,y,-s);ring.quaternion.setFromUnitVectors(forward,new T.Vector3(nx,ny,-ns));
    scene.add(ring);return ring;
  });
  let current=-1;
  function setNext(next){
    if(!Number.isInteger(next)||next<0||next>rings.length||next===current)return;
    current=next;
    rings.forEach((ring,index)=>{
      ring.visible=index>=next;
      ring.material=index===next?active:index===rings.length-1?finish:future;
    });
    if(next<rings.length)rings[next].add(halo);
    else if(halo.parent)halo.parent.remove(halo);
  }
  setNext(0);
  return {setNext,dispose(){
    if(halo.parent)halo.parent.remove(halo);
    for(const ring of rings)scene.remove(ring);
    geometry.dispose();haloGeometry.dispose();future.dispose();finish.dispose();active.dispose();haloMaterial.dispose();
  }};
}
