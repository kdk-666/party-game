import {MAX_SPEED} from "./race.mjs";
export class Motion {
 constructor(){this.reset()}
 reset(){this.prev=null;this.time=0;this.value=0;this.mode='인식 불충분';this.body=0;this.run=0;this.runUntil=-Infinity;this.history=[];this.lastSeen=-Infinity;this.diagnostic="대기";this.fresh=false;this.vertical=[];this.fullSpeed=false}
 update(p,t){const ok=i=>p?.[i]&&(p[i].visibility??1)>=.5&&p[i].x>=0&&p[i].x<=1&&p[i].y>=0&&p[i].y<=1;
 const coreIds=[0,11,12].filter(ok);
 this.diagnostic=[0,11,12].map((i,j)=>['코','왼쪽 어깨','오른쪽 어깨'][j]+': '+(ok(i)?'정상':'부족')).join(' / ');
 const wasFresh=this.fresh;this.fresh=false;
 if(coreIds.length<2){if(t-this.lastSeen<=400){this.mode='일시 인식 누락 · '+this.diagnostic;return null}const diagnostic=this.diagnostic;this.reset();this.diagnostic=diagnostic;return null}
 this.lastSeen=t;this.fresh=true;
 const ids=[0,11,12,13,14,15,16,23,24,25,26,27,28].filter(ok);
 this.mode=[23,24,25,26,27,28].every(ok)?'전신':[23,24].every(ok)?'상체·골반':'머리·어깨 중심';
 const scale=ok(11)&&ok(12)?Math.max(.06,Math.hypot(p[11].x-p[12].x,p[11].y-p[12].y)):(this.prev?.scale??Math.max(.06,Math.hypot(p[coreIds[0]].x-p[coreIds[1]].x,p[coreIds[0]].y-p[coreIds[1]].y)*1.4));
 const old=this.prev,dt=(t-this.time)/1000;this.prev={p,ids,scale};this.time=t;
 if(!old||!wasFresh||dt<=0||dt>.5){this.value=0;this.run=0;if(t>this.runUntil)this.history=[];return null}
 const speed=i=>Math.hypot(p[i].x-old.p[i].x,p[i].y-old.p[i].y)/((scale+old.scale)/2)/dt;
 const core=coreIds.filter(i=>old.ids.includes(i)).map(speed).sort((a,b)=>a-b);this.body=core.length>=2?core[Math.floor((core.length-1)/2)]:0;
 // Running evidence excludes wrists: shaking a phone alone is not enough.
 const dy=i=>(p[i].y-old.p[i].y)/((scale+old.scale)/2)/dt;
 const shared=coreIds.filter(i=>old.ids.includes(i)).map(dy).sort((a,b)=>a-b);
 const vertical=shared.length>=2&&shared.every(x=>x>0)||shared.length>=2&&shared.every(x=>x<0)?shared.reduce((a,b)=>a+b,0)/shared.length:0;
 this.vertical.push({t,v:vertical,dt});this.vertical=this.vertical.filter(x=>t-x.t<=800);
 const shoulderSwing=[11,12].every(i=>ok(i)&&old.ids.includes(i))?Math.abs(dy(11)-dy(12)):0;
 const elbows=[13,14].filter(i=>ok(i)&&old.ids.includes(i));
 const elbowMotion=elbows.length===2?Math.min(...elbows.map(speed)):0;
 const hips=[23,24].filter(i=>ok(i)&&old.ids.includes(i));
 const hipMotion=hips.length===2?Math.min(...hips.map(speed)):0;
 const evidence=Math.max(this.body,shoulderSwing*.8,elbowMotion*.75,hipMotion*.75);
 this.history.push({t,evidence});this.history=this.history.filter(x=>t-x.t<=400);
 this.run=evidence;
 const extra=ids.filter(i=>i!==0&&i!==11&&i!==12&&old.ids.includes(i)).map(speed);
 const raw=Math.max(this.body,...extra.map(x=>x*.55));
 this.value=(raw > this.value ? .65 : .25)*raw+(raw > this.value ? .35 : .75)*this.value;return this.value;
 }
 speedDiagnostics(t,threshold){
 const recent=this.vertical.filter(x=>t-x.t<=800);
 
 const duration=recent.reduce((a,x)=>a+x.dt,0);
 const rms=Math.sqrt(recent.reduce((a,x)=>a+x.v*x.v*x.dt,0)/Math.max(.001,duration));
 const floor=Math.max(.12,threshold*.35);
 const strength=Math.max(0,rms-floor);
 const positive=recent.some(x=>x.v>floor),negative=recent.some(x=>x.v< -floor);
 const valid=t-this.lastSeen<=400&&recent.length>0;
 const repeat=positive&&negative&&duration>=.3;
 const required=Math.max(.85,floor+.15), maintain=Math.max(.65,floor+.10);
 this.fullSpeed=valid&&repeat&&rms>=(this.fullSpeed?maintain:required);
 const cap=valid?Math.min(repeat?MAX_SPEED:2,this.fullSpeed?MAX_SPEED:.75+(MAX_SPEED-.75)*Math.min(1,strength/(required-floor))):0;
 return {valid,rms,required,maintain,positive,negative,duration,repeat,cap};
 }
 speedCap(t,threshold){return this.speedDiagnostics(t,threshold).cap;
 }
 running(t,threshold){
 if(!this.fresh)return this.prev!==null&&t-this.lastSeen<=400&&t<=this.runUntil;
 const recent=this.history.filter(x=>t-x.t<=400);
 if(this.body>threshold||recent.filter(x=>x.evidence>threshold*.65).length>=2&&this.run>threshold*.45)this.runUntil=t+500;
 return this.prev!==null&&t<=this.runUntil;
 }
}
