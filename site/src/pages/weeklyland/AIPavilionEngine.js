import * as THREE from "three";
import { safeDisposeObjectTree } from "./ToonMaterials.js";
import { getArchitecturalPBRMaterial } from "./RealisticPBRMaterials.js";

const MEGA_BILLBOARD_SPECS = [
  { key: "plugins", title: "인기 플러그인", kicker: "PLUGINS TAB · 여의도", accent: "#ff7657", x: -1355, z: 18, rotY: 0.15 },
  { key: "news", title: "AI 뉴스", kicker: "AI NEWS TAB · 강남 COEX", accent: "#38bdf8", x: 1005, z: 326, rotY: -0.25 },
  { key: "social", title: "소셜 피드", kicker: "SOCIAL TAB · 광화문", accent: "#f472b6", x: -348, z: -1038, rotY: 0.1 },
  { key: "starboard", title: "스타보드", kicker: "STARBOARD TAB · 영등포", accent: "#fbbf24", x: -1572, z: 222, rotY: 0.35 },
  { key: "benchmarks", title: "점유율 · 성능", kicker: "BENCHMARKS TAB · 잠실", accent: "#34d399", x: 1705, z: 349, rotY: -0.3 },
];

/**
 * WeeklyLand AI Pavilions + 5 Perimeter Tab Mega-Billboards & Live Data Loader
 * Loads AI Weekly's live JSON feeds (Plugins, News, Social, Starboard, Benchmarks),
 * builds 4 themed 3D pavilions and 5 giant interactive perimeter LED boards.
 */
export class AIPavilionEngine {
  constructor(scene, terrainEngine) {
    this.scene = scene;
    this.terrain = terrainEngine;
    this.group = new THREE.Group();
    this.group.name = "WeeklyLand_Pavilions";
    this.scene.add(this.group);

    this.pavilions = new Map();
    this.billboards = new Map();
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [];
    this._lastNight = null;
    this.archiveData = {
      plugins: { updated: "로딩 중", items: [] },
      news: { updated: "로딩 중", summary: "", items: [] },
      social: { updated: "로딩 중", items: [] },
      starboard: { updated: "로딩 중", items: [] },
      benchmarks: { updated: "로딩 중", shares: [], models: [] },
    };
  }

  async loadArchiveData() {
    const fetchJson = async (url) => {
      try {
        const res = await fetch(url, { cache: "no-cache" });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      }
    };

    const [pluginsJson, newsJson, socialJson, bmJson, starsSummaryJson] = await Promise.all([
      fetchJson("data/latest.json"),
      fetchJson("data/news_latest.json"),
      fetchJson("data/social_latest.json"),
      fetchJson("data/benchmarks_latest.json"),
      fetchJson("data/stars_summary.json"),
    ]);
    let starsMetaJson = starsSummaryJson?.meta || null;
    let starsLedgerJson = starsSummaryJson?.ledger || null;
    if (!starsMetaJson || !starsLedgerJson) {
      [starsMetaJson, starsLedgerJson] = await Promise.all([
        fetchJson("data/stars_meta.json"),
        fetchJson("data/stars_ledger.json"),
      ]);
    }

    if (pluginsJson) {
      const rising = (pluginsJson.rising || pluginsJson.items || []).map((p) => ({ ...p, _tier: "rising" }));
      const classic = (pluginsJson.classic || []).map((p) => ({ ...p, _tier: "classic" }));
      this.archiveData.plugins = {
        updated: pluginsJson.generated_at || pluginsJson.updated_at || "최신",
        items: [...rising, ...classic],
      };
    }

    if (newsJson) {
      this.archiveData.news = {
        updated: newsJson.version || (newsJson.generated_at || newsJson.date || "").slice(0, 10) || "최신",
        summary: newsJson.summary || newsJson.daily_summary_ko || "",
        items: newsJson.news || newsJson.items || newsJson.articles || [],
      };
    }

    if (socialJson) {
      this.archiveData.social = {
        updated: socialJson.date || socialJson.updated_at || "최신",
        items: socialJson.items || socialJson.posts || [],
      };
    }

    if (bmJson) {
      this.archiveData.benchmarks = {
        updated: (bmJson.updated_at || bmJson.date || "").slice(0, 10) || "최신",
        shares: bmJson.market_shares || bmJson.market_share || bmJson.shares || [],
        models: bmJson.model_benchmarks || bmJson.frontier_models || bmJson.models || [],
      };
    }

    if (starsMetaJson) {
      const metaEntries = Array.isArray(starsMetaJson)
        ? starsMetaJson
        : Object.entries(starsMetaJson.repos || starsMetaJson).map(([repo, v]) => ({ repo, ...v }));
      const ledgerRepos = (starsLedgerJson && typeof starsLedgerJson.repos === "object")
        ? starsLedgerJson.repos
        : (starsLedgerJson || {});
      const items = metaEntries
        .filter((e) => e && !e.gone && (e.repo || e.name))
        .map((e) => {
          const key = e.repo || e.name;
          const hist = ledgerRepos[key];
          let stars = Number(e.stars || e.stargazers_count || 0);
          let delta = Number(e.delta_7d || e.velocity_7d || 0);
          if (Array.isArray(hist) && hist.length) {
            const sorted = [...hist].filter((h) => h && h.date != null).sort((a, b) => String(a.date).localeCompare(String(b.date)));
            const last = sorted[sorted.length - 1];
            stars = Number(last?.stars ?? stars);
            const latestMs = Date.parse(last?.date || "");
            if (sorted.length >= 2 && Number.isFinite(latestMs)) {
              let best = null;
              let bestDays = 0;
              let minDiff = Infinity;
              for (let i = 0; i < sorted.length - 1; i += 1) {
                const s = sorted[i];
                const sMs = Date.parse(s.date || "");
                const days = Number.isFinite(sMs) ? Math.round((latestMs - sMs) / 86400000) : 0;
                if (days > 0 && Math.abs(days - 7) < minDiff) {
                  minDiff = Math.abs(days - 7);
                  best = s;
                  bestDays = days;
                }
              }
              if (best && bestDays > 0) {
                delta = Math.round(((stars - Number(best.stars || 0)) * 7) / bestDays);
              }
            }
          } else if (hist && typeof hist === "object") {
            const dates = Object.keys(hist).sort();
            if (dates.length) {
              const lastDate = dates[dates.length - 1];
              stars = Number(hist[lastDate] || stars);
              const latestMs = Date.parse(lastDate);
              if (dates.length >= 2 && Number.isFinite(latestMs)) {
                let bestDate = dates[0];
                let bestDays = Math.max(1, Math.round((latestMs - Date.parse(bestDate)) / 86400000));
                let minDiff = Math.abs(bestDays - 7);
                for (let i = 0; i < dates.length - 1; i += 1) {
                  const days = Math.round((latestMs - Date.parse(dates[i])) / 86400000);
                  if (days > 0 && Math.abs(days - 7) < minDiff) {
                    minDiff = Math.abs(days - 7);
                    bestDate = dates[i];
                    bestDays = days;
                  }
                }
                delta = Math.round(((stars - Number(hist[bestDate] || stars)) * 7) / bestDays);
              }
            }
          }
          return {
            repo: key,
            name: e.name || key.split("/").pop() || key,
            description: e.desc_ko || e.description_ko || e.description || "",
            category: e.category || e.language || "AI OSS",
            stars,
            delta,
            url: e.url || `https://github.com/${key}`,
          };
        })
        .sort((a, b) => b.delta - a.delta || b.stars - a.stars)
        .slice(0, 40);

      this.archiveData.starboard = {
        updated: starsMetaJson?.updated_date || starsMetaJson?.generated_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        items,
      };
    }

    this.refreshMegaBillboards();
    return this.archiveData;
  }

  getLiveParkHighlights() {
    const topPlugin = this.archiveData.plugins.items[0];
    const topNews = this.archiveData.news.items[0];
    const topModel = this.archiveData.benchmarks.models[0];
    const topSocial = this.archiveData.social.items[0];
    const topStar = this.archiveData.starboard.items[0];

    const headline = topNews?.title_ko || topNews?.headline || "위클리랜드 AI 테마파크 그랜드 오픈";
    const sub = topPlugin
      ? `플러그인 #1: ${topPlugin.name} (+${Number(topPlugin.velocity_7d || 0).toLocaleString()}★)`
      : topStar
      ? `스타보드 #1: ${topStar.name} (${topStar.stars.toLocaleString()}★)`
      : "인기 플러그인 · AI 뉴스 · 스타보드 · 벤치마크 실시간 연동";
    const metricLine = topModel
      ? `CODING #1: ${topModel.model} (${topModel.arena_coding_elo || topModel.arena_elo || "—"} Elo)`
      : "FRONTIER BENCHMARK DROP TOWER";

    const guestLines = [
      topPlugin ? `여의도 전광판 1위: ${topPlugin.name} (+${Number(topPlugin.velocity_7d || 0).toLocaleString()}★)` : "강남에서 잠실까지 서울 그랑프리 10게이트!",
      topNews ? `강남 COEX 뉴스: "${String(topNews.title_ko || "").slice(0, 22)}..."` : "COEX AI 뉴스 전광판에서 최신 브리핑을 확인하세요!",
      topModel ? `잠실 벤치마크 #1: ${topModel.model} (${topModel.arena_coding_elo || topModel.arena_elo || "—"} Elo)` : "서울 지하철 2호선 43개 전체 역 운행 중!",
      topSocial ? `광화문 소셜 핫픽: ${topSocial.author}` : "G 키로 서울 그랑프리 타임어택에 도전해 보세요!",
      "2호선 운전 시뮬레이터에서 Q 키로 객실 시점을 체험하세요!",
    ];

    return { headline, sub, metricLine, guestLines };
  }

  syncAll(pavilionsList) {
    this._clear();
    for (const def of pavilionsList || []) {
      this._buildPavilion(def);
    }
    this._buildMegaBillboards();
    this.refreshMegaBillboards();
  }

  _clear() {
    while (this.group.children.length > 0) {
      const ch = this.group.children.pop();
      safeDisposeObjectTree(ch);
    }
    this.pavilions.clear();
    this.billboards.clear();
    this.interactiveSpots = [];
    this.pickables = [];
    this.nightLights = [];
    this._lastNight = null;
  }

  _buildPavilion(def) {
    const root = new THREE.Group();
    const gy = this.terrain ? Math.max(this.terrain.waterLevel + 0.15, this.terrain.getHeightAt(def.x, def.z)) : 0;
    root.position.set(def.x, gy, def.z);
    root.rotation.y = def.rotY || 0;
    this.group.add(root);

    const accent = new THREE.Color(def.accent || "#ff7657");
    const graniteMat = new THREE.MeshStandardMaterial({ color: 0xb4afa7, roughness: 0.82, metalness: 0.06 });
    const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.34, metalness: 0.78, envMapIntensity: 1.3 });
    const brushedAluMat = new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.28, metalness: 0.72, envMapIntensity: 1.45 });
    const curtainGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x162b42,
      roughness: 0.08,
      metalness: 0.24,
      clearcoat: 1.0,
      envMapIntensity: 1.9,
    });
    const accentLedMat = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: accent,
      emissiveIntensity: 0.78,
      roughness: 0.18,
      metalness: 0.25,
    });
    const facadeMat = getArchitecturalPBRMaterial(def.archiveKey === "news" ? "granite_stone" : "luxury_mall");
    this.nightLights.push(accentLedMat);

    // Deep underground granite foundation + stepped modern Seoul plaza plinth
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(10.0, 2.8, 8.4), graniteMat);
    skirt.position.y = -1.35;
    skirt.receiveShadow = true;
    root.add(skirt);

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.55, 8.0), graniteMat);
    plinth.position.y = 0.275;
    plinth.receiveShadow = true;
    root.add(plinth);

    // Architectural PBR glass & aluminum pavilion hall
    const body = new THREE.Mesh(new THREE.BoxGeometry(8.4, 4.3, 6.4), facadeMat);
    body.position.y = 2.7;
    body.castShadow = true;
    body.receiveShadow = true;
    root.add(body);

    // Brushed aluminum corner mullions & cantilever canopy
    for (const sx of [-4.15, 4.15]) {
      for (const sz of [-3.15, 3.15]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.5, 0.28), darkSteelMat);
        col.position.set(sx, 2.75, sz);
        root.add(col);
      }
    }
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.36, 7.6), brushedAluMat);
    canopy.position.set(0, 4.95, 0.35);
    canopy.castShadow = true;
    root.add(canopy);

    const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(9.26, 0.14, 7.66), accentLedMat);
    ledStrip.position.set(0, 4.74, 0.35);
    root.add(ledStrip);

    // Contemporary glass skylight / steel crown tailored by archive domain
    if (def.archiveKey === "benchmarks") {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(3.3, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.45), curtainGlassMat);
      dome.position.y = 5.1;
      root.add(dome);
    } else if (def.archiveKey === "news") {
      const vault = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 8.2, 20, 1, false, 0, Math.PI), curtainGlassMat);
      vault.rotation.z = Math.PI * 0.5;
      vault.position.y = 5.05;
      root.add(vault);
    } else {
      const skylight = new THREE.Mesh(new THREE.BoxGeometry(6.8, 1.05, 5.2), curtainGlassMat);
      skylight.position.y = 5.65;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.18, 5.6), darkSteelMat);
      cap.position.y = 6.24;
      root.add(skylight, cap);
    }

    // Modern reflective glass entrance vestibule
    const portal = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.0, 0.3), curtainGlassMat);
    portal.position.set(0, 2.05, 3.24);
    const portalFrame = new THREE.Mesh(new THREE.BoxGeometry(3.5, 3.2, 0.24), darkSteelMat);
    portalFrame.position.set(0, 2.1, 3.2);
    root.add(portalFrame, portal);

    const signTex = this._makeMarqueeTexture(def.title, def.archiveKey.toUpperCase(), def.accent || "#ff7657");
    const marquee = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.25), new THREE.MeshBasicMaterial({ map: signTex }));
    marquee.position.set(0, 4.05, 3.3);
    root.add(marquee);

    root.traverse((obj) => {
      if (obj.isMesh && !obj.userData.isToonOutline) {
        obj.userData = { pickKind: "pavilion", id: def.id, archiveKey: def.archiveKey, title: def.title };
        this.pickables.push(obj);
      }
    });

    this.interactiveSpots.push({
      kind: "pavilion",
      archiveKey: def.archiveKey,
      label: `${def.title} 대시보드 열기`,
      pos: root.position.clone(),
      radius: 9.5,
    });
    this.pavilions.set(def.archiveKey, { def, root, pos: root.position.clone() });
  }

  /**
   * Builds 5 giant interactive urban LED Mega-Billboards (1 per AI Weekly tab) in realistic steel PBR!
   */
  _buildMegaBillboards() {
    for (const spec of MEGA_BILLBOARD_SPECS) {
      const root = new THREE.Group();
      const gy = this.terrain ? Math.max(this.terrain.waterLevel + 0.15, this.terrain.getHeightAt(spec.x, spec.z)) : 0;
      root.position.set(spec.x, gy, spec.z);
      root.rotation.y = spec.rotY;
      this.group.add(root);

      const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.78, envMapIntensity: 1.3 });
      const concreteMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85, metalness: 0.08 });
      const kioskMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35, metalness: 0.55 });
      const accentColor = new THREE.Color(spec.accent);
      const neonMat = new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.85,
        roughness: 0.2,
        metalness: 0.3,
      });
      this.nightLights.push(neonMat);

      // Twin structural steel support pylons with reinforced concrete pedestals
      for (const px of [-9.5, 9.5]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.82, 19.8, 12), frameMat);
        leg.position.set(px, 6.1, 0);
        leg.castShadow = true;
        root.add(leg);

        const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.65, 2.8, 12), concreteMat);
        pad.position.set(px, -0.6, 0);
        root.add(pad);
      }

      // Giant brushed-steel digital LED casing (24m x 12m)
      const casing = new THREE.Mesh(new THREE.BoxGeometry(24.4, 12.2, 1.1), frameMat);
      casing.position.set(0, 18.2, 0);
      casing.castShadow = true;
      root.add(casing);

      // Sleek architectural LED accent trim bars
      const barTop = new THREE.Mesh(new THREE.BoxGeometry(24.8, 0.38, 1.3), neonMat);
      barTop.position.set(0, 24.4, 0);
      root.add(barTop);
      const barBot = new THREE.Mesh(new THREE.BoxGeometry(24.8, 0.38, 1.3), neonMat);
      barBot.position.set(0, 12.0, 0);
      root.add(barBot);

      // Front interactive steel digital kiosk at ground level
      const consoleSkirt = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.6, 2.2), concreteMat);
      consoleSkirt.position.set(0, -1.2, 2.2);
      root.add(consoleSkirt);

      const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.2, 1.5), kioskMat);
      consoleBox.position.set(0, 1.1, 2.2);
      root.add(consoleBox);

      const btnGlow = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 0.32), neonMat);
      btnGlow.position.set(0, 1.65, 2.95);
      root.add(btnGlow);

      // Dynamic LED CanvasTexture
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 460;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;

      const screen = new THREE.Mesh(new THREE.PlaneGeometry(23.0, 11.0), new THREE.MeshBasicMaterial({ map: tex }));
      screen.position.set(0, 18.2, 0.62);
      root.add(screen);

      root.traverse((obj) => {
        if (obj.isMesh && !obj.userData.isToonOutline) {
          obj.userData = {
            pickKind: "mega_billboard",
            archiveKey: spec.key,
            title: `${spec.title} 메가 전광판`,
          };
          this.pickables.push(obj);
        }
      });

      this.interactiveSpots.push({
        kind: "mega_billboard",
        archiveKey: spec.key,
        label: `${spec.title} 전광판 대시보드 열기`,
        pos: root.position.clone().add(new THREE.Vector3(0, 0, 4)),
        radius: 15,
      });

      this.billboards.set(spec.key, { spec, root, canvas, tex, pos: root.position.clone() });
    }
  }

  refreshMegaBillboards() {
    for (const [key, rec] of this.billboards.entries()) {
      const lines = this._getTabBoardLines(key);
      this._paintMegaBoard(rec.canvas, rec.spec, lines);
      rec.tex.needsUpdate = true;
    }
  }

  _getTabBoardLines(key) {
    if (key === "plugins") {
      const items = this.archiveData.plugins.items.slice(0, 3);
      return items.length
        ? items.map((p, i) => `#${i + 1} ${p.name}  (+${Number(p.velocity_7d || 0).toLocaleString()}★ / 7d)`)
        : ["인기 플러그인 실시간 데이터를 불러오는 중…"];
    }
    if (key === "news") {
      const items = this.archiveData.news.items.slice(0, 3);
      return items.length
        ? items.map((n, i) => `#${i + 1} ${String(n.title_ko || n.headline || "").slice(0, 34)}`)
        : ["AI 뉴스 실시간 브리핑을 불러오는 중…"];
    }
    if (key === "social") {
      const items = this.archiveData.social.items.slice(0, 3);
      return items.length
        ? items.map((s, i) => `#${i + 1} [${String(s.platform || "").toUpperCase()}] ${s.author}: ${String(s.title_ko || "").slice(0, 24)}`)
        : ["소셜 피드를 불러오는 중…"];
    }
    if (key === "starboard") {
      const items = this.archiveData.starboard.items.slice(0, 3);
      return items.length
        ? items.map((s, i) => `#${i + 1} ${s.name}  ★${s.stars.toLocaleString()} (+${s.delta.toLocaleString()})`)
        : ["스타보드 급상승 리포지토리를 불러오는 중…"];
    }
    const models = this.archiveData.benchmarks.models.slice(0, 3);
    return models.length
      ? models.map((m, i) => `#${i + 1} ${m.model}  (${m.arena_coding_elo || m.arena_elo || "—"} Elo)`)
      : ["프론티어 LLM 벤치마크를 불러오는 중…"];
  }

  _paintMegaBoard(canvas, spec, lines) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#0b1222");
    grad.addColorStop(1, "#18243f");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = spec.accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.fillStyle = spec.accent;
    ctx.font = "700 26px monospace";
    ctx.fillText(`AI WEEKLY · ${spec.kicker}`, 46, 68);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 44px sans-serif";
    ctx.fillText(`${spec.title} 라이브 보드`, 46, 128);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 28px sans-serif";
    lines.forEach((line, idx) => {
      ctx.fillText(line.slice(0, 44), 46, 206 + idx * 58);
    });

    // Bottom CTA button graphic
    ctx.fillStyle = spec.accent;
    ctx.fillRect(46, 378, 360, 52);
    ctx.fillStyle = "#0b1222";
    ctx.font = "700 24px sans-serif";
    ctx.fillText("클릭 / [E] 대시보드 열기 →", 72, 412);
  }

  _makeMarqueeTexture(title, kicker, accentHex) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 104;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 512, 104);
    ctx.fillStyle = accentHex;
    ctx.fillRect(0, 0, 512, 10);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "700 32px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(title, 256, 56);
    ctx.fillStyle = accentHex;
    ctx.font = "600 18px monospace";
    ctx.fillText(`${kicker} PAVILION · CLICK TO OPEN`, 256, 86);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  findNearestInteractable(worldPos) {
    let best = null;
    let bestDist = Infinity;
    for (const spot of this.interactiveSpots) {
      const d = Math.hypot(worldPos.x - spot.pos.x, worldPos.z - spot.pos.z);
      if (d <= spot.radius && d < bestDist) {
        bestDist = d;
        best = spot;
      }
    }
    return best;
  }

  getPavilionPosition(archiveKey) {
    return (
      this.billboards.get(archiveKey)?.pos?.clone() ||
      this.pavilions.get(archiveKey)?.pos?.clone() ||
      new THREE.Vector3(0, 0, -100)
    );
  }

  update(isNight, cameraPos = null) {
    if (this._lastNight !== isNight) {
      this._lastNight = isNight;
      const inten = isNight ? 1.55 : 0.4;
      for (const mat of this.nightLights) {
        mat.emissiveIntensity = inten;
      }
    }
    if (cameraPos) {
      const cx = cameraPos.x;
      const cz = cameraPos.z;
      const maxSq = 680 * 680;
      for (const ch of this.group.children) {
        const dx = cx - ch.position.x;
        const dz = cz - ch.position.z;
        ch.visible = dx * dx + dz * dz <= maxSq;
      }
    }
  }

  dispose() {
    this._clear();
    this.scene.remove(this.group);
  }
}
