import type { WeaponId } from "./weapons";

const MAX_CONCURRENT_VOICES = 24;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private activeVoices = 0;
  public volume = 0.55;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined" || this.muted) return null;
    try {
      if (!this.ctx || this.ctx.state === "closed") {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.noiseBuffer = null;
        this.activeVoices = 0;
      }
      if (this.ctx.state === "suspended") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.noiseBuffer && this.ctx) {
        const length = Math.floor(this.ctx.sampleRate * 1.5);
        const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buffer;
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public preload(): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    try {
      this.ensureContext();
    } catch {
      // Ignore autoplay restriction errors during pre-gesture preload
    }
    return Promise.resolve();
  }

  public unlock() {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
  }

  private playNoiseBurst(
    duration: number,
    filterFreq: number,
    filterType: BiquadFilterType,
    gainPeak: number,
    decayExp = 0.001,
    delay = 0
  ) {
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer || ctx.state !== "running") return;

    try {
      const now = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, gainPeak * this.volume), now);
      gain.gain.exponentialRampToValueAtTime(decayExp, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      this.activeVoices += 1;
      src.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        try {
          src.disconnect();
          filter.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup on closed context
        }
      };

      src.start(now);
      src.stop(now + duration + 0.02);
    } catch {
      // ignore transient audio scheduling errors
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    gainPeak: number,
    delay = 0
  ) {
    if (this.activeVoices >= MAX_CONCURRENT_VOICES) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== "running") return;

    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freqStart, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.001, gainPeak * this.volume), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);

      this.activeVoices += 1;
      osc.onended = () => {
        this.activeVoices = Math.max(0, this.activeVoices - 1);
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // ignore cleanup on closed context
        }
      };

      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // ignore transient audio scheduling errors
    }
  }

  public playGunshot(weaponId: WeaponId, distanceAttenuation = 1) {
    const att = Math.max(0.06, Math.min(1, distanceAttenuation));
    switch (weaponId) {
      case "AssaultRifle_01":
        this.playTone(170, 48, 0.14, "sawtooth", 0.52 * att);
        this.playNoiseBurst(0.18, 1600, "bandpass", 0.65 * att);
        this.playNoiseBurst(0.08, 4200, "highpass", 0.35 * att);
        break;
      case "AssaultRifle_02":
        this.playTone(210, 62, 0.11, "triangle", 0.42 * att);
        this.playNoiseBurst(0.14, 2200, "bandpass", 0.55 * att);
        this.playNoiseBurst(0.06, 4800, "highpass", 0.28 * att);
        break;
      case "AssaultRifle_03":
      case "AssaultRifle2_1":
        this.playTone(200, 60, 0.10, "sawtooth", 0.38 * att);
        this.playNoiseBurst(0.12, 2400, "bandpass", 0.48 * att);
        break;
      case "SMG_1":
      case "SMG_2":
        this.playTone(270, 95, 0.065, "triangle", 0.30 * att);
        this.playNoiseBurst(0.075, 2900, "bandpass", 0.36 * att);
        break;
      case "Sniper_1":
        this.playTone(110, 26, 0.36, "sawtooth", 0.78 * att);
        this.playNoiseBurst(0.40, 900, "lowpass", 0.88 * att);
        this.playNoiseBurst(0.18, 3200, "bandpass", 0.52 * att);
        break;
      case "Shotgun_3":
        this.playTone(120, 32, 0.24, "sawtooth", 0.65 * att);
        this.playNoiseBurst(0.28, 950, "lowpass", 0.80 * att);
        this.playNoiseBurst(0.12, 2600, "bandpass", 0.42 * att);
        break;
      case "Pistol_1":
        this.playTone(150, 40, 0.22, "sawtooth", 0.62 * att);
        this.playNoiseBurst(0.24, 1400, "bandpass", 0.74 * att);
        this.playNoiseBurst(0.10, 3800, "highpass", 0.40 * att);
        break;
      case "ModularPistol":
        this.playTone(245, 80, 0.085, "triangle", 0.34 * att);
        this.playNoiseBurst(0.09, 2800, "bandpass", 0.36 * att);
        break;
      default:
        break;
    }
  }

  public playGrenadePin() {
    this.playTone(1250, 1650, 0.045, "sine", 0.16);
    this.playNoiseBurst(0.05, 3800, "highpass", 0.14, 0.001, 0.04);
  }

  public playReload() {
    this.playNoiseBurst(0.04, 3000, "bandpass", 0.2, 0.001, 0);
    this.playTone(520, 400, 0.05, "square", 0.09, 0.05);
    this.playNoiseBurst(0.05, 2200, "bandpass", 0.22, 0.001, 0.55);
    this.playTone(680, 900, 0.05, "triangle", 0.11, 0.6);
  }

  public playFootstep() {
    const pitch = 95 + Math.random() * 25;
    this.playTone(pitch, 45, 0.06, "sine", 0.14);
    this.playNoiseBurst(0.05, 550, "lowpass", 0.12);
  }

  public playHitmarker(headshot: boolean) {
    if (headshot) {
      this.playTone(1750, 1100, 0.09, "triangle", 0.40);
      this.playTone(2600, 1900, 0.07, "sine", 0.28);
    } else {
      this.playTone(900, 520, 0.05, "triangle", 0.20);
    }
  }

  public playC4PlantBeep() {
    this.playTone(1350, 1350, 0.06, "square", 0.16);
  }

  public playC4CountdownBeep(urgent = false) {
    this.playTone(urgent ? 2250 : 1850, urgent ? 2250 : 1850, 0.075, "sine", urgent ? 0.32 : 0.22);
  }

  public playDefuseStart() {
    this.playTone(640, 880, 0.09, "sine", 0.2);
  }

  public playDefuseComplete() {
    this.playTone(660, 660, 0.1, "triangle", 0.22, 0);
    this.playTone(880, 880, 0.14, "triangle", 0.24, 0.11);
  }

  public playExplosion() {
    this.playTone(95, 22, 0.9, "sawtooth", 0.85);
    this.playNoiseBurst(1.1, 450, "lowpass", 0.95);
    this.playNoiseBurst(0.65, 1600, "bandpass", 0.60);
  }

  public playGrenadeBounce() {
    this.playTone(420, 260, 0.04, "triangle", 0.16);
  }

  public playMolotovShatter() {
    this.playNoiseBurst(0.18, 4800, "highpass", 0.45);
    this.playTone(220, 90, 0.25, "sawtooth", 0.30);
    this.playNoiseBurst(0.8, 900, "bandpass", 0.30, 0.001, 0.1);
  }

  public playBuyClick(success = true) {
    if (success) {
      this.playTone(740, 980, 0.06, "triangle", 0.18);
    } else {
      this.playTone(220, 160, 0.12, "sawtooth", 0.2);
    }
  }

  public playRoundEnd(won: boolean) {
    if (won) {
      this.playTone(440, 440, 0.14, "triangle", 0.22, 0);
      this.playTone(554, 554, 0.14, "triangle", 0.22, 0.14);
      this.playTone(659, 659, 0.28, "triangle", 0.25, 0.28);
    } else {
      this.playTone(392, 370, 0.18, "sawtooth", 0.18, 0);
      this.playTone(311, 293, 0.32, "sawtooth", 0.18, 0.2);
    }
  }
}

export const soundEngine = new SoundEngine();
