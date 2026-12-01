import * as T from './vendor/three.module.js';

// Two mountain walls share one mesh. Keep the inner foothills outside the course.
export function mountainPass(){
  const positions=[], colors=[], indices=[];
  const rock=new T.Color(0x596a76), ledge=new T.Color(0x9c9688), snow=new T.Color(0xe1ebec);
  for(const side of [-1,1]){
    const first=positions.length/3;
    for(let i=0;i<=226;i++){
      const s=-400+i*20, phase=s/150+side*1.8;
      const peaks=170+61*Math.sin(phase)+43*Math.sin(phase*2.23)+22*Math.sin(phase*4.13);
      for(let j=0;j<=32;j++){
        const d=j/32;
        const crest=.59+.06*Math.sin(phase*.71);
        const profile=d<crest?(d/crest)**1.38:Math.max(0,1-(d-crest)/(.99-crest));
        const folds=Math.sin(phase*5.3+d*16)+.47*Math.sin(phase*10.1-d*28);
        const y=-38+profile*(peaks+14*folds);
        const x=side*(70+18*Math.sin(phase)+d*440);
        positions.push(x,y,-s);
        const tint=rock.clone().lerp(ledge,.45+.26*Math.sin(y*.15+folds*.8))
          .lerp(snow,T.MathUtils.smoothstep(y+folds*14,157,210));
        colors.push(tint.r,tint.g,tint.b);
        if(i && j){
          const k=first+i*33+j;
          if(side===1)indices.push(k-34,k-33,k,k-34,k,k-1);
          else indices.push(k-34,k,k-33,k-34,k-1,k);
        }
      }
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);geo.computeVertexNormals();
  return new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.96}));
}
