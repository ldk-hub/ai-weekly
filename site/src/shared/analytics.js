/**
 * site/src/shared/analytics.js
 * AI Weekly 전 페이지 공통 경량 이벤트 트래커 (GA4 + 로컬 자가 진단 버퍼)
 * - 공개 저장소에 어떤 방문자 데이터나 시크릿도 저장하지 않음
 * - 관리자 본인 제외 플래그(aiw-exclude-me) 지원
 */

export const GA4_MEASUREMENT_ID = "G-2YQVF0MN2B";
export const LOCAL_EVENTS_KEY = "aiw-local-events";
export const EXCLUDE_ME_KEY = "aiw-exclude-me";
const MAX_LOCAL_EVENTS = 150;

export function extractDomain(href) {
  try {
    const u = new URL(href, "https://ldk-hub.github.io");
    return u.hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isExternalHref(href, currentHost = "") {
  if (!href || !/^https?:\/\//i.test(href)) return false;
  const targetHost = extractDomain(href);
  const baseHost = String(currentHost || "").replace(/^www\./, "");
  if (!targetHost) return false;
  if (!baseHost) return true;
  return targetHost !== baseHost;
}

export function getViewportBucket(width) {
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return "unknown";
  if (w < 640) return "mobile";
  if (w < 1024) return "tablet";
  return "desktop";
}

function cleanText(raw, maxLen = 64) {
  return String(raw || "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/**
 * 클릭된 요소(또는 조상)에서 시맨틱 이벤트 타입과 메타데이터를 판별한다.
 * 순수 함수로 분리해 Node 단위 테스트에서 직접 검증한다.
 */
export function classifyClickTarget(meta) {
  const { tag = "", id = "", className = "", href = "", text = "", titleText = "", dataId = "", role = "", dataTrack = "", currentHost = "" } = meta || {};
  const cls = String(className || "");
  const lowerId = String(id || "").toLowerCase();
  const label = cleanText(titleText || text, 52);

  if (dataTrack) {
    return { event: "feature_use", params: { feature: dataTrack, label } };
  }

  if (tag === "A" && isExternalHref(href, currentHost)) {
    return {
      event: "outbound_click",
      params: {
        link_domain: extractDomain(href),
        link_url: String(href).slice(0, 180),
        link_text: label,
      },
    };
  }

  if (lowerId === "theme-toggle" || /\btheme-toggle\b/.test(cls)) {
    return { event: "feature_use", params: { feature: "theme_toggle", label } };
  }

  if (/\bcopy\b|복사/.test(`${lowerId} ${cls} ${label}`.toLowerCase())) {
    return { event: "copy_command", params: { target_id: lowerId || "copy_btn", label } };
  }

  if (/bookmark|save-btn|즐겨찾기|북마크/.test(`${lowerId} ${cls} ${label}`.toLowerCase())) {
    return { event: "feature_use", params: { feature: "bookmark_toggle", label } };
  }

  if (tag === "A" && /\bpn-link\b/.test(cls)) {
    return { event: "nav_click", params: { target_href: String(href).slice(0, 80), label } };
  }

  if (role === "tab" || /\b(filter|cat-btn|pill|tab-btn|bm-tab|seg-btn|sort-btn)\b/.test(cls)) {
    return { event: "filter_use", params: { control_id: lowerId || cls.split(/\s+/)[0] || "filter", label } };
  }

  if (/\b(card|news-card|social-card|bf-story-card|star-row|bm-row|bm-model-card)\b/.test(cls)) {
    const resolvedId = cleanText(dataId || lowerId || label, 40);
    return { event: "card_open", params: { card_id: resolvedId, label } };
  }

  return null;
}

export function isSelfExcluded() {
  try {
    return localStorage.getItem(EXCLUDE_ME_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSelfExcluded(flag) {
  try {
    if (flag) {
      localStorage.setItem(EXCLUDE_ME_KEY, "1");
      if (typeof window !== "undefined") window[`ga-disable-${GA4_MEASUREMENT_ID}`] = true;
    } else {
      localStorage.removeItem(EXCLUDE_ME_KEY);
      if (typeof window !== "undefined") window[`ga-disable-${GA4_MEASUREMENT_ID}`] = false;
    }
  } catch {
    // storage disabled
  }
}

function recordLocalEvent(record) {
  try {
    const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = Array.isArray(list) ? list : [];
    next.unshift(record);
    if (next.length > MAX_LOCAL_EVENTS) next.length = MAX_LOCAL_EVENTS;
    localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore quota or privacy mode errors
  }
}

export function trackEvent(eventName, params = {}, pageGroup = "unknown") {
  const excluded = isSelfExcluded();
  const payload = {
    page_group: pageGroup,
    ...params,
  };

  recordLocalEvent({
    ts: new Date().toISOString(),
    event: eventName,
    page_group: pageGroup,
    params: payload,
    excluded,
  });

  if (excluded) return false;
  if (typeof window !== "undefined" && typeof window.gtag === "function") {
    try {
      window.gtag("event", eventName, payload);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

function findTrackableElement(startEl) {
  if (!startEl || typeof startEl.closest !== "function") return null;
  return startEl.closest(
    "[data-track], a[href], button, [role='tab'], .card, .news-card, .social-card, .bf-story-card, .star-row, .bm-row"
  );
}

function bindScrollMilestones(pageGroup) {
  const fired = new Set();
  const onScroll = () => {
    const doc = document.documentElement;
    const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
    const pct = Math.round((window.scrollY / maxScroll) * 100);
    for (const mark of [50, 90]) {
      if (pct >= mark && !fired.has(mark)) {
        fired.add(mark);
        trackEvent("scroll_depth", { percent: mark }, pageGroup);
      }
    }
  };
  window.addEventListener("scroll", onScroll, { passive: true });
}

function bindSearchInputs(pageGroup) {
  let timer = null;
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (!t || (t.tagName !== "INPUT" && t.tagName !== "TEXTAREA")) return;
    if (t.type !== "search" && !/search|query|filter/i.test(`${t.id} ${t.className}`)) return;
    const val = cleanText(t.value, 40);
    clearTimeout(timer);
    if (val.length < 2) return;
    timer = setTimeout(() => {
      trackEvent("search_use", { input_id: t.id || "search", query_len: val.length, keyword: val.split(" ")[0] }, pageGroup);
    }, 900);
  });
}

let initialized = false;

export function initAnalytics(pageGroup = "trends") {
  if (initialized || typeof window === "undefined" || typeof document === "undefined") return;
  initialized = true;

  if (isSelfExcluded()) {
    window[`ga-disable-${GA4_MEASUREMENT_ID}`] = true;
  }

  trackEvent(
    "page_view_enriched",
    {
      viewport: getViewportBucket(window.innerWidth),
      theme: document.documentElement.dataset.theme || "dark",
      referrer_domain: document.referrer ? extractDomain(document.referrer) : "direct",
    },
    pageGroup
  );

  document.addEventListener(
    "click",
    (e) => {
      const el = findTrackableElement(e.target);
      if (!el) return;
      const titleNode = el.querySelector?.("h2, h3, .card-title, .news-title, .social-title, .bf-story-title, .repo-name");
      const hit = classifyClickTarget({
        tag: el.tagName,
        id: el.id,
        className: typeof el.className === "string" ? el.className : "",
        href: el.getAttribute("href") || "",
        text: el.getAttribute("aria-label") || el.textContent || "",
        titleText: titleNode?.textContent || "",
        dataId: el.getAttribute("data-id") || el.getAttribute("data-repo") || el.getAttribute("data-model") || "",
        role: el.getAttribute("role") || "",
        dataTrack: el.getAttribute("data-track") || "",
        currentHost: window.location.hostname,
      });
      if (hit) trackEvent(hit.event, hit.params, pageGroup);
    },
    { passive: true }
  );

  bindScrollMilestones(pageGroup);
  bindSearchInputs(pageGroup);
}
