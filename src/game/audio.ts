/**
 * Zero-dependency procedural Web Audio API sound engine for Sân Cỏ 3D.
 * Synthesizes kicks, net swish, crossbar clank, crowd roar, whistle, footsteps, and call-for-pass cue.
 */
export class SoccerAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private crowdGain: GainNode | null = null;
  private crowdSource: AudioBufferSourceNode | null = null;
  private muted = false;
  private started = false;

  public unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    try {
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
      this.started = true;
    } catch {
      this.ctx = null;
    }
  }

  private canPlay(): boolean {
    return !this.muted && this.started && !!this.ctx && this.ctx.state === 'running';
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(muted ? 0 : 0.04, this.ctx.currentTime, 0.15);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setAmbientActive(active: boolean): void {
    if (!this.ctx || !this.noiseBuffer) return;
    if (active && !this.crowdSource) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 460;
      filter.Q.value = 0.7;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();

      this.crowdSource = src;
      this.crowdGain = gain;
    }
    if (this.crowdGain) {
      this.crowdGain.gain.setTargetAtTime(active && !this.muted ? 0.042 : 0, this.ctx.currentTime, 0.25);
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 2.5;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.8;
    }
    this.noiseBuffer = buffer;
  }

  public playKick(intensity = 0.6): void {
    if (!this.canPlay() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.45, 0.14 + intensity * 0.26);

    // Low leather thump
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 120 + intensity * 35 + (Math.random() - 0.5) * 14;
    osc.frequency.setValueAtTime(baseFreq, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + 0.11);
    oscGain.gain.setValueAtTime(vol, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);

    // Boot snap transient
    if (this.noiseBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1400 + intensity * 800;
      filter.Q.value = 1.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.55, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(filter);
      filter.connect(ng);
      ng.connect(this.ctx.destination);
      src.start(t);
      src.stop(t + 0.07);
    }
  }

  public playFootstep(sprint = false): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = sprint ? 620 : 380;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprint ? 0.07 : 0.038, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random() * 1.5, 0.07);
  }

  public playTackle(): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, t);
    filter.frequency.exponentialRampToValueAtTime(280, t + 0.24);
    filter.Q.value = 0.8;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(t, Math.random(), 0.28);
  }

  public playPostClank(): void {
    if (!this.canPlay() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc2.type = 'square';
    osc.frequency.setValueAtTime(340, t);
    osc2.frequency.setValueAtTime(790, t);
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    osc.connect(g);
    osc2.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.34);
    osc2.stop(t + 0.34);
  }

  public playWhistle(kind: 'kickoff' | 'goal' | 'fulltime' = 'kickoff'): void {
    if (!this.canPlay() || !this.ctx) return;
    const t = this.ctx.currentTime;
    const blasts = kind === 'fulltime' ? [0, 0.26, 0.56] : [0];
    const dur = kind === 'fulltime' ? 0.18 : 0.34;
    for (const offset of blasts) {
      const st = t + offset;
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const g = this.ctx.createGain();

      o1.type = 'sine';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(2820, st);
      o2.frequency.setValueAtTime(2970, st);
      lfo.frequency.value = 34;
      lfoGain.gain.value = 55;
      lfo.connect(lfoGain);
      lfoGain.connect(o1.frequency);

      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.11, st + 0.025);
      g.gain.setValueAtTime(0.1, st + dur - 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, st + dur);

      o1.connect(g);
      o2.connect(g);
      g.connect(this.ctx.destination);
      o1.start(st);
      o2.start(st);
      lfo.start(st);
      o1.stop(st + dur + 0.02);
      o2.stop(st + dur + 0.02);
      lfo.stop(st + dur + 0.02);
    }
  }

  public playGoalRoar(): void {
    if (!this.canPlay() || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Net swish
    const swish = this.ctx.createBufferSource();
    swish.buffer = this.noiseBuffer;
    const swf = this.ctx.createBiquadFilter();
    swf.type = 'highpass';
    swf.frequency.value = 900;
    const swg = this.ctx.createGain();
    swg.gain.setValueAtTime(0.22, t);
    swg.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    swish.connect(swf);
    swf.connect(swg);
    swg.connect(this.ctx.destination);
    swish.start(t);
    swish.stop(t + 0.26);

    // Crowd roar swell
    const roar = this.ctx.createBufferSource();
    roar.buffer = this.noiseBuffer;
    roar.loop = true;
    const rf = this.ctx.createBiquadFilter();
    rf.type = 'bandpass';
    rf.frequency.setValueAtTime(520, t);
    rf.frequency.linearRampToValueAtTime(860, t + 0.6);
    rf.frequency.linearRampToValueAtTime(480, t + 2.8);
    rf.Q.value = 0.55;
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.01, t);
    rg.gain.linearRampToValueAtTime(0.32, t + 0.28);
    rg.gain.setValueAtTime(0.28, t + 1.4);
    rg.gain.exponentialRampToValueAtTime(0.001, t + 3.0);
    roar.connect(rf);
    rf.connect(rg);
    rg.connect(this.ctx.destination);
    roar.start(t);
    roar.stop(t + 3.05);
  }

  public playCallPass(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(560, t);
    osc.frequency.exponentialRampToValueAtTime(880, t + 0.09);
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public playSave(): void {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.12);
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  public dispose(): void {
    if (this.crowdSource) {
      try {
        this.crowdSource.stop();
      } catch {
        // ignore
      }
      this.crowdSource = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
