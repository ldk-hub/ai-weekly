import * as THREE from "three";

/**
 * 위클리 서울 3D — 랜드마크·교량·COEX 미디어 파사드·한국어 네온 간판 Emissive 아틀라스
 * - 야간/노을 시 선택적 Bloom을 정교하게 유도하는 분리형 발광 마스크
 * - 공유 uTime / uNightFactor / uRainWetness 유니폼으로 매 프레임 GC 할당 0건 동기화
 */

const _emissiveUniforms = {
  uTime: { value: 0.0 },
  uNightFactor: { value: 0.0 },
  uRainWetness: { value: 0.0 },
};

const _cachedAssets = [];

function createFallbackTex(r, g, b, isSRGB = true) {
  const data = new Uint8Array([
    Math.round(r * 255),
    Math.round(g * 255),
    Math.round(b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  _cachedAssets.push(tex);
  return tex;
}

function finalizeCanvasTex(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  _cachedAssets.push(tex);
  return tex;
}

export function updateEmissiveAtlas(elapsedSec = 0, nightFactor = 0, rainWetness = 0) {
  _emissiveUniforms.uTime.value = (Number(elapsedSec) || 0) % 1000.0;
  _emissiveUniforms.uNightFactor.value = THREE.MathUtils.clamp(Number(nightFactor) || 0, 0, 1);
  _emissiveUniforms.uRainWetness.value = THREE.MathUtils.clamp(Number(rainWetness) || 0, 0, 1);
}

/** 롯데월드타워 수직 LED 핀 + 상부 랜턴 크라운 및 오피스 창문 스트립 발광 마스크. */
export function createLotteSpireEmissiveMap() {
  if (typeof document === "undefined") return createFallbackTex(0.15, 0.55, 0.9);
  const w = 512;
  const h = 512;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, w, h);

  // 선택적 사무실·호텔 야간 창문 띠
  for (let r = 0; r < 64; r++) {
    const y = r * 8;
    const isSkyDeck = r < 8;
    for (let col = 0; col < 32; col++) {
      const seed = Math.sin(r * 91.7 + col * 37.3) * 43758.5453;
      const f = seed - Math.floor(seed);
      if (isSkyDeck) {
        ctx.fillStyle = `rgba(190, 232, 255, ${0.72 + f * 0.25})`;
        ctx.fillRect(col * 16 + 2, y + 1, 12, 6);
      } else if (f > 0.58) {
        ctx.fillStyle = f > 0.84 ? "rgba(255, 214, 148, 0.82)" : "rgba(182, 218, 255, 0.62)";
        ctx.fillRect(col * 16 + 2, y + 2, 11, 4);
      }
    }
  }
  // 8개 수직 액센트 LED 핀
  for (let i = 0; i < 8; i++) {
    const px = i * 64;
    const grad = ctx.createLinearGradient(px, 0, px + 8, 0);
    grad.addColorStop(0.0, "rgba(56, 189, 248, 0.0)");
    grad.addColorStop(0.5, "rgba(186, 236, 255, 0.96)");
    grad.addColorStop(1.0, "rgba(56, 189, 248, 0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(px, 0, 8, h);
  }
  // 최상부 전망대·랜턴 환형 글로우 띠
  const topGrad = ctx.createLinearGradient(0, 0, 0, 74);
  topGrad.addColorStop(0.0, "rgba(224, 246, 255, 0.95)");
  topGrad.addColorStop(0.55, "rgba(56, 189, 248, 0.45)");
  topGrad.addColorStop(1.0, "rgba(56, 189, 248, 0.0)");
  ctx.fillStyle = topGrad;
  ctx.fillRect(0, 0, w, 74);

  return finalizeCanvasTex(c, 1, 1);
}

/** 63스퀘어 황금 엣지 프레임 및 크라운 발광 마스크. */
export function create63CrownEmissiveMap() {
  if (typeof document === "undefined") return createFallbackTex(0.9, 0.68, 0.16);
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 256, 256);

  // 수평 황금 경관조명 띠
  for (let y = 16; y < 256; y += 32) {
    ctx.fillStyle = "rgba(251, 191, 36, 0.72)";
    ctx.fillRect(0, y, 256, 5);
  }
  // 양쪽 수직 골드 엣지 림
  ctx.fillStyle = "rgba(254, 240, 138, 0.94)";
  ctx.fillRect(0, 0, 10, 256);
  ctx.fillRect(246, 0, 10, 256);
  // 상단 크라운 띠
  ctx.fillStyle = "rgba(253, 224, 71, 0.95)";
  ctx.fillRect(0, 0, 256, 28);
  return finalizeCanvasTex(c, 1, 1);
}

/** 남산 N서울타워 전망대 창문 띠 및 대기질 LED 링 발광 마스크. */
export function createNamsanRingEmissiveMap() {
  if (typeof document === "undefined") return createFallbackTex(0.18, 0.78, 0.98);
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 512, 128);

  const g = ctx.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0.0, "#38bdf8");
  g.addColorStop(0.5, "#60a5fa");
  g.addColorStop(1.0, "#38bdf8");
  ctx.fillStyle = g;
  ctx.fillRect(0, 38, 512, 22);
  ctx.fillRect(0, 82, 512, 12);

  // 전망대 360도 파노라마 창문
  for (let x = 0; x < 512; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? "#fef3c7" : "#e0f2fe";
    ctx.fillRect(x + 2, 14, 11, 18);
  }
  return finalizeCanvasTex(c, 1, 1);
}

/** 한강 교량(반포·서강·양화·올림픽대교) 아치·주탑 LED 도트/스트립 경관조명 마스크. */
export function createBridgeArchEmissiveMap() {
  if (typeof document === "undefined") return createFallbackTex(0.95, 0.76, 0.38);
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, 512, 64);

  const strip = ctx.createLinearGradient(0, 18, 0, 46);
  strip.addColorStop(0.0, "rgba(255, 214, 128, 0.0)");
  strip.addColorStop(0.5, "rgba(255, 232, 178, 0.92)");
  strip.addColorStop(1.0, "rgba(255, 214, 128, 0.0)");
  ctx.fillStyle = strip;
  ctx.fillRect(0, 18, 512, 28);

  for (let x = 8; x < 512; x += 24) {
    const dot = ctx.createRadialGradient(x, 32, 1, x, 32, 9);
    dot.addColorStop(0.0, "rgba(255,255,255,1.0)");
    dot.addColorStop(0.5, "rgba(186,230,253,0.75)");
    dot.addColorStop(1.0, "rgba(56,189,248,0.0)");
    ctx.fillStyle = dot;
    ctx.fillRect(x - 10, 22, 20, 20);
  }
  return finalizeCanvasTex(c, 3, 1);
}

/** COEX K-POP 스퀘어 곡면 아나모픽 LED 미디어 파사드용 실시간 GLSL 셰이더 머티리얼. */
export function createKpopAnamorphicMaterial() {
  const mat = new THREE.ShaderMaterial({
    name: "COEX_KpopAnamorphicShader",
    uniforms: {
      uTime: _emissiveUniforms.uTime,
      uNightFactor: _emissiveUniforms.uNightFactor,
      uRainWetness: _emissiveUniforms.uRainWetness,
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
      uniform float uTime;
      uniform float uNightFactor;
      uniform float uRainWetness;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * vec2(2.0, 1.0) - vec2(1.0, 0.5);
        float wave1 = sin(p.x * 7.5 - uTime * 2.4 + cos(p.y * 6.0 + uTime * 1.1) * 1.2);
        float wave2 = sin(length(p * vec2(1.15, 1.65)) * 12.0 - uTime * 3.1);
        float crest = smoothstep(0.15, 0.92, wave1 * 0.55 + wave2 * 0.45);
        float rib = 0.88 + 0.12 * sin(vUv.y * 90.0);

        vec3 deepNavy = vec3(0.03, 0.08, 0.22);
        vec3 cyanWave = vec3(0.12, 0.78, 1.00);
        vec3 coralAccent = vec3(1.00, 0.42, 0.62);
        vec3 col = mix(deepNavy, cyanWave, crest);
        col = mix(col, coralAccent, smoothstep(0.65, 0.98, wave2) * 0.55);

        // LED 모듈 베젤 테두리 마스크
        float frame = step(0.03, vUv.x) * step(vUv.x, 0.97) * step(0.06, vUv.y) * step(vUv.y, 0.94);
        float gain = mix(0.95, 1.65, uNightFactor) * (1.0 + uRainWetness * 0.18);
        col = mix(vec3(0.04, 0.05, 0.07), col * rib * gain, frame);

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    toneMapped: true,
  });
  _cachedAssets.push(mat);
  return mat;
}

/** 압구정 갤러리아 명품관 4,330개 유리 디스크 동적 LED 미디어 파사드 셰이더. */
export function createGalleriaDiscMaterial() {
  const mat = new THREE.ShaderMaterial({
    name: "Apgujeong_GalleriaDiscShader",
    uniforms: {
      uTime: _emissiveUniforms.uTime,
      uNightFactor: _emissiveUniforms.uNightFactor,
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
      uniform float uTime;
      uniform float uNightFactor;
      varying vec2 vUv;

      void main() {
        vec2 grid = vUv * vec2(36.0, 14.0);
        vec2 cell = floor(grid);
        vec2 f = fract(grid) - 0.5;
        float disc = 1.0 - smoothstep(0.32, 0.44, length(f));
        float phase = cell.x * 0.18 + cell.y * 0.28 - uTime * 1.35;
        vec3 irid = 0.55 + 0.45 * cos(phase + vec3(0.0, 2.094, 4.188));
        vec3 pearlDay = mix(vec3(0.82, 0.84, 0.88), irid * 0.92 + 0.18, 0.35);
        vec3 nightLed = irid * 1.45;
        vec3 col = mix(pearlDay, nightLed, uNightFactor);
        col = mix(vec3(0.14, 0.16, 0.20), col, disc);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    toneMapped: true,
  });
  _cachedAssets.push(mat);
  return mat;
}

/**
 * 강남·홍대·여의도·종로 건물 벽면/옥상용 한국어 네온 간판 4×2 텍스처 아틀라스.
 * - map(프레임 포함 알베도) + emissiveMap(글자와 네온 테두리만 정밀 발광)
 */
export function createKoreanNeonSignAtlas() {
  if (typeof document === "undefined") {
    return {
      map: createFallbackTex(0.08, 0.1, 0.14, true),
      emissiveMap: createFallbackTex(0.9, 0.3, 0.6, true),
    };
  }

  const w = 1024;
  const h = 512;
  const cols = 4;
  const rows = 2;
  const cw = w / cols;
  const ch = h / rows;

  const signs = [
    { txt: "강남테크", sub: "AI STUDIO", border: "#38bdf8", glow: "#7dd3fc", bg: "#081426" },
    { txt: "한강카페", sub: "ROASTERY", border: "#fbbf24", glow: "#fde68a", bg: "#1a1208" },
    { txt: "성수랩", sub: "DESIGN LAB", border: "#f472b6", glow: "#fbcfe8", bg: "#1d0a1a" },
    { txt: "여의도금융", sub: "FINANCE HUB", border: "#34d399", glow: "#a7f3d0", bg: "#071a14" },
    { txt: "홍대라이브", sub: "LIVE STAGE", border: "#a78bfa", glow: "#ddd6fe", bg: "#120c24" },
    { txt: "종로약국", sub: "PHARMACY 24H", border: "#22d3ee", glow: "#cffafe", bg: "#06181f" },
    { txt: "서울야시장", sub: "STREET FOOD", border: "#fb923c", glow: "#fed7aa", bg: "#1f0f07" },
    { txt: "위클리타워", sub: "AI WEEKLY", border: "#60a5fa", glow: "#dbeafe", bg: "#0b1428" },
  ];

  const cMap = document.createElement("canvas");
  cMap.width = w; cMap.height = h;
  const ctxM = cMap.getContext("2d");

  const cEmit = document.createElement("canvas");
  cEmit.width = w; cEmit.height = h;
  const ctxE = cEmit.getContext("2d");
  ctxE.fillStyle = "#000000";
  ctxE.fillRect(0, 0, w, h);

  signs.forEach((s, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * cw;
    const oy = row * ch;

    // 어두운 금속 간판 프레임 (비발광 영역)
    ctxM.fillStyle = s.bg;
    ctxM.fillRect(ox + 6, oy + 6, cw - 12, ch - 12);
    ctxM.strokeStyle = "#1e293b";
    ctxM.lineWidth = 10;
    ctxM.strokeRect(ox + 10, oy + 10, cw - 20, ch - 20);

    // 양쪽 캔버스에 네온 테두리와 텍스트만 정밀 분리 기록
    for (const [ctx, isEmit] of [[ctxM, false], [ctxE, true]]) {
      ctx.save();
      ctx.strokeStyle = s.border;
      ctx.lineWidth = 6;
      ctx.shadowColor = s.border;
      ctx.shadowBlur = isEmit ? 16 : 6;
      ctx.strokeRect(ox + 20, oy + 20, cw - 40, ch - 40);

      ctx.fillStyle = s.glow;
      ctx.font = "800 50px 'Noto Sans KR', 'Malgun Gothic', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(s.txt, ox + cw * 0.5, oy + ch * 0.44);

      ctx.fillStyle = s.border;
      ctx.font = "700 22px 'JetBrains Mono', monospace";
      ctx.fillText(s.sub, ox + cw * 0.5, oy + ch * 0.72);
      ctx.restore();
    }
  });

  const map = finalizeCanvasTex(cMap, 1, 1);
  const emissiveMap = finalizeCanvasTex(cEmit, 1, 1);
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMap.wrapS = THREE.ClampToEdgeWrapping;
  emissiveMap.wrapT = THREE.ClampToEdgeWrapping;
  return { map, emissiveMap };
}

export function getEmissiveUniforms() {
  return _emissiveUniforms;
}

export function disposeSeoulEmissiveAtlas() {
  for (const item of _cachedAssets) item?.dispose?.();
  _cachedAssets.length = 0;
}
