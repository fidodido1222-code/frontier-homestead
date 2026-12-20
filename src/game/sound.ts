class SoundEffects {
  private ctx: AudioContext | null = null;
  muted = false;

  setMuted(m: boolean): void {
    this.muted = m;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainVal = 0.09,
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(40, endFreq),
        now + durationSec
      );
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch {
      // Ignore audio errors when context isn't unlocked yet
    }
  }

  playGatherResource(resourceId: string): void {
    switch (resourceId) {
      case 'wood':
        // Crisp wooden axe chop + knock
        this.tone(220, 95, 0.08, 'triangle', 0.11);
        this.tone(360, 180, 0.045, 'square', 0.04, 0.02);
        break;
      case 'stone':
        // Sharp metallic pickaxe clink
        this.tone(1080, 620, 0.08, 'triangle', 0.09);
        this.tone(1420, 900, 0.05, 'sine', 0.05, 0.03);
        break;
      case 'ore':
        // Crystalline mineral twin chime
        this.tone(1220, 1780, 0.09, 'sine', 0.08);
        this.tone(1620, 2140, 0.09, 'triangle', 0.06, 0.05);
        break;
      case 'wild_berry':
        // Bubbly upward berry pop
        this.tone(620, 980, 0.075, 'sine', 0.09);
        break;
      case 'pasture_grass':
      case 'wheat':
      case 'corn':
      case 'pumpkin':
        // Soft leafy harvest swish
        this.tone(510, 740, 0.07, 'sine', 0.07);
        break;
      case 'egg':
      case 'milk':
      case 'cheese':
      case 'feather':
      case 'raw_hide':
        // Warm ranch chime
        this.tone(760, 1060, 0.09, 'triangle', 0.08);
        break;
      default:
        // Hunt loot & general pickup
        this.tone(460, 690, 0.08, 'sine', 0.08);
        break;
    }
  }

  playPop(): void {
    this.tone(420, 680, 0.08, 'sine', 0.08);
  }

  playCoin(): void {
    this.tone(880, 1320, 0.11, 'triangle', 0.09);
  }

  playBuildTick(): void {
    this.tone(320, 440, 0.06, 'triangle', 0.06);
  }

  playBuildComplete(): void {
    this.tone(523, 784, 0.16, 'triangle', 0.1);
  }

  playHit(): void {
    this.tone(180, 85, 0.09, 'sawtooth', 0.07);
  }

  playPlayerHurt(): void {
    this.tone(155, 68, 0.12, 'sawtooth', 0.1);
  }

  playRespawn(): void {
    this.tone(340, 180, 0.18, 'triangle', 0.1);
    this.tone(220, 120, 0.24, 'sawtooth', 0.08, 0.15);
  }

  playRaidHorn(): void {
    this.tone(220, 146, 0.35, 'sawtooth', 0.1);
  }
}

export const soundFx = new SoundEffects();
