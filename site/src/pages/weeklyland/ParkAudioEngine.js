/**
 * WeeklyLand CC0 Studio Audio + Procedural WebAudio Soundscape Engine
 * Loads verified CC0-1.0 studio audio clips (Meta Open Sound / Oculus Audio Pack + OpenGameArt CC0)
 * from `sanctuary-assets/audio/audio_manifest.json` with zero-hitch fallback to procedural WebAudio synths:
 * - Dual-layer real CC0 car engine loops (idle + high RPM crossfade + gear shift + hydraulic jump + nitro boost)
 * - Real CC0 Seoul urban ambience & rain-on-asphalt loops controlled by single mute toggle
 * - Studio CC0 UI clicks, coin chimes, zone belltree, mission fanfare, subway passby & firework booms
 */
const CAROUSEL_MELODY = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 698.46, 523.25, 659.25, 783.99, 1046.5];

const BIOME_BGM_SCALES = {
  "sunlit-meadow": { notes: [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 783.99], stepSec: 0.48, type: "triangle", vol: 0.015 },
  "tropical-lagoon": { notes: [587.33, 739.99, 880.0, 987.77, 880.0, 739.99, 659.25, 880.0], stepSec: 0.40, type: "sine", vol: 0.017 },
  "gangnam-jamsil": { notes: [440.0, 523.25, 659.25, 783.99, 659.25, 587.33, 523.25, 659.25], stepSec: 0.42, type: "triangle", vol: 0.015 },
  "spooky-halloween": { notes: [329.63, 392.0, 493.88, 392.0, 349.23, 440.0, 392.0, 311.13], stepSec: 0.54, type: "triangle", vol: 0.015 },
  "alpine-winter": { notes: [659.25, 783.99, 987.77, 1174.66, 987.77, 880.0, 783.99, 1046.5], stepSec: 0.52, type: "sine", vol: 0.015 },
};

export const AUDIO_PREFS_KEY = "wl-audio-prefs-v1";

export const ADAPTIVE_BGM_TRACKS = {
  bgm_seoul_day: { id: "bgm_seoul_day", title: "Blue Skyline Drive", subtitle: "낮 서울 시티팝 · 114 BPM", url: "sanctuary-assets/audio/bgm_seoul_day.mp3" },
  bgm_seoul_night: { id: "bgm_seoul_night", title: "Windows Down at Two", subtitle: "야간 한강 시티팝 · 106 BPM", url: "sanctuary-assets/audio/bgm_seoul_night.mp3" },
  bgm_seoul_race: { id: "bgm_seoul_race", title: "Seoul Skyline Sprint", subtitle: "그랑프리·제트기 · 132 BPM", url: "sanctuary-assets/audio/bgm_seoul_race.mp3" },
};

export function selectAdaptiveBgmId({ isNight = false, isRacing = false, isFlying = false } = {}) {
  if (isRacing || isFlying) return "bgm_seoul_race";
  if (isNight) return "bgm_seoul_night";
  return "bgm_seoul_day";
}

export function sliderToGain(slider01) {
  const s = clampVolume(slider01, 0.85);
  return s <= 0.001 ? 0.0001 : Math.max(0.0001, s * s);
}

export function clampVolume(value, fallback = 0.85) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, Number(n.toFixed(2))));
}

export function readAudioPrefs() {
  const def = { muted: false, master: 0.85, music: 0.72, engine: 1.0, sfx: 1.0, ambience: 0.85 };
  try {
    if (typeof localStorage === "undefined") return def;
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    return {
      muted: Boolean(parsed?.muted),
      master: clampVolume(parsed?.master, def.master),
      music: clampVolume(parsed?.music, def.music),
      engine: clampVolume(parsed?.engine, def.engine),
      sfx: clampVolume(parsed?.sfx, def.sfx),
      ambience: clampVolume(parsed?.ambience, def.ambience),
    };
  } catch {
    return def;
  }
}

export function writeAudioPrefs(prefs) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

export class ParkAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this._prefs = readAudioPrefs();
    this.masterGain = null;
    this.musicBus = null;
    this.musicDuckBus = null;
    this.engineBus = null;
    this.sfxBus = null;
    this.ambienceBus = null;
    this._bgmNodes = {};
    this._bgmLoading = new Set();
    this._activeBgmId = null;
    this._desiredBgmId = "bgm_seoul_day";
    this._onBgmChange = null;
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
    this._collideCooldown = 0;
    this._lastGear = "1";

    // CC0 Manifest & Decoded AudioBuffer Cache
    this._manifestUrl = "sanctuary-assets/audio/audio_manifest.json";
    this._manifestTracks = [];
    this._manifestLoaded = false;
    this._manifestLoading = false;
    this._buffersDecoded = false;
    this._buffers = new Map();
    this._loopNodes = {};
    if (typeof window !== "undefined" && typeof fetch === "function") {
      this._prefetchManifestMeta();
    }
  }

  async _prefetchManifestMeta() {
    if (this._manifestLoaded || this._manifestLoading) return;
    this._manifestLoading = true;
    try {
      const res = await fetch(this._manifestUrl, { cache: "force-cache" });
      if (!res.ok) return;
      const manifest = await res.json();
      const tracks = Array.isArray(manifest?.tracks) ? manifest.tracks : [];
      this._manifestTracks = tracks;
      this._manifestLoaded = true;
      if (this.ctx) this._decodeAllTracks();
    } catch {
      // Offline / non-browser fallback stays 100% functional via procedural WebAudio
    } finally {
      this._manifestLoading = false;
    }
  }

  getAudioStats() {
    return {
      enabled: Boolean(this.enabled),
      manifestLoaded: Boolean(this._manifestLoaded),
      manifestTrackCount: this._manifestTracks.length,
      decodedBuffers: this._buffers.size,
    };
  }

  getPreferences() {
    const activeTrack = this._activeBgmId ? ADAPTIVE_BGM_TRACKS[this._activeBgmId] : ADAPTIVE_BGM_TRACKS[this._desiredBgmId];
    return { ...this._prefs, enabled: Boolean(this.enabled), activeBgm: activeTrack || null };
  }

  setOnBgmChange(fn) {
    this._onBgmChange = typeof fn === "function" ? fn : null;
  }

  _bus(kind = "sfx") {
    if (kind === "music" && this.musicDuckBus) return this.musicDuckBus;
    if (kind === "engine" && this.engineBus) return this.engineBus;
    if (kind === "ambience" && this.ambienceBus) return this.ambienceBus;
    if (this.sfxBus) return this.sfxBus;
    if (this.masterGain) return this.masterGain;
    return this.ctx?.destination || null;
  }

  _applyBusVolumes() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const master = this.enabled ? sliderToGain(this._prefs.master) : 0.0001;
    this.masterGain.gain.setTargetAtTime(master, now, 0.04);
    this.musicBus?.gain.setTargetAtTime(sliderToGain(this._prefs.music ?? 0.72), now, 0.05);
    this.engineBus?.gain.setTargetAtTime(sliderToGain(this._prefs.engine ?? 1.0), now, 0.04);
    this.sfxBus?.gain.setTargetAtTime(sliderToGain(this._prefs.sfx ?? 1.0), now, 0.04);
    this.ambienceBus?.gain.setTargetAtTime(sliderToGain(this._prefs.ambience ?? 0.85), now, 0.04);
  }

  duckMusic(durationSec = 1.4, depth = 0.38) {
    this._duckTimer = Math.max(this._duckTimer || 0, Math.max(0.2, Number(durationSec) || 1.2));
    if (!this.ctx || !this.musicDuckBus) return;
    const now = this.ctx.currentTime;
    this.musicDuckBus.gain.setTargetAtTime(Math.max(0.12, Math.min(0.9, depth)), now, 0.08);
  }

  setMasterVolume(vol01) {
    this._prefs.master = clampVolume(vol01, 0.85);
    writeAudioPrefs(this._prefs);
    this._applyBusVolumes();
    return this._prefs.master;
  }

  setChannelVolume(channel, vol01) {
    if (!["music", "engine", "sfx", "ambience"].includes(channel)) return 1.0;
    this._prefs[channel] = clampVolume(vol01, 1.0);
    writeAudioPrefs(this._prefs);
    this._applyBusVolumes();
    return this._prefs[channel];
  }

  /**
   * Unlocks WebAudio on first user gesture (e.g. clicking Enter/Play) unless user explicitly saved muted=true.
   */
  unlockFromUserGesture({ respectSavedMute = true } = {}) {
    if (respectSavedMute && this._prefs.muted) {
      this.enabled = false;
      return false;
    }
    this.enabled = true;
    this._prefs.muted = false;
    writeAudioPrefs(this._prefs);
    this._ensureContext();
    this._applyBusVolumes();
    this._ensureBgmLoaded(this._desiredBgmId || "bgm_seoul_day");
    this._syncAdaptiveBgmMix();
    return true;
  }

  toggle() {
    this.enabled = !this.enabled;
    this._prefs.muted = !this.enabled;
    writeAudioPrefs(this._prefs);
    if (this.enabled) {
      this._ensureContext();
      this._applyBusVolumes();
      this._ensureBgmLoaded(this._desiredBgmId || "bgm_seoul_day");
      this._syncAdaptiveBgmMix();
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain?.gain.setTargetAtTime(0.0001, now, 0.05);
      this.windGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.rainGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.carEngineGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.driftSquealGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      this.vvvfGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.jetGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      this.jetWhineGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      for (const entry of Object.values(this._loopNodes)) {
        entry?.gain?.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      for (const entry of Object.values(this._bgmNodes || {})) {
        entry?.gain?.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      try { window.speechSynthesis?.cancel?.(); } catch {}
    }
    return this.enabled;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AC = typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? sliderToGain(this._prefs.master) : 0.0001;
      this.masterGain.connect(this.ctx.destination);

      // Dedicated MusicDuck -> Music -> Master chain so ducking never overwrites player's music slider
      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = sliderToGain(this._prefs.music ?? 0.72);
      this.musicBus.connect(this.masterGain);

      this.musicDuckBus = this.ctx.createGain();
      this.musicDuckBus.gain.value = 1.0;
      this.musicDuckBus.connect(this.musicBus);

      this.engineBus = this.ctx.createGain();
      this.engineBus.gain.value = sliderToGain(this._prefs.engine ?? 1.0);
      this.engineBus.connect(this.masterGain);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = sliderToGain(this._prefs.sfx ?? 1.0);
      this.sfxBus.connect(this.masterGain);

      this.ambienceBus = this.ctx.createGain();
      this.ambienceBus.gain.value = sliderToGain(this._prefs.ambience ?? 0.85);
      this.ambienceBus.connect(this.masterGain);

      this._initNoiseLoops();
      this._loadCC0Manifest();
      this._ensureBgmLoaded(this._desiredBgmId || "bgm_seoul_day");
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async _loadCC0Manifest() {
    if (!this._manifestLoaded) {
      await this._prefetchManifestMeta();
    }
    await this._decodeAllTracks();
  }

  async _decodeAllTracks() {
    if (!this.ctx || !this._manifestTracks.length || this._buffersDecoded) return;
    this._buffersDecoded = true;
    await Promise.all(
      this._manifestTracks.map(async (tr) => {
        if (!tr?.id || !tr?.url || tr.lazy || !this.ctx || this._buffers.has(tr.id)) return;
        try {
          const r = await fetch(tr.url, { cache: "force-cache" });
          if (!r.ok) return;
          const ab = await r.arrayBuffer();
          if (!this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(ab);
          this._buffers.set(tr.id, decoded);
          if (tr.loop) this._attachLoopBuffer(tr.id, decoded);
        } catch {
          // Graceful per-track fallback to procedural WebAudio synth
        }
      })
    );
  }

  async _ensureBgmLoaded(trackId) {
    const spec = ADAPTIVE_BGM_TRACKS[trackId];
    if (!spec || !this.ctx || this._bgmNodes[trackId] || this._bgmLoading.has(trackId)) return;
    this._bgmLoading.add(trackId);
    try {
      const r = await fetch(spec.url, { cache: "force-cache" });
      if (!r.ok || !this.ctx) return;
      const ab = await r.arrayBuffer();
      if (!this.ctx) return;
      const decoded = await this.ctx.decodeAudioData(ab);
      if (!this.ctx || this._bgmNodes[trackId]) return;
      this._buffers.set(trackId, decoded);
      const src = this.ctx.createBufferSource();
      src.buffer = decoded;
      src.loop = true;
      // Trim MP3 encoder padding (~28ms head / ~32ms tail) for 0.00ms seamless loop wrap!
      if (decoded.duration > 4) {
        src.loopStart = 0.028;
        src.loopEnd = Math.max(2.0, decoded.duration - 0.032);
      }
      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;
      src.connect(gain);
      gain.connect(this._bus("music"));
      src.start(0, src.loopStart || 0);
      this._bgmNodes[trackId] = { src, gain, spec };
      this._syncAdaptiveBgmMix();
    } catch {
      // Offline / decode error falls back cleanly to procedural sequencer
    } finally {
      this._bgmLoading.delete(trackId);
    }
  }

  updateAdaptiveBgm({ isNight = false, isRacing = false, isFlying = false, isSubway = false } = {}) {
    const nextId = selectAdaptiveBgmId({ isNight, isRacing, isFlying });
    const changed = nextId !== this._desiredBgmId;
    this._desiredBgmId = nextId;
    this._isSubwayBgmContext = Boolean(isSubway);
    if (!this.enabled || !this.ctx) return;
    if (!this._bgmNodes[nextId]) {
      this._ensureBgmLoaded(nextId);
    }
    if (changed || this._activeBgmId !== nextId) {
      this._syncAdaptiveBgmMix();
    }
  }

  _syncAdaptiveBgmMix() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const targetId = this._desiredBgmId;
    const hasTarget = Boolean(this._bgmNodes[targetId]);
    const targetLevel = this._isSubwayBgmContext ? 0.24 : 0.36;

    for (const [id, node] of Object.entries(this._bgmNodes)) {
      const shouldPlay = this.enabled && id === targetId;
      node.gain.gain.setTargetAtTime(shouldPlay ? targetLevel : 0.0001, now, 0.55);
    }
    if (hasTarget && this._activeBgmId !== targetId) {
      this._activeBgmId = targetId;
      this._onBgmChange?.(ADAPTIVE_BGM_TRACKS[targetId]);
    }
  }

  _attachLoopBuffer(trackId, buffer) {
    if (!this.ctx || !buffer || this._loopNodes[trackId]) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    src.connect(gain);
    const busKind = trackId.startsWith("car_") || trackId.includes("engine")
      ? "engine"
      : trackId.includes("rain") || trackId.includes("ambience") || trackId.includes("wind")
        ? "ambience"
        : "sfx";
    gain.connect(this._bus(busKind));
    src.start();
    this._loopNodes[trackId] = { src, gain };
  }

  _playBuffer(trackId, { volume = 0.2, playbackRate = 1.0, jitterPitch = 0.0, jitterVol = 0.0 } = {}) {
    if (!this.enabled || !this.ctx) return false;
    const buf = this._buffers.get(trackId);
    if (!buf) return false;
    const pitchMod = jitterPitch > 0 ? (1 + (Math.random() * 2 - 1) * jitterPitch) : 1;
    const volMod = jitterVol > 0 ? (1 + (Math.random() * 2 - 1) * jitterVol) : 1;
    const safeVol = Number.isFinite(volume) ? Math.max(0.001, Math.min(0.65, volume * volMod)) : 0.18;
    const safeRate = Number.isFinite(playbackRate) ? Math.max(0.5, Math.min(2.2, playbackRate * pitchMod)) : 1.0;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = safeRate;
    const g = this.ctx.createGain();
    g.gain.value = safeVol;
    src.connect(g);
    g.connect(this._bus("sfx"));
    src.start();
    return true;
  }

  _initNoiseLoops() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 1. Dynamic Wind & Drift Tire Slip Channel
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
    gain.connect(this._bus("ambience"));
    src.start();
    this.windFilter = filter;
    this.windGain = gain;

    // 2. Procedural Rain Ambience Fallback Channel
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
    rGain.connect(this._bus("ambience"));
    rSrc.start();
    this.rainGain = rGain;

    // 3. Procedural Car Engine Synth (warm sub-bass support + instant fallback before CC0 buffers load)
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
    engGain.connect(this._bus("engine"));
    engOsc.start();
    engSub.start();
    this.carEngineOsc = engOsc;
    this.carEngineSub = engSub;
    this.carEngineFilter = engFilter;
    this.carEngineGain = engGain;

    // 4. Seoul Metro 2000-Series VVVF-IGBT Inverter Traction Synth
    const vvvfOsc = ctx.createOscillator();
    vvvfOsc.type = "sine";
    vvvfOsc.frequency.value = 180;
    const vvvfHarm = ctx.createOscillator();
    vvvfHarm.type = "triangle";
    vvvfHarm.frequency.value = 360;
    const vvvfFilter = ctx.createBiquadFilter();
    vvvfFilter.type = "bandpass";
    vvvfFilter.frequency.value = 460;
    vvvfFilter.Q.value = 2.4;
    const vvvfGain = ctx.createGain();
    vvvfGain.gain.value = 0.0001;
    vvvfOsc.connect(vvvfFilter);
    vvvfHarm.connect(vvvfFilter);
    vvvfFilter.connect(vvvfGain);
    vvvfGain.connect(this._bus("engine"));
    vvvfOsc.start();
    vvvfHarm.start();
    this.vvvfOsc = vvvfOsc;
    this.vvvfHarm = vvvfHarm;
    this.vvvfFilter = vvvfFilter;
    this.vvvfGain = vvvfGain;

    // 5. Dedicated Tire Drift Squeal Channel (bandpass harmonic noise driven by slip & speed)
    const sqSrc = ctx.createBufferSource();
    sqSrc.buffer = buffer;
    sqSrc.loop = true;
    const sqFilter = ctx.createBiquadFilter();
    sqFilter.type = "bandpass";
    sqFilter.frequency.value = 1520;
    sqFilter.Q.value = 6.5;
    const sqGain = ctx.createGain();
    sqGain.gain.value = 0.0001;
    sqSrc.connect(sqFilter);
    sqFilter.connect(sqGain);
    sqGain.connect(this._bus("engine"));
    sqSrc.start();
    this.driftSquealFilter = sqFilter;
    this.driftSquealGain = sqGain;
    this._noiseBuffer = buffer;
  }

  playClick(freq = 540) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("sfx_click", { volume: 0.18, playbackRate: Math.max(0.8, Math.min(1.4, freq / 620)) })) {
      return;
    }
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
    gain.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playCoinChime(volume = 0.045) {
    if (!this.enabled || this._coinCooldown > 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._coinCooldown = 0.35;
    if (this._playBuffer("sfx_cash", { volume: Math.min(0.28, volume * 4.2), playbackRate: 1.05 })) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [1174.66, 1567.98];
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
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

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
      g.connect(this._bus("sfx"));
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.75);
    });
  }

  playFireworkBoom() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._playBuffer("sfx_firework", { volume: 0.26, playbackRate: 0.92 + Math.random() * 0.18 });
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.32);
    g.gain.setValueAtTime(0.065, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.36);
    osc.connect(g);
    g.connect(this._bus("sfx"));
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
    gain.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playSubwayStationChime() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._duckTimer = 1.6;
    const now = ctx.currentTime;
    // Warm Seoul Metro arrival chime arpeggio (E5 - G#5 - B5 - E6)
    [659.25, 830.61, 987.77, 1318.51].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.11;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0006, t0);
      g.gain.linearRampToValueAtTime(0.042, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.48);
      osc.connect(g);
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.5);
    });
  }

  playSubwayDoorChime(opening = true) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!opening) {
      // Classic Seoul Metro 3-pulse closing warning beep (띠-띠-띠)
      [0, 0.24, 0.48].forEach((off) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(1046.5, now + off);
        g.gain.setValueAtTime(0.0006, now + off);
        g.gain.linearRampToValueAtTime(0.036, now + off + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0004, now + off + 0.15);
        osc.connect(g);
        g.connect(this._bus("sfx"));
        osc.start(now + off);
        osc.stop(now + off + 0.17);
      });
    } else {
      // Soft two-tone chime + gentle air release click when doors open
      [783.99, 1046.5].forEach((hz, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        const t0 = now + idx * 0.08;
        osc.frequency.setValueAtTime(hz, t0);
        g.gain.setValueAtTime(0.0006, t0);
        g.gain.linearRampToValueAtTime(0.028, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.22);
        osc.connect(g);
        g.connect(this._bus("sfx"));
        osc.start(t0);
        osc.stop(t0 + 0.24);
      });
    }
  }

  playRailClack(vol = 0.028, underground = false) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    // Double-axle bogie rail seam rhythm ("타닥-타닥")
    for (const tap of [0, 0.095]) {
      const t0 = now + tap;
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(underground ? 92 : 138, t0);
      osc.frequency.exponentialRampToValueAtTime(underground ? 44 : 62, t0 + 0.045);
      filter.type = "lowpass";
      filter.frequency.value = underground ? 360 : 920;
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.055);
      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.06);
    }
  }

  speakSubwayAnnouncement(text) {
    if (!this.enabled || !text) return;
    try {
      if (typeof window === "undefined" || !window.speechSynthesis || typeof SpeechSynthesisUtterance === "undefined") return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text));
      u.lang = "ko-KR";
      u.rate = 1.03;
      u.pitch = 1.02;
      u.volume = 0.78;
      window.speechSynthesis.speak(u);
    } catch {
      // Safe no-op in browsers/headless environments without Web Speech voices
    }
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
      this.playClick(920);
    }
  }

  playCoinCombo(combo = 1) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const safeCombo = Math.min(10, Math.max(1, Number(combo) || 1));
    this._playBuffer("sfx_cash", { volume: 0.22, playbackRate: 0.96 + safeCombo * 0.055 });
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const base = pentatonic[Math.min(pentatonic.length - 1, safeCombo - 1)];
    const now = ctx.currentTime;
    [base, base * 1.5].forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.05;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0005, t0);
      g.gain.linearRampToValueAtTime(0.038, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.22);
      osc.connect(g);
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  }

  playTurboBoost() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._duckTimer = 1.4;
    this._playBuffer("car_boost", { volume: 0.28, playbackRate: 1.08 });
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
    g.gain.linearRampToValueAtTime(0.048, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.52);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.55);
  }

  playJump(isDouble = false) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("car_jump", { volume: 0.2, playbackRate: isDouble ? 1.28 : 1.0 })) {
      return;
    }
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
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.17);
  }

  playLand() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("car_impact", { volume: 0.16, playbackRate: 0.85 })) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
    g.gain.setValueAtTime(0.025, now);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.09);
    osc.connect(g);
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.1);
  }

  playMissionFanfare() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this.duckMusic(1.8, 0.35);
    if (this._playBuffer("sfx_award", { volume: 0.28, playbackRate: 1.0 })) return;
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
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }

  playZoneTransitionChime(zoneId) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("sfx_pop", { volume: 0.2, playbackRate: 1.0 })) return;
    const chords = {
      "sunlit-meadow": { notes: [523.25, 659.25, 783.99], type: "triangle", vol: 0.036 },
      "tropical-lagoon": { notes: [587.33, 739.99, 880.0, 1174.66], type: "sine", vol: 0.034 },
      "gangnam-jamsil": { notes: [523.25, 659.25, 880.0], type: "triangle", vol: 0.034 },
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
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  playTurboBlowoff(intensity = 0.7) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx || !this._noiseBuffer) return;
    const safe = Number.isFinite(intensity) ? Math.max(0.2, Math.min(1, intensity)) : 0.7;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2800 + Math.random() * 450, now);
    bp.frequency.exponentialRampToValueAtTime(860, now + 0.20);
    bp.Q.value = 2.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.032 * safe, now + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.22);
    src.connect(bp);
    bp.connect(g);
    g.connect(this._bus("sfx"));
    src.start(now);
    src.stop(now + 0.24);
  }

  playCarCollide(impact01 = 0.5) {
    if (!this.enabled || this._collideCooldown > 0) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._collideCooldown = 0.22;
    const safeImp = Number.isFinite(impact01) ? Math.max(0.15, Math.min(1, impact01)) : 0.45;
    if (safeImp > 0.55) this._duckTimer = Math.max(this._duckTimer, 0.45);
    const rateJitter = 0.90 + Math.random() * 0.22;
    this._playBuffer("car_impact", { volume: 0.08 + safeImp * 0.16, playbackRate: (0.78 + safeImp * 0.35) * rateJitter });

    // Layer 1: Low-end chassis thud (velocity-scaled pitch drop)
    const now = ctx.currentTime;
    const thud = ctx.createOscillator();
    const thudG = ctx.createGain();
    thud.type = "triangle";
    thud.frequency.setValueAtTime(115 + safeImp * 48, now);
    thud.frequency.exponentialRampToValueAtTime(34, now + 0.13);
    thudG.gain.setValueAtTime(0.001, now);
    thudG.gain.linearRampToValueAtTime(0.048 * safeImp, now + 0.008);
    thudG.gain.exponentialRampToValueAtTime(0.0004, now + 0.15);
    thud.connect(thudG);
    thudG.connect(this._bus("sfx"));
    thud.start(now);
    thud.stop(now + 0.16);

    // Layer 2: Metal crunch filtered noise burst
    if (this._noiseBuffer) {
      const crunch = ctx.createBufferSource();
      crunch.buffer = this._noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime((480 + safeImp * 620) * rateJitter, now);
      bp.Q.value = 1.9;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.001, now);
      cg.gain.linearRampToValueAtTime(0.036 * safeImp, now + 0.006);
      cg.gain.exponentialRampToValueAtTime(0.0004, now + 0.12 + safeImp * 0.08);
      crunch.connect(bp);
      bp.connect(cg);
      cg.connect(this._bus("sfx"));
      crunch.start(now);
      crunch.stop(now + 0.22);

      // Layer 3: High-frequency glass/debris transient only on heavy impact
      if (safeImp > 0.55) {
        const spark = ctx.createBufferSource();
        spark.buffer = this._noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(3200 + Math.random() * 800, now);
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.001, now + 0.02);
        sg.gain.linearRampToValueAtTime(0.022 * safeImp, now + 0.03);
        sg.gain.exponentialRampToValueAtTime(0.0004, now + 0.18);
        spark.connect(hp);
        hp.connect(sg);
        sg.connect(this._bus("sfx"));
        spark.start(now + 0.02);
        spark.stop(now + 0.20);
      }
    }
  }

  updateRideSound(dt, rideSeat, { listenerPos = null, flatRideEngine = null, isRaining = false, zoneId = "sunlit-meadow" } = {}) {
    const stepDt = Math.min(dt, 0.05);
    this._cheerCooldown = Math.max(0, this._cheerCooldown - stepDt);
    this._coinCooldown = Math.max(0, this._coinCooldown - stepDt);
    this._collideCooldown = Math.max(0, this._collideCooldown - stepDt);
    this._duckTimer = Math.max(0, this._duckTimer - stepDt);

    if (!this.enabled || !this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;

    // Smoothly release MusicDuck bus back to 1.0 after duck timer expires
    if (this.musicDuckBus) {
      const targetDuck = this._duckTimer > 0 ? 0.38 : 1.0;
      this.musicDuckBus.gain.setTargetAtTime(targetDuck, now, this._duckTimer > 0 ? 0.08 : 0.35);
    }

    // 0. Adaptive Lyria 3.5 BGM active? Skip legacy sine arpeggio; keep synth only as offline fallback
    const hasStudioBgm = Boolean(this._activeBgmId && this._bgmNodes[this._activeBgmId]);
    if (!hasStudioBgm) {
      const bgm = BIOME_BGM_SCALES[zoneId] || BIOME_BGM_SCALES["sunlit-meadow"];
      this._bgmTimer += stepDt;
      if (this._bgmTimer >= bgm.stepSec) {
        this._bgmTimer = 0;
        const duckScale = this._duckTimer > 0 ? 0.5 : rideSeat ? 0.65 : 1.0;
        this._playOrganNote(bgm.notes[this._bgmStep % bgm.notes.length], bgm.vol * duckScale);
        this._bgmStep++;
      }
    }

    // 1. Real CC0 City Rain Loop & Urban Seoul Ambience Loop (with synth fallback!)
    const cc0Rain = this._loopNodes.ambient_rain;
    const cc0City = this._loopNodes.ambient_crowd;
    if (cc0Rain) {
      cc0Rain.gain.gain.setTargetAtTime(isRaining ? 0.14 : 0.0001, now, 0.28);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(0.0001, now, 0.2);
    } else if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(isRaining ? 0.028 : 0.0001, now, 0.25);
    }
    if (cc0City) {
      cc0City.gain.gain.setTargetAtTime(isRaining ? 0.032 : 0.058, now, 0.35);
    }

    // 2. Active POV Ride Audio (Seoul Subway: VVVF Inverter + Rail Clack + Tunnel Resonance!)
    if (rideSeat) {
      const spd = Math.max(0, rideSeat.speedKmh || 0);
      const isUnderground = Boolean(rideSeat.underground);
      const windLevel = Math.min(0.10, (spd / 110) * (isUnderground ? 0.095 : 0.07));
      const cutoff = isUnderground ? 190 + Math.min(950, spd * 7.2) : 240 + Math.min(1650, spd * 11.0);
      this.windGain.gain.setTargetAtTime(Math.max(0.0005, windLevel), now, 0.08);
      this.windFilter.frequency.setTargetAtTime(cutoff, now, 0.08);

      // Authentic VVVF inverter traction pitch sweep (audible during P1..P4 accel or B1..B6 regen brake)
      if (this.vvvfGain && this.vvvfOsc && this.vvvfHarm && this.vvvfFilter) {
        const notch = Number(rideSeat.notch) || 0;
        const activeLoad = Math.abs(notch) > 0 && spd > 0.8;
        const baseFreq = 125 + Math.min(540, spd * 6.8);
        const harmRatio = spd < 22 ? 2.0 : spd < 46 ? 1.5 : 1.25;
        this.vvvfOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
        this.vvvfHarm.frequency.setTargetAtTime(baseFreq * harmRatio, now, 0.06);
        this.vvvfFilter.frequency.setTargetAtTime(baseFreq * 1.6, now, 0.06);
        const vVol = activeLoad ? Math.min(0.024, 0.008 + Math.abs(notch) * 0.0028) : 0.0001;
        this.vvvfGain.gain.setTargetAtTime(vVol, now, 0.08);
      }

      // Speed-proportional rail joint clack rhythm ("타닥-타닥")
      if (spd > 6) {
        const cadenceSec = Math.max(0.28, 1.35 - (spd / 90) * 0.95);
        this._clackTimer += stepDt;
        if (this._clackTimer >= cadenceSec) {
          this._clackTimer = 0;
          this.playRailClack(Math.min(0.032, 0.014 + (spd / 95) * 0.018), isUnderground);
        }
      }
      return;
    } else if (this.vvvfGain) {
      this.vvvfGain.gain.setTargetAtTime(0.0001, now, 0.08);
    }

    // 3. Spatial Proximity Soundscape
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
        const pulse = Math.abs(Math.cos(nearestRide.swingPhase || nearestRide.phase || 0));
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
    }
  }

  /** Dual-layer CC0 studio car engine (idle + high RPM crossfade) + gear shift + turbo wind! */
  updateCarEngine({ active = false, rpm01 = 0.14, speedKmh = 0, boosting = false, drifting = false, gear = "1" } = {}) {
    if (!this.ctx || !this.carEngineGain) return;
    const now = this.ctx.currentTime;
    const idleNode = this._loopNodes.car_engine_idle;
    const highNode = this._loopNodes.car_engine_high;

    if (!this.enabled || !active) {
      this.carEngineGain.gain.setTargetAtTime(0.0001, now, 0.09);
      this.driftSquealGain?.gain.setTargetAtTime(0.0001, now, 0.06);
      idleNode?.gain?.gain.setTargetAtTime(0.0001, now, 0.09);
      highNode?.gain?.gain.setTargetAtTime(0.0001, now, 0.09);
      return;
    }

    const safeRpm = Number.isFinite(rpm01) ? Math.max(0.05, Math.min(1, rpm01)) : 0.15;
    const safeKmh = Number.isFinite(speedKmh) ? Math.max(0, speedKmh) : 0;

    if (gear && gear !== this._lastGear && safeKmh > 14 && gear !== "R") {
      this._playBuffer("car_shift", { volume: 0.13, playbackRate: 1.05 });
      if (boosting || safeKmh > 78) this.playTurboBlowoff(boosting ? 0.85 : 0.5);
    }
    this._lastGear = gear;

    const hasRealEngine = Boolean(idleNode && highNode);
    if (hasRealEngine) {
      const idleVol = Math.max(0.001, (1.0 - safeRpm * 0.72) * 0.11);
      const highVol = Math.max(0.001, (safeRpm * 0.14 + (boosting ? 0.045 : 0)));
      idleNode.gain.gain.setTargetAtTime(idleVol, now, 0.06);
      idleNode.src.playbackRate.setTargetAtTime(0.84 + safeRpm * 0.55, now, 0.06);
      highNode.gain.gain.setTargetAtTime(highVol, now, 0.06);
      highNode.src.playbackRate.setTargetAtTime(0.76 + safeRpm * 0.88 + (boosting ? 0.16 : 0), now, 0.06);
    }

    // Subtle low-end harmonic sub-bass reinforcement (or primary fallback if CC0 buffers still decoding)
    const synthScale = hasRealEngine ? 0.28 : 1.0;
    const baseHz = 44 + safeRpm * 128 + (boosting ? 36 : 0);
    this.carEngineOsc.frequency.setTargetAtTime(baseHz, now, 0.05);
    this.carEngineSub.frequency.setTargetAtTime(baseHz * 2.01, now, 0.05);
    this.carEngineFilter.frequency.setTargetAtTime(220 + safeRpm * 760 + (boosting ? 580 : 0), now, 0.06);
    const vol = (0.018 + Math.min(0.032, (safeKmh / 240) * 0.026) + (boosting ? 0.014 : 0)) * synthScale;
    this.carEngineGain.gain.setTargetAtTime(vol, now, 0.06);

    if (this.windGain && this.windFilter) {
      const spd01 = Math.min(1, safeKmh / 240);
      this.windGain.gain.setTargetAtTime(boosting ? 0.046 : drifting ? 0.038 : spd01 * 0.022, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(drifting ? 1480 : 320 + spd01 * 980 + (boosting ? 480 : 0), now, 0.08);
    }
    if (this.driftSquealGain && this.driftSquealFilter) {
      const squealOn = Boolean(drifting && safeKmh > 24);
      const sLevel = squealOn ? Math.min(0.026, 0.008 + ((safeKmh - 24) / 140) * 0.018) : 0.0001;
      const sFreq = 1360 + Math.min(720, safeKmh * 4.5);
      this.driftSquealGain.gain.setTargetAtTime(sLevel, now, 0.05);
      this.driftSquealFilter.frequency.setTargetAtTime(sFreq, now, 0.06);
    }
  }

  playCarJump(isDouble = false) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._playBuffer("car_jump", { volume: 0.24, playbackRate: isDouble ? 1.24 : 1.0 });
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = isDouble ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(isDouble ? 240 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(isDouble ? 780 : 520, now + 0.16);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.042, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.20);
    osc.connect(g);
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.22);
  }

  playCarLand(impact01 = 0.5) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const safeImp = Number.isFinite(impact01) ? Math.max(0.1, Math.min(1, impact01)) : 0.5;
    this._playBuffer("car_impact", { volume: 0.12 + safeImp * 0.16, playbackRate: 0.78 + safeImp * 0.2 });
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110 + safeImp * 40, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.04 + safeImp * 0.03, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.16);
    osc.connect(g);
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.18);
  }

  playCountdownBeep(isGo = false) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (isGo) {
      this._duckTimer = 0.8;
      this._playBuffer("sfx_award", { volume: 0.14, playbackRate: 1.28 });
      [880.0, 1318.51].forEach((hz, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "triangle";
        const t0 = now + idx * 0.045;
        osc.frequency.setValueAtTime(hz, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(0.06, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.34);
        osc.connect(g);
        g.connect(this._bus("sfx"));
        osc.start(t0);
        osc.stop(t0 + 0.36);
      });
      return;
    }
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.18);
    osc.connect(g);
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.2);
  }

  playCheckpointPass(gateIdx = 0) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const idx = Math.max(0, Math.min(9, Number(gateIdx) || 0));
    this._playBuffer("sfx_pop", { volume: 0.16, playbackRate: 0.96 + idx * 0.035 });
    const now = ctx.currentTime;
    const base = 523.25 * (1 + idx * 0.045);
    [base, base * 1.498].forEach((hz, step) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + step * 0.05;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(0.045, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.24);
      osc.connect(g);
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  playBoostPad() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._duckTimer = 0.95;
    this._playBuffer("car_boost", { volume: 0.28, playbackRate: 1.24 });
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = "sawtooth";
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(380, now);
    filter.frequency.exponentialRampToValueAtTime(2800, now + 0.28);
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.32);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.05, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.42);
    osc.connect(filter);
    filter.connect(g);
    g.connect(this._bus("sfx"));
    osc.start(now);
    osc.stop(now + 0.45);
  }

  playHornGreet() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    // Friendly dual-tone Seoul car horn double-tap (A4 + C#5)
    for (const tapOffset of [0, 0.14]) {
      const t0 = now + tapOffset;
      const dur = tapOffset === 0 ? 0.095 : 0.16;
      [440.0, 554.37].forEach((hz) => {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(hz, t0);
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(1350, t0);
        g.gain.setValueAtTime(0.0008, t0);
        g.gain.linearRampToValueAtTime(0.028, t0 + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
        osc.connect(filter);
        filter.connect(g);
        g.connect(this._bus("sfx"));
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      });
    }
  }

  playRallyFinish(rank = "B") {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this._duckTimer = 2.0;
    const isTop = rank === "S" || rank === "A";
    this._playBuffer("sfx_award", { volume: 0.28, playbackRate: rank === "S" ? 1.12 : 1.0 });
    const now = ctx.currentTime;
    const notes = isTop ? [523.25, 659.25, 783.99, 1046.5] : [440.0, 554.37, 659.25];
    notes.forEach((hz, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      const t0 = now + idx * 0.085;
      osc.frequency.setValueAtTime(hz, t0);
      g.gain.setValueAtTime(0.0008, t0);
      g.gain.linearRampToValueAtTime(0.052, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + 0.48);
      osc.connect(g);
      g.connect(this._bus("sfx"));
      osc.start(t0);
      osc.stop(t0 + 0.5);
    });
  }

  /** 절차적 제트 터빈 하울 + 저역 추력 럼블 (WebAudio lazy init) */
  updateJetEngine({ active = false, speed01 = 0.4, afterburner = false, mach = 0.5 } = {}) {
    if (!this.enabled || !active) {
      if (this.ctx) {
        const now = this.ctx.currentTime;
        this.jetGain?.gain.setTargetAtTime(0.0001, now, 0.10);
        this.jetWhineGain?.gain.setTargetAtTime(0.0001, now, 0.08);
      }
      return;
    }
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (!this.jetGain) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      this.jetFilter = ctx.createBiquadFilter();
      this.jetFilter.type = "bandpass";
      this.jetFilter.Q.value = 0.65;
      this.jetGain = ctx.createGain();
      this.jetGain.gain.value = 0.0001;
      src.connect(this.jetFilter);
      this.jetFilter.connect(this.jetGain);
      this.jetGain.connect(this._bus("engine"));
      src.start();

      this.jetWhineOsc = ctx.createOscillator();
      this.jetWhineOsc.type = "sine";
      this.jetWhineGain = ctx.createGain();
      this.jetWhineGain.gain.value = 0.0001;
      this.jetWhineOsc.connect(this.jetWhineGain);
      this.jetWhineGain.connect(this._bus("engine"));
      this.jetWhineOsc.start();
    }
    const now = ctx.currentTime;
    const s = Math.max(0.05, Math.min(1.0, speed01));
    this.jetFilter.frequency.setTargetAtTime(190 + s * 620 + (afterburner ? 380 : 0), now, 0.07);
    this.jetGain.gain.setTargetAtTime(0.045 + s * 0.075 + (afterburner ? 0.065 : 0), now, 0.08);
    this.jetWhineOsc.frequency.setTargetAtTime(520 + s * 980 + (mach >= 1 ? 260 : 0), now, 0.07);
    this.jetWhineGain.gain.setTargetAtTime(0.008 + s * 0.012, now, 0.08);
  }

  playNearMissWhoosh(combo = 1) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const rate = Math.min(1.28, 0.96 + Math.min(6, combo) * 0.045);
    if (this._playBuffer("sfx_nearmiss", { volume: 0.32, playbackRate: rate, jitterPitch: 0.04, jitterVol: 0.1 })) return;
    this.playCoinCombo(combo);
  }

  playStyleBank(multiplier = 1) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    this.duckMusic(1.1, 0.52);
    const rate = Math.min(1.18, 0.98 + Math.max(0, multiplier - 1) * 0.04);
    if (this._playBuffer("sfx_style_bank", { volume: 0.30, playbackRate: rate, jitterPitch: 0.02 })) return;
    this.playCoinCombo(multiplier + 1);
  }

  playStyleBreak() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("sfx_style_break", { volume: 0.28, playbackRate: 1.0, jitterPitch: 0.04 })) return;
    this.playClick(260);
  }

  playWaypointSet() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("sfx_waypoint", { volume: 0.26, playbackRate: 1.0, jitterPitch: 0.03 })) return;
    this.playClick(760);
  }

  playCameraSnap() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("sfx_cam_snap", { volume: 0.24, playbackRate: 1.0, jitterPitch: 0.05 })) return;
    this.playClick(740);
  }

  playJetWhoosh() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    if (this._playBuffer("sfx_jet_whoosh", { volume: 0.34, playbackRate: 1.0, jitterPitch: 0.05, jitterVol: 0.08 })) return;
    this.playTurboBoost();
  }

  playSonicBoom() {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (this._lastBoomAt && now - this._lastBoomAt < 1.8) return;
    this._lastBoomAt = now;
    this.duckMusic(1.5, 0.32);
    const bus = this._bus("sfx");
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(28, now + 0.55);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.20, now + 0.025);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.65);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.7);

    if (!this._noiseBuffer) return;
    const crack = ctx.createBufferSource();
    crack.buffer = this._noiseBuffer;
    const pressure = ctx.createBiquadFilter();
    pressure.type = "bandpass";
    pressure.frequency.setValueAtTime(980, now);
    pressure.frequency.exponentialRampToValueAtTime(185, now + 0.25);
    const accents = ctx.createGain();
    accents.gain.setValueAtTime(0.001, now);
    accents.gain.linearRampToValueAtTime(0.32, now + 0.006);
    accents.gain.exponentialRampToValueAtTime(0.012, now + 0.065);
    accents.gain.linearRampToValueAtTime(0.19, now + 0.082);
    accents.gain.exponentialRampToValueAtTime(0.0005, now + 0.28);
    crack.connect(pressure).connect(accents).connect(bus);
    crack.start(now);
    crack.stop(now + 0.30);
  }

  dispose() {
    for (const entry of Object.values(this._loopNodes)) {
      try { entry?.src?.stop(); } catch {}
    }
    for (const entry of Object.values(this._bgmNodes || {})) {
      try { entry?.src?.stop(); } catch {}
    }
    this._loopNodes = {};
    this._bgmNodes = {};
    this._buffers.clear();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
