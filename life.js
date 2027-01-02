// life.js — 閲覧ページの島を、生きて見えるように動かす（計算と数値は iki.js）
//
// 決まり：記録（track.json）に無い出来事は作らない。足すのは、息・まばたき・目線・風のなびき・明かりの揺れだけ。
//         レイが見るのは、記録に残っている島の中の物だけ。見ている人（カメラ）のほうは選ばない
import { IKI, createGaze, lag, wrap, expo, perlin } from './iki.js';

// 記録の風向き（吹いてくる方角）→ 吹いていく向き。島のコード（config.js の fromYaw）と同じ方角
const TOWARD = { 北: -Math.PI / 2, 東: Math.PI, 南: Math.PI / 2, 西: 0 };
const RAIN_AHEAD = 50;   // 雨の何秒前から強く吹くか。記録は約11分先まで届いているので、先を読める
const smooth = (v) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };

export function createLife({ island, iki, trees, voice, areas }) {
  const T = island.THREE, HOUSE = island.geo.HOUSE, HC = Math.cos(1.05), HS = Math.sin(1.05);
  const live = { k: 1, eye: [0, 0], head: [0, 0], period: 4, deep: 1, wind: [0, 0], voice: 0, smile: false, squash: 1, lift: 0, hop: 0, shift: 0 };
  const catL = { yaw: 0, pitch: 0, tilt: 0, earYaw: 0, ear: [0, 0], tail: [0, 0], breath: 0, lid: 1 }, twitch = [{ t: 9, w: 2 }, { t: 9, w: 5 }];
  const gaze = createGaze(), catGaze = createGaze({ ...IKI.gaze, head: 4.5, yaw: 0.6, dwell: 3.4 }), head = new T.Vector3(), eye = new T.Vector3(), smokeW = [0, 0];
  const world = { s: { wind: { a: 0, str: 0 }, rain: null, wet: 0 }, light: 1 };   // iki.js が読む形
  let vyaw = null, area = '', hum = 0, effort = 0, cph = 0, blinkT = 9, blinkW = 3, sleepPh = 0, quiet = 0, sample = null;

  function weather(s, samples) {
    world.s.wind.a = TOWARD[s.w] ?? 0; let ahead = false;
    if (!s.r) { let lo = 0, hi = samples.length; while (lo < hi) { const m = (lo + hi) >> 1; if (samples[m].t <= s.t) lo = m + 1; else hi = m; } for (let i = lo; i < samples.length && samples[i].t < s.t + RAIN_AHEAD; i++) if (samples[i].r) { ahead = true; break; } }
    world.s.rain = s.r ? { on: true, snow: false } : ahead ? { on: false, snow: false } : null;
  }
  // レイの目に入る物
  function sights(s, saucer) {
    const [x, y, z] = s.rei, c = [[s.st === 'travel' ? 2.4 : 1.1, 'ahead', null]], far = (a, b) => Math.hypot(a - x, b - z), at = areas[s.a], now = () => sample, add = (w, n, f) => c.push([w, n, f]);
    if (s.st !== 'travel') { const q = wrap(perlin(iki.t * 0.21, 8) * 1.7), p = [x + Math.sin(s.y + q) * 3, y + 0.45 + perlin(iki.t * 0.17, 7) * 1.2, z + Math.cos(s.y + q) * 3]; add(1.2, 'around', () => p); }
    if (s.ks === 'held') add(3, 'kurou', () => now().ks === 'held' ? [now().k[0], head.y + 0.02, now().k[2]] : null);
    else if ((s.a === 'home' || s.ks === 'cloud') && far(s.k[0], s.k[2]) < 3) add(s.ks === 'sleep' ? 0.7 : 4, 'kurou', () => now().a === s.a ? [now().k[0], now().k[1] + 0.15, now().k[2]] : null);
    if (saucer.visible) add(12, 'ufo', () => saucer.visible ? saucer.position.toArray() : null);
    for (const [id, a, gx, gz] of s.gt || []) if (a === s.a && far(gx, gz) < 4) add(2.4, 'g' + id, () => (now().gt || []).some((g) => g[0] === id) && now().a === a ? [gx, at.terrain.groundY(gx, gz) + 0.2, gz] : null);
    for (const [id, a, gx, gz] of s.tools || []) if (a === s.a && id !== s.hand && far(gx, gz) < 2.5) add(s.st === 'toolLook' ? 4 : 1, 't' + id, () => now().a === a && now().hand !== id ? [gx, at.terrain.groundY(gx, gz) + 0.15, gz] : null);
    if (s.a === 'home') { const d = areas.home.display; if (far(d.pos[0], d.pos[1]) < 2.4) add(1.6, 'shelf', () => now().a === 'home' ? [d.pos[0], d.y + 0.2, d.pos[1]] : null); }
    return c;
  }
  function kurou(dt, s, cat, staring) {
    const L = catL, awake = s.ks === 'awake' || s.ks === 'cloud', p = cat.root.position, c = [[1.6, 'ahead', null]], free = s.ks === 'awake' && !staring; cph += dt * Math.PI * 2 / (awake ? 2.8 : 3.4); L.breath = Math.sin(cph);
    if (free && !s.in && s.a === 'home' && Math.hypot(s.rei[0] - s.k[0], s.rei[2] - s.k[2]) < 4) c.push([2.2, 'rei', () => sample.in ? null : [sample.rei[0], sample.rei[1] + 0.4, sample.rei[2]]]);
    eye.copy(p); eye.y += 0.14; catGaze.update(dt, c, eye, s.ky, free); L.yaw = catGaze.head[0]; L.pitch = catGaze.head[1]; L.earYaw = lag(L.earYaw, L.yaw, 7, dt); L.tilt = -0.18 * (L.yaw - L.earYaw);
    twitch.forEach((e, i) => { e.t += dt; if (e.t > 0.3 && (e.w -= dt) <= 0) { e.t = 0; e.w = 0.4 + expo(awake ? 4 : 11); } L.ear[i] = e.t < 0.3 ? Math.abs(Math.sin(e.t / 0.3 * Math.PI * 2)) : 0; });
    const wag = awake ? 0.5 * perlin(iki.t * 0.55, 14) + 0.25 * Math.sin(iki.t * 1.9) * Math.max(0, perlin(iki.t * 0.2, 15)) : 0.25 * Math.max(0, perlin(iki.t * 0.3, 16)); L.tail[0] = lag(L.tail[0], wag, 6, dt); L.tail[1] = lag(L.tail[1], L.tail[0], 3, dt);
    blinkT += dt; if ((blinkW -= dt) <= 0) { blinkT = 0; blinkW = 1.4 + expo(4.5); } L.lid = blinkT < 0.34 ? 1 - 0.92 * Math.sin(blinkT / 0.34 * Math.PI) : 1;
  }
  return { live, gaze, iki, trees, staring: false, get yaw() { return iki.k ? vyaw : sample.y; }, get cat() { return iki.k ? catL : null; }, get voice() { return hum; }, get quiet() { return quiet; },
    update(dt, s, samples, { rei, cat, saucer, hum: player, speed }) {
      sample = s; weather(s, samples); iki.update(world, dt); trees.update(dt); live.k = iki.k;
      if (vyaw === null || area !== s.a || s.in) { vyaw = s.y; area = s.a; } vyaw += wrap(s.y - vyaw) * (1 - Math.exp(-dt * 9));
      const asleep = s.st === 'sleep', down = s.st === 'down', B = IKI.breath; effort = lag(effort, speed > 0.58 ? 1 : 0, speed > 0.58 ? 0.5 : 0.16, dt);
      live.period = asleep || down ? B.sleep : B.calm + (B.tired - B.calm) * effort; live.deep = asleep || down ? 1.25 : 1 + 0.7 * effort;
      const g = s.a === 'home' ? iki.gustAt(s.rei[0], s.rei[2]) : s.a === 'cloud' ? 0.12 + 0.08 * perlin(iki.t * 0.4, 12) : 0, wx = iki.wx() * g, wz = iki.wz() * g; live.wind = [wx * Math.cos(vyaw) - wz * Math.sin(vyaw), wx * Math.sin(vyaw) + wz * Math.cos(vyaw)];
      hum = voice.update(dt, (s.hs || 'humming') === 'humming' && !down && (s.hl ?? 1) > 0.001, player.humAt?.() ?? null, s.hr || 1); live.voice = s.in ? 0 : hum;
      const free = !s.in && !asleep && !down && !['entering', 'leaving'].includes(s.st); rei.headPosition(head); gaze.update(dt, free ? sights(s, saucer) : [[1, 'ahead', null]], head, vyaw, free); live.eye = gaze.eye; live.head = gaze.head; live.shift = gaze.shift;
      kurou(dt, s, cat, this.staring);
      // 眠って少したつと、家の明かりが柔らかくなる（本体の「静かな夜」と同じ。lib/home.js が quietSec を読む）
      quiet = s.in && asleep ? quiet + dt : 0; island.mind.quietSec = iki.k ? quiet : 0;
    },
    house(dt, s) {
      const k = iki.k, G = island.mats.glow, N = island.mats.lantern, g = k * iki.gustAt(HOUSE[0], HOUSE[1]), wx = iki.wx() * g, wz = iki.wz() * g;
      smokeW[0] = lag(smokeW[0], (wx * HC - wz * HS) * 1.5, 1.6, dt); smokeW[1] = lag(smokeW[1], (wx * HS + wz * HC) * 1.5, 1.6, dt); island.setBreath?.(smokeW, [iki.heave, iki.heaveSlow]);
      if (!k || s.a !== 'home') return; const a = smooth((quiet - 4) / 6); sleepPh += dt * Math.PI * 2 / IKI.breath.sleep;
      G.emissiveIntensity *= 1 + IKI.candle * perlin(iki.t * 2.3, 17) * (1 - 0.6 * a) + a * (IKI.snore * Math.sin(sleepPh) + IKI.hum * (quiet > 8 ? hum : 0)); if (N) N.emissiveIntensity *= 1 + IKI.candle * 0.8 * perlin(iki.t * 2.9, 18);
    } };
}
