// areas/cave.js — 「洞窟（地下）」エリア。見た目は仮の簡易形状。
export function createCave(island) {
  const T = island.THREE, { fn } = island, group = new T.Group();
  const RADIUS = 7.6;
  const rock = [fn.mat(0x5f567a), fn.mat(0x4c4466), fn.mat(0x6d6283)];
  const crystalM = fn.mat(0xa8f4ff, { emissive: fn.col(0x7fe9ff), emissiveIntensity: 1.1 });

  // 床と、内側だけが見える岩のドーム（手前の壁は透けて、奥の壁が見える）
  fn.add(new T.CylinderGeometry(9.2, 8.2, 0.8, 16), rock[1], 0, -0.4, 0, group).receiveShadow = true;
  const dome = new T.Mesh(new T.IcosahedronGeometry(11, 1),
    new T.MeshStandardMaterial({ color: fn.col(0x3a3350), flatShading: true, roughness: 1, side: T.BackSide }));
  dome.scale.y = 0.62; group.add(dome);

  // 石筍（通れない）と、ぶら下がる鍾乳石
  const obstacles = [];
  [[0.2, 0.8, 0.8, 2.6], [-2.6, 1.2, 0.55, 1.7], [3.8, 3.9, 0.6, 2.0], [-0.5, -2.2, 0.5, 1.5], [5.6, -2.6, 0.6, 2.2], [-5.2, 4.2, 0.55, 1.6]]
    .forEach(([x, z, r, hgt], i) => {
      fn.add(new T.ConeGeometry(r, hgt, 5), rock[i % 3], x, hgt / 2, z, group).rotation.y = i;
      obstacles.push({ x, z, r: r + 0.15 });
    });
  [[-3, -5, 1.8], [2.5, 5.5, 1.4], [6, 0.5, 1.2], [-6.5, -1, 1.6], [0.5, -6.5, 1.1]].forEach(([x, z, len], i) => {
    const s = fn.add(new T.ConeGeometry(0.35, len, 5), rock[(i + 1) % 3], x, 5.3 - len / 2, z, group, true); s.rotation.x = Math.PI;
  });
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4, d = 2 + (i * 1.7) % 5.6;
    fn.add(new T.IcosahedronGeometry(0.14 + (i % 4) * 0.05, 0), rock[i % 3], Math.cos(a) * d, 0.05, Math.sin(a) * d, group).scale.y = 0.6;
  }

  // 光る結晶と地底の水たまり
  const lights = [];
  const cluster = (x, z, color) => {
    for (let k = 0; k < 4; k++) {
      const c = fn.add(new T.ConeGeometry(0.1 + k * 0.03, 0.4 + k * 0.18, 4), crystalM, x + Math.cos(k * 1.7) * 0.3, 0.2 + k * 0.08, z + Math.sin(k * 1.7) * 0.3, group, true);
      c.rotation.set(Math.sin(k) * 0.35, k, Math.cos(k * 2) * 0.35);
    }
    const l = new T.PointLight(fn.col(color), 1.1, 8, 2); l.position.set(x, 0.9, z); group.add(l); lights.push(l);
  };
  cluster(-4.9, -2.9, 0x8feaff); cluster(-2.4, 5.2, 0x9fb8ff); cluster(3.3, -1.2, 0x8feaff);
  const pool = fn.add(new T.CylinderGeometry(1.5, 1.5, 0.04, 9), fn.mat(0x3fb6c9, { emissive: fn.col(0x2a8fa8), emissiveIntensity: 0.6, roughness: 0.2 }), 1.6, 0.02, -4.4, group, true);
  obstacles.push({ x: 1.6, z: -4.4, r: 1.6 });   // 水たまりには入らない

  // 出口：岩の門と、外から差す暖かい光
  const EXIT = [6.3, 2.4];
  [[-0.75, 0.6], [0.75, 0.55]].forEach(([dx, s], i) => {
    fn.add(new T.IcosahedronGeometry(0.5, 0), rock[i + 1], EXIT[0] + 0.3 + dx * 0.36, s, EXIT[1] - dx * 0.93, group).scale.y = 1.5;
  });
  const shaft = new T.Mesh(new T.CylinderGeometry(0.5, 0.75, 5, 8, 1, true),
    new T.MeshBasicMaterial({ color: fn.col(0xffe9b8), transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
  shaft.position.set(EXIT[0], 2.5, EXIT[1]); group.add(shaft);
  const warm = new T.PointLight(fn.col(0xffd9a0), 0.9, 6, 2); warm.position.set(EXIT[0], 1.2, EXIT[1]); group.add(warm);

  return {
    id: 'cave', name: '洞窟', candidate: true, perceivesTime: false,
    group,
    terrain: { groundY: () => 0, walkable: (x, z) => Math.hypot(x, z) < RADIUS, obstacles },
    entrances: [{ to: 'home', pos: EXIT, radius: 0.7, exit: [4.9, 1.9] }],
    playSpots: [
      { id: 'crystals', name: '結晶の庭', pos: [-4.2, -2.3], place: 'deep', kind: 'dig',
        appeal: { base: 0.7, bored: 1.0, sleepy: 0 }, relief: { bored: 0.3, sleepy: 0 }, time: [7, 12] },
      { id: 'rubble', name: '崩れた岩場', pos: [-2.0, 4.4], place: 'deep', kind: 'dig',
        appeal: { base: 0.6, bored: 1.0, sleepy: 0 }, relief: { bored: 0.3, sleepy: 0 }, time: [7, 12] },
      { id: 'pool', name: '地底の水たまり', pos: [1.6, -2.55], place: 'pool', kind: 'gaze',
        appeal: { base: 0.6, bored: 0.4, sleepy: 0.2 }, relief: { bored: 0.2, sleepy: 0 }, time: [6, 10] },
      { id: 'hollow', name: 'こだまの広間', pos: [2.6, 1.4], place: 'hall', kind: 'spin',
        appeal: { base: 0.5, bored: 0.8, sleepy: 0 }, relief: { bored: 0.3, sleepy: 0 }, time: [5, 9] },
      { id: 'moss', name: '光る苔', pos: [-5.6, 1.6], place: 'hall', kind: 'dig',
        appeal: { base: 0.5, bored: 0.9, sleepy: 0 }, relief: { bored: 0.3, sleepy: 0 }, time: [6, 11] },
    ],
    safeSpot: [4.4, 1.3],
    lighting: {
      clock: false, dark: true,
      sky: 'radial-gradient(ellipse at 50% 55%,#2c2440 0%,#15101f 70%)',
      hemi: { sky: 0x7a6bb0, ground: 0x1c1628, intensity: 0.42 },
      sun: { color: 0x8fb0ff, intensity: 0.24 }, fill: 0.08, ray: 2.6,
    },
    acoustics: { wet: 0.6, decay: 3.4, lowpass: 5200, dry: 0.8 },   // 長く深い残響、少しこもる
    view: [0, 0.6, 0],
    update(t) {
      lights.forEach((l, i) => { l.intensity = 1.0 + 0.25 * Math.sin(t * 0.9 + i * 2); });
      pool.material.emissiveIntensity = 0.5 + 0.15 * Math.sin(t * 1.3);
    },
  };
}
