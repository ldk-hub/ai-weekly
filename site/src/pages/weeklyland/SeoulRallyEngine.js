import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { safeDisposeObjectTree } from "./ToonMaterials.js";

export const RALLY_STORAGE_KEY = "wl-seoul-rally-pb-v1";

/** Gangnam Station start line aligned ENE along Teheran-ro toward Gate 1. */
export const RALLY_START_POSE = {
  x: 487.3,
  z: 622.7,
  heading: Math.atan2(615 - 487.3, 573 - 622.7),
};

/** 10 verified dry-road Seoul Grand Prix checkpoints (Gangnam -> COEX -> Jamsil -> Olympic Park -> Return). */
export const RALLY_CHECKPOINTS = [
  { index: 0, id: "gate-1", name: "강남 · 역삼 테헤란로", x: 615, z: 573, yaw: Math.atan2(652 - 487.3, 559 - 622.7), radius: 14 },
  { index: 1, id: "gate-2", name: "선릉 · 테크밸리", x: 863, z: 478, yaw: Math.atan2(1096 - 652, 387 - 559), radius: 14 },
  { index: 2, id: "gate-3", name: "삼성역 · COEX 무역센터", x: 1096, z: 387, yaw: Math.atan2(1280 - 863, 336 - 478), radius: 14 },
  { index: 3, id: "gate-4", name: "잠실종합운동장 · 탄천", x: 1280, z: 336, yaw: Math.atan2(1493 - 1096, 319 - 387), radius: 14 },
  { index: 4, id: "gate-5", name: "잠실새내 · 올림픽로", x: 1545, z: 313, yaw: Math.atan2(1746 - 1493, 290 - 319), radius: 14 },
  { index: 5, id: "gate-6", name: "잠실 · 롯데월드타워", x: 1746, z: 290, yaw: Math.atan2(2020 - 1493, 260 - 319), radius: 14 },
  { index: 6, id: "gate-7", name: "올림픽공원 · 동단 턴", x: 1985, z: 264, yaw: Math.atan2(1746 - 2020, 290 - 260), radius: 15 },
  { index: 7, id: "gate-8", name: "종합운동장 리턴 스프린트", x: 1355, z: 330, yaw: Math.atan2(1280 - 1493, 336 - 319), radius: 14 },
  { index: 8, id: "gate-9", name: "선릉 · 역삼 리턴", x: 795, z: 504, yaw: Math.atan2(652 - 863, 559 - 478), radius: 14 },
  { index: 9, id: "gate-10", name: "강남대로 · 신논현 피니시", x: 360, z: 280, yaw: Math.atan2(283 - 443, 93 - 477), radius: 15 },
];

/** 6 kinetic Turbo Boost Pads placed on fast dry arterial straightaways. */
export const TURBO_PAD_SPOTS = [
  { id: "pad-1", x: 705, z: 538.5, yaw: Math.atan2(863 - 652, 478 - 559), radius: 6.2, speedBoost: 14, nitroGain: 25 },
  { id: "pad-2", x: 1020, z: 416.5, yaw: Math.atan2(1096 - 863, 387 - 478), radius: 6.2, speedBoost: 14, nitroGain: 25 },
  { id: "pad-3", x: 1390, z: 327.2, yaw: Math.atan2(1493 - 1280, 319 - 336), radius: 6.2, speedBoost: 14, nitroGain: 25 },
  { id: "pad-4", x: 1875, z: 276, yaw: Math.atan2(2020 - 1746, 260 - 290), radius: 6.2, speedBoost: 14, nitroGain: 25 },
  { id: "pad-5", x: 1185, z: 362.3, yaw: Math.atan2(1096 - 1280, 387 - 336), radius: 6.2, speedBoost: 14, nitroGain: 25 },
  { id: "pad-6", x: 432, z: 451, yaw: Math.atan2(360 - 443, 280 - 477), radius: 6.2, speedBoost: 14, nitroGain: 25 },
];

export function computeRallyRank(elapsedSec, score) {
  if (!Number.isFinite(elapsedSec) || !Number.isFinite(score) || elapsedSec <= 0) {
    return "C";
  }
  if (elapsedSec <= 95 && score >= 7500) return "S";
  if (elapsedSec <= 85 && score >= 6000) return "S";
  if ((elapsedSec <= 125 && score >= 5000) || score >= 6500) return "A";
  if (elapsedSec <= 165 || score >= 3500) return "B";
  return "C";
}

/**
 * Segment-to-circle intersection test in XZ so fast cars never tunnel past a checkpoint gate.
 */
export function evalCheckpointPass(prevPos, currPos, gate, radius = 14) {
  if (!currPos || !gate || !Number.isFinite(currPos.x) || !Number.isFinite(currPos.z)) return false;
  const r = Number.isFinite(radius) ? radius : Number(gate.radius) || 14;
  if (!prevPos || !Number.isFinite(prevPos.x) || !Number.isFinite(prevPos.z)) {
    return Math.hypot(currPos.x - gate.x, currPos.z - gate.z) <= r;
  }
  const dx = currPos.x - prevPos.x;
  const dz = currPos.z - prevPos.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) {
    return Math.hypot(currPos.x - gate.x, currPos.z - gate.z) <= r;
  }
  const t = Math.max(0, Math.min(1, ((gate.x - prevPos.x) * dx + (gate.z - prevPos.z) * dz) / lenSq));
  const cx = prevPos.x + dx * t;
  const cz = prevPos.z + dz * t;
  return Math.hypot(cx - gate.x, cz - gate.z) <= r;
}

function wrapAngleRad(rad) {
  let a = ((rad + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function readPersistedPB() {
  try {
    if (typeof localStorage === "undefined") return { bestTimeSec: null, bestScore: 0 };
    const raw = localStorage.getItem(RALLY_STORAGE_KEY);
    if (!raw) return { bestTimeSec: null, bestScore: 0 };
    const parsed = JSON.parse(raw);
    return {
      bestTimeSec: Number.isFinite(parsed?.bestTimeSec) && parsed.bestTimeSec > 0 ? parsed.bestTimeSec : null,
      bestScore: Number.isFinite(parsed?.bestScore) && parsed.bestScore > 0 ? parsed.bestScore : 0,
    };
  } catch {
    return { bestTimeSec: null, bestScore: 0 };
  }
}

function writePersistedPB(bestTimeSec, bestScore) {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(RALLY_STORAGE_KEY, JSON.stringify({ bestTimeSec, bestScore }));
  } catch {}
}

export class SeoulRallyEngine {
  constructor(scene = null, terrainEngine = null, callbacks = {}) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.callbacks = callbacks;

    this.group = new THREE.Group();
    this.group.name = "Seoul_GrandPrix_Rally";
    if (this.scene?.add) {
      this.scene.add(this.group);
    }

    this.phase = "idle"; // idle | countdown | racing | finished
    this.gateIndex = 0;
    this.elapsedSec = 0;
    this.countdownSec = 0;
    this.score = 0;
    this.rank = null;
    this.combo = 1;
    this.comboTimer = 0;
    this.nearMisses = 0;
    this.driftBoosts = 0;
    this.isNewBest = false;

    const pb = readPersistedPB();
    this.bestTimeSec = pb.bestTimeSec;
    this.bestScore = pb.bestScore;

    this._lastBeepStep = 0;
    this._driftScoreAccum = 0;
    this._prevPos = null;
    this._lastVehiclePos = { x: RALLY_START_POSE.x, z: RALLY_START_POSE.z, heading: RALLY_START_POSE.heading };
    this._simTime = 0;
    this._loadedModelIds = new Set();
    this.modelsLoaded = 0;
    this._loadPromise = null;

    this.gates = [];
    this.pads = [];
    this._trophyNode = null;

    this._buildCourseVisuals();
    if (typeof window !== "undefined") {
      this.loadShowcaseModels("./");
    }
  }

  _groundY(x, z) {
    if (!this.terrain) return 0;
    return Math.max((this.terrain.waterLevel ?? -0.8) + 0.16, this.terrain.getWalkableHeightAt?.(x, z) ?? this.terrain.getHeightAt?.(x, z) ?? 0);
  }

  _buildCourseVisuals() {
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.65 });
    const ringGeo = new THREE.RingGeometry(4.2, 5.2, 24);
    ringGeo.rotateX(-Math.PI * 0.5);

    for (const cp of RALLY_CHECKPOINTS) {
      const y = this._groundY(cp.x, cp.z);
      const root = new THREE.Group();
      root.position.set(cp.x, y, cp.z);
      root.rotation.y = cp.yaw;

      const visualHolder = new THREE.Group();
      const accentMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.55,
        roughness: 0.25,
        metalness: 0.35,
      });

      const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.2, 0.65), postMat);
      leftPillar.position.set(-6.2, 3.1, 0);
      const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 6.2, 0.65), postMat);
      rightPillar.position.set(6.2, 3.1, 0);
      const arch = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.95, 0.85), accentMat);
      arch.position.set(0, 6.3, 0);
      visualHolder.add(leftPillar, rightPillar, arch);
      root.add(visualHolder);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.14;
      root.add(ring);

      this.group.add(root);
      this.gates.push({
        ...cp,
        y,
        passed: false,
        root,
        visualHolder,
        accentMat,
        ring,
        ringMat,
        modelAttached: false,
      });
    }

    const finalGate = this.gates[this.gates.length - 1];
    if (finalGate) {
      const trophyHolder = new THREE.Group();
      trophyHolder.position.set(0, 7.6, 0);
      const fallbackOrb = new THREE.Mesh(
        new THREE.OctahedronGeometry(1.15, 0),
        new THREE.MeshStandardMaterial({
          color: 0xfacc15,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.9,
          roughness: 0.2,
          metalness: 0.85,
        })
      );
      trophyHolder.add(fallbackOrb);
      finalGate.root.add(trophyHolder);
      this._trophyNode = trophyHolder;
    }

    const padBaseGeo = new THREE.BoxGeometry(4.6, 0.14, 7.4);
    const chevronGeo = new THREE.BoxGeometry(3.2, 0.08, 1.1);
    for (const sp of TURBO_PAD_SPOTS) {
      const y = this._groundY(sp.x, sp.z);
      const root = new THREE.Group();
      root.position.set(sp.x, y + 0.06, sp.z);
      root.rotation.y = sp.yaw;

      const visualHolder = new THREE.Group();
      const base = new THREE.Mesh(
        padBaseGeo,
        new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.65 })
      );
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.2,
        roughness: 0.2,
        metalness: 0.2,
      });
      for (const cz of [-2.0, 0, 2.0]) {
        const chev = new THREE.Mesh(chevronGeo, stripMat);
        chev.position.set(0, 0.09, cz);
        visualHolder.add(chev);
      }
      root.add(visualHolder);
      this.group.add(root);

      this.pads.push({
        ...sp,
        y,
        cooldown: 0,
        root,
        visualHolder,
        stripMat,
        modelAttached: false,
      });
    }

    this._syncGateVisualStates();
  }

  loadShowcaseModels(basePath = "./") {
    if (this._loadPromise) return this._loadPromise;
    const prefix = String(basePath || "./").replace(/\/?$/, "/");
    if (typeof window === "undefined") {
      this._loadPromise = Promise.resolve(this.modelsLoaded);
      return this._loadPromise;
    }

    const loader = new GLTFLoader();
    const loadOne = (key, relPath, onReady) =>
      new Promise((resolve) => {
        loader.load(
          `${prefix}${relPath}`,
          (gltf) => {
            try {
              onReady(gltf.scene);
              if (!this._loadedModelIds.has(key)) {
                this._loadedModelIds.add(key);
                this.modelsLoaded = this._loadedModelIds.size;
              }
            } catch {}
            resolve(true);
          },
          undefined,
          () => resolve(false)
        );
      });

    this._loadPromise = Promise.all([
      loadOne("gate", "models/showcase/seoul_gp_gate.glb", (src) => {
        const box = new THREE.Box3().setFromObject(src);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        const targetSpan = 13.6;
        const scale = targetSpan / Math.max(0.5, sz.x);
        for (const gate of this.gates) {
          const clone = src.clone(true);
          clone.scale.setScalar(scale);
          clone.traverse((ch) => {
            if (ch.isMesh) {
              ch.castShadow = false;
              ch.receiveShadow = true;
            }
          });
          while (gate.visualHolder.children.length > 0) {
            gate.visualHolder.remove(gate.visualHolder.children[0]);
          }
          gate.visualHolder.add(clone);
          gate.modelAttached = true;
        }
      }),
      loadOne("pad", "models/showcase/turbo_boost_pad.glb", (src) => {
        const box = new THREE.Box3().setFromObject(src);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        const scale = 5.2 / Math.max(0.5, sz.x);
        for (const pad of this.pads) {
          const clone = src.clone(true);
          clone.scale.setScalar(scale);
          clone.traverse((ch) => {
            if (ch.isMesh) {
              ch.castShadow = false;
              ch.receiveShadow = true;
            }
          });
          while (pad.visualHolder.children.length > 0) {
            pad.visualHolder.remove(pad.visualHolder.children[0]);
          }
          pad.visualHolder.add(clone);
          pad.modelAttached = true;
        }
      }),
      loadOne("trophy", "models/showcase/seoul_trophy_beacon.glb", (src) => {
        if (!this._trophyNode) return;
        const box = new THREE.Box3().setFromObject(src);
        const sz = new THREE.Vector3();
        box.getSize(sz);
        const scale = 4.2 / Math.max(0.5, sz.y);
        const clone = src.clone(true);
        clone.scale.setScalar(scale);
        while (this._trophyNode.children.length > 0) {
          this._trophyNode.remove(this._trophyNode.children[0]);
        }
        this._trophyNode.add(clone);
      }),
    ]).then(() => this.modelsLoaded);

    return this._loadPromise;
  }

  _syncGateVisualStates() {
    const isRunning = this.phase === "countdown" || this.phase === "racing";
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      const isActive = isRunning && i === this.gateIndex;
      const isNext = isRunning && i === this.gateIndex + 1;
      if (g.passed) {
        g.accentMat.color.setHex(0x10b981);
        g.accentMat.emissive.setHex(0x059669);
        g.accentMat.emissiveIntensity = 0.35;
        g.ringMat.color.setHex(0x10b981);
        g.ringMat.opacity = 0.2;
        g.ring.scale.setScalar(1.0);
      } else if (isActive) {
        g.accentMat.color.setHex(0xfacc15);
        g.accentMat.emissive.setHex(0xf59e0b);
        g.accentMat.emissiveIntensity = 1.25;
        g.ringMat.color.setHex(0xfacc15);
        g.ringMat.opacity = 0.88;
        g.ring.scale.setScalar(1.35);
      } else if (isNext) {
        g.accentMat.color.setHex(0x38bdf8);
        g.accentMat.emissive.setHex(0x0ea5e9);
        g.accentMat.emissiveIntensity = 0.65;
        g.ringMat.color.setHex(0x38bdf8);
        g.ringMat.opacity = 0.42;
        g.ring.scale.setScalar(1.05);
      } else {
        g.accentMat.color.setHex(0x475569);
        g.accentMat.emissive.setHex(0x0f172a);
        g.accentMat.emissiveIntensity = 0.2;
        g.ringMat.color.setHex(0x38bdf8);
        g.ringMat.opacity = 0.18;
        g.ring.scale.setScalar(0.92);
      }
    }
  }

  start({ skipCountdown = false } = {}) {
    this.gateIndex = 0;
    this.elapsedSec = 0;
    this.score = 0;
    this.rank = null;
    this.combo = 1;
    this.comboTimer = 0;
    this.nearMisses = 0;
    this.driftBoosts = 0;
    this.isNewBest = false;
    this._driftScoreAccum = 0;
    this._prevPos = null;

    for (const g of this.gates) g.passed = false;
    for (const p of this.pads) p.cooldown = 0;

    if (skipCountdown) {
      this.phase = "racing";
      this.countdownSec = 0;
      this._lastBeepStep = 0;
    } else {
      this.phase = "countdown";
      this.countdownSec = 3.0;
      this._lastBeepStep = 4;
    }
    this._syncGateVisualStates();
    return this.getState();
  }

  restart(opts = {}) {
    return this.start(opts);
  }

  stop() {
    this.phase = "idle";
    this.countdownSec = 0;
    this._prevPos = null;
    for (const g of this.gates) g.passed = false;
    this._syncGateVisualStates();
    return this.getState();
  }

  _completeGate(gate, audio, craftEngine, notifyFn) {
    gate.passed = true;
    this.combo = Math.min(8, this.combo + 1);
    this.comboTimer = 5.5;
    const pts = 500 + (this.combo - 1) * 100;
    this.score += pts;

    const isLast = this.gateIndex >= this.gates.length - 1;
    const fxPos = { x: gate.x, y: gate.y + 1.8, z: gate.z };
    craftEngine?.feedback?.(
      isLast ? "heavy" : "medium",
      fxPos,
      isLast ? `FINISH! +${pts}` : `GATE ${this.gateIndex + 1}/10 +${pts}`
    );
    audio?.playCheckpointPass?.(this.gateIndex);

    this.gateIndex++;
    if (this.gateIndex >= this.gates.length) {
      this._finishRun(audio, notifyFn);
    } else {
      this._syncGateVisualStates();
      const next = this.gates[this.gateIndex];
      notifyFn?.(`🏁 게이트 ${this.gateIndex}/${this.gates.length} 통과! 다음: ${next.name} (+${pts})`, "gate_pass");
    }
  }

  _finishRun(audio, notifyFn) {
    this.phase = "finished";
    this.countdownSec = 0;
    const timeBonus = Math.max(0, Math.round((160 - this.elapsedSec) * 28));
    this.score += timeBonus;
    this.rank = computeRallyRank(this.elapsedSec, this.score);

    const prevTime = this.bestTimeSec;
    const prevScore = this.bestScore || 0;
    const improvedTime = prevTime === null || (this.elapsedSec > 0 && this.elapsedSec < prevTime);
    const improvedScore = this.score > prevScore;
    this.isNewBest = Boolean(improvedTime || improvedScore);
    if (improvedTime && this.elapsedSec > 0) this.bestTimeSec = Number(this.elapsedSec.toFixed(2));
    if (improvedScore) this.bestScore = this.score;
    if (this.isNewBest) {
      writePersistedPB(this.bestTimeSec, this.bestScore);
    }

    this._syncGateVisualStates();
    audio?.playRallyFinish?.(this.rank);
    notifyFn?.(
      `🏆 서울 그랑프리 완주! 랭크 ${this.rank} · ${this.elapsedSec.toFixed(1)}s · ${this.score.toLocaleString("ko-KR")}점`,
      "rally_finish"
    );
    const snap = this.getState();
    this.callbacks.onFinish?.(snap);
    return snap;
  }

  triggerGate(index, audio = null, craftEngine = null, notifyFn = null) {
    const targetIdx = Math.max(0, Math.min(this.gates.length - 1, Math.floor(Number(index) || 0)));
    if (this.phase === "idle" || this.phase === "countdown") {
      this.phase = "racing";
      this.countdownSec = 0;
    }
    if (this.phase !== "racing") return this.getState();
    while (this.gateIndex <= targetIdx && this.phase === "racing") {
      const g = this.gates[this.gateIndex];
      if (!g) break;
      this._completeGate(g, audio, craftEngine, notifyFn);
    }
    return this.getState();
  }

  forceFinish(audio = null, notifyFn = null) {
    if (this.phase === "idle" || this.phase === "countdown") {
      this.phase = "racing";
      this.countdownSec = 0;
    }
    if (this.phase === "racing") {
      for (const g of this.gates) g.passed = true;
      this.gateIndex = this.gates.length;
      return this._finishRun(audio, notifyFn);
    }
    return this.getState();
  }

  recordNearMiss(worldPos = null, craftEngine = null, notifyFn = null) {
    if (this.phase !== "racing") return false;
    this.nearMisses++;
    this.combo = Math.min(8, this.combo + 1);
    this.comboTimer = 5.0;
    const pts = 150 * this.combo;
    this.score += pts;
    if (worldPos) {
      craftEngine?.feedback?.("medium", worldPos, `NEAR MISS! +${pts}`);
    }
    notifyFn?.(`⚡ 아슬아슬 추월 보너스! +${pts} (x${this.combo})`, "near_miss");
    return true;
  }

  recordDriftBoost(worldPos = null, notifyFn = null) {
    if (this.phase !== "racing") return false;
    this.driftBoosts++;
    this.combo = Math.min(8, this.combo + 1);
    this.comboTimer = 5.0;
    const pts = 120 * this.combo;
    this.score += pts;
    notifyFn?.(`🔥 드리프트 탈출 보너스! +${pts}`, "drift_boost");
    return true;
  }

  update(dt, vehicleOrState = null, audio = null, craftEngine = null, notifyFn = null) {
    const stepDt = Math.min(Math.max(dt || 0, 0), 0.05);
    this._simTime += stepDt;

    if (this._trophyNode) {
      this._trophyNode.rotation.y += stepDt * 1.4;
      this._trophyNode.position.y = 7.6 + Math.sin(this._simTime * 2.4) * 0.35;
    }

    const activeGate = this.gates[this.gateIndex];
    if (activeGate && (this.phase === "countdown" || this.phase === "racing")) {
      const pulse = 1.28 + Math.sin(this._simTime * 6.0) * 0.16;
      activeGate.ring.scale.setScalar(pulse);
    }

    const vEngine = vehicleOrState && typeof vehicleOrState.applyExternalBoostPad === "function" ? vehicleOrState : null;
    const vState = vEngine ? vEngine.state : vehicleOrState;
    if (vState && Number.isFinite(vState.x) && Number.isFinite(vState.z)) {
      this._lastVehiclePos = {
        x: vState.x,
        z: vState.z,
        heading: Number.isFinite(vState.heading) ? vState.heading : 0,
      };
    }

    if (this.phase === "countdown") {
      this.countdownSec = Math.max(0, this.countdownSec - stepDt);
      const ceilStep = Math.ceil(this.countdownSec);
      if (ceilStep < this._lastBeepStep && ceilStep >= 1) {
        this._lastBeepStep = ceilStep;
        audio?.playCountdownBeep?.(false);
      }
      if (this.countdownSec <= 0) {
        this.phase = "racing";
        this.countdownSec = 0;
        this._lastBeepStep = 0;
        this._prevPos = vState && Number.isFinite(vState.x) ? { x: vState.x, z: vState.z } : null;
        this._syncGateVisualStates();
        audio?.playCountdownBeep?.(true);
        notifyFn?.("🏁 GO! 서울 그랑프리 타임어택 시작!", "countdown_go");
      }
      return this.getState();
    }

    if (this.phase !== "racing" || !vState) {
      return this.getState();
    }

    this.elapsedSec += stepDt;

    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - stepDt);
      if (this.comboTimer === 0) this.combo = 1;
    }

    if (vState.drifting && vState.grounded && Math.abs(vState.speed || 0) > 8) {
      this._driftScoreAccum += stepDt * 85 * this.combo;
      if (this._driftScoreAccum >= 10) {
        const whole = Math.floor(this._driftScoreAccum);
        this._driftScoreAccum -= whole;
        this.score += whole;
      }
      this.comboTimer = Math.max(this.comboTimer, 2.5);
    }

    for (const pad of this.pads) {
      if (pad.cooldown > 0) pad.cooldown = Math.max(0, pad.cooldown - stepDt);
      if (pad.cooldown <= 0 && Number.isFinite(vState.x) && Number.isFinite(vState.z)) {
        const dist = Math.hypot(vState.x - pad.x, vState.z - pad.z);
        if (dist <= pad.radius) {
          pad.cooldown = 1.6;
          if (vEngine) {
            vEngine.applyExternalBoostPad(pad.speedBoost, pad.nitroGain);
          } else {
            vState.speed = Math.min(47.4, Math.max(vState.speed || 0, 0) + pad.speedBoost);
            vState.nitro = Math.min(100, (vState.nitro || 0) + pad.nitroGain);
            vState.driftBoostTimer = Math.max(vState.driftBoostTimer || 0, 0.72);
          }
          this.score += 100;
          audio?.playBoostPad?.();
          craftEngine?.feedback?.("medium", { x: pad.x, y: pad.y + 0.8, z: pad.z }, "⚡ TURBO PAD! +25% NITRO");
          this.callbacks.onBoostPad?.(pad, vState);
          notifyFn?.("⚡ 터보 부스트 패드! (+25% 니트로 · 급가속)", "boost_pad");
        }
      }
    }

    if (activeGate && evalCheckpointPass(this._prevPos, vState, activeGate, activeGate.radius)) {
      this._completeGate(activeGate, audio, craftEngine, notifyFn);
    }

    if (Number.isFinite(vState.x) && Number.isFinite(vState.z)) {
      this._prevPos = { x: vState.x, z: vState.z };
    }

    return this.getState();
  }

  getState() {
    const active = this.phase === "countdown" || this.phase === "racing";
    const gate = this.gates[this.gateIndex] || null;
    const vx = this._lastVehiclePos?.x ?? RALLY_START_POSE.x;
    const vz = this._lastVehiclePos?.z ?? RALLY_START_POSE.z;
    const heading = this._lastVehiclePos?.heading ?? RALLY_START_POSE.heading;
    let nextGateAngleRad = 0;
    let nextGateDist = 0;
    if (gate) {
      const targetAngle = Math.atan2(gate.x - vx, gate.z - vz);
      // Clockwise-positive screen angle matching CSS rotate() when +heading turns left.
      nextGateAngleRad = wrapAngleRad(heading - targetAngle);
      nextGateDist = Math.round(Math.hypot(gate.x - vx, gate.z - vz));
    }
    return {
      active,
      phase: this.phase,
      gateIndex: this.gateIndex,
      totalGates: this.gates.length,
      elapsedSec: Number(this.elapsedSec.toFixed(2)),
      bestTimeSec: this.bestTimeSec,
      bestScore: this.bestScore,
      isNewBest: this.isNewBest,
      score: Math.round(this.score),
      rank: this.rank,
      combo: this.combo,
      nearMisses: this.nearMisses,
      driftBoosts: this.driftBoosts,
      countdownSec: Number(this.countdownSec.toFixed(2)),
      nextGatePos: gate ? { x: gate.x, y: gate.y, z: gate.z } : null,
      nextGateAngleRad: Number(nextGateAngleRad.toFixed(4)),
      nextGateName: gate ? gate.name : null,
      nextGateDist,
      modelsLoaded: this.modelsLoaded,
    };
  }

  dispose() {
    safeDisposeObjectTree(this.group);
    if (this.scene?.remove) {
      this.scene.remove(this.group);
    }
  }
}
