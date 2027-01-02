const clamp01 = (v) => Math.max(0, Math.min(1, v));
const LEG_H = 0.11, TAIL_IN = 0.035;   // 足の長さ（付け根が胴に埋まる）、尻尾を付け根側へ延ばす長さ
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
  const tail = new T.Group(); shape.add(tail); part(new T.CylinderGeometry(0.012, 0.018, 0.18 + TAIL_IN, 4), body, tail).position.set(0, (0.18 - TAIL_IN) / 2, 0);   // 付け根をお尻の中まで延ばす
  // 足：付け根は胴の中、足先は前後へ開く斜めの柱（底面は水平）。前足は細め、後ろ足は内側を削った幅
  const legGeo = (w, d, dz) => {
    const g = new T.BoxGeometry(w, LEG_H, d); g.translate(0, -LEG_H / 2, 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) if (p.getY(k) < -LEG_H / 2) p.setZ(k, p.getZ(k) + dz);
    g.computeVertexNormals(); return g;
  };
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([side, front]) => {
    const pivot = new T.Group(); shape.add(pivot);
    const f = front > 0;
    part(f ? legGeo(0.014, 0.014, 0.03) : legGeo(0.0187, 0.028, -0.04), body, pivot);
    return { pivot, side, front };
  });
  const eyes = [-1, 1].map(() => part(new T.IcosahedronGeometry(cfg.eyeSize, 0), eyeMat));
  eyes.forEach((e) => { e.castShadow = false; });
  // 立った姿と、丸くなった姿。p = 位置, s = 大きさ（半径）
  const stand = { trunk: { p: [0, 0.11, -0.02], s: [0.055, 0.059, 0.12] }, head: { p: [0, 0.145, 0.115], s: [0.055, 0.052, 0.052] }, tail: { p: [0, 0.125, -0.125], r: -1.05 },
    legs: 1, eyeY: 0.008, eyeZ: 0.05 };
  const curled = { trunk: { p: [0, 0.075, 0], s: [0.085, 0.075, 0.095] }, head: { p: [-0.035, 0.07, 0.085], s: [0.052, 0.048, 0.05] }, tail: { p: [0.085, 0.035, -0.06], r: 1.5 },
    legs: 0, eyeY: 0.0, eyeZ: 0.048 };
  // L（iki.js が決める）：yaw・pitch = 頭の向き, ear = 左右の耳のぴくつき 0〜1, tail = しっぽの根もと・先の揺れ, awake = 起きている時の呼吸
  function pose(curl, walk, breath, sit = 0, L = null) {
    const t = clamp01(curl);
    const tp = mix(stand.trunk.p, curled.trunk.p, t), ts = mix(stand.trunk.s, curled.trunk.s, t), hp = mix(stand.head.p, curled.head.p, t), hs = mix(stand.head.s, curled.head.s, t);
    trunk.position.set(...tp); trunk.scale.set(ts[0], ts[1] * (1 + cfg.breathAmp * breath * t), ts[2]);
    head.position.set(hp[0], hp[1] + 0.004 * breath * t, hp[2]); head.scale.set(...hs);
    // 雲では眠らずに腰を下ろす。頭と目は起きた姿を保つ。
    trunk.position.y -= 0.035 * sit; head.position.y -= 0.025 * sit;
    ears.forEach((e, i) => { const side = i ? 1 : -1; e.position.set(hp[0] + side * 0.03, hp[1] + 0.05 * (1 - 0.5 * t) - 0.025 * sit, hp[2] - 0.005); e.rotation.set(0, 0, -side * 0.25); });
    const tl = mix(stand.tail.p, curled.tail.p, t); tail.position.set(...tl); tail.rotation.set(stand.tail.r + (curled.tail.r - stand.tail.r) * t, 0, 0.35 * Math.sin(walk * 0.7) * (1 - t));
    legs.forEach((l, i) => {
      const drop = l.front < 0 ? 0.035 * sit : 0;   // 腰を下ろす時、後ろ足の付け根も胴と一緒に下げ、足先は地面に残す
      l.pivot.position.set(l.side * (l.front > 0 ? 0.02 : 0.0327), (LEG_H - drop) * (1 - t), l.front > 0 ? 0.045 : -0.07);
      l.pivot.scale.set(1, (1 - t) * (LEG_H - drop) / LEG_H, 1);
      l.pivot.rotation.x = Math.sin(walk + (i === 1 || i === 2 ? Math.PI : 0)) * 0.34 * (1 - t);   // 足が長くなった分、振れ幅を小さく
    });
    eyes.forEach((e, i) => { e.position.set(hp[0] + (i ? 1 : -1) * 0.026, hp[1] + stand.eyeY - 0.025 * sit, hp[2] + 0.05); e.scale.set(1, 1, 0.6); });
    if (L) alive(L, t, sit); else head.rotation.set(0, 0, 0);
  }
  // 頭・耳・目を、首を軸に向ける（⑥ 耳は頭より遅れ、しっぽはさらに遅れる）
  const c0 = new T.Vector3(), v = new T.Vector3(), e = new T.Euler(0, 0, 0, 'YXZ');
  function alive(L, t, sit) {
    c0.copy(head.position); const turn = (o, yaw, pitch) => { e.set(-pitch, yaw, 0); v.copy(o.position).sub(c0).applyEuler(e); o.position.copy(c0).add(v); };
    head.rotation.set(-L.pitch, L.yaw, L.tilt, 'YXZ'); eyes.forEach((o) => turn(o, L.yaw, L.pitch));
    ears.forEach((o, i) => { turn(o, L.earYaw, L.pitch); const side = i ? 1 : -1; o.rotation.set(-0.5 * L.ear[i], L.earYaw, -side * (0.25 + 0.75 * L.ear[i])); });
    trunk.scale.y *= 1 + 0.05 * L.breath * (1 - t); trunk.scale.x *= 1 + 0.03 * L.breath * (1 - t); head.position.y += 0.0025 * L.breath * (1 - t);
    tail.rotation.z += L.tail[0] * (1 - t) + L.tail[1] * 0.35 * t; tail.rotation.x += L.tail[1] * 0.5 * (1 - t);
  }
  pose(0, 0, 0);
  return { root, eyeMat, eyes, pose, bodyMat: body };
}
