import * as THREE from "three";

/**
 * 위클리 서울 3D — Post-FX 셰이더 패스
 * 1) VolumetricGodRayPass: 태양/달 스크린스페이스 방사형 빛내림(God-ray) 산란
 * 2) MotionBlurPass + MotionBlurController: 카메라 회전·이동 투영 + 고속/니트로 라디얼 블러
 *    (중심 차량 보호 마스크, 총 블러 길이 <= 0.032, 텔레포트 컷 가드, prefers-reduced-motion 존중)
 */

export function createVolumetricGodRayShader() {
  return {
    name: "SeoulVolumetricGodRayShader",
    uniforms: {
      tDiffuse: { value: null },
      uLightScreenPos: { value: new THREE.Vector2(0.5, 0.72) },
      uIntensity: { value: 0.0 },
      uDecay: { value: 0.92 },
      uDensity: { value: 0.68 },
      uWeight: { value: 0.042 },
      uLightColor: { value: new THREE.Color(0xfff1cc) },
      uSamples: { value: 20.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform vec2 uLightScreenPos;
      uniform float uIntensity;
      uniform float uDecay;
      uniform float uDensity;
      uniform float uWeight;
      uniform vec3 uLightColor;
      uniform float uSamples;
      varying vec2 vUv;

      void main() {
        vec4 baseTex = texture2D(tDiffuse, vUv);
        if (uIntensity < 0.002) {
          gl_FragColor = baseTex;
          return;
        }

        vec2 texCoord = vUv;
        vec2 delta = (texCoord - uLightScreenPos) * (uDensity / max(uSamples, 1.0));
        // 화면 밖 과도한 샘플 점프를 억제
        float deltaLen = length(delta);
        if (deltaLen > 0.055) {
          delta *= (0.055 / deltaLen);
        }

        float illumDecay = 1.0;
        vec3 accum = vec3(0.0);
        for (int i = 0; i < 20; i++) {
          if (float(i) >= uSamples) break;
          texCoord -= delta;
          vec2 clampedUv = clamp(texCoord, vec2(0.001), vec2(0.999));
          vec3 s = texture2D(tDiffuse, clampedUv).rgb;
          float luma = dot(s, vec3(0.2126, 0.7152, 0.0722));
          float brightMask = smoothstep(0.62, 0.98, luma);
          accum += s * brightMask * illumDecay * uWeight;
          illumDecay *= uDecay;
        }

        vec3 outCol = baseTex.rgb + accum * uLightColor * uIntensity;
        gl_FragColor = vec4(outCol, baseTex.a);
      }
    `,
  };
}

export function createMotionBlurShader() {
  return {
    name: "SeoulHybridMotionBlurShader",
    uniforms: {
      tDiffuse: { value: null },
      uVelocity: { value: new THREE.Vector2(0.0, 0.0) },
      uRadialCenter: { value: new THREE.Vector2(0.5, 0.56) },
      uRadialStrength: { value: 0.0 },
      uStrength: { value: 0.0 },
      uTaps: { value: 8.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform vec2 uVelocity;
      uniform vec2 uRadialCenter;
      uniform float uRadialStrength;
      uniform float uStrength;
      uniform float uTaps;
      varying vec2 vUv;

      void main() {
        vec4 baseTex = texture2D(tDiffuse, vUv);
        if (uStrength < 0.0015) {
          gl_FragColor = baseTex;
          return;
        }

        vec2 toEdge = vUv - uRadialCenter;
        float distFromCenter = length(toEdge);
        // 전체 블러 벡터(카메라 속도 + 방사형)에 중심 차량 보호 마스크 적용
        float radialMask = smoothstep(0.14, 0.72, distFromCenter);
        float centerProtect = mix(0.28, 1.0, radialMask);
        vec2 blurVec = (uVelocity * centerProtect + toEdge * radialMask * uRadialStrength) * uStrength;

        float mag = length(blurVec);
        if (mag < 0.0004) {
          gl_FragColor = baseTex;
          return;
        }
        // 편도 0.016 제한 -> 양방향 총 블러 폭 <= 0.032 엄수
        if (mag > 0.016) {
          blurVec *= (0.016 / mag);
        }

        vec3 accum = baseTex.rgb;
        float weightSum = 1.0;
        float halfTaps = max(1.0, floor(uTaps * 0.5));
        for (int i = 1; i <= 4; i++) {
          float fi = float(i);
          if (fi > halfTaps) break;
          float t = fi / halfTaps;
          float w = 1.0 - t * 0.55;
          vec2 off = blurVec * t;
          accum += texture2D(tDiffuse, clamp(vUv + off, vec2(0.001), vec2(0.999))).rgb * w;
          accum += texture2D(tDiffuse, clamp(vUv - off, vec2(0.001), vec2(0.999))).rgb * w;
          weightSum += w * 2.0;
        }

        gl_FragColor = vec4(accum / weightSum, baseTex.a);
      }
    `,
  };
}

/**
 * 프레임 간 카메라 이동/회전 속도 투영 + 고속/니트로 라디얼 블러 제어기 (Zero-GC).
 */
export class MotionBlurController {
  constructor() {
    this._prevPos = new THREE.Vector3();
    this._prevQuat = new THREE.Quaternion();
    this._currRight = new THREE.Vector3();
    this._currUp = new THREE.Vector3();
    this._currFwd = new THREE.Vector3();
    this._prevFwd = new THREE.Vector3();
    this._deltaPos = new THREE.Vector3();
    this._deltaFwd = new THREE.Vector3();
    this._initialized = false;
    this._lastMode = "";
    this._velX = 0;
    this._velY = 0;
    this._radial = 0;
    this._reducedMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  }

  reset() {
    this._initialized = false;
    this._velX = 0;
    this._velY = 0;
    this._radial = 0;
  }

  update(pass, camera, dt, {
    enabled = true,
    preset = "high",
    mode = "car_chase",
    kmh = 0,
    boosting = false,
    driftBoost = false,
  } = {}) {
    if (!pass?.uniforms || !camera) return;
    const u = pass.uniforms;

    if (!enabled || this._reducedMotion) {
      u.uStrength.value = 0.0;
      u.uRadialStrength.value = 0.0;
      u.uVelocity.value.set(0, 0);
      this._initialized = false;
      return false;
    }

    u.uTaps.value = preset === "high" ? 8.0 : 5.0;

    if (!this._initialized || mode !== this._lastMode) {
      this._prevPos.copy(camera.position);
      this._prevQuat.copy(camera.quaternion);
      this._lastMode = mode;
      this._initialized = true;
      this._velX = 0;
      this._velY = 0;
      this._radial = 0;
      u.uStrength.value = 0.0;
      return false;
    }

    const moveDist = this._deltaPos.subVectors(camera.position, this._prevPos).length();
    const rotAngle = this._prevQuat.angleTo(camera.quaternion);

    // 텔레포트 / 시점 급전환 컷 가드
    if (moveDist > 12.0 || rotAngle > 0.6) {
      this._velX = 0;
      this._velY = 0;
      this._radial = 0;
      this._prevPos.copy(camera.position);
      this._prevQuat.copy(camera.quaternion);
      u.uStrength.value = 0.0;
      u.uVelocity.value.set(0, 0);
      return false;
    }

    this._currRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this._currUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this._currFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
    this._prevFwd.set(0, 0, -1).applyQuaternion(this._prevQuat);

    this._deltaFwd.subVectors(this._currFwd, this._prevFwd);
    const invDt = 1.0 / Math.max(dt, 0.008);
    // 카메라 회전 + 측면 이동을 스크린 공간 2D 속도로 투영
    const rawVx = (this._deltaFwd.dot(this._currRight) * 0.42 + this._deltaPos.dot(this._currRight) * 0.012) * Math.min(2.2, invDt * 0.02);
    const rawVy = (this._deltaFwd.dot(this._currUp) * 0.35 + this._deltaPos.dot(this._currUp) * 0.010) * Math.min(2.2, invDt * 0.02);

    const k = Math.min(1, dt * 10.0);
    this._velX += (THREE.MathUtils.clamp(rawVx, -0.022, 0.022) - this._velX) * k;
    this._velY += (THREE.MathUtils.clamp(rawVy, -0.018, 0.018) - this._velY) * k;

    // 고속 주행 / 니트로 / 드리프트 탈출 부스트 라디얼 블러 (드리프트 부스트 우선 보장)
    const speedFactor = kmh > 70 ? Math.min(1.0, (kmh - 70) / 110) : 0.0;
    const targetRadial = driftBoost ? 0.022 : boosting ? 0.024 : speedFactor * 0.015;
    this._radial += (targetRadial - this._radial) * Math.min(1, dt * 7.0);

    const baseStrength = preset === "high" ? 1.0 : 0.72;
    const activeAmt = Math.max(Math.hypot(this._velX, this._velY) * 18.0, this._radial * 24.0);
    u.uVelocity.value.set(this._velX, this._velY);
    u.uRadialStrength.value = this._radial;
    u.uStrength.value = THREE.MathUtils.clamp(activeAmt, 0.0, 1.0) * baseStrength;

    this._prevPos.copy(camera.position);
    this._prevQuat.copy(camera.quaternion);
    return u.uStrength.value >= 0.0015;
  }
}
