import * as THREE from "three";
import { sampleSeoulRiverCarve } from "./SeoulMapData.js";

/**
 * 위클리 서울 3D — 한강·석촌호수 실시간 평면 반사(Planar Reflections) 렌더러
 * - Three.js Reflector의 거울 가상 카메라 + Oblique Near-Plane Clipping 투영 행렬 기반
 * - HalfFloatType RT(samples:0): High 0.5x(max 960×540) 매프레임 / Balanced 0.35x(max 640×360) 2프레임 주기 / Low 비활성
 * - 반사 패스 중 그림자 비활성화 + 제외 오브젝트(파티클·볼류메트릭 콘·원거리 안개 등) 일시 숨김 후 try/finally 원복
 * - 이중 물결 노멀 왜곡 + 물리 Schlick Fresnel + 반사 RGB 소프트 클램프(<=2.8) + 지수 안개(FogExp2)
 */

const _reflPlane = new THREE.Plane();
const _reflNormal = new THREE.Vector3();
const _reflWorldPos = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _lookAtPos = new THREE.Vector3();
const _clipPlane = new THREE.Vector4();
const _view = new THREE.Vector3();
const _target = new THREE.Vector3();
const _q = new THREE.Vector4();

const WATER_REFLECTION_SHADER = {
  name: "HanRiverPlanarWaterShader",
  uniforms: {
    tReflection: { value: null },
    tNormalMap: { value: null },
    uTextureMatrix: { value: new THREE.Matrix4() },
    uTime: { value: 0.0 },
    uReflectionTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
    uCaptureReady: { value: 0 },
    uWaterColor: { value: new THREE.Color(0x164460) },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, 0.52).normalize() },
    uSunColor: { value: new THREE.Color(0xfff4d8) },
    uFogColor: { value: new THREE.Color(0xc8dcf0) },
    uFogDensity: { value: 0.00034 },
    uNightFactor: { value: 0.0 },
    uRainWetness: { value: 0.0 },
    uReflectStrength: { value: 0.92 },
    uDistortStrength: { value: 0.032 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 uTextureMatrix;
    varying vec4 vReflUv;
    varying vec3 vWorldPos;

    void main() {
      vec4 worldPos = modelMatrix * vec4(position, 1.0);
      vWorldPos = worldPos.xyz;
      vReflUv = uTextureMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * viewMatrix * worldPos;
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;

    uniform sampler2D tReflection;
    uniform sampler2D tNormalMap;
    uniform float uTime;
    uniform vec2 uReflectionTexel;
    uniform float uCaptureReady;
    uniform vec3 uWaterColor;
    uniform vec3 uSunDir;
    uniform vec3 uSunColor;
    uniform vec3 uFogColor;
    uniform float uFogDensity;
    uniform float uNightFactor;
    uniform float uRainWetness;
    uniform float uReflectStrength;
    uniform float uDistortStrength;

    varying vec4 vReflUv;
    varying vec3 vWorldPos;

    void main() {
      vec3 toCam = cameraPosition - vWorldPos;
      float camDist = length(toCam);
      vec3 V = toCam / max(camDist, 0.0001);

      // 2옥타브 반대 방향 물결 노멀 샘플링 (이음새 없는 실시간 수면 파문)
      vec2 flow = vec2(vWorldPos.x + vWorldPos.z * 0.44, vWorldPos.z - vWorldPos.x * 0.18);
      vec2 uv1 = flow * vec2(0.018, 0.054) + vec2(uTime * 0.014, uTime * 0.017);
      vec2 uv2 = flow * vec2(0.056, 0.126) + vec2(-uTime * 0.026, uTime * 0.023);
      vec3 n1 = texture2D(tNormalMap, uv1).rgb * 2.0 - 1.0;
      vec3 n2 = texture2D(tNormalMap, uv2).rgb * 2.0 - 1.0;
      float waveAmp = mix(0.28, 0.46, uRainWetness);
      vec3 N = normalize(vec3((n1.x + n2.x * 0.65) * waveAmp, 1.0, (n1.y + n2.y * 0.65) * waveAmp));

      // 투영 평면 반사 UV 왜곡(거리 감쇠 + 경계 클램핑으로 가장자리 찢어짐 차단)
      float distFade = 1.0 - smoothstep(140.0, 920.0, camDist);
      float distort = uDistortStrength * (0.45 + 0.55 * distFade) * (1.0 + uRainWetness * 0.35);
      vec2 baseUv = vReflUv.xy / max(vReflUv.w, 0.0001);
      vec2 projUv = clamp(baseUv + N.xz * distort, vec2(0.002), vec2(0.998));

      // Filter along the ripple, limit distortion at the edge of the mirror frustum.
      vec2 footprint = uReflectionTexel * (0.48 + uRainWetness * 1.4 + (1.0 - distFade) * 0.68);
      vec2 spread = footprint * vec2(0.74 + abs(N.x), 0.52 + abs(N.z) * 2.1);
      vec3 refl = texture2D(tReflection, projUv).rgb * 0.58;
      refl += texture2D(tReflection, projUv + spread).rgb * 0.21;
      refl += texture2D(tReflection, projUv - spread).rgb * 0.21;
      vec2 inset = min(baseUv, vec2(1.0) - baseUv);
      float coverage = smoothstep(0.0, 0.038, min(inset.x, inset.y)) * uCaptureReady;
      // NaN 및 초고휘도 야간 블룸 폭발 차단
      refl = max(refl, vec3(0.0));
      float peak = max(refl.r, max(refl.g, refl.b));
      refl *= min(1.0, (2.15 + 0.85 * (1.0 - exp(-peak * 0.45))) / max(0.001, peak));

      // 물리 Schlick Fresnel (F0 = 0.025)
      float ndotv = clamp(dot(N, V), 0.0, 1.0);
      float fresnel = 0.025 + 0.975 * pow(max(0.001, 1.0 - ndotv), 4.2);
      float reflWeight = clamp(fresnel * uReflectStrength + mix(0.065, 0.16, uNightFactor), 0.0, 0.90) * coverage;

      vec3 deepCol = uWaterColor * mix(0.92, 1.18, clamp(ndotv, 0.0, 1.0));
      vec3 waterCol = mix(deepCol, refl, reflWeight);

      // 태양/달 Blinn-Phong 수면 반짝임
      vec3 L = normalize(uSunDir);
      vec3 H = normalize(L + V);
      float specPow = mix(96.0, 44.0, uRainWetness);
      float spec = pow(max(0.001, dot(N, H)), specPow) * mix(0.68, 0.115, uNightFactor) * (1.0 - uRainWetness * 0.45);
      waterCol += uSunColor * spec * (0.35 + 0.65 * fresnel);

      // scene.fog(FogExp2) 지수 안개 일관 적용
      float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
      waterCol = mix(waterCol, uFogColor, clamp(fogFactor, 0.0, 1.0));

      gl_FragColor = vec4(waterCol, 0.97);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export class PlanarWaterReflector extends THREE.Mesh {
  constructor(size, waterLevel, normalMap, options = {}) {
    // PlaneGeometry는 로컬 +Z가 법선이므로 rotation.x = -PI/2로 월드 +Y(수면) 정렬
    const geo = new THREE.PlaneGeometry(size, size, 1, 1);
    const mat = new THREE.ShaderMaterial({
      name: WATER_REFLECTION_SHADER.name,
      uniforms: THREE.UniformsUtils.clone(WATER_REFLECTION_SHADER.uniforms),
      vertexShader: WATER_REFLECTION_SHADER.vertexShader,
      fragmentShader: WATER_REFLECTION_SHADER.fragmentShader,
      transparent: true,
      depthWrite: true,
    });
    super(geo, mat);

    this.name = "HanRiverPlanarReflector";
    this.rotation.x = -Math.PI * 0.5;
    this.position.y = waterLevel;
    this.waterLevel = waterLevel;
    this.renderOrder = 0;

    this._enabled = true;
    this._preset = options.preset || "high";
    this._frameIdx = 0;
    this._needsRefresh = true;
    this._lastCamPos = new THREE.Vector3(NaN, NaN, NaN);
    this._lastCamRotation = new THREE.Quaternion();
    this._lastCaptureFov = 0;
    this._captures = 0;
    this._lookKey = "";
    this._isRenderingReflection = false;
    this._excludeObjects = [];
    this._savedVis = [];
    this._textureMatrix = new THREE.Matrix4();
    this._virtualCamera = new THREE.PerspectiveCamera();
    this._clipBias = options.clipBias ?? 0.003;
    this._viewportW = 1280;
    this._viewportH = 720;

    this._tintDay = new THREE.Color(0x164c69);
    this._tintSunset = new THREE.Color(0x283a50);
    this._tintNight = new THREE.Color(0x0d213d);
    this._tintRain = new THREE.Color(0x1e3346);
    this._sunColorTmp = new THREE.Color(0xfff4d8);

    this._rt = this._createRT(640, 360);
    this.material.uniforms.tReflection.value = this._rt.texture;
    this.material.uniforms.tNormalMap.value = normalMap;
    this.material.uniforms.uTextureMatrix.value = this._textureMatrix;

    this.onBeforeRender = (renderer, scene, camera) => this._captureReflection(renderer, scene, camera);
  }

  _computeTargetDims(w, h) {
    const isReduced = this._preset === "balanced" || this._preset === "low";
    const scale = isReduced ? 0.32 : 0.42;
    const maxW = isReduced ? 512 : 768;
    const maxH = isReduced ? 288 : 432;
    const rw = Math.max(256, Math.min(maxW, Math.round(Math.max(1, w) * scale)));
    const rh = Math.max(144, Math.min(maxH, Math.round(Math.max(1, h) * scale)));
    return { rw, rh };
  }

  _createRT(rw, rh) {
    const rt = new THREE.WebGLRenderTarget(rw, rh, {
      type: THREE.HalfFloatType,
      samples: 0,
      depthBuffer: true,
      stencilBuffer: false,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    rt.texture.generateMipmaps = false;
    rt.texture.wrapS = THREE.ClampToEdgeWrapping;
    rt.texture.wrapT = THREE.ClampToEdgeWrapping;
    return rt;
  }

  _isWaterPotentiallyVisible(camera) {
    // High-altitude flight / drone views can see Han River from anywhere
    if (camera.position.y >= 65) return true;
    const cx = camera.position.x;
    const cz = camera.position.z;
    // Near Seokchon Lake (x≈1806, z≈378) or directly near carved Han River / Saetgang
    if (Math.hypot(cx - 1806, cz - 378) < 420) return true;
    if (sampleSeoulRiverCarve(cx, cz) < -0.02) return true;
    // Sample 3 forward-frustum probes (180m, 360m, 540m) along camera look direction
    _rotMat.extractRotation(camera.matrixWorld);
    _lookAtPos.set(0, 0, -1).applyMatrix4(_rotMat);
    const fx = _lookAtPos.x;
    const fz = _lookAtPos.z;
    for (let d = 180; d <= 540; d += 180) {
      const px = cx + fx * d;
      const pz = cz + fz * d;
      if (sampleSeoulRiverCarve(px, pz) < -0.02) return true;
      if (Math.hypot(px - 1806, pz - 378) < 280) return true;
    }
    return false;
  }

  _captureReflection(renderer, scene, camera) {
    if (!this._enabled || this._isRenderingReflection) return;
    if (!this._rt || !camera?.isPerspectiveCamera) return;
    if (camera.position.y <= this.waterLevel + 0.08) return;

    // Skip full second-pass reflection render when camera is deep inland (Gangnam/Jongno/Nowon) with no water in view!
    if (!this._needsRefresh && !this._isWaterPotentiallyVisible(camera)) return;

    const moved = !Number.isFinite(this._lastCamPos.x) || camera.position.distanceToSquared(this._lastCamPos) > 36;
    const turned = 1 - Math.abs(camera.quaternion.dot(this._lastCamRotation)) > 0.00034;
    const fovChanged = Math.abs(camera.fov - this._lastCaptureFov) > 1.7;
    if (moved && Number.isFinite(this._lastCamPos.x) && camera.position.distanceToSquared(this._lastCamPos) > 144.0) {
      this._needsRefresh = true;
    }
    this._frameIdx++;
    const step = this._preset === "balanced" || this._preset === "low" ? 3 : 2;
    if (!this._needsRefresh && !moved && !turned && !fovChanged && this._frameIdx % step !== 0) return;

    _reflWorldPos.setFromMatrixPosition(this.matrixWorld);
    _camWorldPos.setFromMatrixPosition(camera.matrixWorld);
    _rotMat.extractRotation(this.matrixWorld);
    _reflNormal.set(0, 0, 1).applyMatrix4(_rotMat);

    _view.subVectors(_reflWorldPos, _camWorldPos);
    if (_view.dot(_reflNormal) > 0) return;

    _view.reflect(_reflNormal).negate().add(_reflWorldPos);

    _rotMat.extractRotation(camera.matrixWorld);
    _lookAtPos.set(0, 0, -1).applyMatrix4(_rotMat).add(_camWorldPos);
    _target.subVectors(_reflWorldPos, _lookAtPos).reflect(_reflNormal).negate().add(_reflWorldPos);

    const vc = this._virtualCamera;
    vc.position.copy(_view);
    vc.up.set(0, 1, 0).applyMatrix4(_rotMat).reflect(_reflNormal);
    vc.lookAt(_target);
    vc.fov = camera.fov;
    vc.aspect = camera.aspect;
    vc.zoom = camera.zoom;
    vc.near = camera.near;
    vc.far = Math.min(camera.far, this._preset === "high" ? 1150 : 950);
    vc.updateMatrixWorld();
    vc.updateProjectionMatrix();

    // 투영 텍스처 행렬 갱신 (oblique clip 적용 전 정상 원근 투영 행렬 사용)
    this._textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    );
    this._textureMatrix.multiply(vc.projectionMatrix);
    this._textureMatrix.multiply(vc.matrixWorldInverse);
    this._textureMatrix.multiply(this.matrixWorld);

    // Oblique Near-Plane Clipping (수면 아래 지형/교각 잘라내기)
    _reflPlane.setFromNormalAndCoplanarPoint(_reflNormal, _reflWorldPos);
    _reflPlane.applyMatrix4(vc.matrixWorldInverse);
    _clipPlane.set(_reflPlane.normal.x, _reflPlane.normal.y, _reflPlane.normal.z, _reflPlane.constant);
    const pm = vc.projectionMatrix;
    _q.x = (Math.sign(_clipPlane.x) + pm.elements[8]) / pm.elements[0];
    _q.y = (Math.sign(_clipPlane.y) + pm.elements[9]) / pm.elements[5];
    _q.z = -1.0;
    _q.w = (1.0 + pm.elements[10]) / pm.elements[14];
    const dotVal = _clipPlane.dot(_q);
    if (Math.abs(dotVal) > 1e-6) {
      _clipPlane.multiplyScalar(2.0 / dotVal);
      pm.elements[2] = _clipPlane.x;
      pm.elements[6] = _clipPlane.y;
      pm.elements[10] = _clipPlane.z + 1.0 - this._clipBias;
      pm.elements[14] = _clipPlane.w;
    }

    const prevRT = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    const prevShadowEnabled = renderer.shadowMap.enabled;
    const prevShadowAuto = renderer.shadowMap.autoUpdate;

    // 재귀 진입 및 상태 오염을 try/finally로 완벽 방어
    this._isRenderingReflection = true;
    this.visible = false;
    this._savedVis.length = 0;
    for (let i = 0; i < this._excludeObjects.length; i++) {
      const obj = this._excludeObjects[i];
      if (!obj) continue;
      this._savedVis.push(obj.visible);
      obj.visible = false;
    }

    try {
      renderer.xr.enabled = false;
      renderer.shadowMap.enabled = false;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(this._rt);
      renderer.state.buffers.depth.setMask(true);
      renderer.clear(true, true, false);
      renderer.render(scene, vc);
      this._lastCamPos.copy(camera.position);
      this._lastCamRotation.copy(camera.quaternion);
      this._lastCaptureFov = camera.fov;
      this._captures++;
      this.material.uniforms.uCaptureReady.value = 1;
      this._needsRefresh = false;
    } finally {
      for (let i = 0; i < this._excludeObjects.length; i++) {
        const obj = this._excludeObjects[i];
        if (obj) obj.visible = this._savedVis[i];
      }
      renderer.xr.enabled = prevXr;
      renderer.shadowMap.enabled = prevShadowEnabled;
      renderer.shadowMap.autoUpdate = prevShadowAuto;
      renderer.setRenderTarget(prevRT);
      if (camera.viewport !== undefined) renderer.state.viewport(camera.viewport);
      this.visible = true;
      this._isRenderingReflection = false;
    }
  }

  setReflectionExclusions(objects = []) {
    this._excludeObjects = Array.isArray(objects) ? objects.filter(Boolean) : [];
  }

  setEnabled(enabled) {
    const next = Boolean(enabled);
    if (next && !this._enabled) {
      this._needsRefresh = true;
      this.material.uniforms.uCaptureReady.value = 0;
    }
    this._enabled = next;
    this.visible = this._enabled;
  }

  isActive() {
    return Boolean(this._enabled && this.visible);
  }

  setQuality(preset) {
    this._preset = preset === "balanced" || preset === "low" ? preset : "high";
    this._needsRefresh = true;
    this.visible = this._enabled;
    this.setSize(this._viewportW, this._viewportH);
  }

  setSize(w, h) {
    this._viewportW = Math.max(1, Number(w) || 1280);
    this._viewportH = Math.max(1, Number(h) || 720);
    if (!this._rt) return;
    const { rw, rh } = this._computeTargetDims(this._viewportW, this._viewportH);
    if (this._rt.width !== rw || this._rt.height !== rh) {
      this._rt.setSize(rw, rh);
      this.material.uniforms.uReflectionTexel.value.set(1 / rw, 1 / rh);
      this.material.uniforms.uCaptureReady.value = 0;
      this._needsRefresh = true;
    }
  }

  update(dt, {
    timeKey = "day",
    isNight = false,
    isRaining = false,
    sunDir = null,
    fogColor = null,
    fogDensity = 0.00034,
    nightFactor = 0,
    rainWetness = 0,
  } = {}) {
    const u = this.material.uniforms;
    const lookKey = timeKey + (isRaining ? "-rain" : "");
    if (this._lookKey !== lookKey) {
      this._lookKey = lookKey;
      this._needsRefresh = true;
    }
    u.uTime.value = (u.uTime.value + Math.min(dt, 0.05)) % 1000.0;
    this.position.y = this.waterLevel + Math.sin(u.uTime.value * 1.15) * 0.025;

    const k = Math.min(1, dt * 3.0);
    const targetTint = timeKey === "night"
      ? this._tintNight
      : isRaining
        ? this._tintRain
        : timeKey === "sunset"
          ? this._tintSunset
          : this._tintDay;
    u.uWaterColor.value.lerp(targetTint, k);

    if (sunDir) {
      u.uSunDir.value.set(sunDir.x, Math.max(0.08, sunDir.y), sunDir.z).normalize();
    }
    this._sunColorTmp.setHex(
      timeKey === "night" ? 0xaed0ff : timeKey === "sunset" ? 0xffb37a : isRaining ? 0xcad8e8 : 0xfff4d8
    );
    u.uSunColor.value.lerp(this._sunColorTmp, k);

    if (fogColor) u.uFogColor.value.copy(fogColor);
    u.uFogDensity.value = fogDensity;
    u.uNightFactor.value = nightFactor;
    u.uRainWetness.value = rainWetness;
    u.uReflectStrength.value = isNight ? 0.96 : isRaining ? 0.72 : timeKey === "sunset" ? 0.90 : 0.84;
  }

  getStats() {
    return {
      active: this.isActive(),
      preset: this._preset,
      captures: this._captures,
      rtWidth: this._rt?.width || 0,
      rtHeight: this._rt?.height || 0,
    };
  }

  dispose() {
    this._rt?.dispose();
    this._rt = null;
    this.geometry?.dispose();
    this.material?.dispose();
  }
}
