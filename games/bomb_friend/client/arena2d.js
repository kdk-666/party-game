// 서버 상태를 그리기만 하는 2D 대체 렌더러. 게임 판정은 하지 않는다.
import {MAP_OBSTACLES,CLASSIC} from './world.js';
import {EXPLOSION_DURATION,PARTICLE_COUNT,explosionParticle} from './explosion.js';
import {createBombMotion} from './bomb-motion.js';
import {createPlayerMotion} from './player-motion.js';
import {createAimPreview} from './aim-preview.js';
import {wallPalette} from './wall-palette.js';
import {holdGauge} from './hold-gauge.js';
export function createBombArena2D(canvas,{reducedMotion=false}={}) {
  const ctx=canvas.getContext('2d'); if(!ctx)throw new Error('2D canvas unavailable');
  const colors=['#72c5b1','#ffbc68','#ed8f9f','#b7a2e7'];
  let blast=null,bounce=null;const bombMotion=createBombMotion({reducedMotion}),playerMotions=new Map(),aimPreview=createAimPreview();
  function effect(e,now){if(e.type==='explosion')blast={x:e.x,z:e.z,at:now};else if(e.type==='bounce'){bombMotion.impact(now);if(!reducedMotion)bounce={x:e.x,y:e.y,z:e.z,at:now}}}
  function draw(state,now,{flash=false,viewer=null}={}) {
    if(!state)return;
    // Match the backing buffer to the displayed canvas so a square arena stays square.
    const scale=Math.min(globalThis.devicePixelRatio||1,1.5),targetWidth=Math.max(1,Math.round((canvas.clientWidth||canvas.width)*scale)),targetHeight=Math.max(1,Math.round((canvas.clientHeight||canvas.height)*scale));
    if(canvas.width!==targetWidth||canvas.height!==targetHeight){canvas.width=targetWidth;canvas.height=targetHeight}
    const width=canvas.width,height=canvas.height,unit=Math.min(width*.90/14,height*.77/14),size=14*unit,pad=(width-size)/2,top=(height-size)/2;
    const px=x=>pad+(x+7)*unit, py=z=>top+(z+7)*unit, r=unit*.55;
    ctx.clearRect(0,0,width,height);ctx.fillStyle='#d8f2e4';ctx.fillRect(0,0,width,height);
    ctx.fillStyle='#90d5b4';ctx.beginPath();ctx.roundRect(pad-8,top-8,size+16,size+16,18);ctx.fill();ctx.fillStyle='#fff9e5';ctx.fillRect(pad,top,size,size);
    for(let i=0;i<7;i++)for(let j=0;j<7;j++)if((i+j)%2===0){ctx.fillStyle='#f3f1db';ctx.fillRect(pad+i*size/7,top+j*size/7,size/7,size/7)}
    for(const o of (MAP_OBSTACLES[state.map_name]||MAP_OBSTACLES[CLASSIC])){const x=px(o.x-o.w/2),y=py(o.z-o.d/2),w=o.w*unit,h=o.d*unit;ctx.fillStyle='#34483b55';ctx.beginPath();ctx.roundRect(x+3,y+5,w,h,6);ctx.fill();ctx.fillStyle=wallPalette(o).body;ctx.beginPath();ctx.roundRect(x,y,w,h,Math.min(8,w*.2,h*.2));ctx.fill();ctx.strokeStyle=wallPalette(o).edge;ctx.lineWidth=3;ctx.stroke();ctx.fillStyle='#fff8de';ctx.beginPath();ctx.roundRect(x+w*.19,y+h*.2,w*.62,h*.28,4);ctx.fill();ctx.fillStyle='#577a6b';for(const dx of [.38,.62]){ctx.beginPath();ctx.arc(x+w*dx,y+h*.65,Math.max(2,unit*.07),0,Math.PI*2);ctx.fill()}if(o.color==='#f3c576'){ctx.fillStyle='#e2a249';ctx.beginPath();ctx.arc(x+w*.5,y+h*.34,Math.max(2,unit*.07),0,Math.PI*2);ctx.fill()}else if(o.color==='#b2d7ee'){ctx.strokeStyle='#81b9d5';ctx.lineWidth=1.5;for(const a of [.38,.50,.62]){ctx.beginPath();ctx.moveTo(x+w*a,y+h*.25);ctx.lineTo(x+w*a,y+h*.42);ctx.stroke()}}else if(o.color==='#efaaa1'){ctx.strokeStyle='#e99480';ctx.lineWidth=2;for(const a of [.38,.50,.62]){ctx.beginPath();ctx.moveTo(x+w*a,y+h*.25);ctx.lineTo(x+w*(a+.04),y+h*.42);ctx.stroke()}}}
    const aim=aimPreview(state);
    if(aim){ctx.save();ctx.strokeStyle='#d36b55';ctx.lineWidth=Math.max(2,unit*.07);ctx.setLineDash([unit*.18,unit*.15]);ctx.beginPath();aim.forEach((p,i)=>i?ctx.lineTo(px(p.x),py(p.z)):ctx.moveTo(px(p.x),py(p.z)));ctx.stroke();ctx.setLineDash([]);for(const p of aim)if(p.hit){ctx.fillStyle='#e9ac39';ctx.beginPath();ctx.arc(px(p.x),py(p.z),unit*.10,0,Math.PI*2);ctx.fill()}const end=aim[aim.length-1];ctx.strokeStyle='#dc9b30';ctx.lineWidth=Math.max(2,unit*.06);ctx.beginPath();ctx.arc(px(end.x),py(end.z),unit*.18,0,Math.PI*2);ctx.stroke();ctx.restore()}
    for(const ash of state.ashes){const x=px(ash.x),y=py(ash.z);ctx.fillStyle='#5d5c5a55';ctx.beginPath();ctx.ellipse(x,y,r*1.3,r*.45,0,0,Math.PI*2);ctx.fill();for(const [dx,dz,s,c] of [[0,0,.62,'#88847f'],[-.55,.1,.4,'#5c5b60'],[.48,-.15,.35,'#6d6b6b'],[-.2,-.32,.3,'#aaa49a'],[.14,.28,.32,'#67656a'],[-.8,-.18,.2,'#88847f']]){ctx.fillStyle=c;ctx.fillRect(x+dx*r-s*r/2,y+dz*r-s*r/3,s*r,s*r*.65)}}
    Object.entries(state.players).forEach(([name,p],i)=>{
      if(!p.alive||!p.connected){playerMotions.delete(name);return}
      if(!playerMotions.has(name))playerMotions.set(name,createPlayerMotion({reducedMotion,index:i}));
      const pose=playerMotions.get(name).step(p,now),x=px(p.x),y=py(p.z);
      if(state.phase==='playing'&&state.bomb.mode==='held'&&state.bomb.holder===name){const gauge=holdGauge(state.bomb);ctx.lineWidth=Math.max(3,unit*.14);ctx.strokeStyle='#ccdcd0';ctx.beginPath();ctx.arc(x,y,r*1.40,0,Math.PI*2);ctx.stroke();if(gauge.ratio>0){ctx.strokeStyle=gauge.color;ctx.beginPath();ctx.arc(x,y,r*1.40,0,-Math.PI*2*gauge.ratio,true);ctx.stroke()}}
      if(p.practice_protected){ctx.strokeStyle='#42bfff';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,r*1.25,0,Math.PI*2);ctx.stroke()}
      ctx.fillStyle='#6d987529';ctx.beginPath();ctx.ellipse(x,y+r*.8,r,r*.35,0,0,Math.PI*2);ctx.fill();
      ctx.save();ctx.translate(x,y-pose.bob*unit*.4);ctx.rotate(-pose.angle+pose.tilt);
      ctx.fillStyle=colors[i%4];for(const side of [-1,1]){const stride=Math.sin(pose.gait+(side<0?Math.PI:0))*.18*r*pose.weight;ctx.beginPath();ctx.ellipse(side*r*.52,r*.75+stride,r*.27,r*.21,0,0,Math.PI*2);ctx.fill()}
      ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();
      for(const [c,s,forward] of [['white',.17,.28],['#304b44',.08,.35]]){ctx.fillStyle=c;for(const side of [-1,1]){ctx.beginPath();ctx.arc(-side*.28*r,forward*r,r*s,0,Math.PI*2);ctx.fill()}}
      ctx.restore();ctx.save();const label=name===viewer?`${name} (나)`:name;ctx.font=`bold ${Math.max(15,Math.round(unit*.63))}px sans-serif`;ctx.textAlign='center';ctx.lineJoin='round';ctx.lineWidth=Math.max(3,unit*.12);ctx.strokeStyle='#263c35';ctx.fillStyle=name===viewer?'#fff0a3':'#ffffff';const labelY=y-r*1.45-7;ctx.strokeText(label,x,labelY);ctx.fillText(label,x,labelY);ctx.restore()
    });
    const b=state.bomb;
    if(state.phase==='playing'||state.phase==='countdown'){
      const pose=bombMotion.step(b,now),x=px(b.x),ground=py(b.z),y=ground-Math.max(0,b.y-.46+pose.bob)*unit*.35;
      ctx.fillStyle='#243b3540';ctx.beginPath();ctx.ellipse(x,ground+r*.2,r*.65,r*.25,0,0,Math.PI*2);ctx.fill();
      ctx.save();ctx.translate(x,y);ctx.rotate(-pose.angle+pose.wakeLean);ctx.scale(1+pose.squash,1-pose.squash);ctx.strokeStyle='#c8574c';ctx.lineWidth=4;
      for(let i=-1;i<=1;i++)for(const s of [-1,1]){const wave=Math.sin(pose.gait+i*2+(s<0?Math.PI:0))*r*(.18*pose.runWeight+.045*pose.wakeWeight);ctx.beginPath();ctx.moveTo(s*r*.35,i*r*.2);ctx.lineTo(s*r*.9,i*r*.55+r*.25+wave);ctx.stroke()}
      ctx.fillStyle=(reducedMotion?state.remaining<=3:flash)?'#ffe46b':'#f16d60';ctx.beginPath();ctx.arc(0,0,r*.65,0,Math.PI*2);ctx.fill();ctx.fillStyle='#4e4742';ctx.fillRect(-3,-r*.9,6,r*.35);
      for(const [c,s,forward] of [['#fffaf2',.14,.22],['#493832',.065,.30]]){ctx.fillStyle=c;for(const side of [-1,1]){ctx.beginPath();ctx.arc(-side*.22*r,forward*r,r*s,0,Math.PI*2);ctx.fill()}}
      ctx.restore();
    }
    if(bounce){const age=(now-bounce.at)/300;if(age>=1)bounce=null;else{const x=px(bounce.x),y=py(bounce.z)-Math.max(0,bounce.y-.46)*unit*.35;ctx.save();ctx.globalAlpha=Math.max(0,1-age);ctx.strokeStyle='#ffca60';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,r*(.75+age*.8),0,Math.PI*2);ctx.stroke();ctx.restore()}}
    if(blast){const age=(now-blast.at)/1000;if(age>=EXPLOSION_DURATION)blast=null;else{const x=px(blast.x),y=py(blast.z);ctx.save();for(let order=0;order<PARTICLE_COUNT;order++){const i=order<36?(order%2===0?18+Math.floor(order/2):Math.floor(order/2)):order;const p=explosionParticle(i,age,reducedMotion);if(!p.visible)continue;const s=p.size*unit;ctx.globalAlpha=p.opacity;ctx.fillStyle=p.color;ctx.fillRect(x+p.x*unit-s/2,y+p.z*unit*.55-p.y*unit*.65-s/2,s,s)}ctx.restore()}}
  }
  return {draw,effect,reset(){blast=null;bounce=null;bombMotion.reset();playerMotions.clear()}};
}
