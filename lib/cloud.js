// areas/cloud.js — 「雲の上」エリア。作ってあるだけで、レイは自分では行かない（candidate: false）。見た目は仮。
export function createCloud(island) {
  const T = island.THREE, { fn } = island, group = new T.Group();
  const RADIUS = 6.2;
  const cloudM = fn.mat(0xffffff, { emissive: fn.col(0xffffff), emissiveIntensity: 0.28, roughness: 1 });
  const shadeM = fn.mat(0xdfe9f7, { emissive: fn.col(0xdfe9f7), emissiveIntensity: 0.2, roughness: 1 });

  // 足場の雲：平たい塊を寄せ集める（上面がおよそ y=0）
  const puffs = [];
  const puff = (x, y, z, r, m) => {
    const p = fn.add(new T.IcosahedronGeometry(r, 1), m || cloudM, x, y, z, group); p.scale.y = 0.42; p.rotation.y = x * 3 + z;
    p.castShadow = false; return p;
  };
  puff(0, -1.25, 0, 3.4);
  for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; puff(Math.cos(a) * 4.3, -1.05 - (k % 3) * 0.12, Math.sin(a) * 4.3, 2.5 + (k % 2) * 0.4, k % 2 ? shadeM : cloudM); }
  // まわりを漂う小さな雲
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + 0.4, d = 9 + (k % 3) * 1.6;
    const p = puff(Math.cos(a) * d, -1.5 + (k % 4) * 1.1, Math.sin(a) * d, 0.9 + (k % 3) * 0.35, shadeM);
    p.userData = { y: p.position.y, p: k }; puffs.push(p);
  }
  // 遊び場の目印：弾む雲のこぶ、小さな星
  puff(0, 0.05, 0, 0.9, shadeM);
  const starM = fn.mat(0xfff3c0, { emissive: fn.col(0xffe9a8), emissiveIntensity: 1.1 }), stars = [];
  [[-2.6, -3.4], [-2.0, -3.9], [-3.2, -3.9]].forEach(([x, z], i) => {
    const s = fn.add(new T.OctahedronGeometry(0.16, 0), starM, x, 1.2 + i * 0.35, z, group, true); s.userData = { y: s.position.y, p: i * 2 }; stars.push(s);
  });


  return {
    id: 'cloud', name: '雲の上', candidate: false, perceivesTime: true,
    group,
    terrain: { groundY: () => 0, walkable: (x, z) => Math.hypot(x, z) < RADIUS, obstacles: [] },
    entrances: [],   // 出入り口は置かない。UFOに運ばれて来て、光に溶けて帰る
    playSpots: [
      { id: 'bounce', name: '弾む雲', pos: [0, 0], place: 'cloud', kind: 'hop',
        appeal: { base: 0.6, bored: 1.0, sleepy: -0.3 }, relief: { bored: 0.4, sleepy: 0 }, time: [6, 10] },
      { id: 'edge', name: '雲の端', pos: [3.6, -2.4], place: 'cloud', kind: 'gaze',
        appeal: { base: 0.6, bored: 0.3, sleepy: 0.3 }, relief: { bored: 0.2, sleepy: 0 }, time: [6, 12] },
      { id: 'stars', name: '小さな星', pos: [-2.6, -3.3], place: 'cloud', kind: 'spin',
        appeal: { base: 0.5, bored: 0.8, sleepy: 0 }, relief: { bored: 0.3, sleepy: 0 }, time: [5, 9] },
    ],
    safeSpot: [-2.4, 0.8],
    lighting: { clock: true, dark: false },
    acoustics: { wet: 0.3, decay: 1.8, lowpass: 11000, dry: 0.9 },   // 柔らかく広がる
    view: [0, -0.4, 0],
    update(t) {
      puffs.forEach((p) => { p.position.y = p.userData.y + 0.3 * Math.sin(t * 0.3 + p.userData.p); });
      stars.forEach((s) => { s.position.y = s.userData.y + 0.12 * Math.sin(t * 1.2 + s.userData.p); s.rotation.y = t * 0.8 + s.userData.p; });
    },
  };
}
