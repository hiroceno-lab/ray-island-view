import { ReiHum } from './reiHum.js';
import { Acoustics } from './acoustics.js';

// The public sample controls the sound. Only the listener's camera is local.
const presets = {
  home: { wet: 0.07, decay: 0.9, lowpass: 16000, dry: 1 },
  cave: { wet: 0.6, decay: 3.4, lowpass: 5200, dry: 0.8 },
  cloud: { wet: 0.3, decay: 1.8, lowpass: 11000, dry: 0.9 },
};

export function createViewerHum(win, doc) {
  const prompt = doc.getElementById('hum-prompt');
  const button = doc.getElementById('hum-toggle');
  let enabled = false, hum = null, acoustics = null, loading = null, sample = null, area = null, rate = 1;
  const hidePrompt = () => { prompt.hidden = true; button.hidden = false; };
  const timer = win.setTimeout(hidePrompt, 8000);
  const showState = () => {
    button.setAttribute('aria-pressed', String(enabled));
    button.setAttribute('aria-label', enabled ? '鼻歌を止める' : '鼻歌を鳴らす');
  };
  async function enable() {
    enabled = true; showState(); hidePrompt(); win.clearTimeout(timer);
    try {
      if (!loading) {
        const ctx = new (win.AudioContext || win.webkitAudioContext)();
        ctx.resume().catch((error) => console.error('Viewer audio unlock failed', error)); // Called in the user gesture on iPhone.
        hum = new ReiHum({ loopUrl: 'assets/audio/rei_hum_loop.mp3', breathUrl: 'assets/audio/rei_breath.mp3',
          metaUrl: 'assets/audio/rei_hum_loop.json', volume: 1, ctx });
        loading = hum.load().then(() => {
          acoustics = new Acoustics(hum, 0.55 / 12 * 0.5);
          if (enabled && sample) sync(sample);
        }).catch((error) => { loading = null; hum = null; acoustics = null; enabled = false; showState(); console.error('Viewer hum failed', error); });
      } else {
        hum.ctx.resume().catch((error) => console.error('Viewer audio unlock failed', error));
        if (acoustics && sample) sync(sample);
      }
    } catch (error) { enabled = false; showState(); console.error('Viewer hum failed', error); }
  }
  function disable() { enabled = false; hum?.stop(); showState(); }
  button.addEventListener('click', () => { if (enabled) disable(); else enable(); });
  win.addEventListener('pointerdown', (event) => {
    if (!prompt.hidden && !enabled && !button.contains(event.target)) enable();
  });
  function sync(next) {
    sample = next;
    if (!enabled || !acoustics) return;
    if (area !== next.a) { area = next.a; acoustics.set(presets[area] || presets.home, 0.05); }
    const state = next.hs || (next.st === 'down' ? 'silent' : 'humming');
    const nextRate = next.hr || (next.st === 'sleep' && next.in ? 0.85 : 1);
    if (rate !== nextRate) { rate = nextRate; acoustics.switchHum(rate); }
    const level = next.hl ?? (next.st === 'sleep' && next.in ? 0.55 / 12 * 0.14 * 2 : 0.55 / 12 * 0.5);
    if (Math.abs(acoustics.level.gain.value - level) > 0.0001) acoustics.setLevel(level, 0.1);
    if (state === 'faltering') { if (hum.state === 'humming') hum.falter(1); }
    else if (state === 'silent' || state === 'idle') { if (hum.state !== 'idle' && hum.state !== 'silent') hum.stop(); }
    else if (hum.state === 'silent') hum.revive({ delay: 0 });
    else if (hum.state === 'idle') hum.start();
  }
  showState();
  // 今歌っている所（秒）。口の開きが読む（iki.js）
  return { sync, humAt: () => (enabled && hum && hum.state === 'humming' ? hum.position() : null) };
}
