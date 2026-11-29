// 손 인식을 화면과 분리된 스레드(Web Worker)에서 돌린다.
// 느린 폰에서도 손 인식이 끝나길 기다리느라 화면·터치·통신이 멈추지 않게 하기 위해서다.
const BASE = "/game-assets/finger_shoot/vendor/";
let landmarker = null;

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === "init") {
    try {
      importScripts(BASE + "vision_bundle.js");                       // MediaPipe Tasks Vision (Apache-2.0)
      const fileset = await Vision.FilesetResolver.forVisionTasks(BASE);
      landmarker = await Vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: {modelAssetPath: BASE + "hand_landmarker.task", delegate: "CPU"},
        runningMode: "VIDEO", numHands: 1,
        minHandDetectionConfidence: 0.3, minHandPresenceConfidence: 0.3, minTrackingConfidence: 0.3,
      });
      self.postMessage({type: "ready"});
    } catch (err) {
      self.postMessage({type: "error", message: String((err && err.message) || err)});
    }
  } else if (m.type === "detect") {
    let lm = null;
    const t0 = performance.now();
    if (landmarker) {
      try {
        const res = landmarker.detectForVideo(m.bitmap, m.ts);
        if (res.landmarks && res.landmarks.length) lm = res.landmarks[0].map((p) => ({x: p.x, y: p.y, z: p.z}));
      } catch (err) { /* 이번 프레임은 건너뛴다 */ }
    }
    if (m.bitmap && m.bitmap.close) m.bitmap.close();
    self.postMessage({type: "result", id: m.id, lm, ms: performance.now() - t0});
  } else if (m.type === "close") {
    try { if (landmarker) landmarker.close(); } catch (err) {}
    landmarker = null;
  }
};
