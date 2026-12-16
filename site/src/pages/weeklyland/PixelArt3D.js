import * as THREE from "three";

const _texCache = new Map();
const _matCache = new Map();

function finalizePixelTexture(canvas, { repeatX = 1, repeatY = 1, wrap = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function makePixelCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  return { c, ctx };
}

/**
 * Crisp 32x32 HD-2D dithered pixel ground tile (multiplied with biome vertexColors).
 */
export function getPixelGroundTexture(repeat = 32) {
  const key = `ground:${repeat}`;
  if (_texCache.has(key)) return _texCache.get(key);

  const { c, ctx } = makePixelCanvas(32, 32);
  ctx.fillStyle = "#f7f8f7";
  ctx.fillRect(0, 0, 32, 32);

  // Organic non-repeating pixel hash dither (avoids diagonal moire at drone height)
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      const v = ((n ^ (n >>> 16)) >>> 0) & 255;
      if (v < 26) {
        ctx.fillStyle = "rgba(255,255,255,0.28)";
        ctx.fillRect(x, y, 1, 1);
      } else if (v > 232) {
        ctx.fillStyle = "rgba(24,40,56,0.08)";
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  // Crisp pixel grass blades & sidewalk speckles
  const tufts = [
    [3, 5], [14, 2], [25, 8], [8, 17], [21, 15], [29, 22], [5, 27], [17, 29],
  ];
  ctx.fillStyle = "rgba(30,64,45,0.10)";
  for (const [tx, ty] of tufts) {
    ctx.fillRect(tx, ty, 2, 1);
    ctx.fillRect(tx + 1, ty - 1, 1, 1);
  }

  const tex = finalizePixelTexture(c, { repeatX: repeat, repeatY: repeat });
  _texCache.set(key, tex);
  return tex;
}

/**
 * Crisp 32x32 pixel-art Seoul road & walkway textures mapped along path ribbons.
 */
export function getPixelRoadTexture(style = "sandstone") {
  const key = `road:${style}`;
  if (_texCache.has(key)) return _texCache.get(key);

  const { c, ctx } = makePixelCanvas(32, 32);

  if (style === "brick") {
    // 영등포·문래동 붉은 벽돌 보도
    ctx.fillStyle = "#8f4a3c";
    ctx.fillRect(0, 0, 32, 32);
    for (let row = 0; row < 8; row++) {
      const y = row * 4;
      const offset = (row % 2) * 4;
      ctx.fillStyle = "#6b3127";
      ctx.fillRect(0, y, 32, 1);
      for (let col = -1; col < 5; col++) {
        const bx = col * 8 + offset;
        ctx.fillStyle = (row + col) % 2 === 0 ? "#a85a49" : "#974e3e";
        ctx.fillRect(bx + 1, y + 1, 6, 3);
        ctx.fillStyle = "#c07360";
        ctx.fillRect(bx + 1, y + 1, 5, 1);
      }
    }
  } else if (style === "wood") {
    // 잠실 석촌호수 · 한강 수변 목재 데크
    ctx.fillStyle = "#b47b4a";
    ctx.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "#c68e59" : "#a96f40";
      ctx.fillRect(0, y, 32, 3);
      ctx.fillStyle = "#6e4323";
      ctx.fillRect(0, y + 3, 32, 1);
      ctx.fillRect((y * 3) % 28 + 2, y, 1, 3);
    }
  } else if (style === "pastel_pink") {
    // 여의도 윤중로 · 광화문 화강암 벚꽃 산책로
    ctx.fillStyle = "#e6dfd7";
    ctx.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y += 8) {
      for (let x = 0; x < 32; x += 8) {
        ctx.fillStyle = (x + y) % 16 === 0 ? "#f2ebe4" : "#ddd4ca";
        ctx.fillRect(x, y, 7, 7);
        ctx.fillStyle = "#bfb4a8";
        ctx.fillRect(x, y + 7, 8, 1);
        ctx.fillRect(x + 7, y, 1, 8);
      }
    }
    // Fallen pixel cherry petals on Yeouido promenade
    ctx.fillStyle = "#f9a8d4";
    ctx.fillRect(5, 6, 2, 2);
    ctx.fillRect(21, 14, 2, 1);
    ctx.fillRect(11, 25, 2, 2);
  } else {
    // 서울 아스팔트 대로 + 황색 중앙선 + 횡단보도/차선 픽셀
    ctx.fillStyle = "#3f4756";
    ctx.fillRect(0, 0, 32, 32);
    // Asphalt pixel noise
    for (let i = 0; i < 42; i++) {
      const px = (i * 19 + 5) % 32;
      const py = (i * 13 + 7) % 32;
      ctx.fillStyle = i % 2 === 0 ? "#4a5466" : "#353c49";
      ctx.fillRect(px, py, 2, 2);
    }
    // Sidewalk white lane edges
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(2, 0, 1, 32);
    ctx.fillRect(29, 0, 1, 32);
    // Seoul yellow dashed center line
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(15, 2, 2, 10);
    ctx.fillRect(15, 18, 2, 10);
  }

  const tex = finalizePixelTexture(c, { repeatX: 1, repeatY: 1 });
  _texCache.set(key, tex);
  return tex;
}

/**
 * Crisp 32x32 pixel Han River water ripple texture.
 */
export function getPixelWaterTexture(repeat = 44) {
  const key = `water:${repeat}`;
  if (_texCache.has(key)) return _texCache.get(key);

  const { c, ctx } = makePixelCanvas(32, 32);
  ctx.fillStyle = "#d8f2ff";
  ctx.fillRect(0, 0, 32, 32);

  // Layered pixel waves (multiplied with biome vertexColors)
  ctx.fillStyle = "#b5e3fb";
  for (let y = 0; y < 32; y += 8) {
    ctx.fillRect(0, y + 3, 32, 2);
  }
  ctx.fillStyle = "#ffffff";
  const sparkles = [
    [3, 4, 6, 1], [18, 6, 8, 1], [8, 14, 7, 1], [22, 18, 6, 1],
    [4, 24, 9, 1], [19, 28, 7, 1],
  ];
  for (const [x, y, w, h] of sparkles) {
    ctx.fillRect(x, y, w, h);
  }

  const tex = finalizePixelTexture(c, { repeatX: repeat, repeatY: repeat });
  _texCache.set(key, tex);
  return tex;
}

/**
 * Crisp pixel-art Seoul building facade textures (windows, Hanok lattice, Dancheong, bricks).
 */
export function getPixelFacadeTexture(variant = "glassBlue", { repeatX = 1, repeatY = 1 } = {}) {
  const key = `facade:${variant}:${repeatX}:${repeatY}`;
  if (_texCache.has(key)) return _texCache.get(key);

  const { c, ctx } = makePixelCanvas(32, 64);

  if (variant === "gold63") {
    // 여의도 63스퀘어 황금 반사 유리 파사드
    ctx.fillStyle = "#c98b2e";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 2; y < 64; y += 4) {
      ctx.fillStyle = "#8a5a19";
      ctx.fillRect(0, y + 2, 32, 1);
      for (let x = 2; x < 30; x += 4) {
        const lit = ((x * 7 + y * 13) % 5) !== 0;
        ctx.fillStyle = lit ? "#fde08d" : "#eab308";
        ctx.fillRect(x, y, 3, 2);
        if ((x + y) % 8 === 0) {
          ctx.fillStyle = "#fffbeb";
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
  } else if (variant === "redFrame") {
    // 여의도 파크원(Parc1) 레드 철골 + 다크 글래스
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 2; y < 62; y += 4) {
      for (let x = 4; x < 28; x += 4) {
        ctx.fillStyle = (x + y) % 12 === 0 ? "#bae6fd" : "#38bdf8";
        ctx.fillRect(x, y, 3, 2);
      }
    }
    // Signature red vertical & horizontal structural beams
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(0, 0, 3, 64);
    ctx.fillRect(29, 0, 3, 64);
    ctx.fillRect(0, 0, 32, 3);
    ctx.fillRect(0, 30, 32, 3);
  } else if (variant === "mullaeBrick") {
    // 영등포 · 문래창작촌 붉은 벽돌 + 따뜻한 아뜰리에 창문
    ctx.fillStyle = "#7c3228";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 0; y < 64; y += 4) {
      ctx.fillStyle = "#5c221b";
      ctx.fillRect(0, y, 32, 1);
      const off = (y % 8 === 0) ? 0 : 4;
      for (let x = off; x < 32; x += 8) {
        ctx.fillStyle = "#9b4235";
        ctx.fillRect(x + 1, y + 1, 6, 3);
      }
    }
    // Warm industrial loft windows
    for (const wy of [10, 28, 46]) {
      for (const wx of [5, 19]) {
        ctx.fillStyle = "#1e1b2e";
        ctx.fillRect(wx - 1, wy - 1, 10, 12);
        ctx.fillStyle = (wx + wy) % 3 === 0 ? "#fde68a" : "#fb923c";
        ctx.fillRect(wx, wy, 8, 10);
        ctx.fillStyle = "#334155";
        ctx.fillRect(wx + 3, wy, 2, 10);
        ctx.fillRect(wx, wy + 4, 8, 2);
      }
    }
  } else if (variant === "hanokWall") {
    // 종로 · 북촌 한옥 회벽 + 나무 기둥 + 창호지 격자 문살
    ctx.fillStyle = "#efe8dc";
    ctx.fillRect(0, 0, 32, 64);
    // Stone base skirt
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(0, 52, 32, 12);
    ctx.fillStyle = "#64748b";
    ctx.fillRect(0, 52, 32, 2);
    // Wooden pillars & beam
    ctx.fillStyle = "#6b3e26";
    ctx.fillRect(0, 0, 3, 52);
    ctx.fillRect(29, 0, 3, 52);
    ctx.fillRect(0, 0, 32, 5);
    ctx.fillRect(0, 48, 32, 4);
    // Changhoji lattice door
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(8, 14, 16, 32);
    ctx.fillStyle = "#7c4a2d";
    ctx.fillRect(7, 13, 18, 2);
    ctx.fillRect(7, 45, 18, 2);
    ctx.fillRect(7, 13, 2, 34);
    ctx.fillRect(23, 13, 2, 34);
    for (let x = 11; x < 23; x += 4) ctx.fillRect(x, 14, 1, 32);
    for (let y = 20; y < 45; y += 6) ctx.fillRect(8, y, 16, 1);
  } else if (variant === "hanokRoof") {
    // 전통 먹색 기와 패턴
    ctx.fillStyle = "#2b3240";
    ctx.fillRect(0, 0, 32, 64);
    for (let x = 0; x < 32; x += 4) {
      ctx.fillStyle = "#3c4658";
      ctx.fillRect(x, 0, 2, 64);
      ctx.fillStyle = "#1c212b";
      ctx.fillRect(x + 3, 0, 1, 64);
    }
    for (let y = 0; y < 64; y += 6) {
      ctx.fillStyle = "#1a202c";
      ctx.fillRect(0, y, 32, 1);
      ctx.fillStyle = "#4f5b70";
      ctx.fillRect(0, y + 1, 32, 1);
    }
  } else if (variant === "dancheong") {
    // 광화문 · 경복궁 단청 문양
    ctx.fillStyle = "#15803d";
    ctx.fillRect(0, 0, 32, 64);
    ctx.fillStyle = "#0f766e";
    ctx.fillRect(0, 0, 32, 18);
    ctx.fillStyle = "#dc2626";
    ctx.fillRect(0, 18, 32, 14);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(0, 32, 32, 4);
    ctx.fillStyle = "#1d4ed8";
    ctx.fillRect(0, 36, 32, 10);
    ctx.fillStyle = "#fef3c7";
    for (let x = 2; x < 30; x += 8) {
      ctx.fillRect(x, 22, 4, 6);
      ctx.fillRect(x + 1, 6, 2, 6);
    }
  } else if (variant === "koreanShop") {
    // 서울 근린상가 (1층 편의점/카페/식당 유리 쇼윈도 + 2~5층 타일·간판)
    ctx.fillStyle = "#d6cfc7";
    ctx.fillRect(0, 0, 32, 64);
    // Upper floor tile grid & office windows
    for (let y = 4; y < 44; y += 10) {
      ctx.fillStyle = "#b8afa4";
      ctx.fillRect(0, y + 8, 32, 1);
      for (const wx of [3, 12, 21]) {
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(wx, y, 7, 6);
        ctx.fillStyle = (wx + y) % 5 === 0 ? "#fef08a" : "#7dd3fc";
        ctx.fillRect(wx + 1, y + 1, 5, 4);
      }
    }
    // 1F Colorful Korean storefront signboard band + glass entrance
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(0, 45, 32, 5);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(3, 47, 10, 2);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(16, 47, 12, 2);
    // Warm lit 1F shop interior
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(2, 51, 28, 12);
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(3, 52, 16, 10);
    ctx.fillStyle = "#bae6fd";
    ctx.fillRect(21, 52, 8, 11);
  } else if (variant === "koreanApt") {
    // 한국형 대단지 아파트 (여의도 시범아파트 · 마포 · 영등포 베란다 창문 그리드!)
    ctx.fillStyle = "#e8e5df";
    ctx.fillRect(0, 0, 32, 64);
    // Accent apartment color band at top
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(0, 0, 32, 4);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(0, 4, 32, 2);
    for (let y = 8; y < 60; y += 6) {
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(0, y + 4, 32, 1);
      for (const wx of [2, 12, 22]) {
        ctx.fillStyle = "#334155";
        ctx.fillRect(wx, y, 8, 4);
        const lit = ((wx * 7 + y * 11) % 3) !== 0;
        ctx.fillStyle = lit ? "#fef3c7" : "#93c5fd";
        ctx.fillRect(wx + 1, y + 1, 6, 2);
      }
    }
  } else if (variant === "fkiLouver") {
    // 여의도 FKI타워 (전경련회관) 사선 태양광 루버 커튼월
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 0; y < 64; y += 4) {
      ctx.fillStyle = (y % 8 === 0) ? "#60a5fa" : "#38bdf8";
      ctx.fillRect(0, y, 32, 2);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect((y % 16), y, 8, 1);
    }
  } else if (variant === "graniteClassic") {
    // 국회의사당 · 세종문화회관 · 광화문 화강암 석조 파사드
    ctx.fillStyle = "#e2ded8";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 0; y < 64; y += 8) {
      ctx.fillStyle = "#c5bfb7";
      ctx.fillRect(0, y, 32, 1);
      for (let x = (y % 16 === 0 ? 0 : 8); x < 32; x += 16) {
        ctx.fillRect(x, y, 1, 8);
      }
    }
    for (let y = 6; y < 58; y += 14) {
      for (const wx of [5, 13, 21]) {
        ctx.fillStyle = "#334155";
        ctx.fillRect(wx, y, 5, 9);
        ctx.fillStyle = (wx + y) % 4 === 0 ? "#fde68a" : "#93c5fd";
        ctx.fillRect(wx + 1, y + 1, 3, 7);
      }
    }
  } else if (variant === "glassSilver") {
    // IFC · 종로타워 · 서울시청 은청색 모던 글래스
    ctx.fillStyle = "#475569";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 2; y < 64; y += 4) {
      ctx.fillStyle = "#334155";
      ctx.fillRect(0, y + 2, 32, 1);
      for (let x = 2; x < 30; x += 4) {
        const h = (x * 13 + y * 7) % 6;
        ctx.fillStyle = h === 0 ? "#fef9c3" : h < 3 ? "#cbd5e1" : "#94a3b8";
        ctx.fillRect(x, y, 3, 2);
      }
    }
  } else {
    // 잠실 · 강남 · 여의도 블루 글래스 스카이스크래퍼
    ctx.fillStyle = "#1e3a5f";
    ctx.fillRect(0, 0, 32, 64);
    for (let y = 2; y < 64; y += 4) {
      ctx.fillStyle = "#0f2540";
      ctx.fillRect(0, y + 2, 32, 1);
      for (let x = 2; x < 30; x += 4) {
        const hash = (x * 11 + y * 17) % 7;
        ctx.fillStyle = hash === 0 ? "#fef08a" : hash < 4 ? "#7dd3fc" : "#38bdf8";
        ctx.fillRect(x, y, 3, 2);
      }
    }
  }

  const tex = finalizePixelTexture(c, { repeatX, repeatY });
  _texCache.set(key, tex);
  return tex;
}

/**
 * Crisp High-Resolution Modern Seoul Architectural LED / Brushed-Metal Signage Texture.
 * Replaces jagged 2D pixel stickers with anti-aliased 3x HD typography & refined slim metallic trim!
 */
export function createPixelSignTexture(title, subtitle = "", {
  bg = "#0b1120",
  border = "#38bdf8",
  fg = "#f8fafc",
  subFg = "#cbd5e1",
  width = 160,
  height = 56,
} = {}) {
  const key = `hdSign:${title}:${subtitle}:${bg}:${border}:${fg}:${width}:${height}`;
  if (_texCache.has(key)) return _texCache.get(key);

  const scale = 3;
  const cw = Math.min(768, Math.max(320, Math.round(width * scale)));
  const ch = Math.min(256, Math.max(96, Math.round(height * scale)));
  const c = document.createElement("canvas");
  c.width = cw;
  c.height = ch;
  const ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;

  // Sleek anodized architectural metallic-slate gradient panel
  const grad = ctx.createLinearGradient(0, 0, 0, ch);
  grad.addColorStop(0, bg);
  grad.addColorStop(1, "#070b14");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cw, ch);

  // Subtle top highlight sheen + refined thin metallic accent bar (zero retro pixel studs!)
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(0, 0, cw, Math.round(ch * 0.45));
  ctx.fillStyle = border;
  ctx.fillRect(0, 0, cw, Math.max(4, Math.round(ch * 0.055)));
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fillRect(0, ch - 3, cw, 3);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.55)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  const titlePx = Math.round(ch * (subtitle ? 0.34 : 0.44));
  ctx.fillStyle = fg;
  ctx.font = `700 ${titlePx}px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", "Noto Sans KR", sans-serif`;
  ctx.fillText(title, cw * 0.5, subtitle ? ch * 0.40 : ch * 0.54, cw * 0.90);

  if (subtitle) {
    const subPx = Math.round(ch * 0.19);
    ctx.fillStyle = subFg;
    ctx.font = `600 ${subPx}px -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard", sans-serif`;
    ctx.fillText(subtitle, cw * 0.5, ch * 0.76, cw * 0.90);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  _texCache.set(key, tex);
  return tex;
}

/**
 * Crisp 2D Pixel-Art Tree Sprite Texture (alpha-cutout for HD-2D crossed planes!).
 * Variants: sakura (여의도 벚나무), ginkgo (종로 은행나무), pine (남산 소나무), zelkova (한강 느티나무).
 */
export function getPixelTreeSpriteTexture(variant = "sakura") {
  const key = `tree2d:${variant}`;
  if (_texCache.has(key)) return _texCache.get(key);

  const { c, ctx } = makePixelCanvas(24, 32);
  const px = (x, y, w, h, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, w, h);
  };

  if (variant === "pine") {
    // 남산·북악산 전통 픽셀 소나무
    px(10, 21, 4, 11, "#5c3a21");
    px(11, 21, 2, 11, "#7c4d2b");
    px(9, 29, 6, 3, "#4a2e19");
    // Tiered pixel pine boughs
    px(4, 17, 16, 5, "#14532d");
    px(5, 16, 14, 4, "#166534");
    px(6, 11, 12, 6, "#15803d");
    px(7, 10, 10, 4, "#22c55e");
    px(8, 5, 8, 6, "#166534");
    px(9, 3, 6, 4, "#22c55e");
    px(11, 1, 2, 3, "#4ade80");
    // Crisp dark pixel outline accents
    px(4, 21, 16, 1, "#0f2e1d");
  } else {
    const pal = variant === "sakura"
      ? { trunk: "#6b4226", hi: "#ffd1e6", mid: "#f9a8d4", sh: "#db5a94", rim: "#831843" }
      : variant === "ginkgo"
      ? { trunk: "#6b4a2b", hi: "#fef08a", mid: "#facc15", sh: "#ca8a04", rim: "#713f12" }
      : { trunk: "#704828", hi: "#86efac", mid: "#34d399", sh: "#059669", rim: "#064e3b" };

    // Pixel trunk + root flare
    px(10, 19, 4, 13, pal.trunk);
    px(9, 29, 6, 3, "#4a2d18");
    px(11, 20, 1, 10, "#8f5d38");
    // Rounded pixel canopy cluster
    px(5, 6, 14, 13, pal.sh);
    px(3, 9, 18, 9, pal.sh);
    px(4, 8, 16, 9, pal.mid);
    px(6, 4, 12, 12, pal.mid);
    px(8, 2, 8, 5, pal.hi);
    px(5, 6, 6, 5, pal.hi);
    px(13, 8, 4, 4, pal.hi);
    // Dithered blossoms/leaves pixels
    px(4, 17, 16, 1, pal.rim);
    px(6, 12, 2, 2, pal.hi);
    px(15, 6, 2, 2, pal.hi);
    px(9, 14, 2, 2, pal.sh);
  }

  const tex = finalizePixelTexture(c, { wrap: false });
  _texCache.set(key, tex);
  return tex;
}

/**
 * Creates a classic HD-2D crossed-plane 2D Pixel Tree (zero billboard jitter, casts clean shape, 4 triangles!).
 */
export function createPixelTreeMesh(variant = "sakura", height = 6.2) {
  const matKey = `treeMat:${variant}`;
  let mat = _matCache.get(matKey);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({
      map: getPixelTreeSpriteTexture(variant),
      alphaTest: 0.5,
      side: THREE.DoubleSide,
    });
    mat.userData.isSharedPool = true;
    _matCache.set(matKey, mat);
  }

  const g = new THREE.Group();
  const width = height * 0.78;
  const geo = new THREE.PlaneGeometry(width, height);
  const p1 = new THREE.Mesh(geo, mat);
  p1.position.y = height * 0.5;
  p1.castShadow = true;
  const p2 = new THREE.Mesh(geo, mat);
  p2.position.y = height * 0.5;
  p2.rotation.y = Math.PI * 0.5;
  p2.castShadow = true;
  g.add(p1, p2);
  return g;
}

/**
 * Creates a crisp 2D Pixel Cutout Prop (e.g. Seoul subway sign, street vendor, street lamp sprite).
 */
export function createPixelCutoutPlane(texture, width, height, { emissive = false } = {}) {
  const mat = emissive
    ? new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.45, side: THREE.DoubleSide })
    : new THREE.MeshLambertMaterial({ map: texture, alphaTest: 0.45, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  mesh.position.y = height * 0.5;
  return mesh;
}
