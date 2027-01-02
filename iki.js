// iki.js — 息（2026-12-30）。レイと島の動きを「生きて見える」ものにする計算を、1か所に集める
//
// sim.js（何が起きるか）は変えない。ここは、起きたことをどう動いて見せるかだけを決める。
//   ① 指数分布：まばたき・目移り・耳・突風・蛍・星　② 一次遅れ：頭は目を、髪は頭を、木は風を追う　③ 逆正接：何を見ているか・魚の体の向き
//   ④ 正弦波：呼吸（レイ・クロウ・眠る家の明かり・島の浮き沈み）　⑤ パーリンノイズ：立ち姿・風・ろうそくの揺れ　⑥ 位相差：頭→羽→触角→すそ、幹→枝→梢
//   ⑦ 二乗平均平方根：鼻歌→口、寝言→窓の明かり　⑧ 放物線：喜びの跳ね・魚・クロウ・小鳥　⑨ ヒステリシス：笑顔・スキップ・花の開閉
export const IKI = {
  // レイ
  blink: { min: 0.8, mean: 4.0, twice: 0.14 },         // まばたき：最短の間／その後の平均の待ち（秒）／続けて2回する割合
  gaze: { eye: 18, head: 3.2, back: 2.2, yaw: 0.7, up: 0.5, down: 0.42, dwell: 2.6 },   // 目・頭・羽の追いつく速さ／頭の回る範囲（ラジアン）／1つの物を見ている平均の秒数
  breath: { calm: 4, tired: 1.7, sleep: 6 },           // 呼吸の周期（秒）：ふだん／走った後／眠り
  sway: 1.0,                                           // 立ち姿の揺れ
  joy: { height: [0.24, 0.15, 0.08], g: 5.2 },         // 喜びの跳ね：1回目・2回目・3回目の高さ／落ちる強さ
  smile: { on: 0.42, off: 0.14 }, skip: { on: 0.55, off: 0.3 },   // 機嫌がここを上回ったら出し、ここを下回ったら引っ込める
  // 島
  // 風：ふだんは凪。島の風向きが変わる時（レイが風に気づく時）と、たまの気まぐれに、そよ風が立つ。強く吹くのは、雨が近い時だけ
  wind: { calm: 0.02, breeze: [0.22, 0.42], rain: 0.4, storm: 0.85, last: [22, 45], whim: 110, ease: 5 },   // 凪・そよ風・雨の間・雨の前の強さ／そよ風の続く秒数／気まぐれな風の平均の間（秒）／強さの変わる速さ
  gust: { mean: 13, min: 5, speed: 2.6, len: 2.8 },    // 風が立っている間の、ひと吹き：平均の間（秒）／最短の間／島を渡る速さ／長さ
  tree: 0.075, flower: 0.55,                           // 風で傾く量：木（ラジアン）・花
  heave: { sec: 13, amp: 0.38 },                       // 島の浮き沈み：周期／高さ
  bloom: { open: 0.55, close: 0.34, sec: 16 },         // 花の開閉：開く明るさ／閉じる明るさ／かかる秒数
  candle: 0.11, snore: 0.2, hum: 0.3,                  // 窓の明かり：揺れ／寝息／寝言の歌
};
const TAU = Math.PI * 2;
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// ① 次に起きるまでの秒数。平均は同じでも、続けて起きたり、長く空いたりする
export const expo = (mean) => -mean * Math.log(1 - Math.random());
// ② 残りの差に比例して追いつく。rate が大きいほど速い。コマ数が変わっても同じ動きになる
export const lag = (v, to, rate, dt) => v + (to - v) * (1 - Math.exp(-rate * dt));
// ⑤ なめらかで、くり返さない揺れ（-1〜1）
const P = new Uint8Array(512); { let q = 4711; const a = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { q = q * 16807 % 2147483647; const j = q % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
export function perlin(x, seed = 0) { const i = Math.floor(x), f = x - i, g = (n) => (P[(n & 255) + P[seed & 255]] / 127.5 - 1), u = f * f * f * (f * (f * 6 - 15) + 10); const a = g(i) * f, b = g(i + 1) * (f - 1); return clamp((a + (b - a) * u) * 2.1, -1, 1); }
// ⑧ 高さ h の放物線。u は 0〜1
export const arc = (u, h) => 4 * h * u * (1 - u);
// ⑨ 出す時と引っ込める時の境目を変える
export const hyst = (on, v, hi, lo) => (on ? v > lo : v >= hi);

export function createIki({ reduce = false } = {}) {
  const S = { on: true, still: reduce, t: 0, dir: null, str: 0, mode: 'calm', left: 0, to: 0, seen: null, whim: 25, fronts: [0, 1, 2].map(() => ({ s: 99, a: 0, x: 1, z: 0 })), wait: 1.5, heave: 0, heaveSlow: 0, open: null, isOpen: true, gusts: 0 };
  // 風の強さ（0〜1.3）。突風は島を横切って進むので、風上の木から順に揺れる
  function gustAt(x, z) {
    let g = S.str * (0.42 + 0.3 * perlin(S.t * 0.35 - (x * Math.cos(S.dir || 0) + z * Math.sin(S.dir || 0)) * 0.12, 3));
    for (const f of S.fronts) if (f.a > 0) { const d = x * f.x + z * f.z - f.s; g += f.a * Math.exp(-((d > 0 ? d / 0.9 : d / IKI.gust.len) ** 2)); }
    return Math.min(1.3, g);
  }
  Object.defineProperty(S, 'k', { get: () => (S.on && !S.still ? 1 : 0) });   // 1 = 生きた動き、0 = 前の動き
  return Object.assign(S, {
    gustAt,
    wx() { return Math.cos(S.dir || 0); }, wz() { return Math.sin(S.dir || 0); },
    update(sim, dt) {
      const w = sim.s.wind; S.t += dt; if (S.dir === null) { S.dir = w.a; S.seen = w.a; }
      S.dir += wrap(w.a - S.dir) * (1 - Math.exp(-dt / 4)); 
      const W = IKI.wind, r = sim.s.rain, blow = () => { S.left = W.last[0] + (W.last[1] - W.last[0]) * Math.random(); S.to = W.breeze[0] + (W.breeze[1] - W.breeze[0]) * Math.random(); S.whim = 20 + expo(W.whim - 20); };
      if (w.a !== S.seen) { S.seen = w.a; blow(); } S.left -= dt; if (S.left <= 0 && (S.whim -= dt) <= 0) blow();
      S.mode = r && !r.snow ? (r.on ? 'rain' : 'storm') : S.left > 0 ? 'breeze' : 'calm';
      S.str = lag(S.str, S.mode === 'breeze' ? S.to : W[S.mode], 1 / W.ease, dt);
      for (const f of S.fronts) if (f.a > 0 && (f.s += IKI.gust.speed * dt) > 11 + IKI.gust.len * 2.4) f.a = 0;
      if (S.mode !== 'calm' && (S.wait -= dt * (0.8 + S.str)) <= 0) { S.wait = IKI.gust.min + expo(IKI.gust.mean - IKI.gust.min); const f = S.fronts.find((q) => !q.a); if (f) { const a = S.dir + (Math.random() - 0.5) * 0.4; Object.assign(f, { s: -13, a: (0.6 + 0.4 * Math.random()) * S.str, x: Math.cos(a), z: Math.sin(a) }); S.gusts++; } }
      // ④ 島はゆっくり浮き沈みする。動かすのは遠くの雲のほう（島の座標は変えない）
      S.heave = S.k * IKI.heave.amp * (Math.sin(S.t * TAU / IKI.heave.sec) + 0.35 * perlin(S.t * 0.09, 9)); S.heaveSlow = lag(S.heaveSlow, S.heave, 0.9, dt);
      // ⑨ 花は、明るさが境目を行き来しても、ぱたぱたしない
      const L = sim.light * (1 - 0.55 * sim.s.wet); S.isOpen = hyst(S.isOpen, L, IKI.bloom.open, IKI.bloom.close); const to = S.isOpen ? 1 : 0; S.open = S.open === null ? to : S.open + clamp(to - S.open, -dt / IKI.bloom.sec, dt / IKI.bloom.sec);
    },
  });
}

// ---------- 木：幹が風を追い（②）、枝と梢は少し遅れて揺れ戻る（⑥） ----------
export function createTreeSway(island, iki) {
  const T = island.THREE, ax = new T.Vector3(), q = new T.Quaternion(), list = (island.trees || []).filter((t) => t.g).map((t, n) => {
    const kids = (t.palm ? t.g.children[0].children.slice(1) : t.g.children.slice(1)).map((m, i) => ({ m, p: m.position.clone(), r: m.rotation.z, w: 0.5 + 0.5 * i, a: 0, v: 0 }));
    return { t, g: t.g, base: t.g.quaternion.clone(), yaw: t.g.rotation.y, kids, a: 0, v: 0, f: 4.4 / Math.sqrt(t.s) * (1 + 0.16 * Math.sin(n * 7.3)), n, dx: 0, dz: 0 };
  }); let was = 1;
  const spring = (o, to, f, z, dt) => { o.v += (f * f * (to - o.a) - 2 * z * f * o.v) * dt; o.a += o.v * dt; };
  return { list,
    // 梢のずれ（小鳥が、枝と一緒に揺れるために読む）
    top(x, z) { let b = null, bd = 0.6; for (const o of list) { const d = Math.abs(o.t.x - x) + Math.abs(o.t.z - z); if (d < bd) { bd = d; b = o; } } return b; },
    update(dt) {
      const k = iki.k; if (!k && !was) return; was = k; const wx = iki.wx(), wz = iki.wz();
      for (const o of list) {
        const g = iki.gustAt(o.t.x, o.t.z) * k, soft = 1 / Math.sqrt(o.t.s);
        for (let n = 0; n < 2; n++) { const h = dt / 2; spring(o, IKI.tree * soft * g + (0.003 + 0.01 * iki.str) * k * perlin(iki.t * 0.5, o.n + 20), o.f, 0.13, h); o.kids.forEach((c, i) => spring(c, o.a * 1.5, o.f * (1.45 - 0.2 * Math.min(i, 3)), 0.16, h)); }
        o.g.quaternion.copy(q.setFromAxisAngle(ax.set(wz, 0, -wx), o.a)).multiply(o.base);
        const c = Math.cos(o.yaw), s = Math.sin(o.yaw), lx = wx * c - wz * s, lz = wx * s + wz * c;
        o.kids.forEach((b, i) => { if (o.t.palm) b.m.rotation.z = (b.a - o.a) * 3.2 + b.a * 1.2 * Math.sin(iki.t * 5 + i * 1.7); else { const e = (b.a - o.a * 0.55) * b.w * 1.5; b.m.position.set(b.p.x + lx * e, b.p.y, b.p.z + lz * e); } });
        const H = o.t.top * Math.sin(o.a) + (o.kids.length && !o.t.palm ? (o.kids[o.kids.length - 1].a - o.a * 0.55) * 1.5 * o.t.s : 0); o.dx = wx * H; o.dz = wz * H;
      }
    } };
}

// ---------- 草花：風の波と、朝夕の開閉。1本ずつ計算せず、描く時に曲げる ----------
export function createFlowerSway(island, iki, slots, per) {
  const T = island.THREE, U = { kT: { value: 0 }, kK: { value: 1 }, kDir: { value: new T.Vector2(1, 0) }, kStr: { value: 0 }, kOpen: { value: 1 }, kF: { value: [0, 1, 2].map(() => new T.Vector4()) } };
  return {
    // m: InstancedMesh ／ bend: 曲がりやすさ ／ bud: 1 = 花びら（夜は閉じる）、2 = 花の芯
    hook(m, bend = 1, bud = 0) {
      const n = m.count, one = Math.round(n / slots.length), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const s = slots[Math.floor(i / one)]; a.set([s.x, s.y, s.z], i * 3); }
      m.geometry.setAttribute('aRoot', new T.InstancedBufferAttribute(a, 3)); const own = { kBend: { value: bend }, kBud: { value: bud } };
      m.material.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U, own);
        s.vertexShader = `attribute vec3 aRoot; uniform float kT, kK, kStr, kOpen, kBend, kBud; uniform vec2 kDir; uniform vec4 kF[3];\n` + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float kr = fract(sin(dot(aRoot.xz, vec2(12.9898, 78.233))) * 43758.5453);
          float ko = mix(1., smoothstep(kr * .6, kr * .6 + .4, kOpen), kK);
          if (kBud > 1.5) transformed *= ko; else if (kBud > .5) { transformed.xz *= mix(.36, 1., ko); transformed.y *= mix(1.35, 1., ko); }`)
          .replace('#include <project_vertex>', `
          vec4 iw = instanceMatrix * vec4(transformed, 1.); float hh = max(iw.y - aRoot.y, 0.) * step(.0001, abs(instanceMatrix[0][0]) + abs(instanceMatrix[1][1]) + abs(instanceMatrix[2][2]));
          float ph = kT * (3.1 + kr * 1.6) + kr * 6.28; vec2 kb = kDir * kStr * (.34 + .2 * sin(ph * .53 - dot(aRoot.xz, kDir) * .7)); kb += vec2(-kDir.y, kDir.x) * kStr * .13 * sin(ph * .8);
          for (int i = 0; i < 3; i++) { float d = dot(aRoot.xz, kF[i].xy) - kF[i].z; float e = d > 0. ? exp(-d * d / .5) : exp(-d * d / 7.5); kb += kF[i].xy * kF[i].w * e * (1. + .4 * sin(d * 3.4 + kr * 2.)); }
          kb *= kK * kBend; float kq = 1. / sqrt(1. + dot(kb, kb)); iw.xz += kb * hh * kq; iw.y -= hh * (1. - kq); vec4 mvPosition = modelViewMatrix * iw; gl_Position = projectionMatrix * mvPosition;`);
      };
      m.material.customProgramCacheKey = () => 'iki-flower'; m.material.needsUpdate = true;
    },
    update() { U.kT.value = iki.t; U.kK.value = iki.k; U.kDir.value.set(iki.wx(), iki.wz()); U.kStr.value = IKI.flower * iki.str * 0.6; U.kOpen.value = iki.open ?? 1; iki.fronts.forEach((f, i) => U.kF.value[i].set(f.x, f.z, f.s, f.a * IKI.flower)); },
  };
}

// ---------- 鼻歌の大きさ（⑦）。録音から先に求めた RMS を、今歌っている所で読む ----------
export async function createVoice(url, metaUrl) {
  let d = null, from = 1, to = 45, clock = 0, v = 0; try { const [r, m] = await Promise.all([fetch(url).then((q) => q.json()), fetch(metaUrl).then((q) => q.json())]); d = r; from = m.phrases[0].start; to = m.phrases[m.phrases.length - 1].end; } catch (_) { /* 読めない時は、口を動かさない */ }
  return { get level() { return v; },
    // pos: 実際に鳴っている位置（秒）。音を消している時は null で、同じ歌を心の中で進める
    update(dt, singing, pos, rate) { clock = pos ?? from + (clock + dt * rate - from) % (to - from); const x = clock * (d ? d.hz : 1), i = Math.floor(x), raw = d && singing ? ((d.rms[i] || 0) + ((d.rms[i + 1] || 0) - (d.rms[i] || 0)) * (x - i)) / 99 : 0; v = lag(v, raw, raw > v ? 22 : 9, dt); return v; } };
}

// ---------- 目線（①②③）：何を見るかを選び、目→頭の順に向ける ----------
export function createGaze(cfg = IKI.gaze) {
  const G = { eye: [0, 0], head: [0, 0], want: [0, 0], wait: 0, f: null, name: '', shift: 0 };
  return Object.assign(G, {
    // cands: [重み, 名前, () => [x,y,z] | null]　重みが 10 以上なら、すぐそちらを見る
    update(dt, cands, from, yaw, on) {
      const urgent = cands.find((c) => c[0] >= 10); G.wait -= dt; let p = G.f && G.f();
      if (urgent ? urgent[1] !== G.name : G.wait <= 0 || (G.name && !p)) {
        let c = urgent; if (!c) { let q = Math.random() * cands.reduce((m, e) => m + e[0], 0); c = cands.find((e) => (q -= e[0]) <= 0); }
        G.f = c ? c[2] : null; G.name = c ? c[1] : ''; G.wait = 0.7 + expo(cfg.dwell); p = G.f && G.f();
      }
      let y = 0, u = 0; if (p && on) { const dx = p[0] - from.x, dz = p[2] - from.z, d = Math.hypot(dx, dz); y = d < 0.05 ? 0 : wrap(Math.atan2(dx, dz) - yaw); u = Math.atan2(p[1] - from.y, Math.max(d, 0.15)); if (Math.abs(y) > 2.1) { y = 0; u = 0; } y = clamp(y, -cfg.yaw * 1.35, cfg.yaw * 1.35); u = clamp(u, -cfg.down * 1.25, cfg.up * 1.25); }
      G.shift = Math.hypot(y - G.want[0], u - G.want[1]); G.want = [y, u];
      for (let i = 0; i < 2; i++) { G.eye[i] = lag(G.eye[i], G.want[i], cfg.eye, dt); const lim = i ? (G.want[1] > 0 ? cfg.up : cfg.down) : cfg.yaw; G.head[i] = lag(G.head[i], clamp(G.want[i] * 0.86, -lim, lim), cfg.head, dt); }
    } });
}
