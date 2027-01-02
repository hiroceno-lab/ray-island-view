// acoustics.js — 鼻歌の「響き方」をエリアごとに変える（歌そのものは止めない）
//
// hum.out → level → tone(lowpass) → dry → 出力
//                                 └→ 残響A / 残響B（切替時にクロスフェード）→ 出力
// プリセット: { wet: 残響の量 0〜1, decay: 残響の長さ(秒), lowpass: こもり具合(Hz), dry: 直接音の量 }
export class Acoustics {
  constructor(hum, initialLevel = 1) {
    const ctx = this.ctx = hum.ctx;
    this.hum = hum;
    hum.out.disconnect();
    this.level = ctx.createGain(); this.level.gain.value = initialLevel;
    this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 18000; this.tone.Q.value = 0.3;
    this.dry = ctx.createGain();
    hum.out.connect(this.level); this.level.connect(this.tone); this.tone.connect(this.dry); this.dry.connect(ctx.destination);
    this.slots = [0, 1].map(() => {
      const conv = ctx.createConvolver(), gain = ctx.createGain(); gain.gain.value = 0;
      this.tone.connect(conv); conv.connect(gain); gain.connect(ctx.destination);
      return { conv, gain };
    });
    this._active = 0; this._impulses = new Map();
  }

  _ramp(param, value, sec) {
    const t = this.ctx.currentTime;
    param.cancelScheduledValues(t); param.setValueAtTime(param.value, t);
    param.setTargetAtTime(value, t, Math.max(0.01, sec / 3));
  }

  _impulse(decay) {
    if (!this._impulses.has(decay)) {
      const rate = this.ctx.sampleRate, len = Math.max(1, Math.round(rate * decay));
      const buf = this.ctx.createBuffer(2, len, rate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      this._impulses.set(decay, buf);
    }
    return this._impulses.get(decay);
  }

  // エリアの響きへ切り替える
  set({ wet = 0.1, decay = 1, lowpass = 18000, dry = 1 } = {}, sec = 1.2) {
    const next = this.slots[1 - this._active], prev = this.slots[this._active];
    next.conv.buffer = this._impulse(decay);
    this._ramp(prev.gain.gain, 0, sec); this._ramp(next.gain.gain, wet, sec);
    this._ramp(this.dry.gain, dry, sec); this._ramp(this.tone.frequency, lowpass, sec);
    this._active = 1 - this._active;
  }

  // 鼻歌の状態を切り替える。再生中なら短く止めて、先頭から新しい速度で歌い始める。
  switchHum(rate, level = null) {
    this.hum.restart(rate, () => { if (level !== null) this.setLevel(level, 0); });
  }

  // 声の大きさを設定する（最終出力ゲイン）。
  setLevel(v, sec = 1.5) { this._ramp(this.level.gain, v, sec); }

  // 鼻歌の速度を設定する。スタックからの復帰では現在のフレーズを維持する。
  setRate(v, sec = 1.5) { this.hum.setRate(v, sec); }
}
