import * as T from './vendor/three.module.js';
import {BatchedRenderer, ParticleSystem, ConstantValue, IntervalValue, CircleEmitter,
  ConstantColor, Vector4, RenderMode} from './vendor/quarks/three.quarks.esm.js';

// Particle coordinates are relative to each cockpit. Separate render layers keep
// nearby pilots from seeing each other's speed cues in split screen.
export function flightEffects(scene) {
  const batch = new BatchedRenderer();
  scene.add(batch);
  const slots = [];
  function slot(i) {
    const root = new T.Group();
    scene.add(root);
    const layers = new T.Layers();
    layers.set(i + 1);
    function system(options, color, opacity) {
      const material = new T.MeshBasicMaterial({color, transparent:true, depthWrite:false});
      const sys = new ParticleSystem({
        layers, material, worldSpace:false,
        startColor:new ConstantColor(new Vector4(1,1,1,opacity)), ...options
      });
      root.add(sys.emitter);
      batch.addSystem(sys);
      return sys;
    }
    const dustShape = new CircleEmitter();
    dustShape.initialize = particle => {
      const angle = Math.random()*Math.PI*2;
      particle.position.set(Math.cos(angle)*11, Math.sin(angle)*6, -26);
      particle.velocity.set(0,0,particle.startSpeed);
    };
    const rate = new ConstantValue(10);
    const travel = new ConstantValue(30);
    const dust = system({shape:dustShape, renderMode:RenderMode.StretchedBillBoard, rendererEmitterSettings:{speedFactor:.012,lengthFactor:1.5}, startLife:new ConstantValue(.75),
      startSize:new IntervalValue(.045,.12), startSpeed:travel, emissionOverTime:rate},0xffddaf,.65);
    const spark = system({shape:new CircleEmitter({radius:3.6,thickness:.07}),
      looping:false,duration:.42,startLife:new IntervalValue(.18,.40),
      startSize:new IntervalValue(.08,.18),startSpeed:new IntervalValue(3,6),
      emissionOverTime:new ConstantValue(0),
      emissionBursts:[{time:0,count:new ConstantValue(36),cycle:1,interval:.1,probability:1}]},0x23ffdb,.94);
    spark.emitter.position.z=-8;
    spark.pause();
    return {root,rate,travel,dust,spark};
  }
  function clear(){
    for(const s of slots){s.dust.restart();s.dust.pause();s.spark.restart();s.spark.pause();}
  }
  return {
    reset:clear,
    step(cameras,planes,speeds,hits,dt,enabled){
      batch.visible=enabled;
      if(!enabled)return;
      cameras.forEach((camera,i)=>{
        const s = slots[i] ?? (slots[i]=slot(i));
        camera.layers.enable(i+1);
        s.root.position.copy(camera.position);
        s.root.quaternion.copy(camera.quaternion);
        s.root.updateMatrixWorld(true);
        const ratio=T.MathUtils.clamp((speeds[i]-151)/649,0,1);
        s.rate.value=planes[i].done?0:9+36*ratio;
        s.travel.value=28+48*ratio;
        s.dust.play();
        if(hits[i])s.spark.restart();
      });
      batch.update(dt);
    }
  };
}
