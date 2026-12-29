import type { BiomeType } from '../sim/types';

const MUTE_STORAGE_KEY = 'orbita_audio_muted_v1';

// D Major Pentatonic spanning 2.5 octaves (warm, cozy storybook voicing)
const PENTATONIC_HZ = [
  293.66, // D4
  329.63, // E4
  369.99, // F#4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  739.99, // F#5
  880.0,  // A5
  987.77, // B5
  1174.66, // D6
];

// Era-reactive chord voicings in D major pentatonic / Lydian-warmth
const ERA_CHORDS: readonly (readonly number[])[] = [
  [293.66, 440.0], // Era I: Open D5
  [293.66, 369.99, 440.0], // Era II: Warm D major
  [246.94, 369.99, 440.0, 587.33], // Era III: Bm7 / D6
  [196.0, 293.66, 369.99, 440.0, 587.33], // Era IV: Gmaj9
  [220.0, 329.63, 440.0, 587.33, 739.99, 880.0], // Era V: Lush A11 -> Dmaj9 bloom
];

export interface AmbienceParams {
  /** 0 = bright day, 1 = deep night */
  nightFactor: number;
  /** 0..1 fraction of planet covered by ocean */
  oceanRatio: number;
  /** 0..100 planetary harmony */
  harmony: number;
  /** Whether rain is currently active */
  isRaining: boolean;
  /** Current Era 1..5 */
  era?: number;
  /** Current Flow multiplier 1..5 */
  flowMultiplier?: number;
}

export class Soundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private delayInput: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private surfGain: GainNode | null = null;
  private surfFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private padGain: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private shimmerGain: GainNode | null = null;
  private upperShimmerGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted: boolean;
  private unlocked = false;
  private ambienceStarted = false;
  private currentEra = 1;
  private chordStep = 0;
  private lastAmbientPulseTime = 0;

  constructor() {
    this.muted = this.loadMutePref();
  }

  private loadMutePref(): boolean {
    try {
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }

  private saveMutePref(): void {
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, this.muted ? '1' : '0');
    } catch {
      // Ignore storage errors in private browsing
    }
  }

  private vibrate(pattern: number | number[]): void {
    if (this.muted) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // Ignore unsupported environments
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.saveMutePref();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.04);
    }
  }

  public toggleMute(): boolean {
    this.unlock();
    this.setMuted(!this.muted);
    if (!this.muted) {
      this.playUiClick(1.15);
    }
    return this.muted;
  }

  /**
   * Must be called inside a user gesture (pointerdown/touchstart/click) to unlock iOS Web Audio.
   */
  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      this.setupGraph(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Will retry on next user gesture
      });
    }

    if (!this.unlocked && this.ctx) {
      // iOS Safari hardware unlock via 1-sample silent buffer
      try {
        const silent = this.ctx.createBuffer(1, 1, 22050);
        const src = this.ctx.createBufferSource();
        src.buffer = silent;
        src.connect(this.ctx.destination);
        src.start(0);
        this.unlocked = true;
      } catch {
        // Ignore
      }
    }

    if (!this.ambienceStarted && this.ctx) {
      this.startAmbience(this.ctx);
    }
  }

  private setupGraph(ctx: AudioContext): void {
    // Master output with gentle limiter/compressor so chords never clip on mobile speakers
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;

    const masterGain = ctx.createGain();
    masterGain.gain.value = this.muted ? 0 : 0.72;
    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Dry SFX bus
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(masterGain);

    // Warm storybook echo/reverb send (filtered stereo-feel feedback delay)
    const delayInput = ctx.createGain();
    delayInput.gain.value = 0.28;

    const delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = 0.27;

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 2400;

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.36;

    delayInput.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(masterGain);

    // Ambient bus
    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.36;
    ambientGain.connect(masterGain);

    this.masterGain = masterGain;
    this.sfxBus = sfxBus;
    this.delayInput = delayInput;
    this.ambientGain = ambientGain;
    this.noiseBuffer = this.createPinkNoiseBuffer(ctx, 4.0);
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Paul Kellet's refined pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  private startAmbience(ctx: AudioContext): void {
    if (!this.ambientGain || !this.noiseBuffer) return;
    this.ambienceStarted = true;

    // 1. Ocean surf hush (pink noise -> slow-modulated lowpass)
    const surfSource = ctx.createBufferSource();
    surfSource.buffer = this.noiseBuffer;
    surfSource.loop = true;

    const surfFilter = ctx.createBiquadFilter();
    surfFilter.type = 'lowpass';
    surfFilter.frequency.value = 340;
    surfFilter.Q.value = 0.6;

    const surfGain = ctx.createGain();
    surfGain.gain.value = 0.16;

    const surfLfo = ctx.createOscillator();
    surfLfo.type = 'sine';
    surfLfo.frequency.value = 0.11;
    const surfLfoDepth = ctx.createGain();
    surfLfoDepth.gain.value = 120;
    surfLfo.connect(surfLfoDepth);
    surfLfoDepth.connect(surfFilter.frequency);

    surfSource.connect(surfFilter);
    surfFilter.connect(surfGain);
    surfGain.connect(this.ambientGain);
    surfSource.start();
    surfLfo.start();

    // 2. Soft rain layer (bandpass noise, starts silent)
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = this.noiseBuffer;
    rainSource.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1850;
    rainFilter.Q.value = 0.7;

    const rainGain = ctx.createGain();
    rainGain.gain.value = 0.0001;

    rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.ambientGain);
    rainSource.start();

    // 3. Warm harmonic drone pad (D3 + A3)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 520;
    padFilter.Q.value = 0.5;

    const padGain = ctx.createGain();
    padGain.gain.value = 0.09;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.value = 146.83; // D3

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 220.0; // A3
    osc2.detune.value = 4;

    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.35;

    const padLfo = ctx.createOscillator();
    padLfo.type = 'sine';
    padLfo.frequency.value = 0.07;
    const padLfoDepth = ctx.createGain();
    padLfoDepth.gain.value = 95;
    padLfo.connect(padLfoDepth);
    padLfoDepth.connect(padFilter.frequency);

    osc1.connect(padFilter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(this.ambientGain);

    // 4. High celestial shimmer (F#4, fades in with Harmony / Era II+)
    const shimmerOsc = ctx.createOscillator();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.value = 369.99; // F#4
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.0001;
    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(this.ambientGain);

    // 5. Upper harmonic halo (A4, blooms in Era IV-V)
    const upperOsc = ctx.createOscillator();
    upperOsc.type = 'sine';
    upperOsc.frequency.value = 440.0; // A4
    const upperShimmerGain = ctx.createGain();
    upperShimmerGain.gain.value = 0.0001;
    upperOsc.connect(upperShimmerGain);
    upperShimmerGain.connect(this.ambientGain);

    osc1.start();
    osc2.start();
    padLfo.start();
    shimmerOsc.start();
    upperOsc.start();

    this.surfGain = surfGain;
    this.surfFilter = surfFilter;
    this.rainGain = rainGain;
    this.padGain = padGain;
    this.padFilter = padFilter;
    this.shimmerGain = shimmerGain;
    this.upperShimmerGain = upperShimmerGain;
  }

  public updateAmbience(params: AmbienceParams): void {
    if (!this.ctx || !this.ambienceStarted) return;
    const now = this.ctx.currentTime;
    const night = Math.max(0, Math.min(1, params.nightFactor));
    const ocean = Math.max(0, Math.min(1, params.oceanRatio));
    const harmony = Math.max(0, Math.min(1, params.harmony / 100));
    const era = Math.max(1, Math.min(5, Math.round(params.era ?? 1)));
    this.currentEra = era;

    if (this.surfGain && this.surfFilter) {
      const targetSurf = 0.11 + ocean * 0.24;
      this.surfGain.gain.setTargetAtTime(targetSurf, now, 0.8);
      this.surfFilter.frequency.setTargetAtTime(300 + ocean * 180 - night * 70, now, 0.8);
    }

    if (this.padGain && this.padFilter) {
      this.padGain.gain.setTargetAtTime(0.07 + night * 0.05 + harmony * 0.03 + (era - 1) * 0.008, now, 1.0);
      this.padFilter.frequency.setTargetAtTime(520 - night * 160 + harmony * 180 + (era - 1) * 45, now, 1.0);
    }

    if (this.shimmerGain) {
      const shimmerTarget = harmony > 0.25 || era >= 2 ? Math.max(0.015, (harmony - 0.2) * 0.055) : 0.0001;
      this.shimmerGain.gain.setTargetAtTime(shimmerTarget, now, 1.2);
    }

    if (this.upperShimmerGain) {
      const upperTarget = era >= 4 ? 0.02 + (era - 4) * 0.014 : 0.0001;
      this.upperShimmerGain.gain.setTargetAtTime(upperTarget, now, 1.4);
    }

    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(params.isRaining ? 0.14 : 0.0001, now, 0.9);
    }

    // Era-reactive gentle generative pentatonic chord progression pulse
    if (!this.muted && this.ctx.state === 'running') {
      const interval = Math.max(4.5, 8.2 - era * 0.65);
      if (now - this.lastAmbientPulseTime >= interval) {
        this.lastAmbientPulseTime = now;
        this.playEraAmbientChord(this.ctx, era, now);
      }
    }
  }

  private playEraAmbientChord(ctx: AudioContext, era: number, startTime: number): void {
    const chordIdx = Math.min(ERA_CHORDS.length - 1, (era - 1 + (this.chordStep % 2)) % ERA_CHORDS.length);
    const voicing = ERA_CHORDS[chordIdx];
    this.chordStep++;

    // Era I plays 1-2 gentle notes; Era IV-V blooms into warm arpeggiated harp chords
    const maxNotes = Math.min(voicing.length, era === 1 ? 1 : era === 2 ? 2 : era === 3 ? 3 : 4);
    for (let i = 0; i < maxNotes; i++) {
      const freq = voicing[(i + this.chordStep) % voicing.length];
      this.playPluck(ctx, freq, startTime + i * 0.22, 1.35, 0.042, 0.72);
    }
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  /**
   * Synthesizes a warm kalimba/marimba pluck at the given frequency.
   */
  private playPluck(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration = 0.55,
    volume = 0.24,
    wetSend = 0.45
  ): void {
    if (!this.sfxBus || !this.delayInput) return;

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, startTime);
    voiceGain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    voiceGain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    const fund = ctx.createOscillator();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(freq, startTime);

    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.99, startTime);
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.22, startTime);
    overtoneGain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.min(0.11, duration * 0.3));

    fund.connect(voiceGain);
    overtone.connect(overtoneGain);
    overtoneGain.connect(voiceGain);

    voiceGain.connect(this.sfxBus);

    if (wetSend > 0) {
      const send = ctx.createGain();
      send.gain.value = wetSend;
      voiceGain.connect(send);
      send.connect(this.delayInput);
    }

    fund.start(startTime);
    overtone.start(startTime);
    fund.stop(startTime + duration + 0.04);
    overtone.stop(startTime + duration + 0.04);
  }

  private playCrystalChime(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration = 1.15,
    volume = 0.16
  ): void {
    if (!this.sfxBus || !this.delayInput) return;

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, startTime);
    voiceGain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    voiceGain.gain.exponentialRampToValueAtTime(0.0006, startTime + duration);

    const oscA = ctx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(freq, startTime);

    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(freq * 2.5, startTime);
    const gainB = ctx.createGain();
    gainB.gain.setValueAtTime(0.28, startTime);
    gainB.gain.exponentialRampToValueAtTime(0.001, startTime + duration * 0.55);

    oscA.connect(voiceGain);
    oscB.connect(gainB);
    gainB.connect(voiceGain);
    voiceGain.connect(this.sfxBus);

    const send = ctx.createGain();
    send.gain.value = 0.78;
    voiceGain.connect(send);
    send.connect(this.delayInput);

    oscA.start(startTime);
    oscB.start(startTime);
    oscA.stop(startTime + duration + 0.05);
    oscB.stop(startTime + duration + 0.05);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    frequency: number,
    q: number,
    volume: number
  ): void {
    if (!this.sfxBus || !this.noiseBuffer) return;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const offset = Math.random() * Math.max(0.1, this.noiseBuffer.duration - duration - 0.1);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(frequency, startTime);
    filter.Q.value = q;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxBus);

    src.start(startTime, offset, duration + 0.02);
  }

  private getBiomeOffset(biome: string): number {
    switch (biome) {
      case 'ocean':
        return 0;
      case 'desert':
        return 1;
      case 'meadow':
        return 2;
      case 'forest':
        return 3;
      case 'village':
        return 4;
      case 'windmill':
        return 5;
      case 'mountain':
        return 3;
      case 'observatory':
        return 6;
      case 'volcano':
        return 1;
      case 'sanctuary':
        return 7;
      default:
        return 2;
    }
  }

  /**
   * Tactile tile placement sound: pentatonic kalimba pluck + Flow-scaled pitch shimmer + biome foley.
   */
  public playPlacement(
    biome: BiomeType,
    combo = 0,
    elevation = 0.5,
    isPentagon = false,
    flowMultiplier = 1.0
  ): void {
    this.vibrate(isPentagon ? [12, 18, 16] : 10);

    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const elevStep = elevation > 0.72 ? 2 : elevation > 0.35 ? 1 : 0;
    const flowStep = flowMultiplier >= 5 ? 4 : flowMultiplier >= 3 ? 3 : flowMultiplier >= 2 ? 2 : flowMultiplier >= 1.5 ? 1 : 0;
    const eraLift = this.currentEra >= 4 ? 1 : 0;
    const noteIndex = Math.min(
      PENTATONIC_HZ.length - 1,
      Math.max(0, (this.getBiomeOffset(biome) + Math.min(combo, 4) + elevStep + flowStep + eraLift) % PENTATONIC_HZ.length)
    );
    const freq = PENTATONIC_HZ[noteIndex];

    // Primary kalimba/marimba pluck
    this.playPluck(ctx, freq, now, 0.52, 0.24, 0.48);

    // Flow-scaled harmonic shimmer
    if (flowMultiplier >= 1.5) {
      const shimmerRatio = flowMultiplier >= 3.0 ? 2.0 : 1.5;
      const shimmerVol = Math.min(0.18, 0.08 + (flowMultiplier - 1) * 0.025);
      this.playPluck(ctx, freq * shimmerRatio, now + 0.038, 0.68, shimmerVol, 0.65);
    }
    if (flowMultiplier >= 3.0) {
      this.playCrystalChime(ctx, Math.min(1760, freq * 2), now + 0.08, 0.75, 0.09);
    }

    // Pentagon Ley Node adds a luminous fifth harmonic sparkle
    if (isPentagon) {
      this.playCrystalChime(ctx, freq * 1.5, now + 0.045, 0.85, 0.16);
    }

    // Biome-specific procedural foley
    switch (biome as string) {
      case 'ocean': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(540, now + 0.09);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.16, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(gain);
        if (this.sfxBus) gain.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.14);
        this.playNoiseBurst(ctx, now + 0.01, 0.16, 'bandpass', 950, 1.2, 0.12);
        break;
      }
      case 'mountain': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(145, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
        gain.gain.setValueAtTime(0.26, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
        osc.connect(gain);
        if (this.sfxBus) gain.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.19);
        this.playNoiseBurst(ctx, now, 0.08, 'lowpass', 720, 0.9, 0.18);
        break;
      }
      case 'village': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(310, now);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.connect(gain);
        if (this.sfxBus) gain.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.08);
        this.playPluck(ctx, freq * 1.25, now + 0.03, 0.32, 0.1, 0.3);
        break;
      }
      case 'forest': {
        this.playNoiseBurst(ctx, now, 0.18, 'bandpass', 1500, 1.4, 0.11);
        break;
      }
      case 'meadow': {
        this.playNoiseBurst(ctx, now, 0.14, 'highpass', 2200, 0.8, 0.07);
        break;
      }
      case 'desert': {
        this.playNoiseBurst(ctx, now, 0.22, 'bandpass', 2900, 1.6, 0.1);
        break;
      }
      case 'windmill': {
        this.playNoiseBurst(ctx, now, 0.26, 'bandpass', 720, 1.1, 0.12);
        break;
      }
      case 'observatory': {
        this.playPluck(ctx, freq * 2, now + 0.03, 0.85, 0.15, 0.72);
        break;
      }
      case 'volcano': {
        // Deep geothermal low rumble + ember crackle
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(92, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.36);

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(210, now);
        lp.frequency.exponentialRampToValueAtTime(95, now + 0.36);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.26, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

        osc.connect(lp);
        lp.connect(gain);
        if (this.sfxBus) gain.connect(this.sfxBus);
        osc.start(now);
        osc.stop(now + 0.45);
        this.playNoiseBurst(ctx, now + 0.02, 0.26, 'lowpass', 420, 1.1, 0.2);
        this.playNoiseBurst(ctx, now + 0.06, 0.16, 'highpass', 3400, 1.0, 0.06);
        break;
      }
      case 'sanctuary': {
        // Mystical crystal chime triad
        this.playCrystalChime(ctx, 880.0, now + 0.02, 1.1, 0.15);
        this.playCrystalChime(ctx, 1174.66, now + 0.08, 1.25, 0.12);
        break;
      }
    }
  }

  public playPreview(isPentagon = false): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playPluck(ctx, isPentagon ? 659.25 : 493.88, now, 0.16, 0.09, 0.2);
  }

  public playInspect(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playCrystalChime(ctx, 739.99, now, 0.28, 0.08);
  }

  public playEvolution(): void {
    this.vibrate([16, 24, 22]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Ascending sunlit triad (D5 -> F#5 -> A5 -> D6)
    const notes = [587.33, 739.99, 880.0, 1174.66];
    notes.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.06, 0.72, 0.16, 0.64);
    });
  }

  public playRaincaller(): void {
    this.vibrate([22, 30, 18, 24, 30]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Distant warm thunder roll
    const thunderOsc = ctx.createOscillator();
    const thunderGain = ctx.createGain();
    thunderOsc.type = 'triangle';
    thunderOsc.frequency.setValueAtTime(76, now);
    thunderOsc.frequency.exponentialRampToValueAtTime(34, now + 0.75);
    thunderGain.gain.setValueAtTime(0.001, now);
    thunderGain.gain.linearRampToValueAtTime(0.24, now + 0.08);
    thunderGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    thunderOsc.connect(thunderGain);
    if (this.sfxBus) thunderGain.connect(this.sfxBus);
    thunderOsc.start(now);
    thunderOsc.stop(now + 0.9);

    // Rushing rain wash
    this.playNoiseBurst(ctx, now + 0.03, 0.95, 'lowpass', 380, 0.7, 0.22);
    this.playNoiseBurst(ctx, now + 0.12, 1.35, 'bandpass', 1950, 0.8, 0.18);

    // Sparkling raindrop plucks
    const drops = [739.99, 880.0, 1174.66, 987.77, 1318.51];
    drops.forEach((hz, i) => {
      this.playCrystalChime(ctx, hz, now + 0.18 + i * 0.09, 0.55, 0.09);
    });
  }

  public playEraUp(era = 2): void {
    this.vibrate([20, 25, 20, 25, 35]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const lift = era >= 4 ? 1.122 : 1.0;
    const fanfare = [293.66, 440.0, 587.33, 739.99, 880.0, 1174.66];
    fanfare.forEach((hz, i) => {
      this.playPluck(ctx, hz * lift, now + i * 0.075, 1.25, 0.17, 0.78);
    });
    this.playCrystalChime(ctx, 1174.66 * lift, now + 0.35, 1.6, 0.14);
  }

  public playBlessingDraft(): void {
    this.vibrate([14, 18, 20]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chime = [587.33, 880.0, 1174.66];
    chime.forEach((hz, i) => {
      this.playCrystalChime(ctx, hz, now + i * 0.07, 1.1, 0.13);
    });
  }

  public playWishComplete(): void {
    this.vibrate([14, 20, 18]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const arp = [440.0, 587.33, 739.99, 880.0, 1174.66];
    arp.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.075, 0.9, 0.19, 0.7);
    });
  }

  public playWonderUnlocked(): void {
    this.vibrate([18, 22, 26]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [293.66, 440.0, 587.33, 659.25, 739.99, 1174.66];
    chord.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.085, 1.35, 0.15, 0.78);
    });
  }

  public playPlanetComplete(): void {
    this.vibrate([25, 30, 25, 30, 45]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const phrase = [440.0, 493.88, 587.33, 739.99, 880.0, 1174.66];
    phrase.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.11, 1.5, 0.18, 0.8);
    });
  }

  public playUndo(): void {
    this.vibrate(8);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playPluck(ctx, 440.0, now, 0.18, 0.11, 0.25);
    this.playPluck(ctx, 329.63, now + 0.06, 0.24, 0.1, 0.25);
  }

  public playUiClick(pitchScale = 1): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playPluck(ctx, 520 * pitchScale, now, 0.09, 0.07, 0.12);
  }

  public playPerfectRing(): void {
    this.vibrate([12, 16, 22]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
    notes.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.055, 0.78, 0.16, 0.65);
    });
    this.playCrystalChime(ctx, 1174.66, now + 0.18, 1.15, 0.14);
  }

  public playNetworkFormed(kind: 'trade' | 'ley'): void {
    this.vibrate(kind === 'ley' ? [16, 20, 28] : [14, 18, 22]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'trade') {
      // Maritime golden trade-lane chord + gentle surf breeze
      const notes = [293.66, 440.0, 587.33, 659.25, 880.0];
      notes.forEach((hz, i) => {
        this.playPluck(ctx, hz, now + i * 0.07, 1.05, 0.17, 0.68);
      });
      this.playNoiseBurst(ctx, now + 0.04, 0.42, 'bandpass', 780, 0.9, 0.08);
    } else {
      // Luminous violet Ley Line starlight constellation
      const chimes = [739.99, 880.0, 1108.73, 1318.51, 1479.98];
      chimes.forEach((hz, i) => {
        this.playCrystalChime(ctx, hz, now + i * 0.065, 1.35, 0.13);
      });
      this.playPluck(ctx, 293.66, now, 1.2, 0.14, 0.72);
    }
  }

  public playStarfallHarvest(): void {
    this.vibrate([14, 18, 26]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Comet shimmer cascade + radiant harvest chord
    this.playCrystalChime(ctx, 1760.0, now, 0.65, 0.11);
    this.playCrystalChime(ctx, 1479.98, now + 0.05, 0.75, 0.12);
    this.playCrystalChime(ctx, 1174.66, now + 0.1, 0.95, 0.14);
    const chord = [587.33, 880.0, 1174.66];
    chord.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + 0.14 + i * 0.05, 0.95, 0.16, 0.72);
    });
  }

  public playPackDraft(): void {
    this.vibrate([10, 16, 14]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Soft card shuffle rustle + warm deal notes
    this.playNoiseBurst(ctx, now, 0.12, 'bandpass', 1900, 1.4, 0.08);
    this.playNoiseBurst(ctx, now + 0.08, 0.1, 'bandpass', 2200, 1.4, 0.07);
    const notes = [440.0, 587.33, 739.99];
    notes.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + 0.04 + i * 0.06, 0.55, 0.15, 0.5);
    });
  }

  public playFluxReroll(): void {
    this.vibrate([10, 14]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, now, 0.18, 'bandpass', 1400, 1.1, 0.09);
    const notes = [880.0, 739.99, 587.33, 880.0];
    notes.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.045, 0.36, 0.12, 0.42);
    });
  }

  public playAwakenSurge(): void {
    this.vibrate([18, 24, 30]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Warm golden sunburst bloom
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(146.83, now);
    osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.35);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc.connect(gain);
    if (this.sfxBus) gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.6);

    const chord = [440.0, 587.33, 739.99, 987.77, 1174.66];
    chord.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + 0.03 + i * 0.05, 1.1, 0.16, 0.72);
    });
    this.playCrystalChime(ctx, 1479.98, now + 0.2, 1.25, 0.14);
  }

  public playTensionTick(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Subtle muted wooden tension tap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(155, now + 0.09);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    if (this.sfxBus) gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playTrialVictory(): void {
    this.vibrate([20, 25, 20, 25, 45]);
    const ctx = this.getReadyContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const fanfare = [293.66, 369.99, 440.0, 587.33, 659.25, 739.99, 880.0, 1174.66];
    fanfare.forEach((hz, i) => {
      this.playPluck(ctx, hz, now + i * 0.075, 1.35, 0.18, 0.78);
    });
    this.playCrystalChime(ctx, 1174.66, now + 0.45, 1.7, 0.16);
    this.playCrystalChime(ctx, 1479.98, now + 0.58, 1.8, 0.14);
  }
}
