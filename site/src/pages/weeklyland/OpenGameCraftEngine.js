import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createToonMaterial, addToonOutline, safeDisposeObjectTree } from "./ToonMaterials.js";
import { recordLoadedPropAsset } from "./RealisticPBRMaterials.js";

export const QUEST_STORAGE_KEY = "wl-quest-state-v1";
export const COMBO_WINDOW_SEC = 5.5;
export const TURBO_DURATION_SEC = 2.2;
export const TURBO_COOLDOWN_SEC = 5.5;

export const MISSIONS = [
  { id: "coaster_boost", title: "서울 전철 급행 가속", desc: "2호선·1호선·5호선·9호선 탑승 중 스페이스바 [급행 부스트] 발동", rewardWon: 10000 },
  { id: "realm_explorer", title: "서울 핵심 권역 일주", desc: "강남·잠실·여의도·노량진·종로·성수·영등포 중 4개 권역 탐험", rewardWon: 12000 },
  { id: "star_collector", title: "서울 스타 러시 10", desc: "서울 2호선 순환선 전역 3D 스타 코인 10개 이상 수집", rewardWon: 10000 },
  { id: "pavilion_visit", title: "AI 아카이브 탐방", desc: "여의도·강남·광화문·잠실 AI위클리 파빌리온 열람", rewardWon: 8000 },
  { id: "guest_social", title: "서울 드라이버 · 랜드마크 교감", desc: "주행 중 [H] 키 경적·인사 또는 서울 랜드마크 상호작용 1회", rewardWon: 8000 },
  { id: "firework_show", title: "롯데타워·한강·남산 불꽃", desc: "롯데월드타워·63스퀘어·남산 N서울타워에서 불꽃축제 발사", rewardWon: 10000 },
];

export const STAR_COLLECTIBLE_SPOTS = [
  // 여의도 · 노량진 · 한강 (6 coins + 1 emblem)
  { id: "coin-sm-1", zoneId: "sunlit-meadow", kind: "coin", x: -1337, z: 96 },
  { id: "coin-sm-2", zoneId: "sunlit-meadow", kind: "coin", x: -1448, z: -44 },
  { id: "coin-sm-3", zoneId: "sunlit-meadow", kind: "coin", x: -1187, z: -24 },
  { id: "coin-sm-4", zoneId: "sunlit-meadow", kind: "coin", x: -1054, z: 140 },
  { id: "coin-sm-5", zoneId: "sunlit-meadow", kind: "coin", x: -1024, z: 262 },
  { id: "coin-sm-6", zoneId: "sunlit-meadow", kind: "coin", x: -1100, z: 249 },
  { id: "emblem-sm", zoneId: "sunlit-meadow", kind: "emblem", label: "여의도·노량진 엠블럼", x: -1257, z: 9 },
  // 종로 · 광화문 · DDP (6 coins + 1 emblem)
  { id: "coin-aw-1", zoneId: "alpine-winter", kind: "coin", x: -406, z: -1150 },
  { id: "coin-aw-2", zoneId: "alpine-winter", kind: "coin", x: -408, z: -1030 },
  { id: "coin-aw-3", zoneId: "alpine-winter", kind: "coin", x: -297, z: -981 },
  { id: "coin-aw-4", zoneId: "alpine-winter", kind: "coin", x: -141, z: -999 },
  { id: "coin-aw-5", zoneId: "alpine-winter", kind: "coin", x: 168, z: -899 },
  { id: "coin-aw-6", zoneId: "alpine-winter", kind: "coin", x: 656, z: -781 },
  { id: "emblem-aw", zoneId: "alpine-winter", kind: "emblem", label: "종로·광화문 엠블럼", x: -419, z: -841 },
  // 강남 · 삼성 COEX · 잠실 롯데타워 (6 coins + 1 emblem — first coin placed cleanly ahead on Teheran-ro instead of right under spawn!)
  { id: "coin-tl-1", zoneId: "gangnam-jamsil", kind: "coin", x: 454, z: 636 },
  { id: "coin-tl-2", zoneId: "gangnam-jamsil", kind: "coin", x: 652, z: 559 },
  { id: "coin-tl-3", zoneId: "gangnam-jamsil", kind: "coin", x: 863, z: 478 },
  { id: "coin-tl-4", zoneId: "gangnam-jamsil", kind: "coin", x: 1096, z: 387 },
  { id: "coin-tl-5", zoneId: "gangnam-jamsil", kind: "coin", x: 1291, z: 240 },
  { id: "coin-tl-6", zoneId: "gangnam-jamsil", kind: "coin", x: 1746, z: 290 },
  { id: "emblem-tl", zoneId: "gangnam-jamsil", kind: "emblem", label: "강남·잠실 엠블럼", x: 1813, z: 298 },
  // 영등포 · 신도림 · 사당 · 성수 (6 coins + 1 emblem)
  { id: "coin-sh-1", zoneId: "spooky-halloween", kind: "coin", x: -1644, z: 235 },
  { id: "coin-sh-2", zoneId: "spooky-halloween", kind: "coin", x: -1921, z: 378 },
  { id: "coin-sh-3", zoneId: "spooky-halloween", kind: "coin", x: -1241, z: 927 },
  { id: "coin-sh-4", zoneId: "spooky-halloween", kind: "coin", x: -834, z: 994 },
  { id: "coin-sh-5", zoneId: "spooky-halloween", kind: "coin", x: -350, z: 1095 },
  { id: "coin-sh-6", zoneId: "tropical-lagoon", kind: "coin", x: 1009, z: -405 },
  { id: "emblem-sh", zoneId: "spooky-halloween", kind: "emblem", label: "서남·2호선 엠블럼", x: -1351, z: -680 },
];

const REALM_ACCENTS = {
  "sunlit-meadow": 0x38bdf8,
  "tropical-lagoon": 0x00a84d,
  "gangnam-jamsil": 0xfacc15,
  "spooky-halloween": 0xf472b6,
  "alpine-winter": 0xf59e0b,
};

export function createDefaultQuestState() {
  return {
    score: 0,
    maxCombo: 0,
    collectedIds: [],
    visitedRealms: ["sunlit-meadow"],
    completedMissions: [],
    boostUsedCount: 0,
    pavilionOpenedCount: 0,
    guestSocialCount: 0,
    fireworkCount: 0,
    vipUnlocked: false,
  };
}

export function computeComboReward(basePoints, comboCount) {
  const safeBase = Math.max(10, Number(basePoints) || 100);
  const safeCombo = Math.max(1, Math.min(12, Math.floor(Number(comboCount) || 1)));
  return safeBase * safeCombo;
}

export function generateParkCollectibles(heightFn = null) {
  return STAR_COLLECTIBLE_SPOTS.map((s) => {
    const gy = typeof heightFn === "function" ? Number(heightFn(s.x, s.z)) : 0;
    const baseY = (Number.isFinite(gy) ? gy : 0) + (s.kind === "emblem" ? 1.65 : 1.32);
    return {
      ...s,
      y: Number(baseY.toFixed(2)),
    };
  });
}

export function evaluateMissionProgress(state) {
  const s = state || createDefaultQuestState();
  const completed = new Set(s.completedMissions || []);
  const newlyCompleted = [];

  const check = (id, cond) => {
    if (cond && !completed.has(id)) {
      completed.add(id);
      newlyCompleted.push(id);
    }
  };

  const coinCount = (s.collectedIds || []).filter((id) => String(id).startsWith("coin-")).length;
  check("coaster_boost", (s.boostUsedCount || 0) >= 1);
  check("realm_explorer", (s.visitedRealms || []).length >= 4);
  check("star_collector", coinCount >= 10);
  check("pavilion_visit", (s.pavilionOpenedCount || 0) >= 1);
  check("guest_social", (s.guestSocialCount || 0) >= 1);
  check("firework_show", (s.fireworkCount || 0) >= 1);

  const completedList = MISSIONS.map((m) => m.id).filter((id) => completed.has(id));
  const vipUnlocked = completedList.length >= MISSIONS.length;
  return {
    nextState: {
      ...s,
      completedMissions: completedList,
      vipUnlocked,
    },
    newlyCompleted,
    vipJustUnlocked: vipUnlocked && !s.vipUnlocked,
  };
}

export function computeBoostFactor(activeRemainingSec, durationSec = TURBO_DURATION_SEC) {
  if (!Number.isFinite(activeRemainingSec) || activeRemainingSec <= 0) return 1.0;
  const ratio = Math.max(0, Math.min(1, activeRemainingSec / Math.max(0.1, durationSec)));
  const envelope = Math.sin(ratio * Math.PI);
  return Number((1.0 + 0.42 * Math.max(0.35, envelope)).toFixed(3));
}

const MAX_PARTICLES = 140;

export class OpenGameCraftEngine {
  constructor(scene, terrainEngine, overlayLayer, callbacks = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.overlayLayer = overlayLayer;
    this.cb = callbacks;

    this.group = new THREE.Group();
    this.group.name = "WeeklyLand_OpenGameCraft";
    this.scene.add(this.group);

    this.state = this._loadState();
    this.combo = 0;
    this.comboTimer = 0;
    this.boostRemaining = 0;
    this.boostCooldown = 0;
    this._thrillCooldown = 0;
    this._simTime = 0;
    this._reducedMotion = typeof window !== "undefined"
      ? window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches || false
      : false;

    this.collectibles = [];
    this.popups = [];
    this.particles = [];
    this._projVec = new THREE.Vector3();

    this._initCollectibles();
    this._initParticlePool();
  }

  _loadState() {
    const def = createDefaultQuestState();
    try {
      const raw = localStorage.getItem(QUEST_STORAGE_KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      return {
        ...def,
        ...parsed,
        collectedIds: Array.isArray(parsed.collectedIds) ? parsed.collectedIds : [],
        visitedRealms: Array.isArray(parsed.visitedRealms) && parsed.visitedRealms.length ? parsed.visitedRealms : ["sunlit-meadow"],
        completedMissions: Array.isArray(parsed.completedMissions) ? parsed.completedMissions : [],
      };
    } catch {
      return def;
    }
  }

  _saveState() {
    try {
      localStorage.setItem(QUEST_STORAGE_KEY, JSON.stringify(this.state));
    } catch {}
  }

  _initCollectibles() {
    const heightFn = this.terrain
      ? (x, z) => this.terrain.getWalkableHeightAt?.(x, z) ?? Math.max(this.terrain.waterLevel + 0.15, this.terrain.getHeightAt(x, z))
      : null;
    const spots = generateParkCollectibles(heightFn);
    const collectedSet = new Set(this.state.collectedIds);

    const coinGeo = new THREE.OctahedronGeometry(0.46, 0);
    const emblemGeo = new THREE.OctahedronGeometry(0.86, 1);
    const ringGeo = new THREE.RingGeometry(0.55, 0.78, 18);
    ringGeo.rotateX(-Math.PI * 0.5);

    const coinMat = createToonMaterial(0xfacc15, { emissive: 0xca8a04, emissiveIntensity: 0.45 });
    const emblemMats = {};
    for (const [zid, hex] of Object.entries(REALM_ACCENTS)) {
      emblemMats[zid] = createToonMaterial(hex, { emissive: hex, emissiveIntensity: 0.42 });
    }
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    const beaconGeo = new THREE.CylinderGeometry(0.08, 0.36, 3.4, 8, 1, true);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });

    this.collectibles = spots.map((s, idx) => {
      const isEmblem = s.kind === "emblem";
      const root = new THREE.Group();
      root.position.set(s.x, s.y, s.z);

      const mesh = new THREE.Mesh(isEmblem ? emblemGeo : coinGeo, isEmblem ? (emblemMats[s.zoneId] || coinMat) : coinMat);
      mesh.scale.set(1, isEmblem ? 1.25 : 1.18, isEmblem ? 1 : 0.45);
      addToonOutline(mesh, 1.07);
      root.add(mesh);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = isEmblem ? -1.4 : -1.08;
      ring.scale.setScalar(isEmblem ? 1.65 : 1.05);
      root.add(ring);

      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.y = isEmblem ? 0.5 : 0.2;
      beacon.scale.setScalar(isEmblem ? 1.4 : 0.85);
      root.add(beacon);

      const collected = collectedSet.has(s.id);
      root.visible = !collected;
      this.group.add(root);

      return {
        ...s,
        phase: idx * 0.65,
        collected,
        root,
        mesh,
        ring,
        basePos: new THREE.Vector3(s.x, s.y, s.z),
        pos: new THREE.Vector3(s.x, s.y, s.z),
      };
    });

    // Hot-upgrade Star Rush coins with OpenGame Built-In Prop Kit `credit_coin.glb` (metallic gold PBR!)
    new GLTFLoader().load(
      "models/opengame/credit_coin.glb",
      (gltf) => {
        const goldPbr = new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xd97706,
          emissiveIntensity: 0.45,
          roughness: 0.20,
          metalness: 0.88,
          fog: false,
        });
        const src = gltf.scene;
        src.traverse((ch) => {
          if (ch.isMesh) {
            ch.material = goldPbr;
            ch.castShadow = false;
          }
        });
        const box = new THREE.Box3().setFromObject(src);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        const normScale = 1.15 / Math.max(0.2, Math.max(sz.x, sz.y, sz.z));
        for (const c of this.collectibles) {
          if (c.kind === "emblem") continue;
          const coinClone = src.clone(true);
          coinClone.scale.setScalar(normScale);
          coinClone.position.y = -0.35;
          c.root.remove(c.mesh);
          c.root.add(coinClone);
          c.mesh = coinClone;
        }
        recordLoadedPropAsset("opengame");
      },
      undefined,
      () => {}
    );
  }

  _initParticlePool() {
    const geo = new THREE.OctahedronGeometry(0.14, 0);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfde047, fog: false, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        active: false,
        age: 0,
        life: 0.5,
        vel: new THREE.Vector3(),
        gravity: 9.8,
        scale0: 1,
      });
    }
  }

  spawnParticles(worldPos, count = 8, colors = [0xfde047, 0x38bdf8, 0xf472b6], speed = 5.5, gravity = 8.5, scale0 = 1.0) {
    if (!worldPos) return;
    const cap = this._reducedMotion ? Math.min(3, count) : count;
    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < cap; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.life = 0.36 + Math.random() * 0.34;
      p.gravity = gravity;
      p.scale0 = scale0 * (0.75 + Math.random() * 0.6);
      p.mat.color.setHex(colors[spawned % colors.length]);
      p.mat.opacity = 1;
      const theta = Math.random() * Math.PI * 2;
      const elev = 0.35 + Math.random() * 0.85;
      const spd = speed * (0.55 + Math.random() * 0.75);
      p.vel.set(Math.cos(theta) * spd, elev * spd, Math.sin(theta) * spd);
      p.mesh.position.set(
        worldPos.x + (Math.random() - 0.5) * 0.3,
        worldPos.y + 0.15 + Math.random() * 0.25,
        worldPos.z + (Math.random() - 0.5) * 0.3
      );
      p.mesh.scale.setScalar(p.scale0);
      p.mesh.visible = true;
      spawned++;
    }
  }

  spawnDustPuff(worldPos, count = 3) {
    this.spawnParticles(worldPos, count, [0xf1f5f9, 0xe2e8f0], 2.2, 2.5, 0.72);
  }

  spawnFloatingLabel(worldPos, text, tone = "gold") {
    if (!this.overlayLayer || !worldPos || !text) return;
    const el = document.createElement("div");
    el.className = `wl-craft-popup is-${tone}`;
    el.textContent = text;
    this.overlayLayer.appendChild(el);
    this.popups.push({
      el,
      pos: new THREE.Vector3(worldPos.x, worldPos.y + 1.85, worldPos.z),
      age: 0,
      life: 1.25,
    });
  }

  /**
   * Proportional Feedback Hub aligned with OpenGame craft tiers:
   * - small: subtle dust/step & light UI pulse
   * - medium: collectible burst / turbo boost / thrill bonus
   * - heavy: mission complete / VIP crown unlock confetti & fanfare
   */
  feedback(tier = "small", worldPos = null, label = "") {
    if (tier === "small") {
      this.cb.onCameraTrauma?.(0.08);
      if (worldPos) this.spawnDustPuff(worldPos, 3);
    } else if (tier === "medium") {
      this.cb.onCameraTrauma?.(0.32);
      if (worldPos) {
        this.spawnParticles(worldPos, 10, [0xfacc15, 0x38bdf8, 0xfb7185], 6.4, 9.2, 1.05);
      }
    } else if (tier === "heavy") {
      this.cb.onCameraTrauma?.(0.62);
      if (worldPos) {
        this.spawnParticles(worldPos, 22, [0xfacc15, 0x34d399, 0xf472b6, 0x38bdf8, 0xa855f7], 8.6, 8.0, 1.3);
      }
    }
    if (label && worldPos) {
      this.spawnFloatingLabel(worldPos, label, tier === "heavy" ? "vip" : "gold");
    }
  }

  _checkMissions(worldPos) {
    const res = evaluateMissionProgress(this.state);
    this.state = res.nextState;
    if (res.newlyCompleted.length > 0) {
      for (const mid of res.newlyCompleted) {
        const mDef = MISSIONS.find((m) => m.id === mid);
        if (mDef) {
          this.state.score += 500;
          this.cb.onRewardWon?.(mDef.rewardWon, `미션 [${mDef.title}]`);
          this.cb.onMissionComplete?.(mDef, res.vipJustUnlocked);
          this.feedback("heavy", worldPos, `★ ${mDef.title} 완료! +₩${mDef.rewardWon.toLocaleString("ko-KR")}`);
        }
      }
    }
    if (res.vipJustUnlocked) {
      this.cb.onVipUnlocked?.();
    }
    this._saveState();
    this.cb.onQuestChange?.(this.getStats());
  }

  recordRealmVisit(zoneId, worldPos) {
    if (!zoneId) return;
    if (!this.state.visitedRealms.includes(zoneId)) {
      this.state.visitedRealms = [...this.state.visitedRealms, zoneId];
      this.state.score += 200;
      this.feedback("medium", worldPos, "새 서울 권역 탐험! +200");
      this._checkMissions(worldPos);
    }
  }

  recordPavilionVisit(worldPos) {
    this.state.pavilionOpenedCount = (this.state.pavilionOpenedCount || 0) + 1;
    this.state.score += 50;
    this._checkMissions(worldPos);
  }

  recordGuestSocial(worldPos, label = "서울 드라이버 · 랜드마크 교감! +80") {
    this.state.guestSocialCount = (this.state.guestSocialCount || 0) + 1;
    this.state.score += 80;
    if (worldPos) {
      this.feedback("medium", worldPos, label);
    }
    this._checkMissions(worldPos);
  }

  recordFireworkShow(worldPos) {
    this.state.fireworkCount = (this.state.fireworkCount || 0) + 1;
    this.state.score += 120;
    this._checkMissions(worldPos);
  }

  triggerCoasterBoost(worldPos) {
    if (this.boostRemaining > 0 || this.boostCooldown > 0) return false;
    this.boostRemaining = TURBO_DURATION_SEC;
    this.boostCooldown = TURBO_COOLDOWN_SEC;
    this.state.boostUsedCount = (this.state.boostUsedCount || 0) + 1;
    this.state.score += 150;
    this.cb.onTurboSound?.();
    this.feedback("medium", worldPos, "LSM TURBO BOOST! +150");
    this._checkMissions(worldPos);
    return true;
  }

  resetProgress() {
    this.state = createDefaultQuestState();
    this.combo = 0;
    this.comboTimer = 0;
    for (const c of this.collectibles) {
      c.collected = false;
      c.pos.copy(c.basePos);
      c.root.position.copy(c.basePos);
      c.root.visible = true;
    }
    this._saveState();
    this.cb.onQuestChange?.(this.getStats());
  }

  getStats() {
    const coins = this.collectibles.filter((c) => c.kind === "coin");
    const emblems = this.collectibles.filter((c) => c.kind === "emblem");
    const ready01 = this.boostCooldown <= 0 ? 1 : Math.max(0, 1 - this.boostCooldown / TURBO_COOLDOWN_SEC);
    return {
      score: this.state.score,
      combo: this.combo,
      maxCombo: this.state.maxCombo,
      coinsCollected: coins.filter((c) => c.collected).length,
      totalCoins: coins.length,
      emblemsCollected: emblems.filter((e) => e.collected).length,
      totalEmblems: emblems.length,
      missionsCompleted: this.state.completedMissions.length,
      totalMissions: MISSIONS.length,
      completedMissionIds: [...this.state.completedMissions],
      visitedRealms: [...this.state.visitedRealms],
      vipUnlocked: Boolean(this.state.vipUnlocked),
      boostActive: this.boostRemaining > 0,
      boostFactor: computeBoostFactor(this.boostRemaining),
      boostReady01: Number(ready01.toFixed(2)),
      boostCooldownSec: Number(this.boostCooldown.toFixed(1)),
      collectiblesFinite: this.collectibles.every(
        (c) => Number.isFinite(c.pos.x) && Number.isFinite(c.pos.y) && Number.isFinite(c.pos.z)
      ),
    };
  }

  update(dt, { playerPos, ridingCoasterId, rideSeat, camera, viewportW, viewportH }) {
    const stepDt = Math.min(dt, 0.05);
    this._simTime += stepDt;

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - stepDt);
      if (this.comboTimer === 0) this.combo = 0;
    }

    if (this.boostRemaining > 0) {
      this.boostRemaining = Math.max(0, this.boostRemaining - stepDt);
      if (rideSeat?.position && Math.random() < 0.72) {
        this.spawnParticles(rideSeat.position, 2, [0x38bdf8, 0xfacc15, 0xf472b6], 4.2, 4.0, 0.9);
      }
    }
    if (this.boostCooldown > 0) {
      this.boostCooldown = Math.max(0, this.boostCooldown - stepDt);
    }

    // Thrill airtime & high-G bonus detection while riding coasters
    this._thrillCooldown = Math.max(0, this._thrillCooldown - stepDt);
    if (ridingCoasterId && rideSeat && this._thrillCooldown <= 0) {
      if (rideSeat.vertG < 0.35) {
        this._thrillCooldown = 3.2;
        this.state.score += 80;
        this.feedback("small", rideSeat.position, "AIRTIME THRILL +80");
        this._saveState();
        this.cb.onQuestChange?.(this.getStats());
      } else if (rideSeat.vertG > 2.55) {
        this._thrillCooldown = 3.2;
        this.state.score += 90;
        this.feedback("small", rideSeat.position, `HIGH-G ${rideSeat.vertG}G +90`);
        this._saveState();
        this.cb.onQuestChange?.(this.getStats());
      }
    }

    // Update collectibles animation + distance culling + proximity magnetism & collection
    const cullPos = camera?.position || playerPos;
    for (const c of this.collectibles) {
      if (c.collected) continue;
      if (cullPos) {
        const cdx = cullPos.x - c.pos.x;
        const cdz = cullPos.z - c.pos.z;
        const maxSq = c.kind === "emblem" ? 360 * 360 : 240 * 240;
        const vis = cdx * cdx + cdz * cdz <= maxSq;
        c.root.visible = vis;
        if (!vis) continue;
      }
      c.phase += stepDt * (c.kind === "emblem" ? 2.1 : 3.1);
      c.mesh.rotation.y = c.phase;
      c.ring.scale.setScalar((c.kind === "emblem" ? 1.55 : 0.9) * (1 + Math.sin(c.phase * 1.4) * 0.1));

      if (playerPos) {
        const dx = playerPos.x - c.pos.x;
        const dy = (playerPos.y + 0.9) - c.pos.y;
        const dz = playerPos.z - c.pos.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < 1.42) {
          c.collected = true;
          c.root.visible = false;
          this.combo = Math.min(12, this.combo + 1);
          this.comboTimer = COMBO_WINDOW_SEC;
          this.state.maxCombo = Math.max(this.state.maxCombo || 0, this.combo);

          const basePts = c.kind === "emblem" ? 300 : 100;
          const pts = computeComboReward(basePts, this.combo);
          const wonBonus = c.kind === "emblem" ? 3000 : 1500;
          this.state.score += pts;
          if (!this.state.collectedIds.includes(c.id)) {
            this.state.collectedIds = [...this.state.collectedIds, c.id];
          }

          this.cb.onCoinSound?.(this.combo);
          this.cb.onRewardWon?.(wonBonus, c.kind === "emblem" ? (c.label || "대륙 엠블럼") : "스타 코인");
          const label = c.kind === "emblem"
            ? `✦ ${c.label}! +${pts}`
            : (this.combo > 1 ? `+${pts} COMBO x${this.combo}!` : `+${pts} ★`);
          this.feedback(c.kind === "emblem" ? "heavy" : "medium", c.pos, label);
          this._checkMissions(c.pos);
          continue;
        }
        if (dist < 3.4) {
          const pull = Math.min(1, stepDt * 8.5);
          c.pos.x += dx * pull;
          c.pos.y += dy * pull;
          c.pos.z += dz * pull;
          c.root.position.copy(c.pos);
        } else {
          c.pos.set(c.basePos.x, c.basePos.y + Math.sin(c.phase) * 0.18, c.basePos.z);
          c.root.position.copy(c.pos);
        }
      }
    }

    // Update pooled particles
    for (const p of this.particles) {
      if (!p.active) continue;
      p.age += stepDt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= p.gravity * stepDt;
      p.mesh.position.addScaledVector(p.vel, stepDt);
      p.mesh.rotation.x += stepDt * 6;
      p.mesh.rotation.y += stepDt * 5;
      const t = 1 - p.age / p.life;
      p.mesh.scale.setScalar(Math.max(0.05, p.scale0 * t));
      p.mat.opacity = t;
    }

    // Update floating world-space score popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += stepDt;
      if (pop.age >= pop.life) {
        pop.el.remove();
        this.popups.splice(i, 1);
        continue;
      }
      pop.pos.y += stepDt * 1.55;
      const alpha = Math.max(0, 1 - Math.pow(pop.age / pop.life, 1.8));
      pop.el.style.opacity = alpha.toFixed(2);
      if (camera) {
        this._projVec.copy(pop.pos).project(camera);
        if (this._projVec.z > 1 || this._projVec.z < -1) {
          pop.el.hidden = true;
        } else {
          const sx = (this._projVec.x * 0.5 + 0.5) * viewportW;
          const sy = (-this._projVec.y * 0.5 + 0.5) * viewportH;
          if (sx < -60 || sx > viewportW + 60 || sy < -60 || sy > viewportH + 60) {
            pop.el.hidden = true;
          } else {
            pop.el.hidden = false;
            pop.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
          }
        }
      }
    }
  }

  dispose() {
    for (const pop of this.popups) pop.el.remove();
    this.popups = [];
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
