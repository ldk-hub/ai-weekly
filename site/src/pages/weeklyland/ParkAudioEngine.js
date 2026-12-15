/**
 * WeeklyLand Procedural + 3D Spatial Web Audio Soundscape Engine
 * Zero external audio download overhead, 4-voice budget cap for smooth 60fps mobile/desktop:
 * - Roller Coaster: chain-lift clacks, LSM boost hum, velocity wind rush, drop crowd cheers
 * - Carousel: nostalgic Fairground Calliope organ waltz melody (spatial proximity fade!)
 * - Pendulum / Thrill Rides: synchronized rhythmic swing whooshes & winch tension
 * - Water Rides: splash bursts & water flow; Bumper/Kart: rubber boing & electric hum
 * - Economy & Weather SFX: Cha-Ching coin chime, camera shutter, firework boom, rain patter
 */
const CAROUSEL_MELODY = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 698.46, 523.25, 659.25, 783.99, 1046.5];

const BIOME_BGM_SCALES = {
  "sunlit-meadow": { notes: [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 783.99], stepSec: 0.48, type: "triangle", vol: 0.017 },
  "tropical-lagoon": { notes: [587.33, 739.99, 880.0, 987.77, 880.0, 739.99, 659.25, 880.0], stepSec: 0.40, type: "sine", vol: 0.019 },
  "spooky-halloween": { notes: [329.63, 392.0, 493.88, 392.0, 349.23, 440.0, 392.0, 311.13], stepSec: 0.54, type: "triangle", vol: 0.016 },
  "alpine-winter": { notes: [659.25, 783.99, 987.77, 1174.66, 987.77, 880.0, 783.99, 1046.5], stepSec: 0.52, type: "sine", vol: 0.016 },
};

export class ParkAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.windGain = null;
    this.windFilter = null;
    this.rainGain = null;
    this._clackTimer = 0;
    this._melodyTimer = 0;
    this._melodyStep = 0;
    this._bgmTimer = 0;
    this._bgmStep = 0;
    this._duckTimer = 0;
    this._ambientRideTimer = 0;
    this._cheerCooldown = 0;
    this._coinCooldown = 0;
  }

  toggle() {
    this.enabled = !this.enabled;
    if (this.enabled) {
      this._ensureContext();
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.windGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.rainGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.carEngineGain?.gain.setTargetAtTime(0.0001, now, 0.08);
    }
    return this.enabled;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this._initNoiseLoops();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _initNoiseLoops() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 1. Dynamic Wind & Thrill Whoosh Channel
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 320;
    filter.Q.value = 0.85;
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
    this.windFilter = filter;
    this.windGain = gain;

    // 2. Soft Rain Ambience Channel
    const rSrc = ctx.createBufferSource();
    rSrc.buffer = buffer;
    rSrc.loop = true;
    const rFilter = ctx.createBiquadFilter();
    rFilter.type = "highpass";
    rFilter.frequency.value = 1850;
    const rGain = ctx.createGain();
    rGain.gain.value = 0.0001;
    rSrc.connect(rFilter);
    rFilter.connect(rGain);
    rGain.connect(ctx.destination);
    rSrc.start();
    this.rainGain = rGain;

    // 3. RayCity Procedural Car Engine Synth (dual detuned sawtooth/triangle -> warm lowpass)
    const engOsc = ctx.createOscillator();
    engOsc.type = "sawtooth";
    engOsc.frequency.value = 55;
    const engSub = ctx.createOscillator();
    engSub.type = "triangle";
    engSub.frequency.value = 110;
    const engFilter = ctx.createBiquadFilter();
    engFilter.type = "lowpass";
    engFilter.frequency.value = 260;
    engFilter.Q.value = 1.6;
    const engGain = ctx.createGain();
    engGain.gain.value = 0.0001;
    engOsc.connect(engFilter);
    engSub.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(ctx.destination);
    engOsc.start();
    engSub.start();
    this.carEngineOsc = engOsc;
    this.carEngineSub = engSub;
    this.carEngineFilter = engFilter;
    this.carEngineGain = engGain;
  }

  playClick(freq = 540) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.25, now + 0.08);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  /** Crisp Cha-Ching cash register chime when NPCs buy ride tickets or snacks! */
  playCoinChime(volume = 0.045) {
    if (!this.enabled || this._coinCooldown > 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._coinCooldown = 0.35;
    const now = ctx.currentTime;
    const notes = [1174.66, 1567.98]; // D6 -> G6 bright coin bell
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      const t0 = now + idx * 0.065;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(volume, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.22);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  /** Joyful synth crowd cheer swell on steep coaster drops & thrilling rides! */
  playCrowdCheer(intensity = 1.0) {
    if (!this.enabled || this._cheerCooldown > 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._cheerCooldown = 2.6;
    const now = ctx.currentTime;
    const vol = Math.min(0.055, 0.032 * intensity);
    [520, 690, 860].forEach((base, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      const f = ctx.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.setValueAtTime(base * 1.4, now);
      f.Q.value = 3.0;
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.38, now + 0.22);
      osc.frequency.exponentialRampToValueAtTime(base * 0.92, now + 0.65);
      g.gain.setValueAtTime(0.0005, now + idx * 0.03);
      g.gain.linearRampToValueAtTime(vol, now + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0004, now + 0.72);
      osc.connect(f);
      f.connect(g);
      g.connect(ctx.destination);
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.75);
    });
  }

  /** Warm festival firework bass pop! */
  playFireworkBoom() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.32);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  playChainClack(vol = 0.04) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.045);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.05);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  _playOrganNote(freq, vol) {
    if (!this.ctx || vol < 0.002) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(vol, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  _playRideAccentFx(kind, proximityGain) {
    if (!this.ctx || proximityGain < 0.08) return;
    const now = this.ctx.currentTime;
    if (kind === "bumper_cars" || kind === "go_kart_track") {
      // Playful rubber bumper boing / kart blip
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.18);
      g.gain.setValueAtTime(0.03 * proximityGain, now);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.2);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (kind === "haunted_house") {
      // Eerie spooky theremin wobble
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.linearRampToValueAtTime(490, now + 0.45);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.024 * proximityGain, now + 0.12);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.5);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.52);
    } else if (kind === "log_flume_splash" || kind === "swan_boats_pond") {
      // Gentle water splash shimmer
      this.playClick(920);
    }
  }

  /** Rising pentatonic coin bell chime scaled by combo count */
  playCoinCombo(combo = 1) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const base = pentatonic[Math.min(pentatonic.length - 1, Math.max(0, combo - 1))];
    const now = ctx.currentTime;
    [base, base * 1.5].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.05;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(0.048, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.24);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  /** Energetic coaster LSM turbo boost sweep + sub punch */
  playTurboBoost() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._duckTimer = 1.4;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(2400, now + 0.35);
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(440, now + 0.38);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.52);
    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  playJump(isDouble = false) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    const f0 = isDouble ? 420 : 280;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 1.75, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.036, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playLand() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.09);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playMissionFanfare() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._duckTimer = 1.8;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.085;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(0.055, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.36);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  /** Soft musical 3-note chime tailored to each themed realm on border crossing */
  playZoneTransitionChime(zoneId) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const chords = {
      "sunlit-meadow": { notes: [523.25, 659.25, 783.99], type: "triangle", vol: 0.036 },
      "tropical-lagoon": { notes: [587.33, 739.99, 880.0, 1174.66], type: "sine", vol: 0.034 },
      "spooky-halloween": { notes: [329.63, 392.0, 466.16], type: "sine", vol: 0.038 },
      "alpine-winter": { notes: [880.0, 1046.5, 1318.5], type: "sine", vol: 0.030 },
    };
    const cfg = chords[zoneId] || chords["sunlit-meadow"];
    const now = ctx.currentTime;
    cfg.notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = cfg.type;
      const t0 = now + idx * 0.085;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(cfg.vol, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.42);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  /**
   * Updates both active 1st-person ride audio AND 3D spatial proximity ride soundscape.
   */
  updateRideSound(dt, rideSeat, { listenerPos = null, flatRideEngine = null, isRaining = false, zoneId = "sunlit-meadow" } = {}) {
    const stepDt = Math.min(dt, 0.05);
    this._cheerCooldown = Math.max(0, this._cheerCooldown - stepDt);
    this._coinCooldown = Math.max(0, this._coinCooldown - stepDt);
    this._duckTimer = Math.max(0, this._duckTimer - stepDt);

    if (!this.enabled || !this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;

    // 0. Adaptive Biome Looping BGM Sequencer (auto-ducks during critical SFX or POV speed)
    const bgm = BIOME_BGM_SCALES[zoneId] || BIOME_BGM_SCALES["sunlit-meadow"];
    this._bgmTimer += stepDt;
    if (this._bgmTimer >= bgm.stepSec) {
      this._bgmTimer = 0;
      const duckScale = this._duckTimer > 0 ? 0.55 : rideSeat ? 0.65 : 1.0;
      this._playOrganNote(bgm.notes[this._bgmStep % bgm.notes.length], bgm.vol * duckScale);
      this._bgmStep++;
    }

    // 1. Soft rain patter ambience when raining
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(isRaining ? 0.028 : 0.0001, now, 0.25);
    }

    // 2. Active POV Ride Audio
    if (rideSeat) {
      const spd = Math.max(0, rideSeat.speedKmh || 0);
      const windLevel = Math.min(0.14, (spd / 135) * 0.13);
      const cutoff = 220 + Math.min(1850, spd * 11.5);
      this.windGain.gain.setTargetAtTime(Math.max(0.0005, windLevel), now, 0.08);
      this.windFilter.frequency.setTargetAtTime(cutoff, now, 0.08);

      const seg = String(rideSeat.segment || "").toLowerCase();
      if (seg === "lift") {
        this._clackTimer += stepDt;
        if (this._clackTimer >= 0.24) {
          this._clackTimer = 0;
          this.playChainClack(0.045);
        }
      } else if (seg === "carousel") {
        this._melodyTimer += stepDt;
        if (this._melodyTimer >= 0.34) {
          this._melodyTimer = 0;
          this._playOrganNote(CAROUSEL_MELODY[this._melodyStep % CAROUSEL_MELODY.length], 0.042);
          this._melodyStep++;
        }
      } else if ((spd > 74 || seg === "freefall" || seg === "slingshot" || seg === "gyro swing") && Math.random() < 0.03) {
        this.playCrowdCheer(1.0);
      }
      return;
    }

    // 3. Spatial Proximity Soundscape when walking through the park!
    let nearestRide = null;
    let bestDist = 30;
    if (listenerPos && flatRideEngine?.rides) {
      for (const r of flatRideEngine.rides.values()) {
        const d = Math.hypot(r.root.position.x - listenerPos.x, r.root.position.z - listenerPos.z);
        if (d < bestDist) {
          bestDist = d;
          nearestRide = r;
        }
      }
    }

    if (nearestRide) {
      const prox = Math.max(0, 1 - bestDist / 30);
      if (nearestRide.kind === "carousel") {
        this._melodyTimer += stepDt;
        if (this._melodyTimer >= 0.36) {
          this._melodyTimer = 0;
          this._playOrganNote(CAROUSEL_MELODY[this._melodyStep % CAROUSEL_MELODY.length], 0.032 * prox);
          this._melodyStep++;
        }
        this.windGain.gain.setTargetAtTime(0.0001, now, 0.12);
      } else if (["pirate_ship", "gyro_swing", "frisbee_pendulum", "top_spin", "enterprise_wheel", "drop_tower", "bungee_trampoline"].includes(nearestRide.kind)) {
        const pulse = Math.abs(Math.cos((nearestRide.swingPhase || nearestRide.phase || 0)));
        this.windGain.gain.setTargetAtTime(0.002 + pulse * 0.045 * prox, now, 0.1);
        this.windFilter.frequency.setTargetAtTime(260 + pulse * 680, now, 0.1);
        if (pulse > 0.94 && prox > 0.4 && Math.random() < 0.04) {
          this.playCrowdCheer(prox * 0.85);
        }
      } else {
        this.windGain.gain.setTargetAtTime(0.0001, now, 0.12);
        this._ambientRideTimer += stepDt;
        if (this._ambientRideTimer >= 1.8) {
          this._ambientRideTimer = 0;
          this._playRideAccentFx(nearestRide.kind, prox);
        }
      }
    } else {
      // Gentle biome-specific ambient wind color when strolling freely
      const ambientProfiles = {
        "sunlit-meadow": { gain: 0.0001, freq: 320 },
        "tropical-lagoon": { gain: 0.009, freq: 440 },
        "spooky-halloween": { gain: 0.011, freq: 210 },
        "alpine-winter": { gain: 0.008, freq: 680 },
      };
      const amb = ambientProfiles[zoneId] || ambientProfiles["sunlit-meadow"];
      this.windGain.gain.setTargetAtTime(amb.gain, now, 0.25);
      this.windFilter.frequency.setTargetAtTime(amb.freq, now, 0.25);
    }
  }

  /** RayCity dynamic car engine pitch & turbo roar synced to RPM & booster! */
  updateCarEngine({ active = false, rpm01 = 0.14, speedKmh = 0, boosting = false, drifting = false } = {}) {
    if (!this.ctx || !this.carEngineGain) return;
    const now = this.ctx.currentTime;
    if (!this.enabled || !active) {
      this.carEngineGain.gain.setTargetAtTime(0.0001, now, 0.09);
      return;
    }
    const baseHz = 44 + rpm01 * 128 + (boosting ? 36 : 0);
    this.carEngineOsc.frequency.setTargetAtTime(baseHz, now, 0.05);
    this.carEngineSub.frequency.setTargetAtTime(baseHz * 2.01, now, 0.05);
    this.carEngineFilter.frequency.setTargetAtTime(220 + rpm01 * 760 + (boosting ? 580 : 0), now, 0.06);
    const vol = 0.018 + Math.min(0.032, (speedKmh / 240) * 0.026) + (boosting ? 0.014 : 0);
    this.carEngineGain.gain.setTargetAtTime(vol, now, 0.06);

    if (this.windGain && this.windFilter) {
      const spd01 = Math.min(1, speedKmh / 260);
      this.windGain.gain.setTargetAtTime(boosting ? 0.048 : drifting ? 0.034 : spd01 * 0.024, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(drifting ? 1350 : 320 + spd01 * 980 + (boosting ? 450 : 0), now, 0.08);
    }
  }

  playCarJump(isDouble = false) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isDouble ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isDouble ? 240 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(isDouble ? 780 : 520, now + 0.16);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.065, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.20);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playCarLand(impact01 = 0.5) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110 + impact01 * 40, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05 + impact01 * 0.04, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  dispose() {
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
