import {MAP_OBSTACLES} from '../games/bomb_friend/client/world.js';
import {getAimPreview} from '../games/bomb_friend/client/aim-preview.js';
let seed=71221;function rnd(){seed=(1664525*seed+1013904223)>>>0;return seed/2**32}
const rows=[];for(const [map,obs] of Object.entries(MAP_OBSTACLES))for(let i=0;i<100;){
 const x=rnd()*12-6,z=rnd()*12-6;if(obs.some(o=>Math.abs(x-o.x)<o.w/2+.53&&Math.abs(z-o.z)<o.d/2+.53))continue;
 const a=rnd()*Math.PI*2,p={x,z,dx:Math.cos(a),dz:Math.sin(a),alive:true,connected:true};
 const state={map_name:map,phase:'playing',remaining:15,players:{가:p},bomb:{mode:'held',holder:'가'}};
 rows.push({map,p,points:getAimPreview(state)});i++;
}
console.log(JSON.stringify(rows));
