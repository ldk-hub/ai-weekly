/* ==========================================================================
   AI Weekly v4 Prototype — Reusable Accessible SVG Chart Helpers
   ========================================================================== */

import { escapeHTML, safeCssColor, formatNum } from './dom.js';

let svgUid = 0;
function nextId(prefix = 'aw-chart') {
  svgUid += 1;
  return `${prefix}-${svgUid}`;
}

/**
 * 1. Sparkline SVG with optional gradient fill, hover data attributes & start/end labels
 */
export function renderSparkline(points = [], opts = {}) {
  const {
    width = 180,
    height = 46,
    color = 'var(--mint)',
    fill = true,
    dates = [],
    ariaLabel = '추세 스파크라인',
    showPoints = false,
    showMinMax = false,
    strokeWidth = 2,
  } = opts;

  const vals = (Array.isArray(points) ? points : [])
    .map((p) => (typeof p === 'object' && p !== null ? Number(p.stars ?? p.value ?? p.y ?? 0) : Number(p)))
    .filter((n) => Number.isFinite(n));

  if (!vals.length) {
    return `<svg class="aw-sparkline" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(ariaLabel)}"><line x1="4" y1="${height / 2}" x2="${width - 4}" y2="${height / 2}" stroke="var(--border-default)" stroke-dasharray="3 3" stroke-width="1.5" /></svg>`;
  }

  const padX = 4;
  const padY = 6;
  const innerW = Math.max(10, width - padX * 2);
  const innerH = Math.max(10, height - padY * 2);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const safeCol = safeCssColor(color, 'var(--mint)');
  const gradId = nextId('spark-grad');

  const coords = vals.map((v, i) => {
    const x = vals.length === 1 ? width / 2 : padX + (i / (vals.length - 1)) * innerW;
    const y = padY + innerH - ((v - min) / span) * innerH;
    const dateStr = dates[i] || (typeof points[i] === 'object' ? points[i]?.date : '') || '';
    return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)), v, date: String(dateStr), i };
  });

  const polyPoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPath = coords.length > 1
    ? `M ${coords[0].x},${height - padY} L ${coords.map((c) => `${c.x},${c.y}`).join(' L ')} L ${coords[coords.length - 1].x},${height - padY} Z`
    : '';

  const dotsHtml = showPoints
    ? coords.map((c) => `<circle class="aw-spark-pt" cx="${c.x}" cy="${c.y}" r="${c.i === coords.length - 1 ? 3.5 : 2.5}" fill="${safeCol}" stroke="var(--bg-surface)" stroke-width="1.2" data-idx="${c.i}" data-val="${c.v}" data-date="${escapeHTML(c.date)}" tabindex="0"><title>${escapeHTML(c.date ? `${c.date}: ` : '')}${formatNum(c.v)}</title></circle>`).join('')
    : `<circle class="aw-spark-end" cx="${coords[coords.length - 1].x}" cy="${coords[coords.length - 1].y}" r="3" fill="${safeCol}" />`;

  const minMaxHtml = showMinMax && coords.length > 1
    ? `<text x="${padX}" y="${height - 1}" fill="var(--text-muted)" font-size="9" font-family="var(--p-font-mono)">${formatNum(min)}</text><text x="${width - padX}" y="9" text-anchor="end" fill="var(--text-muted)" font-size="9" font-family="var(--p-font-mono)">${formatNum(max)}</text>`
    : '';

  return `<svg class="aw-sparkline" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(ariaLabel)}" style="overflow:visible">
    <defs>
      <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="${safeCol}" stop-opacity="0.28" />
        <stop offset="100%" stop-color="${safeCol}" stop-opacity="0.0" />
      </linearGradient>
    </defs>
    ${fill && areaPath ? `<path class="aw-spark-area" d="${areaPath}" fill="url(#${gradId})" />` : ''}
    ${coords.length > 1 ? `<polyline class="aw-spark-line" pathLength="100" fill="none" stroke="${safeCol}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}" />` : ''}
    ${dotsHtml}
    ${minMaxHtml}
  </svg>`;
}

/**
 * 2. Interactive Stacked Horizontal Bar (SVG + clickable segments)
 */
export function renderStackedBar(segments = [], opts = {}) {
  const {
    height = 14,
    ariaLabel = '분포 막대 차트',
    interactive = true,
    showLegend = true,
  } = opts;

  const valid = (Array.isArray(segments) ? segments : []).filter((s) => Number(s.value) > 0);
  const total = valid.reduce((acc, s) => acc + Number(s.value || 0), 0);
  if (!total) {
    return `<div class="aw-stacked-empty" style="font-size:var(--text-xs);color:var(--text-muted);">표시할 데이터가 없습니다</div>`;
  }

  let cursor = 0;
  const rects = valid.map((s, idx) => {
    const val = Number(s.value || 0);
    const pct = (val / total) * 100;
    const x = cursor;
    cursor += pct;
    const col = safeCssColor(s.color, 'var(--accent)');
    const title = `${s.label || s.id}: ${formatNum(val)} (${pct.toFixed(1)}%)`;
    return `<rect class="aw-stacked-seg" style="--seg-i:${idx};cursor:pointer" x="${x.toFixed(3)}%" y="0" width="${Math.max(pct, 0.5).toFixed(3)}%" height="${height}" fill="${col}" rx="2" ${interactive ? `data-segment-id="${escapeHTML(s.id)}" tabindex="0" role="button"` : ''} aria-label="${escapeHTML(title)}"><title>${escapeHTML(title)}</title></rect>`;
  }).join('');

  const legend = showLegend
    ? `<div class="aw-stacked-legend" style="display:flex;flex-wrap:wrap;gap:6px 12px;margin-top:8px;font-size:var(--text-xs);color:var(--text-secondary);">
        ${valid.map((s) => {
          const val = Number(s.value || 0);
          const pct = ((val / total) * 100).toFixed(0);
          const col = safeCssColor(s.color, 'var(--accent)');
          const tag = interactive ? 'button' : 'span';
          const attrs = interactive ? `type="button" class="aw-stacked-leg-btn" data-segment-id="${escapeHTML(s.id)}" style="display:inline-flex;align-items:center;gap:5px;color:inherit;"` : `style="display:inline-flex;align-items:center;gap:5px;"`;
          return `<${tag} ${attrs}><span style="width:8px;height:8px;border-radius:2px;background:${col};display:inline-block;"></span><span>${escapeHTML(s.label || s.id)}</span><strong class="mono tabular-nums">${formatNum(val)}</strong><span style="color:var(--text-muted)">(${pct}%)</span></${tag}>`;
        }).join('')}
      </div>`
    : '';

  return `<div class="aw-stacked-wrap">
    <svg width="100%" height="${height}" viewBox="0 0 100 ${height}" preserveAspectRatio="none" role="img" aria-label="${escapeHTML(ariaLabel)}" style="border-radius:var(--r-pill);overflow:hidden;background:var(--bg-subtle);display:block;">
      ${rects}
    </svg>
    ${legend}
  </div>`;
}

/**
 * 3. 2D Pareto Scatter SVG (Log-X cost vs Y performance + Pareto frontier curve)
 */
export function renderParetoScatter(points = [], opts = {}) {
  const {
    width = 640,
    height = 340,
    xLabel = '혼합 비용 ($ / 1M 토큰, 로그)',
    yLabel = '성능 점수',
    selectedId = null,
    showPareto = true,
    ariaLabel = '비용 대비 성능 파레토 산점도',
  } = opts;

  const valid = (Array.isArray(points) ? points : []).filter(
    (p) => Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)) && Number(p.x) >= 0,
  );

  if (!valid.length) {
    return `<svg width="100%" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(ariaLabel)}"><text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="var(--text-muted)" font-size="13">표시할 모델 데이터가 없습니다</text></svg>`;
  }

  const pad = { top: 24, right: 28, bottom: 44, left: 52 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const logX = (val) => Math.log10(Math.max(0.05, Number(val) + 0.05));
  const rawXs = valid.map((p) => Number(p.x));
  const xMin = Math.min(...rawXs);
  const xMax = Math.max(...rawXs);
  const xs = rawXs.map(logX);
  const ys = valid.map((p) => Number(p.y));
  const minX = Math.min(...xs) - 0.12;
  const maxX = Math.max(...xs) + 0.12;
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const ySpan = (maxY - minY) || 1;
  const yPadMin = minY - ySpan * 0.12;
  const yPadMax = maxY + ySpan * 0.1;

  const mapX = (lx) => pad.left + ((lx - minX) / (maxX - minX || 1)) * plotW;
  const mapY = (y) => pad.top + plotH - ((y - yPadMin) / (yPadMax - yPadMin || 1)) * plotH;

  // Grid lines (4 horizontal)
  const yTicks = Array.from({ length: 5 }, (_, i) => yPadMin + ((yPadMax - yPadMin) * i) / 4);
  const gridHtml = yTicks.map((val) => {
    const py = mapY(val).toFixed(1);
    return `<line x1="${pad.left}" y1="${py}" x2="${width - pad.right}" y2="${py}" stroke="var(--border-subtle)" stroke-dasharray="3 3" />
            <text x="${pad.left - 8}" y="${Number(py) + 4}" text-anchor="end" fill="var(--text-muted)" font-size="10.5" font-family="var(--p-font-mono)">${val >= 100 ? Math.round(val) : val.toFixed(1)}</text>`;
  }).join('');

  const NICE_X_TICKS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 25, 50, 100, 250, 500, 1000, 2500, 5000];
  const selectEvenly = (arr, maxCount) => {
    if (arr.length <= maxCount) return arr;
    const out = [];
    for (let i = 0; i < maxCount; i += 1) {
      const idx = Math.round((i * (arr.length - 1)) / (maxCount - 1));
      if (!out.includes(arr[idx])) out.push(arr[idx]);
    }
    return out;
  };
  const formatDollarTick = (v) => {
    if (v >= 1000) {
      const k = v / 1000;
      return `$${Number.isInteger(k) ? k : Number(k.toFixed(1))}k`;
    }
    if (v >= 10) return `$${Math.round(v)}`;
    return `$${Number(v.toFixed(2))}`;
  };

  let xGuides;
  if (Array.isArray(opts.xGuides) && opts.xGuides.length) {
    xGuides = opts.xGuides
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v >= 0 && logX(v) >= minX && logX(v) <= maxX);
  } else {
    const niceInRange = NICE_X_TICKS.filter((v) => v >= xMin * 0.98 && v <= xMax * 1.02);
    if (niceInRange.length >= 3) {
      xGuides = niceInRange.length <= 6 ? niceInRange : selectEvenly(niceInRange, 5);
    } else if (xMax <= xMin) {
      xGuides = [xMin];
    } else {
      const lx0 = logX(xMin);
      const lx1 = logX(xMax);
      const fallback = [];
      for (let i = 0; i < 4; i += 1) {
        const lx = lx0 + ((lx1 - lx0) * i) / 3;
        const raw = Math.max(0, Math.pow(10, lx) - 0.05);
        const rounded = raw >= 1000
          ? Math.round(raw / 50) * 50
          : raw >= 100
            ? Math.round(raw / 10) * 10
            : raw >= 10
              ? Math.round(raw)
              : raw >= 1
                ? Number(raw.toFixed(1))
                : Number(raw.toFixed(2));
        if (!fallback.includes(rounded)) fallback.push(rounded);
      }
      xGuides = fallback;
    }
  }

  const spacedXGuides = [];
  let lastTickPx = -Infinity;
  for (const v of xGuides) {
    const px = mapX(logX(v));
    if (px - lastTickPx >= 42) {
      spacedXGuides.push(v);
      lastTickPx = px;
    }
  }

  const xGridHtml = spacedXGuides.map((v) => {
    const px = mapX(logX(v)).toFixed(1);
    return `<line x1="${px}" y1="${pad.top}" x2="${px}" y2="${height - pad.bottom}" stroke="var(--border-subtle)" stroke-dasharray="3 3" />
            <text x="${px}" y="${height - pad.bottom + 16}" text-anchor="middle" fill="var(--text-muted)" font-size="10.5" font-family="var(--p-font-mono)">${formatDollarTick(v)}</text>`;
  }).join('');

  // Pareto frontier (lowest cost -> highest performance non-dominated points)
  let paretoHtml = '';
  if (showPareto && valid.length >= 2) {
    const sorted = [...valid].sort((a, b) => Number(a.x) - Number(b.x) || Number(b.y) - Number(a.y));
    const frontier = [];
    let bestY = -Infinity;
    for (const pt of sorted) {
      if (Number(pt.y) > bestY) {
        bestY = Number(pt.y);
        frontier.push(pt);
      }
    }
    if (frontier.length >= 2) {
      const fPts = frontier.map((pt) => `${mapX(logX(pt.x)).toFixed(1)},${mapY(Number(pt.y)).toFixed(1)}`).join(' ');
      paretoHtml = `<polyline class="aw-pareto-frontier" fill="none" stroke="var(--mint)" stroke-width="2" stroke-dasharray="6 5" opacity="0.9" points="${fPts}" />`;
    }
  }

  const plotted = valid.map((pt) => {
    const cx = mapX(logX(pt.x));
    const cy = mapY(Number(pt.y));
    const isSel = Boolean(selectedId && String(pt.id) === String(selectedId));
    const col = safeCssColor(pt.color, 'var(--accent)');
    const r = isSel ? 8.5 : (pt.highlight ? 6.5 : 5.5);
    const label = String(pt.label || pt.id);
    return { pt, cx, cy, isSel, col, r, label };
  });

  // Collision-aware label placement (selected points prioritized, right-edge flipping)
  const estimateLabelW = (text) => {
    let w = 8;
    for (const ch of text) w += /[\u3131-\uD79D]/.test(ch) ? 9.5 : 6.1;
    return w;
  };
  const labelH = 14;
  const placedBoxes = [];
  const labelPlacement = new Map();

  const overlapArea = (a, b) => {
    const dx = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
    const dy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    return dx * dy;
  };

  const labelTargets = plotted
    .filter((d) => d.isSel || d.pt.showLabel)
    .sort((a, b) => Number(b.isSel) - Number(a.isSel) || b.cy - a.cy);

  for (const item of labelTargets) {
    const { cx, cy, r, label } = item;
    const w = estimateLabelW(label);
    const nearRight = cx > width - pad.right - 95;
    const gap = r + 6;

    const makeBox = (lx, ly, anchor) => {
      const x0 = anchor === 'end' ? lx - w : (anchor === 'middle' ? lx - w / 2 : lx);
      const x1 = x0 + w;
      const y0 = ly - 11;
      const y1 = y0 + labelH;
      return { lx, ly, anchor, x0, y0, x1, y1 };
    };

    const primaryRight = [
      makeBox(cx + gap, cy + 3.5, 'start'),
      makeBox(cx - gap, cy + 3.5, 'end'),
    ];
    const primaryLeft = [
      makeBox(cx - gap, cy + 3.5, 'end'),
      makeBox(cx + gap, cy + 3.5, 'start'),
    ];
    const candidates = [
      ...(nearRight ? primaryLeft : primaryRight),
      makeBox(cx, cy - r - 6, 'middle'),
      makeBox(cx, cy + r + 13, 'middle'),
      makeBox(cx + gap, cy - 11, 'start'),
      makeBox(cx - gap, cy - 11, 'end'),
      makeBox(cx + gap, cy + 16, 'start'),
      makeBox(cx - gap, cy + 16, 'end'),
      makeBox(cx, cy - r - 19, 'middle'),
      makeBox(cx, cy + r + 26, 'middle'),
      makeBox(cx + gap + 8, cy - 18, 'start'),
      makeBox(cx - gap - 8, cy - 18, 'end'),
      makeBox(cx + gap + 8, cy + 22, 'start'),
      makeBox(cx - gap - 8, cy + 22, 'end'),
      makeBox(cx + gap + 12, cy + 3.5, 'start'),
      makeBox(cx - gap - 12, cy + 3.5, 'end'),
    ];

    let chosen = candidates[0];
    let bestPenalty = Infinity;

    for (const c of candidates) {
      let penalty = 0;
      if (c.x0 < pad.left - 4) penalty += (pad.left - 4 - c.x0) * 80;
      if (c.x1 > width - 4) penalty += (c.x1 - (width - 4)) * 80;
      if (c.y0 < 4) penalty += (4 - c.y0) * 80;
      if (c.y1 > height - pad.bottom + 2) penalty += (c.y1 - (height - pad.bottom + 2)) * 80;

      for (const box of placedBoxes) {
        penalty += overlapArea(c, box) * 12;
      }
      for (const other of plotted) {
        if (other === item) continue;
        const dotBox = {
          x0: other.cx - other.r - 2,
          y0: other.cy - other.r - 2,
          x1: other.cx + other.r + 2,
          y1: other.cy + other.r + 2,
        };
        penalty += overlapArea(c, dotBox) * 60;
      }

      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        chosen = c;
        if (penalty === 0) break;
      }
    }

    placedBoxes.push(chosen);
    labelPlacement.set(item.pt.id, chosen);
  }

  const dotsHtml = plotted.map(({ pt, cx, cy, isSel, col, r, label }, dotIdx) => {
    const cxStr = cx.toFixed(1);
    const cyStr = cy.toFixed(1);
    const placed = labelPlacement.get(pt.id);
    const labelHtml = placed
      ? `<text x="${placed.lx.toFixed(1)}" y="${placed.ly.toFixed(1)}" text-anchor="${placed.anchor}" fill="var(--text-primary)" font-size="10.5" font-weight="600">${escapeHTML(label)}</text>`
      : '';
    return `<g class="aw-scatter-node${isSel ? ' is-selected' : ''}" style="--dot-i:${Math.min(dotIdx, 18)};cursor:pointer" data-model-id="${escapeHTML(pt.id)}" tabindex="0" role="button" aria-label="${escapeHTML(`${label}: ${pt.y}, 비용 $${Number(pt.x).toFixed(2)}`)}">
      ${isSel ? `<circle cx="${cxStr}" cy="${cyStr}" r="13" fill="${col}" opacity="0.22" />` : ''}
      <circle cx="${cxStr}" cy="${cyStr}" r="${r}" fill="${col}" stroke="var(--bg-elevated)" stroke-width="1.8" />
      ${labelHtml}
      <title>${escapeHTML(label)} · ${escapeHTML(yLabel)}: ${pt.y} · $${Number(pt.x).toFixed(2)}/1M</title>
    </g>`;
  }).join('');

  return `<svg class="aw-pareto-svg" width="100%" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(ariaLabel)}" style="overflow:visible">
    ${gridHtml}
    ${xGridHtml}
    <line x1="${pad.left}" y1="${height - pad.bottom}" x2="${width - pad.right}" y2="${height - pad.bottom}" stroke="var(--border-default)" />
    <line x1="${pad.left}" y1="${pad.top}" x2="${pad.left}" y2="${height - pad.bottom}" stroke="var(--border-default)" />
    ${paretoHtml}
    ${dotsHtml}
    <text x="${pad.left + plotW / 2}" y="${height - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${escapeHTML(xLabel)}</text>
    <text x="14" y="${pad.top + plotH / 2}" text-anchor="middle" fill="var(--text-muted)" font-size="11" transform="rotate(-90 14 ${pad.top + plotH / 2})">${escapeHTML(yLabel)}</text>
  </svg>`;
}

/**
 * 4. Multi-Axis Radar SVG (1 or multiple overlaid series)
 */
export function renderRadar(series = [], axes = [], opts = {}) {
  const {
    size = 260,
    levels = 4,
    ariaLabel = '다축 레이더 차트',
  } = opts;

  const axisList = Array.isArray(axes) && axes.length >= 3
    ? axes
    : [
        { key: 'a', label: '종합' },
        { key: 'b', label: '코딩' },
        { key: 'c', label: '추론' },
        { key: 'd', label: '선호도' },
        { key: 'e', label: '가성비' },
      ];

  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.285;
  const angleStep = (Math.PI * 2) / axisList.length;
  const fontSize = size <= 200 ? 10 : 11;
  const padX = Math.max(18, Math.round(size * 0.1));
  const padY = 6;

  const ptAt = (idx, ratio) => {
    const ang = -Math.PI / 2 + idx * angleStep;
    return [
      cx + Math.cos(ang) * radius * ratio,
      cy + Math.sin(ang) * radius * ratio,
    ];
  };

  let ringsHtml = '';
  for (let l = 1; l <= levels; l += 1) {
    const ratio = l / levels;
    const pts = axisList.map((_, i) => ptAt(i, ratio).map((n) => n.toFixed(1)).join(',')).join(' ');
    ringsHtml += `<polygon points="${pts}" fill="none" stroke="var(--border-subtle)" stroke-width="1" />`;
  }

  const spokesHtml = axisList.map((ax, i) => {
    const [x, y] = ptAt(i, 1);
    const [lx, ly] = ptAt(i, 1.18);
    const anchor = Math.abs(lx - cx) < 8 ? 'middle' : (lx > cx ? 'start' : 'end');
    const yOffset = anchor === 'middle' && ly < cy ? 0 : 4;
    return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--border-subtle)" />
            <text x="${lx.toFixed(1)}" y="${(ly + yOffset).toFixed(1)}" text-anchor="${anchor}" fill="var(--text-secondary)" font-size="${fontSize}" font-weight="600">${escapeHTML(ax.label)}</text>`;
  }).join('');

  const seriesList = Array.isArray(series) ? series : [];
  const polygonsHtml = seriesList.map((s) => {
    const col = safeCssColor(s.color, 'var(--accent)');
    const coords = axisList.map((ax, i) => {
      const rawVal = Array.isArray(s.values) ? s.values[i] : s.values?.[ax.key];
      const clamped = Math.max(0.04, Math.min(1, Number(rawVal || 0) / 100));
      return ptAt(i, clamped);
    });
    const ptsStr = coords.map((c) => `${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
    const dots = coords.map((c) => `<circle cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" r="3" fill="${col}" />`).join('');
    return `<g class="aw-radar-poly">
      <polygon points="${ptsStr}" fill="${col}" fill-opacity="0.18" stroke="${col}" stroke-width="2" />
      ${dots}
    </g>`;
  }).join('');

  return `<svg class="aw-radar-svg" width="100%" viewBox="${-padX} ${-padY} ${size + padX * 2} ${size + padY * 2}" style="max-width:${size}px;margin-inline:auto;overflow:visible;" role="img" aria-label="${escapeHTML(ariaLabel)}">
    ${ringsHtml}
    ${spokesHtml}
    ${polygonsHtml}
  </svg>`;
}

/**
 * 5. Interactive Donut SVG Chart
 */
export function renderDonut(slices = [], opts = {}) {
  const {
    size = 210,
    strokeWidth = 28,
    centerTitle = '100%',
    centerSub = '전체',
    selectedId = null,
    ariaLabel = '점유율 도넛 차트',
  } = opts;

  const valid = (Array.isArray(slices) ? slices : []).filter((s) => Number(s.value) > 0);
  const total = valid.reduce((acc, s) => acc + Number(s.value || 0), 0);
  const cx = size / 2;
  const cy = size / 2;
  const r = (size - strokeWidth) / 2 - 4;
  const circ = 2 * Math.PI * r;

  if (!total) {
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHTML(ariaLabel)}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--border-default)" stroke-width="${strokeWidth}" /></svg>`;
  }

  let offset = 0;
  const arcs = valid.map((s) => {
    const val = Number(s.value || 0);
    const frac = val / total;
    const len = frac * circ;
    const dashArray = `${Math.max(len - 1.5, 0.5).toFixed(2)} ${(circ - Math.max(len - 1.5, 0.5)).toFixed(2)}`;
    const dashOffset = (-offset).toFixed(2);
    offset += len;
    const col = safeCssColor(s.color, 'var(--accent)');
    const isSel = selectedId && String(selectedId) === String(s.id);
    const sw = isSel ? strokeWidth + 5 : strokeWidth;
    const title = `${s.label || s.id}: ${val.toFixed(1)}%`;
    return `<circle class="aw-donut-slice" cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-dasharray="${dashArray}" stroke-dashoffset="${dashOffset}" transform="rotate(-90 ${cx} ${cy})" data-slice-id="${escapeHTML(s.id)}" tabindex="0" role="button" aria-label="${escapeHTML(title)}" style="cursor:pointer;transition:stroke-width 150ms ease"><title>${escapeHTML(title)}</title></circle>`;
  }).join('');

  return `<svg class="aw-donut-svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${escapeHTML(ariaLabel)}" style="margin-inline:auto;">
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--bg-subtle)" stroke-width="${strokeWidth}" />
    ${arcs}
    <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="var(--text-primary)" font-family="var(--p-font-mono)" font-size="18" font-weight="700">${escapeHTML(centerTitle)}</text>
    <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${escapeHTML(centerSub)}</text>
  </svg>`;
}

/**
 * 6. Archify-Style Pipeline Topology SVG Diagram
 * nodes: [{ id, label, sub, count, status: 'ok'|'warn'|'error', x, y }]
 * edges: [{ from, to, label }]
 */
export function renderPipelineTopology(nodes = [], edges = [], opts = {}) {
  const {
    width = 640,
    height = 240,
    ariaLabel = '수집 파이프라인 상태 토폴로지',
  } = opts;

  const list = Array.isArray(nodes) ? nodes : [];
  if (!list.length) return '';

  // Auto-layout horizontally with guaranteed >= 16px gap even at narrow widths (e.g. 480px)
  const cols = Math.min(list.length, 3);
  const padX = 16;
  const minGapX = 16;
  const fitNodeW = Math.floor((width - padX * 2 - minGapX * Math.max(0, cols - 1)) / Math.max(1, cols));
  const nodeW = Math.min(148, Math.max(104, fitNodeW));
  const nodeH = 68;
  const stepX = cols > 1 ? (width - padX * 2 - nodeW) / (cols - 1) : 0;
  const positioned = list.map((n, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const defaultX = cols === 1 ? (width - nodeW) / 2 : padX + col * stepX;
    const defaultY = 22 + row * 108;
    return {
      ...n,
      px: Number.isFinite(n.x) ? n.x : defaultX,
      py: Number.isFinite(n.y) ? n.y : defaultY,
    };
  });

  const byId = new Map(positioned.map((n) => [n.id, n]));
  const statusColor = (st) => {
    if (st === 'warn') return 'var(--amber)';
    if (st === 'error') return 'var(--rose)';
    return 'var(--mint)';
  };

  const edgeHtml = (Array.isArray(edges) ? edges : []).map((e) => {
    const a = byId.get(e.from);
    const b = byId.get(e.to);
    if (!a || !b) return '';
    const x1 = a.px + nodeW / 2;
    const y1 = a.py + nodeH / 2;
    const x2 = b.px + nodeW / 2;
    const y2 = b.py + nodeH / 2;
    const mx = (x1 + x2) / 2;
    return `<path class="aw-topo-edge" d="M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}" fill="none" stroke="var(--accent)" stroke-opacity="0.55" stroke-width="1.8" stroke-dasharray="5 5" />`;
  }).join('');

  const nodeHtml = positioned.map((n) => {
    const stCol = statusColor(n.status);
    return `<g transform="translate(${n.px.toFixed(1)}, ${n.py.toFixed(1)})" class="aw-topo-node" data-node-id="${escapeHTML(n.id)}">
      <rect width="${nodeW}" height="${nodeH}" rx="10" fill="var(--bg-surface)" stroke="var(--border-default)" stroke-width="1.2" />
      <circle cx="16" cy="20" r="4.5" fill="${stCol}" />
      <text x="27" y="24" fill="var(--text-primary)" font-size="12" font-weight="700">${escapeHTML(n.label || n.id)}</text>
      <text x="14" y="42" fill="var(--text-secondary)" font-size="11" font-family="var(--p-font-mono)">${escapeHTML(n.count ?? '')}</text>
      <text x="14" y="57" fill="var(--text-muted)" font-size="10">${escapeHTML(n.sub || '')}</text>
    </g>`;
  }).join('');

  return `<svg class="aw-topology-svg" width="100%" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHTML(ariaLabel)}">
    ${edgeHtml}
    ${nodeHtml}
  </svg>`;
}
