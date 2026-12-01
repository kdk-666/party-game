import * as T from './vendor/three.module.js';

// Separate instrument pass: canopy stays in the pilot's frame as the world banks.
export function buildCockpit(){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,12);
  camera.position.z=5;
  scene.add(new T.HemisphereLight(0xc0e3eb,0x192532,1.8));
  const sun=new T.DirectionalLight(0xffe1b1,2.1);sun.position.set(-3,4,3);scene.add(sun);
  const panelTexture=new T.TextureLoader().load("./art/left.png");
  panelTexture.colorSpace=T.SRGBColorSpace;
  const panelFace=new T.MeshBasicMaterial({map:panelTexture});
  const box=new T.BoxGeometry();
  const hull=new T.MeshStandardMaterial({color:0x263744,metalness:.25,roughness:.6});
  const trim=new T.MeshStandardMaterial({color:0x637984,metalness:.4,roughness:.5});
  const glass=new T.MeshBasicMaterial({color:0x081c24});
  const cyan=new T.MeshBasicMaterial({color:0x74e7ce});
  function piece(x,y,z,w,h,d,m,rz=0,rx=0){
    const o=new T.Mesh(box,m);o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(rx,0,rz);scene.add(o);return o;
  }
  for(const side of [-1,1]){
    piece(side*.83,-.65,0,.043,1.04,.14,trim,-side*.62);
    piece(side*.84,-.65,.08,.023,1.04,.08,hull,-side*.62);
    piece(side*.51,-.99,.28,.97,.27,.35,hull,side*.11,.28);
    piece(side*.51,-.845,.31,.88,.018,.12,trim,side*.11);
    piece(side*.54,-.91,.53,.29,.11,.03,glass,side*.11);
    for(let k=0;k<7;k++)piece(side*(.43+k*.035),-.911+k*.003,.56,.013,.024+k*.003,.01,cyan,side*.11);
  }
  const nose=new T.Mesh(new T.ConeGeometry(.15,.33,4),hull);
  nose.position.set(0,-.93,.13);nose.rotation.y=Math.PI/4;scene.add(nose);
  // Projected canopy ribs and faceted instrument shroud around the clear windshield.
  function facet(points,z,depth,material){
    const outline=new T.Shape();
    points.forEach(([x,y],i)=>i?outline.lineTo(x,y):outline.moveTo(x,y));
    outline.closePath();
    const mesh=new T.Mesh(new T.ExtrudeGeometry(outline,{depth,bevelEnabled:false}),material);
    if(material===panelFace){
      const vertices=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;
      for(let i=0;i<vertices.count;i++){
        uv.setXY(i,Math.abs(vertices.getX(i)),(vertices.getY(i)+1)/.32);
      }
    }
    mesh.position.z=z;scene.add(mesh);return mesh;
  }
  for(const side of [-1,1]){
    const mirrored=points=>points.map(([x,y])=>[side*x,y]);
    facet(mirrored([[0,-.82],[.19,-.71],[.59,-.68],[.89,-.77],[1,-.67],[1,-1],[0,-1]]),.6,.10,panelFace);
    facet(mirrored([[.12,-.84],[.23,-.735],[.59,-.71],[.77,-.78],[.70,-.80],[.30,-.78]]),.72,.015,trim);
    facet(mirrored([[.13,-.836],[.23,-.73],[.59,-.705],[.77,-.775],[.59,-.716],[.24,-.742]]),.744,.004,trim);
    for(let j=0;j<4;j++)piece(side*(.72+j*.055),-.90,.78,.025,.035,.014,j===0?cyan:trim);
  }
  const pane=new T.MeshBasicMaterial({color:0x85f3d1,transparent:true,opacity:.08,depthWrite:false});
  facet([[-.19,-.58],[-.205,-.21],[-.15,-.12],[.15,-.12],[.205,-.21],[.19,-.58]],.72,.002,pane);
  const gauge=[];
  for(let i=0;i<12;i++){
    gauge.push(piece(.25+i*.026,-.88,.80,.017,.032+.003*i,.01,cyan));
  }
  const hudInk=new T.MeshBasicMaterial({color:0x69e5bd,transparent:true,opacity:.78});
  const reticle=new T.Mesh(new T.RingGeometry(.015,.018,32),hudInk);
  reticle.position.z=.81;scene.add(reticle);
  const horizon=new T.Group();scene.add(horizon);
  for(const side of [-1,1]){
    const line=piece(side*.078,0,.82,.067,.006,.01,hudInk);
    horizon.add(line);
    for(let j=0;j<3;j++)piece(side*(.04+.045*j),-.40,.83,.023,.005,.01,hudInk);
  }
  const warm=new T.Color(0x637984),cool=new T.Color(0x97e4f0);
  scene.traverse(o=>{if(o.material===cyan || o.material===hudInk)o.layers.enable(2);});
  return (renderer,speed,bank,pitch,daylight=1,reflection=0,lampsOnly=false)=>{
    camera.layers.set(lampsOnly?2:0);
    trim.color.copy(warm).multiplyScalar(.30+.70*daylight).lerp(cool,.62*reflection);
    panelFace.color.setScalar(.30+.70*daylight+.11*reflection);
    sun.intensity=.65+1.45*daylight;
    gauge.forEach((o,i)=>{const lit=i<Math.ceil(speed/800*gauge.length);o.material=lit?cyan:glass;o.layers.mask=lit?5:1;});
    horizon.rotation.z=-bank;horizon.position.y=-.32-pitch*.3;
    const clear=renderer.autoClear;renderer.autoClear=false;
    renderer.clearDepth();renderer.render(scene,camera);renderer.autoClear=clear;
  };
}
