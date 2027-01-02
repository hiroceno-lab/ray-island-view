// areas/home.js — 「家」エリア（地上の島）。見た目は index.html が作った既存の島をそのまま使う。
const CONFIG = { house: { lampOnSec: 1.5, lampOffSec: 1.5, smokeDelaySec: 1.5, smokeRiseSec: 4, smokeFadeSec: 5 }, nightQuiet: { windowSoftColor: '#ffb870', lampDimDelaySec: 4, lampDimSec: 6, windowSoftLevel: 0.2, smokeSoftLevel: 0.4 } };

export function createHome(island) {
  const T = island.THREE, { fn, geo } = island, group = island.homeGroup;
  const { HOUSE, YARD, POND, BAY, HILL, BRIDGE, BRIDGE_YAW, FALL, SPRING, CAVE, FOREST, WATER, SHALLOW } = geo;

  // 水面より少し高い地面から上が岸。水域は2種類：岸沿いの浅瀬（水深 SHALLOW まで）は歩ける。
  // それより深い所にも入れるが、レイは泳げない：足がつかず、入ったらスタックする（reiMind.js）。入るかどうかはレイが決める
  const SHORE = 0.05, SINK = 0.3;   // SINK: 深い所で、水面からどこまで体が沈むか
  // 雨で水位が上がっている間（weather.js が island.waterRise を決める）は、その分だけ浅瀬が深い所になる
  const limit = () => WATER - SHALLOW + (island.waterRise || 0);
  const dry = (x, z) => fn.h(x, z) > WATER + SHORE;
  const wet = (x, z) => !dry(x, z) && fn.h(x, z) >= limit();   // 浅瀬の水の中
  const bc = Math.cos(BRIDGE_YAW), bs = Math.sin(BRIDGE_YAW);
  // 橋の上なら、橋を渡る向きの位置（-1.33〜1.33）。橋の外は null
  const bridgeAt = (x, z) => {
    const dx = x - BRIDGE[0], dz = z - BRIDGE[1], across = dx * bc - dz * bs, along = dx * bs + dz * bc;
    return Math.abs(across) <= 1.33 && Math.abs(along) <= 0.45 ? across : null;
  };
  const deckY = (across) => 0.455 + 0.16 * Math.cos(Math.min(1, Math.abs(across) / 1.2) * Math.PI / 2);   // 橋板の上面
  const groundY = (x, z) => { const b = bridgeAt(x, z), y = fn.h(x, z); return b === null ? Math.max(y, WATER - SINK) : Math.max(y, deckY(b)); };
  const land = (x, z) => fn.inside(x, z, 0.9) && (dry(x, z) || bridgeAt(x, z) !== null);   // 水に入らずに居られる所
  const shallow = (x, z) => bridgeAt(x, z) === null && wet(x, z);   // 浅瀬を歩いているか（橋の上は数えない）
  const deep = (x, z) => bridgeAt(x, z) === null && fn.h(x, z) < limit();   // 深い所の水の中か
  const walkable = (x, z) => fn.inside(x, z, 0.9);   // 島のふちより内側なら、水の中にも入れる

  // 近くの平らで空いた場所を探す（見つからなければ指定点のまま）
  const findFree = (cx, cz) => {
    for (let r = 0; r <= 2.5; r += 0.25) for (let k = 0; k < 8; k++) {
      const x = cx + Math.cos(k * 0.785) * r, z = cz + Math.sin(k * 0.785) * r;
      if (fn.free(x, z, 0.3)) return [x, z];
    }
    return [cx, cz];
  };

  // 家の戸（index.html の家と同じ向き 1.05・大きさ 1.15）。夜はここから中へ入って眠る
  const hc = Math.cos(1.05), hs = Math.sin(1.05);
  const atHouse = (lx, lz) => [HOUSE[0] + (lx * hc + lz * hs) * 1.15, HOUSE[1] + (-lx * hs + lz * hc) * 1.15];
  const porch = atHouse(-0.3, 1.5);     // 戸口の前。昼の休み場所と安全地点を兼ねる
  const indoors = atHouse(-0.3, 0.25);  // 家の中（外からは見えない）
  const shelf = findFree(-2.9, 2.5);                   // 宝物の飾り台
  const sky = findFree(-0.5, -7.6);                    // 雲の上への入口
  const caveIn = [CAVE.x + CAVE.vx * 1.15, CAVE.z + CAVE.vz * 1.15];
  const caveOut = [CAVE.x + CAVE.vx * 2.4, CAVE.z + CAVE.vz * 2.4];
  const inward = (p, d) => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] - p[0] / l * d, p[1] - p[1] / l * d]; };

  const obstacles = [
    { x: HOUSE[0], z: HOUSE[1], r: 1.25 },
    { x: CAVE.x - CAVE.vx * 0.2, z: CAVE.z - CAVE.vz * 0.2, r: 0.9 },
    { x: shelf[0], z: shelf[1], r: 0.7 },
    { x: SPRING[0], z: SPRING[1], r: 0.55 },   // 丘の上の泉
  ];
  // 丘を流れ落ちる滝
  for (let k = 0, n = Math.ceil(Math.hypot(FALL[2] - FALL[0], FALL[3] - FALL[1]) / 0.3); k <= n; k++) {
    obstacles.push({ x: FALL[0] + (FALL[2] - FALL[0]) * k / n, z: FALL[1] + (FALL[3] - FALL[1]) * k / n, r: 0.4 });
  }
  // 水辺などの遊び場：その点が水の中（浅瀬も含む）や障害物の中なら、いちばん近い岸へ寄せる
  const clear = (x, z) => land(x, z) && obstacles.every((o) => Math.hypot(x - o.x, z - o.z) >= o.r + 0.2);
  const ashore = (cx, cz) => {
    for (let r = 0; r <= 3; r += 0.1) for (let k = 0; k < 16; k++) {
      const x = cx + Math.cos(k * 0.3927) * r, z = cz + Math.sin(k * 0.3927) * r;
      if (clear(x, z) && clear(x + 0.2, z) && clear(x - 0.2, z) && clear(x, z + 0.2) && clear(x, z - 0.2)) return [x, z];
    }
    return [cx, cz];
  };
  // 浅瀬の遊び場：入江の砂浜から入江のまん中へ向かって、浅瀬の帯に入った先（帯の幅の 7 割のところ。深い所の際までは行かない）
  const beach = ashore(BAY[0] - 2.3, BAY[1] - 0.5);
  const paddle = (() => {
    const d = Math.hypot(BAY[0] - beach[0], BAY[1] - beach[1]), at = (k) => [beach[0] + (BAY[0] - beach[0]) * k / d, beach[1] + (BAY[1] - beach[1]) * k / d];
    let from = null, to = null;
    for (let k = 0; k < d; k += 0.05) {
      if (shallow(...at(k))) { if (from === null) from = k; to = k; } else if (from !== null) break;
    }
    return from === null ? beach : at(from + (to - from) * 0.7);
  })();

  // --- 仮の目印 ---
  // 宝物の飾り台
  const shelfY = groundY(shelf[0], shelf[1]);
  const table = fn.add(new T.CylinderGeometry(0.95, 1.05, 0.14, 9), fn.mat(0xc79a66), shelf[0], shelfY + 0.07, shelf[1], group);
  table.rotation.y = 0.3;
  // 雲の上への入口：小石の輪。上へ伸びる淡い光は、UFO が輪の上に浮かんでいる間だけ出る（ufo.js が setBeam で決める）
  const skyY = groundY(sky[0], sky[1]);
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2;
    fn.add(new T.IcosahedronGeometry(0.13, 0), fn.mat(0xf2f5fa), sky[0] + Math.cos(a) * 0.6, skyY + 0.06, sky[1] + Math.sin(a) * 0.6, group).scale.y = 0.6;
  }
  const beam = new T.Mesh(new T.CylinderGeometry(0.4, 0.55, 5, 8, 1, true),
    new T.MeshBasicMaterial({ color: fn.col(0xfff3c0), transparent: true, opacity: 0.08, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
  beam.position.set(sky[0], skyY + 2.5, sky[1]); beam.visible = false; group.add(beam);
  let beamLevel = 0;   // 光の柱の濃さ 0〜1

  // --- 家の明かりと煙突の煙 ---
  // レイが家の中にいる間だけ出す。家にいるかどうかは、眠り・帰宅の処理と同じ reiMind の inside を見る
  // 明かり＝家の明かり（丸窓2つ・戸の取っ手）と、外の街灯（庭先のランタン）。昼夜の明るさは index.html と world.js が mats.glow に毎フレーム決め、ここではそれを絞るだけ
  // 家の明かりは眠ったあとだけ柔らかくする（静かな夜）ので、ランタンは複製した素材へ付け替えて分ける。箱の形をしているのはランタンだけ。
  // ランタンの昼夜の明るさは、毎フレーム mats.glow の値をそのまま写す
  const glow = island.mats.glow, litColor = glow.color.clone(), unlitColor = fn.col(0x4c5068);
  const lantern = glow.clone();
  group.traverse((o) => { if (o.isMesh && o.material === glow && o.geometry.type === 'BoxGeometry') o.material = lantern; });
  island.mats.lantern = lantern;
  const softColor = fn.col(CONFIG.nightQuiet.windowSoftColor);
  const ease = (v) => v * v * (3 - 2 * v);
  let lamp = 0, smoke = 0, smokeWait = 0, soft = 0;   // soft: 家の明かりの柔らかさ 0〜1（1 = 眠ったあとの常夜灯）
  const houseLife = (dt) => {
    const c = CONFIG.house, q = CONFIG.nightQuiet, m = island.mind, home = !!(m && m.inside);
    lamp = Math.max(0, Math.min(1, lamp + (home ? dt / c.lampOnSec : -dt / c.lampOffSec)));
    if (home) { if ((smokeWait += dt) >= c.smokeDelaySec) smoke = Math.min(1, smoke + dt / c.smokeRiseSec); }   // 明かりより少し遅れて、細く出始める
    else { smokeWait = 0; smoke = Math.max(0, smoke - dt / c.smokeFadeSec); }
    // 眠ってからしばらくしたら柔らかくし、朝は「帰宅した時」と同じ速さで戻す
    const dim = !!m && m.sleepingIndoors && m.quietSec >= q.lampDimDelaySec;
    soft = Math.max(0, Math.min(1, soft + (dim ? dt / q.lampDimSec : -dt / c.lampOnSec)));
    const k = ease(lamp), s = ease(soft);
    lantern.emissiveIntensity = glow.emissiveIntensity * k; lantern.color.copy(unlitColor).lerp(litColor, k);
    glow.emissiveIntensity *= k * (1 + (q.windowSoftLevel - 1) * s);
    glow.color.copy(unlitColor).lerp(litColor, k).lerp(softColor, s * k);
    island.setSmoke(ease(smoke) * (1 + (q.smokeSoftLevel - 1) * s));
  };
  houseLife(0);

  return {
    id: 'home', name: '家', candidate: true, perceivesTime: true,
    bed: { door: porch, inside: indoors },   // 安眠できるのは家の中だけ
    group,
    terrain: { groundY, walkable, shallow, deep, bridge: (x, z) => bridgeAt(x, z) !== null, waterY: WATER, obstacles },
    entrances: [
      { to: 'cave', pos: caveIn, radius: 0.55, exit: caveOut },
      { to: 'cloud', pos: sky, radius: 0.6, exit: inward(sky, 1.6) },
    ],
    playSpots: [
      { id: 'yard', name: '道具置き場', pos: [YARD[0], YARD[1]], place: 'yard', kind: 'tinker',
        appeal: { base: 0.6, bored: 1.2, sleepy: -0.4 }, relief: { bored: 0.45, sleepy: 0 }, time: [8, 14] },
      { id: 'pond', name: '池', pos: ashore(POND[0], POND[1]), place: 'waterside', kind: 'gaze',
        appeal: { base: 0.6, bored: 0.3, sleepy: 0.3 }, relief: { bored: 0.2, sleepy: 0 }, time: [6, 12] },
      { id: 'bridge', name: '橋', pos: [BRIDGE[0], BRIDGE[1]], place: 'waterside', kind: 'hop',
        appeal: { base: 0.5, bored: 0.8, sleepy: -0.3 }, relief: { bored: 0.3, sleepy: 0 }, time: [5, 9] },
      { id: 'bay', name: '入江の砂浜', pos: beach, place: 'waterside', kind: 'dig',
        appeal: { base: 0.5, bored: 0.9, sleepy: -0.2 }, relief: { bored: 0.35, sleepy: 0 }, time: [7, 12] },
      { id: 'shallows', name: '浅瀬', pos: paddle, place: 'waterside', kind: 'hop',
        appeal: { base: 0.5, bored: 0.8, sleepy: -0.3 }, relief: { bored: 0.3, sleepy: 0 }, time: [5, 9] },
      { id: 'hilltop', name: '丘の上', pos: ashore(HILL[0] - 0.76, HILL[1] + 0.93), place: 'hill', kind: 'spin',
        appeal: { base: 0.4, bored: 0.9, sleepy: -0.5 }, relief: { bored: 0.35, sleepy: 0 }, time: [6, 10] },
      { id: 'forest', name: '森', pos: [FOREST[0] - 0.4, FOREST[1] + 0.6], place: 'forest', kind: 'dig',
        appeal: { base: 0.4, bored: 0.8, sleepy: -0.3 }, relief: { bored: 0.35, sleepy: 0 }, time: [7, 12] },
      { id: 'porch', name: '家の前', pos: porch, place: 'house', kind: 'rest',
        appeal: { base: 0.2, bored: -0.3, sleepy: 1.6 }, relief: { bored: 0, sleepy: 0.15 }, time: [8, 14] },
    ],
    safeSpot: porch,
    display: { pos: shelf, y: shelfY + 0.14 },   // 持ち帰った宝物を飾る場所（treasures.js が使う）
    lighting: { clock: true, dark: false },
    acoustics: { wet: 0.07, decay: 0.9, lowpass: 16000, dry: 1 },   // 開けた空の下：ほぼそのまま
    view: [0, -1.6, 0],
    skyRing: { pos: sky, y: skyY, setBeam: (v) => { beamLevel = v; } },   // 小石の輪（ufo.js が使う）
    update(t, dt) { beam.visible = beamLevel > 0; beam.material.opacity = (0.08 + 0.03 * Math.sin(t * 0.8)) * beamLevel; houseLife(dt); },
  };
}
