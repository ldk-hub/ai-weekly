import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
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
  setRealisticWeatherState,
  getRealisticAssetStats,
  createSeoulGradeShader,
} from "./weeklyland/RealisticPBRMaterials.js";
import { STAGE_LIST, STAGE_PALETTES, buildUnifiedParkWorld, getDominantZoneAt } from "./weeklyland/ParkThemeStages.js";
import {
  OpenGameCraftEngine,
  MISSIONS,
  createDefaultQuestState,
  evaluateMissionProgress,
} from "./weeklyland/OpenGameCraftEngine.js";
import { SeoulLandmarkEngine } from "./weeklyland/SeoulLandmarkEngine.js";
import { SeoulSubwayEngine } from "./weeklyland/SeoulSubwayEngine.js";
import { SCENIC_JUMP_PRESETS, searchSeoulStations, getStationMeta } from "./weeklyland/SeoulSubwaySim.js";
import { SeoulMinimap } from "./weeklyland/SeoulMinimap.js";
import { SEOUL_POIS } from "./weeklyland/SeoulMapData.js";
import { UiScreenStack } from "./weeklyland/UiScreenStack.js";
import { StyleChainHud } from "./weeklyland/StyleChainHud.js";
import { SeoulCompassAndWaypoint } from "./weeklyland/SeoulCompassAndWaypoint.js";
import { GamepadController } from "./weeklyland/GamepadController.js";
import { SeoulVehicleEngine, SEOUL_CARS } from "./weeklyland/SeoulVehicleEngine.js";
import { SeoulJetEngine } from "./weeklyland/SeoulJetEngine.js";
import { SeoulPedestrianEngine } from "./weeklyland/SeoulPedestrianEngine.js";
import { SeoulStreetFlow } from "./weeklyland/SeoulStreetFlow.js";
import { SeoulRallyEngine, RALLY_START_POSE } from "./weeklyland/SeoulRallyEngine.js";
import { updateCulling as updateOSMCulling } from "./weeklyland/SeoulOSMBuilder.js";
import {
  syncUrbanTrafficSignals,
  updateCulling as updateUrbanCulling,
  getStreetlampPositions,
  getUrbanInstancedStats,
} from "./weeklyland/SeoulUrbanBlocks.js";
import { VolumetricLightEngine } from "./weeklyland/VolumetricLightEngine.js";
import { SanctuaryParticleSystem } from "./weeklyland/SanctuaryParticleSystem.js";
import {
  createVolumetricGodRayShader,
  createMotionBlurShader,
  MotionBlurController,
} from "./weeklyland/SeoulPostFXPasses.js";
import { disposeSeoulTextureAtlas } from "./weeklyland/SeoulTextureAtlas.js";
import { disposeSeoulEmissiveAtlas } from "./weeklyland/SeoulEmissiveAtlas.js";
import {
  updateYeongdeungpoHDCulling,
  getYeongdeungpoHDStats,
} from "./weeklyland/YeongdeungpoHDBuilder.js";
import {
  updateAllHDDistrictsCulling,
  getAllHDDistrictStats,
  getVisibleHDDetailGroups,
} from "./weeklyland/SeoulHDDistrictBuilder.js";
import { SEOUL_HD_DISTRICTS } from "./weeklyland/SeoulMapData.js";
import { getDistanceBeyondSeoulMap, installOSMLandmask, SEOUL_WORLD_SIZE } from "./weeklyland/SeoulMapData.js";
import { initAnalytics } from "../shared/analytics.js";

initAnalytics("sanctuary");

const THEME_KEY = "aiw-theme";
const FEATURED_CAR_IDS = new Set(["crimson-sedan", "scarlet-coupe"]);

function setHudText(el, value) {
  if (el && el.textContent !== value) el.textContent = value;
}

function setHudAttribute(el, name, value) {
  if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
}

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
    // Immediately strip static SEO SSR snapshot so the 3D stage fills calc(100dvh - 64px) without push-down
    document.querySelectorAll(".ssr-snapshot").forEach((el) => el.remove());

    this.canvas = document.getElementById("sanctuary-canvas");
    this.overlayLayer = document.getElementById("overlay-layer");
    if (!this.canvas) return;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bdcff);
    this.scene.fog = new THREE.FogExp2(0xc4daf0, 0.00036);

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
    this._disposed = false;
    this._pausedForBFCache = false;
    this._jetCameraMode = "jet_chase";
    this._jetHudHold = { afterburner: false, airbrake: false };
    this._minimapElapsed = 0;
    this._landmarkView = { cameraPos: null };
    this._presenceAccum = 0;
    this._broadcastPatchTimer = null;
    this.nearbySpot = null;
    this.hasEntered = false;
    this.activeStageId = "gangnam-jamsil";
    this.baseMeadowWorld = null;
    this._zoneBannerTimer = null;
    this._rainWetness = 0;
    this._cinemaHud = false;
    this._rallyGoFlashTimer = 0;
    this._lastRallyPhase = "idle";
    this._rallyModelsPromise = null;

    // Real-time Performance Optimizer State (10FX 시네마틱 파이프라인 개별 제어)
    this.perf = {
      preset: "high",
      autoGuard: true,
      reflections: true,
      volumetric: true,
      motionBlur: true,
      particles: true,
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
    this._motionBlurCtrl = new MotionBlurController();
    this._tmpSunWorld = new THREE.Vector3();
    this._tmpSunProj = new THREE.Vector3();
    this._shadowAnchor = new THREE.Vector3();
    this._shadowRight = new THREE.Vector3();
    this._shadowUp = new THREE.Vector3();
    this._lastFireworkAudio = -Infinity;
    this._festivalView = false;
    this._tmpCarVel = { x: 0, z: 0 };

    this.boot().catch((err) => {
      console.error("[WeeklyLand] boot failed:", err);
      this._dismissBootCurtain();
    });
  }

  _createRenderer(canvas) {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    // Cap DPR to 1.5x (44% fewer shaded pixels on 2x HiDPI screens with indistinguishable sharpness!)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || 640, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.info.autoReset = false;
    this._shadowFrameIdx = 0;
    return renderer;
  }

  _createPostFX() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || 640;
    const composer = new EffectComposer(this.renderer);
    composer.addPass(new RenderPass(this.scene, this.cameraRig.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.11, 0.37, 1.06);
    composer.addPass(this.bloomPass);
    // 5단계 시네마틱 파이프라인: Render -> Bloom -> God-ray -> Hybrid MotionBlur -> Cinema Grade (ACES + sRGB 1회)
    this.godRayPass = new ShaderPass(createVolumetricGodRayShader());
    composer.addPass(this.godRayPass);
    this.motionBlurPass = new ShaderPass(createMotionBlurShader());
    composer.addPass(this.motionBlurPass);
    this.gradePass = new ShaderPass(createSeoulGradeShader());
    this.gradePass.material.toneMapped = true;
    composer.addPass(this.gradePass);
    return composer;
  }

  _createLights() {
    const ambientLight = new THREE.AmbientLight(0xf6f8fc, 0.26);
    const hemiLight = new THREE.HemisphereLight(0xb2d8ff, 0x3b444e, 0.46);
    const dirLight = new THREE.DirectionalLight(0xfff4e0, 2.38);
    dirLight.position.set(125, 185, 108);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(1536, 1536);
    dirLight.shadow.camera.near = 18;
    dirLight.shadow.camera.far = 610;
    const d = 95;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.00013;
    dirLight.shadow.normalBias = 0.041;
    dirLight.shadow.radius = 1.7;

    this.scene.add(ambientLight, hemiLight, dirLight, dirLight.target);
    return { ambientLight, hemiLight, dirLight };
  }

  _setBootProgress(pct, statusText) {
    const bar = document.getElementById("wl-boot-bar");
    if (bar) bar.style.width = `${Math.max(8, Math.min(100, pct))}%`;
    const st = document.getElementById("wl-boot-status");
    if (st && statusText) st.textContent = statusText;
  }

  _dismissBootCurtain() {
    if (this._bootDismissed) return;
    this._bootDismissed = true;
    this._setBootProgress(100, "준비 완료");
    const curtain = document.getElementById("wl-boot-curtain");
    if (!curtain) return;
    curtain.classList.add("is-ready");
    setTimeout(() => {
      curtain.hidden = true;
    }, 380);
  }

  _syncSunLighting(sunDirection, center, { flight, rain, night }) {
    const light = this.lights.dirLight;
    const shadow = light.shadow;
    const camera = shadow.camera;
    const extent = flight ? 128 : 95;
    if (camera.right !== extent) {
      camera.left = camera.bottom = -extent;
      camera.right = camera.top = extent;
      camera.updateProjectionMatrix();
    }
    const ground = flight ? this.terrain.getFlightHeightAt(center.x, center.z) : this.terrain.getHeightAt(center.x, center.z);
    const anchor = this._shadowAnchor.set(center.x, flight ? ground + (center.y - ground) * 0.64 : ground + 8, center.z);
    const right = this._shadowRight.set(sunDirection.z, 0, -sunDirection.x).normalize();
    const up = this._shadowUp.crossVectors(sunDirection, right).normalize();
    const texel = 2 * extent / shadow.mapSize.x;
    const x = right.dot(anchor);
    const y = up.dot(anchor);
    anchor.addScaledVector(right, Math.round(x / texel) * texel - x);
    anchor.addScaledVector(up, Math.round(y / texel) * texel - y);
    light.target.position.copy(anchor);
    light.position.copy(anchor).addScaledVector(sunDirection, flight ? 280 : 210);
    light.target.updateMatrixWorld();
    shadow.radius = rain ? 2.7 : night ? 2.4 : this.perf.preset === "high" ? 1.7 : 1.32;
    shadow.intensity = rain ? 0.62 : night ? 0.72 : 0.91;
  }

  async boot() {
    this._setBootProgress(22, "서울 4600m 지형 및 도로망 불러오는 중");
    const [worldRes, osmRes, ydpRes] = await Promise.all([
      fetch("data/park_world.json", { cache: "no-cache" }),
      fetch("data/seoul_osm_world.json", { cache: "no-cache" }).catch(() => null),
      fetch("data/yeongdeungpo_hd.json", { cache: "no-cache" }).catch(() => null),
    ]);
    const rawWorld = await worldRes.json();
    const osmData = osmRes && osmRes.ok ? await osmRes.json().catch(() => null) : null;
    const ydpHD = ydpRes && ydpRes.ok ? await ydpRes.json().catch(() => null) : null;
    this._setBootProgress(52, "한강 교량 18기 및 지형 생성 중");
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
    this.terrain = new TerrainAndPathEngine(this.scene, snap.terrain, snap.paths, {
      hasRealOSMRoads: Boolean(osmData?.roads?.length),
    });
    this._setBootProgress(76, "강남·여의도·종로 랜드마크 배치 중");
    this.seoul = new SeoulLandmarkEngine(this.scene, this.terrain, osmData, ydpHD);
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
        this.cameraRig.addTrauma(0.24);
        this.craft?.feedback("medium", pos, "NITRO BOOSTER!");
      },
      onDriftBoost: (pos) => {
        this.audio.playTurboBoost();
        this.audio.playTurboBlowoff?.(0.95);
        this.cameraRig.triggerHitStop?.(0.042, 0.18);
        this.cameraRig.addTrauma(0.28);
        this.craft?.feedback("medium", pos, "DRIFT MINI-BOOST!");
        this.styleChain?.addTrick("DRIFT BOOST", 250, { tone: "amber" });
        this.rally?.recordDriftBoost(pos, (msg) => this.hud?.showToast(msg, 1800));
        this.hud?.showToast("드리프트 탈출 미니부스트 (+12% 니트로)", 1800);
      },
      onNearMiss: (ev) => {
        this.audio.playNearMissWhoosh?.(this.styleChain?.engine?.multiplier || 1);
        this.styleChain?.addTrick("NEAR MISS", 150, { tone: "cyan" });
        this.rally?.recordNearMiss(ev?.position, this.craft, (msg) => this.hud?.showToast(msg, 2000));
      },
      onCollide: (impact) => {
        if (impact > 8) {
          const heavy = impact > 14;
          if (heavy) this.cameraRig.triggerHitStop?.(0.065, 0.15);
          this.cameraRig.addTrauma(Math.min(heavy ? 0.56 : 0.30, impact * 0.022));
          this.audio.playCarCollide(Math.min(1, impact / 22));
          if (impact > 11.5 && this.styleChain?.breakChain("CRASH · 체인 종료")) {
            this.audio.playStyleBreak?.();
          }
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
      onTrafficChange: (count) => {
        this.hud?.updateParkStat?.(1 + (this.chat?.peers?.size || 0), count);
      },
    });
    this.streetFlow = new SeoulStreetFlow();
    this.vehicle.streetFlow = this.streetFlow;
    this.pedestrians = new SeoulPedestrianEngine(this.scene, this.terrain, {
      ydpHD,
      streetFlow: this.streetFlow,
      buildingColliders: [
        ...(this.seoul?.osmBuildings || []),
        ...(this.seoul?.landmarkColliders || []),
      ],
    });
    syncUrbanTrafficSignals(this.streetFlow);
    this._carHudHold = { boost: false, drift: false, jumpPulse: false };
    this.subway = new SeoulSubwayEngine(this.scene, this.terrain, {
      onStationAnnounce: (lineId, lineNo, stn, record) => {
        if (this.crowd?.player?.riding?.id === lineId) {
          this.audio.playSubwayStationChime();
          const scoreStr = record ? ` · 정차 ${record.score}점 (${record.grade})` : "";
          this.hud?.showToast(`🚇 ${lineNo} [${stn.name}] 정차${scoreStr} · D 출입문 / Q 객실`, 2800);
          this._renderSubwayRecords();
        }
      },
      onSubwayEvent: (lineId, lineNo, ev) => this._handleSubwayEvent(lineId, lineNo, ev),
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
      hangangBus: this.seoul.hangangBus,
      onTeleport: (tx, tz, label) => this.teleportTo(tx, tz, label),
      onSetWaypoint: (wx, wz, label) => {
        this.compass?.setWaypoint(wx, wz, label);
        this.audio.playWaypointSet?.();
        this.hud?.showToast(`웨이포인트 설정: ${label}`, 2200);
      },
      onBoardSubway: (lineId, stationCode) => this.boardAttraction("subway", lineId, { stationCode }),
      onExpandChange: (isExp) => {
        if (isExp && this.chat && !this.chat.collapsed) this.chat.setCollapsed(true);
      },
    });
    this._carCameraMode = "car_chase";
    this.screenStack = new UiScreenStack({
      fallbackFocusEl: this.canvas,
      onChange: () => this._syncModalOpenClass(),
    });
    this.styleChain = new StyleChainHud({
      onBank: (total, summary) => {
        if (total > 0) {
          this.audio.playStyleBank?.(summary?.multiplier || 1);
          if (this.craft?.state) {
            this.craft.state.score += total;
            this.craft._saveState?.();
            this._updateQuestUi();
          }
        }
      },
    });
    this.audio.setOnBgmChange?.(() => this._syncAudioUi());
    this.compass = new SeoulCompassAndWaypoint(this.scene, this.terrain, {
      onArrive: (wp) => {
        this.audio.playMissionFanfare?.();
        this.hud?.showToast(`목적지 도착: ${wp.label}`, 2600);
        this.minimap?.setWaypoint(null);
      },
      onWaypointChange: (wp) => this.minimap?.setWaypoint(wp),
    });
    this.compass.setPois(SEOUL_POIS);
    this.gamepad = new GamepadController({
      onConnect: () => this.hud?.showToast("게임패드 연결됨 — 아날로그 주행·메뉴 탐색 활성화", 2600),
      onMenuToggle: () => this._handleEscapeAction(),
      onUiMove: (delta) => {
        if (!this.hasEntered) {
          const modal = document.getElementById("wl-welcome-modal");
          if (modal && !modal.hidden) {
            const btns = [...modal.querySelectorAll("button:not([disabled]):not([hidden]), a[href]:not([hidden])")];
            if (btns.length) {
              const idx = btns.indexOf(document.activeElement);
              btns[(idx < 0 ? 0 : idx + delta + btns.length) % btns.length]?.focus?.();
            }
          }
          return;
        }
        this.screenStack.moveFocus(delta);
      },
      onUiAccept: () => {
        if (!this.hasEntered) {
          const el = document.activeElement;
          if (el && document.getElementById("wl-welcome-modal")?.contains(el)) el.click?.();
          else document.getElementById("btn-wl-enter-park")?.click?.();
          return;
        }
        this.screenStack.activateFocused();
      },
      onUiBack: () => this._handleEscapeAction(),
      onJump: () => {
        if (this.jet?.active) this._triggerJetBarrelRoll();
        else if (this.vehicle?.active) this._carHudHold.jumpPulse = true;
      },
      onCycleCamera: () => {
        if (this.jet?.active) this.toggleJetCamera();
        else if (this.vehicle?.active) this.cycleCarCamera();
      },
      onCycleVehicle: () => {
        if (this.jet?.active) this.cycleSeoulJet();
        else this.cycleSeoulCar();
      },
      onToggleMap: () => this.minimap?.toggleExpand(),
    });
    if (this.seoul?.osmBuildings?.length) {
      this.minimap.setOSMBuildings(this.seoul.osmBuildings);
    }
    if (ydpHD) {
      this.minimap.setYeongdeungpoHD(ydpHD);
    }

    // Stream all remaining 9 real 1:1 Seoul HD districts (eager 2 first, then 7 background)
    this._streamAllHDDistricts();

    const entrance = snap.parkMeta?.entrance || { x: 487.3, z: 622.7 };
    this.crowd.setSpawnPosition(entrance.x, entrance.z, -Math.PI * 0.38);
    this.crowd.setParkWorldContext(snap);
    this.crowd.setGuestLimit(0);
    if (this.crowd?.player?.root) this.crowd.player.root.visible = false;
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
        if (this.crowd?.economy) {
          this.crowd.economy.balance += won;
          this.crowd.economy.totalRevenue += won;
        }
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

    this.rally = new SeoulRallyEngine(this.scene, this.terrain, {
      onBoostPad: () => this.cameraRig.triggerBoostPadPulse(1.0),
      onFinish: (rallySnap) => this._showRallyFinishModal(rallySnap),
    });
    this._rallyModelsPromise = this.rally.loadShowcaseModels("./");
    this.vehicle.enterCar(entrance.x, entrance.z, -Math.PI * 0.38);
    // Start in live front-3/4 boulevard showcase framing the hero car + Teheran-ro skyline!
    this.cameraRig.setMode("title_showcase");
    this.cameraRig._snapNextShowcase = true;
    this.cameraRig._showcaseTime = 0;
    this.cameraRig.focus.set(entrance.x, 1.02, entrance.z);
    this.cameraRig.targetFocus.set(entrance.x, 1.02, entrance.z);
    // Place camera forward-right along the open road axis so hero headlights & boulevard vista shine cleanly!
    const heroAz = -Math.PI * 0.38 + 0.32;
    this.cameraRig.azimuth = heroAz;
    this.cameraRig.targetAzimuth = heroAz;
    this.cameraRig.distance = 6.2;
    this.cameraRig.targetDistance = 6.2;
    this.cameraRig.pitch = 0.19;
    this.cameraRig.targetPitch = 0.19;

    this.atmosphere = new SanctuaryAtmosphere(this.scene, this.lights, {}, {
      onFestivalEvent: (ev) => this._handleFestivalEvent(ev),
      fireworks: { waterLevel: this.terrain.waterLevel, groundHeight: (x, z) => this.terrain.getHeightAt(x, z) },
    });
    this.atmosphere.setTimeMode("zone");
    this.atmosphere.setSeasonMode("zone");

    // 7번 볼류메트릭 라이트 + 9번 GPU 통합 파티클 엔진 초기화 및 평면 반사 제외 레이어 연결
    this.volumetrics = new VolumetricLightEngine(this.scene);
    this.volumetrics.buildStreetlampCones(getStreetlampPositions());
    this.volumetrics.buildSkylineSearchlights(this.seoul?.searchlightAnchors || []);
    this.particles = new SanctuaryParticleSystem(this.scene);
    this.jet = new SeoulJetEngine(this.scene, this.terrain, {
      landmarkColliders: this.seoul?.landmarkColliders || [],
    });
    this.vehicle?.setExternalParticlesActive?.(true);
    this.vehicle?.setVolumetricEnabled?.(this.perf.volumetric);
    this._syncReflectionExclusions();
    this.terrain?.resizeReflection?.(
      this.canvas.clientWidth || window.innerWidth,
      this.canvas.clientHeight || 640
    );

    this.hud = new GuestHudController({
      onBoardRide: (kind, id) => this.boardAttraction(kind, id),
      onOpenPavilion: (key) => this.openPavilion(key),
      onSetCameraMode: (mode) => this.setCameraMode(mode),
      onLeaveRide: () => this.leaveAttraction(),
      onToggleDrone: () => this.toggleDroneCamera(),
      onToggleArchitect: () => this.toggleArchitectMode(),
      onChangeAvatar: () => this.cycleSeoulCar(),
      onToggleAudio: () => {
        const enabled = this.audio.toggle();
        this._syncAudioUi();
        return enabled;
      },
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
    // Keep 3D viewport 100% uncluttered on initial load across desktop & mobile
    this.chat.setCollapsed(true);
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
    this._bindRallyControls();
    this._bindGameMenus();
    this._bindSubwaySimulatorUi();
    this._bindInteractPrompt();
    this._bindStageSelector();
    this._bindJetControls();
    this._bindQuestPanel();
    this._bindWelcomeGate();
    this._bindUxPreferences();
    this._bindMobileControls();
    this._bindKeyboardAndPick();
    this._bindResize();
    this._syncAudioUi();

    this._syncModalOpenClass();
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
    const openStageModal = () => {
      if (!modal) return;
      modal.hidden = false;
      this.screenStack?.push("stage-modal", {
        element: modal,
        trapFocus: true,
        close: () => { modal.hidden = true; },
      });
    };
    const closeStageModal = () => {
      if (!modal) return;
      modal.hidden = true;
      this.screenStack?.remove("stage-modal");
    };
    document.getElementById("btn-wl-stage")?.addEventListener("click", () => {
      this._closeTopbarMoreDrawer();
      if (modal) {
        if (modal.hidden) openStageModal();
        else closeStageModal();
      }
    });
    document.getElementById("btn-stage-close")?.addEventListener("click", () => {
      closeStageModal();
    });
    modal?.addEventListener("click", (ev) => {
      if (ev.target === modal) {
        closeStageModal();
      }
    });

    // Interactive cardinal compass pins inside World Map modal
    document.querySelectorAll("[data-compass-zone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const zid = btn.dataset.compassZone;
        this.travelToRealm(zid);
        closeStageModal();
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
          this.screenStack?.remove("stage-modal");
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
    } else if (this.cameraRig.mode === "title_showcase") {
      const heroAz = (sp.facing ?? Math.PI) + 0.32;
      this.cameraRig._snapNextShowcase = true;
      this.cameraRig._showcaseTime = 0;
      this.cameraRig.focus.set(sp.x, gy + 1.02, sp.z);
      this.cameraRig.targetFocus.set(sp.x, gy + 1.02, sp.z);
      this.cameraRig.azimuth = heroAz;
      this.cameraRig.targetAzimuth = heroAz;
      updateAllHDDistrictsCulling(sp.x, sp.z, 640);
      if (this.renderer?.shadowMap) this.renderer.shadowMap.needsUpdate = true;
    } else {
      this.cameraRig.focus.set(sp.x, gy + 2.2, sp.z);
      this.cameraRig.targetFocus.set(sp.x, gy + 2.2, sp.z);
      this.cameraRig.azimuth = camAz;
      this.cameraRig.targetAzimuth = camAz;
    }

    const titleZoneEl = document.getElementById("wl-title-live-zone");
    if (titleZoneEl) titleZoneEl.textContent = pal.shortName || pal.name;
    this._onEnterRealm(zoneId, { fromFastTravel: true, silent });
    this._syncCarHudVisibility();
  }

  _streamAllHDDistricts() {
    const extras = SEOUL_HD_DISTRICTS.filter((d) => d.id !== "yeongdeungpo");
    const eager = extras.filter((d) => d.eager);
    const focus = this.cameraRig?.focus || this.crowd?.player?.position || { x: 487, z: 623 };
    const distToDistrict = (d) => {
      const b = d.bounds;
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      return Math.hypot(cx - focus.x, cz - focus.z);
    };
    const lazy = extras.filter((d) => !d.eager).sort((a, b) => distToDistrict(a) - distToDistrict(b));

    const mountOne = async (def, redrawMinimap = true) => {
      try {
        const res = await fetch(def.dataUrl, { cache: "no-cache" });
        if (!res.ok) return false;
        const hdData = await res.json().catch(() => null);
        if (!hdData) return false;
        const mounted = this.seoul?.mountHDDistrict?.(hdData);
        if (mounted?.mounted) {
          this.minimap?.addHDDistrict?.(hdData, { redraw: redrawMinimap });
          if (mounted.furnitureObstacles?.length) {
            this.pedestrians?.addFurnitureObstacles?.(mounted.furnitureObstacles);
          }
          return true;
        }
      } catch {}
      return false;
    };

    const refreshAllColliders = () => {
      this.vehicle?.refreshColliders?.(this.seoul?.osmBuildings || [], this.seoul?.landmarkColliders || []);
    };

    this._hdStreamPromise = (async () => {
      // 1. Eager districts mount in parallel immediately
      const eagerRes = await Promise.all(eager.map((d) => mountOne(d, false)));
      if (eagerRes.some(Boolean)) {
        this.minimap?.refreshBaseMap?.();
        refreshAllColliders();
      }
      // 2. Remaining districts stream gently Nearest-First via idle pacing to avoid frame hitches
      const paceMs = navigator.webdriver ? 90 : 200;
      const idleYield = () =>
        new Promise((resolve) => {
          setTimeout(() => {
            if (!navigator.webdriver && typeof window.requestIdleCallback === "function") {
              window.requestIdleCallback(() => resolve(), { timeout: 220 });
            } else {
              resolve();
            }
          }, paceMs);
        });
      for (let i = 0; i < lazy.length; i++) {
        await idleYield();
        await mountOne(lazy[i], false);
        const camPos = this.cameraRig?.camera?.position;
        if (camPos) updateAllHDDistrictsCulling(camPos.x, camPos.z, 640);
        if ((i + 1) % 7 === 0 || i === lazy.length - 1) {
          refreshAllColliders();
        }
      }
      this.minimap?.refreshBaseMap?.();
      const camPos = this.cameraRig?.camera?.position;
      if (camPos) updateAllHDDistrictsCulling(camPos.x, camPos.z, 760);
      if (this.renderer?.shadowMap) this.renderer.shadowMap.needsUpdate = true;
    })();
  }

  teleportTo(x, z, label = "") {
    if (this.crowd.player.riding) this.leaveAttraction();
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
    updateAllHDDistrictsCulling(cx, cz, 960);
    if (this.renderer?.shadowMap) this.renderer.shadowMap.needsUpdate = true;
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
      this._closeTopbarMoreDrawer();
      if (!pop) return;
      const open = pop.hidden;
      if (open) this._closeGamePopovers({ keep: "quest" });
      pop.hidden = !open;
      if (open) {
        this._updateQuestUi();
        this.screenStack?.push("quest-popover", {
          element: pop,
          trapFocus: true,
          isModal: false,
          close: () => { pop.hidden = true; },
        });
      } else {
        this.screenStack?.remove("quest-popover");
      }
    });
    document.getElementById("btn-quest-close")?.addEventListener("click", () => {
      if (pop) pop.hidden = true;
      this.screenStack?.remove("quest-popover");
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

  getHudLayoutMetrics() {
    const viewportW = window.innerWidth || document.documentElement.clientWidth || 0;
    const viewportH = window.innerHeight || document.documentElement.clientHeight || 0;
    const overflowX = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const selectors = [
      ".wl-topbar-group--primary",
      ".wl-topbar-group--secondary",
      "#wl-car-hud",
      "#wl-jet-hud",
      "#wl-rally-hud",
      "#wl-sub-next",
      "#wl-sub-route",
      "#wl-sub-telemetry",
      "#wl-sub-controls",
      "#wl-sub-recenter",
      "#wl-minimap-dock",
      "#sanctuary-chat",
      ".wl-atmo-capsule",
      "#wl-mobile-pad",
      "#wl-mobile-actions",
      "#wl-zone-banner",
      "#sanctuary-festival-banner",
      "#wl-interact-prompt",
      "#wl-toast",
    ];
    const items = [];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (!el || el.hidden) continue;
      const st = window.getComputedStyle(el);
      if (st.display === "none" || st.visibility === "hidden" || Number(st.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      items.push({ sel, rect: r });
    }
    const overlaps = [];
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        const ix = Math.max(0, Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left));
        const iy = Math.max(0, Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top));
        if (ix > 2 && iy > 2) {
          overlaps.push({ a: a.sel, b: b.sel, areaPx: Math.round(ix * iy) });
        }
      }
    }
    const clipped = [];
    const checkClip = (sel, r) => {
      if (r.right > viewportW + 1 || r.left < -1) {
        clipped.push({ sel, left: Math.round(r.left), right: Math.round(r.right), viewportW });
      }
    };
    for (const it of items) checkClip(it.sel, it.rect);
    const topbar = document.querySelector(".wl-topbar");
    if (topbar) {
      for (const child of topbar.querySelectorAll("button, a, span")) {
        const st = window.getComputedStyle(child);
        if (st.display === "none" || st.visibility === "hidden") continue;
        const cr = child.getBoundingClientRect();
        if (cr.width > 0 && cr.height > 0) checkClip(child.id ? `#${child.id}` : child.textContent?.trim() || "topbar-item", cr);
      }
    }
    return { viewportW, viewportH, overflowX, overlaps, clipped };
  }

  _installOpenGameHarness() {
    const app = this;
    window.__omGame = {
      getStats() {
        const info = app.renderer?.info?.render || {};
        const craftStats = app.craft?.getStats() || {};
        const layout = app.getHudLayoutMetrics();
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
          jet: app.jet?.getTelemetry?.() || null,
          opengameAssets: getRealisticAssetStats(),
          jumpRampsCount: 0,
          rideCount: app.flatRide?.rides?.size || 0,
          coasterCount: app.coaster?.instances?.size || 0,
          minimapReady: Boolean(app.minimap?.canvas),
          guestCount: app.crowd?.getGuestCount?.() || 0,
          audioEnabled: Boolean(app.audio?.enabled),
          audioStats: app.audio?.getAudioStats?.() || null,
          rainWetness: Number((app._rainWetness || 0).toFixed(2)),
          renderFeatures: {
            nightHdriActive: Boolean(getRealisticAssetStats().nightHdriActive),
            sky: app.skyEnv?.getState(),
            bloom: Boolean(app.bloomPass?.enabled),
            softShadowRadius: app.renderer?.shadowMap.enabled ? app.lights.dirLight.shadow.radius : 0,
            planarReflections: Boolean(app.terrain?.getReflectionStats?.()?.active),
            planarReflectionStats: app.terrain?.getReflectionStats?.() || null,
            volumetricLight: Boolean(app.volumetrics?.getStats?.()?.enabled),
            godRays: Boolean(app.perf?.volumetric),
            godRayPassEnabled: Boolean(app.godRayPass?.enabled),
            godRayIntensity: Number((app.godRayPass?.uniforms?.uIntensity?.value || 0).toFixed(4)),
            motionBlur: Boolean(app.perf?.motionBlur),
            motionBlurPassEnabled: Boolean(app.motionBlurPass?.enabled),
            motionBlurStrength: Number((app.motionBlurPass?.uniforms?.uStrength?.value || 0).toFixed(4)),
            gpuParticles: Boolean(app.particles?.getStats?.()?.enabled),
            instancedBridgeBatches: app.seoul?._bridgeInstancedBatches?.length || 0,
            instancedLampCones: app.volumetrics?.getStats?.()?.instancedLampCones || 0,
            instancedNeonSigns: getUrbanInstancedStats().instancedNeonSigns || 0,
            preset: app.perf?.preset || "high",
          },
          kinematics: app.crowd?.getKinematicsTelemetry?.() || { finiteCoords: true },
          festival: { phase: app.atmosphere.festivalPhase, movement: app.atmosphere.festivalMovement },
          rally: app.rally?.getState?.() || null,
          showcaseModelsLoaded: app.rally?.modelsLoaded || 0,
          hudOverlaps: layout.overlaps,
          ...craftStats,
        };
      },
      getHudLayoutMetrics() {
        return app.getHudLayoutMetrics();
      },
      getYeongdeungpoHDStats() {
        return getYeongdeungpoHDStats();
      },
      getAllHDDistrictStats() {
        return getAllHDDistrictStats();
      },
      getPedestrianStats() {
        return app.pedestrians?.getStats?.() || { total: 0, visible: 0, yeongdeungpoCount: 0, finiteCoords: true };
      },
      getStreetFlowStats() {
        return app.streetFlow.getDebugSnapshot();
      },
      whenAssetsReady(timeoutMs = 15000) {
        const startedAt = performance.now();
        const isReadyNow = () => {
          const showcaseModels = app.rally?.modelsLoaded || 0;
          const ydpStats = getYeongdeungpoHDStats();
          const ydpReady = !ydpStats.active || ydpStats.heroModelsLoaded >= ydpStats.heroModelsTotal;
          const og = getRealisticAssetStats();
          return (
            app.vehicle?.isSelectedHeroReady() &&
            showcaseModels >= 3 &&
            ydpReady &&
            (og.hdriLoaded || 0) >= 1 &&
            (og.facadeMapsLoaded || 0) >= 4 &&
            (og.pbrGroundLoaded || 0) >= 2 &&
            (og.propsLoaded || 0) >= 3 &&
            (og.opengameKitsLoaded || 0) >= 1
          );
        };
        const buildSnap = (ready) => {
          const og = getRealisticAssetStats();
          return {
            ready,
            carModels: app.vehicle?.getTelemetry?.()?.blenderModelsLoaded || 0,
            selectedCarReady: Boolean(app.vehicle?.isSelectedHeroReady()),
            showcaseModels: app.rally?.modelsLoaded || 0,
            ogAssets: og,
            elapsedMs: Math.round(performance.now() - startedAt),
          };
        };
        if (isReadyNow()) return Promise.resolve(buildSnap(true));
        return new Promise((resolve) => {
          const timer = setInterval(() => {
            if (isReadyNow() || performance.now() - startedAt >= timeoutMs) {
              clearInterval(timer);
              resolve(buildSnap(isReadyNow()));
            }
          }, 100);
        });
      },
      startRun({ mode = "rally", skipCountdown = false } = {}) {
        if (!app.hasEntered) {
          app._enterPark(mode === "rally" ? "drive" : mode);
        } else {
          const modal = document.getElementById("wl-welcome-modal");
          if (modal) modal.hidden = true;
          app._syncModalOpenClass();
        }
        if (mode === "rally") {
          return app.startRally({ skipCountdown });
        }
        return app.rally?.getState?.() || null;
      },
      restartRun({ skipCountdown = false } = {}) {
        return app.restartRally({ skipCountdown });
      },
      advanceToFinish() {
        return app.rally?.forceFinish(app.audio, (msg) => app.hud?.showToast(msg, 2400)) || null;
      },
      triggerGate(index) {
        return app.rally?.triggerGate(index, app.audio, app.craft, (msg) => app.hud?.showToast(msg, 2200)) || null;
      },
      greetNearby() {
        return app.greetNearby();
      },
      enterSubwaySimulator({ lineId = "subway-line-2", stationCode = "214", dir = 1 } = {}) {
        if (!app.hasEntered) app._enterPark("subway");
        app.boardAttraction("subway", lineId, { stationCode, dir });
        return app.subway?.getSeatState(lineId, 0, 0) || null;
      },
      getSubwayTelemetry() {
        const lid = app.subway?.activeLineId || "subway-line-2";
        return app.subway?.getSeatState(lid, 0, 0) || null;
      },
      triggerFountainShow(fountainId = null) {
        return app.seoul?.triggerFountainShow?.(fountainId) ?? false;
      },
      getFountainStats() {
        return app.seoul?.getFountainStats?.() || { fountainCount: 0, totalDroplets: 0, activeShows: 0 };
      },
      getStrategicMapStats() {
        return {
          hdDistrictsTotal: SEOUL_HD_DISTRICTS.length,
          hdDistrictsLoaded: app.seoul?.loadedHDDistrictIds?.size || 0,
          fountains: app.seoul?.getFountainStats?.() || {},
          waterways: app.seoul?.waterways?.getStats?.() || {},
          landmarkCount: app.seoul?.landmarkCount || 0,
          interactiveCount: app.seoul?.interactiveSpots?.length || 0,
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
        const layout = app.getHudLayoutMetrics();
        const overflowX = layout.overflowX;

        const missionProbe = evaluateMissionProgress({
          ...createDefaultQuestState(),
          boostUsedCount: 1,
          visitedRealms: ["sunlit-meadow", "tropical-lagoon", "spooky-halloween", "alpine-winter"],
          collectedIds: Array.from({ length: 10 }, (_, i) => `coin-${i}`),
          pavilionOpenedCount: 1,
          guestSocialCount: 1,
          fireworkCount: 1,
        });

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
          { name: "selected_blender_car_loaded", pass: Boolean(app.vehicle?.isSelectedHeroReady()) },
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
          { name: "walking_entry_ready", pass: Boolean(document.getElementById("btn-wl-enter-walk") && document.getElementById("btn-wl-walk")) },
          { name: "wide_roads_active", pass: paths.length >= 16 && minRoadW >= 9.5 },
          { name: "no_jump_ramps", pass: !app.vehicle?._ramps?.length },
          { name: "collectibles_finite", pass: Boolean(craftStats.collectiblesFinite) },
          { name: "collectibles_count", pass: (craftStats.totalCoins || 0) === 24 && (craftStats.totalEmblems || 0) === 4 },
          { name: "missions_count", pass: (craftStats.totalMissions || 0) === 6 },
          { name: "no_horizontal_overflow", pass: overflowX <= 1, overflowX },
          { name: "rally_engine_ready", pass: Boolean(app.rally && app.rally.gates.length === 10) },
          { name: "showcase_models_loaded", pass: (app.rally?.modelsLoaded || 0) >= 3, modelsLoaded: app.rally?.modelsLoaded || 0 },
          {
            name: "zero_hud_overlap",
            pass: layout.overlaps.length === 0 && layout.clipped.length === 0,
            overlaps: layout.overlaps,
            clipped: layout.clipped,
          },
          {
            name: "all_missions_completable",
            pass:
              missionProbe.newlyCompleted.length === 6 &&
              missionProbe.vipJustUnlocked === true &&
              typeof app.greetNearby === "function",
          },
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
    this.chat?.updateZoneLabel(pal.shortName || pal.name);
  }

  _showZoneBanner(pal) {
    if (this.crowd?.player?.riding) return;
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
    }, 2200);
  }

  _syncModalOpenClass() {
    const ids = [
      "wl-welcome-modal",
      "wl-rally-finish-modal",
      "wl-stage-modal",
      "wl-subway-modal",
      "wl-publish-modal",
      "sanctuary-reader",
    ];
    const anyOpen = ids.some((id) => {
      const el = document.getElementById(id);
      return Boolean(el && !el.hidden && !el.classList.contains("is-exiting"));
    });
    document.body.classList.toggle("wl-modal-open", anyOpen);
  }

  _closeTopbarMoreDrawer() {
    const topbar = document.getElementById("wl-topbar");
    const moreBtn = document.getElementById("btn-wl-more");
    if (topbar) topbar.classList.remove("is-more-open");
    if (moreBtn) moreBtn.setAttribute("aria-expanded", "false");
  }

  _bindWelcomeGate() {
    document.getElementById("btn-wl-enter-rally")?.addEventListener("click", () => this._enterPark("rally"));
    document.getElementById("btn-wl-enter-park")?.addEventListener("click", () => this._enterPark("drive"));
    document.getElementById("btn-wl-enter-subway")?.addEventListener("click", () => this._enterPark("subway"));
    document.getElementById("btn-wl-enter-jet")?.addEventListener("click", () => this._enterPark("jet"));
    document.getElementById("btn-wl-enter-night")?.addEventListener("click", () => this._enterPark("night_drive"));
    document.getElementById("btn-wl-enter-drone")?.addEventListener("click", () => this._enterPark("drone"));
    document.getElementById("btn-wl-enter-walk")?.addEventListener("click", () => this._enterPark("walk"));

    // Live title-screen Time-of-Day quick preview (낮 · 노을 · 야간)
    const timeBtns = document.querySelectorAll("[data-title-time]");
    timeBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.titleTime;
        if (!mode || !this.atmosphere) return;
        this.atmosphere.setTimeMode(mode);
        this._syncAtmoLabels?.();
        timeBtns.forEach((b) => b.classList.toggle("is-active", b === btn));
        if (this.renderer?.shadowMap) this.renderer.shadowMap.needsUpdate = true;
      });
    });

    const pal = STAGE_PALETTES[this.activeStageId];
    const titleZoneEl = document.getElementById("wl-title-live-zone");
    if (titleZoneEl && pal) titleZoneEl.textContent = pal.shortName || pal.name;
  }

  _closeGamePopovers({ keep = null } = {}) {
    const subPop = document.getElementById("wl-subway-popover");
    const subBtn = document.getElementById("btn-wl-subway-menu");
    if (keep !== "subway" && subPop && !subPop.hidden) {
      subPop.hidden = true;
      subBtn?.setAttribute("aria-expanded", "false");
      subBtn?.classList.remove("is-active");
      this.screenStack?.remove("subway-popover", { restoreFocus: false });
    }
    const menu = document.getElementById("wl-game-menu");
    const menuBtn = document.getElementById("btn-wl-menu");
    if (keep !== "menu" && menu && !menu.hidden) {
      menu.hidden = true;
      menuBtn?.setAttribute("aria-expanded", "false");
      menuBtn?.classList.remove("is-active");
      this.screenStack?.remove("game-menu", { restoreFocus: false });
    }
    const perf = document.getElementById("wl-perf-panel");
    if (keep !== "menu" && keep !== "perf" && perf && !perf.hidden) {
      perf.hidden = true;
      this.screenStack?.remove("perf-panel", { restoreFocus: false });
    }
    const quest = document.getElementById("wl-quest-popover");
    if (keep !== "quest" && quest && !quest.hidden) {
      quest.hidden = true;
      this.screenStack?.remove("quest-popover", { restoreFocus: false });
    }
  }

  _renderGarageCards(containerId) {
    const grid = document.getElementById(containerId);
    if (!grid) return;
    const activeIdx = this.vehicle?.carIndex ?? 0;
    const cards = SEOUL_CARS.map((car, idx) => ({ car, idx, featured: FEATURED_CAR_IDS.has(car.id) }));
    cards.sort((a, b) => Number(b.featured) - Number(a.featured));
    grid.innerHTML = cards.map(({ car, idx, featured }) => {
      const hex = `#${(car.bodyColor >>> 0).toString(16).padStart(6, "0")}`;
      const shortName = featured ? car.name : car.name.split(" ")[0];
      const topKmh = Math.round(car.boostSpeed * 3.8);
      return `
        <button type="button" class="wl-garage-card ${idx === activeIdx ? "is-active" : ""}" data-garage-id="${car.id}" data-garage-idx="${idx}" aria-pressed="${idx === activeIdx}" title="${car.subtitle}">
          <span class="wl-garage-swatch" style="background:${hex}" aria-hidden="true"></span>
          <span class="wl-garage-meta">
            <strong>${shortName}</strong>
            <small>${topKmh} km/h</small>
          </span>
        </button>`;
    }).join("");
    grid.querySelectorAll("[data-garage-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.selectSeoulCar(Number(btn.dataset.garageIdx));
      });
    });
  }

  _syncCarSelectionUi(spec) {
    if (!spec) return;
    const shortName = spec.name.split(" ")[0];
    const hex = `#${(spec.bodyColor >>> 0).toString(16).padStart(6, "0")}`;
    const lbl = document.getElementById("wl-car-cycle-label");
    if (lbl) lbl.textContent = shortName;
    const sw = document.getElementById("wl-car-swatch");
    if (sw) sw.style.background = hex;
    const badge = document.getElementById("wl-car-name-badge");
    if (badge) badge.textContent = shortName;
    const titleCar = document.getElementById("wl-title-live-car");
    if (titleCar) titleCar.textContent = spec.name;
    const avLbl = document.getElementById("wl-avatar-label");
    if (avLbl) avLbl.textContent = spec.name;
    const activeIdx = this.vehicle?.carIndex ?? 0;
    document.querySelectorAll("[data-garage-idx]").forEach((el) => {
      const active = Number(el.dataset.garageIdx) === activeIdx;
      el.classList.toggle("is-active", active);
      el.setAttribute("aria-pressed", String(active));
    });
  }

  selectSeoulCar(index) {
    if (!this.vehicle) return null;
    const spec = this.vehicle.selectCar(index);
    this._syncCarSelectionUi(spec);
    this.audio.playClick(820);
    if (this.hasEntered && !this.vehicle.active && !this.crowd?.player?.riding && this.worldState.mode === "guest") {
      this.toggleDriveMode(true, { silent: true });
    }
    this.hud.showToast(`차량 변경: ${spec.name}`, 2000);
    return spec;
  }

  _bindGameMenus() {
    this._renderGarageCards("wl-welcome-car-grid");
    this._renderGarageCards("wl-menu-garage-grid");
    this._syncCarSelectionUi(this.vehicle?.spec);

    // Subway Line Selector Popover
    const subBtn = document.getElementById("btn-wl-subway-menu");
    const subPop = document.getElementById("wl-subway-popover");
    subBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (!subPop) return;
      const open = subPop.hidden;
      this._closeGamePopovers({ keep: open ? "subway" : null });
      subPop.hidden = !open;
      subBtn.setAttribute("aria-expanded", String(open));
      subBtn.classList.toggle("is-active", open);
      if (open) {
        this.screenStack?.push("subway-popover", {
          element: subPop,
          trapFocus: true,
          isModal: false,
          close: () => {
            subPop.hidden = true;
            subBtn.setAttribute("aria-expanded", "false");
            subBtn.classList.remove("is-active");
          },
        });
      } else {
        this.screenStack?.remove("subway-popover");
      }
    });
    subPop?.querySelectorAll("[data-wl-ride]").forEach((btn) => {
      btn.addEventListener("click", () => this._closeGamePopovers());
    });
    document.getElementById("btn-wl-subway-center")?.addEventListener("click", () => {
      this._closeGamePopovers();
      this._openSubwayModal("routes", true);
    });

    // Game Pause / World Menu Drawer
    const menuBtn = document.getElementById("btn-wl-menu");
    const menu = document.getElementById("wl-game-menu");
    const setMenuOpen = (open) => {
      if (!menu) return;
      if (open) {
        this._closeTopbarMoreDrawer();
        this._closeGamePopovers({ keep: "menu" });
      }
      menu.hidden = !open;
      menuBtn?.setAttribute("aria-expanded", String(open));
      menuBtn?.classList.toggle("is-active", open);
      if (open) {
        this.screenStack?.push("game-menu", {
          element: menu,
          trapFocus: true,
          isModal: false,
          close: () => {
            menu.hidden = true;
            menuBtn?.setAttribute("aria-expanded", "false");
            menuBtn?.classList.remove("is-active");
            const perf = document.getElementById("wl-perf-panel");
            if (perf) perf.hidden = true;
          },
        });
      } else {
        const perf = document.getElementById("wl-perf-panel");
        if (perf) perf.hidden = true;
        this.screenStack?.remove("perf-panel", { restoreFocus: false });
        this.screenStack?.remove("game-menu");
      }
    };
    this._setGameMenuOpen = setMenuOpen;
    menuBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      setMenuOpen(Boolean(menu?.hidden));
    });
    document.getElementById("btn-game-menu-close")?.addEventListener("click", () => setMenuOpen(false));
    document.getElementById("btn-wl-cinema")?.addEventListener("click", () => {
      setMenuOpen(false);
      this._toggleCinemaHud();
    });

    // Sync menu theme toggle button with legacy #theme-toggle
    const menuThemeBtn = document.getElementById("btn-menu-theme");
    const menuThemeLbl = document.getElementById("btn-menu-theme-label");
    const syncThemeLbl = () => {
      if (!menuThemeLbl) return;
      const isDark = document.documentElement.dataset.theme !== "light";
      menuThemeLbl.textContent = isDark ? "라이트 모드" : "다크 모드";
    };
    menuThemeBtn?.addEventListener("click", () => {
      document.getElementById("theme-toggle")?.click();
      syncThemeLbl();
    });
    syncThemeLbl();

    // Desktop Chat Toggle Pill (auto-collapses expanded map to avoid overlap)
    document.getElementById("btn-wl-chat-toggle")?.addEventListener("click", () => {
      if (!this.chat) return;
      const nextOpen = this.chat.collapsed;
      if (nextOpen && this.minimap?.expanded) this.minimap.toggleExpand(false);
      this.chat.setCollapsed(!nextOpen);
      if (nextOpen) this.chat.focusInput();
    });

    // Close drone/architect menu automatically after mode jump
    document.getElementById("btn-wl-drone")?.addEventListener("click", () => setMenuOpen(false));
    document.getElementById("btn-wl-walk")?.addEventListener("click", () => {
      setMenuOpen(false);
      this._closeTopbarMoreDrawer();
      this.toggleWalkMode();
    });
    document.getElementById("btn-wl-firework")?.addEventListener("click", () => setMenuOpen(false));
    document.getElementById("btn-wl-firework-flight")?.addEventListener("click", () => setMenuOpen(false));
    document.getElementById("btn-wl-architect")?.addEventListener("click", () => setMenuOpen(false));

    // Clicking outside floating popovers dismisses them cleanly
    document.addEventListener("click", (ev) => {
      const target = ev.target;
      if (!(target instanceof Element)) return;
      if (target.closest("#wl-subway-popover, #btn-wl-subway-menu, #wl-game-menu, #btn-wl-menu, #wl-perf-panel, #btn-wl-perf, #wl-quest-popover, #btn-wl-quest")) {
        return;
      }
      this._closeGamePopovers();
    });
  }

  _bindRallyControls() {
    document.getElementById("btn-wl-rally")?.addEventListener("click", () => {
      this._closeTopbarMoreDrawer();
      if (!this.hasEntered) this._enterPark("rally");
      else this.startRally();
    });
    document.getElementById("btn-rally-restart")?.addEventListener("click", () => this.restartRally());
    document.getElementById("btn-rally-freeroam")?.addEventListener("click", () => {
      const finModal = document.getElementById("wl-rally-finish-modal");
      if (finModal) finModal.hidden = true;
      this.rally?.stop();
      this._updateRallyHud(this.rally?.getState?.());
      this._syncModalOpenClass();
      this.hud?.showToast("자유 주행 모드로 전환했습니다! 언제든 [그랑프리] 또는 G 키로 다시 도전하세요.", 2800);
    });

    const moreBtn = document.getElementById("btn-wl-more");
    const topbar = document.getElementById("wl-topbar");
    moreBtn?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const open = topbar?.classList.toggle("is-more-open");
      moreBtn.setAttribute("aria-expanded", String(Boolean(open)));
    });
  }

  _formatRallyTime(sec) {
    const safe = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(safe / 60);
    const rem = safe - mins * 60;
    return `${String(mins).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
  }

  startRally({ skipCountdown = false } = {}) {
    if (!this.rally) return null;
    const welcomeModal = document.getElementById("wl-welcome-modal");
    if (welcomeModal) welcomeModal.hidden = true;
    const finishModal = document.getElementById("wl-rally-finish-modal");
    if (finishModal) finishModal.hidden = true;
    const stageModal = document.getElementById("wl-stage-modal");
    if (stageModal) stageModal.hidden = true;
    this._syncModalOpenClass();

    if (this.jet?.active) this.toggleJetMode(false, { silent: true });
    if (!this.vehicle?.active || !this._isCarCameraMode()) {
      this.toggleDriveMode(true, { silent: true });
    }
    this.vehicle?.teleportTo(RALLY_START_POSE.x, RALLY_START_POSE.z, RALLY_START_POSE.heading);
    this.crowd?.setSpawnPosition(RALLY_START_POSE.x, RALLY_START_POSE.z, RALLY_START_POSE.heading);
    this.cameraRig.focus.set(RALLY_START_POSE.x, 1.0, RALLY_START_POSE.z);
    this.cameraRig.targetFocus.set(RALLY_START_POSE.x, 1.0, RALLY_START_POSE.z);
    this.cameraRig.azimuth = RALLY_START_POSE.heading + Math.PI;
    this.cameraRig.targetAzimuth = RALLY_START_POSE.heading + Math.PI;

    const snap = this.rally.start({ skipCountdown });
    this._rallyGoFlashTimer = skipCountdown ? 0.6 : 0;
    this._lastRallyPhase = snap.phase;
    this._updateRallyHud(snap);
    this.audio?.playClick(780);
    this.hud?.showToast("🏁 서울 그랑프리 10게이트 타임어택 출발! 테헤란로 → COEX → 잠실 롯데타워로 질주하세요!", 3200);
    this.canvas?.focus?.();
    return snap;
  }

  restartRally(opts = {}) {
    return this.startRally(opts);
  }

  greetNearby() {
    this.audio?.playHornGreet?.();
    const p = this.vehicle?.state || this.crowd?.player?.position || { x: 487.3, y: 0.5, z: 622.7 };
    const posVec = new THREE.Vector3(p.x, (p.y ?? 0.5), p.z);

    let nearestTraffic = null;
    let bestTrafficDist = 28;
    for (const ag of this.vehicle?._trafficAgents || []) {
      const d = Math.hypot((ag.x || 0) - p.x, (ag.z || 0) - p.z);
      if (d < bestTrafficDist) {
        bestTrafficDist = d;
        nearestTraffic = ag;
      }
    }

    const greetedPed = (!nearestTraffic || bestTrafficDist > 16)
      ? this.pedestrians?.greetNearest?.(p.x, p.z, 18)
      : null;

    let nearestSpot = null;
    let bestSpotDist = 60;
    for (const sp of [...(this.seoul?.interactiveSpots || []), ...(this.pavilion?.interactiveSpots || [])]) {
      if (!sp?.pos) continue;
      const d = posVec.distanceTo(sp.pos);
      if (d < bestSpotDist) {
        bestSpotDist = d;
        nearestSpot = sp;
      }
    }

    const greetLabel = greetedPed
      ? "👋 서울 보행자와 반갑게 인사했습니다! +80"
      : nearestTraffic
        ? "📣 서울 AI 드라이버와 경적 인사! +80"
        : nearestSpot
          ? `📣 [${nearestSpot.label || "서울 랜드마크"}] 교감 인사! +80`
          : "📣 서울 도심 드라이버 라디오 인사! +80";
    this.craft?.recordGuestSocial(posVec, greetLabel);
    this.hud?.showToast(greetLabel, 2400);
    return { ok: true, label: greetLabel };
  }

  _updateRallyHud(snap) {
    const hud = document.getElementById("wl-rally-hud");
    const rallyBtn = document.getElementById("btn-wl-rally");
    const cdEl = document.getElementById("wl-rally-countdown");
    if (!snap) {
      if (hud) hud.hidden = true;
      if (cdEl) cdEl.hidden = true;
      return;
    }

    if (rallyBtn) rallyBtn.classList.toggle("is-active", Boolean(snap.active));
    if (hud) hud.hidden = !snap.active;

    if (snap.active) {
      const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      setT("wl-rally-gate", `${Math.min(snap.totalGates, snap.gateIndex + 1)}/${snap.totalGates}`);
      setT("wl-rally-timer", this._formatRallyTime(snap.elapsedSec));
      setT("wl-rally-score", snap.score.toLocaleString("ko-KR"));
      setT("wl-rally-combo", `x${snap.combo}`);
      setT("wl-rally-dist", `${snap.nextGateDist || 0}m`);
      const arrow = document.getElementById("wl-rally-arrow");
      if (arrow) {
        const deg = ((snap.nextGateAngleRad || 0) * 180) / Math.PI;
        arrow.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      }
    }

    if (this._lastRallyPhase === "countdown" && snap.phase === "racing") {
      this._rallyGoFlashTimer = 0.65;
    }
    this._lastRallyPhase = snap.phase;

    if (cdEl) {
      let nextText = "";
      let isGo = false;
      if (snap.phase === "countdown") {
        nextText = String(Math.max(1, Math.ceil(snap.countdownSec)));
      } else if (this._rallyGoFlashTimer > 0 && snap.phase === "racing") {
        nextText = "GO!";
        isGo = true;
      }
      if (nextText) {
        cdEl.hidden = false;
        cdEl.classList.toggle("is-go", isGo);
        if (this._lastCountdownTxt !== nextText) {
          this._lastCountdownTxt = nextText;
          cdEl.textContent = nextText;
          cdEl.classList.remove("is-pop");
          void cdEl.offsetWidth;
          cdEl.classList.add("is-pop");
        }
      } else {
        this._lastCountdownTxt = "";
        cdEl.hidden = true;
        cdEl.classList.remove("is-pop");
      }
    }
  }

  _showRallyFinishModal(snap) {
    const modal = document.getElementById("wl-rally-finish-modal");
    if (!modal || !snap) return;
    const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setT("wl-finish-rank", snap.rank || "B");
    setT("wl-finish-time", this._formatRallyTime(snap.elapsedSec));
    setT(
      "wl-finish-best",
      snap.bestTimeSec ? `${this._formatRallyTime(snap.bestTimeSec)}${snap.isNewBest ? " (NEW PB!)" : ""}` : "--"
    );
    setT("wl-finish-score", (snap.score || 0).toLocaleString("ko-KR"));
    setT("wl-finish-drift", String(snap.driftBoosts || 0));
    setT("wl-finish-nearmiss", String(snap.nearMisses || 0));
    modal.hidden = false;
    this.screenStack?.push("rally-finish", {
      element: modal,
      trapFocus: true,
      close: () => { modal.hidden = true; },
    });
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
    if (modal) {
      if (navigator.webdriver || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
        modal.hidden = true;
      } else {
        modal.classList.add("is-exiting");
        setTimeout(() => {
          modal.hidden = true;
          modal.classList.remove("is-exiting");
          this._syncModalOpenClass();
        }, 250);
      }
    }
    this._syncModalOpenClass();
    // Auto-unlock studio CC0 audio on first user play gesture unless user explicitly saved mute
    this.audio.unlockFromUserGesture?.({ respectSavedMute: true });
    this._syncAudioUi();
    this.audio.playClick(720);

    const pal = STAGE_PALETTES[this.activeStageId] || STAGE_PALETTES["gangnam-jamsil"];
    const center = pal.center || { x: 487.3, z: 622.7 };
    const carHeading = this.vehicle?.state?.heading ?? -Math.PI * 0.38;

    if (mode === "drone") {
      this.toggleDriveMode(false, { silent: true });
      this.cameraRig.setMode("drone");
      this.cameraRig.focusOn(new THREE.Vector3(center.x, 6, center.z), 108);
      this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
      this.hud.showToast("드론 시점으로 입장했습니다. WASD로 비행할 수 있습니다.", 3600);
    } else if (mode === "rally") {
      this.toggleDriveMode(true, { silent: true });
      this.startRally();
    } else if (mode === "subway") {
      this.boardAttraction("subway", "subway-line-2", { stationCode: "214", dir: 1 });
    } else if (mode === "jet") {
      this.toggleJetMode(true, { silent: false });
    } else if (mode === "walk") {
      this.toggleWalkMode();
    } else {
      if (mode === "night_drive") {
        this.atmosphere.setTimeMode("night");
        this._syncAtmoLabels();
      }
      this.toggleDriveMode(true, { silent: true });
      // Smoothly swoop camera from title front-3/4 orbit straight into rear chase behind the car!
      this.cameraRig.targetAzimuth = carHeading + Math.PI;
      this.cameraRig.targetDistance = 5.45;
      this.cameraRig.targetPitch = 0.155;
      this.hud.showToast(
        mode === "night_drive"
          ? "야간 프리런 출격 · WASD 주행 · Q 드리프트 · Shift 부스터"
          : "자유 드라이브 출격 · WASD 주행 · Q 드리프트 · Space 점프 · G 그랑프리",
        4000
      );
    }
    this._showZoneBanner(pal);
    this.chat?.updateZoneLabel(pal.shortName || pal.name);
    const mobPad = document.getElementById("wl-mobile-pad");
    if (mobPad && mode !== "drone") mobPad.hidden = false;
    this.compass?.update(0, {
      visible: mode !== "rally" && mode !== "subway",
      playerPos: this.crowd.player.position,
      headingDeg: (((-this.cameraRig.targetAzimuth * 180) / Math.PI) % 360 + 360) % 360,
    });
    this.canvas.focus?.();
  }

  _bindVehicleControls() {
    document.getElementById("btn-wl-car-cycle")?.addEventListener("click", () => this.cycleSeoulCar());
    document.getElementById("btn-car-swap")?.addEventListener("click", () => this.cycleSeoulCar());
    document.getElementById("btn-car-greet")?.addEventListener("click", () => this.greetNearby());

    const bindHoldBtn = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const setOn = (on) => {
        if (this.jet?.active && key === "boost") {
          this._jetHudHold.afterburner = on;
        } else {
          this._carHudHold[key] = on;
        }
      };
      el.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        if (this.jet?.active && key === "drift") {
          this._triggerJetBarrelRoll();
          return;
        }
        setOn(true);
      });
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
    document.getElementById("btn-car-cam")?.addEventListener("click", () => this.cycleCarCamera());
    document.getElementById("btn-mob-cam")?.addEventListener("click", () => this.cycleCarCamera());
    document.getElementById("btn-mob-resume-car")?.addEventListener("click", () => this.toggleWalkMode());
  }

  _isCarCameraMode(mode = this.cameraRig?.mode) {
    return mode === "car_chase" || mode === "car_hood" || mode === "car_far";
  }

  cycleCarCamera() {
    if (!this.vehicle?.active) return;
    const order = ["car_chase", "car_hood", "car_far"];
    const labels = { car_chase: "체이스", car_hood: "보닛", car_far: "와이드" };
    const idx = order.indexOf(this._carCameraMode);
    this._carCameraMode = order[(idx + 1) % order.length];
    this.cameraRig.setMode(this._carCameraMode);
    const lbl = document.getElementById("wl-car-cam-label");
    if (lbl) lbl.textContent = labels[this._carCameraMode] || "시점";
    this.audio?.playCameraSnap?.();
    this.hud?.showToast(`카메라 시점: ${labels[this._carCameraMode]}`, 1500);
  }

  _syncAudioUi() {
    const prefs = this.audio?.getPreferences?.() || { enabled: false, master: 0.85, music: 0.72, engine: 1, sfx: 1, ambience: 0.85 };
    const on = Boolean(prefs.enabled);
    const lbl = document.getElementById("wl-audio-label");
    if (lbl) lbl.textContent = on ? "소리" : "음소거";
    document.getElementById("btn-wl-audio")?.classList.toggle("is-active", on);

    const volSlider = document.getElementById("opt-ux-master-vol");
    const volVal = document.getElementById("wl-ux-master-val");
    const pct = Math.round((prefs.master ?? 0.85) * 100);
    if (volSlider) volSlider.value = String(pct);
    if (volVal) volVal.textContent = `${pct}%`;

    const bgmNow = document.getElementById("wl-ux-bgm-now");
    if (bgmNow && prefs.activeBgm) {
      bgmNow.textContent = `BGM: ${prefs.activeBgm.title} (${prefs.activeBgm.subtitle})`;
    }

    document.querySelectorAll("[data-audio-bus]").forEach((btn) => {
      const ch = btn.dataset.audioBus;
      const active = (prefs[ch] ?? 1) > 0.05;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  _bindUxPreferences() {
    const UX_KEY = "wl-ux-prefs-v1";
    const defaults = { shakeScale: 1, hudScale: "normal", reduceFlashing: false };
    let prefs = { ...defaults };
    try {
      const raw = localStorage.getItem(UX_KEY);
      if (raw) prefs = { ...defaults, ...JSON.parse(raw) };
    } catch {}

    const save = () => {
      try { localStorage.setItem(UX_KEY, JSON.stringify(prefs)); } catch {}
    };
    const apply = () => {
      const shake = Number.isFinite(Number(prefs.shakeScale)) ? Math.max(0, Math.min(1, Number(prefs.shakeScale))) : 1;
      this.cameraRig?.setShakeScale?.(shake);
      const scale = ["compact", "normal", "large"].includes(prefs.hudScale) ? prefs.hudScale : "normal";
      document.body.dataset.hudScale = scale;
      const reduceFlash = Boolean(prefs.reduceFlashing);
      this._reduceFlashing = reduceFlash;
      document.body.classList.toggle("wl-reduce-flashing", reduceFlash);
      this.styleChain?.setReduceFlashing?.(reduceFlash);

      document.querySelectorAll("[data-ux-shake]").forEach((b) => {
        b.classList.toggle("is-active", Math.abs(Number(b.dataset.uxShake) - shake) < 0.05);
      });
      document.querySelectorAll("[data-ux-hud-scale]").forEach((b) => {
        b.classList.toggle("is-active", b.dataset.uxHudScale === scale);
      });
      const flashEl = document.getElementById("opt-ux-reduce-flash");
      if (flashEl) flashEl.checked = reduceFlash;
    };

    document.getElementById("opt-ux-master-vol")?.addEventListener("input", (ev) => {
      const v = Number(ev.target.value) / 100;
      this.audio?.setMasterVolume?.(v);
      if (v > 0 && !this.audio?.enabled) this.audio?.unlockFromUserGesture?.({ respectSavedMute: false });
      this._syncAudioUi();
    });
    document.querySelectorAll("[data-audio-bus]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ch = btn.dataset.audioBus;
        const cur = this.audio?.getPreferences?.()?.[ch] ?? 1;
        const restoreVal = ch === "music" ? 0.72 : ch === "ambience" ? 0.85 : 1.0;
        this.audio?.setChannelVolume?.(ch, cur > 0.05 ? 0 : restoreVal);
        this._syncAudioUi();
      });
    });
    document.querySelectorAll("[data-ux-shake]").forEach((btn) => {
      btn.addEventListener("click", () => {
        prefs.shakeScale = Number(btn.dataset.uxShake);
        save();
        apply();
      });
    });
    document.querySelectorAll("[data-ux-hud-scale]").forEach((btn) => {
      btn.addEventListener("click", () => {
        prefs.hudScale = btn.dataset.uxHudScale;
        save();
        apply();
      });
    });
    document.getElementById("opt-ux-reduce-flash")?.addEventListener("change", (ev) => {
      prefs.reduceFlashing = Boolean(ev.target.checked);
      save();
      apply();
    });
    apply();
  }

  _bindJetControls() {
    document.getElementById("btn-wl-jet")?.addEventListener("click", () => {
      this._closeTopbarMoreDrawer();
      if (!this.hasEntered) this._enterPark("jet");
      else this.toggleJetMode();
    });
    document.getElementById("btn-jet-land")?.addEventListener("click", () => this.toggleJetMode(false));
    document.getElementById("btn-mob-jet-land")?.addEventListener("click", () => this.toggleJetMode(false));
    document.getElementById("btn-jet-swap")?.addEventListener("click", () => this.cycleSeoulJet());
    document.getElementById("btn-jet-cam")?.addEventListener("click", () => this.toggleJetCamera());
    document.getElementById("btn-mob-jet-cam")?.addEventListener("click", () => this.toggleJetCamera());
    document.getElementById("btn-jet-roll")?.addEventListener("click", () => this._triggerJetBarrelRoll());
    document.getElementById("btn-mob-jet-roll")?.addEventListener("click", () => this._triggerJetBarrelRoll());
    document.getElementById("btn-jet-festival-flight")?.addEventListener("click", () => {
      if (this.jet?.festivalFlight) this._endFestivalFlight("직접 조종으로 전환했습니다.");
      else this._watchHanRiverFlight();
    });

    const bindJetHold = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      const setOn = (on) => { this._jetHudHold[key] = on; };
      el.addEventListener("pointerdown", (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        try { el.setPointerCapture?.(e.pointerId); } catch {}
        setOn(true);
      });
      el.addEventListener("pointerup", () => setOn(false));
      el.addEventListener("pointerleave", (e) => {
        if (!el.hasPointerCapture?.(e.pointerId)) setOn(false);
      });
      el.addEventListener("pointercancel", () => setOn(false));
      el.addEventListener("lostpointercapture", () => setOn(false));
    };
    bindJetHold("btn-jet-ab", "afterburner");
    bindJetHold("btn-jet-brake", "airbrake");
    bindJetHold("btn-mob-jet-ab", "afterburner");
    bindJetHold("btn-mob-jet-brake", "airbrake");
  }

  _triggerJetBarrelRoll() {
    if (!this.jet?.active) return;
    this._endFestivalFlight();
    const res = this.jet.triggerBarrelRollAndSmoke();
    this.audio?.playJetWhoosh?.();
    this.styleChain?.addTrick("BARREL ROLL", 200, { tone: "cyan" });
    this.hud?.showToast(
      res.smokeActive ? "배럴롤 기동! 에어쇼 연막 ON" : "배럴롤 기동! 에어쇼 연막 OFF",
      1800
    );
  }

  cycleSeoulJet() {
    if (!this.jet) return null;
    const spec = this.jet.cycleJet(1);
    this.audio?.playClick(840);
    if (!this.jet.active && this.hasEntered) this.toggleJetMode(true, { silent: true });
    this.hud?.showToast(`전투기 교체: ${spec.name} — ${spec.subtitle}`, 2600);
    return spec;
  }

  toggleJetCamera() {
    if (!this.jet?.active) return;
    this._jetCameraMode = this._jetCameraMode === "jet_chase" ? "jet_cockpit" : "jet_chase";
    this.cameraRig.setMode(this._jetCameraMode);
    const btn = document.getElementById("btn-jet-cam");
    if (btn) btn.innerHTML = this._jetCameraMode === "jet_cockpit" ? "<kbd>V</kbd> 체이스" : "<kbd>V</kbd> 조종석";
    this.audio?.playCameraSnap?.();
  }

  toggleJetMode(forceFly, { silent = false } = {}) {
    if (!this.jet) return;
    const next = typeof forceFly === "boolean" ? forceFly : !this.jet.active;
    this._endFestivalFlight();
    if (next) {
      if (this.worldState.mode === "architect") {
        this.worldState.setMode("guest");
        this.architect.setActive(false);
      }
      this.rally?.stop?.();
      this._updateRallyHud(null);
      if (this.crowd.player.riding) this.leaveAttraction({ enterDrive: false, silent: true });
      if (this.vehicle?.active) this.toggleDriveMode(false, { silent: true });

      const p = this.crowd.player.position;
      const startH = this.vehicle?.state?.heading ?? Math.PI * 0.6;
      this.jet.enterJet(p.x, p.z, startH, this.terrain?.getHeightAt?.(p.x, p.z) ?? 0);
      this._jetHudHold.afterburner = false;
      this._jetHudHold.airbrake = false;
      this._jetCameraMode = "jet_chase";
      this.cameraRig.setMode("jet_chase");
      this._syncJetHudVisibility();
      this.hud?.syncMode(this.worldState.mode, this.cameraRig.mode);
      if (!silent) {
        this.audio?.playClick(820);
        this.hud?.showToast(
          `${this.jet.spec.name} 출격 · Shift 또는 버너를 길게 눌러 음속 돌파 · W/S 상승·하강 · A/D 선회`,
          4800
        );
      }
      const mobPad = document.getElementById("wl-mobile-pad");
      if (mobPad) mobPad.hidden = false;
      this.canvas?.focus?.();
    } else {
      const land = this.jet.active ? this.jet.exitJet() : null;
      if (land) this.crowd.setSpawnPosition(land.x, land.z, land.heading);
      this._jetHudHold.afterburner = false;
      this._jetHudHold.airbrake = false;
      this.audio?.updateJetEngine?.({ active: false });
      this._syncJetHudVisibility();
      if (!silent) {
        this.toggleDriveMode(true, { silent: true });
        this.hud?.showToast(land?.returning ? "서울 시내 착륙 · 차량 모드로 복귀했습니다." : "안전 착륙 · 차량 모드로 복귀했습니다.", 2400);
      }
    }
  }

  _syncMobileModeButtons() {
    const wrap = document.getElementById("wl-mobile-actions");
    if (!wrap) return;
    const mode = this.jet?.active
      ? "jet"
      : this.crowd?.player?.riding
        ? "subway"
        : this.cameraRig?.mode === "guest_third" ? "walk" : "car";
    wrap.dataset.mobMode = mode;
    const walkButton = document.getElementById("btn-wl-walk");
    walkButton?.setAttribute("aria-pressed", String(mode === "walk"));
    setHudText(walkButton?.querySelector("span"), mode === "walk" ? "차량 탑승" : "보행");
    wrap.querySelectorAll("[data-mob-for]").forEach((btn) => {
      btn.hidden = btn.dataset.mobFor !== mode;
    });
  }

  _syncJetHudVisibility() {
    const active = Boolean(this.hasEntered && this.jet?.active && (this.cameraRig.mode === "jet_chase" || this.cameraRig.mode === "jet_cockpit"));
    document.querySelector(".wl-stage-shell")?.classList.toggle("is-jet-mode", active);
    const hud = document.getElementById("wl-jet-hud");
    if (hud) hud.hidden = !active;
    const reticle = document.getElementById("wl-jet-reticle");
    if (reticle) reticle.hidden = !active;
    const topBtn = document.getElementById("btn-wl-jet");
    if (topBtn) {
      topBtn.classList.toggle("is-active", active);
      topBtn.setAttribute("aria-pressed", active ? "true" : "false");
    }
    this._syncMobileModeButtons();
    if (!active && !this.vehicle?.active) {
      const fx = document.getElementById("wl-speed-fx");
      if (fx) {
        fx.classList.remove("is-active", "is-in-water");
        fx.style.setProperty("--fx-boost", "0");
        fx.style.setProperty("--fx-drift", "0");
      }
    }
    const btnCam = document.getElementById("btn-jet-cam");
    if (btnCam && !active) btnCam.innerHTML = "<kbd>V</kbd> 조종석";
  }

  _updateJetHud(tele) {
    if (!tele?.active) return;
    this._jetHud ??= {
      hud: document.getElementById("wl-jet-hud"),
      badge: document.getElementById("wl-jet-name-badge"),
      kmh: document.getElementById("wl-jet-kmh"),
      mach: document.getElementById("wl-jet-mach"),
      alt: document.getElementById("wl-jet-alt"),
      hdg: document.getElementById("wl-jet-hdg"),
      abFill: document.getElementById("wl-jet-ab-fill"),
      abLabel: document.getElementById("wl-jet-ab-label"),
      status: document.getElementById("wl-jet-status"),
      horizon: document.getElementById("wl-jet-horizon"),
      alert: document.getElementById("wl-jet-alert"),
      tapeIas: document.getElementById("wl-jet-tape-ias"),
      tapeAlt: document.getElementById("wl-jet-tape-alt"),
      fx: document.getElementById("wl-speed-fx"),
    };
    const h = this._jetHud;
    setHudText(h.badge, tele.name);
    setHudText(h.kmh, String(tele.kmh));
    setHudText(h.mach, tele.mach.toFixed(2));
    setHudText(h.alt, String(tele.altitude));
    setHudText(h.hdg, `${String(tele.headingDeg).padStart(3, "0")}°`);
    setHudText(h.tapeIas, String(tele.kmh));
    setHudText(h.tapeAlt, String(tele.altitude));
    const course = this.jet.festivalFlight;
    const sonicImpact = tele.sonicProgress !== null;
    const approachingMach = tele.sonicApproach >= 0.48;
    if (h.abFill) h.abFill.style.width = `${course ? Math.round(course.progress * 100) : tele.abFuel}%`;
    setHudText(h.abLabel, course ? "코스" : "AB");
    if (h.hud) {
      h.hud.classList.toggle("is-mach1", tele.mach >= 1.0);
      h.hud.classList.toggle("is-warning", tele.pullUpWarning);
      h.hud.classList.toggle("is-outside", tele.outsideMap);
    }
    if (h.horizon) {
      const pitchShift = Math.max(-22, Math.min(22, ((this.jet?.state?.pitch || 0) * 180 / Math.PI) * 0.7));
      h.horizon.style.transform = `translateY(${pitchShift.toFixed(1)}px) rotate(${(-tele.bankDeg * 0.55).toFixed(1)}deg)`;
    }
    if (h.fx) {
      const jetHigh = Boolean(tele.abActive || tele.mach >= 0.92);
      h.fx.classList.toggle("is-active", jetHigh);
      h.fx.classList.remove("is-in-water");
      const glow = sonicImpact ? 1 - tele.sonicProgress * 0.55 : tele.abActive ? 0.38 + tele.sonicApproach * 0.16 : 0.28;
      const glowStr = Math.min(1, glow).toFixed(2);
      if (h.fx.style.getPropertyValue("--fx-boost") !== glowStr) h.fx.style.setProperty("--fx-boost", glowStr);
      if (h.fx.style.getPropertyValue("--fx-drift") !== "0") h.fx.style.setProperty("--fx-drift", "0");
    }
    const flightWarning = tele.pullUpWarning ? "PULL UP" : "";
    const returnBearing = String(tele.homeHeadingDeg).padStart(3, "0");
    const alertTxt = flightWarning || (sonicImpact ? "음속 돌파" : approachingMach ? "마하 1 접근"
      : tele.outsideMap ? `외곽 비행 · 서울 ${returnBearing}°` : tele.mach >= 1.0 ? `MACH ${tele.mach.toFixed(2)}` : "");
    if (h.alert) {
      h.alert.hidden = !alertTxt;
      h.alert.classList.toggle("is-sonic", !flightWarning && (approachingMach || sonicImpact));
      h.alert.classList.toggle("is-outside", !flightWarning && !approachingMach && !sonicImpact && tele.outsideMap);
      if (alertTxt) setHudText(h.alert, alertTxt);
    }
    const outsideDistance = tele.outsideMapKm < 0.1
      ? `${Math.max(1, Math.round(tele.outsideMapKm * 1000))} m` : `${tele.outsideMapKm.toFixed(1)} km`;
    const statusTxt = course ? "한강 축제 관람 비행" : tele.pullUpWarning
      ? "저고도 주의 · W 상승"
      : tele.outsideMap
        ? `외곽 ${outsideDistance} · 서울 ${returnBearing}°`
        : approachingMach
          ? "마하 1 접근 · 버너 유지"
          : tele.abActive
          ? "애프터버너 가동"
          : tele.smokeActive
            ? "에어쇼 연막 ON · Q 토글"
            : "순항 비행 · W 상승 / S 하강";
    setHudText(h.status, statusTxt);
  }

  toggleWalkMode() {
    if (!this.hasEntered) return this._enterPark("walk");
    if (this.cameraRig.mode === "guest_third") {
      this.toggleDriveMode(true);
      this.canvas.focus?.();
      return;
    }
    if (this.jet?.active) this.toggleJetMode(false, { silent: true });
    if (this.crowd.player.riding) this.leaveAttraction();
    if (this.worldState.mode === "architect") {
      this.worldState.setMode("guest");
      this.architect.setActive(false);
    }
    this.rally?.stop();
    this._updateRallyHud(this.rally?.getState?.());
    this.toggleDriveMode(false, { silent: true });
    this.cameraRig.setMode("guest_third");
    const player = this.crowd.player;
    this.cameraRig.focusOn(new THREE.Vector3(player.position.x, player.position.y + 1.5, player.position.z), 6.8);
    this.cameraRig.targetAzimuth = player.facing + Math.PI;
    this.cameraRig.azimuth = this.cameraRig.targetAzimuth;
    this.cameraRig.targetPitch = 0.30;
    player.root.visible = true;
    this._syncCarHudVisibility();
    this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
    this.hud.showToast("도보 탐방 · WASD 이동 · Shift 달리기 · B 차량 탑승", 3300);
    const mobilePad = document.getElementById("wl-mobile-pad");
    if (mobilePad) mobilePad.hidden = false;
    this.canvas.focus?.();
  }

  toggleDriveMode(forceDrive, { silent = false } = {}) {
    if (!this.vehicle) return;
    const next = typeof forceDrive === "boolean" ? forceDrive : true;
    if (next) {
      if (this.jet?.active) this.toggleJetMode(false, { silent: true });
      if (this.worldState.mode === "architect") {
        this.worldState.setMode("guest");
        this.architect.setActive(false);
      }
      if (this.crowd.player.riding) {
        const prev = this.crowd.player.riding;
        this.subway?.setRideBoost(prev.id, 1.0);
        this.subway?.stopPlayerControl();
        document.querySelector(".wl-stage-shell")?.classList.remove("is-subway-mode");
        const coach = document.getElementById("wl-sub-coach");
        if (coach) coach.hidden = true;
        const dropPos = this.subway ? this.subway.getStationPosition(prev.id) : new THREE.Vector3(28, 1, 276);
        this.crowd.leaveRide(dropPos);
        this.hud.updateRideTelemetry(null);
      }
      const p = this.crowd.player.position;
      const walking = this.cameraRig.mode === "guest_third";
      this.vehicle.enterCar(p.x, p.z, walking ? this.crowd.player.facing : this.vehicle.state.heading || Math.PI, walking ? p.y : Infinity);
      if (this.crowd?.player?.root) this.crowd.player.root.visible = false;
      this.cameraRig.setMode(this._carCameraMode || "car_chase");
      this.cameraRig.targetAzimuth = this.vehicle.state.heading + Math.PI;
      this.cameraRig.azimuth = this.cameraRig.targetAzimuth;
      if (!silent) {
        this.audio.playClick(760);
        this.hud.showToast(`🏎️ ${this.vehicle.spec.name} 탑승! Space 유압점프 · Shift 부스터 · C 차량교체`, 3200);
      }
    } else {
      if (this.vehicle.active) {
        const dropPos = this.vehicle.exitCar();
        this.crowd.setSpawnPosition(dropPos.x, dropPos.z, this.vehicle.state.heading, dropPos.y);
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
    this._syncCarSelectionUi(spec);
    this.audio.playClick(820);
    if (!this.vehicle.active && this.hasEntered) {
      this.toggleDriveMode(true, { silent: true });
    }
    this.hud.showToast(`차량 변경: ${spec.name} — ${spec.subtitle}`, 2400);
  }

  _syncCarHudVisibility() {
    const active = Boolean(this.hasEntered && this.vehicle?.active && this._isCarCameraMode());
    const hud = document.getElementById("wl-car-hud");
    if (hud) hud.hidden = !active;
    this._syncMobileModeButtons();
    if (!active && !this.jet?.active) {
      const fx = document.getElementById("wl-speed-fx");
      if (fx) {
        fx.classList.remove("is-active", "is-in-water");
        fx.style.setProperty("--fx-boost", "0");
        fx.style.setProperty("--fx-drift", "0");
      }
    }
  }

  _updateCarHud(tele) {
    if (!tele || !tele.active) return;
    this._carHud ??= Object.fromEntries(Object.entries({
      hud: "wl-car-hud",
      speed: "wl-car-kmh",
      gear: "wl-car-gear",
      nitro: "wl-car-nitro-pct",
      limit: "wl-car-limit",
      rpmFill: "wl-car-rpm-fill",
      nitroFill: "wl-car-nitro-fill",
      rpmArc: "wl-car-rpm-arc",
      nitroArc: "wl-car-nitro-arc",
      fx: "wl-speed-fx",
      status: "wl-car-status",
    }).map(([key, id]) => [key, document.getElementById(id)]));
    const { hud, speed, gear, nitro, limit, rpmFill, nitroFill, rpmArc, nitroArc, fx, status } = this._carHud;
    if (hud) {
      hud.classList.toggle("is-boosting", Boolean(tele.boosting));
      hud.classList.toggle("is-drifting", Boolean(tele.drifting && !tele.inWater));
      hud.classList.toggle("is-in-water", Boolean(tele.inWater));
    }
    setHudText(speed, String(tele.kmh));
    setHudText(gear, tele.inWater ? "W" : String(tele.gear));
    setHudText(nitro, `${tele.nitro}%`);
    setHudText(limit, `LIM ${tele.speedLimitKmh}`);
    const rpmPct = Math.max(0, Math.min(100, Math.round(tele.rpm01 * 100)));
    const nitroPct = Math.max(0, Math.min(100, Number(tele.nitro) || 0));
    const rpmWidth = `${rpmPct}%`;
    const nitroWidth = `${nitroPct}%`;
    if (rpmFill && rpmFill.style.width !== rpmWidth) rpmFill.style.width = rpmWidth;
    if (nitroFill && nitroFill.style.width !== nitroWidth) nitroFill.style.width = nitroWidth;
    setHudAttribute(rpmArc, "stroke-dashoffset", String(100 - rpmPct));
    setHudAttribute(rpmArc, "stroke", tele.rpm01 > 0.86 ? "#f43f5e" : tele.rpm01 > 0.62 ? "#facc15" : "#22d3ee");
    setHudAttribute(nitroArc, "stroke-dashoffset", (100 - nitroPct).toFixed(1));
    if (fx) {
      const highSpeed = tele.kmh > 95 || tele.boosting || tele.drifting || tele.inWater;
      fx.classList.toggle("is-active", highSpeed);
      fx.classList.toggle("is-in-water", Boolean(tele.inWater));
      const boostGlow = tele.boosting ? 1.0 : tele.driftBoostActive ? 0.85 : tele.kmh > 105 ? Math.min(0.45, (tele.kmh - 105) / 60) : 0;
      const driftGlow = tele.drifting && !tele.inWater ? 0.85 : 0;
      const boostValue = boostGlow.toFixed(2);
      const driftValue = driftGlow.toFixed(2);
      if (fx.style.getPropertyValue("--fx-boost") !== boostValue) fx.style.setProperty("--fx-boost", boostValue);
      if (fx.style.getPropertyValue("--fx-drift") !== driftValue) fx.style.setProperty("--fx-drift", driftValue);
    }
    if (status) {
      const label = tele.inWater
        ? `침수 · 리스폰 ${tele.respawnSec.toFixed(1)}s`
        : tele.driftBoostActive
          ? "DRIFT BOOST"
          : tele.boosting
            ? `NITRO BOOST · MAX ${tele.boostLimitKmh}`
            : !tele.grounded
              ? `AIR ${tele.airTime.toFixed(1)}s`
              : tele.handbrakeDrifting
                ? `DRIFT ${tele.driftTime.toFixed(1)}s`
                : tele.drifting
                  ? "SLIP DRIFT"
                : `드리프트 Q · 제한 ${tele.speedLimitKmh}`;
      setHudText(status, label);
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

    document.getElementById("btn-mob-jump")?.addEventListener("pointerdown", (e) => {
      if (!this.hasEntered || !this.jet?.active) return;
      e.stopPropagation();
      this._jetHudHold.airbrake = true;
    });
    document.getElementById("btn-mob-jump")?.addEventListener("pointerup", () => { this._jetHudHold.airbrake = false; });
    document.getElementById("btn-mob-jump")?.addEventListener("pointerleave", () => { this._jetHudHold.airbrake = false; });
    document.getElementById("btn-mob-jump")?.addEventListener("click", () => {
      if (!this.hasEntered) return;
      if (this.jet?.active) return;
      if (this.vehicle?.active) {
        this._carHudHold.jumpPulse = true;
      } else {
        this.crowd.celebratePlayer();
      }
    });
    document.getElementById("btn-mob-greet")?.addEventListener("click", () => {
      if (!this.hasEntered) return;
      this.greetNearby();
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
    document.getElementById("btn-mob-chat")?.addEventListener("click", () => {
      if (!this.chat) return;
      this.chat.setCollapsed(!this.chat.collapsed);
      if (!this.chat.collapsed) this.chat.focusInput();
    });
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
      text.textContent = `여의도 한강 불꽃축제 · ${ev.countdown}초 뒤 시작`;
    } else if (phase === "show" || phase === "movement") {
      banner.hidden = false;
      text.textContent = ev.title;
    } else if (phase === "burst") {
      const cameraPosition = this.cameraRig.camera.position;
      const closeEnough = !ev.festival || Math.hypot(ev.x - cameraPosition.x, ev.y - cameraPosition.y, ev.z - cameraPosition.z) < 850;
      const now = this.clock.elapsedTime;
      if (closeEnough && now - this._lastFireworkAudio > 0.29) {
        this._lastFireworkAudio = now;
        this.audio.playFireworkBoom();
      }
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
    document.getElementById("btn-wl-firework")?.addEventListener("click", () => this._watchHanRiverFestival());
    document.getElementById("btn-wl-firework-flight")?.addEventListener("click", () => this._watchHanRiverFlight());
    document.getElementById("btn-wl-night-toggle")?.addEventListener("click", () => {
      this._closeTopbarMoreDrawer();
      const next = this.atmosphere.getTimeKey() === "night" ? "day" : "night";
      this.atmosphere.setTimeMode(next);
      this._syncAtmoLabels();
      this.hud.showToast(
        next === "night"
          ? "야간 시네마틱 프리뷰 — Night HDRI·볼류메트릭·한강 평면 반사 가동!"
          : "맑은 낮 모드로 복귀했습니다."
      );
    });
    this._syncAtmoLabels();
  }

  _watchHanRiverFlight() {
    if (!this.hasEntered) this._enterPark("jet");
    else if (!this.jet.active) this.toggleJetMode(true, { silent: true });
    if (this.jet.festivalFlight) return;
    if (this._jetCameraMode === "jet_cockpit") this.toggleJetCamera();

    this.jet.startFestivalFlight();
    this.atmosphere.requestHanRiverFestival({ restart: true });
    this._motionBlurCtrl.reset();
    this._syncFestivalFlightUi();
    this._syncAtmoLabels();
    this.canvas.focus();
  }

  _syncFestivalFlightUi() {
    const guided = Boolean(this.jet.festivalFlight);
    document.querySelector(".wl-stage-shell")?.classList.toggle("is-festival-flight", guided);
    const button = document.getElementById("btn-jet-festival-flight");
    setHudAttribute(button, "aria-pressed", String(guided));
    setHudText(button, guided ? "직접 조종" : "축제 코스");
  }

  _endFestivalFlight(message) {
    if (!this.jet?.festivalFlight) return;
    this.jet.endFestivalFlight();
    this._syncFestivalFlightUi();
    if (message) this.hud.showToast(message, 2400);
  }

  _watchHanRiverFestival() {
    if (!this.hasEntered) this._enterPark("drone");
    if (this.worldState.mode === "architect") {
      this.worldState.setMode("guest");
      this.architect.setActive(false);
    }
    if (this.cameraRig.mode !== "drone") this.toggleDroneCamera();
    const rig = this.cameraRig;
    this._festivalView = true;
    document.querySelector(".wl-stage-shell")?.classList.add("is-festival-view");
    rig.focus.copy(this.atmosphere.fireworkShow.aim);
    rig.targetFocus.copy(rig.focus);
    const portrait = rig.camera.aspect < 0.85;
    rig.distance = rig.targetDistance = portrait ? 405 : 247;
    rig.azimuth = rig.targetAzimuth = Math.PI - (portrait ? 0.02 : 0.13);
    rig.pitch = rig.targetPitch = portrait ? 0.04 : 0.10;
    this._motionBlurCtrl.reset();
    this.atmosphere.requestHanRiverFestival();
    this._syncAtmoLabels();
    this.canvas.focus();
  }

  _syncAtmoLabels() {
    const labels = this.atmosphere.getStatusLabels();
    const tEl = document.getElementById("atmo-time-text");
    const sEl = document.getElementById("atmo-season-text");
    if (tEl) tEl.textContent = labels.timeLabel;
    if (sEl) sEl.textContent = labels.seasonLabel;
    const isNight = labels.timeKey === "night";
    const nBtn = document.getElementById("btn-wl-night-toggle");
    const nLbl = document.getElementById("wl-night-toggle-label");
    if (nBtn) {
      nBtn.classList.toggle("is-active", isNight);
      nBtn.setAttribute("aria-pressed", isNight ? "true" : "false");
    }
    if (nLbl) nLbl.textContent = isNight ? "낮으로" : "야간";
  }

  _bindPerfOptimizer() {
    const panel = document.getElementById("wl-perf-panel");
    document.getElementById("btn-wl-perf")?.addEventListener("click", () => {
      if (!panel) return;
      const open = panel.hidden;
      panel.hidden = !open;
      if (open) {
        this.screenStack?.push("perf-panel", {
          element: panel,
          trapFocus: true,
          isModal: false,
          close: () => { panel.hidden = true; },
        });
      } else {
        this.screenStack?.remove("perf-panel");
      }
    });
    document.getElementById("btn-perf-close")?.addEventListener("click", () => {
      if (panel) panel.hidden = true;
      this.screenStack?.remove("perf-panel");
    });

    document.querySelectorAll("[data-perf-preset]").forEach((btn) => {
      btn.addEventListener("click", () => this.applyPerfPreset(btn.dataset.perfPreset));
    });

    const autoBtn = document.getElementById("btn-perf-auto");
    autoBtn?.addEventListener("click", () => {
      this.perf.autoGuard = !this.perf.autoGuard;
      autoBtn.textContent = `자동 가드: ${this.perf.autoGuard ? "켜짐" : "꺼짐"}`;
    });

    document.getElementById("opt-perf-reflections")?.addEventListener("change", (ev) => {
      this.perf.reflections = Boolean(ev.target.checked);
      this.terrain?.setPlanarReflectionEnabled?.(this.perf.reflections, this.perf.preset);
    });
    document.getElementById("opt-perf-volumetric")?.addEventListener("change", (ev) => {
      this.perf.volumetric = Boolean(ev.target.checked);
      this.volumetrics?.setEnabled?.(this.perf.volumetric);
      this.vehicle?.setVolumetricEnabled?.(this.perf.volumetric);
      if (this.godRayPass) this.godRayPass.enabled = this.perf.volumetric;
    });
    document.getElementById("opt-perf-motionblur")?.addEventListener("change", (ev) => {
      this.perf.motionBlur = Boolean(ev.target.checked);
      if (this.motionBlurPass) this.motionBlurPass.enabled = this.perf.motionBlur;
      if (!this.perf.motionBlur) this._motionBlurCtrl?.reset();
    });
    document.getElementById("opt-perf-particles")?.addEventListener("change", (ev) => {
      this.perf.particles = Boolean(ev.target.checked);
      this.particles?.setEnabled?.(this.perf.particles);
      this.vehicle?.setExternalParticlesActive?.(this.perf.particles);
    });
    document.getElementById("opt-perf-bloom")?.addEventListener("change", (ev) => {
      this.perf.bloom = Boolean(ev.target.checked);
      if (this.bloomPass) this.bloomPass.enabled = this.perf.bloom;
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
  }

  _applyPixelRetroMode() {
    const retro = Boolean(this.perf.pixelRetro);
    this.canvas.classList.toggle("is-pixel-retro", retro);
    const pr = retro ? 0.42 : (this.perf.preset === "high" ? Math.min(window.devicePixelRatio || 1, 1.5) : this.perf.preset === "balanced" ? Math.min(window.devicePixelRatio || 1, 1.25) : 1);
    this.renderer.setPixelRatio(pr);
    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || 640;
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.terrain?.resizeReflection?.(w, h);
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
      this.perf.reflections = true;
      this.perf.volumetric = true;
      this.perf.motionBlur = true;
      this.perf.particles = true;
      this.perf.bloom = true;
      this.perf.shadows = true;
      this.perf.outlines = true;
      this.perf.weather = true;
      this.perf.guests = 0;
      const pr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.renderer.setPixelRatio(pr);
      this.composer.setPixelRatio(pr);
    } else if (preset === "balanced") {
      this.perf.reflections = true;
      this.perf.volumetric = true;
      this.perf.motionBlur = true;
      this.perf.particles = true;
      this.perf.bloom = true;
      this.perf.shadows = true;
      this.perf.outlines = false;
      this.perf.weather = true;
      this.perf.guests = 0;
      const pr = Math.min(window.devicePixelRatio || 1, 1.25);
      this.renderer.setPixelRatio(pr);
      this.composer.setPixelRatio(pr);
    } else {
      this.perf.reflections = false;
      this.perf.volumetric = false;
      this.perf.motionBlur = false;
      this.perf.particles = true;
      this.perf.bloom = false;
      this.perf.shadows = false;
      this.perf.outlines = false;
      this.perf.weather = true;
      this.perf.guests = 0;
      this.renderer.setPixelRatio(1);
      this.composer.setPixelRatio(1);
    }

    const parent = this.canvas.parentElement;
    const w = parent?.clientWidth || window.innerWidth;
    const h = parent?.clientHeight || 640;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.enabled = this.perf.bloom;
    this.terrain?.setPlanarReflectionEnabled?.(this.perf.reflections, preset);
    this.terrain?.resizeReflection?.(w, h);
    this.volumetrics?.setQuality?.(preset);
    this.volumetrics?.setEnabled?.(this.perf.volumetric);
    this.vehicle?.setVolumetricEnabled?.(this.perf.volumetric);
    if (this.godRayPass) this.godRayPass.enabled = this.perf.volumetric;
    if (this.motionBlurPass) this.motionBlurPass.enabled = this.perf.motionBlur;
    this.particles?.setQuality?.(preset);
    this.atmosphere.fireworkShow.setQuality(preset);
    this.particles?.setEnabled?.(this.perf.particles);
    this.vehicle?.setExternalParticlesActive?.(this.perf.particles);
    if (!this.perf.motionBlur) this._motionBlurCtrl?.reset();

    this.renderer.shadowMap.enabled = this.perf.shadows;
    this.lights.dirLight.castShadow = this.perf.shadows;
    if (this.perf.shadows && this.lights.dirLight.shadow) {
      const targetSize = preset === "high" ? 1536 : 1024;
      if (this.lights.dirLight.shadow.mapSize.x !== targetSize) {
        this.lights.dirLight.shadow.mapSize.set(targetSize, targetSize);
        this.lights.dirLight.shadow.map?.dispose();
        this.lights.dirLight.shadow.map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;
    }
    this._applyOutlineVisibility(this.perf.outlines);
    this.atmosphere.setWeatherEnabled(this.perf.weather);
    this.crowd.setGuestLimit(0);

    // Sync checkboxes & buttons
    const setChk = (id, v) => { const el = document.getElementById(id); if (el) el.checked = v; };
    setChk("opt-perf-reflections", this.perf.reflections);
    setChk("opt-perf-volumetric", this.perf.volumetric);
    setChk("opt-perf-motionblur", this.perf.motionBlur);
    setChk("opt-perf-particles", this.perf.particles);
    setChk("opt-perf-bloom", this.perf.bloom);
    setChk("opt-perf-shadows", this.perf.shadows);
    setChk("opt-perf-outlines", this.perf.outlines);
    setChk("opt-perf-weather", this.perf.weather);
    document.querySelectorAll("[data-perf-preset]").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.perfPreset === preset);
    });
    this.hud.updateParkStat(1 + (this.chat?.peers?.size || 0), this.vehicle?.getTelemetry?.()?.aiTrafficCount || 0);
    this.hud.showToast(`그래픽 품질을 '${preset === "high" ? "높음 (10FX)" : preset === "balanced" ? "보통 (균형)" : "저사양 60fps"}'으로 최적화했습니다.`);
  }

  _bindInteractPrompt() {
    document.getElementById("wl-interact-prompt")?.addEventListener("click", () => {
      if (this.nearbySpot) this._triggerInteraction(this.nearbySpot);
    });
  }

  _triggerInteraction(spot) {
    if (!spot) return;
    this.audio.playClick(680);

    if (spot.kind === "pavilion" || spot.kind === "mega_billboard") {
      this.openPavilion(spot.archiveKey);
      return;
    }
    if (spot.kind === "subway") {
      this.boardAttraction("subway", spot.id, { stationCode: spot.stationCode });
      return;
    }
    if (spot.kind === "station_passage") {
      if (this.cameraRig.mode !== "guest_third") return;
      const to = spot.destination;
      this.teleportTo(to.exitX, to.exitZ);
      this.hud.showToast(spot.id === "noryangjin-market-passage" ? "노량진수산시장 입구" : "노량진역 입구", 1900);
      return;
    }
    if (spot.kind === "seoul_landmark") {
      const pos = spot.pos || this.crowd.player.position;
      this.crowd.celebratePlayer();
      if (spot.action === "firework") {
        if (spot.id === "lm-63building") this._watchHanRiverFestival();
        else this.atmosphere.launchManualFirework(pos.x, pos.z, 5);
        this.craft?.recordFireworkShow(pos);
      } else if (spot.action === "fountain_show") {
        this.seoul?.triggerFountainShow?.(spot.fountainId || null);
        this.audio.playClick(660);
        this.hud.showToast(`⛲ [${spot.label}] 분수 조명 쇼가 18초간 시작되었습니다!`, 3600);
        this.craft?.recordGuestSocial?.(pos, `⛲ [${spot.label || "서울 분수대"}] 분수 쇼 감상! +80`);
        return;
      } else if (spot.action === "bell") {
        this.audio.playClick(520);
      }
      this.craft?.recordGuestSocial?.(pos, `📣 [${spot.label || "서울 랜드마크"}] 교감 인사! +80`);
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
      this.hud.showToast("불꽃 네 발이 밤하늘을 향해 올라갑니다.");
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

  _handleSubwayEvent(lineId, lineNo, ev) {
    if (!ev || this.crowd?.player?.riding?.id !== lineId) return;
    if (ev.type === "approaching" && ev.station) {
      this.audio.playSubwayStationChime();
      const ctrl = this.subway?.getPlayerControlState?.();
      if (ctrl?.ttsEnabled) {
        const meta = getStationMeta(ev.station);
        const tfText = meta.transfers?.length
          ? `${meta.transfers.map((t) => t.label).join(", ")}으로 갈아타실 분은 이번 역에서 내리시기 바랍니다. `
          : "";
        const sideTxt = meta.doorSide === "left" ? "왼쪽" : "오른쪽";
        this.audio.speakSubwayAnnouncement(`이번 역은 ${ev.station.name}, ${ev.station.name}역입니다. ${tfText}내리실 문은 ${sideTxt}입니다.`);
      }
    } else if (ev.type === "doors_opening") {
      this.audio.playSubwayDoorChime(true);
    } else if (ev.type === "doors_closing") {
      this.audio.playSubwayDoorChime(false);
    }
  }

  _dismissSubwayCoach() {
    this._subwayCoachDismissed = true;
    const coach = document.getElementById("wl-sub-coach");
    if (coach) coach.hidden = true;
  }

  _bindSubwaySimulatorUi() {
    this._subwayModalLineId = "subway-line-2";
    this._subwayModalDir = 1;
    this._subwayCoachDismissed = false;
    this._lastSubwayCabView = "ride_pov";

    const dismissCoach = () => this._dismissSubwayCoach();

    // HUD Control Buttons
    document.getElementById("btn-sub-accel")?.addEventListener("click", () => {
      dismissCoach();
      this.subway?.adjustNotch(1);
      this.audio.playClick(760);
    });
    document.getElementById("btn-sub-brake")?.addEventListener("click", () => {
      dismissCoach();
      this.subway?.adjustNotch(-1);
      this.audio.playClick(540);
    });
    document.getElementById("btn-sub-neutral")?.addEventListener("click", () => {
      dismissCoach();
      this.subway?.setNotch(0);
      this.audio.playClick(620);
    });
    document.getElementById("btn-sub-eb")?.addEventListener("click", () => {
      dismissCoach();
      this.subway?.setNotch(-7);
      this.audio.playClick(340);
      this.hud?.showToast("🚨 비상제동(EB) 체결!", 1800);
    });
    document.getElementById("btn-sub-door")?.addEventListener("click", () => {
      dismissCoach();
      const res = this.subway?.toggleDoors();
      if (res && !res.ok) this.hud?.showToast("열차가 완전히 정차한 후 출입문을 여닫을 수 있습니다.", 1800);
    });
    document.getElementById("btn-sub-auto")?.addEventListener("click", () => {
      dismissCoach();
      const on = this.subway?.toggleAutoPilot();
      this.audio.playClick(on ? 820 : 600);
      this.hud?.showToast(on ? "🤖 자동 운전(ATO) 활성화 — 정밀 정차·출입문 자동 제어" : "🕹️ 직접 운전 모드 전환 — W 가속 · S 제동 · Space 중립 · D 출입문", 2400);
    });
    document.getElementById("btn-sub-cabin")?.addEventListener("click", () => {
      dismissCoach();
      this._toggleSubwayCabinView();
    });
    document.getElementById("btn-sub-view")?.addEventListener("click", () => {
      dismissCoach();
      this._cycleSubwayCameraView();
    });
    document.getElementById("btn-sub-mult")?.addEventListener("click", () => {
      const m = this.subway?.cycleSpeedMult();
      this.audio.playClick(720);
      this.hud?.showToast(`⏱️ 운행 배속 ${m}× 전환`, 1400);
    });
    document.getElementById("btn-sub-wiper")?.addEventListener("click", () => {
      const on = this.subway?.toggleWiper();
      const chk = document.getElementById("opt-sub-wiper");
      if (chk) chk.checked = Boolean(on);
      this.audio.playClick(660);
    });
    document.getElementById("btn-sub-leave")?.addEventListener("click", () => this.leaveAttraction());
    document.getElementById("wl-sub-recenter")?.addEventListener("click", () => this.cameraRig.recenterRideLook());

    // First-drive Coach Quick Actions
    document.getElementById("btn-sub-coach-skip")?.addEventListener("click", dismissCoach);
    document.getElementById("btn-sub-coach-manual")?.addEventListener("click", () => {
      dismissCoach();
      this.subway?.toggleAutoPilot(false);
      this.subway?.setNotch(3);
      this.hud?.showToast("🕹️ 직접 출발(P3)! S 제동 · Space 중립 · D 출입문", 2400);
    });
    document.getElementById("btn-sub-coach-auto")?.addEventListener("click", () => {
      dismissCoach();
      this.subway?.toggleAutoPilot(true);
      this.hud?.showToast("🤖 자동 운전으로 잠실철교를 출발합니다!", 2200);
    });
    document.getElementById("btn-sub-coach-cabin")?.addEventListener("click", () => {
      dismissCoach();
      this._toggleSubwayCabinView(true);
    });

    // Open/Close Route & Chosung Search Modal
    const openModal = (tab = "routes", focusSearch = false) => this._openSubwayModal(tab, focusSearch);
    document.getElementById("btn-sub-roundel")?.addEventListener("click", () => openModal("routes", false));
    document.getElementById("btn-sub-route")?.addEventListener("click", () => openModal("routes", true));
    document.getElementById("btn-sub-menu")?.addEventListener("click", () => openModal("routes", false));
    document.getElementById("btn-sub-modal-close")?.addEventListener("click", () => this._closeSubwayModal());
    document.getElementById("wl-subway-modal")?.addEventListener("click", (ev) => {
      if (ev.target.id === "wl-subway-modal") this._closeSubwayModal();
    });

    // Modal Tabs
    document.querySelectorAll("[data-sub-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = btn.dataset.subTab;
        document.querySelectorAll("[data-sub-tab]").forEach((b) => {
          const active = b.dataset.subTab === tab;
          b.classList.toggle("is-active", active);
          b.setAttribute("aria-selected", String(active));
        });
        for (const id of ["routes", "records", "settings"]) {
          const pane = document.getElementById(`wl-sub-pane-${id}`);
          if (pane) pane.hidden = id !== tab;
        }
        if (tab === "records") this._renderSubwayRecords();
      });
    });

    // Direction Toggle (내선순환 +1 / 외선순환 -1)
    document.querySelectorAll("[data-sub-dir]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._subwayModalDir = Number(btn.dataset.subDir) === -1 ? -1 : 1;
        document.querySelectorAll("[data-sub-dir]").forEach((b) => {
          b.classList.toggle("is-mint", Number(b.dataset.subDir) === this._subwayModalDir);
        });
        if (this.crowd?.player?.riding && this.subway?.activeLineId === this._subwayModalLineId) {
          this.subway.setDirection(this._subwayModalLineId, this._subwayModalDir);
          this.hud?.showToast(`🔄 ${this._subwayModalDir > 0 ? "내선순환" : "외선순환"} 방향으로 전환했습니다.`, 2000);
        }
      });
    });

    // Line Filter Pills
    document.querySelectorAll("[data-sub-line]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._subwayModalLineId = btn.dataset.subLine || "subway-line-2";
        document.querySelectorAll("[data-sub-line]").forEach((b) => {
          b.classList.toggle("is-mint", b.dataset.subLine === this._subwayModalLineId);
        });
        this._renderSubwayStationList();
      });
    });

    // Chosung Station Search Input
    const searchEl = document.getElementById("wl-sub-station-search");
    searchEl?.addEventListener("input", () => this._renderSubwayStationList(searchEl.value));

    // Settings Checkboxes
    document.getElementById("opt-sub-assist")?.addEventListener("change", (ev) => {
      this.subway?.setStopAssist(ev.target.checked);
    });
    document.getElementById("opt-sub-tts")?.addEventListener("change", (ev) => {
      this.subway?.setTtsEnabled(ev.target.checked);
    });
    document.getElementById("opt-sub-wiper")?.addEventListener("change", (ev) => {
      this.subway?.toggleWiper(Boolean(ev.target.checked));
    });
    document.getElementById("btn-sub-replay-coach")?.addEventListener("click", () => {
      this._subwayCoachDismissed = false;
      this._closeSubwayModal();
      const coach = document.getElementById("wl-sub-coach");
      if (coach && this.crowd?.player?.riding) coach.hidden = false;
    });

    // Render 6 Scenic Quick-Jump Presets once
    const presetGrid = document.getElementById("wl-sub-preset-grid");
    if (presetGrid) {
      presetGrid.innerHTML = SCENIC_JUMP_PRESETS.map(
        (p) => `
        <button type="button" class="wl-sub-preset-card" data-sub-preset="${p.id}">
          <strong>${p.title}</strong>
          <span>${p.subtitle}</span>
        </button>`
      ).join("");
      presetGrid.addEventListener("click", (ev) => {
        const card = ev.target.closest("[data-sub-preset]");
        if (!card) return;
        const preset = SCENIC_JUMP_PRESETS.find((p) => p.id === card.dataset.subPreset);
        if (!preset) return;
        this._closeSubwayModal();
        this.boardAttraction("subway", preset.lineId, { stationCode: preset.stationCode, dir: preset.dir });
        this.hud?.showToast(`🚆 [${preset.title}] 구간으로 즉시 출격했습니다!`, 2600);
      });
    }
  }

  _openSubwayModal(tab = "routes", focusSearch = false) {
    const modal = document.getElementById("wl-subway-modal");
    if (!modal) return;
    if (this.subway?.activeLineId) {
      this._subwayModalLineId = this.subway.activeLineId;
    }
    document.querySelectorAll("[data-sub-line]").forEach((b) => {
      b.classList.toggle("is-mint", b.dataset.subLine === this._subwayModalLineId);
    });
    document.querySelectorAll("[data-sub-tab]").forEach((b) => {
      const active = b.dataset.subTab === tab;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    for (const id of ["routes", "records", "settings"]) {
      const pane = document.getElementById(`wl-sub-pane-${id}`);
      if (pane) pane.hidden = id !== tab;
    }
    this._renderSubwayStationList(document.getElementById("wl-sub-station-search")?.value || "");
    this._renderSubwayRecords();
    modal.hidden = false;
    this.screenStack?.push("subway-modal", {
      element: modal,
      trapFocus: true,
      autoFocus: !focusSearch,
      close: () => { modal.hidden = true; },
    });
    if (focusSearch) {
      setTimeout(() => document.getElementById("wl-sub-station-search")?.focus(), 40);
    }
  }

  _closeSubwayModal() {
    const modal = document.getElementById("wl-subway-modal");
    if (modal) modal.hidden = true;
    this.screenStack?.remove("subway-modal");
  }

  _renderSubwayStationList(query = "") {
    const listEl = document.getElementById("wl-sub-station-list");
    const countEl = document.getElementById("wl-sub-search-count");
    if (!listEl || !this.subway) return;

    const q = String(query || "").trim();
    const all = this.subway.getAllStationsIndex();
    const pool = q ? all : all.filter((s) => s.lineId === this._subwayModalLineId);
    const matches = searchSeoulStations(q, pool);
    if (countEl) countEl.textContent = `${matches.length}개 역`;

    const roundelEl = document.getElementById("wl-sub-modal-roundel");
    const titleEl = document.getElementById("wl-sub-modal-title");
    const activeInst = this.subway.instances.get(this._subwayModalLineId);
    if (roundelEl && activeInst) {
      roundelEl.textContent = String(activeInst.def.lineNo).replace(/[^0-9]/g, "") || "2";
      roundelEl.style.background = activeInst.def.color;
    }
    if (titleEl && activeInst) {
      titleEl.textContent = `서울 ${activeInst.def.lineNo} 운전 센터`;
    }

    listEl.innerHTML = matches.length
      ? matches
          .map((s) => {
            const meta = getStationMeta(s);
            const tfs = (meta.transfers || [])
              .map((t) => `<span class="wl-sub-tf-pill" style="background:${t.color}">${t.label}</span>`)
              .join("");
            return `
            <div class="wl-sub-stn-card">
              <div class="wl-sub-stn-info">
                <div class="wl-sub-stn-head">
                  <span class="wl-mm-search-code" style="background:${s.lineColor}">${s.code}</span>
                  <strong>${s.name}</strong>
                  <span style="font-size:10px;opacity:.65;">${meta.en}</span>
                </div>
                <div class="wl-sub-stn-meta">
                  <span>${meta.level} · ${meta.platformType} · 출구 ${meta.exits}</span>
                  ${tfs}
                </div>
              </div>
              <div class="wl-sub-stn-actions">
                <button type="button" class="wl-sub-btn is-mint" data-sub-launch-line="${s.lineId}" data-sub-launch-code="${s.code}">출발</button>
                <button type="button" class="wl-sub-btn" data-sub-warp-x="${s.exitX ?? s.x}" data-sub-warp-z="${s.exitZ ?? s.z + 18}" data-sub-warp-name="${s.lineNo} ${s.name}">이동</button>
              </div>
            </div>`;
          })
          .join("")
      : `<p class="wl-sub-empty">검색 결과가 없습니다. 초성(예: ㄱㄴ, ㅈㅅ, ㅎㄷ) 또는 역 번호(214, 222)를 입력해 보세요.</p>`;

    listEl.onclick = (ev) => {
      const launchBtn = ev.target.closest("[data-sub-launch-line]");
      if (launchBtn) {
        this._closeSubwayModal();
        this.boardAttraction("subway", launchBtn.dataset.subLaunchLine, {
          stationCode: launchBtn.dataset.subLaunchCode,
          dir: this._subwayModalDir,
        });
        return;
      }
      const warpBtn = ev.target.closest("[data-sub-warp-x]");
      if (warpBtn) {
        this._closeSubwayModal();
        this.teleportTo(Number(warpBtn.dataset.subWarpX), Number(warpBtn.dataset.subWarpZ), warpBtn.dataset.subWarpName);
      }
    };
  }

  _renderSubwayRecords() {
    const ctrl = this.subway?.getPlayerControlState?.();
    if (!ctrl) return;
    const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const count = ctrl.records.length;
    setT("wl-rec-total", `${ctrl.totalPoints.toLocaleString("ko-KR")}점`);
    setT("wl-rec-avg", count ? `${Math.round(ctrl.totalPoints / count)}점` : "--");
    setT("wl-rec-streak", `${ctrl.bestStreak}회`);
    setT("wl-rec-count", `${count}역`);

    const wrap = document.getElementById("wl-sub-records-list");
    if (!wrap) return;
    if (!count) {
      wrap.innerHTML = `<p class="wl-sub-empty">첫 역 정차를 기다리고 있습니다. 역에 정차하면 정밀 정차 오차(±cm)·승차감·정시 운행 점수가 기록됩니다.</p>`;
      return;
    }
    wrap.innerHTML = ctrl.records
      .map((r) => {
        const err = r.errorCm === 0 ? "0 cm 정위치" : r.errorCm > 0 ? `+${r.errorCm} cm 초과` : `${Math.abs(r.errorCm)} cm 전`;
        const delta = Math.abs(r.deltaSec) <= 12 ? "정시" : r.deltaSec > 12 ? `조착 ${r.deltaSec}s` : `지연 ${Math.abs(r.deltaSec)}s`;
        return `
        <div class="wl-sub-rec-row">
          <strong>${r.code} ${r.name}</strong>
          <span class="wl-stat-mono">${err}</span>
          <span class="wl-stat-mono">승차감 ${r.comfort}%</span>
          <span>${delta} (${r.scheduledText})</span>
          <strong style="color:#69ffc0;text-align:right;">${r.score}점 (${r.grade})</strong>
        </div>`;
      })
      .join("");
  }

  _cycleSubwayCameraView() {
    const order = ["ride_pov", "ride_windshield", "ride_chase"];
    const curIdx = order.indexOf(this.cameraRig.mode);
    const next = order[(curIdx + 1) % order.length];
    this._lastSubwayCabView = next;
    this.setCameraMode(next);
    const names = { ride_pov: "운전실 (TCMS 계기판)", ride_windshield: "앞창 광각 시야", ride_chase: "열차 외부 체이스" };
    this.hud?.showToast(`📷 시점 전환: ${names[next] || next}`, 1600);
  }

  _toggleSubwayCabinView(forceOn = null) {
    const isCabin = this.cameraRig.mode === "ride_cabin";
    const nextOn = typeof forceOn === "boolean" ? forceOn : !isCabin;
    if (nextOn) {
      if (!isCabin) this._lastSubwayCabView = this.cameraRig.mode;
      this.setCameraMode("ride_cabin");
      this.hud?.showToast("🚃 3D 객실 시점(Q) — 역 정차 시 스크린도어·환승 표지판과 승객을 볼 수 있습니다.", 2400);
    } else {
      this.setCameraMode(this._lastSubwayCabView || "ride_pov");
      this.hud?.showToast("🚆 운전실 시점으로 복귀했습니다.", 1600);
    }
  }

  boardAttraction(kind, id, { stationCode = null, dir = null } = {}) {
    if (this.worldState.mode === "architect") this.toggleArchitectMode(false);
    this.rally?.stop();
    this._updateRallyHud(null);
    if (this.jet?.active) this.toggleJetMode(false, { silent: true });
    if (this.vehicle?.active) this.toggleDriveMode(false, { silent: true });
    if (!this.hasEntered) {
      this.hasEntered = true;
      const modal = document.getElementById("wl-welcome-modal");
      if (modal) modal.hidden = true;
      this._syncModalOpenClass();
    }
    let targetId = id;
    if (kind === "subway" || kind === "coaster") {
      const realmLine = STAGE_PALETTES[this.activeStageId]?.primarySubwayId || "subway-line-2";
      if (!id || id === "auto") {
        targetId = this.subway?.instances?.has(realmLine) ? realmLine : "subway-line-2";
      } else {
        targetId = this.subway?.instances?.has(id) ? id : "subway-line-2";
      }
      if (!targetId) return;
      this.keys.forward = this.keys.backward = this.keys.left = this.keys.right = this.keys.sprint = this.keys.drift = this.keys.jump = false;
      this.subway?.startPlayerControl(targetId, { stationCode, dir });
      this.crowd.boardRide("coaster", targetId, 0);
      document.querySelector(".wl-stage-shell")?.classList.add("is-subway-mode");
      this._lastSubwayCabView = "ride_pov";
      this.cameraRig.setMode("ride_pov");
      this.hud.syncMode(this.worldState.mode, this.cameraRig.mode);
      this.audio.playClick(740);

      const coach = document.getElementById("wl-sub-coach");
      if (coach && !this._subwayCoachDismissed) {
        coach.hidden = false;
      }

      const lineDef = this.subway?.instances?.get(targetId)?.def;
      this.hud.showToast(
        `🚇 ${lineDef?.lineNo || "2호선"} 운전 시뮬레이터 출격! W/S 노치 · A 자동운전 · Q 3D객실 · L 역 찾기(초성 ㄱㄴ)`,
        3800
      );
      this.chat?.updateZoneLabel(`${lineDef?.lineNo || "전철"} 운전 중`);
      return;
    }
  }

  leaveAttraction({ enterDrive = true, silent = false } = {}) {
    const prev = this.crowd.player.riding;
    if (!prev) return;
    this.subway?.setRideBoost(prev.id, 1.0);
    this.subway?.stopPlayerControl();
    document.querySelector(".wl-stage-shell")?.classList.remove("is-subway-mode");
    const coach = document.getElementById("wl-sub-coach");
    if (coach) coach.hidden = true;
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
    if (this.jet?.active) this.toggleJetMode(false, { silent: true });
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
      if (this.jet?.active) this.toggleJetMode(false, { silent: true });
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
      if (!this.hasEntered) {
        if (!down || ev?.repeat || ev?.metaKey || ev?.ctrlKey || ev?.altKey) return;
        if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
        if (code === "Enter") { ev?.preventDefault(); this._enterPark("drive"); }
        else if (code === "KeyG") { ev?.preventDefault(); this._enterPark("rally"); }
        else if (code === "Digit2") { ev?.preventDefault(); this._enterPark("subway"); }
        else if (code === "KeyF") { ev?.preventDefault(); this._enterPark("jet"); }
        else if (code === "KeyB") { ev?.preventDefault(); this._enterPark("walk"); }
        return;
      }
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (down && (ev?.metaKey || ev?.ctrlKey || ev?.altKey)) {
        // Modifier chord: release directional keys without disturbing Shift sprint!
        clearMotionKeys();
        return;
      }
      // Dedicated Subway Driver Simulator keybindings while aboard a train!
      if (this.crowd?.player?.riding) {
        if (!down) return;
        if (code === "KeyW" || code === "ArrowUp") {
          ev?.preventDefault();
          this._dismissSubwayCoach();
          this.subway?.adjustNotch(1);
          return;
        }
        if (code === "KeyS" || code === "ArrowDown") {
          ev?.preventDefault();
          this._dismissSubwayCoach();
          this.subway?.adjustNotch(-1);
          return;
        }
        if (code === "Space" && !ev?.repeat) {
          ev?.preventDefault();
          this._dismissSubwayCoach();
          this.subway?.setNotch(0);
          return;
        }
        if (code === "KeyE" && !ev?.repeat) {
          this._dismissSubwayCoach();
          this.subway?.setNotch(-7);
          this.hud?.showToast("🚨 비상제동(EB) 체결!", 1800);
          return;
        }
        if (code === "KeyD" && !ev?.repeat) {
          this._dismissSubwayCoach();
          const res = this.subway?.toggleDoors();
          if (res && !res.ok) this.hud?.showToast("정차 후 출입문을 여닫을 수 있습니다.", 1600);
          return;
        }
        if (code === "KeyA" && !ev?.repeat) {
          this._dismissSubwayCoach();
          const on = this.subway?.toggleAutoPilot();
          this.hud?.showToast(on ? "🤖 자동 운전 활성화" : "🕹️ 직접 운전 전환", 1800);
          return;
        }
        if (code === "KeyQ" && !ev?.repeat) {
          this._dismissSubwayCoach();
          this._toggleSubwayCabinView();
          return;
        }
        if (code === "KeyV" && !ev?.repeat) {
          this._dismissSubwayCoach();
          this._cycleSubwayCameraView();
          return;
        }
        if (code === "KeyC" && !ev?.repeat) {
          this.cameraRig.recenterRideLook();
          return;
        }
        if (code === "KeyT" && !ev?.repeat) {
          const m = this.subway?.cycleSpeedMult();
          this.hud?.showToast(`⏱️ 운행 배속 ${m}×`, 1400);
          return;
        }
        if (code === "KeyR" && !ev?.repeat) {
          const on = this.subway?.toggleWiper();
          const chk = document.getElementById("opt-sub-wiper");
          if (chk) chk.checked = Boolean(on);
          return;
        }
        if (code === "KeyM" && !ev?.repeat) {
          const on = this.audio.toggle();
          const lbl = document.getElementById("wl-audio-label");
          if (lbl) lbl.textContent = on ? "소리" : "음소거";
          document.getElementById("btn-wl-audio")?.classList.toggle("is-active", Boolean(on));
          this.hud?.showToast(on ? "서울 2호선 사운드 켜짐" : "음소거", 1600);
          return;
        }
        if ((code === "KeyL" || code === "Slash") && !ev?.repeat) {
          ev?.preventDefault();
          const subModal = document.getElementById("wl-subway-modal");
          if (subModal && !subModal.hidden) this._closeSubwayModal();
          else this._openSubwayModal("routes", code === "Slash");
          return;
        }
      }

      if (down && code === "KeyL" && !ev?.repeat && this.worldState.mode === "guest") {
        const subModal = document.getElementById("wl-subway-modal");
        if (subModal && !subModal.hidden) this._closeSubwayModal();
        else this._openSubwayModal("routes", true);
        return;
      }

      if (down && code === "KeyM" && !ev?.repeat && !this.crowd?.player?.riding) {
        this.minimap?.toggleExpand();
        return;
      }
      if (down && code === "KeyB" && !ev?.repeat) {
        ev?.preventDefault();
        this.toggleWalkMode();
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
      } else if (down && code === "KeyF" && !ev?.repeat && this.worldState.mode === "guest") {
        this.toggleJetMode();
      } else if (down && code === "KeyV" && !ev?.repeat && this.jet?.active) {
        this.toggleJetCamera();
      } else if (down && code === "KeyV" && !ev?.repeat && this.vehicle?.active && this.worldState.mode === "guest") {
        this.cycleCarCamera();
      } else if (down && code === "KeyQ" && !ev?.repeat && this.jet?.active) {
        this._triggerJetBarrelRoll();
      } else if (down && code === "KeyC" && this.worldState.mode === "guest") {
        if (this.jet?.active) this.cycleSeoulJet();
        else this.cycleSeoulCar();
      } else if (down && code === "KeyG" && !ev?.repeat && this.worldState.mode === "guest") {
        this.startRally();
      } else if (down && code === "KeyH" && !ev?.repeat && this.worldState.mode === "guest") {
        this.greetNearby();
      } else if (down && code === "Backspace" && !ev?.repeat) {
        ev?.preventDefault();
        this._toggleCinemaHud();
      } else if (down && code === "KeyE" && this.worldState.mode === "guest" && this.nearbySpot) {
        this._triggerInteraction(this.nearbySpot);
      } else if (down && code === "Escape") {
        this._handleEscapeAction();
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
      const h = parent?.clientHeight || Math.max(560, window.innerHeight);
      const pr = this.perf?.pixelRetro
        ? 0.42
        : (this.perf?.preset === "high" ? Math.min(window.devicePixelRatio || 1, 1.5) : this.perf?.preset === "balanced" ? Math.min(window.devicePixelRatio || 1, 1.25) : 1);
      this.renderer.setPixelRatio(pr);
      this.renderer.setSize(w, h, false);
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
      this.terrain?.resizeReflection?.(w, h);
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

    if (this.perf.autoGuard) {
      const lowThresh = this.perf.preset === "high" ? 24 : 12;
      const streakNeed = this.perf.preset === "high" ? 5 : 10;
      if (fps < lowThresh) {
        this.perf.lowFpsStreak++;
        if (this.perf.lowFpsStreak >= streakNeed) {
          this.perf.lowFpsStreak = 0;
          if (this.perf.preset === "high") this.applyPerfPreset("balanced");
          else if (this.perf.preset === "balanced" && !navigator.webdriver) this.applyPerfPreset("low");
        }
      } else {
        this.perf.lowFpsStreak = 0;
      }
    } else {
      this.perf.lowFpsStreak = 0;
    }
  }

  _updateProximityPrompt() {
    const promptBtn = document.getElementById("wl-interact-prompt");
    const labelEl = document.getElementById("wl-interact-label");
    if (!promptBtn || !labelEl) return;
    if (!this.hasEntered || this.worldState.mode !== "guest" || this.crowd.player.riding || this.jet?.active || this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect") {
      this.nearbySpot = null;
      promptBtn.hidden = true;
      return;
    }

    const pos = this.crowd.player.position;
    const candidates = [
      this.subway?.findNearestInteractable(pos),
      this.seoul?.findNearestInteractable(pos, { allowPassages: this.cameraRig.mode === "guest_third" }),
      this.pavilion?.findNearestInteractable(pos),
      this.flatRide?.findNearestInteractable(pos),
    ].filter(Boolean);

    let chosen = null;
    let bestDist = Infinity;
    for (const c of candidates) {
      if (!c?.pos) continue;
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
    if (this._disposed || this._pausedForBFCache || document.hidden) {
      this._rafId = 0;
      return;
    }
    this._rafId = requestAnimationFrame(() => this._loop());
    const rawDt = this.clock.getDelta();
    const realDt = Math.min(rawDt, 0.05);
    const dt = this.cameraRig.getSimDt ? this.cameraRig.getSimDt(realDt) : realDt;
    this._updateFpsAndAutoGuard(rawDt);

    // Track continuous spatial biome blending & auto-morph theme on realm entry!
    const gpState = this.gamepad?.poll(realDt, {
      uiActive: !this.hasEntered || (this.screenStack?.size || 0) > 0,
    });
    const isFlyingNow = Boolean(this.hasEntered && this.jet?.active);
    const atmoCenter = (this._isCarCameraMode() || isFlyingNow) ? this.crowd.player.position : this.cameraRig.focus;
    const biomeState = getDominantZoneAt(atmoCenter.x, atmoCenter.z, this.activeStageId);
    const outsideInFlight = isFlyingNow && getDistanceBeyondSeoulMap(atmoCenter.x, atmoCenter.z, this.terrain.size) > 0;
    if (this.hasEntered && !outsideInFlight && biomeState.zoneId !== this.activeStageId) {
      this._onEnterRealm(biomeState.zoneId);
    }
    const emitStateForAtmo = this.vehicle?.active ? this.vehicle.getParticleEmissionState?.() : null;
    if (emitStateForAtmo) {
      this._tmpCarVel.x = emitStateForAtmo.velX;
      this._tmpCarVel.z = emitStateForAtmo.velZ;
    } else {
      this._tmpCarVel.x = 0;
      this._tmpCarVel.z = 0;
    }
    const festivalDt = Math.min(rawDt, 0.2);
    this.atmosphere.update(dt, atmoCenter, biomeState, this._tmpCarVel, festivalDt);

    const skyState = this.atmosphere.getSkyState();
    const isNight = Boolean(skyState.isNight);
    if (this._festivalView && (!isNight || this.cameraRig.mode !== "drone")) {
      this._festivalView = false;
      document.querySelector(".wl-stage-shell")?.classList.remove("is-festival-view");
    }
    const isRaining = Boolean(this.atmosphere.isRaining());
    const timeKey = this.atmosphere.getTimeKey();
    const nightFactor = timeKey === "night" ? 1.0 : timeKey === "sunset" ? 0.55 : timeKey === "dawn" ? 0.35 : 0.0;
    const sunsetFactor = Math.max(skyState.sunsetFactor || 0, (skyState.dawnFactor || 0) * 0.85, timeKey === "sunset" ? 0.85 : 0);
    const snowAmount = skyState.snowAmount || 0;
    const targetWet = isRaining ? 1.0 : 0.0;
    const elev = timeKey === "night" ? -4 : timeKey === "sunset" ? 5 : timeKey === "dawn" ? 8 : 34;
    const turb = timeKey === "sunset" ? 6.5 : timeKey === "dawn" ? 4.8 : 2.8;
    this.skyEnv.updateAtmosphere({
      elevationDeg: elev, azimuthDeg: 145, turbidity: turb, rayleigh: timeKey === "night" ? 0.45 : 1.45,
      nightFactor, isRaining, sunDirection: skyState.sunDir,
    });
    const festival = this.atmosphere.getFestivalGlow(this.cameraRig.camera.position);
    this._rainWetness += (targetWet - this._rainWetness) * Math.min(1, realDt * 1.8);
    setRealisticWeatherState({
      nightFactor,
      rainWetness: this._rainWetness,
      snowAmount,
      sunsetFactor,
      sunDir: skyState.sunDir,
      elapsedSec: this.clock.elapsedTime,
    });
    this.vehicle?.setRainWetness?.(this._rainWetness);
    if (this.bloomPass) {
      // The HDR threshold favors window interiors, jet exhaust and fireworks over painted surfaces.
      const targetStrength = (isNight ? 0.21 : 0.115) + festival * 0.13 + (skyState.bloomBoost || 0) * 0.09;
      const targetThresh = (isNight ? 0.96 : 1.15) - festival * 0.14;
      this.bloomPass.strength += (targetStrength - this.bloomPass.strength) * Math.min(1, dt * 4);
      this.bloomPass.threshold += (targetThresh - this.bloomPass.threshold) * Math.min(1, dt * 4);
    }
    if (this.renderer) {
      const targetExp = timeKey === "night" ? 1.28 : isRaining ? 1.03 : timeKey === "sunset" ? 1.02 : 1.04;
      this.renderer.toneMappingExposure += (targetExp - this.renderer.toneMappingExposure) * Math.min(1, dt * 3);
    }

    this.terrain.update(dt, isNight, {
      timeKey,
      isRaining,
      sunDir: skyState.sunDir,
      nightFactor,
      rainWetness: this._rainWetness,
    });
    this._landmarkView.cameraPos = this.cameraRig.camera.position;
    this._landmarkView.nightFactor = nightFactor;
    this._landmarkView.rainWetness = this._rainWetness;
    this.seoul?.update(dt, isNight, this._landmarkView);
    this.streetFlow.update(dt);
    syncUrbanTrafficSignals(this.streetFlow);
    const activeRiding = this.crowd.player.riding;
    const preRideSeat = activeRiding
      ? this.subway?.getSeatState(activeRiding.id, 0, activeRiding.carIndex || 0)
      : null;
    this.subway?.update(dt, isNight, preRideSeat, {
      cameraMode: this.cameraRig.mode,
      isRaining,
      cameraPos: this.cameraRig.camera.position,
    });
    this.coaster.update(dt, isNight);
    this.flatRide.update(dt, isNight, this.cameraRig.camera.position);
    this.pavilion.update(isNight, this.cameraRig.camera.position);

    const isDriving = Boolean(this.hasEntered && this.vehicle?.active && this._isCarCameraMode());
    let carTele = null;
    if (isDriving) {
      const gpSteer = gpState?.steerX || 0;
      const carInput = {
        forward: this.keys.forward || (this.keys.analogY || 0) > 0.18 || (gpState?.throttle || 0) > 0.12,
        backward: this.keys.backward || (this.keys.analogY || 0) < -0.18 || (gpState?.brake || 0) > 0.12,
        left: this.keys.left || (this.keys.analogX || 0) < -0.18 || gpSteer < -0.16,
        right: this.keys.right || (this.keys.analogX || 0) > 0.18 || gpSteer > 0.16,
        boost: this.keys.sprint || this._carHudHold.boost || Boolean(gpState?.boost),
        drift: this.keys.drift || this._carHudHold.drift || Boolean(gpState?.drift),
        jump: this.keys.jump || this._carHudHold.jumpPulse,
      };
      this._carHudHold.jumpPulse = false;
      this.vehicle.update(dt, carInput, isNight, this.cameraRig.camera.position);
      carTele = this.vehicle.getTelemetry();
      this.crowd.player.position.set(this.vehicle.state.x, this.vehicle.state.y, this.vehicle.state.z);
      this._updateCarHud(carTele);
      this.styleChain?.sampleVehicleFrame(dt, carTele);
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
    // Codex P1 #8: 차량 물리 갱신 직후 최신 방출 상태(충돌/드리프트/부스트/속도) 재취득
    const latestEmitState = this.vehicle?.active ? this.vehicle.getParticleEmissionState?.() : null;
    if (latestEmitState) {
      this._tmpCarVel.x = latestEmitState.velX;
      this._tmpCarVel.z = latestEmitState.velZ;
    } else {
      this._tmpCarVel.x = 0;
      this._tmpCarVel.z = 0;
    }
    this._syncReflectionExclusions();
    this.pedestrians?.update(
      dt,
      this.cameraRig.camera.position,
      this.vehicle?.active ? this.vehicle.state : null,
      { isRaining }
    );

    const basis = this.cameraRig.getGroundBasis();
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || 640;

    const walking = this.hasEntered && this.cameraRig.mode === "guest_third";
    this.crowd.player.root.visible = walking;
    const walkInput = walking ? {
      forward: this.keys.forward,
      backward: this.keys.backward,
      left: this.keys.left,
      right: this.keys.right,
      sprint: this.keys.sprint,
      analogX: this.keys.analogX || gpState?.steerX || 0,
      analogY: this.keys.analogY || (gpState?.throttle || 0) - (gpState?.brake || 0),
    } : null;
    this.crowd.update(dt, walkInput, basis, this.subway, this.flatRide, this.cameraRig.camera, w, h, {
      isRaining: this.atmosphere.isRaining(),
      constrainPlayer: walking ? this._constrainWalker ??= (position, heading) => this.vehicle?.constrainWalking(position, heading) : undefined,
    });

    if (this._rallyGoFlashTimer > 0) {
      this._rallyGoFlashTimer = Math.max(0, this._rallyGoFlashTimer - dt);
    }
    if (this.hasEntered) {
      const rallySnap = this.rally?.update(
        dt,
        this.vehicle,
        this.audio,
        this.craft,
        (msg) => this.hud?.showToast(msg, 2200)
      );
      this._updateRallyHud(rallySnap);
    }

    const isFlying = isFlyingNow;
    const jetWeather = { isNight, nightFactor, rainWetness: this._rainWetness, cameraPos: this.cameraRig.camera.position,
      volumetric: this.perf.volumetric, cockpit: this.cameraRig.mode === "jet_cockpit",
      reduceFlashing: this._reduceFlashing, festivalDt, presentationDt: rawDt };
    let jetTele = null;
    if (isFlying) {
      const gpSteer = gpState?.steerX || 0;
      const gpPitch = gpState?.stickY || 0;
      const jetInput = {
        forward: this.keys.forward || (this.keys.analogY || 0) > 0.18 || gpPitch > 0.18,
        backward: this.keys.backward || (this.keys.analogY || 0) < -0.18 || gpPitch < -0.18,
        left: this.keys.left || (this.keys.analogX || 0) < -0.18 || gpSteer < -0.18,
        right: this.keys.right || (this.keys.analogX || 0) > 0.18 || gpSteer > 0.18,
        analogX: Math.abs(gpSteer) > Math.abs(this.keys.analogX || 0) ? gpSteer : (this.keys.analogX || 0),
        analogY: Math.abs(gpPitch) > Math.abs(this.keys.analogY || 0) ? gpPitch : (this.keys.analogY || 0),
        afterburner: this.keys.sprint || this._jetHudHold.afterburner || Boolean(gpState?.boost) || (gpState?.throttle || 0) > 0.4,
        airbrake: this.keys.jump || this._jetHudHold.airbrake || (gpState?.brake || 0) > 0.4,
      };
      if (this.jet.festivalFlight) {
        const steering = jetInput.forward || jetInput.backward || jetInput.left || jetInput.right ||
          Math.abs(jetInput.analogX) > 0.18 || Math.abs(jetInput.analogY) > 0.18;
        if (steering || jetInput.afterburner || jetInput.airbrake || timeKey !== "night") {
          this._endFestivalFlight("직접 조종으로 전환했습니다.");
        }
      }
      this.jet.update(dt, jetInput, jetWeather);
      if (this.jet.festivalFlight?.progress >= 1) {
        this._endFestivalFlight("한강 관람 코스 완료 · 직접 조종으로 전환했습니다.");
      }
      jetTele = this.jet.getTelemetry();
      this.crowd.player.position.set(jetTele.x, jetTele.y, jetTele.z);
      this._updateJetHud(jetTele);
      this.styleChain?.sampleJetFrame(dt, jetTele);
      if (jetTele.crossedMach1) {
        this.audio.playSonicBoom?.();
        this.cameraRig.addTrauma(0.42);
        this.styleChain?.addTrick(`SONIC BOOM M${jetTele.mach.toFixed(2)}`, 400, { tone: "amber" });
        this.hud?.showToast(`음속 돌파! MACH ${jetTele.mach.toFixed(2)}`, 2000);
      }
      if (this.jet.state.bumpThisFrame) {
        this.cameraRig.addTrauma(0.24);
      }
    } else {
      this.jet?.update(dt, {}, jetWeather);
      this.audio.updateJetEngine({ active: false });
    }
    const jetEmitState = isFlying ? this.jet?.getParticleEmissionState?.() : null;
    if (jetEmitState) {
      this._tmpCarVel.x = jetEmitState.velX * 0.25;
      this._tmpCarVel.z = jetEmitState.velZ * 0.25;
    }

    const camPos = this.cameraRig.camera.position;
    const focusPos = this.cameraRig.focus;
    const cullPos = (focusPos && Math.hypot(camPos.x - focusPos.x, camPos.z - focusPos.z) > 220) ? focusPos : camPos;
    updateOSMCulling(cullPos.x, cullPos.z, isFlying ? 1450 : 920);
    updateUrbanCulling(cullPos.x, cullPos.z, isFlying ? 980 : 680);
    updateAllHDDistrictsCulling(cullPos.x, cullPos.z, isFlying ? 1050 : 640);

    // 7번 볼류메트릭 라이트(가로등 콘·스카이 서치라이트) 및 9번 GPU 통합 파티클 갱신
    this.volumetrics?.update(dt, {
      nightFactor,
      sunsetFactor,
      rainWetness: this._rainWetness,
      elapsed: this.clock.elapsedTime,
      festival,
    });
    if (this.particles && this.perf.particles) {
      if (isDriving && latestEmitState) {
        this.particles.emitCarEffects(dt, latestEmitState, { rainWetness: this._rainWetness });
      }
      if (isFlying && jetEmitState) {
        this.particles.emitJetEffects(dt, jetEmitState);
      }
      this.particles.emitBoatSpray(dt, this.seoul?.boats || [], camPos);
      this.particles.update(dt, {
        cameraPos: camPos,
        flight: isFlying,
        carVelX: this._tmpCarVel.x,
        carVelZ: this._tmpCarVel.z,
        nightFactor,
        sunsetFactor,
        rainWetness: this._rainWetness,
      });
    }

    if (this.gradePass?.uniforms) {
      const targetBoost = isFlying && jetTele
        ? (jetTele.abActive ? 1.0 : jetTele.mach >= 0.85 ? 0.45 : 0)
        : isDriving && carTele
          ? (carTele.boosting ? 1.0 : carTele.kmh > 110 ? Math.min(0.45, (carTele.kmh - 110) / 70) : 0)
          : 0;
      const curBoost = this.gradePass.uniforms.uSpeedBoost.value || 0;
      this.gradePass.uniforms.uSpeedBoost.value = curBoost + (targetBoost - curBoost) * Math.min(1, dt * 8);
      this.gradePass.uniforms.uNightFactor.value = nightFactor;
      this.gradePass.uniforms.uFlight.value = isFlying ? 1 : 0;
      this.gradePass.uniforms.uFestival.value = festival;
      if (this.gradePass.uniforms.uRainWetness) this.gradePass.uniforms.uRainWetness.value = this._rainWetness;
      if (this.gradePass.uniforms.uSunsetFactor) this.gradePass.uniforms.uSunsetFactor.value = sunsetFactor;
      if (this.gradePass.uniforms.uSnowAmount) this.gradePass.uniforms.uSnowAmount.value = snowAmount;
    }

    const riding = this.crowd.player.riding;
    const preStats = this.craft?.getStats() || { boostFactor: 1, boostActive: false };
    if (riding?.kind === "coaster" || riding?.kind === "subway") {
      this.subway?.setRideBoost(riding.id, preStats.boostFactor);
    }

    const rideSeat = riding
      ? this.subway?.getSeatState(riding.id, 0, riding.carIndex || 0)
      : null;
    if (rideSeat?.position) {
      this.crowd.player.position.copy(rideSeat.position);
    }

    if (this.craft?.group) this.craft.group.visible = Boolean(this.hasEntered);
    if (this.hasEntered) {
      this.craft?.update(dt, {
        playerPos: this.crowd.player.position,
        ridingCoasterId: riding?.kind === "coaster" ? riding.id : null,
        rideSeat,
        camera: this.cameraRig.camera,
        viewportW: w,
        viewportH: h,
      });
    }
    const craftStats = this.craft?.getStats() || preStats;
    const boostFov01 = isFlying && jetTele
      ? (jetTele.abActive ? 0.57 : Math.min(0.40, jetTele.kmh / jetTele.maxKmh))
      : isDriving && carTele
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
      carState: this.vehicle?.active && (this._isCarCameraMode() || this.cameraRig.mode === "title_showcase") ? this.vehicle.state : null,
      jetState: isFlying && jetTele ? {
        ...this.jet.state,
        cockpitEye: jetTele.cockpitEye,
        rootMatrixWorld: jetTele.rootMatrixWorld,
        sonicApproach: jetTele.sonicApproach,
        sonicProgress: jetTele.sonicProgress,
      } : null,
      festivalTarget: this.jet?.festivalFlight ? this.atmosphere.fireworkShow.aim : null,
      panInput: this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect" ? this.keys : null,
      presentationDt: rawDt,
    });
    this.cameraRig.camera.updateMatrixWorld();
    if (this.gradePass?.uniforms) {
      const uniforms = this.gradePass.uniforms;
      const phase = jetTele?.sonicProgress;
      uniforms.uSonicStrength.value = phase == null ? 0 : (this._reduceFlashing ? 0.46 : 1);
      if (phase != null) {
        const camera = this.cameraRig.camera;
        const screen = this._tmpSonicCenter ??= new THREE.Vector3();
        screen.set(jetTele.x, jetTele.y, jetTele.z).project(camera);
        const center = uniforms.uSonicCenter.value.set(0.5, 0.5);
        if (this.cameraRig.mode === "jet_chase" && screen.z > -1 && screen.z < 1) {
          center.set(THREE.MathUtils.clamp(screen.x * 0.5 + 0.5, 0.18, 0.82),
            THREE.MathUtils.clamp(screen.y * 0.5 + 0.5, 0.18, 0.82));
        }
        uniforms.uSonicPhase.value = phase;
        uniforms.uSonicMotion.value = this.cameraRig.getMotionScale();
        uniforms.uSonicAspect.value = Math.max(0.35, camera.aspect);
      }
    }
    this._syncSunLighting(skyState.sunDir, atmoCenter, { flight: isFlying, rain: isRaining, night: isNight });

    // Codex P1 #9: 카메라 갱신 직후 God-ray 투영 및 MotionBlur 속도 계산(1프레임 지연 제거 + 비활성 패스 카피 스킵)
    const postCamPos = this.cameraRig.camera.position;
    if (this.godRayPass?.uniforms) {
      const rayActive = this.perf.volumetric && !isRaining;
      let rayIntensity = 0.0;
      if (rayActive && skyState.sunDir) {
        let hasLight = false;
        if (isNight) {
          hasLight = Boolean(this.atmosphere?.getMoonWorldPosition?.(this._tmpSunWorld));
        } else {
          this._tmpSunWorld.copy(postCamPos).addScaledVector(skyState.sunDir, 900);
          hasLight = true;
        }
        if (hasLight) {
          this._tmpSunProj.copy(this._tmpSunWorld).project(this.cameraRig.camera);
          const inFront = this._tmpSunProj.z < 1.0;
          const sx = this._tmpSunProj.x * 0.5 + 0.5;
          const sy = this._tmpSunProj.y * 0.5 + 0.5;
          const edgeOk = inFront && sx > -0.35 && sx < 1.35 && sy > -0.35 && sy < 1.35;
          if (edgeOk) {
            this.godRayPass.uniforms.uLightScreenPos.value.set(sx, sy);
            this.godRayPass.uniforms.uSamples.value = this.perf.preset === "high" ? 20.0 : 12.0;
            this.godRayPass.uniforms.uLightColor.value.setHex(
              isNight ? 0x9ec5ff : timeKey === "sunset" ? 0xffae72 : 0xfff3d4
            );
            rayIntensity = isNight ? 0.22 : timeKey === "sunset" ? 0.36 : 0.16;
          }
        }
      }
      this.godRayPass.uniforms.uIntensity.value = rayIntensity;
      this.godRayPass.enabled = rayActive && rayIntensity >= 0.002;
    }

    if (this.motionBlurPass) {
      const mbActive = this._motionBlurCtrl?.update(this.motionBlurPass, this.cameraRig.camera, dt, {
        enabled: this.perf.motionBlur,
        preset: this.perf.preset,
        mode: this.cameraRig.mode,
        kmh: isFlying && jetTele ? Math.min(260, jetTele.kmh * 0.22) : isDriving && carTele ? carTele.kmh : 0,
        boosting: Boolean((isFlying && jetTele?.abActive) || (isDriving && carTele?.boosting)),
        driftBoost: Boolean(isDriving && carTele?.driftBoostActive),
      });
      this.motionBlurPass.enabled = Boolean(this.perf.motionBlur && mbActive);
    }

    this.hud.updateRideTelemetry(rideSeat, craftStats, {
      cameraMode: this.cameraRig.mode,
      lookOffset: this.cameraRig.isRideLookOffset(),
    });
    this.audio.updateRideSound(dt, rideSeat, {
      listenerPos: this.cameraRig.camera.position,
      flatRideEngine: this.flatRide,
      isRaining: this.atmosphere.isRaining(),
      zoneId: this.activeStageId,
    });
    if (this.hasEntered) {
      const rallyRunning = this.rally?.phase === "countdown" || this.rally?.phase === "racing";
      this.audio.updateAdaptiveBgm?.({
        isNight: isNight || timeKey === "sunset",
        isRacing: rallyRunning,
        isFlying,
        isSubway: Boolean(this.crowd.player.riding),
      });
      this._updateProximityPrompt();
      this.styleChain?.update(realDt);
      const compassPos = this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect"
        ? this.cameraRig.focus
        : this.crowd.player.position;
      const compassHdgDeg = isFlying && jetTele
        ? jetTele.headingDeg
        : (((-this.cameraRig.azimuth * 180) / Math.PI) % 360 + 360) % 360;
      const showCompass = Boolean(
        this.hasEntered &&
        !this.crowd.player.riding &&
        !rallyRunning &&
        !this.jet?.festivalFlight &&
        this.worldState.mode === "guest"
      );
      this.compass?.update(realDt, {
        visible: showCompass,
        playerPos: compassPos,
        headingDeg: compassHdgDeg,
      });
      // Avoid sampling every train when the map is hidden. Keep the expanded map
      // at the scene frame rate, and draw the small overview at most 30 times/s.
      const mapStep = 1 / 30;
      this._minimapElapsed += realDt;
      if (this.minimap && !this.minimap.collapsed &&
          (this.minimap.expanded || this._minimapElapsed >= mapStep)) {
        this._minimapElapsed = this.minimap.expanded ? 0 : this._minimapElapsed % mapStep;
        this.minimap.update({
          playerPos: this.cameraRig.mode === "drone" || this.cameraRig.mode === "architect"
            ? this.cameraRig.focus
            : this.crowd.player.position,
          cameraAzimuth: isFlying && jetTele ? this.jet.state.heading + Math.PI : this.cameraRig.azimuth,
          zoneName: jetTele?.outsideMap ? "서울 외곽 비행" : STAGE_PALETTES[this.activeStageId]?.name || "강남 · 삼성 COEX · 잠실 롯데타워",
          liveTrains: this.subway?.getLiveTrainPositions(),
        });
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
    }

    // Skip 11-pass UnrealBloomPass completely during clear daylight when glow strength < 0.08!
    if (this.bloomPass) {
      this.bloomPass.enabled = Boolean(this.perf.bloom && (this.bloomPass.strength || 0) >= 0.08);
    }
    // Throttled shadow map refresh: High refreshes every frame, Balanced every 2nd frame (135m dynamic casters only!)
    if (this.perf.shadows && this.renderer?.shadowMap) {
      this._shadowFrameIdx = (this._shadowFrameIdx || 0) + 1;
      if (this.perf.preset === "high" || this._shadowFrameIdx % 2 === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }
    }
    this.renderer.info.reset();
    this.composer.render();
    if (!this._bootDismissed) this._dismissBootCurtain();
  }

  _syncReflectionExclusions() {
    if (!this.terrain?.setReflectionExclusions) return;
    const list = this._reflExclusions || (this._reflExclusions = []);
    list.length = 0;
    if (this.volumetrics?.group) list.push(this.volumetrics.group);
    if (this.particles?.group) list.push(this.particles.group);
    if (this.vehicle?._headlightCones) list.push(this.vehicle._headlightCones);
    if (this.jet?.getVolumetricExclusionObjects) list.push(...this.jet.getVolumetricExclusionObjects());
    // Exclude tiny street-level groups & HD detail props from Han River planar reflection pass (~70% fewer reflection calls!)
    if (this.pedestrians?.group) list.push(this.pedestrians.group);
    if (this.rally?.group) list.push(this.rally.group);
    if (this.pavilion?.group) list.push(this.pavilion.group);
    if (this.craft?.group) list.push(this.craft.group);
    if (this.flatRide?.group) list.push(this.flatRide.group);
    getVisibleHDDetailGroups(list);
    this.terrain.setReflectionExclusions(list);
  }

  _handleEscapeAction() {
    if (this.screenStack?.size > 0) {
      this.screenStack.pop();
      return;
    }
    const topbar = document.getElementById("wl-topbar");
    if (topbar?.classList.contains("is-more-open")) {
      this._closeTopbarMoreDrawer();
      return;
    }
    if (this.dashboard?.isOpen()) {
      this.dashboard.close();
      this._syncModalOpenClass();
      return;
    }
    if (this.crowd?.player?.riding) {
      this.leaveAttraction();
      return;
    }
    if (this.minimap?.expanded) {
      this.minimap.toggleExpand(false);
      return;
    }
    if (this.hasEntered && typeof this._setGameMenuOpen === "function") {
      this._setGameMenuOpen(true);
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = 0;
    }
    this.screenStack?.dispose?.();
    this.gamepad?.dispose?.();
    this.compass?.dispose?.();
    this.volumetrics?.dispose?.();
    this.particles?.dispose?.();
    this.jet?.dispose?.();
    this.terrain?.dispose?.();
    this.seoul?.dispose?.();
    this.atmosphere?.dispose?.();
    this.skyEnv?.dispose?.();
    disposeSeoulTextureAtlas();
    disposeSeoulEmissiveAtlas();
    this.composer?.renderTarget1?.dispose?.();
    this.composer?.renderTarget2?.dispose?.();
    this.renderer?.dispose?.();
  }
}

initThemeToggle();
const weeklyLandApp = new WeeklyLandApp();
window.__weeklyland = weeklyLandApp;
window.addEventListener("pagehide", (ev) => {
  if (ev?.persisted) {
    weeklyLandApp._pausedForBFCache = true;
    if (weeklyLandApp._rafId) {
      cancelAnimationFrame(weeklyLandApp._rafId);
      weeklyLandApp._rafId = 0;
    }
    return;
  }
  weeklyLandApp.dispose();
});
window.addEventListener("pageshow", (ev) => {
  if (weeklyLandApp._disposed) return;
  if (ev?.persisted || weeklyLandApp._pausedForBFCache) {
    weeklyLandApp._pausedForBFCache = false;
    if (!weeklyLandApp._rafId) {
      weeklyLandApp.clock.getDelta();
      weeklyLandApp._loop();
    }
  }
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !weeklyLandApp._disposed && !weeklyLandApp._pausedForBFCache && !weeklyLandApp._rafId) {
    weeklyLandApp.clock.getDelta();
    weeklyLandApp._loop();
  }
});
