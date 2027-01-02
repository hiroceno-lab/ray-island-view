import { createShimaRei } from './lib/shimaRei.js';
import { buildKurouModel } from './lib/kurouModel.js';
import { createKurouMotion } from './kurouMotion.js';
import { createHome } from './lib/home.js';
import { createCave } from './lib/cave.js';
import { createCloud } from './lib/cloud.js';
import { expandTrack, stateAt, reiWalkingDistance, updateDownNote } from './playback.js';
import { createItemMesh } from './itemMesh.js';
import { makeGroundTool, makeWornTool } from './toolVisual.js';
import { createBubble } from './bubble.js';
import { createViewerHum } from './hum.js';
import { createIki, createTreeSway, createVoice } from './iki.js';
import { createLife } from './life.js';
import { createGate } from './gate.js';

const island = window.RayIsland;
if (island) {
  try {
  const T = island.THREE, status = document.getElementById('view-status'), downNote = document.getElementById('down-note');
  const gate = createGate(document);   // 暗転したら、画廊の題名だけにする
  const viewerHum = createViewerHum(window, document);
  island.mind = { inside: false, sleepingIndoors: false, quietSec: 0 };
  const areas = { home: createHome(island), cave: createCave(island), cloud: createCloud(island) };
  island.scene.add(areas.cave.group, areas.cloud.group);
  Object.values(island.toolProps).forEach((mesh) => { mesh.visible = false; });
  const iki = createIki({ reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches }), trees = createTreeSway(island, iki), voice = await createVoice('assets/audio/rei_hum_rms.json', 'assets/audio/rei_hum_loop.json');
  const life = createLife({ island, iki, trees, voice, areas });
  const rei = createShimaRei({ THREE: T, scale: 0.26, live: life.live });
  rei.object3d.traverse((o) => o.layers.set(1));
  island.ray.add(rei.object3d);
  const reiHeight = new T.Box3().setFromObject(rei.object3d).getSize(new T.Vector3()).y;
  const bubble = createBubble(document);
  const bubbleHead = new T.Vector3();
  island.setRayFocus(8.4, reiHeight * 0.31);   // 寄りの距離（2026-12-30 本人が画像で指定）
  const catCfg = { size: { length: 0.4, height: 0.22 }, color: '#15151b', eyeColor: '#f2e56a', eyeSize: 0.015, breathAmp: 0.035,
    eyeGlow: 2.4, curlSec: 1.2, eyeSec: 0.5, breathSec: 3.4, stepLength: 0.1,
    noticeCameraDist: 12, releaseFactor: 1.3, stareTurnSec: 0.6, stareEyeBoost: 1.4 };
  const cat = buildKurouModel(T, island.fn.col, catCfg);
  const updateCat = createKurouMotion(cat, island.camera, catCfg);
  island.scene.add(cat.root);
  let samples = [], definitions = {}, visualKey = '', elapsed = 0, lastArea = '', lastMood = -1, lastWater = null;
  const sky = document.createElement('div'); sky.className = 'sky area';
  document.querySelector('.sky.dusk').after(sky);
  const nightSky = 'radial-gradient(60vmax 45vmax at 78% 14%,rgba(190,205,255,.28),rgba(190,205,255,0) 60%),linear-gradient(180deg,#0a0f2c 0%,#18214e 52%,#2e3268 82%,#3d3a70 100%)';
  const smooth = (v) => { const x = Math.max(0, Math.min(1, v)); return x * x * (3 - 2 * x); };
  const gems = [], tools = [], held = [];
  const itemMesh = (id, kind) => createItemMesh(T, island.fn.col, definitions, id, kind);
  function clear(list) {
    for (const entry of list) {
      const mesh = entry.mesh || entry;
      mesh.parent?.remove(mesh);
      if (entry.borrowed) continue;
      mesh.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    }
    list.length = 0;
  }
  // 雲の上にある輪だけを、夕方から夜にかけて淡く光らせる。庭の輪の素材は他の物と共用なので、専用の素材に替える
  let ringPlain = null, ringLit = null, ringHalo = null;
  function ringGlow(level) {
    const mesh = island.toolProps.hoop, on = !!mesh && mesh.parent === areas.cloud.group;
    if (!on && !ringPlain) return;
    if (!ringPlain) {
      ringPlain = mesh.material;
      ringLit = new T.MeshStandardMaterial({ color: ringPlain.color.clone(), emissive: island.fn.col('#ffc860'), emissiveIntensity: 0, flatShading: true, roughness: ringPlain.roughness });
      const cv = document.createElement('canvas'); cv.width = cv.height = 128;
      const x = cv.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(255,255,255,${Math.pow(1 - i / 8, 2.4).toFixed(3)})`);
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      ringHalo = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(cv), color: island.fn.col('#ffc860'), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
      ringHalo.scale.setScalar(2.6); ringHalo.position.y = .12; mesh.add(ringHalo);
    }
    mesh.material = on ? ringLit : ringPlain; ringHalo.visible = on && level > .001;
    ringLit.emissiveIntensity = .75 * level; ringHalo.material.opacity = .35 * level;
  }
  function placeItems(sample) {
    const night = sample.p >= .60;
    const key = JSON.stringify([sample.gt, sample.dt, sample.tools, sample.c, sample.n, sample.hand, night]);
    if (key === visualKey) return;
    visualKey = key; clear(gems); clear(tools); clear(held);
    for (const [id, area, x, z] of sample.gt || []) {
      const at = areas[area]; if (!at) continue;
      const mesh = itemMesh(id, 'treasure'); at.group.add(mesh);
      mesh.position.set(x, at.terrain.groundY(x, z) + .2, z); gems.push(mesh);
    }
    for (const [id, slot] of sample.dt || []) {
      const mesh = itemMesh(id, 'treasure'), d = areas.home.display;
      const ring = slot < 6 ? [.42, 6, 0] : slot < 16 ? [.78, 10, 6] : [1.35, 14, 16];
      const a = ((slot - ring[2]) % ring[1]) / ring[1] * Math.PI * 2 + ring[0] * 2;
      mesh.position.set(d.pos[0] + Math.cos(a) * ring[0], d.y + (slot < 16 ? .18 : .06), d.pos[1] + Math.sin(a) * ring[0]);
      areas.home.group.add(mesh); gems.push(mesh);
    }
    for (const [id, area, x, z] of sample.tools || []) {
      const at = areas[area]; if (!at) continue;
      const entry = makeGroundTool(T, island.fn.col, id, island.toolProps, night);
      const { mesh, height } = entry; at.group.add(mesh);
      mesh.position.set(x, at.terrain.groundY(x, z) + height, z); mesh.visible = true; tools.push(entry);
    }
    if (sample.c) { const mesh = itemMesh(sample.c, 'treasure'); island.ray.add(mesh); mesh.position.set(.34, .25, 0); held.push(mesh); }
    for (const [id, parent, slot] of [[sample.n, rei.neck, 'neck'], [sample.hand, rei.hand, 'hand']]) {
      if (!id || !parent) continue;
      const mesh = makeWornTool(T, island.fn.col, id, slot, rei.object3d.scale.x, night);
      parent.add(mesh); held.push(mesh);
    }
  }
  // Rain is a visual effect driven solely by the recorded boolean.
  // Same look as the island itself: 700 drops, opacity .5, 2s fade in/out.
  // Night brightness: 0 = as dark as the night scene, 1 = as bright as day.
  const RAIN_NIGHT_BRIGHTNESS = 0.25;
  const rainGeo = new T.BufferGeometry(), rainPos = new Float32Array(700 * 6);
  rainGeo.setAttribute('position', new T.BufferAttribute(rainPos, 3));
  const rain = new T.LineSegments(rainGeo, new T.LineBasicMaterial({ color: island.fn.col('#b9d8ed'), transparent: true, opacity: 0, depthWrite: false }));
  rain.frustumCulled = false;
  const rainDayColor = island.fn.col('#b9d8ed'), rainBrightColor = island.fn.col('#e8f4ff');
  let rainWet = 0;
  areas.home.group.add(rain);
  const saucer = new T.Group();
  const hull = new T.Mesh(new T.CylinderGeometry(.46, 1, .22, 8), island.fn.mat('#e9edf3'));
  const under = new T.Mesh(new T.CylinderGeometry(1, .5, .16, 8), island.fn.mat('#aab3c5'));
  under.position.y = -.12; saucer.add(hull, under); saucer.scale.setScalar(1.1); areas.home.group.add(saucer);
  function apply(sample, dt, motion) {
    const area = areas[sample.a] ? sample.a : 'home';
    if (area !== lastArea) { lastArea = area; island.setView(areas[area].view); island.setGround(areas[area].terrain.groundY); island.requestShadow(); }
    for (const [id, value] of Object.entries(areas)) value.group.visible = id === area;
    island.ray.position.set(...sample.rei);
    life.update(dt, sample, samples, { rei, cat, saucer, hum: viewerHum, speed: motion.reiSpeed || 0 });
    rei.object3d.rotation.y = life.yaw;
    rei.object3d.visible = !sample.in;
    rei.walk(reiWalkingDistance(sample, motion, dt));
    rei.setSleep(sample.st === 'sleep');
    rei.update(dt, elapsed, island.camera);
    if (sample.f && sample.st !== 'down' && sample.dark < 1) {
      rei.headPosition(bubbleHead);
      bubble.update(sample.f, bubbleHead, island.camera, island.renderer.domElement);
    } else bubble.hide();
    cat.root.position.set(...sample.k);
    cat.root.visible = area === 'home' || sample.ks === 'cloud' || sample.ks === 'held';
    life.staring = updateCat(sample, dt, motion.kurouSpeed || 0, elapsed, life.cat).staring;
    const phase = sample.p, mood = phase >= .93 ? 1 - smooth((phase - .93) / .07) : smooth((phase - .45) / .105);
    const night = phase >= .93 ? 1 - smooth((phase - .93) / .07) : smooth((phase - .6) / .08);
    if (Math.abs(mood - lastMood) > .15) island.requestShadow();
    lastMood = mood; island.setMood(mood); document.body.dataset.mood = mood > .5 || night > .5 ? 'dusk' : 'morning';
    if (area === 'cave') {
      sky.style.background = areas.cave.lighting.sky; sky.style.opacity = '1';
      island.lights.hemi.color.copy(island.fn.col(0x7a6bb0)); island.lights.hemi.groundColor.copy(island.fn.col(0x1c1628)); island.lights.hemi.intensity = .42;
      island.lights.sun.color.copy(island.fn.col(0x8fb0ff)); island.lights.sun.intensity = .24;
      island.lights.fill.intensity = .08; island.lights.ray.intensity = 2.6;
    } else {
      sky.style.background = nightSky; sky.style.opacity = String(night);
      island.lights.hemi.color.lerp(island.fn.col(0x2a3a7a), night);
      island.lights.hemi.groundColor.lerp(island.fn.col(0x1a1c3a), night);
      island.lights.hemi.intensity += (.34 - island.lights.hemi.intensity) * night;
      island.lights.sun.color.lerp(island.fn.col(0x9db4ff), night);
      island.lights.sun.intensity += (.3 - island.lights.sun.intensity) * night;
      island.lights.fill.intensity = .28 + (.1 - .28) * night;
      island.lights.ray.intensity += (2.8 - island.lights.ray.intensity) * night;
    }
    if (lastWater !== sample.h) { island.setWaterRise(sample.h); lastWater = sample.h; }
    island.setDarkness(sample.dark, 1);
    viewerHum.sync(sample);
    island.mind.inside = !!sample.in;
    island.mind.sleepingIndoors = !!sample.in && sample.st === 'sleep';
    rainWet = Math.max(0, Math.min(1, rainWet + ((sample.r && area === 'home') ? dt : -dt) / 2));
    rain.visible = rainWet > 0;
    if (rain.visible) {
      rain.material.opacity = .5 * rainWet;
      rain.material.color.copy(rainDayColor).lerp(rainBrightColor, night * RAIN_NIGHT_BRIGHTNESS);
      for (let i = 0; i < 700; i++) { const n = i * 6, x = ((i * 47) % 230) / 10 - 11.5, z = ((i * 83) % 230) / 10 - 11.5, y = ((i * 1.71 - elapsed * 6) % 9 + 9) % 9;
        rainPos[n] = x; rainPos[n + 1] = y; rainPos[n + 2] = z; rainPos[n + 3] = x + .08; rainPos[n + 4] = y + .4; rainPos[n + 5] = z; }
      rainGeo.attributes.position.needsUpdate = true;
    }
    saucer.visible = area === 'home' && !['idle', 'resetWait'].includes(sample.u);
    if (saucer.visible) { const ring = areas.home.skyRing, progress = sample.u === 'appearing' ? sample.up : sample.u === 'leaving' ? 1 - sample.up : 1;
      saucer.position.set(ring.pos[0], ring.y + 5.5 + (1 - progress) * 13 + .14 * Math.sin(elapsed), ring.pos[1]);
      saucer.rotation.y = elapsed * .12; ring.setBeam(progress); } else areas.home.skyRing.setBeam(0);
    placeItems(sample);
    ringGlow(mood);
    areas[area].update?.(elapsed, dt);
    life.house(dt, sample);   // 家の明かりが決まった後に、揺らす
  }
  // 状態の名前（playback.js）は変えず、見せる時だけ英語を添える
  const STATUS_TEXT = {
    '島は少しお休み中': 'The island is resting.\n島は少しお休み中',
    '島と連絡が取れません': 'No signal from the island.\n島と連絡が取れません',
  };
  const showStatus = (name) => { const text = STATUS_TEXT[name] ?? name; if (status.textContent !== text) status.textContent = text; };
  let failed = false;
  function fail(error) {
    if (failed) return;
    failed = true;
    island.setFrame(() => {});
    window.showViewFailure(error);
  }
  async function reload() {
    if (failed) return;
    let response;
    try {
      response = await fetch(`track.json?at=${Date.now()}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('track unavailable');
    } catch (_) { if (!samples.length) showStatus('島は少しお休み中'); return; }
    try {
      const next = expandTrack(await response.json());
      if (!next.length) throw new Error('empty track');
      samples = next;
    } catch (error) { fail(error); }
  }
  fetch('treasure-defs.json').then((r) => r.json()).then((list) => { definitions = Object.fromEntries(list.map((item) => [item.id, item])); visualKey = ''; }).catch(() => {});
  reload(); setInterval(reload, 60 * 1000);
  island.setFrame((dt) => {
    if (failed) return;
    try {
      elapsed += dt; const current = stateAt(samples, Date.now() / 1000);
      showStatus(current.status);
      updateDownNote(downNote, current);
      gate.update(current);
      if (current.sample) apply(current.sample, dt, current); else bubble.hide();
    } catch (error) { fail(error); }
  });
  window.viewStartupReady?.();
  } catch (error) { window.showViewFailure(error); }
} else window.showViewFailure(new Error('RayIsland unavailable'));
