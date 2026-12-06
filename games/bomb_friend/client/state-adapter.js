// 서버가 판정한 좌표와 사건만 화면에 전달한다. 클라이언트는 탈락이나 폭발을 판정하지 않는다.
function createBombStateAdapter() {
  let current = null, previous = null, receivedAt = 0, watched = null;
  const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
  const finite = x => typeof x === 'number' && Number.isFinite(x);
  function accept(data, now) {
    if (!data || !data.players || typeof data.players !== 'object' || Array.isArray(data.players) ||
        !data.bomb || !finite(data.remaining) || !Number.isSafeInteger(data.event) || !finite(now) ||
        !['countdown','playing','exploding','over','cancelled'].includes(data.phase) ||
        !['idle','chase','air','held'].includes(data.bomb.mode) ||
        !['x','z','y'].every(k=>finite(data.bomb[k]))) return null;
    if (data.map_name!==undefined && !['기본 경기장','반사 놀이터'].includes(data.map_name)) return null;
    const names=Object.keys(data.players);
    if (names.length<1 || names.length>4 || !Array.isArray(data.ashes)) return null;
    if (!names.every(n => { const p=data.players[n]; return p && ['x','z','dx','dz'].every(k=>finite(p[k])) && typeof p.alive==='boolean' && typeof p.connected==='boolean'; })) return null;
    if (!data.ashes.every(a => a && names.includes(a.name) && finite(a.x) && finite(a.z))) return null;
    if (data.bomb.mode==='held' && (!names.includes(data.bomb.holder) || !data.players[data.bomb.holder].alive)) return null;
    const effects=[];
    if (current) {
      if (data.event>current.event && data.ashes.length>current.ashes.length) {
        for (const ash of data.ashes.slice(current.ashes.length)) effects.push({type:'explosion',x:ash.x,z:ash.z,name:ash.name});
      } else if (data.phase==='playing' && current.phase==='playing') {
        if (data.bomb.mode==='held' && current.bomb.mode!=='held') effects.push({type:'attach'});
        if (data.bomb.mode==='air' && current.bomb.mode==='held') effects.push({type:'throw'});
        if (Number.isSafeInteger(data.bomb.bounce_id) && Number.isSafeInteger(current.bomb.bounce_id) && data.bomb.bounce_id>current.bomb.bounce_id) effects.push({type:'bounce',x:data.bomb.x,y:data.bomb.y,z:data.bomb.z});
      }
    }
    previous=current; current=structuredClone(data); receivedAt=now;
    if (watched && (!current.players[watched] || !current.players[watched].alive || !current.players[watched].connected)) watched=null;
    return effects;
  }
  function frame(now, viewer) {
    if (!current || !finite(now)) return null;
    const mix=(a,b,t)=>a+(b-a)*t;
    const t=clamp((now-receivedAt)/50,0,1);
    const players={};
    for (const [name,p] of Object.entries(current.players)) {
      const old=previous?.players?.[name];
      const interpolate=old && old.alive && p.alive && old.connected && p.connected && ['playing','exploding'].includes(previous.phase) && ['playing','exploding'].includes(current.phase);
      players[name]={...p,x:interpolate?mix(old.x,p.x,t):p.x,z:interpolate?mix(old.z,p.z,t):p.z};
    }
    const b=current.bomb, old=previous?.bomb;
    // 부착/투척 전환과 새 라운드에서는 먼 위치에서 순간 이동하는 보간을 하지 않는다.
    const interpolate=old && old.mode===b.mode && previous.phase==='playing' && current.phase==='playing' && current.remaining<=previous.remaining;
    const bomb={...b,x:interpolate?mix(old.x,b.x,t):b.x,z:interpolate?mix(old.z,b.z,t):b.z,y:interpolate?mix(old.y,b.y,t):b.y};
    const living=Object.keys(players).filter(n=>players[n].alive && players[n].connected);
    const isSpectator=!!viewer && !!players[viewer] && !players[viewer].alive;
    if (isSpectator && !living.includes(watched)) watched=living[0] || null;
    if (!isSpectator) watched=null;
    return {map_name:current.map_name||'기본 경기장',phase:current.phase,remaining:clamp(current.remaining,0,15),players,bomb,ashes:current.ashes.map(a=>({...a})),aliveCount:living.length,spectator:isSpectator,watched};
  }
  function watch(step=1) {
    if (!current) return null;
    const living=Object.keys(current.players).filter(n=>current.players[n].alive && current.players[n].connected);
    if (!living.length) return watched=null;
    const index=living.indexOf(watched); watched=living[(Math.max(0,index)+Math.sign(step)+living.length)%living.length]; return watched;
  }
  function reset(){current=previous=null;watched=null;receivedAt=0;}
  return {accept,frame,watch,reset};
}
if (typeof module !== 'undefined') module.exports={createBombStateAdapter};
