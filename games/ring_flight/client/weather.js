import * as T from './vendor/three.module.js';

// Camera-local, bounded particles: one draw call, no textures, no effect on game physics.
export function createFlightWeather(camera, theme) {
  if (theme !== 'snow' && theme !== 'rain') return {setEnabled(){},setActive(){},step(){},dispose(){}, count:0};
  const snow=theme==='snow', count=snow?160:120, stride=snow?3:6;
  const positions=new Float32Array(count*stride), geo=new T.BufferGeometry();
  let seed=snow?629:917;
  function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
  for(let i=0;i<count;i++){
    const j=i*stride,x=(rand()-.5)*76,y=(rand()-.5)*48,z=-7-rand()*75;
    positions[j]=x;positions[j+1]=y;positions[j+2]=z;
    if(!snow){positions[j+3]=x-.18;positions[j+4]=y+1.3;positions[j+5]=z;}
  }
  const attribute=new T.BufferAttribute(positions,3);attribute.setUsage(T.DynamicDrawUsage);geo.setAttribute('position',attribute);
  // Fade at both ends of the moving volume so recycled particles do not pop into view.
  const fade='smoothstep(7.,15.,-p.z)*(1.-smoothstep(68.,82.,-p.z))';
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,fog:false,
    vertexShader:`varying float vFade;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;vFade=${fade};${snow?'gl_PointSize=clamp(110./max(1.,-p.z),1.,6.);':''}}`,
    fragmentShader:snow
      ? `varying float vFade;void main(){float a=(1.-smoothstep(.20,.5,length(gl_PointCoord-vec2(.5))))*vFade;if(a<.01)discard;gl_FragColor=vec4(.94,.98,1.,a*.68);}`
      : `varying float vFade;void main(){gl_FragColor=vec4(.78,.91,.94,vFade*.4);}`});
  const object=snow?new T.Points(geo,material):new T.LineSegments(geo,material);
  let enabled=true,active=false;
  object.frustumCulled=false;object.visible=false;camera.add(object);
  const identity={x:0,y:0,z:0,w:1}, downDefault={x:0,y:-1,z:0};
  function wrap(value,min,size){return ((value-min)%size+size)%size+min;}
  return {
    count,
    setEnabled(value){enabled=!!value;object.visible=enabled&&active;},
    setActive(value){active=!!value;object.visible=enabled&&active;},
    // Camera-local coordinates are reoriented when the plane turns. Forward travel
    // makes stationary weather approach the cockpit, while gravity remains world-down.
    step(dt, kmh=0, down=downDefault, rotation=identity){
      if(!object.visible)return;
      dt=Number.isFinite(dt)?Math.min(Math.max(dt,0),.08):0;
      const fall=snow?3:18, speed=Number.isFinite(kmh)?Math.max(0,kmh)/3.6:0;
      const vx=down.x*fall,vy=down.y*fall,vz=down.z*fall+speed;
      const qx=rotation.x,qy=rotation.y,qz=rotation.z,qw=rotation.w;
      for(let i=0;i<count;i++){
        const j=i*stride,x=positions[j],y=positions[j+1],z=positions[j+2];
        const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
        const nx=wrap(x+qw*tx+qy*tz-qz*ty+vx*dt,-38,76);
        const ny=wrap(y+qw*ty+qz*tx-qx*tz+vy*dt,-24,48);
        const nz=wrap(z+qw*tz+qx*ty-qy*tx+vz*dt,-82,75);
        positions[j]=nx;positions[j+1]=ny;positions[j+2]=nz;
        if(!snow){positions[j+3]=nx-vx*.035;positions[j+4]=ny-vy*.035;positions[j+5]=nz-vz*.035;}
      }
      attribute.needsUpdate=true;
    },
    dispose(){camera.remove(object);geo.dispose();material.dispose();}
  };
}
