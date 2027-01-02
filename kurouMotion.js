// Appearance only. The recorded position and state remain authoritative.
export function createKurouMotion(cat, camera, cfg) {
  let staring = false, stareAmount = 0, eyeLevel = 0, curl = 0, yaw = 0, walk = 0;
  const approach = (value, target, step) => value + Math.max(-step, Math.min(step, target - value));
  return function update(sample, dt, speed, elapsed, live = null) {   // live: 息・耳・しっぽ・頭の向き・まばたき（iki.js）
    const awake = sample.ks === 'awake' || sample.ks === 'cloud' || (sample.ks === 'held' && sample.a === 'cloud');
    const homeAwake = sample.ks === 'awake';
    const p = cat.root.position, cam = camera.position;
    const distance = Math.hypot(cam.x - p.x, cam.y - p.y - cfg.size.height / 2, cam.z - p.z);
    const wasStaring = staring;
    if (!homeAwake || (staring ? distance > cfg.noticeCameraDist * cfg.releaseFactor : distance > cfg.noticeCameraDist)) staring = false;
    else staring = true;
    if (staring && !wasStaring) yaw = sample.ky;
    if (!staring) yaw = sample.ky;
    else {
      const to = Math.atan2(cam.x - p.x, cam.z - p.z);
      const turn = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
      yaw += Math.max(-Math.PI / cfg.stareTurnSec * dt, Math.min(Math.PI / cfg.stareTurnSec * dt, turn));
    }
    cat.root.rotation.y = yaw;
    curl = approach(curl, awake ? 0 : 1, dt / cfg.curlSec);
    eyeLevel = approach(eyeLevel, awake ? 1 : 0, dt / cfg.eyeSec);
    stareAmount = approach(stareAmount, staring ? 1 : 0, dt / cfg.stareTurnSec);
    if (awake && !staring && speed <= 1) walk += Math.max(0, speed) * dt / cfg.stepLength;
    cat.pose(curl, walk, live ? live.breath : Math.sin(elapsed * Math.PI * 2 / cfg.breathSec), sample.ks === 'cloud' ? 1 : 0, live);
    cat.eyeMat.emissiveIntensity = cfg.eyeGlow * eyeLevel * (1 + (cfg.stareEyeBoost - 1) * stareAmount);
    cat.eyes.forEach((eye) => { eye.scale.y = (0.12 + 0.88 * eyeLevel) * (live ? live.lid : 1); eye.visible = eyeLevel > 0.01; });
    return { staring, yaw, eyeLevel, walk };
  };
}
