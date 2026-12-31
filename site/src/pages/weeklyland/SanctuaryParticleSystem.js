import * as THREE from "three";

/**
 * 위클리 서울 3D — Zero-GC GPU 친화 통합 파티클 시스템
 * - 커스텀 ShaderMaterial + THREE.Points 단일/이중 버퍼 풀 (GC 할당 0건)
 * - 채널 1: 드리프트 타이어 연기 & 우천 바퀴 물보라 미스트
 * - 채널 2: 드리프트/충돌 금속 스파크 & 니트로 플라즈마 불꽃
 * - 채널 3: 한강 유람선/스피드보트 선미 물보라(Wake Spray)
 * - 채널 4: 야간/노을 부유 보케 & 빛먼지 모트 (차량 속도 슬립스트림 반응)
 */

const DYNAMIC_SHADER = {
  vertexShader: /* glsl */ `
    attribute float aSize;
    attribute float aAlpha;
    attribute vec3 aColor;
    attribute float aSoftness;

    varying float vAlpha;
    varying vec3 vColor;
    varying float vSoftness;
    varying float vSeed;

    void main() {
      vAlpha = aAlpha;
      vColor = aColor;
      vSoftness = aSoftness;
      vSeed = position.x * 0.31 + position.z * 0.23;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      float dist = max(1.0, -mvPosition.z);
      gl_PointSize = clamp(aSize * (340.0 / dist), 1.0, 96.0);
      gl_Position = projectionMatrix * mvPosition;
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    varying float vAlpha;
    varying vec3 vColor;
    varying float vSoftness;
    varying float vSeed;

    void main() {
      vec2 c = gl_PointCoord - vec2(0.5);
      float density = 0.84 + 0.18 * sin(c.x * 13.1 + c.y * 9.3 + vSeed) + 0.11 * cos(c.x * 18.2 - c.y * 17.0);
      float d = length(c) * 2.0 / mix(1.0, clamp(density, 0.66, 1.0), vSoftness * 0.72);
      float edge = mix(0.25, 0.92, clamp(vSoftness, 0.0, 1.0));
      float falloff = 1.0 - smoothstep(1.0 - edge, 1.0, d);
      float core = 1.0 - smoothstep(0.0, 0.55, d);
      float alpha = clamp(vAlpha * (falloff * 0.78 + core * 0.22), 0.0, 1.0);
      gl_FragColor = vec4(vColor * mix(1.0, density, vSoftness * 0.52), alpha);
    }
  `,
};

export class SanctuaryParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "SeoulGPUParticles";
    this.scene.add(this.group);

    this._enabled = true;
    this._preset = "high";
    this._densityScale = 1.0;

    // 1. 일반 알파 블렌딩 파티클 풀 (연기·빗물 물보라·선박 물보라)
    this._smokeMax = 640;
    this._smokeCursor = 0;
    this._smokePool = this._createPool(this._smokeMax, THREE.NormalBlending, "SmokeAndSpray");

    // 2. 가산(Additive) 블렌딩 파티클 풀 (스파크·니트로 플라즈마)
    this._sparkMax = 420;
    this._sparkCursor = 0;
    this._sparkPool = this._createPool(this._sparkMax, THREE.AdditiveBlending, "SparksAndPlasma");

    // 3. 야간/노을 부유 보케 & 빛먼지 모트 풀
    this._bokehMax = 220;
    this._bokehSeeds = new Float32Array(this._bokehMax * 4);
    this._bokehPool = this._createBokehPool(this._bokehMax);

    this._emitAccum = { smoke: 0, spark: 0, spray: 0, boat: 0, jetMist: 0, jetPlasma: 0, jetRiver: 0 };
    this._time = 0;
  }

  _createPool(maxCount, blending, name) {
    const pos = new Float32Array(maxCount * 3);
    const col = new Float32Array(maxCount * 3);
    const size = new Float32Array(maxCount);
    const alpha = new Float32Array(maxCount);
    const soft = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      pos[i * 3 + 1] = -9999;
      size[i] = 0.01;
      alpha[i] = 0;
      soft[i] = 0.85;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSoftness", new THREE.BufferAttribute(soft, 1));

    const mat = new THREE.ShaderMaterial({
      name: `SeoulParticle_${name}`,
      vertexShader: DYNAMIC_SHADER.vertexShader,
      fragmentShader: DYNAMIC_SHADER.fragmentShader,
      transparent: true,
      blending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.name = `SeoulParticles_${name}`;
    points.frustumCulled = false;
    this.group.add(points);

    const meta = new Array(maxCount);
    for (let i = 0; i < maxCount; i++) {
      meta[i] = { active: false, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, startSize: 0.4, endSize: 1.2, baseAlpha: 0.5, gravity: 0, drag: 1.0 };
    }
    return { maxCount, pos, col, size, alpha, soft, geo, mat, points, meta, dirty: false };
  }

  _createBokehPool(maxCount) {
    const pos = new Float32Array(maxCount * 3);
    const col = new Float32Array(maxCount * 3);
    const size = new Float32Array(maxCount);
    const alpha = new Float32Array(maxCount);
    const soft = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 110;
      pos[i * 3 + 1] = 1.5 + Math.random() * 24;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 110;
      const isWarm = i % 3 !== 0;
      col[i * 3] = isWarm ? 1.0 : 0.46;
      col[i * 3 + 1] = isWarm ? 0.78 : 0.85;
      col[i * 3 + 2] = isWarm ? 0.42 : 1.0;
      size[i] = 0.28 + Math.random() * 0.52;
      alpha[i] = 0.0;
      soft[i] = 0.92;
      this._bokehSeeds[i * 4] = Math.random() * Math.PI * 2;
      this._bokehSeeds[i * 4 + 1] = 0.4 + Math.random() * 0.9;
      this._bokehSeeds[i * 4 + 2] = 0.35 + Math.random() * 0.65;
      this._bokehSeeds[i * 4 + 3] = Math.random();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    geo.setAttribute("aSoftness", new THREE.BufferAttribute(soft, 1));

    const mat = new THREE.ShaderMaterial({
      name: "SeoulParticle_NightBokeh",
      vertexShader: DYNAMIC_SHADER.vertexShader,
      fragmentShader: DYNAMIC_SHADER.fragmentShader,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.name = "SeoulParticles_NightBokeh";
    points.frustumCulled = false;
    this.group.add(points);
    return { maxCount, pos, col, size, alpha, soft, geo, mat, points };
  }

  _spawn(pool, cursorKey, x, y, z, vx, vy, vz, r, g, b, startSize, endSize, baseAlpha, life, gravity, drag, softness) {
    const idx = this[cursorKey];
    this[cursorKey] = (idx + 1) % pool.maxCount;
    const m = pool.meta[idx];
    m.active = true;
    m.vx = vx; m.vy = vy; m.vz = vz;
    m.life = life; m.maxLife = life;
    m.startSize = startSize; m.endSize = endSize;
    m.baseAlpha = baseAlpha;
    m.gravity = gravity; m.drag = drag;

    const i3 = idx * 3;
    pool.pos[i3] = x; pool.pos[i3 + 1] = y; pool.pos[i3 + 2] = z;
    pool.col[i3] = r; pool.col[i3 + 1] = g; pool.col[i3 + 2] = b;
    pool.size[idx] = startSize;
    pool.alpha[idx] = baseAlpha;
    pool.soft[idx] = softness;
    pool.dirty = true;
  }

  emitCarEffects(dt, emitState, { rainWetness = 0 } = {}) {
    if (!this._enabled || !emitState) return;
    const scale = this._densityScale;
    const wheels = emitState.rearWheelPositions || [];
    const exhausts = emitState.exhaustPositions || [];
    const vx = emitState.velX || 0;
    const vz = emitState.velZ || 0;
    const kmh = emitState.kmh || 0;

    // 타이어 드리프트 연기
    if (emitState.drifting && !emitState.inWater && wheels.length) {
      this._emitAccum.smoke += dt * 42 * scale;
      while (this._emitAccum.smoke >= 1) {
        this._emitAccum.smoke -= 1;
        const w = wheels[Math.floor(Math.random() * wheels.length)];
        this._spawn(
          this._smokePool, "_smokeCursor",
          w.x + (Math.random() - 0.5) * 0.28, w.y + 0.14, w.z + (Math.random() - 0.5) * 0.28,
          -vx * 0.18 + (Math.random() - 0.5) * 1.4, 1.1 + Math.random() * 1.0, -vz * 0.18 + (Math.random() - 0.5) * 1.4,
          0.86, 0.88, 0.92, 0.55, 2.3, 0.36, 0.72 + Math.random() * 0.35, -0.4, 1.8, 0.92
        );
      }
      // 급드리프트 금속 스파크
      if (kmh > 38) {
        this._emitAccum.spark += dt * 32 * scale;
        while (this._emitAccum.spark >= 1) {
          this._emitAccum.spark -= 1;
          const w = wheels[Math.floor(Math.random() * wheels.length)];
          this._spawn(
            this._sparkPool, "_sparkCursor",
            w.x, w.y + 0.08, w.z,
            -vx * 0.42 + (Math.random() - 0.5) * 4.5, 2.2 + Math.random() * 3.2, -vz * 0.42 + (Math.random() - 0.5) * 4.5,
            1.0, 0.74, 0.28, 0.22, 0.08, 0.95, 0.32 + Math.random() * 0.18, 12.5, 1.2, 0.35
          );
        }
      }
    }

    // 우천 주행 타이어 물보라 미스트
    if (rainWetness > 0.25 && kmh > 25 && !emitState.inWater && wheels.length) {
      const rate = Math.min(54, kmh * 0.45) * rainWetness * scale;
      this._emitAccum.spray += dt * rate;
      while (this._emitAccum.spray >= 1) {
        this._emitAccum.spray -= 1;
        const w = wheels[Math.floor(Math.random() * wheels.length)];
        this._spawn(
          this._smokePool, "_smokeCursor",
          w.x + (Math.random() - 0.5) * 0.25, w.y + 0.12, w.z + (Math.random() - 0.5) * 0.25,
          -vx * 0.26 + (Math.random() - 0.5) * 1.6, 1.6 + Math.random() * 1.4, -vz * 0.26 + (Math.random() - 0.5) * 1.6,
          0.76, 0.86, 0.96, 0.48, 1.9, 0.30 * rainWetness, 0.48 + Math.random() * 0.25, 3.2, 1.4, 0.95
        );
      }
    }

    // 니트로 / 드리프트 부스트 플라즈마 불꽃
    if ((emitState.boosting || emitState.driftBoostActive) && !emitState.inWater && exhausts.length) {
      this._emitAccum.spark += dt * 72 * scale;
      while (this._emitAccum.spark >= 1) {
        this._emitAccum.spark -= 1;
        const ex = exhausts[Math.floor(Math.random() * exhausts.length)];
        const isDriftBoost = Boolean(emitState.driftBoostActive && !emitState.boosting);
        const r = isDriftBoost ? 1.0 : 0.22;
        const g = isDriftBoost ? 0.68 : 0.88;
        const b = isDriftBoost ? 0.18 : 1.0;
        this._spawn(
          this._sparkPool, "_sparkCursor",
          ex.x + (Math.random() - 0.5) * 0.16, ex.y + (Math.random() - 0.5) * 0.12, ex.z + (Math.random() - 0.5) * 0.16,
          -vx * 0.48 + (Math.random() - 0.5) * 1.8, 0.4 + (Math.random() - 0.5) * 1.2, -vz * 0.48 + (Math.random() - 0.5) * 1.8,
          r, g, b, 0.42, 0.08, 0.92, 0.24 + Math.random() * 0.14, 0.5, 2.2, 0.65
        );
      }
    }

    // 충돌 순간 금속 스파크 버스트
    if (emitState.collidedThisFrame && emitState.collisionPos) {
      const cp = emitState.collisionPos;
      const count = Math.round(18 * scale);
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 3.5 + Math.random() * 6.5;
        this._spawn(
          this._sparkPool, "_sparkCursor",
          cp.x, cp.y + 0.5, cp.z,
          Math.cos(ang) * spd, 2.5 + Math.random() * 4.2, Math.sin(ang) * spd,
          1.0, 0.82, 0.34, 0.28, 0.07, 1.0, 0.38 + Math.random() * 0.24, 14.0, 1.1, 0.3
        );
      }
    }
  }

  emitJetEffects(dt, jetState) {
    if (!this._enabled || !jetState?.active) return;
    const scale = this._densityScale;
    const nozzles = jetState.nozzlePositions || [];
    const vx = jetState.velX || 0;
    const vy = jetState.velY || 0;
    const vz = jetState.velZ || 0;

    if (nozzles.length && jetState.abActive) {
      this._emitAccum.jetPlasma += dt * 37 * scale;
      while (this._emitAccum.jetPlasma >= 1) {
        this._emitAccum.jetPlasma -= 1;
        const nz = nozzles[Math.floor(Math.random() * nozzles.length)];
        this._spawn(
          this._sparkPool, "_sparkCursor",
          nz.x + (Math.random() - 0.5) * 0.21, nz.y + (Math.random() - 0.5) * 0.17, nz.z + (Math.random() - 0.5) * 0.21,
          vx * 0.37 + (Math.random() - 0.5) * 2.1, vy * 0.37 + (Math.random() - 0.5) * 1.6, vz * 0.37 + (Math.random() - 0.5) * 2.1,
          2.3, 0.73, 0.24, 0.23, 0.51, 0.58, 0.12 + Math.random() * 0.14, 0.0, 2.3, 0.68
        );
      }
    }
    const wings = jetState.wingPositions;
    const vapor = jetState.smokeActive ? 1 : jetState.condensation ?? 0;
    if (wings?.length && vapor > 0.13) {
      this._emitAccum.jetMist += dt * (27 + (jetState.smokeActive ? 37 : 17)) * vapor * scale;
      while (this._emitAccum.jetMist >= 1) {
        this._emitAccum.jetMist -= 1;
        const w = wings[Math.floor(Math.random() * wings.length)];
        this._spawn(
          this._smokePool, "_smokeCursor",
          w.x + (Math.random() - 0.5) * 0.46, w.y + (Math.random() - 0.5) * 0.33, w.z + (Math.random() - 0.5) * 0.46,
          (Math.random() - 0.5) * 3.2, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 3.2,
          0.84, 0.88, 0.94, 0.72, 3.8, 0.40 * vapor, 0.7 + Math.random() * 0.7, -0.26, 0.97, 0.96
        );
      }
    }
    if (jetState.inLowRiverSkim && jetState.jetPos) {
      this._emitAccum.jetRiver += dt * 60 * scale;
      while (this._emitAccum.jetRiver >= 1) {
        this._emitAccum.jetRiver -= 1;
        const jp = jetState.jetPos;
        this._spawn(
          this._smokePool, "_smokeCursor",
          jp.x + (Math.random() - 0.5) * 6.0, jetState.waterLevel + 0.18, jp.z + (Math.random() - 0.5) * 6.0,
          (Math.random() - 0.5) * 4.0, 3.2 + Math.random() * 3.8, (Math.random() - 0.5) * 4.0,
          0.86, 0.94, 1.0, 1.2, 5.2, 0.42, 0.72 + Math.random() * 0.3, 4.2, 1.1, 0.95
        );
      }
    }
  }

  emitBoatSpray(dt, boats = [], cameraPos = null) {
    if (!this._enabled || !boats?.length || !cameraPos) return;
    this._emitAccum.boat += dt * 18 * this._densityScale;
    if (this._emitAccum.boat < 1) return;
    const bursts = Math.floor(this._emitAccum.boat);
    this._emitAccum.boat -= bursts;

    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      if (!b || (b.currentSpeed || 0) < 0.8) continue;
      const dx = (b.x || 0) - cameraPos.x;
      const dz = (b.z || 0) - cameraPos.z;
      if (dx * dx + dz * dz > 350 * 350) continue;
      const heading = b.prevHeading || 0;
      const sternOffset = (b.sternOffset ?? 3.2) + 0.22;
      const sternX = b.x - Math.sin(heading) * sternOffset;
      const sternZ = b.z - Math.cos(heading) * sternOffset;
      const side = Math.random() > 0.5 ? 1 : -1;
      this._spawn(
        this._smokePool, "_smokeCursor",
        sternX + Math.cos(heading) * side * 1.4, -0.55, sternZ - Math.sin(heading) * side * 1.4,
        (Math.random() - 0.5) * 1.2, 0.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.2,
        0.88, 0.94, 0.99, 0.72, 2.2, 0.34, 0.65 + Math.random() * 0.4, 1.6, 1.2, 0.95
      );
    }
  }

  _stepPool(pool, dt) {
    let anyDirty = pool.dirty;
    for (let i = 0; i < pool.maxCount; i++) {
      const m = pool.meta[i];
      if (!m.active) continue;
      anyDirty = true;
      m.life -= dt;
      const i3 = i * 3;
      if (m.life <= 0) {
        m.active = false;
        pool.pos[i3 + 1] = -9999;
        pool.alpha[i] = 0;
        pool.size[i] = 0.01;
        continue;
      }
      const damp = Math.exp(-m.drag * dt);
      m.vx *= damp;
      m.vz *= damp;
      m.vy -= m.gravity * dt;
      pool.pos[i3] += m.vx * dt;
      pool.pos[i3 + 1] += m.vy * dt;
      pool.pos[i3 + 2] += m.vz * dt;
      if (m.gravity > 5 && pool.pos[i3 + 1] < 0.06 && m.vy < 0) {
        pool.pos[i3 + 1] = 0.06;
        m.vy = -m.vy * 0.35;
      }
      const t = 1.0 - m.life / m.maxLife;
      pool.size[i] = m.startSize + (m.endSize - m.startSize) * t;
      pool.alpha[i] = m.baseAlpha * (1.0 - t) * (1.0 - t);
    }
    if (anyDirty) {
      pool.geo.attributes.position.needsUpdate = true;
      pool.geo.attributes.aColor.needsUpdate = true;
      pool.geo.attributes.aSize.needsUpdate = true;
      pool.geo.attributes.aAlpha.needsUpdate = true;
      pool.geo.attributes.aSoftness.needsUpdate = true;
      pool.dirty = false;
    }
  }

  update(dt, { cameraPos = null, carVelX = 0, carVelZ = 0, nightFactor = 0, sunsetFactor = 0, rainWetness = 0, flight = false } = {}) {
    if (!this._enabled) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const stepDt = Math.min(dt, 0.05);
    this._time += stepDt;

    this._stepPool(this._smokePool, stepDt);
    this._stepPool(this._sparkPool, stepDt);

    // 야간/노을 부유 보케 & 빛먼지 모트 갱신 (카메라 반경 55m 추적)
    const bokehVis = Math.max(nightFactor, sunsetFactor * 0.65);
    const showBokeh = !flight && bokehVis > 0.16 && cameraPos;
    this._bokehPool.points.visible = Boolean(showBokeh);
    if (showBokeh) {
      const bp = this._bokehPool;
      const activeN = Math.round(bp.maxCount * this._densityScale);
      bp.geo.setDrawRange(0, activeN);
      const span = 110;
      const half = 55;
      const cx = cameraPos.x;
      const cy = Math.max(10, cameraPos.y);
      const cz = cameraPos.z;
      for (let i = 0; i < activeN; i++) {
        const i3 = i * 3;
        const i4 = i * 4;
        const ph = this._bokehSeeds[i4];
        const spd = this._bokehSeeds[i4 + 1];
        const twinkle = this._bokehSeeds[i4 + 2];
        let x = bp.pos[i3] + (Math.sin(this._time * spd + ph) * 0.85 - carVelX * 0.08) * stepDt;
        let y = bp.pos[i3 + 1] + (Math.cos(this._time * 0.55 + ph) * 0.45) * stepDt;
        let z = bp.pos[i3 + 2] + (Math.cos(this._time * spd + ph) * 0.85 - carVelZ * 0.08) * stepDt;
        if (x < cx - half) x += span;
        else if (x > cx + half) x -= span;
        if (z < cz - half) z += span;
        else if (z > cz + half) z -= span;
        if (y < 1.2) y = cy + 12;
        else if (y > cy + 20) y = 1.8;
        bp.pos[i3] = x; bp.pos[i3 + 1] = y; bp.pos[i3 + 2] = z;
        const pulse = 0.55 + 0.45 * Math.sin(this._time * 1.9 + ph * 2.1);
        bp.alpha[i] = Math.min(0.45, bokehVis * 0.24 * twinkle * pulse * (1.0 + rainWetness * 0.35));
      }
      bp.geo.attributes.position.needsUpdate = true;
      bp.geo.attributes.aAlpha.needsUpdate = true;
    }
  }

  getExclusionObjects() {
    return [this.group];
  }

  setEnabled(enabled) {
    this._enabled = Boolean(enabled);
    this.group.visible = this._enabled;
  }

  setQuality(preset) {
    this._preset = preset === "balanced" || preset === "low" ? preset : "high";
    this._densityScale = this._preset === "high" ? 1.0 : this._preset === "balanced" ? 0.6 : 0.3;
  }

  getStats() {
    return {
      enabled: this._enabled,
      preset: this._preset,
      densityScale: this._densityScale,
      maxParticles: this._smokeMax + this._sparkMax + this._bokehMax,
    };
  }

  dispose() {
    for (const pool of [this._smokePool, this._sparkPool, this._bokehPool]) {
      pool.geo?.dispose();
      pool.mat?.dispose();
    }
    this.scene.remove(this.group);
  }
}
