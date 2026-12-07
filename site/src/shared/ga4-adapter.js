/**
 * site/src/shared/ga4-adapter.js
 * GA4 Data API v1 (batchRunReports) 요청 빌더 및 응답 정규화기.
 * 브라우저(OAuth Live 모드)와 Node CLI(scripts/analytics/fetch-ga4.js)에서 공용으로 사용한다.
 */

export const GA4_API_BASE = "https://analyticsdata.googleapis.com/v1beta";

export function sanitizePropertyId(raw) {
  const digits = String(raw || "").replace(/^properties\//i, "").replace(/\D/g, "");
  return digits;
}

export function buildGa4BatchRequest(days = 30) {
  const safeDays = [7, 14, 30, 90].includes(Number(days)) ? Number(days) : 30;
  const dateRanges = [{ startDate: `${safeDays}daysAgo`, endDate: "today" }];

  return {
    requests: [
      {
        dateRanges,
        dimensions: [{ name: "date" }],
        metrics: [
          { name: "activeUsers" },
          { name: "sessions" },
          { name: "screenPageViews" },
          { name: "eventCount" },
          { name: "userEngagementDuration" },
        ],
        orderBys: [{ dimension: { dimensionName: "date" } }],
        limit: 100,
      },
      {
        dateRanges,
        dimensions: [{ name: "pagePath" }],
        metrics: [
          { name: "activeUsers" },
          { name: "screenPageViews" },
          { name: "eventCount" },
          { name: "userEngagementDuration" },
        ],
        orderBys: [{ metric: { metricName: "screenPageViews" }, desc: true }],
        limit: 20,
      },
      {
        dateRanges,
        dimensions: [{ name: "eventName" }],
        metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
        orderBys: [{ metric: { metricName: "eventCount" }, desc: true }],
        limit: 25,
      },
      {
        dateRanges,
        dimensions: [{ name: "sessionSourceMedium" }],
        metrics: [{ name: "sessions" }, { name: "activeUsers" }],
        orderBys: [{ metric: { metricName: "sessions" }, desc: true }],
        limit: 15,
      },
      {
        dateRanges,
        dimensions: [{ name: "deviceCategory" }, { name: "country" }],
        metrics: [{ name: "activeUsers" }, { name: "sessions" }],
        orderBys: [{ metric: { metricName: "activeUsers" }, desc: true }],
        limit: 30,
      },
    ],
  };
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function formatGaDate(yyyymmdd) {
  const s = String(yyyymmdd || "");
  if (s.length !== 8) return s;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
}

function parseRows(report) {
  return Array.isArray(report?.rows) ? report.rows : [];
}

function aggregateByKey(rows, dimIdx) {
  const map = new Map();
  for (const row of rows) {
    const key = row.dimensionValues?.[dimIdx]?.value || "(unknown)";
    const users = num(row.metricValues?.[0]?.value);
    const sessions = num(row.metricValues?.[1]?.value);
    const cur = map.get(key) || { name: key, users: 0, sessions: 0 };
    cur.users += users;
    cur.sessions += sessions;
    map.set(key, cur);
  }
  return [...map.values()].sort((a, b) => b.users - a.users);
}

const CLICK_EVENT_SET = new Set([
  "click",
  "outbound_click",
  "card_open",
  "copy_command",
  "filter_use",
  "search_use",
  "nav_click",
  "feature_use",
]);

export function normalizeGa4BatchResponse(batchJson, meta = {}) {
  const reports = Array.isArray(batchJson?.reports) ? batchJson.reports : [];
  const [rDaily, rPages, rEvents, rRefs, rDevCountry] = reports;

  const daily = parseRows(rDaily).map((row) => ({
    date: formatGaDate(row.dimensionValues?.[0]?.value),
    users: num(row.metricValues?.[0]?.value),
    sessions: num(row.metricValues?.[1]?.value),
    pageviews: num(row.metricValues?.[2]?.value),
    events: num(row.metricValues?.[3]?.value),
    engagementSec: num(row.metricValues?.[4]?.value),
  }));

  const pages = parseRows(rPages).map((row) => {
    const users = num(row.metricValues?.[0]?.value);
    const pageviews = num(row.metricValues?.[1]?.value);
    const events = num(row.metricValues?.[2]?.value);
    const engagementSec = num(row.metricValues?.[3]?.value);
    return {
      path: row.dimensionValues?.[0]?.value || "/",
      users,
      pageviews,
      events,
      avgEngagementSec: users > 0 ? Math.round(engagementSec / users) : 0,
    };
  });

  const events = parseRows(rEvents).map((row) => ({
    name: row.dimensionValues?.[0]?.value || "unknown",
    count: num(row.metricValues?.[0]?.value),
    users: num(row.metricValues?.[1]?.value),
  }));

  const referrers = parseRows(rRefs).map((row) => ({
    source: row.dimensionValues?.[0]?.value || "(direct) / (none)",
    sessions: num(row.metricValues?.[0]?.value),
    users: num(row.metricValues?.[1]?.value),
  }));

  const devCountryRows = parseRows(rDevCountry);
  const devices = aggregateByKey(devCountryRows, 0);
  const countries = aggregateByKey(devCountryRows, 1).slice(0, 10);

  const totalUsers = daily.reduce((s, d) => s + d.users, 0);
  const totalSessions = daily.reduce((s, d) => s + d.sessions, 0);
  const totalPageviews = daily.reduce((s, d) => s + d.pageviews, 0);
  const totalEvents = daily.reduce((s, d) => s + d.events, 0);
  const totalEngagement = daily.reduce((s, d) => s + d.engagementSec, 0);
  const totalClicks = events
    .filter((e) => CLICK_EVENT_SET.has(e.name))
    .reduce((s, e) => s + e.count, 0);

  return {
    source: meta.source || "ga4-live",
    propertyId: meta.propertyId || "",
    days: Number(meta.days || daily.length || 30),
    generatedAt: meta.generatedAt || new Date().toISOString(),
    summary: {
      activeUsers: totalUsers,
      sessions: totalSessions,
      pageviews: totalPageviews,
      totalEvents,
      totalClicks,
      avgEngagementSec: totalSessions > 0 ? Math.round(totalEngagement / totalSessions) : 0,
      pagesPerSession: totalSessions > 0 ? +(totalPageviews / totalSessions).toFixed(2) : 0,
    },
    daily,
    pages,
    events,
    referrers,
    devices,
    countries,
  };
}

/**
 * GA4 연동 전 UI 확인을 위한 결정적 데모 스냅샷.
 */
export function createDemoSnapshot(days = 14) {
  const safeDays = [7, 14, 30, 90].includes(Number(days)) ? Number(days) : 14;
  const now = new Date();
  const daily = [];
  for (let i = safeDays - 1; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const wave = Math.sin(i * 0.7) * 28 + (i % 7 === 0 ? 45 : 0);
    const users = Math.max(42, Math.round(135 + wave));
    const sessions = Math.round(users * 1.24);
    const pageviews = Math.round(sessions * 2.35);
    const events = Math.round(pageviews * 3.1);
    daily.push({ date: iso, users, sessions, pageviews, events, engagementSec: sessions * 142 });
  }

  const totalUsers = daily.reduce((s, d) => s + d.users, 0);
  const totalSessions = daily.reduce((s, d) => s + d.sessions, 0);
  const totalPageviews = daily.reduce((s, d) => s + d.pageviews, 0);
  const totalEvents = daily.reduce((s, d) => s + d.events, 0);

  return {
    source: "demo",
    propertyId: "DEMO-PREVIEW",
    days: safeDays,
    generatedAt: new Date().toISOString(),
    summary: {
      activeUsers: totalUsers,
      sessions: totalSessions,
      pageviews: totalPageviews,
      totalEvents,
      totalClicks: Math.round(totalEvents * 0.41),
      avgEngagementSec: 142,
      pagesPerSession: 2.35,
    },
    daily,
    pages: [
      { path: "/ai-weekly/", users: Math.round(totalUsers * 0.34), pageviews: Math.round(totalPageviews * 0.32), events: Math.round(totalEvents * 0.31), avgEngagementSec: 168 },
      { path: "/ai-weekly/news", users: Math.round(totalUsers * 0.25), pageviews: Math.round(totalPageviews * 0.24), events: Math.round(totalEvents * 0.25), avgEngagementSec: 194 },
      { path: "/ai-weekly/benchmarks", users: Math.round(totalUsers * 0.17), pageviews: Math.round(totalPageviews * 0.16), events: Math.round(totalEvents * 0.18), avgEngagementSec: 210 },
      { path: "/ai-weekly/briefing", users: Math.round(totalUsers * 0.11), pageviews: Math.round(totalPageviews * 0.11), events: Math.round(totalEvents * 0.10), avgEngagementSec: 95 },
      { path: "/ai-weekly/starboard", users: Math.round(totalUsers * 0.07), pageviews: Math.round(totalPageviews * 0.08), events: Math.round(totalEvents * 0.08), avgEngagementSec: 132 },
      { path: "/ai-weekly/social", users: Math.round(totalUsers * 0.04), pageviews: Math.round(totalPageviews * 0.06), events: Math.round(totalEvents * 0.05), avgEngagementSec: 118 },
      { path: "/ai-weekly/sanctuary", users: Math.round(totalUsers * 0.02), pageviews: Math.round(totalPageviews * 0.03), events: Math.round(totalEvents * 0.03), avgEngagementSec: 245 },
    ],
    events: [
      { name: "page_view", count: totalPageviews, users: totalUsers },
      { name: "outbound_click", count: Math.round(totalEvents * 0.17), users: Math.round(totalUsers * 0.58) },
      { name: "card_open", count: Math.round(totalEvents * 0.12), users: Math.round(totalUsers * 0.49) },
      { name: "filter_use", count: Math.round(totalEvents * 0.08), users: Math.round(totalUsers * 0.37) },
      { name: "copy_command", count: Math.round(totalEvents * 0.04), users: Math.round(totalUsers * 0.21) },
      { name: "scroll_depth", count: Math.round(totalEvents * 0.19), users: Math.round(totalUsers * 0.64) },
      { name: "search_use", count: Math.round(totalEvents * 0.03), users: Math.round(totalUsers * 0.16) },
      { name: "feature_use", count: Math.round(totalEvents * 0.05), users: Math.round(totalUsers * 0.28) },
    ],
    referrers: [
      { source: "(direct) / (none)", sessions: Math.round(totalSessions * 0.41), users: Math.round(totalUsers * 0.40) },
      { source: "github.com / referral", sessions: Math.round(totalSessions * 0.24), users: Math.round(totalUsers * 0.25) },
      { source: "google / organic", sessions: Math.round(totalSessions * 0.18), users: Math.round(totalUsers * 0.19) },
      { source: "threads.net / referral", sessions: Math.round(totalSessions * 0.10), users: Math.round(totalUsers * 0.10) },
      { source: "t.co / referral", sessions: Math.round(totalSessions * 0.07), users: Math.round(totalUsers * 0.06) },
    ],
    devices: [
      { name: "desktop", users: Math.round(totalUsers * 0.68), sessions: Math.round(totalSessions * 0.70) },
      { name: "mobile", users: Math.round(totalUsers * 0.29), sessions: Math.round(totalSessions * 0.27) },
      { name: "tablet", users: Math.round(totalUsers * 0.03), sessions: Math.round(totalSessions * 0.03) },
    ],
    countries: [
      { name: "South Korea", users: Math.round(totalUsers * 0.76), sessions: Math.round(totalSessions * 0.78) },
      { name: "United States", users: Math.round(totalUsers * 0.12), sessions: Math.round(totalSessions * 0.11) },
      { name: "Japan", users: Math.round(totalUsers * 0.05), sessions: Math.round(totalSessions * 0.05) },
      { name: "Singapore", users: Math.round(totalUsers * 0.04), sessions: Math.round(totalSessions * 0.03) },
      { name: "Germany", users: Math.round(totalUsers * 0.03), sessions: Math.round(totalSessions * 0.03) },
    ],
  };
}
