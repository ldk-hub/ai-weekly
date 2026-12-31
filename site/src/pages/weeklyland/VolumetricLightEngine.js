import * as THREE from "three";

/**
 * 위클리 서울 3D — 통합 볼류메트릭 라이트 매니저
 * A) 1-draw-call GPU Instanced 가로등 볼류메트릭 콘 (Fresnel + 축방향/거리 감쇠)
 * B) 롯데월드타워·남산·63스퀘어·COEX 야간 회전형 스카이 서치라이트(8개 빔)
 * C) 차량 듀얼 헤드라이트용 Fresnel-softened 볼류메트릭 셰이더 머티리얼 팩토리
 */

const _dummy = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);

function createVolumetricConeMaterial({ colorHex = 0xffca6b, baseOpacity = 0.22, isSkyBeam = false } = {}) {
  return new THREE.ShaderMaterial({
    name: isSkyBeam ? "VolumetricSearchlightMat" : "VolumetricStreetlampConeMat",
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uIntensity: { value: baseOpacity },
      uTime: { value: 0.0 },
      uFadeFar: { value: isSkyBeam ? 1900.0 : 320.0 },
      uFadeNear: { value: isSkyBeam ? 1100.0 : 140.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vAxial;

      void main() {
        vAxial = 1.0 - uv.y;
        mat4 wm = modelMatrix;
        #ifdef USE_INSTANCING
          wm = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = wm * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(wm) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      uniform float uIntensity;
      uniform float uTime;
      uniform float uFadeNear;
      uniform float uFadeFar;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vAxial;

      void main() {
        vec3 toCam = cameraPosition - vWorldPos;
        float camDist = length(toCam);
        vec3 V = toCam / max(camDist, 0.0001);
        vec3 N = normalize(vWorldNormal);

        // 가장자리 칼선을 완전히 제거하는 Fresnel 소프트 실루엣 감쇠
        float edgeFade = pow(max(0.001, abs(dot(N, V))), 1.75);
        // 광원 직하→원거리 부드러운 축방향 감쇠 (smoothstep a < b 보장)
        float axialFade = smoothstep(0.0, 0.16, vAxial) * (1.0 - smoothstep(0.38, 1.0, vAxial));
        float distFade = 1.0 - smoothstep(uFadeNear, uFadeFar, camDist);
        float haze = sin(vWorldPos.y * 0.19 + vWorldPos.x * 0.093 + uTime * 0.74) * sin(vWorldPos.z * 0.21 - vWorldPos.y * 0.13 - uTime * 0.31);
        float dustShimmer = 0.94 + 0.11 * haze;

        // AdditiveBlending은 SRC_ALPHA를 자동 곱하므로 alpha 제곱(uColor * alpha)을 제거해 이중 감쇠를 방지한다.
        float alpha = clamp(edgeFade * axialFade * distFade * uIntensity * dustShimmer, 0.0, 0.55);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/**
 * SeoulVehicleEngine._headlightCones용 Fresnel 볼류메트릭 헤드라이트 머티리얼.
 */
export function createHeadlightVolumetricMaterial() {
  return new THREE.ShaderMaterial({
    name: "CarHeadlightVolumetricMat",
    uniforms: {
      uColor: { value: new THREE.Color(0xfff4d6) },
      uOpacity: { value: 0.24 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vAxial;

      void main() {
        vAxial = 1.0 - uv.y;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying float vAxial;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float edge = pow(max(0.001, abs(dot(N, V))), 1.55);
        float axial = smoothstep(0.0, 0.12, vAxial) * (1.0 - smoothstep(0.32, 1.0, vAxial));
        float distance = length(cameraPosition - vWorldPos);
        float air = exp(-distance * 0.012);
        float alpha = clamp(edge * axial * uOpacity * air, 0.0, 0.42);
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

export class VolumetricLightEngine {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = "SeoulVolumetricLights";
    this.scene.add(this.group);

    this._enabled = true;
    this._preset = "high";
    this._lampConesMesh = null;
    this._lampConesMat = null;
    this._lampCount = 0;

    this._searchlights = [];
    this._searchlightMat = null;
    this._searchlightGeo = null;
  }

  /**
   * 300+ 서울 가로등 아래 부드러운 볼류메트릭 콘을 1개 InstancedMesh 드로우콜로 생성한다.
   */
  buildStreetlampCones(lampPositions = []) {
    if (this._lampConesMesh) {
      this.group.remove(this._lampConesMesh);
      this._lampConesMesh.dispose?.();
      this._lampConesMesh.geometry?.dispose();
      this._lampConesMat?.dispose();
      this._lampConesMesh = null;
      this._lampConesMat = null;
    }
    if (!Array.isArray(lampPositions) || !lampPositions.length) {
      this._lampCount = 0;
      return 0;
    }

    const coneH = 5.4;
    const coneR = 2.65;
    const geo = new THREE.ConeGeometry(coneR, coneH, 14, 1, true);
    // 꼭지점을 y=0(전구 위치), 바닥을 y=-coneH(도로 방향)에 배치
    geo.translate(0, -coneH * 0.5, 0);

    const mat = createVolumetricConeMaterial({
      colorHex: 0xffc668,
      baseOpacity: 0.0,
      isSkyBeam: false,
    });
    const inst = new THREE.InstancedMesh(geo, mat, lampPositions.length);
    inst.name = "VolumetricStreetlampCones";
    inst.frustumCulled = false;

    for (let i = 0; i < lampPositions.length; i++) {
      const p = lampPositions[i];
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      inst.setMatrixAt(i, _dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.visible = false; // 낮에는 자동 비표시 (드로우콜 0)
    this.group.add(inst);
    this._lampConesMesh = inst;
    this._lampConesMat = mat;
    this._lampCount = lampPositions.length;
    return this._lampCount;
  }

  /**
   * 롯데월드타워·남산 N서울타워·63스퀘어·COEX 상공 야간 회전형 듀얼 스카이 서치라이트.
   */
  buildSkylineSearchlights(anchors = []) {
    for (const sl of this._searchlights) {
      this.group.remove(sl.pivot);
    }
    this._searchlights.length = 0;
    this._searchlightGeo?.dispose();
    this._searchlightMat?.dispose();

    if (!Array.isArray(anchors) || !anchors.length) return 0;

    const beamH = 148;
    const beamR = 13.5;
    const geo = new THREE.CylinderGeometry(beamR, 1.4, beamH, 16, 1, true);
    geo.translate(0, beamH * 0.5, 0);
    const mat = createVolumetricConeMaterial({
      colorHex: 0x99d9ff,
      baseOpacity: 0.0,
      isSkyBeam: true,
    });
    // 상단 하늘로 뻗는 방향과 uv.y 감쇠 일치화
    mat.fragmentShader = mat.fragmentShader.replace(
      "float axialFade = smoothstep(0.0, 0.16, vAxial) * (1.0 - smoothstep(0.38, 1.0, vAxial));",
      "float axialFade = smoothstep(0.0, 0.10, 1.0 - vAxial) * (1.0 - smoothstep(0.32, 1.0, 1.0 - vAxial));"
    );
    mat.needsUpdate = true;

    this._searchlightGeo = geo;
    this._searchlightMat = mat;

    anchors.forEach((a, idx) => {
      for (const pairSide of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(a.x, a.y, a.z);
        const beam = new THREE.Mesh(geo, mat);
        pivot.add(beam);
        pivot.visible = false;
        this.group.add(pivot);
        this._searchlights.push({
          pivot,
          phase: idx * 1.45 + (pairSide > 0 ? Math.PI * 0.5 : 0),
          side: pairSide,
          speed: 0.28 + (idx % 3) * 0.07,
        });
      }
    });
    return this._searchlights.length;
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
    this.group.visible = this._enabled;
  }

  update(dt, { nightFactor = 0, sunsetFactor = 0, rainWetness = 0, elapsed = 0, festival = 0 } = {}) {
    if (!this._enabled) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;
    const visFactor = Math.max(nightFactor, sunsetFactor * 0.55, rainWetness * nightFactor);
    const active = visFactor > 0.14;
    const presetScale = this._preset === "high" ? 1.0 : 0.72;

    if (this._lampConesMesh && this._lampConesMat) {
      this._lampConesMesh.visible = active;
      if (active) {
        this._lampConesMat.uniforms.uTime.value = elapsed % 1000.0;
        const rainBoost = 1.0 + rainWetness * 0.55;
        this._lampConesMat.uniforms.uIntensity.value = Math.min(0.32, (0.03 + visFactor * 0.14) * rainBoost * presetScale);
      }
    }

    if (this._searchlightMat && this._searchlights.length) {
      const showSky = nightFactor > 0.5 && festival > 0.01;
      this._searchlightMat.uniforms.uTime.value = elapsed % 1000.0;
      this._searchlightMat.uniforms.uIntensity.value = showSky
        ? (0.018 + rainWetness * 0.026) * festival * presetScale
        : 0.0;
      for (let i = 0; i < this._searchlights.length; i++) {
        const sl = this._searchlights[i];
        sl.pivot.visible = showSky;
        if (!showSky) continue;
        const ang = elapsed * sl.speed + sl.phase;
        sl.pivot.rotation.y = ang;
        sl.pivot.rotation.z = sl.side * (0.24 + 0.14 * Math.sin(elapsed * 0.52 + sl.phase));
      }
    }
  }

  getStats() {
    return {
      enabled: this._enabled,
      instancedLampCones: this._lampCount,
      searchlightBeams: this._searchlights.length,
      lampConesVisible: Boolean(this._lampConesMesh?.visible),
      searchlightsVisible: Boolean(this._searchlights[0]?.pivot?.visible),
    };
  }

  dispose() {
    if (this._lampConesMesh) {
      this._lampConesMesh.dispose?.();
      this._lampConesMesh.geometry?.dispose();
    }
    this._lampConesMat?.dispose();
    this._searchlightGeo?.dispose();
    this._searchlightMat?.dispose();
    this.scene.remove(this.group);
    void _up;
  }
}
