import * as T from './vendor/three.module.js';

// Shared inner edge keeps every themed landscape outside the flight corridor.
export function ridgePoint(s,side,d,theme='sunny'){
  const phase=s/150+side*1.8;
  const folds=Math.sin(phase*5.3+d*16)+.47*Math.sin(phase*10.1-d*28);
  let peaks=170+61*Math.sin(phase)+43*Math.sin(phase*2.23)+22*Math.sin(phase*4.13);
  let crest=.59+.06*Math.sin(phase*.71), profile=d<crest?(d/crest)**1.38:Math.max(0,1-(d-crest)/(.99-crest));
  let foldScale=14;
  if(theme==='snow'){
    peaks=205+42*Math.sin(phase*.87)+34*Math.sin(phase*2.4)+15*Math.sin(phase*4.7);
    // Steep stepped ice walls instead of the original rounded mountain.
    crest=.38+.025*Math.sin(phase*.73);
    profile=d<.18 ? .12+.32*(d/.18) : d<crest ? .44+.56*((d-.18)/(crest-.18))**.65 : Math.max(0,1-(d-crest)/(.99-crest));
    foldScale=7;
  }else if(theme==='rain'){
    peaks=104+30*Math.sin(phase*.75)+22*Math.sin(phase*1.7)+9*Math.sin(phase*3.4);
    crest=.52+.04*Math.sin(phase*.6);
    profile=d<crest?Math.sin((d/crest)*Math.PI/2):Math.max(0,Math.cos(((d-crest)/(.99-crest))*Math.PI/2));
    foldScale=5;
  }
  return {x:side*(70+18*Math.sin(phase)+d*440),y:-38+profile*(peaks+foldScale*folds),folds};
}

// Two mountain walls share one mesh; only the silhouette and colors differ by map.
export function mountainPass(theme='sunny'){
  const positions=[], colors=[], indices=[];
  const palettes={sunny:[0x6aa58d,0xaad4a3,0xf6f3de],snow:[0x68a9c9,0xbde2f0,0xf6fdff],rain:[0x346f5b,0x73b285,0xadd0a6]};
  const [rock,ledge,snow]=(palettes[theme] || palettes.sunny).map(color=>new T.Color(color));
  for(const side of [-1,1]){
    const first=positions.length/3;
    for(let i=0;i<=226;i++){
      const s=-400+i*20;
      for(let j=0;j<=32;j++){
        const d=j/32,{x,y,folds}=ridgePoint(s,side,d,theme);
        positions.push(x,y,-s);
        const tint=rock.clone().lerp(ledge,.45+.26*Math.sin(y*.15+folds*.8));
        if(theme==='snow')tint.lerp(snow,T.MathUtils.smoothstep(y+folds*8,105,175));
        else if(theme!=='rain')tint.lerp(snow,T.MathUtils.smoothstep(y+folds*14,157,210));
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
  return new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.96,flatShading:true}));
}
