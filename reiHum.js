// reiHum.js — 小さなレイの鼻歌コントローラ（参照実装 / 依存なし・Web Audio API）
//
// 状態: 'idle' | 'humming' | 'resting' | 'faltering' | 'silent'
//   humming   : 鼻歌の再生中
//   resting   : 復帰時の吸気中（通常の歌唱は休憩なしでループ）
//   faltering : 行動不能を検知 → 歌が力尽きていく途中（約1秒）
//   silent    : 死に近い状態。完全な無音。revive() まで何も鳴らさない
//
// 使い方:
//   const hum = new ReiHum({ loopUrl, breathUrl, metaUrl });
//   await hum.load();                // ページ読込時
//   hum.start();                     // 最初のユーザー操作（クリック等）の中で呼ぶ（自動再生制限のため）
//   hum.falter();                    // 行動不能・スタック検知時
//   hum.revive();                    // 介入して安全な場所へ移した後
export class ReiHum {
  constructor({ loopUrl, breathUrl, metaUrl, volume = 0.55, ctx = null }) {
    this.loopUrl = loopUrl; this.breathUrl = breathUrl; this.metaUrl = metaUrl;
    this.volume = volume;
    this.ctx = ctx; this.state = 'idle';
    this._src = null; this._startedAt = 0; this._offset = 0; this._restTimer = null; this._switchTimer = null;
    this._resumePhrase = 0; this.onstate = null;
    this._rate = 1;   // 再生速度（寝言の間だけ下げる。AudioBufferSourceNode なので音程も一緒に下がる）
  }

  async load() {
    this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
    this.out = this.ctx.createGain(); this.out.gain.value = this.volume; this.out.connect(this.ctx.destination);
    const get = async (u) => this.ctx.decodeAudioData(await (await fetch(u)).arrayBuffer());
    [this.loop, this.breath, this.meta] = await Promise.all([
      get(this.loopUrl), get(this.breathUrl), fetch(this.metaUrl).then((r) => r.json()),
    ]);
    this._prepareLoop();
  }

  // ファイル先頭の吸気と曲末の無音を外し、残響へ冒頭120msを重ねる。
  // 元のファイル内時刻を保つので、復帰時のフレーズ指定もそのまま使える。
  _prepareLoop() {
    const rate = this.loop.sampleRate, phrases = this.meta.phrases;
    const start = Math.round(phrases[0].start * rate);
    const end = Math.round(phrases[phrases.length - 1].end * rate);
    const overlap = Math.min(Math.round(0.12 * rate), this.loop.length - end);
    for (let channel = 0; channel < this.loop.numberOfChannels; channel++) {
      const samples = this.loop.getChannelData(channel);
      for (let i = 0; i < overlap; i++) {
        const mix = i / (overlap - 1);
        samples[end + i] = samples[end + i] * Math.cos(mix * Math.PI / 2)
          + samples[start + i] * Math.sin(mix * Math.PI / 2);
      }
    }
    this._loopStart = (start + overlap) / rate;
    this._loopEnd = (end + overlap) / rate;
  }

  _set(s) { this.state = s; if (this.onstate) this.onstate(s); }

  start() {
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.state === 'idle' && !this._switchTimer) this._play(this.meta.phrases[0].start, 0.02);
  }

  // 起床・就寝時は今の再生を止め、新しい状態を最初のフレーズから始める。
  restart(rate, beforeStart = null) {
    clearTimeout(this._switchTimer); this._switchTimer = null;
    this._rate = rate;
    if (this.state !== 'humming' || !this._src) {
      if (beforeStart) beforeStart();
      return;
    }
    const src = this._src, g = this._gain, t = this.ctx.currentTime, fade = 0.08;
    g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + fade);
    this._switchTimer = setTimeout(() => {
      this._switchTimer = null;
      if (this._src !== src || this.state !== 'humming') return;
      src.onended = null; try { src.stop(); } catch (_) {}
      this._src = null; this._gain = null; this._set('idle');
      if (beforeStart) beforeStart();
      this._play(this.meta.phrases[0].start, 0.02);
    }, fade * 1000);
  }

  // 今どのフレーズを歌っているか（ファイル内の秒 → フレーズ番号）
  position() {
    if (this.state !== 'humming' || !this._src) return null;
    const position = this._offset + (this.ctx.currentTime - this._startedAt) * this._rate;
    return position < this._loopEnd ? position
      : this._loopStart + (position - this._loopEnd) % (this._loopEnd - this._loopStart);
  }
  _phraseAt(sec) {
    const ps = this.meta.phrases; let i = 0;
    for (let k = 0; k < ps.length; k++) if (ps[k].start <= sec + 0.05) i = k;
    return i;
  }

  _play(offset, fadeIn = 0.25) {
    this._stopSource();
    const t = this.ctx.currentTime;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + fadeIn);
    g.connect(this.out);
    const src = this.ctx.createBufferSource(); src.buffer = this.loop; src.connect(g);
    src.loop = true; src.loopStart = this._loopStart; src.loopEnd = this._loopEnd; src.playbackRate.value = this._rate;
    src.start(t, offset);
    Object.assign(this, { _src: src, _gain: g, _startedAt: t, _offset: offset });
    this._set('humming');
  }

  // 再生速度を変える（1 = 通常）。休み中・無音の間は値だけ覚えて、次に歌い出す時に使う
  setRate(rate, sec = 2) {
    if (this._src && this.state === 'humming') {
      const t = this.ctx.currentTime;
      this._offset += (t - this._startedAt) * this._rate; this._startedAt = t;   // 位置の勘定を今の速度で締める（変化中の sec 秒ぶんは新しい速度で数える近似）
      this._src.playbackRate.cancelScheduledValues(t);
      this._src.playbackRate.setValueAtTime(this._src.playbackRate.value, t);
      this._src.playbackRate.linearRampToValueAtTime(rate, t + sec);
    }
    this._rate = rate;
  }

  _stopSource() {
    clearTimeout(this._restTimer); clearTimeout(this._switchTimer); this._switchTimer = null;
    if (this._src) { this._src.onended = null; try { this._src.stop(); } catch (_) {} this._src = null; this._gain = null; }
  }

  // 行動不能：音程が少し沈みながら、息が抜けるように消える（約1秒）
  falter(duration = 1.0) {
    if (this.state === 'silent' || this.state === 'faltering') return Promise.resolve();
    const pos = this.position();
    this._resumePhrase = pos == null ? 0 : this._phraseAt(pos);
    clearTimeout(this._restTimer); clearTimeout(this._switchTimer); this._switchTimer = null;
    if (!this._src) { this._set('silent'); return Promise.resolve(); }   // 休み中なら即無音
    this._set('faltering');
    const t = this.ctx.currentTime, src = this._src, g = this._gain;
    src.playbackRate.cancelScheduledValues(t);
    src.playbackRate.setValueAtTime(src.playbackRate.value, t);
    src.playbackRate.exponentialRampToValueAtTime(0.82 * this._rate, t + duration);  // 約-3.4半音まで沈む
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.setTargetAtTime(0, t + duration * 0.15, duration / 3.5);
    return new Promise((res) => setTimeout(() => {
      this._stopSource(); this._set('silent'); res();
    }, duration * 1000 + 80));
  }

  // 復帰：小さく息を吸って、止まったフレーズの頭から歌い直す
  revive({ delay = 0.4 } = {}) {
    if (this.state !== 'silent') return;
    const t = this.ctx.currentTime + delay;
    const b = this.ctx.createBufferSource(); b.buffer = this.breath; b.connect(this.out); b.start(t);
    const p = this.meta.phrases[this._resumePhrase] || this.meta.phrases[0];
    const offset = Math.max(0, p.start - 0.06);
    this._set('resting');  // 吸気の間は「生きているが歌っていない」
    this._restTimer = setTimeout(() => this._play(offset, 0.3), (delay + this.breath.duration - 0.05) * 1000);
  }

  stop() { this._stopSource(); this._set('idle'); }
}
