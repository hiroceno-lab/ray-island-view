// shimaRei.js — 島民「島レイ」v0.8 のモデルとアニメーション
//
// 正本は shima-rei.html（単体ビューア、three.js r147）の <script>。形・色・比率・動きの数値はそこから変えていない。
// 違うのは半透明の濃さだけ（下の SKIN_OPACITY / WING_ROOT_ALPHA。島の明るい砂や水の上で薄く見えるため上げてある）。
// 移植したのはモデルとアニメーションだけ（操作パネル・色ピッカー・島・空・影・三面図は持ってきていない）。
//
//   const rei = createShimaRei({ THREE, scale });   parent.add(rei.object3d);
//   rei.update(dt, elapsed, camera);                 // 毎フレーム
//   rei.setPose('stand' | 'fly' | 'sit');            // なめらかに補間して切り替わる
//   rei.walk(distance);  rei.setClimb(0〜1);         // 歩く動き（進んだ距離に合わせて足を運ぶ）と、上りの前傾
//   rei.pickUp(point);   rei.itemPosition(out);      // 羽の手で物を拾う動作と、その間の物の位置
//   rei.setSleep(true);                              // 眠る姿（すわって目を閉じ、ゆっくり呼吸する）
//   rei.selfie(side);                                // 自撮りの動作（片方の羽を前へ持ち上げ、顔を羽先へ向ける。島で足したもの）
//
// Ray Island は r128 なので、参照コードから次の3点だけ読み替えている:
//   - ColorManagement が無い → 色はここで sRGB→リニアに変換する（legacyMode=false と同じ結果）。
//     r152 以降へ上げる時は col() の変換を外すこと（自動で変換されるため二重になる）
//   - CapsuleGeometry が無い → 同じ断面を LatheGeometry で回す（r147 のカプセルも中身は同じ回転体）
//   - 半透明の両面材質を裏→表の2回で描く処理が無い → 羽は裏面用・表面用の2メッシュに分けて同じ順で描く

import { IKI, lag, expo, perlin, arc, clamp as lim } from '../iki.js';

export const COLORS = {
  wing: '#39aac6',      // 羽と触角
  skin: '#cfeff7',      // 頭・肌（半透明）
  dress: '#f6f8f9',     // 服
  wingTip: '#0a0a0a',   // 羽の先端
  leg: '#06344b',       // 足
  eye: '#0a0a0a',       // 目
  mouth: '#ff6b6b',     // 口
};

const POSE = { stand: { lift: 0, sit: 0, flap: 0 }, fly: { lift: 1, sit: 0, flap: 1 }, sit: { lift: 0, sit: 1, flap: 0 } };
const WING_YAW_DEG = 35;   // 真上から見て前へひねる角度
const WING_SPLIT = 0.75;   // 羽の根本からここまでが、頭と同じ色の半透明
const SKIN_OPACITY = 0.75;      // 頭・首・おしりの不透明度（参照は 0.62）
const WING_ROOT_ALPHA = 0.65;   // 羽の根本側の不透明度（参照は 0.5）
// 時刻 t での値。keys = [[時刻, 値], ...] の間をなめらかにつなぐ
const key = (t, keys) => {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * ss(keys[i - 1][0], keys[i][0], t);
  return keys[keys.length - 1][1];
};
export const PICKUP_SEC = 2.6;   // 拾う動作の長さ（秒）
const PICK = { lean: .4, grab: .6, lift: 1.2, gaze: 2.2, end: PICKUP_SEC };   // かがむ → はさむ → 持ち上げる → 見つめる → 胸元へ
export const SELFIE_SEC = 1.5;   // 自撮りの動作の長さ（秒）
export const SELFIE_SHOT = .9;   // 動作のうち、写真を撮る瞬間
const SELFIE = { up: .45, down: 1.1, end: SELFIE_SEC };   // 羽を持ち上げる → 構える → 下ろす
const SELFIE_HOLD_SWING = .1, SELFIE_HOLD_AT = .8, SELFIE_HOLD_TWIST = -.3;   // 自撮りの間、反対の羽で宝物を胸の高さに抱える：羽を前へ出す角度（ラジアン）、羽の根本から先までのうち宝物を当てる位置（0〜1）、羽のひねり（ラジアン。負 = 外へ。宝物が顔にかからないよう体の横へ寄せる）
const SELFIE_RAISE = 1.5, SELFIE_OPEN = .5, SELFIE_TURN = .3, SELFIE_TILT = .1;   // 羽を前へ上げる角度・外へ開く角度、顔を羽先へ向ける角度、首のかしげ（ラジアン）
const STEP_AMP = 25 * Math.PI / 180;   // 歩く時に足を前後へ振る角度
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createShimaRei({ THREE = window.THREE, scale = 0.5, mood = null, live = null } = {}) {   // live: 生きた動き（iki.js）。view.js が毎フレーム { k, eye, head, period, deep, wind, voice, smile } を書きこむ
  live = live || { k: 0, eye: [0, 0], head: [0, 0], period: 4, deep: 0, wind: [0, 0], voice: 0, smile: false, squash: 1, lift: 0, hop: 0, shift: 0 };   // 渡されない時は、前の動きのまま
  const V3 = THREE.Vector3;
  const col = (h) => new THREE.Color(h).convertSRGBToLinear();
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // ---------- materials ----------
  const wingMat = (side) => new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side, roughness: .5, flatShading: false });
  const M = {
    wingBack: wingMat(THREE.BackSide), wing: wingMat(THREE.FrontSide),
    antenna: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, side: THREE.DoubleSide, flatShading: false }),
    skin: new THREE.MeshStandardMaterial({ roughness: .3, transparent: true, opacity: SKIN_OPACITY, depthWrite: false, emissiveIntensity: .35, flatShading: false }),
    dress: new THREE.MeshStandardMaterial({ roughness: .85, side: THREE.DoubleSide, flatShading: false }),
    leg: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: .5, flatShading: false }),
    eye: new THREE.MeshBasicMaterial({ transparent: true }),
    mouth: new THREE.MeshBasicMaterial({ transparent: true }),
  };

  // ---------- model (model units; world = ×scale) ----------
  const root = new THREE.Group(); root.scale.setScalar(scale);
  const rei = new THREE.Group(); root.add(rei);
  const body = new THREE.Group(); rei.add(body);
  const HEAD = { y: 1.705, a: .76, b: .6, c: .76, flat: .7 };   // 真上から見て円
  const headTop = HEAD.y + HEAD.b;
  // 頭・顔・触角・羽は、首を軸にかしげられるよう一まとめにする（傾き 0 では元と同じ位置）
  const top = new THREE.Group(), topIn = new THREE.Group(); top.add(topIn); body.add(top);

  // head: lower half squashed
  const headGeo = new THREE.SphereGeometry(1, 24, 16);
  (function () {
    const p = headGeo.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setXYZ(i, p.getX(i) * HEAD.a, (y < 0 ? y * HEAD.flat : y) * HEAD.b, p.getZ(i) * HEAD.c); }
    headGeo.computeVertexNormals();
  })();
  const head = new THREE.Mesh(headGeo, M.skin); head.position.y = HEAD.y; head.renderOrder = 1; topIn.add(head);
  // 光の届く距離は親の拡大率が掛からないので、ここで合わせる（参照は ×0.5 で 2.4）
  const glow = new THREE.PointLight(0xffffff, .7, 2.4 * scale / .5); glow.position.set(0, HEAD.y, 0); topIn.add(glow);

  // face floats inside the sphere
  const face = new THREE.Group(); face.position.set(0, HEAD.y, .43); topIn.add(face);
  const eyeGeo = (function () {   // CapsuleGeometry(.026, .19, 3, 6) と同じ形
    const r = .026, len = .19, n = 6, prof = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI * 1.5 + Math.PI / 2 * i / n; prof.push(new THREE.Vector2(r * Math.cos(a), -len / 2 + r * Math.sin(a))); }
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 * i / n; prof.push(new THREE.Vector2(r * Math.cos(a), len / 2 + r * Math.sin(a))); }
    const g = new THREE.LatheGeometry(prof, 6); g.scale(1, 1, .6); return g;
  })();
  const eyes = [-1, 1].map((sd) => { const m = new THREE.Mesh(eyeGeo, M.eye); m.position.set(sd * .17, .1, 0); m.renderOrder = 3; face.add(m); return m; });
  const mouth = (function () {
    const g = new THREE.TorusGeometry(.075, .013, 5, 12, Math.PI - 1.1); g.rotateZ(Math.PI + .55);
    const m = new THREE.Mesh(g, M.mouth); m.renderOrder = 3; face.add(m); return m;
  })();

  // antenna: "?" shape, thin, color from head tone at the root to wing tone at the tip
  const antenna = new THREE.Group();
  (function () { const z = .1, y = HEAD.b * Math.sqrt(1 - (z / HEAD.c) ** 2); antenna.position.set(0, HEAD.y + y - .02, z); })();   // 羽の生え際の正面側
  topIn.add(antenna);
  const antYaw = .4, antTilt = Math.PI / 6;   // 前へ30°
  const antGeo = (function () {
    const R = .24, C = [0, .75], pts = [[0, 0], [.01, .18], [0, .36], [.03, .5]];
    [-60, -30, 0, 40, 90, 135, 180, 215].forEach((d) => { const a = d * Math.PI / 180; pts.push([C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)]); });
    pts.push([-.13, .58], [-.1, .67]);
    const v = pts.map(([x, y]) => new V3(x, y, 0));
    // twisted flat ribbon
    const curve = new THREE.CatmullRomCurve3(v), n = 48, fr = curve.computeFrenetFrames(n, false), pos = [], idx = [], tv = [];
    for (let k = 0; k <= n; k++) {
      const u = k / n, c = curve.getPointAt(u), th = u * Math.PI * 3, w = (.07 - .035 * u) / 2;
      const d = fr.normals[k].clone().multiplyScalar(Math.cos(th)).addScaledVector(fr.binormals[k], Math.sin(th));
      pos.push(c.x + d.x * w, c.y + d.y * w, c.z + d.z * w, c.x - d.x * w, c.y - d.y * w, c.z - d.z * w); tv.push(u, u);
      if (k < n) { const a = 2 * k; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3)); g.setIndex(idx); g.computeVertexNormals();
    g.userData.t = tv; antenna.add(new THREE.Mesh(g, M.antenna));
    return g;
  })();

  // wings = hands, with thickness
  function buildWing(side) {
    const A = new V3(0, headTop + .03, 0);
    const dy = headTop - 2.45;
    const pts = [[0, 2.47], [.3, 2.42], [.6, 2.25], [.8, 1.95], [.85, 1.6], [.82, 1.2], [.78, .88], [.75, .62]].map(([x, y]) => new V3(side * x - A.x, y + dy - A.y, 0));
    const curve = new THREE.CatmullRomCurve3(pts), L = curve.getLength(), end = curve.getPoint(1), tan = curve.getTangent(1);
    const rows = 18, cols = 8, N = (rows + 1) * (cols + 1), mid = [], tv = [], th = [], idx = [];
    for (let r = 0; r <= rows; r++) {
      const u = r / rows;
      for (let c = 0; c <= cols; c++) {
        const s = c / cols;
        const tmax = 1 + (s < .5 ? .055 : .1) * Math.pow(Math.abs(Math.sin(s * Math.PI * 2)), .8), t = u * tmax;   // s<.5 = 外側の指
        const p = t <= 1 ? curve.getPoint(t) : end.clone().addScaledVector(tan, (t - 1) * L);
        const w = .16 + .34 * ss(0, .4, t) - .06 * ss(.6, 1.08, t), hang = ss(.2, .5, t), o = (s - .5) * w;
        mid.push(new V3(p.x - side * .3 * o * hang - side * .06 * (2 * s - 1) ** 2 * hang, p.y, p.z + o)); tv.push(t);
        th.push(.075 * (1 - .65 * ss(.5, 1.1, t)) * (1 - .55 * (2 * s - 1) ** 2));
      }
    }
    const grid = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const a = r * (cols + 1) + c, b = a + cols + 1; grid.push(a, b, a + 1, a + 1, b, b + 1); }
    // normals of the middle sheet
    const tmp = new THREE.BufferGeometry(); tmp.setAttribute('position', new THREE.Float32BufferAttribute(mid.flatMap((v) => [v.x, v.y, v.z]), 3)); tmp.setIndex(grid); tmp.computeVertexNormals();
    const nrm = tmp.attributes.normal, pos = [];
    for (const sgn of [1, -1]) for (let i = 0; i < N; i++) { const h = th[i] / 2 * sgn; pos.push(mid[i].x + nrm.getX(i) * h, mid[i].y + nrm.getY(i) * h, mid[i].z + nrm.getZ(i) * h); }
    for (let i = 0; i < grid.length; i += 3) { idx.push(grid[i], grid[i + 1], grid[i + 2]); idx.push(grid[i] + N, grid[i + 2] + N, grid[i + 1] + N); }
    const tAll = tv.concat(tv);
    const edge = []; for (let c = 0; c <= cols; c++) edge.push(c); for (let r = 1; r <= rows; r++) edge.push(r * (cols + 1) + cols);
    for (let c = cols - 1; c >= 0; c--) edge.push(rows * (cols + 1) + c); for (let r = rows - 1; r >= 1; r--) edge.push(r * (cols + 1));
    for (let i = 0; i < edge.length; i++) { const a = edge[i], b = edge[(i + 1) % edge.length]; idx.push(a, a + N, b, b, a + N, b + N); }
    // root part = translucent head tone, tip part = opaque gradient (per-vertex alpha)
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 4).fill(1), 4)); g.setIndex(idx); g.computeVertexNormals();
    g.userData.t = tAll;
    const back = new THREE.Mesh(g, M.wingBack), front = new THREE.Mesh(g, M.wing); back.renderOrder = 2; front.renderOrder = 2.01;   // 裏 → 表
    // pivot: 頭頂の根本を軸に前後へ振る / outer: 前へのひねり / inner: 左右の開き
    const pivot = new THREE.Group(), outer = new THREE.Group(), inner = new THREE.Group();
    pivot.position.copy(A); inner.add(back, front); outer.add(inner); pivot.add(outer); topIn.add(pivot);
    const tip = new THREE.Object3D();   // 羽先（物をはさむ位置）
    for (let c = 0; c <= cols; c++) tip.position.add(mid[(rows - 1) * (cols + 1) + c]);
    tip.position.multiplyScalar(1 / (cols + 1)); inner.add(tip);
    return { pivot, outer, inner, side, geo: g, tip };
  }
  const wings = [buildWing(1), buildWing(-1)];
  wings.forEach((w) => { w.outer.rotation.y = -w.side * WING_YAW_DEG * Math.PI / 180; });

  // dress
  const BZ = -.3;   // 胴体は頭より後ろ
  const HEAD_UNDER = HEAD.y - HEAD.b * HEAD.flat * Math.sqrt(1 - (BZ / HEAD.c) ** 2);   // 胴体の真上での頭の下面
  const DRESS = { top: HEAD_UNDER - .035, bottom: .5 };   // 首はほとんど見えない
  top.position.set(0, HEAD_UNDER, BZ); topIn.position.set(0, -HEAD_UNDER, -BZ);   // かしげる軸は首
  const dressGeo = (function () {
    const h = DRESS.top - DRESS.bottom;
    const prof = [[.6, 0], [.57, .06], [.5, .22], [.4, .45], [.3, .7], [.21, 1]].map(([r, y]) => new THREE.Vector2(r, y * h));
    const g = new THREE.LatheGeometry(prof, 16); const m = new THREE.Mesh(g, M.dress); m.position.set(0, DRESS.bottom, BZ); body.add(m); g.userData.mesh = m;
    g.userData.base = Float32Array.from(g.attributes.position.array); g.userData.h = h; return g;
  })();
  // hem: すその流れ { x, z, twist, flare }。上ほど動かず、すそほど大きく動く
  function flutterDress(t, amt, hem = null) {
    const p = dressGeo.attributes.position, b = dressGeo.userData.base, h = dressGeo.userData.h;
    for (let i = 0; i < p.count; i++) {
      const x = b[3 * i], y = b[3 * i + 1], z = b[3 * i + 2], f = Math.pow(1 - y / h, 2), a = Math.atan2(x, z);
      const r = 1 + amt * f * (.05 * Math.sin(a * 4 + t * 2.3) + .03 * Math.sin(a * 7 - t * 3.1));
      const oy = y + amt * f * .025 * Math.sin(a * 5 + t * 1.9);
      if (hem) { const q = hem.twist * f, c = Math.cos(q), s = Math.sin(q), R = r * (1 + hem.flare * f), X = x * R, Z = z * R; p.setXYZ(i, X * c + Z * s + hem.x * f, oy + hem.flare * f * .16, Z * c - X * s + hem.z * f); }
      else p.setXYZ(i, x * r, oy, z * r);
    }
    p.needsUpdate = true; dressGeo.computeVertexNormals();
  }
  // translucent body rising out of the dress and joining the head
  (function () {
    const y0 = DRESS.top - .14, y1 = HEAD_UNDER + .08;
    const prof = [[0, y0], [.17, y0], [.17, DRESS.top], [.16, (DRESS.top + HEAD_UNDER) / 2], [.18, HEAD_UNDER], [.2, y1], [0, y1 + .02]].map(([r, y]) => new THREE.Vector2(r, y));
    const m = new THREE.Mesh(new THREE.LatheGeometry(prof, 12), M.skin); m.position.z = BZ; m.renderOrder = 1; body.add(m);
  })();
  // round bottom peeking below the hem
  (function () {
    const g = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); g.scale(.27, .2, .24);
    const m = new THREE.Mesh(g, M.skin); m.position.set(0, .5, BZ); m.renderOrder = 1; body.add(m);
    const cap = new THREE.Mesh(new THREE.CircleGeometry(.27, 10), M.skin); cap.rotation.x = Math.PI / 2; cap.scale.set(1, .89, 1); cap.position.set(0, .5, BZ); cap.renderOrder = 1; body.add(cap);
  })();

  // legs: grow out of the round bottom, same thickness to the root, skin tone & translucent at the root -> leg color at the tip
  const LEG_Z = BZ + .09, LEG_LEN = .335;   // 横から見て足1本分前へ
  const HIP = .5 - .2 * Math.sqrt(Math.max(0, 1 - (.1 / .27) ** 2 - (.09 / .24) ** 2));
  function buildLeg(side) {
    const g = new THREE.Group(); g.position.set(side * .1, HIP, LEG_Z); g.rotation.z = side * .03;
    const prof = [[0, -LEG_LEN], [.03, -LEG_LEN + .007], [.044, -LEG_LEN + .025], [.045, -.1], [.045, .02], [.035, .04], [0, .05]].map(([r, y]) => new THREE.Vector2(r, y));
    const lg = new THREE.LatheGeometry(prof, 8), p = lg.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) - side * .022 * Math.sin(Math.PI * Math.min(1, Math.max(0, -y / LEG_LEN)))); }   // ほんの少し内股
    lg.computeVertexNormals();
    lg.setAttribute('color', new THREE.Float32BufferAttribute(new Array(p.count * 4).fill(1), 4));
    const lm = new THREE.Mesh(lg, M.leg); lm.renderOrder = 2; g.add(lm);
    rei.add(g); return { g, geo: lg };
  }
  const legs = [buildLeg(1), buildLeg(-1)];

  // ---------- colors ----------
  (function () {
    const cw = col(COLORS.wing), ct = col(COLORS.wingTip), cs = col(COLORS.skin), cl = col(COLORS.leg), c = new THREE.Color();
    M.skin.color.copy(cs); M.skin.emissive.copy(cs); glow.color.copy(cs);
    M.dress.color.copy(col(COLORS.dress)); M.eye.color.copy(col(COLORS.eye)); M.mouth.color.copy(col(COLORS.mouth));
    wings.forEach((w) => {
      const a = w.geo.attributes.color, tv = w.geo.userData.t;
      for (let i = 0; i < a.count; i++) {
        const t = tv[i]; if (t < .9) c.copy(cs).lerp(cw, ss(WING_SPLIT, .9, t)); else c.copy(cw).lerp(ct, ss(.9, 1.1, t));
        a.setXYZW(i, c.r, c.g, c.b, WING_ROOT_ALPHA + (1 - WING_ROOT_ALPHA) * ss(WING_SPLIT - .03, WING_SPLIT + .1, t));
      }
    });
    (function () { const a = antGeo.attributes.color, tv = antGeo.userData.t; for (let i = 0; i < a.count; i++) { c.copy(cs).lerp(cw, ss(.02, .55, tv[i])); a.setXYZ(i, c.r, c.g, c.b); } })();
    legs.forEach((l) => {
      const p = l.geo.attributes.position, a = l.geo.attributes.color;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i); c.copy(cs).lerp(cl, ss(-.02, -.28, y)); a.setXYZW(i, c.r, c.g, c.b, .62 + .38 * ss(-.02, -.13, y)); }
    });
  })();

  // eyes & mouth are a display facing forward: fade out when seen from behind
  const fwd = new V3(), toCam = new V3(), hp = new V3();
  let melt = 1;   // 光に溶ける時、目と口も体と一緒に消す
  function faceFade(camera) {
    face.getWorldDirection(fwd); head.getWorldPosition(hp); toCam.copy(camera.position).sub(hp).normalize();
    const o = ss(-.45, -.05, fwd.dot(toCam)); M.eye.opacity = o * melt; M.mouth.opacity = o * melt; face.visible = o * melt > .01;
  }

  // ---------- 生きた動き（iki.js） ----------
  // 体が動くと、頭 → 羽 → 触角 → すそ の順に、遅れて付いてくる（位相差）
  const A = { ph: 0, wingYaw: 0, antYaw: 0, ax: 0, avx: 0, az: 0, avz: 0, hemYaw: 0, hx: 0, hz: 0, hvx: 0, hvz: 0, yaw: null, w: 0, smile: 0, voice: 0, sq: 1, blink: -1, again: 0 };
  const hem = { x: 0, z: 0, twist: 0, flare: 0 };
  // まばたき：閉じるのは速く、開くのは少しゆっくり
  const lid = (s) => (s < 0 || s > .2 ? 1 : s < .06 ? 1 - .9 * s / .06 : .1 + .9 * (s - .06) / .14);
  // ---------- poses & animation ----------
  const P = { lift: 0, sit: 0, flap: 0 }; let pose = 'stand', nextBlink = 2.5, blinkUntil = 0;

  // 歩き。接地している足は一定の速さで後ろへ送り、浮いている足を前へ戻す。1歩で進む距離を足の振れ幅に合わせてあるので足は滑らない
  const STRIDE = 2 * LEG_LEN * Math.sin(STEP_AMP) * scale;   // 1歩で進む距離（ワールド単位）
  const legSwing = (u) => (u < .5 ? STEP_AMP * (1 - 4 * u) : -STEP_AMP * Math.cos(2 * Math.PI * (u - .5)));   // u: 0〜.5 接地、.5〜1 浮かせて前へ。正 = 前
  let moved = 0, speed = 0, climb = 0, walk = 0, gait = 0, skipPhase = 0, lean = 0, windLean = 0;
  let running = false, moodSkip = 0, moodFrom = 0, moodTarget = 0, moodSec = 0, moodElapsed = 0;
  let asleep = false, sleep = 0;   // sleep: 眠る姿への混ざり具合 0〜1

  // 拾う動作。羽先の位置は、羽の根本（頭頂）から羽先へのベクトルを前後に回して求める
  const tipV = wings[0].tip.position.clone().applyAxisAngle(new V3(0, 1, 0), wings[0].outer.rotation.y);
  const TIP_R = Math.hypot(tipV.y, tipV.z), TIP_A0 = Math.atan2(tipV.z, -tipV.y), PIVOT_Y = headTop + .03;
  const PICK_LEAN = .42, PICK_CROUCH = .12, FACE_Y = 1.78;   // かがむ角度（ラジアン）、腰を落とす量、持ち上げる高さ
  const reachAngle = (pivotY, tipY, bodyLean) => Math.acos(Math.max(-1, Math.min(1, (pivotY - tipY) / TIP_R))) - TIP_A0 + bodyLean;   // 羽先をその高さへ届かせる振り角
  const grabFor = (itemY) => {   // itemY: 足元から物の中心までの高さ（モデル単位）
    const y = Math.max(.15, Math.min(.9, itemY)), a = reachAngle(PIVOT_Y * Math.cos(PICK_LEAN) - PICK_CROUCH, y, PICK_LEAN);
    return { a, reach: PIVOT_Y * Math.sin(PICK_LEAN) + TIP_R * Math.sin(a + TIP_A0 - PICK_LEAN) };
  };
  const LIFT_A = reachAngle(PIVOT_Y, FACE_Y, 0);
  let pickT = -1, grabA = 0, grabbed = false;
  let selfT = -1, selfW = 0, selfHold = false;   // 自撮り：経過秒（-1 = していない）、持ち上げる羽（0 = 右, 1 = 左）、反対の羽で物を持つか
  const pickAt = new V3(), pickOff = new V3(), va = new V3(), vb = new V3();
  const holdPoint = (out) => out.copy(wings[0].tip.getWorldPosition(va)).add(wings[1].tip.getWorldPosition(vb)).multiplyScalar(.5);   // 羽先の間

  // 首から下げる物を付ける場所（胸の前。tools.js が使う）
  const neck = new THREE.Group(); neck.position.set(0, DRESS.top - .16, BZ + .34); body.add(neck);

  // 演出中だけ元の素材を白くし、最後に全身を透明にする。
  const dissolveMaterials = Object.values(M).map((m) => ({ m, color: m.color.clone(), emissive: m.emissive?.clone(),
    intensity: m.emissiveIntensity, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite }));
  const white = new THREE.Color(0xffffff);
  return {
    object3d: root,
    shadowPosition(out) { return rei.getWorldPosition(out); },
    neck, hand: wings[0].tip, reducedMotion: reduce, alive: A,
    setPose(name) { if (POSE[name]) pose = name; },
    setDissolve(value, boost, fadeStart) {
      const k = Math.max(0, Math.min(1, value)), alpha = 1 - ss(fadeStart, 1, k);
      for (const s of dissolveMaterials) {
        s.m.color.copy(s.color).lerp(white, k);
        if (s.emissive) { s.m.emissive.copy(s.emissive).lerp(white, k); s.m.emissiveIntensity = s.intensity + boost * k; }
        s.m.transparent = k > 0 || s.transparent;
        s.m.depthWrite = k > 0 ? false : s.depthWrite;
        s.m.opacity = s.opacity * alpha;
      }
      melt = alpha; glow.intensity = (.7 + boost * k) * alpha;
    },
    // このフレームで進んだ距離（ワールド単位）。update の前に呼ぶ。足の運びがこの距離に合う。進まなければ立ち姿勢へ戻る
    walk(distance, isRunning = false) { moved = Math.max(0, distance); running = isRunning; },
    // height はワールド単位。歩行周期を変えず、全身を上へ跳ねさせる。
    setMoodSkip(height, sec) { moodFrom = moodSkip; moodTarget = Math.max(0, height); moodSec = sec; moodElapsed = 0; },
    // 眠る姿：すわるポーズで目を閉じ（瞬きで閉じた時の形）、ゆっくり呼吸する。羽はほとんど動かさない
    setSleep(on) { asleep = !!on; },
    // 上りの度合い 0〜1。1 で体を約5°前に傾ける
    setClimb(v) { climb = Math.max(0, Math.min(1, v)); },
    setWindLean(v) { windLean = reduce ? 0 : v; }, // 風への反応の傾き（角度の大きさ）
    // 物の中心が足元から height（ワールド単位）の高さにある時、羽先が届く前方の距離（ワールド単位）
    reachFor(height) { return grabFor(height / scale).reach * scale; },
    // 拾う動作を始める。point = 物の中心（ワールド座標）。動きを止める設定の時は始めず false
    pickUp(point) {
      if (reduce) return false;
      pickAt.copy(point); grabA = grabFor((point.y - root.getWorldPosition(va).y) / scale).a; pickT = 0; grabbed = false;
      return true;
    },
    get picking() { return pickT >= 0; },
    // 拾う動作の間の物の位置：はさむまでは置かれた場所、その後は羽先の間、最後は胸元へ
    itemPosition(out) {
      if (pickT < PICK.grab) return out.copy(pickAt);
      root.updateWorldMatrix(true, true); holdPoint(out);
      if (!grabbed) { grabbed = true; pickOff.copy(pickAt).sub(out); }
      out.addScaledVector(pickOff, 1 - ss(PICK.grab, PICK.grab + .3, pickT));
      return out.lerp(rei.localToWorld(va.set(0, 1.0, .8)), ss(PICK.gaze, PICK.end, pickT));
    },
    // 自撮りの動作を始める：片方の羽を前へ持ち上げ、顔を羽先へ向ける。side: 1 = 右の羽, -1 = 左の羽
    // hold = true で、反対の羽を胸の前へ出して物を抱える（位置は holdPosition）
    selfie(side = 1, hold = false) { selfT = 0; selfW = side >= 0 ? 0 : 1; selfHold = !!hold; },
    holdPosition(out) { root.updateWorldMatrix(true, true); const w = wings[1 - selfW]; return w.pivot.getWorldPosition(out).lerp(w.tip.getWorldPosition(va), SELFIE_HOLD_AT); },
    cancelSelfie() { selfT = -1; },
    get shooting() { return selfT >= 0; },
    get selfieTime() { return selfT; },
    // 頭の中心と、持ち上げている羽の先（ワールド座標）
    headPosition(out) { root.updateWorldMatrix(true, true); return head.getWorldPosition(out); },
    tipPosition(out) { root.updateWorldMatrix(true, true); return wings[selfW].tip.getWorldPosition(out); },
    // 目と口の見え方を、そのカメラに合わせる（自撮り用のカメラで撮る瞬間だけ使う。次の update で元のカメラに戻る）
    faceFor(camera) { root.updateWorldMatrix(true, true); faceFade(camera); eyes.forEach((e) => { e.scale.y = 1; }); },   // 瞬きの途中でも目は開けて写る
    // dt: 前フレームからの秒数, elapsed: 経過秒数, camera: 目と口の見え方を決めるカメラ
    update(dt, elapsed, camera) {
      const t = reduce ? 0 : elapsed, k = 1 - Math.exp(-dt * 4);
      const tg = asleep ? POSE.sit : POSE[pose]; for (const key in P) P[key] += (tg[key] - P[key]) * k;
      const idle = (1 - P.flap) * (1 - P.sit);
      sleep += ((asleep ? 1 : 0) - sleep) * k;
      const awake = 1 - .9 * sleep;   // 眠っている間は揺れを小さくする

      // 歩き：速さに応じて立ち姿勢と混ぜる。飛ぶ・すわるの間は足を振らない
      if (dt > 0) speed += (moved / dt - speed) * (1 - Math.exp(-dt * 12));
      walk += ((reduce ? 0 : Math.min(1, speed / .12)) - walk) * (1 - Math.exp(-dt * 10));
      const stepping = moved > 0;
      const gaitStep = moved / (2 * STRIDE);
      gait = (gait + gaitStep) % 1;
      skipPhase = (skipPhase + gaitStep) % Math.max(1, Math.floor(mood?.skipEveryCycles || 1)); moved = 0;
      const w = walk * (1 - P.lift) * (1 - P.sit), g0 = gait, g1 = (gait + .5) % 1;
      const s0 = legSwing(g0) * w, s1 = legSwing(g1) * w, stance = g0 < .5 ? s0 : s1;
      moodElapsed += dt;
      moodSkip = moodFrom + (moodTarget - moodFrom) * (moodSec > 0 ? Math.min(1, moodElapsed / moodSec) : 1);
      const skipping = !reduce && !asleep && !running && stepping && pickT < 0 && selfT < 0;
      // 指定周期ごとに1回跳ね、残りの周期は通常どおり歩く。
      const skip = skipping && mood && skipPhase < 1 ? (live?.k ? arc(skipPhase, 1) : key(skipPhase, [[0, 0], [.5, 1], [1, 0]])) * w : 0;
      const skipY = moodSkip / scale * skip;   // root の scale を戻し、設定どおりのワールド高さへ
      const skipWing = mood ? skip * Math.min(1, moodSkip / scale) * mood.skipWingAngle : 0;
      const stepY = -LEG_LEN * (1 - Math.cos(stance));   // 接地した足が地面から離れないよう体を下げる（1周期で2回の上下）
      lean += (climb - lean) * (1 - Math.exp(-dt * 8));

      // 拾う動作
      if (pickT >= 0 && (pickT += dt) >= PICK.end) pickT = -1;
      const pt = pickT, pm = pt < 0 ? 0 : key(pt, [[0, 0], [.3, 1], [PICK.end - .3, 1], [PICK.end, 0]]);
      const bend = pt < 0 ? 0 : key(pt, [[0, 0], [PICK.lean, 1], [PICK.grab, 1], [PICK.lift, 0]]);
      const reach = pt < 0 ? 0 : key(pt, [[0, 0], [PICK.lean, grabA * .45], [PICK.grab, grabA], [PICK.lift, LIFT_A], [PICK.gaze, LIFT_A], [PICK.end, 0]]);
      const open = pt < 0 ? 0 : key(pt, [[0, .04], [PICK.lean, .3], [PICK.grab, .1], [PICK.gaze, .1], [PICK.end, .04]]);   // 開いてから、はさむ
      const tilt = pt < 0 ? 0 : key(pt, [[PICK.lift, 0], [PICK.lift + .3, .16], [PICK.gaze - .1, .16], [PICK.gaze + .2, 0]]);
      const wiggle = pt < 0 ? 0 : key(pt, [[PICK.lift, 0], [PICK.lift + .2, 1], [PICK.gaze - .2, 1], [PICK.gaze, 0]]);
      // 自撮り
      if (selfT >= 0 && (selfT += dt) >= SELFIE.end) selfT = -1;
      const sf = selfT < 0 || reduce ? 0 : key(selfT, [[0, 0], [SELFIE.up, 1], [SELFIE.down, 1], [SELFIE.end, 0]]), sd = selfW ? -1 : 1;

      const K = live && !reduce ? live.k : 0, br = Math.sin(A.ph);
      if (K && dt > 0) {
        A.ph = (A.ph + dt * 2 * Math.PI / live.period) % (Math.PI * 2);
        const y = root.rotation.y, dy = A.yaw === null ? 0 : Math.atan2(Math.sin(y - A.yaw), Math.cos(y - A.yaw)); A.yaw = y; if (Math.abs(dy) < 1) A.w = lag(A.w, dy / dt, 14, dt);
        const hy = live.head[0]; A.wingYaw = lag(A.wingYaw, hy, 5, dt); A.antYaw = lag(A.antYaw, hy + lim(A.w * .12, -.5, .5), 4, dt); A.hemYaw = lag(A.hemYaw, lim(-A.w * .16, -.7, .7), 7, dt);
        A.smile = lag(A.smile, live.smile ? 1 : 0, 6, dt); A.voice = live.voice;
        // 触角とすそは、ばね。止まる・風が抜けると、行き過ぎてから戻る
        const go = Math.min(1, speed / .5) * (1 - P.sit), n = Math.max(1, Math.ceil(dt / .02)), h = dt / n, wx = live.wind[0], wz = live.wind[1];
        for (let i = 0; i < n; i++) {
          A.avx += (62 * (-.34 * go + .75 * wz - live.lift * .5 - A.ax) - 4.4 * A.avx) * h; A.ax += A.avx * h; A.avz += (50 * (-.75 * wx - A.w * .07 - A.az) - 3.8 * A.avz) * h; A.az += A.avz * h;
          A.hvx += (40 * (.2 * wx - A.hx) - 3.6 * A.hvx) * h; A.hx += A.hvx * h; A.hvz += (40 * (.2 * wz - .07 * go - A.hz) - 3.6 * A.hvz) * h; A.hz += A.hvz * h;
        }
        hem.x = A.hx; hem.z = A.hz; hem.twist = A.hemYaw; hem.flare = Math.min(.3, Math.abs(A.w) * .06) + lim(-live.lift * .3, -.08, .2);
        A.sq = live.squash;
      }
      rei.scale.set(1 + K * (1 / Math.sqrt(A.sq) - 1), 1 + K * (A.sq - 1), 1 + K * (1 / Math.sqrt(A.sq) - 1));
      { const b = K * br * live.deep, d = dressGeo.userData.mesh; d.scale.set(1 + .035 * b, 1 + .03 * b, 1 + .045 * b); top.position.y = HEAD_UNDER + .038 * b; }   // 息を吸うと胸がふくらみ、頭と羽が持ち上がる
      rei.position.y = P.lift * (.35 + .07 * Math.sin(t * 2.2)) - P.sit * .4 + (1 - K) * idle * .015 * Math.sin(t * 1.6) + stepY + skipY + (1 - K) * sleep * .02 * Math.sin(t * .8);   // 最後の項：ゆっくりとした寝息
      const sway = K * IKI.sway * (1 - .7 * w) * (1 - .8 * sleep) * (1 - bend); body.position.y = -PICK_CROUCH * bend; body.position.x = sway * .035 * perlin(t * .31, 1);
      body.rotation.x = PICK_LEAN * bend + lean * .087 * idle - windLean + sway * .035 * perlin(t * .27, 2);   // かがむ / 上りは約5°前傾 / 風で後ろへ反る
      body.rotation.z = ((1 - K) * .025 * Math.sin(t * .9) * awake + sway * .06 * perlin(t * .38, 3)) * (1 - P.flap) + .035 * Math.sin(2 * Math.PI * gait) * w;
      const gz = K * (1 - Math.max(pm, sf)) * (1 - sleep), hy = K ? live.head[0] * gz : 0, hp0 = K ? live.head[1] * gz : 0, ey = K ? live.eye[0] * gz - hy : 0, ep = K ? live.eye[1] * gz - hp0 : 0;
      top.rotation.set(-hp0 + K * (.16 * sleep + .02 * A.voice * idle), sd * SELFIE_TURN * sf + hy, tilt - sd * SELFIE_TILT * sf + sway * .05 * perlin(t * .33, 4) - hy * .12);
      // 目は頭より先に動き、頭が追いつくと顔のまん中へ戻る。口は目より小さく動く（顔が球の内側にあるので、奥の物ほど大きくずれる）
      const fx = lim(ey * .3, -.15, .15), fy = lim(ep * .26, -.09, .09); eyes.forEach((e, i) => { e.position.set((i ? .17 : -.17) + fx, .1 + fy, -.9 * fx * fx - (i ? 1 : -1) * fx * .25); });
      mouth.position.set(fx * .55, fy * .5, -.5 * fx * fx); mouth.scale.set(1 + K * (.3 * A.smile - .22 * A.voice), 1 + K * (.25 * A.smile + 1.1 * A.voice), 1);
      const wingAir = K ? idle * (.045 + .045 * Math.sin(A.ph - .9) * live.deep) : idle * (.04 + .035 * Math.sin(t * 1.3)), late = K * idle * .02 * perlin(t * .6, 5);
      const sym = (wingAir + P.flap * (.95 + .55 * Math.sin(t * 6))) * (1 - pm) + open * pm;
      const swing = P.sit * .14 * Math.sin(t * 2.4) * awake;
      wings[0].inner.rotation.z = sym + swing + skipWing + late + K * (A.hx * .6 + live.hop * .55); wings[1].inner.rotation.z = -sym + swing - skipWing + late + K * (A.hx * .6 - live.hop * .55);
      wings.forEach((q) => { q.pivot.rotation.y = K * (A.wingYaw * gz - hy) * .8; });
      // 羽は足と逆の位相で小さく前後に振る（腕を振る代わり）。拾う時は前下へ
      wings[0].pivot.rotation.x = s0 / STEP_AMP * .16 - reach; wings[1].pivot.rotation.x = s1 / STEP_AMP * .16 - reach;
      wings[selfW].pivot.rotation.x -= SELFIE_RAISE * sf; wings[selfW].inner.rotation.z += sd * SELFIE_OPEN * sf;
      wings.forEach((w, i) => { w.outer.rotation.y = -w.side * (WING_YAW_DEG * Math.PI / 180 + (selfHold && i !== selfW ? SELFIE_HOLD_TWIST * sf : 0)); });
      if (selfHold) wings[1 - selfW].pivot.rotation.x -= SELFIE_HOLD_SWING * sf;
      legs[0].g.rotation.x = -1.45 * P.sit + P.flap * (.15 + .1 * Math.sin(t * 3)) - s0; legs[1].g.rotation.x = -1.45 * P.sit + P.flap * (.15 + .1 * Math.sin(t * 3 + 1.3)) - s1;
      legs[0].g.position.y = HIP + (g0 < .5 ? 0 : .035 * Math.sin(2 * Math.PI * (g0 - .5)) * w); legs[1].g.position.y = HIP + (g1 < .5 ? 0 : .035 * Math.sin(2 * Math.PI * (g1 - .5)) * w);
      antenna.rotation.set(antTilt + (1 - K) * .04 * Math.sin(t * 1.1) * awake + K * (lim(A.ax, -.75, .75) + .05 * Math.sin(A.ph - 1.7)), antYaw + K * lim((A.antYaw - live?.head[0]) * .9 || 0, -.7, .7), (1 - K) * .06 * Math.sin(t * 1.7) * awake + K * (lim(A.az, -.75, .75) + .09 * perlin(t * .7, 6) * awake) + P.flap * .12 * Math.sin(t * 6) + wiggle * .14 * Math.sin(t * 13));
      if (K) {   // 間は指数分布。大きく目を動かした時と、2回続けてのまばたきもある
        if (A.blink >= 0 && (A.blink += dt) > .2) A.blink = -1;
        if (A.blink < 0 && (t > nextBlink || live.shift > .55 && Math.random() < .3)) { A.blink = 0; nextBlink = t + (Math.random() < IKI.blink.twice ? .28 : IKI.blink.min + expo(IKI.blink.mean)); A.count = (A.count || 0) + 1; }
      } else if (!reduce && t > nextBlink) { blinkUntil = t + .12; nextBlink = t + 2.5 + Math.random() * 3; }
      eyes.forEach((e) => { const shut = 1 - .88 * ss(.3, .8, sleep); e.scale.y = K ? shut * lid(A.blink) * (1 - .16 * A.smile) : t < blinkUntil ? .12 : shut; });
      if (!reduce) flutterDress(t, (.6 + 1.2 * P.flap + .4 * P.sit + .5 * w) * (1 - .6 * sleep), K ? hem : null);
      if (camera) faceFade(camera);
    },
  };
}
