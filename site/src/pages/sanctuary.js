import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import "../styles/weeklyland.css";

import { SanctuaryAtmosphere } from "./sanctuary/SanctuaryAtmosphere.js";
import { SanctuaryChat } from "./sanctuary/SanctuaryChat.js";
import { ParkWorldState } from "./weeklyland/ParkWorldState.js";
import { TerrainAndPathEngine } from "./weeklyland/TerrainAndPathEngine.js";
import { CoasterEngine } from "./weeklyland/CoasterEngine.js";
import { FlatRideEngine } from "./weeklyland/FlatRideEngine.js";
import { AIPavilionEngine } from "./weeklyland/AIPavilionEngine.js";
import { CrowdAndAvatarEngine } from "./weeklyland/CrowdAndAvatarEngine.js";
import { ParkCameraRig } from "./weeklyland/ParkCameraRig.js";
import { ParkAudioEngine } from "./weeklyland/ParkAudioEngine.js";
import { ParkPublisher } from "./weeklyland/ParkPublisher.js";
import { ArchitectBuilder } from "./weeklyland/ArchitectBuilder.js";
import { GuestHudController } from "./weeklyland/GuestHudController.js";
import { PavilionDashboard } from "./weeklyland/PavilionDashboard.js";
import { getPoolStats } from "./weeklyland/ToonMaterials.js";
import {
  RealisticSkyEnvironment,
  setRealisticNightFactor,
  setRealisticRainWetness,
  getRealisticAssetStats,
} from "./weeklyland/RealisticPBRMaterials.js";
import { STAGE_LIST, STAGE_PALETTES, buildUnifiedParkWorld, getDominantZoneAt } from "./weeklyland/ParkThemeStages.js";
import { OpenGameCraftEngine, MISSIONS } from "./weeklyland/OpenGameCraftEngine.js";
import { SeoulLandmarkEngine } from "./weeklyland/SeoulLandmarkEngine.js";
import { SeoulSubwayEngine } from "./weeklyland/SeoulSubwayEngine.js";
import { SeoulMinimap } from "./weeklyland/SeoulMinimap.js";
import { SeoulVehicleEngine } from "./weeklyland/SeoulVehicleEngine.js";
import { installOSMLandmask, SEOUL_WORLD_SIZE } from "./weeklyland/SeoulMapData.js";
import { initAnalytics } from "../shared/analytics.js";

initAnalytics("sanctuary");

const THEME_KEY = "aiw-theme";

function initThemeToggle() {
  const btn = document.getElementById("theme-toggle");
  const sync = () => {
    const isDark = document.documentElement.dataset.theme !== "light";
    if (btn) btn.textContent = isDark ? "라이트" : "다크";
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.content = isDark ? "#080d18" : "#fcfaf6";
    });
  };
  btn?.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch {}
    sync();
  });
  sync();
}

class WeeklyLandApp {
  constructor() {
    this.canvas = document.getElementById("sanctuary-canvas");
    this.overlayLayer = document.getElementById("overlay-layer");
    if (!this.canvas) return;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bdcff);
    this.scene.fog = new THREE.FogExp2(0xc8dcf0, 0.00022);

    this.renderer = this._createRenderer(this.canvas);
    this.skyEnv = new RealisticSkyEnvironment(this.scene, this.renderer);
    this.cameraRig = new ParkCameraRig(
      this.canvas,
      this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight)
    );
    this.composer = this._createPostFX();
    this.lights = this._createLights();
    this.audio = new ParkAudioEngine();

    this.keys = { forward: false, backward: false, left: false, right: false, sprint: false, drift: false, jump: false, analogX: 0, analogY: 0 };
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.clock = new THREE.Clock();
    this._rafId = 0;
    this._presenceAccum = 0;
    this._broadcastPatchTimer = null;
    this.nearbySpot = null;
    this.hasEntered = false;
    this.activeGuestId = null;
    this.activeStageId = "sunlit-meadow";
    this.baseMeadowWorld = null;
    this._financeUiAccum = 0;
    this._zoneBannerTimer = null;
    this._rainWetness = 0;
    this._cinemaHud = false;

    // Real-time Performance Optimizer State
    this.perf = {
      preset: "high",
      autoGuard: true,
      bloom: true,
      shadows: true,
      outlines: true,
      weather: true,
      pixelRetro: false,
      guests: 0,
      fpsFrames: 0,
      fpsAccum: 0,
      currentFps: 60,
      lowFpsStreak: 0,
    };

    this.boot().catch((err) => console.error("[WeeklyLand] boot failed:", err));
  }

  _createRenderer(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || 640, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.info.autoReset = false;
    return renderer;
  }

  _createPostFX() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || 640;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.cameraRig.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.12, 0.45, 0.90);
    composer.addPass(this.bloomPass);
    return composer;
  }

  _createLights() {
    const ambientLight = new THREE.AmbientLight(0xf6f8fc, 0.26);
    const hemiLight = new THREE.HemisphereLight(0xb2d8ff, 0x3b444e, 0.46);
    const dirLight = new THREE.DirectionalLight(0xfff4e0, 2.38);
    dirLight.position.set(125, 185, 108);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 20;
    dirLight.shadow.camera.far = 420;
    const d = 95;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.035;

    this.scene.add(ambientLight, hemiLight, dirLight, dirLight.target);
    return { ambientLight, hemiLight, dirLight };
  }

  async boot() {
    const [worldRes, osmRes] = await Promise.all([
      fetch("data/park_world.json", { cache: "no-cache" }),
      fetch("data/seoul_osm_world.json", { cache: "no-cache" }).catch(() => null),
    ]);
    const rawWorld = await worldRes.json();
    const osmData = osmRes && osmRes.ok ? await osmRes.json().catch(() => null) : null;
    // Install exact baked OSM Han River / Seokchon Lake / park mask & all 43 Line 2 stations BEFORE terrain & subway build!
    if (osmData) {
      installOSMLandmask(osmData);
    }
    const unifiedWorld = buildUnifiedParkWorld(rawWorld);
    this.baseMeadowWorld = unifiedWorld;
    this.activeStageId = "gangnam-jamsil";

    this.worldState = new ParkWorldState(unifiedWorld);
    this.publisher = new ParkPublisher(this.worldState);

    if (this.publisher.isLocalDev()) {
      const draft = await this.worldState.loadDraft().catch(() => null);
      if (draft && draft.schemaVersion >= 6 && draft.parkMeta?.seoulScale === SEOUL_WORLD_SIZE) {
        this.worldState.data = draft;
        this.worldState.dirty = true;
      }
    }

    const snap = this.worldState.getSnapshot();
    this.cameraRig.setWorldSize(snap.terrain?.size || SEOUL_WORLD_SIZE);
    this.terrain = new TerrainAndPathEngine(this.scene, snap.terrain, snap.paths);
    this.seoul = new SeoulLandmarkEngine(this.scene, this.terrain, osmData);
    this.vehicle = new SeoulVehicleEngine(this.scene, this.terrain, {
      osmBuildings: this.seoul?.osmBuildings || [],
      extraColliders: this.seoul?.landmarkColliders || [],
      onJump: (isDouble, pos) => {
        this.audio.playCarJump(isDouble);
        this.craft?.feedback(isDouble ? "medium" : "small", pos, isDouble ? "AIR BOOST JUMP!" : "RAY JUMP!");
      },
      onLand: (impact01, pos) => {
        this.audio.playCarLand(impact01);
        if (impact01 > 0.35) this.cameraRig.addTrauma(Math.min(0.45, impact01 * 0.42));
        this.craft?.spawnDustPuff(pos, 6);
      },
      onBoostStart: (pos) => {
        this.audio.playTurboBoost();
        this.cameraRig.addTrauma(0.22);
        this.craft?.feedback("medium", pos, "NITRO BOOSTER!");
      },
      onDriftBoost: (pos) => {
        this.audio.playTurboBoost();
        this.cameraRig.addTrauma(0.18);
        this.craft?.feedback("medium", pos, "DRIFT MINI-BOOST!");
        this.hud?.showToast("⚡ 드리프트 탈출 미니부스트! (+12% 니트로)", 1800);
      },
      onCollide: (impact) => {
        if (impact > 8) {
          this.cameraRig.addTrauma(Math.min(0.28, impact * 0.012));
          this.audio.playCarCollide(Math.min(1, impact / 24));
        }
      },
      onWaterSplash: (pos) => {
        this.audio.playCarLand(0.9);
        this.cameraRig.addTrauma(0.32);
        this.craft?.spawnDustPuff(pos, 10);
        this.hud?.showToast("🌊 한강·호수에 빠졌습니다! 안전 도로로 리스폰합니다...", 1800);
      },
      onWaterRespawn: () => {
        this.audio.playClick(780);
        this.hud?.showToast("안전 도로로 리스폰 완료!", 1800);
      },
    });
    this._carHudHold = { boost: false, drift: false, jumpPulse: false };
    this.subway = new SeoulSubwayEngine(this.scene, this.terrain, {
      onStationAnnounce: (lineId, lineNo, stn) => {
        if (this.crowd?.player?.riding?.id === lineId) {
          this.audio.playSubwayStationChime();
          this.hud?.showToast(`🚇 이번 역은 ${lineNo} [${stn.name}] 입니다. [하차]로 내릴 수 있습니다.`, 2600);
        }
      },
    });
    this.coaster = new CoasterEngine(this.scene, this.terrain);
    this.flatRide = new FlatRideEngine(this.scene, this.terrain);
    this.pavilion = new AIPavilionEngine(this.scene, this.terrain);
    this.crowd = new CrowdAndAvatarEngine(this.scene, this.terrain, this.overlayLayer, { initialGuests: 0 });
    this.dashboard = new PavilionDashboard(this.pavilion);

    this.coaster.syncAll([]);
    this.flatRide.syncAll([], []);
    this.pavilion.syncAll(snap.pavilions);

    this.minimap = new SeoulMinimap({
      canvasId: "wl-minimap-canvas",
      onTeleport: (tx, tz, label) => this.teleportTo(tx, tz, label),
      onBoardSubway: (lineId) => this.boardAttraction("subway", lineId),
    });
    if (this.seoul?.osmBuildings?.length) {
      this.minimap.setOSMBuildings(this.seoul.osmBuildings);
    }

    const entrance = snap.parkMeta?.entrance || { x: 487.3, z: 622.7 };
    this.crowd.setSpawnPosition(entrance.x, entrance.z, -Math.PI * 0.38);
    this.crowd.setParkWorldContext(snap);
    this.crowd.setGuestLimit(0);
    if (this.crowd?.player?.root) this.crowd.player.root.visible = false;
    this.crowd.onPayment = () => {
      this.audio.playCoinChime();
      this._updateFinanceUi();
    };
    this.crowd.setSolidColliders(
      (snap.pavilions || []).map((p) => ({ x: Number(p.x), z: Number(p.z), radius: 3.8 }))
    );
    this.crowd.onPlayerJump = (pos, isDouble) => {
      this.audio.playJump(isDouble);
      this.craft?.feedback("small", pos, isDouble ? "AIR HOP!" : "");
    };
    this.crowd.onPlayerLand = (pos) => {
      this.audio.playLand();
      this.craft?.spawnDustPuff(pos, 4);
    };
    this.crowd.onPlayerStep = (pos) => {
      this.craft?.spawnDustPuff(pos, 2);
    };

    this.craft = new OpenGameCraftEngine(this.scene, this.terrain, this.overlayLayer, {
      onCameraTrauma: (amount) => this.cameraRig.addTrauma(amount),
      onCoinSound: (combo) => this.audio.playCoinCombo(combo),
      onTurboSound: () => this.audio.playTurboBoost(),
      onRewardWon: (won) => {
        this.crowd.economy.balance += won;
        this.crowd.economy.totalRevenue += won;
        this._updateFinanceUi();
      },
      onMissionComplete: (mDef) => {
        this.audio.playMissionFanfare();
        this.hud?.showToast(`미션 달성 [${mDef.title}]! +₩${mDef.rewardWon.toLocaleString("ko-KR")}`, 3600);
      },
      onVipUnlocked: () => {
        this.crowd.setPlayerVipCrown(true);
        this.hud?.showToast("위클리 서울 6대 미션 올클리어! 황금 VIP 왕관이 장착되었습니다!", 4500);
      },
      onQuestChange: (stats) => this._updateQuestUi(stats),
    });
    if (this.craft.getStats().vipUnlocked) {
      this.crowd.setPlayerVipCrown(true);
    }
    this.vehicle.enterCar(entrance.x, entrance.z, -Math.PI * 0.38);
    this.cameraRig.setMode("car_chase");
    this.cameraRig.focus.set(entrance.x, 1.0, entrance.z);
    this.cameraRig.targetFocus.set(entrance.x, 1.0, entrance.z);
    this.cameraRig.azimuth = -Math.PI * 0.38 + Math.PI;
    this.cameraRig.targetAzimuth = -Math.PI * 0.38 + Math.PI;
    this.cameraRig.distance = 5.45;
    this.cameraRig.targetDistance = 5.45;
    this.cameraRig.pitch = 0.155;
    this.cameraRig.targetPitch = 0.155;

    this.atmosphere = new SanctuaryAtmosphere(this.scene, this.lights, {}, {
      onFestivalEvent: (ev) => this._handleFestivalEvent(ev),
    });
    this.atmosphere.setTimeMode("zone");
    this.atmosphere.setSeasonMode("zone");

    this.hud = new GuestHudController({
      onBoardRide: (kind, id) => this.boardAttraction(kind, id),
      onOpenPavilion: (key) => this.openPavilion(key),
      onSetCameraMode: (mode) => this.setCameraMode(mode),
      onLeaveRide: () => this.leaveAttraction(),
      onToggleDrone: () => this.toggleDroneCamera(),
      onToggleArchitect: () => this.toggleArchitectMode(),
      onChangeAvatar: () => this.cycleSeoulCar(),
      onToggleAudio: () => this.audio.toggle(),
      onTurboBoost: () => this._triggerCoasterTurbo(),
    });

    this.architect = new ArchitectBuilder({
      scene: this.scene,
      canvas: this.canvas,
      cameraRig: this.cameraRig,
      worldState: this.worldState,
      terrainEngine: this.terrain,
      coasterEngine: this.coaster,
      flatRideEngine: this.flatRide,
      publisher: this.publisher,
      audio: this.audio,
      onToast: (msg) => this.hud.showToast(msg),
    });

    this.chat = new SanctuaryChat({
      onPeerUpdate: () => {
        this.hud.updateParkStat(1 + this.chat.peers.size, this.vehicle?.getTelemetry?.()?.aiTrafficCount || 0);
      },
      onPeerLeave: (clientId) => {
        this.crowd.removeRemotePeer(clientId);
        this.hud.updateParkStat(1 + this.chat.peers.size, this.vehicle?.getTelemetry?.()?.aiTrafficCount || 0);
      },
      onSelfPublicChat: (text) => this.crowd.showPlayerChatBubble(text),
      onPeerPublicChat: (clientId, text) => this.crowd.showRemotePeerChatBubble(clientId, text),
      onCommand: (cmd, arg) => this._handleChatCommand(cmd, arg),
      onRemoteFx: (fx) => this._handleRemoteFx(fx),
    });
    // Start multi-user Triple-Transport lobby (Nostr WSS Relays + Trystero WebRTC + BroadcastChannel)!
    this.chat.start();
    if (window.innerWidth <= 768) {
      this.chat.setCollapsed(true);
    }
    const pInit = this.crowd.player;
    this.chat.broadcastState({
      classKey: pInit.classKey,
      x: pInit.position.x,
      y: pInit.position.y,
      z: pInit.position.z,
      facing: pInit.facing,
      action: "Idle",
      zone: "여의도 · 한강공원 정문",
      riding: null,
    }, true, true);

    this._bindWorldEvents();
    this._bindAtmosphereButtons();
    this._bindPerfOptimizer();
    this._bindVehicleControls();
    this._bindInteractPrompt();
    this._bindStageSelector();
    this._bindFinancePanel();
    this._bindQuestPanel();
    this._bindWelcomeGate();
    this._bindGuestCard();
    this._bindMobileControls();
    this._bindKeyboardAndPick();
    this._bindResize();

    this._updateFinanceUi();
    this._updateQuestUi();
    this._installOpenGameHarness();
    this.hud.updateParkStat(1, this.vehicle?.getTelemetry?.()?.aiTrafficCount || 0);

    this.architect.loadPresets();
    this.pavilion.loadArchiveData().then(() => {
      const hl = this.pavilion.getLiveParkHighlights();
      this.flatRide.updateBillboardData(hl);
      this.crowd.setGuestReactionLines(hl.guestLines);
    });

    if (new URLSearchParams(window.location.search).get("architect") === "1") {
      this._enterPark("drive");
      this.toggleArchitectMode(true);
    }

    this._loop();
  }

  _bindStageSelector() {
    this._renderStageCards("wl-welcome-stage-grid", false);
    this._renderStageCards("wl-stage-modal-grid", true);
    this._syncRealmUi(this.activeStageId);

    const modal = document.getElementById("wl-stage-modal");
    document.getElementById("btn-wl-stage")?.addEventListener("click", () => {
      const fin = document.getElementById("wl-finance-popover");
      if (fin) fin.hidden = true;
      if (modal) modal.hidden = !modal.hidden;
    });
    document.getElementById("btn-stage-close")?.addEventListener("click", () => {
      if (modal) modal.hidden = true;
    });
    modal?.addEventListener("click", (ev) => {
      if (ev.target === modal) modal.hidden = true;
    });

    // Interactive cardinal compass pins inside World Map modal
    document.querySelectorAll("[data-compass-zone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const zid = btn.dataset.compassZone;
        this.travelToRealm(zid);
        if (modal) modal.hidden = true;
      });
    });
  }

  _renderStageCards(containerId, closeOnSelect) {
    const grid = document.getElementById(containerId);
    if (!grid) return;
    grid.innerHTML = STAGE_LIST.map(
      (st) => `
      <button type="button" class="wl-stage-card ${st.id === this.activeStageId ? "is-active" : ""}" data-stage-id="${st.id}">
        <div class="wl-stage-card-head">
          <span class="wl-stage-card-title">
            <span class="wl-stage-swatch" style="background:${st.accentHex || "#fb923c"}"></span>
            <span>${st.name}</span>
          </span>
          <span class="wl-stage-badge">${st.direction || st.badge}</span>
        </div>
        <span class="wl-stage-desc">${st.subtitle}</span>
      </button>`
    ).join("");

    grid.querySelectorAll("[data-stage-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const sid = btn.dataset.stageId;
        this.travelToRealm(sid, { silent: !this.hasEntered });
        if (closeOnSelect) {
          const modal = document.getElementById("wl-stage-modal");
          if (modal) modal.hidden = true;
        }
      });
    });
  }

  /**
   * Seamless Fast-Travel across the ONE Unified 520m Continent (no map reload or reset!).
   * Players can also walk/fly naturally across bridges between all 4 themed realms.
   */
  travelToRealm(zoneId, { silent = false } = {}) {
    const pal = STAGE_PALETTES[zoneId];
    if (!pal) return;
    if (this.crowd.player.riding) this.leaveAttraction();
    if (this.activeGuestId) this._closeGuestCard();

    const sp = pal.spawn || pal.center || { x: 0, z: 118, facing: Math.PI };
    this.crowd.clearPlayerMoveTarget();
    this.crowd.setSpawnPosition(sp.x, sp.z, sp.facing ?? Math.PI);
    if (this.vehicle?.active) {
      this.vehicle.teleportTo(sp.x, sp.z, sp.facing ?? Math.PI);
    }

    const gy = this.terrain ? Math.max(this.terrain.waterLevel + 0.2, this.terrain.getHeightAt(sp.x, sp.z)) : 0;
    const lookX = pal.center?.x ?? sp.x;
    const lookZ = pal.center?.z ?? (sp.z - 10);
    const camAz = Math.atan2(sp.x - lookX, sp.z - lookZ);

    if (this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect") {
      this.cameraRig.focusOn(new THREE.Vector3(lookX, gy + 6, lookZ), 82);
    } else {
      this.cameraRig.focus.set(sp.x, gy + 2.2, sp.z);
      this.cameraRig.targetFocus.set(sp.x, gy + 2.2, sp.z);
      this.cameraRig.azimuth = camAz;
      this.cameraRig.targetAzimuth = camAz;
    }

    this._onEnterRealm(zoneId, { fromFastTravel: true, silent });
    this._syncCarHudVisibility();
  }

  teleportTo(x, z, label = "") {
    if (this.crowd.player.riding) this.leaveAttraction();
    if (this.activeGuestId) this._closeGuestCard();
    const bound = (this.terrain?.size || SEOUL_WORLD_SIZE) * 0.5 - 30;
    const cx = THREE.MathUtils.clamp(Number(x) || 0, -bound, bound);
    const cz = THREE.MathUtils.clamp(Number(z) || 0, -bound, bound);
    this.crowd.clearPlayerMoveTarget();
    this.crowd.setSpawnPosition(cx, cz, Math.PI);
    if (this.vehicle?.active) {
      this.vehicle.teleportTo(cx, cz, Math.PI);
    }
    const gy = this.terrain?.getWalkableHeightAt?.(cx, cz) ?? 0;
    if (this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect") {
      this.cameraRig.focusOn(new THREE.Vector3(cx, gy + 12, cz), 130);
    } else {
      this.cameraRig.focus.set(cx, gy + 1.8, cz);
      this.cameraRig.targetFocus.set(cx, gy + 1.8, cz);
    }
    this._syncCarHudVisibility();
    const zone = getDominantZoneAt(cx, cz, this.activeStageId);
    if (zone.zoneId !== this.activeStageId) {
      this._onEnterRealm(zone.zoneId, { fromFastTravel: false, silent: false });
    }
    if (label) {
      this.audio.playClick(740);
      this.hud?.showToast(`📍 ${label} 지점으로 이동했습니다.`, 2400);
    }
  }

  _bindQuestPanel() {
    const pop = document.getElementById("wl-quest-popover");
    document.getElementById("btn-wl-quest")?.addEventListener("click", () => {
      const fin = document.getElementById("wl-finance-popover");
      if (fin) fin.hidden = true;
      if (!pop) return;
      pop.hidden = !pop.hidden;
      if (!pop.hidden) this._updateQuestUi();
    });
    document.getElementById("btn-quest-close")?.addEventListener("click", () => {
      if (pop) pop.hidden = true;
    });
  }

  _updateQuestUi(statsArg = null) {
    if (!this.craft) return;
    const st = statsArg || this.craft.getStats();
    const badge = document.getElementById("wl-quest-badge");
    if (badge) badge.textContent = `★ ${st.score.toLocaleString("ko-KR")} · ${st.missionsCompleted}/${st.totalMissions}`;

    const pop = document.getElementById("wl-quest-popover");
    if (!pop || pop.hidden) return;
    const setT = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setT("wl-quest-score", st.score.toLocaleString("ko-KR"));
    setT("wl-quest-combo", `x${Math.max(st.combo, st.maxCombo)}`);
    setT("wl-quest-coins", `${st.coinsCollected} / ${st.totalCoins}`);
    setT("wl-quest-emblems", `${st.emblemsCollected} / ${st.totalEmblems}`);

    const listEl = document.getElementById("wl-quest-missions");
    if (listEl) {
      const done = new Set(st.completedMissionIds || []);
      listEl.innerHTML = MISSIONS.map((m) => {
        const isDone = done.has(m.id);
        return `
          <div class="wl-quest-item ${isDone ? "is-done" : ""}">
            <span class="wl-quest-check">${isDone ? "✓" : "○"}</span>
            <div>
              <div class="wl-quest-title">${m.title} (+₩${m.rewardWon.toLocaleString("ko-KR")})</div>
              <div class="wl-quest-desc">${m.desc}</div>
            </div>
          </div>`;
      }).join("");
    }
    const vipEl = document.getElementById("wl-quest-vip");
    if (vipEl) {
      vipEl.classList.toggle("is-unlocked", Boolean(st.vipUnlocked));
      vipEl.textContent = st.vipUnlocked
        ? "★ VIP 달성 완료! 아바타 황금 왕관이 장착되었습니다."
        : "미션 6종 모두 완료 시 아바타 황금 VIP 왕관 해제!";
    }
  }

  _triggerCoasterTurbo() {
    if (!this.craft || !this.crowd?.player?.riding) return false;
    if (this.crowd.player.riding.kind !== "coaster" && this.crowd.player.riding.kind !== "subway") return false;
    const seat = this.subway?.getSeatState(this.crowd.player.riding.id, 0, this.crowd.player.riding.carIndex || 0);
    const ok = this.craft.triggerCoasterBoost(seat?.position || this.crowd.player.position);
    if (ok) {
      this.hud.showToast("🚇 서울 전철 급행 부스트 가동! 최고 속도로 한강·도심을 질주합니다!", 2200);
    }
    return ok;
  }

  _installOpenGameHarness() {
    const app = this;
    window.__omGame = {
      getStats() {
        const info = app.renderer?.info?.render || {};
        const craftStats = app.craft?.getStats() || {};
        return {
          fps: app.perf?.currentFps || 60,
          drawCalls: info.calls || 0,
          triangles: info.triangles || 0,
          activeStageId: app.activeStageId,
          seoulMode: "Seoul-Realistic-PBR-OSM-3D",
          seoulScaleM: app.terrain?.size || SEOUL_WORLD_SIZE,
          seoulLandmarks: app.seoul?.landmarkCount || 0,
          osmBuildings: app.seoul?.osmBuildings?.length || 0,
          urbanBlocks: app.seoul?.urbanBlockCount || 0,
          subwayLineCount: app.subway?.instances?.size || 0,
          line2Stations: app.subway?.instances?.get("subway-line-2")?.def?.stations?.length || 0,
          vehicle: app.vehicle?.getTelemetry?.() || null,
          opengameAssets: getRealisticAssetStats(),
          jumpRampsCount: 0,
          rideCount: app.flatRide?.rides?.size || 0,
          coasterCount: app.coaster?.instances?.size || 0,
          minimapReady: Boolean(app.minimap?.canvas),
          guestCount: app.crowd?.getGuestCount?.() || 0,
          audioEnabled: Boolean(app.audio?.enabled),
          audioStats: app.audio?.getAudioStats?.() || null,
          rainWetness: Number((app._rainWetness || 0).toFixed(2)),
          kinematics: app.crowd?.getKinematicsTelemetry?.() || { finiteCoords: true },
          ...craftStats,
        };
      },
      runSelfTests() {
        const kin = app.crowd?.getKinematicsTelemetry?.() || { finiteCoords: false };
        const camPos = app.cameraRig?.camera?.position;
        const craftStats = app.craft?.getStats() || {};
        const carTele = app.vehicle?.getTelemetry?.() || {};
        const ogAssets = getRealisticAssetStats();
        const paths = app.worldState?.getSnapshot?.()?.paths || [];
        const minRoadW = paths.length ? Math.min(...paths.map((p) => Number(p.width) || 0)) : 0;
        const overflowX = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const checks = [
          { name: "player_finite_coords", pass: Boolean(kin.finiteCoords) },
          { name: "camera_finite_coords", pass: Boolean(camPos && Number.isFinite(camPos.x) && Number.isFinite(camPos.y) && Number.isFinite(camPos.z)) },
          { name: "rides_removed", pass: (app.flatRide?.rides?.size || 0) === 0 && (app.coaster?.instances?.size || 0) === 0 },
          { name: "subway_lines_active", pass: (app.subway?.instances?.size || 0) >= 4 },
          { name: "line2_43_stations_active", pass: (app.subway?.instances?.get("subway-line-2")?.def?.stations?.length || 0) === 43 },
          { name: "seoul_landmarks_loaded", pass: (app.seoul?.landmarkCount || 0) >= 45 },
          { name: "osm_buildings_loaded", pass: (app.seoul?.osmBuildings?.length || 0) >= 8000 },
          { name: "urban_blocks_populated", pass: (app.seoul?.urbanBlockCount || 0) >= 8000 },
          { name: "minimap_ready", pass: Boolean(app.minimap?.canvas) },
          { name: "seoul_vehicle_ready", pass: Boolean(carTele.finiteCoords) },
          { name: "blender_cars_loaded", pass: (carTele.blenderModelsLoaded || 0) >= 5 },
          {
            name: "opengame_realistic_assets_loaded",
            pass:
              (ogAssets.hdriLoaded || 0) >= 1 &&
              (ogAssets.facadeMapsLoaded || 0) >= 4 &&
              (ogAssets.pbrGroundLoaded || 0) >= 2 &&
              (ogAssets.propsLoaded || 0) >= 3 &&
              (ogAssets.opengameKitsLoaded || 0) >= 1,
            ogAssets,
          },
          { name: "ai_traffic_active", pass: (carTele.aiTrafficCount || 0) >= 25 },
          {
            name: "walking_mode_removed",
            pass:
              app.cameraRig?.mode !== "guest_third" &&
              (app.crowd?.getGuestCount?.() || 0) === 0 &&
              !document.getElementById("btn-wl-enter-walk") &&
              !document.getElementById("btn-car-exit") &&
              !document.getElementById("btn-wl-drive-toggle"),
          },
          { name: "wide_roads_active", pass: paths.length >= 16 && minRoadW >= 9.5 },
          { name: "no_jump_ramps", pass: !app.vehicle?._ramps?.length },
          { name: "collectibles_finite", pass: Boolean(craftStats.collectiblesFinite) },
          { name: "collectibles_count", pass: (craftStats.totalCoins || 0) === 24 && (craftStats.totalEmblems || 0) === 4 },
          { name: "missions_count", pass: (craftStats.totalMissions || 0) === 6 },
          { name: "no_horizontal_overflow", pass: overflowX <= 1, overflowX },
        ];
        return {
          ok: checks.every((c) => c.pass),
          checks,
        };
      },
    };
  }

  /**
   * Triggered automatically when walking, riding, or flying across a biome border (or via fast travel).
   */
  _onEnterRealm(zoneId, { fromFastTravel = false, silent = false } = {}) {
    const pal = STAGE_PALETTES[zoneId];
    if (!pal) return;
    const changed = this.activeStageId !== zoneId;
    this.activeStageId = zoneId;
    this._syncRealmUi(zoneId);
    this._syncAtmoLabels();
    this.craft?.recordRealmVisit(zoneId, this.crowd?.player?.position);

    if (silent) return;
    if (changed || fromFastTravel) {
      this.audio.playZoneTransitionChime(zoneId);
      this._showZoneBanner(pal);
      if (fromFastTravel) {
        this.hud.showToast(`'${pal.name}' 권역으로 빠른 이동했습니다! 넓은 4~6차선 서울 도로를 자유롭게 질주하세요.`, 3400);
      }
    }
  }

  _syncRealmUi(zoneId) {
    const pal = STAGE_PALETTES[zoneId] || STAGE_PALETTES["sunlit-meadow"];
    const shell = document.querySelector(".wl-stage-shell");
    if (shell) shell.style.setProperty("--wl-zone-accent", pal.accentHex || "#ff7657");

    const btnLabel = document.getElementById("wl-stage-btn-label");
    if (btnLabel) btnLabel.textContent = pal.shortName || pal.name;
    const btnDot = document.getElementById("wl-stage-btn-dot");
    if (btnDot) btnDot.style.background = pal.accentHex || "#ff7657";

    document.querySelectorAll("[data-stage-id]").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.stageId === zoneId);
    });
    document.querySelectorAll("[data-compass-zone]").forEach((el) => {
      el.classList.toggle("is-active", el.dataset.compassZone === zoneId);
    });
    const finStage = document.getElementById("wl-fin-stage-name");
    if (finStage) finStage.textContent = `위클리 서울 · 현재: ${pal.name}`;
    this.chat?.updateZoneLabel(pal.name);
  }

  _showZoneBanner(pal) {
    const banner = document.getElementById("wl-zone-banner");
    const badge = document.getElementById("wl-zone-banner-badge");
    const title = document.getElementById("wl-zone-banner-title");
    const sub = document.getElementById("wl-zone-banner-sub");
    if (!banner || !title) return;
    if (badge) badge.textContent = `${pal.badge} · ${pal.direction}`;
    title.textContent = pal.name;
    if (sub) sub.textContent = pal.subtitle;
    banner.style.setProperty("--wl-zone-accent", pal.accentHex || "#ff7657");
    banner.hidden = false;
    banner.classList.remove("is-showing");
    void banner.offsetWidth;
    banner.classList.add("is-showing");
    clearTimeout(this._zoneBannerTimer);
    this._zoneBannerTimer = setTimeout(() => {
      banner.classList.remove("is-showing");
      setTimeout(() => {
        if (!banner.classList.contains("is-showing")) banner.hidden = true;
      }, 380);
    }, 3200);
  }

  _bindFinancePanel() {
    const pop = document.getElementById("wl-finance-popover");
    document.getElementById("btn-wl-finance")?.addEventListener("click", () => {
      if (!pop) return;
      pop.hidden = !pop.hidden;
      if (!pop.hidden) this._updateFinanceUi();
    });
    document.getElementById("btn-fin-close")?.addEventListener("click", () => {
      if (pop) pop.hidden = true;
    });

    const bindPrice = (inputId, labelId, key) => {
      const el = document.getElementById(inputId);
      const lbl = document.getElementById(labelId);
      el?.addEventListener("input", () => {
        const v = Number(el.value);
        if (lbl) lbl.textContent = `₩${v.toLocaleString()}`;
        this.crowd.setEconomyPrices({ [key]: v });
      });
    };
    bindPrice("wl-price-coaster", "wl-price-coaster-lbl", "coasterPrice");
    bindPrice("wl-price-ride", "wl-price-ride-lbl", "ridePrice");
    bindPrice("wl-price-snack", "wl-price-snack-lbl", "snackPrice");
  }

  _updateFinanceUi() {
    if (!this.crowd) return;
    const eco = this.crowd.getEconomySnapshot();
    const topBal = document.getElementById("wl-finance-balance");
    if (topBal) topBal.textContent = `₩${eco.balance.toLocaleString()}`;

    const pop = document.getElementById("wl-finance-popover");
    if (!pop || pop.hidden) return;

    const setT = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setT("wl-fin-stage-name", `위클리 서울 · 현재: ${STAGE_PALETTES[this.activeStageId]?.name || "여의도 · 한강공원"}`);
    setT("wl-fin-balance", `₩${eco.balance.toLocaleString()}`);
    setT("wl-fin-revenue", `₩${eco.totalRevenue.toLocaleString()}`);
    setT("wl-fin-sales", `${eco.ticketsSold}매 · ${eco.snacksSold}건`);
    setT("wl-fin-riders", `${eco.ridingNow}명 · ${eco.queuingNow}명`);

    const listEl = document.getElementById("wl-fin-top-rides");
    if (listEl) {
      if (!eco.topRides.length) {
        listEl.innerHTML = `<span class="wl-fin-empty">AI 손님들이 곧 첫 티켓을 구매하고 탑승합니다…</span>`;
      } else {
        listEl.innerHTML = eco.topRides
          .map(
            (r, i) => `
          <div class="wl-fin-top-row">
            <span>${i + 1}. ${r.name} (${r.riders}명)</span>
            <strong>₩${r.revenue.toLocaleString()}</strong>
          </div>`
          )
          .join("");
      }
    }
  }

  _bindWelcomeGate() {
    document.getElementById("btn-wl-enter-park")?.addEventListener("click", () => this._enterPark("drive"));
    document.getElementById("btn-wl-enter-night")?.addEventListener("click", () => this._enterPark("night_drive"));
    document.getElementById("btn-wl-enter-drone")?.addEventListener("click", () => this._enterPark("drone"));
  }

  _toggleCinemaHud() {
    this._cinemaHud = !this._cinemaHud;
    const shell = document.querySelector(".wl-stage-shell");
    if (shell) shell.classList.toggle("is-cinema-hud", this._cinemaHud);
    const hint = document.getElementById("wl-cinema-hint");
    if (hint) hint.hidden = !this._cinemaHud;
  }

  _enterPark(mode = "drive") {
    if (this.hasEntered) return;
    this.hasEntered = true;
    const modal = document.getElementById("wl-welcome-modal");
    if (modal) modal.hidden = true;
    this.audio.playClick(720);

    const pal = STAGE_PALETTES[this.activeStageId] || STAGE_PALETTES["sunlit-meadow"];
    const center = pal.center || { x: 24, z: 214 };

    if (mode === "drone") {
      this.toggleDriveMode(false, { silent: true });
      this.cameraRig.setMode("drone");
      this.cameraRig.focusOn(new THREE.Vector3(center.x, 6, center.z), 108);
      this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
      this.hud.showToast("드론 시점으로 위클리 서울에 입장했습니다! WASD로 비행하거나 [드론] 버튼으로 드라이브 복귀하세요.", 4200);
    } else {
      if (mode === "night_drive") {
        this.atmosphere.setTimeMode("night");
        this._syncAtmoLabels();
      }
      this.toggleDriveMode(true, { silent: true });
      this.hud.showToast(
        mode === "night_drive"
          ? "🌙 야간 서울 프리런 출격! WASD 주행 · Q 드리프트 · Shift 부스터 · C 차량교체 · Backspace UI 숨김"
          : "🏎️ 위클리 서울 PBR 드라이브 출격! WASD 주행 · Q 드리프트 · Space 점프 · Shift 부스터 · Backspace UI 숨김",
        4800
      );
    }
    this._showZoneBanner(pal);
    this.chat?.updateZoneLabel(pal.name);
    const mobPad = document.getElementById("wl-mobile-pad");
    if (mobPad && mode !== "drone") mobPad.hidden = false;
    this.canvas.focus?.();
  }

  _bindVehicleControls() {
    document.getElementById("btn-wl-car-cycle")?.addEventListener("click", () => this.cycleSeoulCar());
    document.getElementById("btn-car-swap")?.addEventListener("click", () => this.cycleSeoulCar());

    const bindHoldBtn = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const setOn = (on) => { this._carHudHold[key] = on; };
      el.addEventListener("pointerdown", (e) => { e.stopPropagation(); setOn(true); });
      el.addEventListener("pointerup", () => setOn(false));
      el.addEventListener("pointerleave", () => setOn(false));
      el.addEventListener("pointercancel", () => setOn(false));
    };
    bindHoldBtn("btn-car-nitro", "boost");
    bindHoldBtn("btn-mob-boost", "boost");
    bindHoldBtn("btn-car-drift", "drift");
    bindHoldBtn("btn-mob-drift", "drift");

    document.getElementById("btn-car-jump")?.addEventListener("click", () => {
      if (this.vehicle?.active) this._carHudHold.jumpPulse = true;
    });
  }

  toggleDriveMode(forceDrive, { silent = false } = {}) {
    if (!this.vehicle) return;
    const next = typeof forceDrive === "boolean" ? forceDrive : true;
    if (next) {
      if (this.worldState.mode === "architect") {
        this.worldState.setMode("guest");
        this.architect.setActive(false);
      }
      if (this.crowd.player.riding) {
        const prev = this.crowd.player.riding;
        this.subway?.setRideBoost(prev.id, 1.0);
        const dropPos = this.subway ? this.subway.getStationPosition(prev.id) : new THREE.Vector3(28, 1, 276);
        this.crowd.leaveRide(dropPos);
        this.hud.updateRideTelemetry(null);
      }
      const p = this.crowd.player.position;
      this.vehicle.enterCar(p.x, p.z, this.vehicle.state.heading || Math.PI);
      if (this.crowd?.player?.root) this.crowd.player.root.visible = false;
      this.cameraRig.setMode("car_chase");
      this.cameraRig.targetAzimuth = this.vehicle.state.heading + Math.PI;
      this.cameraRig.azimuth = this.cameraRig.targetAzimuth;
      if (!silent) {
        this.audio.playClick(760);
        this.hud.showToast(`🏎️ ${this.vehicle.spec.name} 탑승! Space 유압점프 · Shift 부스터 · C 차량교체`, 3200);
      }
    } else {
      if (this.vehicle.active) {
        const dropPos = this.vehicle.exitCar();
        this.crowd.setSpawnPosition(dropPos.x, dropPos.z, Math.PI);
      }
      if (this.crowd?.player?.root) this.crowd.player.root.visible = false;
      this.audio.updateCarEngine({ active: false });
    }
    this._syncCarHudVisibility();
    this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
  }

  cycleSeoulCar() {
    if (!this.vehicle) return;
    const spec = this.vehicle.cycleCar(1);
    const lbl = document.getElementById("wl-car-cycle-label");
    if (lbl) lbl.textContent = spec.name.split(" ")[0];
    const avLbl = document.getElementById("wl-avatar-label");
    if (avLbl) avLbl.textContent = spec.name;
    this.audio.playClick(820);
    if (!this.vehicle.active && this.hasEntered) {
      this.toggleDriveMode(true, { silent: true });
    }
    this.hud.showToast(`🚗 차고 변경: ${spec.name} — ${spec.subtitle}`, 2600);
  }

  _syncCarHudVisibility() {
    const active = Boolean(this.hasEntered && this.vehicle?.active && this.cameraRig.mode === "car_chase");
    const hud = document.getElementById("wl-car-hud");
    if (hud) hud.hidden = !active;
    const mobBoost = document.getElementById("btn-mob-boost");
    if (mobBoost) mobBoost.hidden = !active;
    const mobDrift = document.getElementById("btn-mob-drift");
    if (mobDrift) mobDrift.hidden = !active;
  }

  _updateCarHud(tele) {
    if (!tele || !tele.active) return;
    const hud = document.getElementById("wl-car-hud");
    if (hud) {
      hud.classList.toggle("is-boosting", Boolean(tele.boosting));
      hud.classList.toggle("is-drifting", Boolean(tele.drifting && !tele.inWater));
      hud.classList.toggle("is-in-water", Boolean(tele.inWater));
    }
    const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setT("wl-car-kmh", String(tele.kmh));
    setT("wl-car-gear", tele.inWater ? "W" : tele.gear);
    setT("wl-car-nitro-pct", `${tele.nitro}%`);
    setT("wl-car-limit", `LIM ${tele.speedLimitKmh}`);
    const rpmFill = document.getElementById("wl-car-rpm-fill");
    if (rpmFill) rpmFill.style.width = `${Math.round(tele.rpm01 * 100)}%`;
    const nitroFill = document.getElementById("wl-car-nitro-fill");
    if (nitroFill) nitroFill.style.width = `${tele.nitro}%`;
    const status = document.getElementById("wl-car-status");
    if (status) {
      status.textContent = tele.inWater
        ? `🌊 침수! 리스폰 ${tele.respawnSec.toFixed(1)}s`
        : tele.driftBoostActive
          ? "⚡ DRIFT BOOST!"
          : tele.boosting
            ? `🔥 BOOST (최대 ${tele.boostLimitKmh})`
            : !tele.grounded
              ? `✈️ AIR ${tele.airTime.toFixed(1)}s`
              : tele.handbrakeDrifting
                ? `⚡ DRIFT ${tele.driftTime.toFixed(1)}s · 충전 중`
                : tele.drifting
                  ? "⚡ SLIP DRIFT!"
                  : `Q 드리프트 · LIM ${tele.speedLimitKmh}`;
    }
  }

  _bindMobileControls() {
    const stick = document.getElementById("wl-touch-stick");
    const knob = document.getElementById("wl-touch-knob");
    if (stick && knob) {
      let stickPid = null;
      const maxR = 34;
      const updateStick = (clientX, clientY) => {
        const rect = stick.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        knob.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
        this.keys.analogX = dx / maxR;
        this.keys.analogY = -dy / maxR;
      };
      const resetStick = () => {
        stickPid = null;
        knob.style.transform = "translate3d(0, 0, 0)";
        this.keys.analogX = 0;
        this.keys.analogY = 0;
      };
      stick.addEventListener("pointerdown", (ev) => {
        ev.stopPropagation();
        stickPid = ev.pointerId;
        stick.setPointerCapture?.(ev.pointerId);
        updateStick(ev.clientX, ev.clientY);
      });
      stick.addEventListener("pointermove", (ev) => {
        if (stickPid !== ev.pointerId) return;
        ev.stopPropagation();
        updateStick(ev.clientX, ev.clientY);
      });
      stick.addEventListener("pointerup", (ev) => {
        if (stickPid !== ev.pointerId) return;
        resetStick();
      });
      stick.addEventListener("pointercancel", resetStick);
    }

    document.getElementById("btn-mob-jump")?.addEventListener("click", () => {
      if (!this.hasEntered) return;
      if (this.vehicle?.active) {
        this._carHudHold.jumpPulse = true;
      } else {
        this.crowd.celebratePlayer();
      }
    });
    document.getElementById("btn-mob-season")?.addEventListener("click", () => {
      const labels = this.atmosphere.cycleSeasonMode();
      this._syncAtmoLabels();
      this.hud.showToast(
        labels.seasonKey === "rain"
          ? "장마 소나기가 내립니다! 공원의 모든 캐릭터가 우산을 펼칩니다."
          : `날씨 전환: ${labels.seasonLabel}`
      );
    });
    document.getElementById("btn-mob-firework")?.addEventListener("click", () => {
      const f = this.cameraRig.focus;
      this.atmosphere.launchManualFirework(f.x, f.z - 16, 4);
      this.audio.playClick(760);
      this.hud.showToast("축하 불꽃 폭죽 발사!");
    });
    document.getElementById("btn-mob-chat")?.addEventListener("click", () => {
      if (!this.chat) return;
      this.chat.setCollapsed(!this.chat.collapsed);
      if (!this.chat.collapsed) this.chat.focusInput();
    });
  }

  _bindGuestCard() {
    document.getElementById("btn-wl-gc-close")?.addEventListener("click", () => this._closeGuestCard());
    document.querySelectorAll("[data-guest-act]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!this.activeGuestId) return;
        const act = btn.dataset.guestAct;
        this.audio.playClick(740);
        const snap = this.crowd.performGuestAction(this.activeGuestId, act, this.crowd.player.position);
        if (act === "photo" || act === "wave") this.crowd.celebratePlayer();
        if (snap) this._renderGuestCard(snap);
        if (act === "recommend") {
          this.hud.showToast(`${snap?.name || "손님"}에게 하이퍼 코스터를 추천했습니다! 신나서 달려갑니다.`);
          setTimeout(() => this._closeGuestCard(), 1600);
        }
      });
    });
  }

  _openGuestCard(guestId) {
    const snap = this.crowd.interactWithGuest(guestId, this.crowd.player.position);
    if (!snap) return;
    this.activeGuestId = guestId;
    this.audio.playClick(680);
    this.craft?.recordGuestSocial(this.crowd.player.position);
    this._renderGuestCard(snap);
    const card = document.getElementById("wl-guest-card");
    if (card) card.hidden = false;
  }

  _renderGuestCard(snap) {
    const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    const setW = (id, pct) => { const el = document.getElementById(id); if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`; };
    setText("wl-gc-name", snap.name);
    setText("wl-gc-persona", snap.persona);
    setText("wl-gc-state", snap.stateLabel);
    setText("wl-gc-wallet", `소지금 ₩${(snap.wallet || 0).toLocaleString()} · 탑승 ${snap.ridesRidden || 0}회`);
    setText("wl-gc-quote", `"${snap.quote}"`);
    setW("wl-gc-happy", snap.happiness);
    setW("wl-gc-energy", snap.energy);
    setW("wl-gc-full", snap.fullness);
  }

  _closeGuestCard() {
    if (this.activeGuestId) {
      this.crowd.releaseTalkingGuest(this.activeGuestId);
      this.activeGuestId = null;
    }
    const card = document.getElementById("wl-guest-card");
    if (card) card.hidden = true;
  }

  _bindWorldEvents() {
    this.worldState.on("world:changed", ({ scope, data, broadcast }) => {
      if (scope === "all" || scope === "terrain") {
        this.terrain.syncFromConfig(data.terrain, data.paths);
        this.crowd.onPathsChanged();
      } else if (scope === "paths") {
        this.terrain.rebuildPaths(data.paths);
        this.crowd.onPathsChanged();
      }
      if (scope === "all" || scope === "coasters" || scope === "terrain") {
        this.coaster.syncAll(data.coasters);
      }
      if (scope === "all" || scope === "rides" || scope === "terrain") {
        this.flatRide.syncAll(data.rides, data.scenery);
        const hl = this.pavilion.getLiveParkHighlights();
        this.flatRide.updateBillboardData(hl);
      }
      if (scope === "all") {
        this.pavilion.syncAll(data.pavilions);
      }
      if (scope === "all" || scope === "rides" || scope === "coasters") {
        this.crowd.setParkWorldContext(data);
      }
      if (!this.perf.outlines) this._applyOutlineVisibility(false);
      if (broadcast && this.worldState.mode === "architect") {
        this._scheduleLiveWorldBroadcast(data);
      }
    });
  }

  _scheduleLiveWorldBroadcast(data) {
    clearTimeout(this._broadcastPatchTimer);
    this._broadcastPatchTimer = setTimeout(() => {
      try {
        const lite = { ...data, terrain: { ...data.terrain, heights: undefined } };
        this.chat?.broadcastFx("world_patch", { world: lite });
      } catch {}
    }, 450);
  }

  _handleRemoteFx(fx) {
    if (fx?.kind === "world_patch" && fx.world && this.worldState.mode !== "architect") {
      this.worldState.applyRemotePatch(fx.world);
      this.hud.showToast("관리자가 공원을 실시간으로 업데이트했습니다!");
    }
  }

  _handleFestivalEvent(ev) {
    const banner = document.getElementById("sanctuary-festival-banner");
    const text = document.getElementById("festival-banner-text");
    if (!banner || !text) return;
    const phase = ev.phase || ev.type;
    if (phase === "announcing" || phase === "countdown") {
      banner.hidden = false;
      text.textContent = `잠시 후 여의도 한강 밤하늘에 서울 불꽃축제가 시작됩니다! (${ev.countdown}초 전)`;
    } else if (phase === "show" || phase === "start") {
      banner.hidden = false;
      text.textContent = "여의도 한강 야간 불꽃축제가 시작되었습니다!";
      this.audio.playFireworkBoom();
    } else if (phase === "burst") {
      this.audio.playFireworkBoom();
    } else if (phase === "ended" || phase === "end") {
      banner.hidden = true;
    }
  }

  _handleChatCommand(cmd, arg) {
    if (cmd === "time" && arg) {
      this.atmosphere.setTimeMode(arg);
      this._syncAtmoLabels();
    } else if (cmd === "season" && arg) {
      this.atmosphere.setSeasonMode(arg);
      this._syncAtmoLabels();
    } else if (cmd === "firework") {
      const p = this.crowd.player.position;
      this.atmosphere.launchManualFirework(p.x, p.z - 12, 4);
      this.hud.showToast("하늘로 화려한 불꽃 폭죽 4발을 발사했습니다!");
    }
  }

  _bindAtmosphereButtons() {
    document.getElementById("btn-atmo-time")?.addEventListener("click", () => {
      const labels = this.atmosphere.cycleTimeMode();
      this._syncAtmoLabels();
      const hints = {
        dawn: "동쪽 지평선에서 따스한 일출이 떠오릅니다!",
        day: "청명한 파란 하늘과 뭉게구름이 펼쳐졌습니다.",
        sunset: "하늘이 붉고 따뜻한 감성 노을로 물듭니다.",
        night: "별빛과 초승달, 오로라가 수놓은 밤하늘입니다.",
      };
      this.hud.showToast(`${labels.timeLabel} — ${hints[labels.timeKey] || ""}`);
    });
    document.getElementById("btn-atmo-season")?.addEventListener("click", () => {
      const labels = this.atmosphere.cycleSeasonMode();
      this._syncAtmoLabels();
      if (labels.seasonKey === "rain") {
        this.hud.showToast("하늘에 짙은 먹구름이 몰려오고 소나기가 내립니다! 모든 캐릭터가 우산을 펼칩니다.");
      }
    });
    document.getElementById("btn-wl-firework")?.addEventListener("click", () => {
      const f = this.cameraRig.focus;
      this.atmosphere.launchManualFirework(f.x, f.z - 16, 4);
      this.audio.playClick(760);
      this.hud.showToast("축하 불꽃 폭죽을 하늘로 쏘아 올렸습니다!");
    });
    this._syncAtmoLabels();
  }

  _syncAtmoLabels() {
    const labels = this.atmosphere.getStatusLabels();
    const tEl = document.getElementById("atmo-time-text");
    const sEl = document.getElementById("atmo-season-text");
    if (tEl) tEl.textContent = labels.timeLabel;
    if (sEl) sEl.textContent = labels.seasonLabel;
  }

  _bindPerfOptimizer() {
    const panel = document.getElementById("wl-perf-panel");
    document.getElementById("btn-wl-perf")?.addEventListener("click", () => {
      if (panel) panel.hidden = !panel.hidden;
    });
    document.getElementById("btn-perf-close")?.addEventListener("click", () => {
      if (panel) panel.hidden = true;
    });

    document.querySelectorAll("[data-perf-preset]").forEach((btn) => {
      btn.addEventListener("click", () => this.applyPerfPreset(btn.dataset.perfPreset));
    });

    const autoBtn = document.getElementById("btn-perf-auto");
    autoBtn?.addEventListener("click", () => {
      this.perf.autoGuard = !this.perf.autoGuard;
      autoBtn.textContent = `자동 가드: ${this.perf.autoGuard ? "켜짐" : "꺼짐"}`;
    });

    document.getElementById("opt-perf-bloom")?.addEventListener("change", (ev) => {
      this.perf.bloom = Boolean(ev.target.checked);
    });
    document.getElementById("opt-perf-shadows")?.addEventListener("change", (ev) => {
      this.perf.shadows = Boolean(ev.target.checked);
      this.renderer.shadowMap.enabled = this.perf.shadows;
      this.lights.dirLight.castShadow = this.perf.shadows;
    });
    document.getElementById("opt-perf-outlines")?.addEventListener("change", (ev) => {
      this.perf.outlines = Boolean(ev.target.checked);
      this._applyOutlineVisibility(this.perf.outlines);
    });
    document.getElementById("opt-perf-weather")?.addEventListener("change", (ev) => {
      this.perf.weather = Boolean(ev.target.checked);
      this.atmosphere.setWeatherEnabled(this.perf.weather);
    });
    document.getElementById("opt-perf-pixel")?.addEventListener("change", (ev) => {
      this.perf.pixelRetro = Boolean(ev.target.checked);
      this._applyPixelRetroMode();
    });
    document.getElementById("opt-perf-guests")?.addEventListener("input", (ev) => {
      const n = Number(ev.target.value);
      this.perf.guests = n;
      const lbl = document.getElementById("opt-perf-guests-lbl");
      if (lbl) lbl.textContent = `${n}명`;
      this.crowd.setGuestLimit(n);
      this.hud.updateParkStat(1 + (this.chat?.peers?.size || 0), this.crowd.getGuestCount());
    });
  }

  _applyPixelRetroMode() {
    const retro = Boolean(this.perf.pixelRetro);
    this.canvas.classList.toggle("is-pixel-retro", retro);
    const pr = retro ? 0.42 : (this.perf.preset === "high" ? Math.min(window.devicePixelRatio || 1, 2) : this.perf.preset === "balanced" ? Math.min(window.devicePixelRatio || 1, 1.35) : 1);
    this.renderer.setPixelRatio(pr);
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || 640;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.hud?.showToast(retro ? "2D 도트 레트로(2x) 픽셀 모드가 활성화되었습니다!" : "HD-2D 선명 픽셀 3D 모드로 전환되었습니다.");
  }

  _applyOutlineVisibility(visible) {
    this.scene.traverse((obj) => {
      if (obj.userData?.isToonOutline) obj.visible = visible;
    });
  }

  applyPerfPreset(preset) {
    this.perf.preset = preset;
    if (preset === "high") {
      this.perf.bloom = true;
      this.perf.shadows = true;
      this.perf.outlines = true;
      this.perf.weather = true;
      this.perf.guests = 0;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    } else if (preset === "balanced") {
      this.perf.bloom = true;
      this.perf.shadows = true;
      this.perf.outlines = false;
      this.perf.weather = true;
      this.perf.guests = 0;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.35));
    } else {
      this.perf.bloom = false;
      this.perf.shadows = false;
      this.perf.outlines = false;
      this.perf.weather = true;
      this.perf.guests = 0;
      this.renderer.setPixelRatio(1);
    }

    this.renderer.shadowMap.enabled = this.perf.shadows;
    this.lights.dirLight.castShadow = this.perf.shadows;
    if (this.perf.shadows && this.lights.dirLight.shadow) {
      const targetSize = preset === "high" ? 2048 : 1024;
      if (this.lights.dirLight.shadow.mapSize.x !== targetSize) {
        this.lights.dirLight.shadow.mapSize.set(targetSize, targetSize);
        this.lights.dirLight.shadow.map?.dispose();
        this.lights.dirLight.shadow.map = null;
      }
    }
    this._applyOutlineVisibility(this.perf.outlines);
    this.atmosphere.setWeatherEnabled(this.perf.weather);
    this.crowd.setGuestLimit(0);

    // Sync checkboxes & buttons
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = v; };
    setChk("opt-perf-bloom", this.perf.bloom);
    setChk("opt-perf-shadows", this.perf.shadows);
    setChk("opt-perf-outlines", this.perf.outlines);
    setChk("opt-perf-weather", this.perf.weather);
    document.querySelectorAll("[data-perf-preset]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.perfPreset === preset);
    });
    this.hud.updateParkStat(1 + (this.chat?.peers?.size || 0), this.vehicle?.getTelemetry?.()?.aiTrafficCount || 0);
    this.hud.showToast(`그래픽 품질을 '${preset === "high" ? "높음" : preset === "balanced" ? "보통" : "저사양 60fps"}'으로 최적화했습니다.`);
  }

  _bindInteractPrompt() {
    document.getElementById("wl-interact-prompt")?.addEventListener("click", () => {
      if (this.nearbySpot) this._triggerInteraction(this.nearbySpot);
    });
  }

  _triggerInteraction(spot) {
    if (!spot) return;
    this.audio.playClick(680);

    if (spot.kind === "guest") {
      this._openGuestCard(spot.id);
      return;
    }
    if (spot.kind === "pavilion" || spot.kind === "mega_billboard") {
      this.openPavilion(spot.archiveKey);
      return;
    }
    if (spot.kind === "subway") {
      this.boardAttraction("subway", spot.id);
      return;
    }
    if (spot.kind === "seoul_landmark") {
      const pos = spot.pos || this.crowd.player.position;
      this.crowd.celebratePlayer();
      if (spot.action === "firework") {
        this.atmosphere.launchManualFirework(pos.x, pos.z, 5);
        this.craft?.recordFireworkShow(pos);
      } else if (spot.action === "bell") {
        this.audio.playClick(520);
      }
      this.hud.showToast(spot.info || spot.label, 3400);
      return;
    }
    if (spot.kind === "ride") {
      this.boardAttraction("ride", spot.id);
      return;
    }

    const pos = spot.pos || this.crowd.player.position;
    if (spot.action === "firework") {
      this.atmosphere.launchManualFirework(pos.x, pos.z, 4);
      this.crowd.celebratePlayer();
      this.craft?.recordFireworkShow(pos);
      this.hud.showToast("불꽃 발사대에서 화려한 카툰 폭죽 4발이 터졌습니다!");
    } else if (spot.action === "castle") {
      this.atmosphere.launchManualFirework(pos.x, pos.z, 5);
      this.crowd.celebratePlayer();
      this.craft?.recordFireworkShow(pos);
      const snap = this.worldState.getSnapshot();
      this.hud.showToast(`남산 N서울타워 도착! 현재 서울 전역 어트랙션 ${snap.rides.length}종 · 코스터 ${snap.coasters.length}기 운영 중!`);
    } else if (spot.action === "balloon") {
      const equipped = this.crowd.togglePlayerBalloon();
      this.crowd.celebratePlayer();
      this.hud.showToast(equipped ? "귀여운 파스텔 풍선을 손에 들었습니다!" : "파스텔 풍선을 내려놓았습니다.");
    } else if (spot.action === "icecream") {
      this.crowd.celebratePlayer();
      this.hud.showToast("딸기·민트 더블 아이스크림을 맛있게 먹었습니다! 기분 +20");
    } else if (spot.action === "popcorn") {
      this.crowd.celebratePlayer();
      this.hud.showToast("따끈한 카라멜 팝콘을 손에 들었습니다! 코스터 탈 준비 완료!");
    } else if (spot.action === "fountain") {
      this.crowd.celebratePlayer();
      this.hud.showToast("소원 분수대에 동전을 던졌습니다! 오늘의 AI 프로젝트 대박 기원!");
    } else if (spot.action === "photo") {
      this.crowd.celebratePlayer();
      this.hud.showToast("하트 포토존에서 기념사진을 찰칵 찍었습니다!");
    } else if (spot.action === "statue") {
      this.crowd.celebratePlayer();
      this.hud.showToast("클로드 마스코트 동상: '북쪽 맵 끝 5대 메가 전광판을 눌러 실시간 대시보드를 확인해 보세요!'");
    } else if (spot.action === "burger") {
      this.crowd.celebratePlayer();
      this.hud.showToast("갓 구운 수제 치즈버거 세트를 맛있게 먹었습니다! 에너지 +25");
    } else if (spot.action === "cotton_candy") {
      this.crowd.celebratePlayer();
      this.hud.showToast("폭신폭신 무지개 솜사탕을 손에 들었습니다!");
    } else if (spot.action === "souvenir") {
      this.crowd.celebratePlayer();
      this.hud.showToast("위클리랜드 한정판 코스터 뱃지 & 마스코트 키링을 획득했습니다!");
    } else if (spot.action === "restroom") {
      this.hud.showToast("깔끔한 공원 편의시설 이용 완료! 컨디션이 상쾌해졌습니다.");
    } else if (spot.action === "clock") {
      this.audio.playClick(880);
      this.hud.showToast("댕~ 댕~ 위클리 대시계탑의 정각 종소리가 공원 전체에 울려 퍼집니다!");
    } else if (spot.action === "maze") {
      this.crowd.celebratePlayer();
      this.hud.showToast("동화 미로 정원 한가운데 황금 트로피를 발견했습니다!");
    } else if (spot.action === "hot_air") {
      this.atmosphere.launchManualFirework(pos.x, pos.z, 2);
      this.hud.showToast("열기구 버너 점화! 따뜻한 불꽃과 함께 하늘로 떠 오를 준비 완료!");
    } else {
      this.crowd.celebratePlayer();
      this.hud.showToast(`${spot.label || "시설 이용"} 완료!`);
    }
  }

  boardAttraction(kind, id) {
    if (this.worldState.mode === "architect") this.toggleArchitectMode(false);
    if (this.vehicle?.active) this.toggleDriveMode(false, { silent: true });
    let targetId = id;
    if (kind === "subway" || kind === "coaster") {
      const realmLine = STAGE_PALETTES[this.activeStageId]?.primarySubwayId || "subway-line-2";
      if (!id || id === "auto") {
        targetId = this.subway?.instances?.has(realmLine) ? realmLine : "subway-line-2";
      } else {
        targetId = this.subway?.instances?.has(id) ? id : "subway-line-2";
      }
      if (!targetId) return;
      this.crowd.boardRide("coaster", targetId, 0);
      this.cameraRig.setMode(
        this.subway?.getSeatState(targetId, 0, 0)?.underground ? "ride_pov" : "ride_chase"
      );
      this.cameraRig.azimuth = 0.28;
      this.cameraRig.targetAzimuth = 0.28;
      this.cameraRig.pitch = 0.22;
      this.cameraRig.targetPitch = 0.22;
      this.cameraRig.distance = 8.6;
      this.cameraRig.targetDistance = 8.6;
      this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
      this.audio.playClick(740);
      const lineDef = this.subway?.instances?.get(targetId)?.def;
      this.hud.showToast(
        `🚇 ${lineDef?.name || "서울 전철"}에 탑승했습니다! [1인칭 POV]로 기관사 시점을 보거나 Space로 급행 가속하세요.`,
        4000
      );
      this.chat?.updateZoneLabel(`${lineDef?.lineNo || "전철"} 탑승 중`);
      return;
    }
  }

  leaveAttraction({ enterDrive = true, silent = false } = {}) {
    const prev = this.crowd.player.riding;
    if (!prev) return;
    this.subway?.setRideBoost(prev.id, 1.0);
    const dropPos = this.subway
      ? this.subway.getStationPosition(prev.id)
      : new THREE.Vector3(487.3, 1, 622.7);
    this.crowd.leaveRide(dropPos);
    this.hud.updateRideTelemetry(null);
    if (enterDrive) {
      this.toggleDriveMode(true, { silent: true });
      if (!silent) this.hud.showToast("🚗 전철에서 내려 차량 드라이브 모드로 복귀했습니다!", 2400);
    } else {
      this._syncCarHudVisibility();
    }
    this.chat?.updateZoneLabel(STAGE_PALETTES[this.activeStageId]?.name || "강남 · 삼성 COEX · 잠실 롯데타워");
  }

  openPavilion(archiveKey) {
    this.dashboard.open(archiveKey);
    this.craft?.recordPavilionVisit(this.crowd?.player?.position);
    const pos = this.pavilion.getPavilionPosition(archiveKey);
    if (!this.crowd.player.riding && this.worldState.mode === "guest") {
      this.cameraRig.focusOn(pos, 48);
    }
  }

  setCameraMode(mode) {
    this.cameraRig.setMode(mode);
    this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
  }

  toggleDroneCamera() {
    if (this.crowd.player.riding) this.leaveAttraction({ enterDrive: false, silent: true });
    if (this.cameraRig.mode === "drone") {
      this.toggleDriveMode(true, { silent: true });
      return;
    }
    if (this.vehicle?.active) {
      this.toggleDriveMode(false, { silent: true });
    }
    this.cameraRig.setMode("drone");
    const p = this.crowd?.player?.position;
    this.cameraRig.focusOn(new THREE.Vector3(p?.x ?? 487.3, 16, p?.z ?? 622.7), 165);
    this._syncCarHudVisibility();
    this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
  }

  toggleArchitectMode(forceState) {
    const next = typeof forceState === "boolean" ? forceState : this.worldState.mode !== "architect";
    if (next) {
      if (this.crowd.player.riding) this.leaveAttraction({ enterDrive: false, silent: true });
      if (this.vehicle?.active) this.toggleDriveMode(false, { silent: true });
      this.worldState.setMode("architect");
      this.architect.setActive(true);
      this.cameraRig.setMode("architect");
      this.cameraRig.focusOn(new THREE.Vector3(0, 16, 0), 220);
      this._syncCarHudVisibility();
      this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
      this.hud.showToast(
        "관리자(Architect) 모드 — 4600m 서울 2호선 전역 오픈월드에서 지형·도로·오브젝트를 편집할 수 있습니다."
      );
    } else {
      this.worldState.setMode("guest");
      this.architect.setActive(false);
      this.toggleDriveMode(true, { silent: true });
      this.hud.showToast("🚗 서울 드라이브 모드로 복귀했습니다.");
    }
  }

  _bindKeyboardAndPick() {
    const clearMotionKeys = () => {
      this.keys.forward = false;
      this.keys.backward = false;
      this.keys.left = false;
      this.keys.right = false;
      this.keys.jump = false;
      this.keys.drift = false;
      this.keys.analogX = 0;
      this.keys.analogY = 0;
    };

    const mapKey = (code, down, ev) => {
      if (!this.hasEntered) return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (down && (ev?.metaKey || ev?.ctrlKey || ev?.altKey)) {
        // Modifier chord: release directional keys without disturbing Shift sprint!
        clearMotionKeys();
        return;
      }
      if (code === "KeyW" || code === "ArrowUp") {
        this.keys.forward = down;
        if (down) this.keys.backward = false;
      } else if (code === "KeyS" || code === "ArrowDown") {
        this.keys.backward = down;
        if (down) this.keys.forward = false;
      } else if (code === "KeyA" || code === "ArrowLeft") {
        this.keys.left = down;
        if (down) this.keys.right = false;
      } else if (code === "KeyD" || code === "ArrowRight") {
        this.keys.right = down;
        if (down) this.keys.left = false;
      } else if (code === "ShiftLeft" || code === "ShiftRight") {
        this.keys.sprint = down;
      } else if (code === "KeyQ") {
        this.keys.drift = down;
      } else if (code === "Space") {
        if (down && this.crowd.player.riding?.kind === "coaster") {
          ev?.preventDefault();
          this._triggerCoasterTurbo();
          return;
        }
        if (this.vehicle?.active) {
          ev?.preventDefault();
          if (down && !ev?.repeat) this._carHudHold.jumpPulse = true;
        }
        this.keys.jump = down;
      } else if (down && code === "KeyC" && this.worldState.mode === "guest") {
        this.cycleSeoulCar();
      } else if (down && code === "Backspace" && !ev?.repeat) {
        ev?.preventDefault();
        this._toggleCinemaHud();
      } else if (down && code === "KeyE" && this.worldState.mode === "guest" && this.nearbySpot) {
        this._triggerInteraction(this.nearbySpot);
      } else if (down && code === "Escape") {
        const stageModal = document.getElementById("wl-stage-modal");
        const finPop = document.getElementById("wl-finance-popover");
        const questPop = document.getElementById("wl-quest-popover");
        if (stageModal && !stageModal.hidden) stageModal.hidden = true;
        else if (finPop && !finPop.hidden) finPop.hidden = true;
        else if (questPop && !questPop.hidden) questPop.hidden = true;
        else if (this.activeGuestId) this._closeGuestCard();
        else if (this.dashboard.isOpen()) this.dashboard.close();
        else if (this.crowd.player.riding) this.leaveAttraction();
      }
    };

    window.addEventListener("keydown", (ev) => mapKey(ev.code, true, ev));
    window.addEventListener("keyup", (ev) => mapKey(ev.code, false, ev));
    window.addEventListener("blur", clearMotionKeys);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) clearMotionKeys();
    });

    this.canvas.addEventListener("click", (ev) => {
      if (!this.hasEntered || this.worldState.mode === "architect" || ev.button !== 0) return;
      if (this.cameraRig.consumeJustDragged()) return;
      const rect = this.canvas.getBoundingClientRect();
      this.pointer.x = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      this.pointer.y = -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.cameraRig.camera);

      const targets = [
        ...this.pavilion.pickables,
        ...(this.subway?.pickables || []),
        ...(this.seoul?.pickables || []),
        ...this.flatRide.pickables,
      ];
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length) {
        const ud = hits[0].object.userData;
        if (ud.pickKind === "pavilion" || ud.pickKind === "mega_billboard") {
          this.openPavilion(ud.archiveKey);
          return;
        } else if (ud.pickKind === "subway") {
          this.boardAttraction("subway", ud.id);
          return;
        } else if (ud.pickKind === "seoul_landmark") {
          this._triggerInteraction({
            kind: "seoul_landmark",
            id: ud.id,
            label: ud.label,
            info: ud.info,
            action: ud.action,
            pos: hits[0].point,
          });
          return;
        } else if (ud.pickKind === "ride") {
          this.boardAttraction("ride", ud.id);
          return;
        } else if (ud.pickKind === "scenery" && ud.interactiveAction) {
          this._triggerInteraction({
            kind: "scenery",
            id: ud.id,
            action: ud.interactiveAction,
            label: ud.interactiveLabel,
            pos: hits[0].point,
          });
          return;
        }
      }
    });
  }

  _bindResize() {
    const onResize = () => {
      const parent = this.canvas.parentElement;
      const w = parent?.clientWidth || window.innerWidth;
      const h = parent?.clientHeight || Math.max(560, window.innerHeight - 64);
      this.renderer.setSize(w, h, false);
      this.composer.setSize(w, h);
      this.cameraRig.setAspect(w, h);
    };
    window.addEventListener("resize", onResize);
    if (typeof ResizeObserver !== "undefined" && this.canvas.parentElement) {
      new ResizeObserver(onResize).observe(this.canvas.parentElement);
    }
    onResize();
  }

  _updateFpsAndAutoGuard(rawDt) {
    this.perf.fpsFrames++;
    this.perf.fpsAccum += rawDt;
    if (this.perf.fpsAccum < 0.75) return;

    const fps = Math.round(this.perf.fpsFrames / Math.max(0.01, this.perf.fpsAccum));
    this.perf.currentFps = fps;
    this.perf.fpsFrames = 0;
    this.perf.fpsAccum = 0;

    const badge = document.getElementById("wl-fps-badge");
    if (badge) badge.textContent = `${fps} FPS`;

    const tele = document.getElementById("wl-perf-telemetry");
    if (tele) {
      const info = this.renderer.info.render;
      const pool = getPoolStats();
      tele.textContent = `Draw ${info.calls} · Tri ${Math.round(info.triangles / 1000)}k · Pool ${pool.toonMaterials}mat`;
    }

    if (this.perf.autoGuard && fps < 12) {
      this.perf.lowFpsStreak++;
      if (this.perf.lowFpsStreak >= 12) {
        this.perf.lowFpsStreak = 0;
        if (this.perf.preset === "high") this.applyPerfPreset("balanced");
      }
    } else {
      this.perf.lowFpsStreak = 0;
    }
  }

  _updateProximityPrompt() {
    const promptBtn = document.getElementById("wl-interact-prompt");
    const labelEl = document.getElementById("wl-interact-label");
    if (!promptBtn || !labelEl) return;
    if (!this.hasEntered || this.worldState.mode !== "guest" || this.crowd.player.riding || this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect") {
      this.nearbySpot = null;
      promptBtn.hidden = true;
      return;
    }

    const pos = this.crowd.player.position;
    const candidates = [
      this.subway?.findNearestInteractable(pos),
      this.seoul?.findNearestInteractable(pos),
      this.pavilion.findNearestInteractable(pos),
      this.flatRide.findNearestInteractable(pos),
    ].filter(Boolean);

    let chosen = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      const d = pos.distanceTo(c.pos);
      if (d < bestDist) {
        bestDist = d;
        chosen = c;
      }
    }
    this.nearbySpot = chosen;
    if (chosen) {
      labelEl.textContent = chosen.label;
      promptBtn.hidden = false;
    } else {
      promptBtn.hidden = true;
    }
  }

  _loop() {
    if (document.hidden) {
      this._rafId = null;
      return;
    }
    this._rafId = requestAnimationFrame(() => this._loop());
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this._updateFpsAndAutoGuard(rawDt);

    // Track continuous spatial biome blending & auto-morph theme on realm entry!
    const atmoCenter = this.cameraRig.mode === "car_chase" ? this.crowd.player.position : this.cameraRig.focus;
    const biomeState = getDominantZoneAt(atmoCenter.x, atmoCenter.z, this.activeStageId);
    if (this.hasEntered && biomeState.zoneId !== this.activeStageId) {
      this._onEnterRealm(biomeState.zoneId);
    }
    this.atmosphere.update(dt, atmoCenter, biomeState);

    const skyState = this.atmosphere.getSkyState();
    const isNight = Boolean(skyState.isNight);
    const isRaining = Boolean(this.atmosphere.isRaining());
    const timeKey = this.atmosphere.getTimeKey();
    const nightFactor = timeKey === "night" ? 1.0 : timeKey === "sunset" ? 0.55 : timeKey === "dawn" ? 0.35 : 0.0;
    setRealisticNightFactor(nightFactor, this.clock.elapsedTime);
    const targetWet = isRaining ? 1.0 : 0.0;
    this._rainWetness += (targetWet - this._rainWetness) * Math.min(1, dt * 1.8);
    setRealisticRainWetness(this._rainWetness);
    if (this.skyEnv) {
      const elev = timeKey === "night" ? -4 : timeKey === "sunset" ? 5 : timeKey === "dawn" ? 8 : 34;
      const turb = timeKey === "sunset" ? 6.5 : timeKey === "dawn" ? 4.8 : 2.8;
      const rayleigh = timeKey === "night" ? 0.45 : timeKey === "sunset" ? 2.6 : 1.45;
      this.skyEnv.updateAtmosphere({ elevationDeg: elev, azimuthDeg: 145, turbidity: turb, rayleigh, nightFactor, isRaining });
    }
    if (this.lights?.dirLight) {
      this.lights.dirLight.target.position.set(atmoCenter.x, 0, atmoCenter.z);
      this.lights.dirLight.position.set(atmoCenter.x + 120, 175, atmoCenter.z + 95);
    }
    if (this.bloomPass) {
      const targetStrength = (timeKey === "night" ? 0.28 : isRaining ? 0.12 : 0.08) + (skyState.bloomBoost || 0) * 0.35;
      this.bloomPass.strength += (targetStrength - this.bloomPass.strength) * Math.min(1, dt * 4);
    }

    this.terrain.update(dt, isNight);
    this.seoul?.update(dt, isNight);
    const activeRiding = this.crowd.player.riding;
    const preRideSeat = activeRiding
      ? this.subway?.getSeatState(activeRiding.id, 0, activeRiding.carIndex || 0)
      : null;
    this.subway?.update(dt, isNight, preRideSeat);
    this.coaster.update(dt, isNight);
    this.flatRide.update(dt, isNight, this.cameraRig.camera.position);
    this.pavilion.update(isNight);

    const isDriving = Boolean(this.hasEntered && this.vehicle?.active && this.cameraRig.mode === "car_chase");
    let carTele = null;
    if (isDriving) {
      const carInput = {
        forward: this.keys.forward || (this.keys.analogY || 0) > 0.18,
        backward: this.keys.backward || (this.keys.analogY || 0) < -0.18,
        left: this.keys.left || (this.keys.analogX || 0) < -0.18,
        right: this.keys.right || (this.keys.analogX || 0) > 0.18,
        boost: this.keys.sprint || this._carHudHold.boost,
        drift: this.keys.drift || this._carHudHold.drift,
        jump: this.keys.jump || this._carHudHold.jumpPulse,
      };
      this._carHudHold.jumpPulse = false;
      this.vehicle.update(dt, carInput, isNight, this.cameraRig.camera.position);
      carTele = this.vehicle.getTelemetry();
      this.crowd.player.position.set(this.vehicle.state.x, this.vehicle.state.y, this.vehicle.state.z);
      this._updateCarHud(carTele);
      this.audio.updateCarEngine({
        active: true,
        rpm01: carTele.rpm01,
        speedKmh: carTele.kmh,
        boosting: carTele.boosting,
        drifting: carTele.drifting,
        gear: carTele.gear,
      });
    } else {
      this.vehicle?.update(dt, {}, isNight, this.cameraRig.camera.position);
      this.audio.updateCarEngine({ active: false });
    }

    const basis = this.cameraRig.getGroundBasis();
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || 640;

    this.crowd.player.root.visible = false;
    this.crowd.update(dt, null, basis, this.subway, this.flatRide, this.cameraRig.camera, w, h, {
      isRaining: this.atmosphere.isRaining(),
    });

    if (this.activeGuestId) {
      const gSnap = this.crowd.getGuestSnapshot(this.activeGuestId);
      if (gSnap && gSnap.stateLabel.includes("대화 중")) {
        this._renderGuestCard(gSnap);
      } else if (!this.crowd.activeTalkingGuestId) {
        const card = document.getElementById("wl-guest-card");
        if (card) card.hidden = true;
        this.activeGuestId = null;
      }
    }

    const riding = this.crowd.player.riding;
    const preStats = this.craft?.getStats() || { boostFactor: 1, boostActive: false };
    if (riding?.kind === "coaster" || riding?.kind === "subway") {
      this.subway?.setRideBoost(riding.id, preStats.boostFactor);
    }

    const rideSeat = riding
      ? this.subway?.getSeatState(riding.id, 0, riding.carIndex || 0)
      : null;

    this.craft?.update(dt, {
      playerPos: this.crowd.player.position,
      ridingCoasterId: riding?.kind === "coaster" ? riding.id : null,
      rideSeat,
      camera: this.cameraRig.camera,
      viewportW: w,
      viewportH: h,
    });
    const craftStats = this.craft?.getStats() || preStats;
    const boostFov01 = isDriving && carTele
      ? (carTele.boosting ? 1.0 : Math.min(0.45, carTele.kmh / 260))
      : craftStats.boostActive
        ? 1.0
        : riding?.kind === "coaster" && rideSeat
          ? Math.max(0, Math.min(0.6, (rideSeat.speedKmh - 65) / 80))
          : this.keys.sprint && !riding && this.hasEntered
            ? 0.65
            : 0;
    this.cameraRig.setSpeedBoostFactor(boostFov01);

    this.cameraRig.update(dt, {
      playerPos: this.crowd.player.position,
      rideSeat,
      carState: this.vehicle?.active && this.cameraRig.mode === "car_chase" ? this.vehicle.state : null,
      panInput: this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect" ? this.keys : null,
    });

    this.hud.updateRideTelemetry(rideSeat, craftStats);
    this.audio.updateRideSound(dt, rideSeat, {
      listenerPos: this.cameraRig.camera.position,
      flatRideEngine: this.flatRide,
      isRaining: this.atmosphere.isRaining(),
      zoneId: this.activeStageId,
    });
    this._updateProximityPrompt();
    this.minimap?.update({
      playerPos: this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect"
        ? this.cameraRig.focus
        : this.crowd.player.position,
      cameraAzimuth: this.cameraRig.azimuth,
      zoneName: STAGE_PALETTES[this.activeStageId]?.name || "여의도 · 한강공원",
      liveTrains: this.subway?.getLiveTrainPositions() || [],
    });

    this._financeUiAccum += dt;
    if (this._financeUiAccum >= 0.85) {
      this._financeUiAccum = 0;
      this._updateFinanceUi();
    }

    this._presenceAccum += dt;
    if (this._presenceAccum >= 0.16 && this.chat) {
      this._presenceAccum = 0;
      const p = this.crowd.player;
      this.chat.broadcastState({
        classKey: p.classKey,
        x: p.position.x,
        y: p.position.y,
        z: p.position.z,
        facing: p.facing,
        action: p.riding
          ? "Sit"
          : this.keys.forward ||
              this.keys.backward ||
              this.keys.left ||
              this.keys.right ||
              Math.abs(this.keys.analogX) > 0.08 ||
              Math.abs(this.keys.analogY) > 0.08 ||
              Boolean(p.moveTarget)
            ? "Walk"
            : "Idle",
        zone: p.riding ? "어트랙션 탑승" : (STAGE_PALETTES[this.activeStageId]?.name || "여의도 · 한강공원"),
        riding: p.riding,
      });
    }

    this.renderer.info.reset();
    if (this.perf.bloom) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cameraRig.camera);
    }
  }
}

initThemeToggle();
const weeklyLandApp = new WeeklyLandApp();
window.__weeklyland = weeklyLandApp;
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !weeklyLandApp._rafId) {
    weeklyLandApp.clock.getDelta();
    weeklyLandApp._loop();
  }
});
