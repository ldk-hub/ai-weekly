import * as THREE from "three";
import { getHanRiverCenterZ, sampleSeoulRiverCarve } from "../weeklyland/SeoulMapData.js";
import { surfaceHash } from "../weeklyland/SeoulSurfaceMaps.js";

const PALETTES = {
  pearl: [0xaabfff, 0xa786f0, 0xffe6cc],
  rose: [0xff7fac, 0xe75575, 0xffd4bd],
  jade: [0x5be5c2, 0x61a5ff, 0xcefff3],
  gold: [0xffcc72, 0xf18b3a, 0xffeed0],
};

const PATTERNS = {
  fan: { count: 61, life: 1.42, spread: 21, fall: 27, drag: 0.52, trail: 0.39 },
  peony: { count: 151, life: 2.55, spread: 30, fall: 10, drag: 0.74, trail: 0.30 },
  ring: { count: 98, life: 2.45, spread: 32, fall: 9, drag: 0.72, trail: 0.21 },
  willow: { count: 215, life: 4.65, spread: 26, fall: 9, drag: 0.58, trail: 0.92 },
  crackle: { count: 162, life: 2.2, spread: 26, fall: 9, drag: 0.94, trail: 0.15 },
};

// Seoul's mirrored spans and Nagaoka's falling gold inform the three movements.
export const FESTIVAL_MOVEMENTS = [
  { label: "물 위의 첫빛", at: 0 },
  { label: "서울의 빛", at: 4.1 },
  { label: "금빛 여운", at: 9.35 },
];
const SCORE = [
  [0.00, 2, "fan", "pearl", 17, 0.85],
  [0.48, 1, "fan", "gold", 21, 0.74], [0.48, 3, "fan", "gold", 21, 0.74],
  [1.14, 0, "peony", "pearl", 57, 0.95], [1.14, 4, "peony", "pearl", 57, 0.95],
  [1.95, 2, "ring", "rose", 78, 0.96],
  [2.70, 1, "peony", "jade", 54, 0.77], [2.70, 3, "peony", "jade", 54, 0.77],
  [4.10, 0, "fan", "rose", 25, 0.96], [4.10, 4, "fan", "rose", 25, 0.96],
  [4.38, 2, "peony", "jade", 82, 1.08],
  [4.64, 1, "ring", "rose", 60, 0.91], [4.64, 3, "ring", "rose", 60, 0.91],
  [5.75, 0, "peony", "rose", 64, 1.03], [5.75, 4, "peony", "jade", 64, 1.03],
  [6.18, 2, "willow", "gold", 87, 0.76],
  [7.21, 1, "crackle", "pearl", 51, 0.82], [7.21, 3, "crackle", "pearl", 51, 0.82],
  [9.35, 2, "willow", "gold", 97, 1.28],
  [9.60, 1, "willow", "gold", 78, 1.12], [9.60, 3, "willow", "gold", 78, 1.12],
  [9.96, 0, "willow", "gold", 70, 0.95], [9.96, 4, "willow", "gold", 70, 0.95],
  [10.22, 1, "fan", "gold", 19, 0.88], [10.22, 3, "fan", "gold", 19, 0.88],
  [10.62, 2, "peony", "gold", 95, 0.81],
  [11.0, 0, "crackle", "gold", 50, 0.84], [11.0, 4, "crackle", "gold", 50, 0.84],
];

const PALETTE_COLORS = Object.fromEntries(Object.entries(PALETTES).map(([key, values]) => [key, values.map((value) => new THREE.Color(value))]));
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const MAX_SHELLS = 25;
const MAX_SPARKS = 3400;
const TRAIL_STEPS = 3;

function riverZ(x) {
  const estimate = getHanRiverCenterZ(x);
  let best = estimate;
  let bestScore = -Infinity;
  let start = null;
  for (let z = estimate - 170; z <= estimate + 174; z += 2) {
    if (sampleSeoulRiverCarve(x, z) < -0.50 && z < estimate + 174) {
      if (start === null) start = z;
    } else if (start !== null) {
      const mid = (start + z - 2) * 0.5;
      const score = z - start - Math.abs(mid - estimate) * 0.43;
      if (score > bestScore) { best = mid; bestScore = score; }
      start = null;
    }
  }
  return best;
}

function makeBatch(group, name, max, points, smoke = false) {
  const geo = new THREE.BufferGeometry();
  for (const [attribute, size] of [["position", 3], ["aColor", 3], ["aOpacity", 1], ["aSize", 1]]) {
    geo.setAttribute(attribute, new THREE.BufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage));
  }
  geo.setDrawRange(0, 0);
  const material = new THREE.ShaderMaterial({
    name,
    uniforms: { uViewportY: { value: 720 } },
    defines: { ...(points ? { USE_POINT: 1 } : {}), ...(smoke ? { USE_SMOKE: 1 } : {}) },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aOpacity;
      attribute vec3 aColor;
      uniform float uViewportY;
      varying vec3 vColor;
      varying float vOpacity;
      varying float vSeed;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        vOpacity = aOpacity * exp(-max(0.0, -view.z - 320.0) * 0.00125);
        vColor = aColor;
        vSeed = position.x * 0.17 + position.y * 0.13;
        #ifdef USE_POINT
          gl_PointSize = clamp(aSize * uViewportY * projectionMatrix[1][1] * 0.5 / max(1.0, -view.z), 1.4, 110.0);
        #endif
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vOpacity;
      varying float vSeed;
      void main() {
        #ifdef USE_POINT
          vec2 uv = gl_PointCoord * 2.0 - 1.0;
          float radius = length(uv);
          #ifdef USE_SMOKE
            float cloud = 0.74 + 0.18 * sin(uv.x * 9.1 + uv.y * 6.7 + vSeed)
              + 0.11 * sin(uv.x * -14.1 + uv.y * 11.8 + vSeed * 2.3);
            float alpha = (1.0 - smoothstep(0.1, cloud, radius)) * vOpacity;
            gl_FragColor = vec4(vColor, alpha);
          #else
            float core = 1.0 - smoothstep(0.03, 0.49, radius);
            float halo = 1.0 - smoothstep(0.17, 1.0, radius);
            vec3 hot = mix(vColor, vec3(max(vColor.r, max(vColor.g, vColor.b))), core * 0.29);
            gl_FragColor = vec4(hot, (core * 0.77 + halo * 0.23) * vOpacity);
          #endif
        #else
          gl_FragColor = vec4(vColor, vOpacity);
        #endif
      }
    `,
    transparent: true, depthWrite: false,
    blending: smoke ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const object = points ? new THREE.Points(geo, material) : new THREE.LineSegments(geo, material);
  object.frustumCulled = false;
  object.visible = false;
  object.renderOrder = smoke ? 4 : 5;
  if (points) {
    const size = new THREE.Vector2();
    object.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget();
      material.uniforms.uViewportY.value = target?.height ?? renderer.getDrawingBufferSize(size).y;
    };
  }
  group.add(object);
  return object;
}

function put(batch, i, x, y, z, c, intensity, opacity, size = 0) {
  const attrs = batch.geometry.attributes;
  attrs.position.setXYZ(i, x, y, z);
  attrs.aColor.setXYZ(i, c.r * intensity, c.g * intensity, c.b * intensity);
  attrs.aOpacity.setX(i, opacity);
  attrs.aSize.setX(i, size);
}

function finish(batch, count) {
  batch.visible = count > 0;
  batch.geometry.setDrawRange(0, count);
  if (!count) return;
  for (const attr of Object.values(batch.geometry.attributes)) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(0, count * attr.itemSize);
    attr.needsUpdate = true;
  }
}

export class SeoulFireworks {
  constructor(scene, { waterLevel = -1, groundHeight = () => 0, onBurst } = {}) {
    this.group = new THREE.Group();
    this.group.name = "Han River festival lights";
    scene.add(this.group);
    this.heads = makeBatch(this.group, "Emissive firework embers", MAX_SPARKS + MAX_SHELLS, true);
    this.trails = makeBatch(this.group, "Curved firework trails", MAX_SPARKS * TRAIL_STEPS * 2 + MAX_SHELLS * 8, false);
    this.smoke = makeBatch(this.group, "Firework smoke scattering", MAX_SHELLS * 2, true, true);
    this.flash = new THREE.PointLight(0xffd7ae, 0, 118, 2.0);
    this.group.add(this.flash);
    this.reducedMotion = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    this.waterLevel = waterLevel;
    this.groundHeight = groundHeight;
    this.onBurst = onBurst;
    this.lanes = [-1045, -1003, -959, -915, -874].map((x) => ({ x, z: riverZ(x) }));
    this.aim = new THREE.Vector3(this.lanes[2].x, 41, this.lanes[2].z + 5);
    this.slots = Array.from({ length: MAX_SHELLS }, () => ({
      active: false, age: 0, sparks: new Float32Array(215 * 6),
    }));
    this.activeShowShells = 0;
    this.nextCue = SCORE.length;
    this.quality = 1;
    this.serial = 0;
  }

  setQuality(preset) {
    this.quality = preset === "low" ? 0.41 : preset === "balanced" ? 0.68 : 1;
  }

  showAt(seconds) {
    while (this.nextCue < SCORE.length && SCORE[this.nextCue][0] <= seconds) {
      const [time, lane, pattern, palette, height, scale] = SCORE[this.nextCue++];
      const { x, z } = this.lanes[lane];
      this.spawn({ pattern, palette, x, z, height, scale, delay: time - seconds, festival: true });
    }
  }

  start() { this.nextCue = 0; }

  cancel() {
    this.nextCue = SCORE.length;
    for (const slot of this.slots) if (slot.festival) slot.active = false;
    this.activeShowShells = 0;
    this.flash.intensity = 0;
  }

  get done() { return this.nextCue >= SCORE.length && this.activeShowShells === 0; }

  launchManual(x, z, salvoCount) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(salvoCount)) return;
    const order = ["peony", "ring", "willow", "crackle"];
    const palettes = ["gold", "jade", "rose", "pearl"];
    const count = Math.min(Math.max(0, Math.floor(salvoCount)), 8);
    for (let i = 0; i < count; i++) {
      this.spawn({ x: x + (i - (count - 1) / 2) * 4.2, z: z + (i % 2) * 3.3, height: 30 + (i % 3) * 5,
        pattern: order[i % order.length], palette: palettes[i % order.length], scale: 0.48, delay: i * 0.28 });
    }
  }

  spawn({ x, z, height, pattern, palette, scale, delay, festival = false }) {
    const shell = this.slots.find((entry) => !entry.active);
    if (!shell) return;
    const config = PATTERNS[pattern];
    const seed = this.serial++;
    const baseY = festival ? this.waterLevel + 0.15 : Math.max(this.waterLevel, this.groundHeight(x, z) || 0) + 0.8;
    const rise = pattern === "fan" ? 0.39 : 0.70 + height * 0.0067;
    const count = Math.round(config.count * this.quality);
    Object.assign(shell, { x, z, baseY, height, config, pattern, count, colors: PALETTE_COLORS[palette], festival,
      active: true, age: -delay, rise, burnt: false, scale, seed });
    if (festival) this.activeShowShells++;
    const angleOffset = surfaceHash(seed, 112) * 1.8;
    for (let i = 0; i < count; i++) {
      const id = i * 6;
      const angle = i * GOLDEN_ANGLE + angleOffset;
      const dy = 1 - 2 * (i + 0.5) / count;
      const radial = Math.sqrt(1 - dy * dy);
      const random = surfaceHash(i, seed, 5);
      const spread = config.spread * scale * (0.77 + random * 0.34);
      let vx = Math.cos(angle) * radial;
      let vy = dy;
      let vz = Math.sin(angle) * radial;
      if (pattern === "ring") {
        const theta = (i / count) * Math.PI * 2;
        vx = Math.cos(theta) * 0.90;
        vy = Math.sin(theta);
        vz = vx * 0.38 - vy * 0.18;
      }
      if (pattern === "fan") {
        const theta = dy * 0.94;
        vx = Math.sin(theta);
        vy = Math.cos(theta) * 1.10;
        vz = (random - 0.5) * 0.24;
      }
      const inner = pattern === "peony" && i % 4 === 0;
      const speed = inner ? spread * 0.54 : spread;
      shell.sparks[id] = vx * speed;
      shell.sparks[id + 1] = vy * speed + (pattern === "willow" ? 3.8 : 0.65);
      shell.sparks[id + 2] = vz * speed;
      shell.sparks[id + 3] = config.life * (pattern === "willow" ? 0.70 + random * 0.30 : 0.59 + random * 0.41);
      shell.sparks[id + 4] = inner ? 2 : pattern === "ring" ? (i % 13 === 0 ? 2 : 0) : i % 3;
      shell.sparks[id + 5] = random;
    }
  }

  update(dt) {
    this.flash.intensity *= Math.exp(-dt * 3.6);
    let heads = 0, trails = 0, smoke = 0;
    for (const shell of this.slots) {
      if (!shell.active) continue;
      shell.age += dt;
      const { age, rise, x, z, baseY, colors, config, pattern, seed, scale } = shell;
      if (age < 0) continue;
      const height = baseY + shell.height;
      if (age < rise) {
        const trajectory = (t) => (1 - (1 - t) ** 1.45) * shell.height;
        const f = age / rise;
        put(this.heads, heads++, x, baseY + trajectory(f), z, colors[2], 2.4, 0.81, 0.84);
        for (let k = 0; k < 4; k++) {
          const y0 = trajectory(Math.max(0, f - k * 0.032));
          const y1 = trajectory(Math.max(0, f - (k + 1) * 0.032));
          put(this.trails, trails++, x, baseY + y0, z, colors[0], 1.45, (4 - k) * 0.19);
          put(this.trails, trails++, x, baseY + y1, z, colors[0], 1.45, (3 - k) * 0.19);
        }
        continue;
      }
      const t = age - rise;
      if (!shell.burnt) {
        shell.burnt = true;
        if (!this.reducedMotion) {
          this.flash.position.set(x, height, z);
          this.flash.color.copy(colors[0]);
          this.flash.intensity = Math.max(this.flash.intensity, (pattern === "fan" ? 48 : 145) * scale);
        }
        this.onBurst?.({ phase: "burst", festival: shell.festival, pattern, x, y: height, z });
      }
      if (t > config.life + 0.95) {
        shell.active = false;
        if (shell.festival) this.activeShowShells--;
        continue;
      }
      const cloudLife = 1 - THREE.MathUtils.smoothstep(t, 0.55, config.life + 0.95);
      const cloudIn = THREE.MathUtils.smoothstep(t, 0.02, 0.28);
      for (let i = 0; i < 2; i++) {
        put(this.smoke, smoke++, x + t * (2.7 + i * 1.3), height - t * 1.2 + i * 2.8, z + t * i,
          colors[i], 0.16 + 0.21 * cloudLife, cloudIn * cloudLife * 0.19 * scale, (6 + t * 9 + i * 2) * scale);
      }
      const sparks = shell.sparks;
      // Spread the ignition over a few frames while the embers still overlap in screen space.
      const ignition = 0.08 + 0.92 * THREE.MathUtils.smoothstep(t, 0.03, 0.20);
      for (let i = 0; i < shell.count && heads < MAX_SPARKS; i++) {
        const id = i * 6;
        const life = sparks[id + 3];
        if (t >= life) continue;
        const p = t / life;
        const twinkle = pattern === "crackle" && !this.reducedMotion ? 0.56 + 0.44 * Math.sin(t * 25 + i * 5.43) ** 2 : 1;
        const a = (1 - p ** 1.77) * twinkle * ignition;
        const c = colors[sparks[id + 4]];
        const distance = (1 - Math.exp(-t * config.drag)) / config.drag;
        const px = x + sparks[id] * distance + t * t * 0.35;
        const py = height + sparks[id + 1] * distance - (t - distance) * config.fall / config.drag;
        const pz = z + sparks[id + 2] * distance;
        if (py < baseY + 0.12) continue;
        const hot = this.reducedMotion ? 1.65 : 1.6 + 2.8 * (1 - p) ** 3;
        put(this.heads, heads++, px, py, pz, c, hot, a, (0.92 + sparks[id + 5] * 0.62) * (0.85 + scale * 0.26));
        let qx = px, qy = py, qz = pz;
        for (let k = 1; k <= TRAIL_STEPS; k++) {
          const back = Math.max(0, t - config.trail * k / TRAIL_STEPS * (0.61 + p * 0.40));
          const previous = (1 - Math.exp(-back * config.drag)) / config.drag;
          const nx = x + sparks[id] * previous + back * back * 0.35;
          const ny = height + sparks[id + 1] * previous - (back - previous) * config.fall / config.drag;
          const nz = z + sparks[id + 2] * previous;
          put(this.trails, trails++, qx, qy, qz, c, hot * 0.64, a * (1 - (k - 1) / TRAIL_STEPS) * 0.87);
          put(this.trails, trails++, nx, ny, nz, c, hot * 0.55, a * (1 - k / TRAIL_STEPS) * 0.87);
          qx = nx;
          qy = ny;
          qz = nz;
        }
      }
    }
    finish(this.smoke, smoke);
    finish(this.trails, trails);
    finish(this.heads, heads);
  }

  dispose() {
    for (const batch of [this.heads, this.trails, this.smoke]) {
      batch.geometry.dispose();
      batch.material.dispose();
    }
    this.group.removeFromParent();
  }
}
