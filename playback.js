const GAP_SECONDS = 5;
const DELAY_SECONDS = 11 * 60;
const STALE_SECONDS = 2 * 60 * 60;
const carriedKeys = ['gt', 'dt', 'tools'];

export function expandTrack(track) {
  if (track?.version !== 1 || !Array.isArray(track.samples)) return [];
  let previous = null;
  return track.samples.filter((row) => row && Number.isFinite(row.t)).map((row) => {
    const full = { ...row };
    for (const key of carriedKeys) if (!(key in full)) full[key] = previous?.[key] || [];
    previous = full;
    return full;
  });
}

const mix = (a, b, k) => a + (b - a) * k;
const angle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const vec = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

export function stateAt(samples, nowSeconds) {
  if (!samples.length) return { sample: null, status: '島は少しお休み中', moving: false };
  const latest = samples.at(-1), target = nowSeconds - DELAY_SECONDS;
  if (nowSeconds - latest.t > STALE_SECONDS) return { sample: latest, status: '島と連絡が取れません', moving: false };
  if (target < samples[0].t || target > latest.t) return { sample: latest, status: '島は少しお休み中', moving: false };
  let lo = 0, hi = samples.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (samples[mid].t <= target) lo = mid; else hi = mid - 1; }
  const before = samples[lo], after = samples[lo + 1];
  if (!after || target === before.t) return { sample: before, status: '', moving: false, reiSpeed: 0, kurouSpeed: 0 };
  if (after.t - before.t > GAP_SECONDS) return { sample: latest, status: '島は少しお休み中', moving: false };
  const k = (target - before.t) / (after.t - before.t);
  const sameArea = before.a === after.a;
  const seconds = after.t - before.t;
  const reiSpeed = sameArea ? Math.hypot(after.rei[0] - before.rei[0], after.rei[2] - before.rei[2]) / seconds : 0;
  const kurouSpeed = before.ks === after.ks && ['awake', 'cloud'].includes(before.ks)
    ? Math.hypot(after.k[0] - before.k[0], after.k[2] - before.k[2]) / seconds : 0;
  const wrapped = after.d > before.d && after.p < before.p;
  const rawPhase = wrapped ? mix(before.p, after.p + 1, k) : mix(before.p, after.p, k);
  return { sample: { ...before, t: target, d: wrapped && rawPhase >= 1 ? after.d : before.d,
    p: wrapped ? rawPhase % 1 : rawPhase, h: mix(before.h, after.h, k),
    rei: sameArea ? vec(before.rei, after.rei, k) : before.rei,
    y: sameArea ? angle(before.y, after.y, k) : before.y,
    k: vec(before.k, after.k, k), ky: angle(before.ky, after.ky, k), dark: mix(before.dark, after.dark, k),
    hl: before.hl == null || after.hl == null ? before.hl : mix(before.hl, after.hl, k),
    up: before.u === after.u ? mix(before.up, after.up, k) : before.up }, status: '', moving: sameArea,
    reiSpeed, kurouSpeed };
}

export function reiWalkingDistance(sample, motion, dt) {
  const speed = motion.moving && ['travel', 'entering', 'leaving'].includes(sample.st) ? motion.reiSpeed || 0 : 0;
  return speed < 1 ? speed * dt : 0;
}

const japanClock = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Tokyo', hour: 'numeric', minute: '2-digit' });

export function updateDownNote(note, current, now = Date.now()) {
  note.hidden = current.status !== '' || current.sample?.st !== 'down';
  const time = note.hidden ? null : note.querySelector?.('#down-time'), minute = Math.floor(now / 60000);
  if (time && time.dataset.minute !== String(minute)) {
    time.dataset.minute = String(minute);
    time.textContent = `It is ${japanClock.format(now)} in Japan.`;
  }
}
