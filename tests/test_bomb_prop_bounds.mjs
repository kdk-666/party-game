import assert from 'node:assert/strict';
import * as THREE from '../games/bomb_friend/client/three.module.js';
import {createArenaProps} from '../games/bomb_friend/client/arena-props.js';
import {MAP_OBSTACLES} from '../games/bomb_friend/client/world.js';
for(const [name,obstacles] of Object.entries(MAP_OBSTACLES)){
  const scene=new THREE.Scene();createArenaProps(scene,obstacles);
  const props=scene.children.filter(x=>x.type==='Group');assert.equal(props.length,obstacles.length);
  for(let i=0;i<props.length;i++){
    const b=new THREE.Box3().setFromObject(props[i]),o=obstacles[i],epsilon=.001;
    assert.ok(b.min.x>=o.x-o.w/2-epsilon && b.max.x<=o.x+o.w/2+epsilon,`${name} prop ${i} extends outside x footprint`);
    assert.ok(b.min.z>=o.z-o.d/2-epsilon && b.max.z<=o.z+o.d/2+epsilon,`${name} prop ${i} extends outside z footprint`);
  }
}
console.log('both map obstacle meshes stay inside server collision footprints');
