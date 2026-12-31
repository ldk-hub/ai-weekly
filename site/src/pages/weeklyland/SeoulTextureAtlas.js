import * as THREE from "three";

/**
 * 위클리 서울 3D — 랜드마크·교량·전통 건축 고해상도 절차적 PBR 텍스처 아틀라스 (512×512)
 * - sRGB(map) / NoColorSpace(normalMap, roughnessMap, aoMap) 색상 공간 분리
 * - 8x 이방성 필터링 적용
 * - Node.js 테스트 환경(document 미정의)에서는 1×1 DataTexture 폴백 반환
 */

const _setCache = new Map();

function createFallbackTexture(r, g, b, isSRGB = false) {
  const data = new Uint8Array([
    Math.round(THREE.MathUtils.clamp(r, 0, 1) * 255),
    Math.round(THREE.MathUtils.clamp(g, 0, 1) * 255),
    Math.round(THREE.MathUtils.clamp(b, 0, 1) * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function hash2d(x, y, seed = 0) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function configureTex(tex, isSRGB, repeatX = 1, repeatY = 1) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  tex.channel = 0;
  tex.needsUpdate = true;
  return tex;
}

function configureDataTex(tex) {
  // CanvasTexture(Albedo)와 UV 상하 방향·선형 밉맵 필터를 완벽히 일치시킨다.
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return configureTex(tex, false);
}

function buildNormalFromHeight(hBuf, size, strength = 2.0) {
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => hBuf[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 토로이달 Sobel 커널로 경계 이음새 없는 NormalGL 생성
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  return configureDataTex(tex);
}

function buildGrayscaleDataTex(buf, size) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.round(THREE.MathUtils.clamp(buf[i], 0, 1) * 255);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  return configureDataTex(tex);
}

function createCanvasAlbedo(size, drawFn) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  return configureTex(tex, true);
}

/**
 * 경복궁·광화문·동상 좌대·교각용 한국 화강석 애슐러 석축 PBR 세트.
 */
export function getKoreanGranitePBRSet() {
  const key = "koreanGranite";
  if (_setCache.has(key)) return _setCache.get(key);
  if (typeof document === "undefined") {
    const fb = {
      map: createFallbackTexture(0.72, 0.70, 0.66, true),
      normalMap: createFallbackTexture(0.5, 0.5, 1.0, false),
      roughnessMap: createFallbackTexture(0.84, 0.84, 0.84, false),
      aoMap: createFallbackTexture(1.0, 1.0, 1.0, false),
    };
    _setCache.set(key, fb);
    return fb;
  }

  const size = 512;
  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;
  const hBuf = new Float32Array(size * size);
  const rBuf = new Float32Array(size * size);
  const aoBuf = new Float32Array(size * size);

  const map = createCanvasAlbedo(size, (ctx) => {
    ctx.fillStyle = "#948e84";
    ctx.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      const xOff = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const s = hash2d(c + 10, r + 3, 1.7);
        const lum = Math.round(168 + (s - 0.5) * 32);
        const warm = Math.round((s - 0.5) * 10);
        ctx.fillStyle = `rgb(${lum + warm},${lum + 2},${lum - 3})`;
        ctx.fillRect(c * colW + xOff + 3, r * rowH + 3, colW - 6, rowH - 6);
        // 석재 가장자리 미세 치즐 음영
        ctx.strokeStyle = "rgba(255,252,245,0.22)";
        ctx.lineWidth = 2;
        ctx.strokeRect(c * colW + xOff + 4, r * rowH + 4, colW - 8, rowH - 8);
      }
    }
    // 천연 화강석 운모/석영 입자
    for (let i = 0; i < 9500; i++) {
      const gx = (i * 197 + 17) % size;
      const gy = (i * 313 + 41) % size;
      const m = i % 4;
      ctx.fillStyle = m === 0 ? "rgba(70,68,65,0.22)" : m === 1 ? "rgba(220,218,210,0.26)" : "rgba(135,130,122,0.22)";
      ctx.fillRect(gx, gy, 2, 2);
    }
    ctx.strokeStyle = "rgba(62,58,54,0.68)";
    ctx.lineWidth = 4;
    for (let r = 0; r <= rows; r++) {
      const y = r * rowH;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    }
    for (let r = 0; r < rows; r++) {
      const xOff = (r % 2) * (colW * 0.5);
      for (let c = 0; c <= cols; c++) {
        const x = (c * colW + xOff + size) % size;
        ctx.beginPath(); ctx.moveTo(x, r * rowH); ctx.lineTo(x, (r + 1) * rowH); ctx.stroke();
      }
    }
  });

  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / rowH);
    const ly = y % rowH;
    const xOff = (r % 2) * (colW * 0.5);
    const distY = Math.min(ly, rowH - ly);
    for (let x = 0; x < size; x++) {
      const lx = (x - xOff + size * 2) % colW;
      const distX = Math.min(lx, colW - lx);
      const mortar = Math.min(distX, distY);
      const edge = THREE.MathUtils.smoothstep(mortar, 2.0, 7.0);
      const grain = (hash2d(x * 0.37, y * 0.37, 2.3) - 0.5) * 0.14;
      const blockVar = hash2d(Math.floor((x - xOff + size * 2) / colW), r, 4.1) * 0.12;
      const idx = y * size + x;
      hBuf[idx] = 0.22 + edge * (0.62 + blockVar + grain);
      rBuf[idx] = THREE.MathUtils.clamp(0.92 - edge * 0.14 + grain * 0.4, 0.58, 0.98);
      aoBuf[idx] = THREE.MathUtils.clamp(0.46 + edge * 0.54, 0.42, 1.0);
    }
  }

  const set = {
    map,
    normalMap: buildNormalFromHeight(hBuf, size, 1.35),
    roughnessMap: buildGrayscaleDataTex(rBuf, size),
    aoMap: buildGrayscaleDataTex(aoBuf, size),
  };
  _setCache.set(key, set);
  return set;
}

/**
 * 근정전·광화문·팔각정·한옥 정자용 한국 전통 기와 지붕 PBR 세트.
 */
export function getGiwaRoofPBRSet() {
  const key = "giwaRoof";
  if (_setCache.has(key)) return _setCache.get(key);
  if (typeof document === "undefined") {
    const fb = {
      map: createFallbackTexture(0.16, 0.19, 0.23, true),
      normalMap: createFallbackTexture(0.5, 0.5, 1.0, false),
      roughnessMap: createFallbackTexture(0.55, 0.55, 0.55, false),
      aoMap: createFallbackTexture(1.0, 1.0, 1.0, false),
    };
    _setCache.set(key, fb);
    return fb;
  }

  const size = 512;
  const cols = 16;
  const rows = 10;
  const colW = size / cols;
  const rowH = size / rows;
  const hBuf = new Float32Array(size * size);
  const rBuf = new Float32Array(size * size);
  const aoBuf = new Float32Array(size * size);

  const map = createCanvasAlbedo(size, (ctx) => {
    ctx.fillStyle = "#232a34";
    ctx.fillRect(0, 0, size, size);
    for (let c = 0; c < cols; c++) {
      const gx = c * colW;
      const grad = ctx.createLinearGradient(gx, 0, gx + colW, 0);
      grad.addColorStop(0.0, "#12171e");
      grad.addColorStop(0.28, "#2c3644");
      grad.addColorStop(0.5, "#3d4858");
      grad.addColorStop(0.72, "#28313e");
      grad.addColorStop(1.0, "#11161d");
      ctx.fillStyle = grad;
      ctx.fillRect(gx, 0, colW, size);
    }
    for (let r = 0; r < rows; r++) {
      const gy = r * rowH;
      ctx.fillStyle = "rgba(9, 12, 16, 0.45)";
      ctx.fillRect(0, gy, size, 4);
      ctx.fillStyle = "rgba(180, 194, 212, 0.14)";
      ctx.fillRect(0, gy + rowH - 5, size, 3);
      for (let c = 0; c < cols; c++) {
        const s = hash2d(c, r, 9.2);
        if (s > 0.72) {
          ctx.fillStyle = `rgba(92,102,94,${0.10 + (s - 0.72) * 0.2})`;
          ctx.fillRect(c * colW + 2, gy + 4, colW - 4, rowH - 8);
        }
      }
    }
  });

  for (let y = 0; y < size; y++) {
    const v = (y % rowH) / rowH;
    const stepShade = 1.0 - Math.abs(v - 0.92) * 0.25;
    const lapAO = THREE.MathUtils.smoothstep(v, 0.0, 0.16);
    for (let x = 0; x < size; x++) {
      const u = (x % colW) / colW;
      // 암키와/수키와 반원형 골 단면 높이
      const ridge = 0.5 + 0.5 * Math.cos((u - 0.5) * Math.PI * 2);
      const grain = (hash2d(x * 0.6, y * 0.4, 3.1) - 0.5) * 0.05;
      const idx = y * size + x;
      hBuf[idx] = THREE.MathUtils.clamp((0.2 + ridge * 0.65) * stepShade + grain, 0, 1);
      rBuf[idx] = THREE.MathUtils.clamp(0.68 - ridge * 0.24 + (1.0 - lapAO) * 0.18, 0.32, 0.88);
      aoBuf[idx] = THREE.MathUtils.clamp((0.48 + ridge * 0.52) * (0.68 + lapAO * 0.32), 0.35, 1.0);
    }
  }

  const set = {
    map,
    normalMap: buildNormalFromHeight(hBuf, size, 1.9),
    roughnessMap: buildGrayscaleDataTex(rBuf, size),
    aoMap: buildGrayscaleDataTex(aoBuf, size),
  };
  _setCache.set(key, set);
  return set;
}

/**
 * DDP·롯데월드타워 다이어그리드·남산타워 샤프트·노량진 물결 지붕용 브러시드 알루미늄 패널 PBR 세트.
 */
export function getBrushedMetalPanelPBRSet() {
  const key = "brushedMetalPanel";
  if (_setCache.has(key)) return _setCache.get(key);
  if (typeof document === "undefined") {
    const fb = {
      map: createFallbackTexture(0.82, 0.86, 0.90, true),
      normalMap: createFallbackTexture(0.5, 0.5, 1.0, false),
      roughnessMap: createFallbackTexture(0.28, 0.28, 0.28, false),
      aoMap: createFallbackTexture(1.0, 1.0, 1.0, false),
    };
    _setCache.set(key, fb);
    return fb;
  }

  const size = 512;
  const cols = 4;
  const rows = 8;
  const colW = size / cols;
  const rowH = size / rows;
  const hBuf = new Float32Array(size * size);
  const rBuf = new Float32Array(size * size);
  const aoBuf = new Float32Array(size * size);

  const map = createCanvasAlbedo(size, (ctx) => {
    ctx.fillStyle = "#cfd7e2";
    ctx.fillRect(0, 0, size, size);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const s = hash2d(c, r, 5.5);
        const lum = Math.round(202 + (s - 0.5) * 26);
        ctx.fillStyle = `rgb(${lum},${lum + 4},${lum + 10})`;
        ctx.fillRect(c * colW + 2, r * rowH + 2, colW - 4, rowH - 4);
      }
    }
    // 수평 브러시드 헤어라인
    for (let y = 0; y < size; y += 2) {
      const a = 0.04 + hash2d(y, 1, 7.3) * 0.06;
      ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${a})` : `rgba(85,98,118,${a})`;
      ctx.fillRect(0, y, size, 1);
    }
    // 패널 실리콘 줄눈 + 리벳 포인트
    ctx.strokeStyle = "rgba(52,64,82,0.55)";
    ctx.lineWidth = 3;
    for (let r = 0; r <= rows; r++) {
      ctx.beginPath(); ctx.moveTo(0, r * rowH); ctx.lineTo(size, r * rowH); ctx.stroke();
    }
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath(); ctx.moveTo(c * colW, 0); ctx.lineTo(c * colW, size); ctx.stroke();
    }
    ctx.fillStyle = "rgba(80,95,115,0.42)";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillRect(c * colW + 7, r * rowH + 7, 3, 3);
        ctx.fillRect((c + 1) * colW - 10, r * rowH + 7, 3, 3);
      }
    }
  });

  for (let y = 0; y < size; y++) {
    const ly = y % rowH;
    const distY = Math.min(ly, rowH - ly);
    const brush = Math.sin(y * 1.4) * 0.02 + (hash2d(0, y, 2.7) - 0.5) * 0.04;
    for (let x = 0; x < size; x++) {
      const lx = x % colW;
      const distX = Math.min(lx, colW - lx);
      const seam = THREE.MathUtils.smoothstep(Math.min(distX, distY), 1.5, 4.5);
      const idx = y * size + x;
      hBuf[idx] = THREE.MathUtils.clamp(0.32 + seam * (0.56 + brush), 0, 1);
      rBuf[idx] = THREE.MathUtils.clamp(0.46 - seam * 0.22 + brush * 0.9, 0.14, 0.62);
      aoBuf[idx] = THREE.MathUtils.clamp(0.62 + seam * 0.38, 0.55, 1.0);
    }
  }

  const set = {
    map,
    normalMap: buildNormalFromHeight(hBuf, size, 1.15),
    roughnessMap: buildGrayscaleDataTex(rBuf, size),
    aoMap: buildGrayscaleDataTex(aoBuf, size),
  };
  _setCache.set(key, set);
  return set;
}

/**
 * 세종대왕·이순신 동상 및 국회의사당·서울역 동판 돔용 청동 파티나 PBR 세트.
 */
export function getBronzePatinaPBRSet() {
  const key = "bronzePatina";
  if (_setCache.has(key)) return _setCache.get(key);
  if (typeof document === "undefined") {
    const fb = {
      map: createFallbackTexture(0.22, 0.50, 0.46, true),
      normalMap: createFallbackTexture(0.5, 0.5, 1.0, false),
      roughnessMap: createFallbackTexture(0.38, 0.38, 0.38, false),
      aoMap: createFallbackTexture(1.0, 1.0, 1.0, false),
    };
    _setCache.set(key, fb);
    return fb;
  }

  const size = 512;
  const hBuf = new Float32Array(size * size);
  const rBuf = new Float32Array(size * size);
  const aoBuf = new Float32Array(size * size);

  const map = createCanvasAlbedo(size, (ctx) => {
    ctx.fillStyle = "#2d7c74";
    ctx.fillRect(0, 0, size, size);
    const cols = 8;
    const colW = size / cols;
    for (let c = 0; c < cols; c++) {
      const s = hash2d(c, 2, 11.4);
      const r = Math.round(42 + (s - 0.5) * 18);
      const g = Math.round(122 + (s - 0.5) * 24);
      const b = Math.round(112 + (s - 0.5) * 20);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(c * colW + 1, 0, colW - 2, size);
    }
    // 빗물 산화 얼룩 스트릭
    for (let i = 0; i < 420; i++) {
      const sx = (i * 109) % size;
      const sy = (i * 191) % size;
      const sh = 40 + (i % 90);
      ctx.fillStyle = i % 2 === 0 ? "rgba(18,54,50,0.16)" : "rgba(104,174,162,0.14)";
      ctx.fillRect(sx, sy, 3 + (i % 5), sh);
    }
    ctx.strokeStyle = "rgba(16,44,42,0.52)";
    ctx.lineWidth = 2;
    for (let c = 0; c <= cols; c++) {
      ctx.beginPath(); ctx.moveTo(c * colW, 0); ctx.lineTo(c * colW, size); ctx.stroke();
    }
  });

  const colW = size / 8;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const lx = x % colW;
      const rib = THREE.MathUtils.smoothstep(Math.min(lx, colW - lx), 1.0, 4.0);
      const patina = hash2d(x * 0.08, y * 0.03, 6.2);
      const idx = y * size + x;
      hBuf[idx] = THREE.MathUtils.clamp(0.35 + rib * 0.45 + patina * 0.14, 0, 1);
      rBuf[idx] = THREE.MathUtils.clamp(0.28 + patina * 0.34, 0.22, 0.70);
      aoBuf[idx] = THREE.MathUtils.clamp(0.68 + rib * 0.32, 0.60, 1.0);
    }
  }

  const set = {
    map,
    normalMap: buildNormalFromHeight(hBuf, size, 1.25),
    roughnessMap: buildGrayscaleDataTex(rBuf, size),
    aoMap: buildGrayscaleDataTex(aoBuf, size),
  };
  _setCache.set(key, set);
  return set;
}

/**
 * 초고층 커튼월·롯데월드타워·63스퀘어용 다이어그리드 유리 멀리온 PBR 맵 세트.
 */
export function getDiagridGlassPBRSet() {
  const key = "diagridGlass";
  if (_setCache.has(key)) return _setCache.get(key);
  if (typeof document === "undefined") {
    const fb = {
      map: createFallbackTexture(0.14, 0.22, 0.34, true),
      normalMap: createFallbackTexture(0.5, 0.5, 1.0, false),
      roughnessMap: createFallbackTexture(0.12, 0.12, 0.12, false),
      aoMap: createFallbackTexture(1.0, 1.0, 1.0, false),
    };
    _setCache.set(key, fb);
    return fb;
  }

  const size = 512;
  const cells = 8;
  const step = size / cells;
  const hBuf = new Float32Array(size * size);
  const rBuf = new Float32Array(size * size);
  const aoBuf = new Float32Array(size * size);

  const map = createCanvasAlbedo(size, (ctx) => {
    ctx.fillStyle = "#162a42";
    ctx.fillRect(0, 0, size, size);
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const s = hash2d(c, r, 13.7);
        const shade = Math.round(s * 24);
        ctx.fillStyle = `rgb(${18 + shade},${40 + shade},${68 + shade})`;
        ctx.fillRect(c * step + 3, r * step + 3, step - 6, step - 6);
        // 실내 층간 슬래브 & 블라인드 깊이 암영
        ctx.fillStyle = `rgba(210,228,248,${0.06 + (s > 0.65 ? 0.08 : 0.02)})`;
        ctx.fillRect(c * step + 4, r * step + 6, step - 8, (step - 12) * (0.28 + s * 0.4));
      }
    }
    ctx.strokeStyle = "#8ca2ba";
    ctx.lineWidth = 4;
    for (let i = 0; i <= cells; i++) {
      const p = i * step;
      ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(size, p); ctx.stroke();
    }
    // 대각선 다이어그리드 스트럿
    ctx.strokeStyle = "rgba(195,212,230,0.42)";
    ctx.lineWidth = 3;
    for (let i = -size; i < size * 2; i += step * 2) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + size, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(i + size, 0); ctx.lineTo(i, size); ctx.stroke();
    }
  });

  for (let y = 0; y < size; y++) {
    const ly = y % step;
    const distY = Math.min(ly, step - ly);
    for (let x = 0; x < size; x++) {
      const lx = x % step;
      const distX = Math.min(lx, step - lx);
      // 캔버스 moveTo(i,0)->lineTo(i+size,size) 및 moveTo(i+size,0)->lineTo(i,size) (i는 step*2 배수)와 동일 선상 거리 계산
      const diagPeriod = step * 2;
      const m1 = (x - y + size * 2) % diagPeriod;
      const d1 = Math.min(m1, diagPeriod - m1);
      const m2 = (x + y) % diagPeriod;
      const d2 = Math.min(m2, diagPeriod - m2);
      const isFrame = distX < 3.0 || distY < 3.0 || d1 < 2.2 || d2 < 2.2;
      const idx = y * size + x;
      hBuf[idx] = isFrame ? 0.85 : 0.25;
      rBuf[idx] = isFrame ? 0.34 : 0.07;
      aoBuf[idx] = isFrame ? 1.0 : THREE.MathUtils.clamp(0.76 + Math.min(distX, distY) / step * 0.24, 0.72, 1.0);
    }
  }

  const set = {
    map,
    normalMap: buildNormalFromHeight(hBuf, size, 1.2),
    roughnessMap: buildGrayscaleDataTex(rBuf, size),
    aoMap: buildGrayscaleDataTex(aoBuf, size),
  };
  _setCache.set(key, set);
  return set;
}

export function getTextureAtlasStats() {
  return { cachedSets: _setCache.size };
}

export function disposeSeoulTextureAtlas() {
  for (const set of _setCache.values()) {
    set.map?.dispose?.();
    set.normalMap?.dispose?.();
    set.roughnessMap?.dispose?.();
    set.aoMap?.dispose?.();
  }
  _setCache.clear();
}
