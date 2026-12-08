// Tiny synthesised sound effects, made with the Web Audio API only — no
// audio files, no network. Everything is silent until the player first
// interacts, because browsers block audio before a gesture.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      try {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioContext();
      } catch {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, duration, type, gainValue, slideTo) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  _noise(duration, gainValue, filterFreq) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const length = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter).connect(gain).connect(this.ctx.destination);
    source.start(now);
  }

  kick() {
    this._tone(140, 0.09, 'sine', 0.5, 60);
    this._noise(0.05, 0.25, 900);
  }

  pass() {
    this._tone(220, 0.07, 'triangle', 0.3, 160);
  }

  whistle(long = false) {
    const blows = long ? [0, 0.22, 0.44] : [0];
    for (const offset of blows) {
      setTimeout(() => this._tone(2350, 0.18, 'square', 0.12, 2100), offset * 1000);
    }
  }

  // A rising crowd roar when the ball crosses the line.
  goalCheer() {
    this._noise(1.6, 0.5, 700);
    this._tone(523, 0.5, 'triangle', 0.15, 784);
    this._tone(659, 0.5, 'triangle', 0.12, 880);
  }

  bounce() {
    this._tone(90, 0.05, 'sine', 0.2, 50);
  }
}
