import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

function weeklylandDevSavePlugin() {
  return {
    name: 'weeklyland-dev-save',
    configureServer(server) {
      server.middlewares.use('/__weeklyland/save', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size <= 2 * 1024 * 1024) chunks.push(chunk);
        });
        req.on('end', () => {
          if (size > 2 * 1024 * 1024) {
            res.statusCode = 413;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
            return;
          }
          try {
            const raw = Buffer.concat(chunks).toString('utf8');
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.coasters)) {
              throw new Error('Invalid park_world schema');
            }
            const outPath = resolve(__dirname, 'site/public/data/park_world.json');
            const tmpPath = `${outPath}.tmp`;
            fs.writeFileSync(tmpPath, JSON.stringify(parsed, null, 2), 'utf8');
            fs.renameSync(tmpPath, outPath);
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, path: 'site/public/data/park_world.json' }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
          }
        });
      });
    },
  };
}

function adminDevMetricsPlugin() {
  return {
    name: 'aiweekly-admin-dev-metrics',
    configureServer(server) {
      server.middlewares.use('/__admin/metrics', (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }
        const filePath = resolve(__dirname, '.tmp/admin_analytics.json');
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        if (!fs.existsSync(filePath)) {
          res.statusCode = 200;
          res.end(JSON.stringify({ ok: false, exists: false, message: 'No local snapshot (.tmp/admin_analytics.json)' }));
          return;
        }
        try {
          const data = fs.readFileSync(filePath, 'utf8');
          res.statusCode = 200;
          res.end(data);
        } catch (err) {
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: String(err?.message || err) }));
        }
      });
    },
  };
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonLd(obj) {
  return `<script type="application/ld+json">\n${JSON.stringify(obj, null, 2).replace(/</g, '\\u003c')}\n</script>`;
}

function readPublicJson(filename) {
  try {
    const p = resolve(__dirname, 'site/public/data', filename);
    if (!fs.existsSync(p)) return null;
    return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * 빌드 타임에 정적 HTML 요약(SSR 스냅샷)과 구조화 데이터(ItemList/FAQPage JSON-LD)를 주입합니다.
 * JS를 실행하지 않는 검색·AI 크롤러(Googlebot, Naver Yeti, PerplexityBot 등)가
 * 1차 원천 데이터를 원문 HTML에서 직접 인덱싱할 수 있으며, 브라우저 하이드레이션 시 기존 앱이 자연스럽게 대체합니다.
 */
function seoPrerenderPlugin() {
  return {
    name: 'aiweekly-seo-prerender',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!ctx.bundle) return html;
        const page = String(ctx.filename || '').replace(/\\/g, '/').split('/').pop();

        if (page === 'index.html') {
          const data = readPublicJson('latest.json');
          if (!data) return html;
          const rising = (data.rising || []).slice(0, 12);
          const classic = (data.classic || []).slice(0, 8);
          const all = [...rising, ...classic];
          const updated = escapeHtml(data.generated || data.generated_at || '');
          const itemsHtml = all.map((it) => {
            const url = escapeHtml(it.official_url || it.repo_url || `https://github.com/${it.id}`);
            const title = escapeHtml(it.title_ko || it.name || it.id);
            const sum = escapeHtml((it.summary_ko || it.catchphrase || '').slice(0, 140));
            const stars = Number(it.stars || 0).toLocaleString('en-US');
            const v7d = Number(it.velocity_7d || 0);
            const delta = v7d > 0 ? ` (+${v7d.toLocaleString('en-US')}/wk)` : '';
            return `<li><a href="${url}" rel="noopener">${title}</a><div>★ ${stars}${delta} · ${escapeHtml(it.category || '')}</div><p>${sum}</p></li>`;
          }).join('');
          const snapshot = `<section class="ssr-snapshot" aria-label="주간 인기 플러그인 요약"><h2>이번 주 뜨는 · 이미 유명한 Claude Code 도구 (${updated} 기준)</h2><ul>${itemsHtml}</ul></section>`;
          const itemListLd = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: `AI위클리 주간 Claude Code 도구 인덱스 (${data.generated || ''})`,
            numberOfItems: all.length,
            itemListElement: all.map((it, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: it.title_ko || it.name || it.id,
              url: it.official_url || it.repo_url || `https://github.com/${it.id}`,
            })),
          });
          const faqLd = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: [
              {
                '@type': 'Question',
                name: 'AI위클리는 어떤 도구와 데이터를 추적하나요?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'GitHub과 9개 개발자·소셜 커뮤니티에서 Claude Code 에이전트·스킬·하네스·MCP 주간 트렌드, 600개 이상 오픈소스 스타보드, 일일 AI 뉴스, 3출처 평균 AI 점유율 및 프론티어 LLM 벤치마크를 추적합니다.',
                },
              },
              {
                '@type': 'Question',
                name: '데이터 갱신 주기는 어떻게 되나요?',
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: 'AI 뉴스·소셜 피드·오픈소스 스타보드는 평일 매일 갱신하며, 주간 인기 플러그인 인덱스와 AI 점유율·성능 벤치마크는 매주 갱신합니다.',
                },
              },
            ],
          });
          return html
            .replace(/<div class="(?:pl-)?grid" id="grid">[\s\S]*?<\/div>(?=\s*<\/div>\s*<\/main>|\s*<\/main>)/, `<div class="pl-grid" id="grid">${snapshot}</div>`)
            .replace('</head>', `${itemListLd}\n${faqLd}\n</head>`);
        }

        if (page === 'news.html') {
          const data = readPublicJson('news_latest.json');
          if (!data || !Array.isArray(data.news)) return html;
          const items = data.news.slice(0, 18);
          const listHtml = items.map((n) => {
            const url = escapeHtml(n.url || '#');
            const title = escapeHtml(n.title_ko || n.title || '');
            const src = escapeHtml(n.source || n.platform || '');
            const sum = escapeHtml((n.summary_ko || '').replace(/\s+/g, ' ').slice(0, 220));
            return `<li><a href="${url}" rel="noopener">${title}</a><div>${src} · ${escapeHtml(n.publish_date || '')}</div><p>${sum}</p></li>`;
          }).join('');
          const snapshot = `<section class="ssr-snapshot" aria-label="일일 AI 뉴스 요약"><h2>${escapeHtml(data.summary || '오늘의 AI 기술 신호')}</h2><ul>${listHtml}</ul></section>`;
          const ld = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: `AI위클리 일일 AI 뉴스 (${data.version || ''})`,
            numberOfItems: items.length,
            itemListElement: items.map((n, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              item: {
                '@type': 'NewsArticle',
                headline: n.title_ko || n.title || '',
                url: n.url || 'https://ldk-hub.github.io/ai-weekly/news',
                datePublished: n.publish_date || data.generated_at,
                inLanguage: 'ko-KR',
              },
            })),
          });
          return html
            .replace(/<div id="news-feed-container"[^>]*>[\s\S]*?<\/div>\s*<\/div>\s*<\/main>/, `<div id="news-feed-container" aria-live="polite">${snapshot}</div>\n  </main>`)
            .replace('</head>', `${ld}\n</head>`);
        }

        if (page === 'social.html') {
          const data = readPublicJson('social_latest.json');
          if (!data || !Array.isArray(data.items)) return html;
          const items = data.items.slice(0, 15);
          const listHtml = items.map((s) => {
            const url = escapeHtml(s.url || '#');
            const title = escapeHtml(s.title_ko || (s.text || '').slice(0, 90));
            const author = escapeHtml(s.author || '');
            const plat = escapeHtml(s.platform || '');
            return `<li><a href="${url}" rel="noopener">${title}</a><div>${plat} · ${author}</div></li>`;
          }).join('');
          const snapshot = `<section class="ssr-snapshot" aria-label="AI 소셜 피드 요약"><h2>최신 AI 소셜 피드 (${escapeHtml(data.date || '')})</h2><ul>${listHtml}</ul></section>`;
          const ld = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: `AI위클리 소셜 피드 (${data.date || ''})`,
            numberOfItems: items.length,
            itemListElement: items.map((s, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: s.title_ko || (s.text || '').slice(0, 80),
              url: s.url || 'https://ldk-hub.github.io/ai-weekly/social',
            })),
          });
          return html
            .replace(/<section id="social-list"[^>]*>[\s\S]*?<\/section>/, `<section id="social-list" class="social-feed" aria-live="polite">${snapshot}</section>`)
            .replace('</head>', `${ld}\n</head>`);
        }

        if (page === 'starboard.html') {
          const data = readPublicJson('stars_summary.json');
          const reposMap = data?.meta?.repos || {};
          const ledger = data?.ledger || {};
          const rows = Object.keys(reposMap)
            .filter((id) => !reposMap[id]?.gone && Array.isArray(ledger[id]) && ledger[id].length > 0)
            .map((id) => {
              const { lastStars, delta7d } = computeDateNormalizedDelta7d(ledger[id]);
              return { id, stars: lastStars, delta: delta7d, desc: reposMap[id].desc_ko || reposMap[id].description || '' };
            })
            .sort((a, b) => b.delta - a.delta || b.stars - a.stars)
            .slice(0, 20);
          if (!rows.length) return html;
          const listHtml = rows.map((r) => `<li><a href="https://github.com/${escapeHtml(r.id)}" rel="noopener">${escapeHtml(r.id)}</a><div>★ ${r.stars.toLocaleString('en-US')} (+${r.delta.toLocaleString('en-US')})</div><p>${escapeHtml(r.desc.slice(0, 120))}</p></li>`).join('');
          const snapshot = `<section class="ssr-snapshot" aria-label="스타보드 상위 리포지토리"><h2>급성장 오픈소스 스타보드 Top 20 (${escapeHtml(data.updated_date || '')})</h2><ul>${listHtml}</ul></section>`;
          const ld = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: `AI위클리 스타보드 급성장 Top 20 (${data.updated_date || ''})`,
            numberOfItems: rows.length,
            itemListElement: rows.map((r, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: r.id,
              url: `https://github.com/${r.id}`,
            })),
          });
          return html
            .replace(/<div id="starboard-container">[\s\S]*?<\/div>\s*<\/div>\s*<\/main>/, `<div id="starboard-container">${snapshot}</div>\n  </main>`)
            .replace('</head>', `${ld}\n</head>`);
        }

        if (page === 'benchmarks.html') {
          const data = readPublicJson('benchmarks_latest.json');
          if (!data) return html;
          const shares = (data.market_shares || []).slice(0, 6);
          const models = (data.model_benchmarks || []).slice(0, 15);
          const shareRows = shares.map((s) => `<tr><td>${escapeHtml(s.name)}</td><td>${escapeHtml(s.provider)}</td><td>${Number(s.share_pct || 0).toFixed(1)}%</td></tr>`).join('');
          const modelRows = models.map((m) => `<tr><td>${escapeHtml(m.model)}</td><td>${escapeHtml(m.provider)}</td><td>${m.composite_score != null ? Number(m.composite_score).toFixed(1) : '-'}</td><td>${m.arena_elo ?? '-'}</td></tr>`).join('');
          const snapshot = `<section class="ssr-snapshot" aria-label="AI 점유율 및 프론티어 성능 요약"><h2>AI 서비스 3출처 평균 점유율 (${escapeHtml((data.updated_at || '').slice(0, 10))})</h2><table><thead><tr><th>서비스</th><th>제공사</th><th>점유율</th></tr></thead><tbody>${shareRows}</tbody></table><h2>프론티어 LLM 성능 리더보드 Top ${models.length}</h2><table><thead><tr><th>모델</th><th>제공사</th><th>종합점수</th><th>LMArena Elo</th></tr></thead><tbody>${modelRows}</tbody></table></section>`;
          const ld = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            name: `AI위클리 프론티어 LLM 리더보드 (${(data.updated_at || '').slice(0, 10)})`,
            numberOfItems: models.length,
            itemListElement: models.map((m, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              name: `${m.model} (${m.provider})`,
            })),
          });
          return html
            .replace(/<div id="benchmarks-container">[\s\S]*?<\/div>\s*<\/div>\s*<\/main>/, `<div id="benchmarks-container">${snapshot}</div>\n  </main>`)
            .replace('</head>', `${ld}\n</head>`);
        }

        if (page === 'briefing.html') {
          const news = readPublicJson('news_latest.json');
          const latest = readPublicJson('latest.json');
          const bm = readPublicJson('benchmarks_latest.json');
          const topNews = (news?.news || []).slice(0, 4);
          const topTools = (latest?.rising || []).slice(0, 3);
          const listHtml = [
            ...topNews.map((n) => `<li><a href="${escapeHtml(n.url || '#')}" rel="noopener">${escapeHtml(n.title_ko || n.headline || '')}</a></li>`),
            ...topTools.map((t) => `<li><a href="${escapeHtml(t.repo_url || t.official_url || `https://github.com/${t.id}`)}" rel="noopener">${escapeHtml(t.title_ko || t.name || t.id)}</a></li>`),
          ].join('');
          const snapshot = `<section class="ssr-snapshot" aria-label="오늘의 AI위클리 30초 브리핑"><h2>오늘의 AI 핵심 신호 브리핑 (${escapeHtml((news?.version || '').replace(/^v/, ''))})</h2><ul>${listHtml}</ul></section>`;
          const ld = safeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: 'AI위클리 — 오늘의 30초 브리핑',
            url: 'https://ldk-hub.github.io/ai-weekly/briefing',
            inLanguage: 'ko-KR',
            description: news?.summary || '오늘의 AI 뉴스, 프론티어 모델, 급상승 개발 도구 통합 30초 브리핑',
            numberOfItems: topNews.length + topTools.length + (bm?.model_benchmarks?.length || 0),
          });
          return html
            .replace('<div id="briefing-root">', `<div id="briefing-root">${snapshot}`)
            .replace('</head>', `${ld}\n</head>`);
        }

        if (page === 'sanctuary.html') {
          const osm = readPublicJson('seoul_osm_world.json');
          let provenanceCount = 41;
          try {
            const provPath = resolve(__dirname, 'site/public/models/ASSET_PROVENANCE.json');
            if (fs.existsSync(provPath)) {
              const prov = JSON.parse(fs.readFileSync(provPath, 'utf8'));
              if (Array.isArray(prov?.assets)) provenanceCount = prov.assets.length;
            }
          } catch {}
          const bldgCount = Array.isArray(osm?.buildings) ? osm.buildings.length : 12914;
          const roadCount = Array.isArray(osm?.roads) ? osm.roads.length : 29252;
          const l2Stations = Array.isArray(osm?.line2?.stations) ? osm.line2.stations.length : 43;
          const snapshot = `<section class="ssr-snapshot" aria-label="위클리 서울 3D 오픈월드 요약"><h2>위클리 서울 3D 오픈월드 &amp; 서울 그랑프리 타임어택</h2><p>4600m 실사 PBR 스케일의 서울 도심을 웹 브라우저에서 즉시 주행하는 3D 오픈월드입니다. 실측 OpenStreetMap 건물 ${bldgCount.toLocaleString('en-US')}동, 도로 세그먼트 ${roadCount.toLocaleString('en-US')}개, 한강 교량 18개, 서울 지하철 2호선 ${l2Stations}개 전체 역(1·5·9호선 포함), 블렌더(Blender 5.3) PBR 차량 6종, AI 트래픽 44대, 검증된 3D/오디오 에셋 ${provenanceCount}종을 수록했습니다.</p><ul><li><strong>서울 그랑프리 타임어택 (10게이트)</strong>: 강남역 → 역삼 → 선릉 → 삼성 COEX → 잠실종합운동장 → 잠실 롯데월드타워 → 올림픽공원 → 신논현을 잇는 10개 체크포인트와 6개 터보 부스트 패드</li><li><strong>차량 3C 조작</strong>: WASD/방향키 주행, Q 핸드브레이크 드리프트(탈출 미니부스트), Shift 니트로 부스터, Space 유압 점프·2단 점프, C 차량 교체, H 경적·교감 인사, G 그랑프리 시작</li><li><strong>주요 랜드마크</strong>: 롯데월드타워(555m), 삼성 COEX, 여의도 63스퀘어·파크원·더현대 서울, 광화문·경복궁, 남산 N서울타워, 성수·서울숲, 홍대·신촌, 영등포·노량진</li></ul></section>`;
          return html.replace('<main id="main">', `<main id="main">\n${snapshot}`);
        }

        return html;
      },
    },
  };
}

function removeDirSafe(dirPath) {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = resolve(dirPath, entry.name);
    if (entry.isDirectory()) removeDirSafe(full);
    else fs.unlinkSync(full);
  }
  fs.rmdirSync(dirPath);
}

function safeCleanOutDirPlugin() {
  let outDir = null;
  let isBuild = false;
  return {
    name: 'aiweekly-safe-clean-outdir',
    configResolved(config) {
      isBuild = config.command === 'build';
      outDir = resolve(config.root, config.build.outDir);
    },
    buildStart() {
      // Windows OneDrive + Node 24 환경에서 fs.rmSync({ recursive: true }) 및 Vite emptyOutDir:true의
      // 네이티브 크래시(0xC0000409)를 우회하기 위해 readdirSync+unlinkSync+rmdirSync로 안전 정리
      if (!isBuild || !outDir || !outDir.startsWith(__dirname) || outDir === __dirname) return;
      removeDirSafe(outDir);
    },
  };
}

function computeDateNormalizedDelta7d(hist = []) {
  const sorted = [...hist]
    .filter((h) => h && h.date != null)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  if (!sorted.length) return { sorted: [], lastStars: 0, delta7d: 0 };
  const last = sorted[sorted.length - 1];
  const lastStars = Number(last.stars || 0);
  if (sorted.length < 2) return { sorted, lastStars, delta7d: 0 };
  const latestMs = Date.parse(last.date);
  let best = null;
  let bestDays = 0;
  let minDiff = Infinity;
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const s = sorted[i];
    const days = Number.isFinite(latestMs) && Number.isFinite(Date.parse(s.date))
      ? Math.round((latestMs - Date.parse(s.date)) / 86400000)
      : 0;
    if (days > 0 && Math.abs(days - 7) < minDiff) {
      minDiff = Math.abs(days - 7);
      best = s;
      bestDays = days;
    }
  }
  const prevStars = best ? Number(best.stars || 0) : Number(sorted[0].stars || 0);
  const delta7d = best && bestDays > 0
    ? Math.round(((lastStars - prevStars) * 7) / bestDays)
    : Math.max(0, lastStars - prevStars);
  return { sorted, lastStars, delta7d };
}

function buildBriefingStarsTop() {
  const data = readPublicJson('stars_summary.json');
  const reposMap = data?.meta?.repos || {};
  const ledger = data?.ledger || {};
  const allIds = Object.keys(ledger);
  let activeCount = 0;
  let goneCount = 0;
  const rows = [];

  for (const id of allIds) {
    const repoMeta = reposMap[id];
    if (!repoMeta || repoMeta.gone) {
      if (repoMeta?.gone) goneCount += 1;
      continue;
    }
    const hist = ledger[id];
    if (!Array.isArray(hist) || hist.length === 0) continue;
    activeCount += 1;
    if (hist.length < 2) continue;
    const { sorted, lastStars, delta7d } = computeDateNormalizedDelta7d(hist);
    const recent = sorted.slice(-14);
    rows.push({
      id,
      stars: lastStars,
      delta_7d: delta7d,
      desc: String(repoMeta.desc_ko || repoMeta.description || '').slice(0, 180),
      language: repoMeta.language || '',
      owner_avatar: repoMeta.owner_avatar || '',
      pushed_at: repoMeta.pushed_at || '',
      spark: recent.map((p) => Number(p.stars || 0)),
      dates: recent.map((p) => String(p.date || '')),
    });
  }

  rows.sort((a, b) => b.delta_7d - a.delta_7d || b.stars - a.stars);
  return {
    generated_at: data?.generated_at || data?.meta?.generated_at || null,
    updated_date: data?.updated_date || data?.meta?.updated_date || null,
    active_count: activeCount,
    gone_count: goneCount,
    top: rows.slice(0, 10),
  };
}

function briefingStarsTopPlugin() {
  return {
    name: 'aiweekly-briefing-stars-top',
    configureServer(server) {
      server.middlewares.use('/data/briefing_stars_top.json', (req, res) => {
        if (req.method !== 'GET') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const payload = buildBriefingStarsTop();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(JSON.stringify(payload));
      });
    },
    generateBundle() {
      const payload = buildBriefingStarsTop();
      this.emitFile({
        type: 'asset',
        fileName: 'data/briefing_stars_top.json',
        source: JSON.stringify(payload),
      });
    },
  };
}

export default defineConfig({
  base: './',
  root: 'site',
  publicDir: 'public',
  plugins: [safeCleanOutDirPlugin(), tailwindcss({ optimize: false }), weeklylandDevSavePlugin(), adminDevMetricsPlugin(), briefingStarsTopPlugin(), seoPrerenderPlugin()],
  build: {
    outDir: '../dist',
    emptyOutDir: false,
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      input: {
        main: resolve(__dirname, 'site/index.html'),
        briefing: resolve(__dirname, 'site/briefing.html'),
        news: resolve(__dirname, 'site/news.html'),
        starboard: resolve(__dirname, 'site/starboard.html'),
        benchmarks: resolve(__dirname, 'site/benchmarks.html'),
        social: resolve(__dirname, 'site/social.html'),
        sanctuary: resolve(__dirname, 'site/sanctuary.html'),
        admin: resolve(__dirname, 'site/admin.html'),
      },
      output: {
        codeSplitting: {
          includeDependenciesRecursively: false,
          groups: [
            {
              name: 'vendor-three-addons',
              priority: 30,
              test: /node_modules[\\/](?:three[\\/]examples[\\/]|three-mesh-bvh[\\/])/,
            },
            {
              name: 'vendor-three',
              priority: 25,
              test: /node_modules[\\/]three[\\/]/,
            },
            {
              name: 'vendor-trystero',
              priority: 20,
              test: /node_modules[\\/](?:trystero|@trystero-p2p)[\\/]/,
            },
            {
              name: 'vendor',
              priority: 10,
              test: /node_modules[\\/]/,
            },
            {
              name: 'sanctuary-core',
              priority: 18,
              test: /site[\\/]src[\\/]pages[\\/]weeklyland[\\/](?:SeoulMapData|SeoulSubwaySim|CarCollision|ParkThemeStages|PixelArt3D|ToonMaterials|RealisticPBRMaterials|SeoulTextureAtlas|SeoulEmissiveAtlas|PlanarWaterReflector|VolumetricLightEngine|SanctuaryParticleSystem|SeoulPostFXPasses|SeoulRoadGeometry|ParkWorldState|ParkAudioEngine|ParkCameraRig|ParkPublisher|GuestHudController|PavilionDashboard|SeoulMinimap)\.js$/,
            },
            {
              name: 'sanctuary-seoul-world',
              priority: 16,
              test: /site[\\/]src[\\/]pages[\\/]weeklyland[\\/](?:SeoulUrbanBlocks|SeoulOSMBuilder|SeoulHDDistrictBuilder|YeongdeungpoHDBuilder|SeoulLandmarkEngine|SeoulSubwayEngine|TerrainAndPathEngine)\.js$/,
            },
            {
              name: 'sanctuary-gameplay',
              priority: 14,
              test: /site[\\/]src[\\/]pages[\\/]weeklyland[\\/](?:CoasterEngine|ExtendedRidesPack|FlatRideEngine|AIPavilionEngine|CrowdAndAvatarEngine|ArchitectBuilder|OpenGameCraftEngine|SeoulVehicleEngine|SeoulJetEngine|SeoulPedestrianEngine|SeoulRallyEngine)\.js$/,
            },
          ],
        },
      },
    },
  },
});
