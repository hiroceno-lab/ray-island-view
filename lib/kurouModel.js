const clamp01 = (v) => Math.max(0, Math.min(1, v));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

export function buildKurouModel(T, col, cfg) {
  const root = new T.Group(), shape = new T.Group();   // shape: 体長・高さに合わせて伸縮する
  shape.scale.set(cfg.size.length / 0.4, cfg.size.height / 0.22, cfg.size.length / 0.4);
  root.add(shape);
  const body = new T.MeshStandardMaterial({ color: col(cfg.color), flatShading: true, roughness: 0.9 });
  const eyeMat = new T.MeshStandardMaterial({ color: col(cfg.eyeColor), emissive: col(cfg.eyeColor), emissiveIntensity: 0, flatShading: true });
  const part = (geometry, material, parent = shape) => { const m = new T.Mesh(geometry, material); m.castShadow = false; parent.add(m); return m; };
  const trunk = part(new T.IcosahedronGeometry(1, 0), body), head = part(new T.IcosahedronGeometry(1, 0), body);
  const ears = [-1, 1].map(() => part(new T.ConeGeometry(0.02, 0.045, 4), body));
  const tail = new T.Group(); shape.add(tail); part(new T.CylinderGeometry(0.012, 0.018, 0.18, 4), body, tail).position.set(0, 0.09, 0);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, front]) => {
    const pivot = new T.Group(); shape.add(pivot);
    part(new T.BoxGeometry(0.028, 0.0616, 0.028), body, pivot).position.set(0, -0.0308, 0);
    return { pivot, side, front };
  });
  const eyes = [-1, 1].map(() => part(new T.IcosahedronGeometry(cfg.eyeSize, 0), eyeMat));
  eyes.forEach((e) => { e.castShadow = false; });
  // 立った姿と、丸くなった姿。p = 位置, s = 大きさ（半径）
  const stand = { trunk: { p: [0, 0.11, -0.02], s: [0.055, 0.059, 0.12] }, head: { p: [0, 0.145, 0.115], s: [0.055, 0.052, 0.052] }, tail: { p: [0, 0.125, -0.125], r: -1.05 },
    legs: 1, eyeY: 0.008, eyeZ: 0.05 };
  const curled = { trunk: { p: [0, 0.075, 0], s: [0.085, 0.075, 0.095] }, head: { p: [-0.035, 0.07, 0.085], s: [0.052, 0.048, 0.05] }, tail: { p: [0.085, 0.035, -0.06], r: 1.5 },
    legs: 0, eyeY: 0.0, eyeZ: 0.048 };
  function pose(curl, walk, breath, sit = 0) {
    const t = clamp01(curl);
    const tp = mix(stand.trunk.p, curled.trunk.p, t), ts = mix(stand.trunk.s, curled.trunk.s, t), hp = mix(stand.head.p, curled.head.p, t), hs = mix(stand.head.s, curled.head.s, t);
    trunk.position.set(...tp); trunk.scale.set(ts[0], ts[1] * (1 + cfg.breathAmp * breath * t), ts[2]);
    head.position.set(hp[0], hp[1] + 0.004 * breath * t, hp[2]); head.scale.set(...hs);
    // 雲では眠らずに腰を下ろす。頭と目は起きた姿を保つ。
    trunk.position.y -= 0.035 * sit; head.position.y -= 0.025 * sit;
    ears.forEach((e, i) => { const side = i ? 1 : -1; e.position.set(hp[0] + side * 0.03, hp[1] + 0.05 * (1 - 0.5 * t) - 0.025 * sit, hp[2] - 0.005); e.rotation.set(0, 0, -side * 0.25); });
    const tl = mix(stand.tail.p, curled.tail.p, t); tail.position.set(...tl); tail.rotation.set(stand.tail.r + (curled.tail.r - stand.tail.r) * t, 0, 0.35 * Math.sin(walk * 0.7) * (1 - t));
    legs.forEach((l, i) => {
      l.pivot.position.set(l.side * 0.035, 0.0616 * (1 - t), l.front * 0.085 - 0.02);
      l.pivot.scale.set(1, 1 - t, 1);
      if (l.front < 0) l.pivot.scale.y *= 1 - 0.7 * sit;
      l.pivot.rotation.x = Math.sin(walk + (i === 1 || i === 2 ? Math.PI : 0)) * 0.6 * (1 - t);
    });
    eyes.forEach((e, i) => { e.position.set(hp[0] + (i ? 1 : -1) * 0.026, hp[1] + stand.eyeY - 0.025 * sit, hp[2] + 0.05); e.scale.set(1, 1, 0.6); });
  }
  pose(0, 0, 0);
  return { root, eyeMat, eyes, pose, bodyMat: body };
}
