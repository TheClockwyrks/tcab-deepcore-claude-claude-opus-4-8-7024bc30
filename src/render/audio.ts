import { assets } from "./assets";

interface LoopVoice {
  src: AudioBufferSourceNode | null;
  gain: GainNode;
  target: number;
  playing: boolean;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicGain!: GainNode;
  buffers: Record<string, AudioBuffer> = {};
  loops: Record<string, LoopVoice> = {};
  muted = false;
  private started = false;
  private decoded = false;

  async ensureStarted() {
    if (this.started) {
      if (this.ctx && this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    this.started = true;
    try {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.5;
      this.musicGain.connect(this.master);
      await this.decodeAll();
    } catch (e) {
      this.ctx = null;
    }
  }

  private async decodeAll() {
    if (!this.ctx || this.decoded) return;
    this.decoded = true;
    const keys = Object.keys(assets.audioUrls);
    await Promise.all(
      keys.map(async (key) => {
        try {
          const resp = await fetch(assets.audioUrls[key]);
          const arr = await resp.arrayBuffer();
          const buf = await this.ctx!.decodeAudioData(arr);
          this.buffers[key] = buf;
        } catch {
          /* ignore */
        }
      })
    );
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }

  play(name: string, opts: { gain?: number; rate?: number } = {}) {
    const key = "audio/" + name;
    if (!this.ctx || !this.buffers[key]) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.playbackRate.value = opts.rate ?? 1;
    const g = this.ctx.createGain();
    g.gain.value = opts.gain ?? 1;
    src.connect(g);
    g.connect(this.master);
    src.start();
  }

  private ensureLoop(name: string): LoopVoice | null {
    if (!this.ctx) return null;
    if (this.loops[name]) return this.loops[name];
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.master);
    const v: LoopVoice = { src: null, gain, target: 0, playing: false };
    this.loops[name] = v;
    return v;
  }

  setLoop(name: string, on: boolean, gain = 0.6) {
    const key = "audio/" + name;
    if (!this.ctx || !this.buffers[key]) return;
    const v = this.ensureLoop(name);
    if (!v) return;
    v.target = on ? gain : 0;
    if (on && !v.playing) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[key];
      src.loop = true;
      src.connect(v.gain);
      src.start();
      v.src = src;
      v.playing = true;
    } else if (!on && v.playing) {
      // fade then stop
      const src = v.src;
      v.playing = false;
      setTimeout(() => {
        try {
          src && src.stop();
        } catch {}
      }, 120);
      v.src = null;
    }
    // smooth gain
    const now = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(now);
    v.gain.gain.setTargetAtTime(v.target, now, 0.03);
  }

  musicPlaying = false;
  startMusic() {
    const key = "audio/music";
    if (!this.ctx || !this.buffers[key] || this.musicPlaying) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.loop = true;
    src.connect(this.musicGain);
    src.start();
    this.musicPlaying = true;
  }
}

export const audio = new AudioEngine();
