import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { safeDisposeObjectTree } from "./ToonMaterials.js";

/**
 * 위클리 서울 3D — 도심 복원 수로 · 거울연못 · 석촌호수 둘레길/스완보트 엔진
 * - 청계천 연속 수로 리본 (청계광장 2단 캔들폭포 ~ 오간수교 525u) + 석축 + 6대 보도교
 * - 석촌호수 동호/서호 목재 산책로 + 잠실호수교 아치 + 벚꽃 가로수 링 + 서호 오리배 4척
 * - 서울숲 거울연못 & 국립중앙박물관 거울못 반사 수반
 */

const STREAM_WATER_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform float uTime;
    uniform float uNight;
    varying vec2 vUv;

    void main() {
      float flow = vUv.y * 18.0 - uTime * 2.2;
      float ripple1 = sin(flow + sin(vUv.x * 14.0 + uTime) * 0.8);
      float ripple2 = cos(flow * 1.7 - vUv.x * 19.0);
      float foam = smoothstep(0.55, 0.96, ripple1 * 0.5 + ripple2 * 0.5);
      float bank = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);

      vec3 dayCol = mix(vec3(0.07, 0.36, 0.52), vec3(0.24, 0.68, 0.84), bank);
      vec3 nightCol = mix(vec3(0.03, 0.11, 0.22), vec3(0.10, 0.34, 0.54), bank);
      vec3 col = mix(dayCol, nightCol, uNight);
      col += mix(vec3(0.55, 0.82, 0.95), vec3(0.32, 0.72, 1.0), uNight) * foam * 0.28;
      gl_FragColor = vec4(col, 0.92);
    }
  `,
};

const CHEONGGYE_POINTS = [
  [-355.0, -965.0],
  [-310.0, -962.0],
  [-264.9, -959.0],
  [-210.0, -957.0],
  [-150.0, -956.0],
  [-98.9, -955.0],
  [-35.0, -955.0],
  [35.0, -955.0],
  [105.0, -955.0],
  [168.0, -955.0],
];

const CHEONGGYE_BRIDGES = [
  { name: "모전교", x: -332.0, z: -963.5 },
  { name: "광통교", x: -272.0, z: -959.5 },
  { name: "광교", x: -222.0, z: -957.5 },
  { name: "장통교", x: -162.0, z: -956.0 },
  { name: "세운교", x: -98.9, z: -955.0 },
  { name: "오간수교", x: 138.0, z: -955.0 },
];

export class SeoulWaterwayRibbon {
  constructor(scene, terrainEngine, nightGlowMats = []) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.nightGlowMats = nightGlowMats;
    this.group = new THREE.Group();
    this.group.name = "Seoul_Waterways_And_Lakes";
    this.group.userData.isDynamic = true;
    this.scene.add(this.group);

    this._time = 0;
    this._uniforms = {
      uTime: { value: 0 },
      uNight: { value: 0 },
    };
    this._swanBoats = [];
    this._waterfallMat = null;

    this._buildCheonggyecheon();
    this._buildSeokchonLakePromenade();
    this._buildMirrorPonds();
  }

  _gy(x, z) {
    const wl = this.terrain?.waterLevel ?? -0.8;
    if (!this.terrain) return 0;
    return Math.max(wl + 0.14, this.terrain.getHeightAt(x, z));
  }

  _buildCheonggyecheon() {
    const waterMat = new THREE.ShaderMaterial({
      name: "CheonggyecheonFlowMat",
      uniforms: this._uniforms,
      vertexShader: STREAM_WATER_SHADER.vertexShader,
      fragmentShader: STREAM_WATER_SHADER.fragmentShader,
      transparent: true,
    });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x78716c, roughness: 0.86, metalness: 0.06 });
    const bridgeDeckMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.72, metalness: 0.14 });
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.75,
      roughness: 0.25,
    });
    this.nightGlowMats.push(ledMat);

    // Continuous stream water ribbon + twin stone embankments
    const halfW = 2.2;
    const wPos = [], wUv = [], wIdx = [];
    const wallGeos = [];
    let distAcc = 0;

    for (let i = 0; i < CHEONGGYE_POINTS.length; i++) {
      const [x, z] = CHEONGGYE_POINTS[i];
      const y = this._gy(x, z) + 0.11;
      const prev = CHEONGGYE_POINTS[Math.max(0, i - 1)];
      const next = CHEONGGYE_POINTS[Math.min(CHEONGGYE_POINTS.length - 1, i + 1)];
      const tx = next[0] - prev[0];
      const tz = next[1] - prev[1];
      const tl = Math.hypot(tx, tz) || 1;
      const nx = -tz / tl;
      const nz = tx / tl;

      if (i > 0) {
        distAcc += Math.hypot(x - CHEONGGYE_POINTS[i - 1][0], z - CHEONGGYE_POINTS[i - 1][1]);
      }
      wPos.push(x - nx * halfW, y, z - nz * halfW);
      wPos.push(x + nx * halfW, y, z + nz * halfW);
      wUv.push(0, distAcc * 0.04, 1, distAcc * 0.04);

      if (i < CHEONGGYE_POINTS.length - 1) {
        const b = i * 2;
        wIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);

        const [x2, z2] = CHEONGGYE_POINTS[i + 1];
        const segLen = Math.hypot(x2 - x, z2 - z);
        const mx = (x + x2) * 0.5;
        const mz = (z + z2) * 0.5;
        const yaw = Math.atan2(x2 - x, z2 - z);
        for (const side of [-1, 1]) {
          const g = new THREE.BoxGeometry(0.9, 0.55, segLen + 0.4);
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(mx + nx * (halfW + 0.45) * side, y + 0.18, mz + nz * (halfW + 0.45) * side),
            new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
            new THREE.Vector3(1, 1, 1)
          );
          g.applyMatrix4(m);
          wallGeos.push(g);
        }
      }
    }

    const wGeo = new THREE.BufferGeometry();
    wGeo.setAttribute("position", new THREE.Float32BufferAttribute(wPos, 3));
    wGeo.setAttribute("uv", new THREE.Float32BufferAttribute(wUv, 2));
    wGeo.setIndex(wIdx);
    wGeo.computeVertexNormals();
    const waterMesh = new THREE.Mesh(wGeo, waterMat);
    waterMesh.receiveShadow = true;
    waterMesh.name = "Cheonggyecheon_Water";
    this.group.add(waterMesh);

    if (wallGeos.length) {
      const mergedWalls = mergeGeometries(wallGeos, false);
      wallGeos.forEach((g) => g.dispose());
      if (mergedWalls) {
        const wallMesh = new THREE.Mesh(mergedWalls, stoneMat);
        wallMesh.receiveShadow = true;
        this.group.add(wallMesh);
      }
    }

    // 2-tier Cheonggye Plaza Waterfall (Candle Fountain at head -352, -965)
    const wfY = this._gy(-352, -965);
    const wfGroup = new THREE.Group();
    wfGroup.position.set(-352.0, wfY, -965.0);
    const step1 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.8, 5.2), stoneMat);
    step1.position.set(-1.2, 0.9, 0);
    const step2 = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.95, 5.0), stoneMat);
    step2.position.set(0.2, 0.47, 0);
    const cascade = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 2.2), waterMat);
    cascade.rotation.y = Math.PI * 0.5;
    cascade.position.set(-0.42, 1.0, 0);
    const wfLight = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 4.8), ledMat);
    wfLight.position.set(-0.4, 1.82, 0);
    wfGroup.add(step1, step2, cascade, wfLight);
    this.group.add(wfGroup);

    // 6 Historic Pedestrian Bridges across Cheonggyecheon
    const brGeos = [];
    for (const br of CHEONGGYE_BRIDGES) {
      const by = this._gy(br.x, br.z);
      const deck = new THREE.BoxGeometry(3.4, 0.42, 6.2);
      deck.translate(br.x, by + 0.72, br.z);
      const railL = new THREE.BoxGeometry(0.22, 0.58, 6.2);
      railL.translate(br.x - 1.58, by + 1.15, br.z);
      const railR = new THREE.BoxGeometry(0.22, 0.58, 6.2);
      railR.translate(br.x + 1.58, by + 1.15, br.z);
      brGeos.push(deck, railL, railR);
    }
    const mergedBr = mergeGeometries(brGeos, false);
    brGeos.forEach((g) => g.dispose());
    if (mergedBr) {
      const brMesh = new THREE.Mesh(mergedBr, bridgeDeckMat);
      brMesh.castShadow = true;
      brMesh.receiveShadow = true;
      this.group.add(brMesh);
    }
  }

  _buildSeokchonLakePromenade() {
    const waterY = this.terrain?.waterLevel ?? -0.8;
    const deckMat = new THREE.MeshStandardMaterial({ color: 0x9c6b43, roughness: 0.85, metalness: 0.04 });
    const cherryTrunkMat = new THREE.MeshStandardMaterial({ color: 0x4b3629, roughness: 0.9 });
    const cherryBlossomMat = new THREE.MeshStandardMaterial({ color: 0xf9a8d4, roughness: 0.72, metalness: 0.02 });
    const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55, metalness: 0.25 });

    // Seokchon Lake boardwalk ellipse hugging the carved blue lake shoreline
    const cx = 1806;
    const cz = 378;
    const rx = 52;
    const rz = 28;
    const segs = 44;
    const deckGeos = [];
    const treePositions = [];

    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * rx;
      const z0 = cz + Math.sin(a0) * rz;
      const x1 = cx + Math.cos(a1) * rx;
      const z1 = cz + Math.sin(a1) * rz;
      const mx = (x0 + x1) * 0.5;
      const mz = (z0 + z1) * 0.5;
      const len = Math.hypot(x1 - x0, z1 - z0);
      const yaw = Math.atan2(x1 - x0, z1 - z0);
      const y = Math.max(waterY + 0.34, this._gy(mx, mz) + 0.08);
      const plank = new THREE.BoxGeometry(2.6, 0.22, len + 0.35);
      plank.applyMatrix4(
        new THREE.Matrix4().compose(
          new THREE.Vector3(mx, y, mz),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
          new THREE.Vector3(1, 1, 1)
        )
      );
      deckGeos.push(plank);
      if (i % 2 === 0) {
        treePositions.push([cx + Math.cos(a0) * (rx + 3.4), y, cz + Math.sin(a0) * (rz + 3.4)]);
      }
    }

    const mergedDeck = mergeGeometries(deckGeos, false);
    deckGeos.forEach((g) => g.dispose());
    if (mergedDeck) {
      const deckMesh = new THREE.Mesh(mergedDeck, deckMat);
      deckMesh.receiveShadow = true;
      this.group.add(deckMesh);
    }

    // Cherry Blossom Trees Ring (2 InstancedMesh draw calls!)
    if (treePositions.length) {
      const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 7), cherryTrunkMat, treePositions.length);
      const crownInst = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.75, 1), cherryBlossomMat, treePositions.length);
      const dummy = new THREE.Object3D();
      treePositions.forEach(([tx, ty, tz], idx) => {
        const sc = 0.85 + ((idx * 37) % 35) * 0.01;
        dummy.position.set(tx, ty + 1.2 * sc, tz);
        dummy.rotation.set(0, idx * 0.8, 0);
        dummy.scale.set(sc, sc, sc);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);
        dummy.position.set(tx, ty + 2.8 * sc, tz);
        dummy.scale.set(sc * 1.15, sc * 0.85, sc * 1.15);
        dummy.updateMatrix();
        crownInst.setMatrixAt(idx, dummy.matrix);
      });
      trunkInst.instanceMatrix.needsUpdate = true;
      crownInst.instanceMatrix.needsUpdate = true;
      this.group.add(trunkInst, crownInst);
    }

    // Jamsil Lake Arch Bridge dividing East & West Lakes along Songpa-daero axis
    const jArch = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.55, 10, 24, Math.PI), bridgeMat);
    jArch.position.set(1812, waterY + 0.5, 372);
    jArch.rotation.y = Math.PI * 0.5;
    this.group.add(jArch);

    // 4 Animated Swan Boats cruising Seokchon West Lake
    const swanMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.1 });
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.45 });
    for (let i = 0; i < 4; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 2.0), swanMat);
      hull.position.y = 0.22;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.05, 8), swanMat);
      neck.position.set(0, 0.82, 0.72);
      neck.rotation.x = 0.22;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), swanMat);
      head.position.set(0, 1.32, 0.88);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 6), beakMat);
      beak.rotation.x = Math.PI * 0.5;
      beak.position.set(0, 1.3, 1.1);
      boat.add(hull, neck, head, beak);
      this.group.add(boat);
      this._swanBoats.push({
        mesh: boat,
        cx: 1776,
        cz: 374,
        rx: 18 + i * 3.5,
        rz: 12 + i * 2.0,
        phase: (i / 4) * Math.PI * 2,
        speed: 0.16 + i * 0.025,
      });
    }
  }

  _buildMirrorPonds() {
    const mirrorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f4c6e,
      roughness: 0.05,
      metalness: 0.32,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.9,
    });
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.82 });

    // 1. 서울숲 거울연못 (660.4, -408.5)
    const sfY = this._gy(660.4, -408.5);
    const sfCurb = new THREE.Mesh(new THREE.BoxGeometry(26, 0.26, 18), curbMat);
    sfCurb.position.set(660.4, sfY + 0.13, -408.5);
    const sfWater = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.28, 16.2), mirrorMat);
    sfWater.position.set(660.4, sfY + 0.15, -408.5);
    this.group.add(sfCurb, sfWater);

    // 2. 국립중앙박물관 거울못 & 청자정 (-347.8, 66.0)
    const nmY = this._gy(-347.8, 66.0);
    const nmCurb = new THREE.Mesh(new THREE.BoxGeometry(28, 0.28, 16), curbMat);
    nmCurb.position.set(-347.8, nmY + 0.14, 66.0);
    const nmWater = new THREE.Mesh(new THREE.BoxGeometry(26.2, 0.3, 14.2), mirrorMat);
    nmWater.position.set(-347.8, nmY + 0.16, 66.0);
    // 청자정 (Celadon-roof traditional pavilion on mirror pond)
    const celadonRoof = new THREE.Mesh(
      new THREE.ConeGeometry(2.8, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x2a9d8f, roughness: 0.35, metalness: 0.25 })
    );
    celadonRoof.position.set(-347.8, nmY + 3.2, 66.0);
    const pavDeck = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.4, 0.6, 6), curbMat);
    pavDeck.position.set(-347.8, nmY + 0.5, 66.0);
    const pavCore = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 1.8, 6),
      new THREE.MeshStandardMaterial({ color: 0x8b3a2b, roughness: 0.72 })
    );
    pavCore.position.set(-347.8, nmY + 1.65, 66.0);
    this.group.add(nmCurb, nmWater, pavDeck, pavCore, celadonRoof);
  }

  getStats() {
    return {
      cheonggyeBridges: CHEONGGYE_BRIDGES.length,
      swanBoats: this._swanBoats.length,
      mirrorPonds: 2,
    };
  }

  update(dt, isNight = false) {
    const step = Math.min(Math.max(0, Number(dt) || 0), 0.05);
    this._time += step;
    this._uniforms.uTime.value = this._time;
    this._uniforms.uNight.value = isNight ? 1.0 : 0.0;

    const waterY = this.terrain?.waterLevel ?? -0.8;
    for (const s of this._swanBoats) {
      const a = this._time * s.speed + s.phase;
      const x = s.cx + Math.cos(a) * s.rx;
      const z = s.cz + Math.sin(a) * s.rz;
      const dx = -Math.sin(a) * s.rx;
      const dz = Math.cos(a) * s.rz;
      s.mesh.position.set(x, waterY + 0.14 + Math.sin(this._time * 2.2 + s.phase) * 0.05, z);
      s.mesh.rotation.y = Math.atan2(dx, dz);
    }
  }

  dispose() {
    safeDisposeObjectTree(this.group);
    this.scene.remove(this.group);
  }
}
