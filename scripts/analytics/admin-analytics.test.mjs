import assert from "node:assert/strict";
import test from "node:test";
import {
  extractDomain,
  isExternalHref,
  getViewportBucket,
  classifyClickTarget,
} from "../../site/src/shared/analytics.js";
import {
  sanitizePropertyId,
  buildGa4BatchRequest,
  normalizeGa4BatchResponse,
  createDemoSnapshot,
} from "../../site/src/shared/ga4-adapter.js";

test("analytics helpers: domain, external href, viewport bucket", () => {
  assert.equal(extractDomain("https://www.github.com/ldk-hub/ai-weekly"), "github.com");
  assert.equal(isExternalHref("https://github.com/openai/mcpfs", "ldk-hub.github.io"), true);
  assert.equal(isExternalHref("https://ldk-hub.github.io/ai-weekly/news", "ldk-hub.github.io"), false);
  assert.equal(isExternalHref("./news", "ldk-hub.github.io"), false);

  assert.equal(getViewportBucket(390), "mobile");
  assert.equal(getViewportBucket(768), "tablet");
  assert.equal(getViewportBucket(1440), "desktop");
  assert.equal(getViewportBucket(NaN), "unknown");
});

test("classifyClickTarget: detects outbound, copy, filter, card, theme, and data-track", () => {
  const out = classifyClickTarget({
    tag: "A",
    href: "https://news.hada.io/topic?id=1",
    text: "OpenAI mcpfs",
    currentHost: "ldk-hub.github.io",
  });
  assert.equal(out?.event, "outbound_click");
  assert.equal(out?.params.link_domain, "news.hada.io");

  const copy = classifyClickTarget({
    tag: "BUTTON",
    id: "copy-install-btn",
    text: "명령어 복사",
  });
  assert.equal(copy?.event, "copy_command");

  const filter = classifyClickTarget({
    tag: "BUTTON",
    className: "filter-btn active",
    text: "MCP",
  });
  assert.equal(filter?.event, "filter_use");

  const card = classifyClickTarget({
    tag: "ARTICLE",
    className: "news-card",
    id: "news_1",
    text: "제목",
  });
  assert.equal(card?.event, "card_open");

  const theme = classifyClickTarget({
    tag: "BUTTON",
    id: "theme-toggle",
  });
  assert.equal(theme?.event, "feature_use");
  assert.equal(theme?.params.feature, "theme_toggle");

  const custom = classifyClickTarget({
    tag: "BUTTON",
    dataTrack: "compare_models",
    text: "1:1 비교",
  });
  assert.equal(custom?.event, "feature_use");
  assert.equal(custom?.params.feature, "compare_models");
});

test("ga4-adapter: property sanitization, batch request, and normalization", () => {
  assert.equal(sanitizePropertyId("properties/456789012"), "456789012");
  assert.equal(sanitizePropertyId(" 123-456 "), "123456");

  const req = buildGa4BatchRequest(30);
  assert.equal(req.requests.length, 5);
  assert.equal(req.requests[0].dateRanges[0].startDate, "30daysAgo");

  const mockBatch = {
    reports: [
      {
        rows: [
          {
            dimensionValues: [{ value: "20261206" }],
            metricValues: [
              { value: "100" },
              { value: "120" },
              { value: "280" },
              { value: "600" },
              { value: "14400" },
            ],
          },
          {
            dimensionValues: [{ value: "20261207" }],
            metricValues: [
              { value: "150" },
              { value: "180" },
              { value: "420" },
              { value: "900" },
              { value: "21600" },
            ],
          },
        ],
      },
      {
        rows: [
          {
            dimensionValues: [{ value: "/ai-weekly/news" }],
            metricValues: [{ value: "120" }, { value: "300" }, { value: "700" }, { value: "18000" }],
          },
        ],
      },
      {
        rows: [
          { dimensionValues: [{ value: "page_view" }], metricValues: [{ value: "700" }, { value: "200" }] },
          { dimensionValues: [{ value: "outbound_click" }], metricValues: [{ value: "140" }, { value: "95" }] },
          { dimensionValues: [{ value: "card_open" }], metricValues: [{ value: "85" }, { value: "70" }] },
        ],
      },
      {
        rows: [
          { dimensionValues: [{ value: "github.com / referral" }], metricValues: [{ value: "90" }, { value: "80" }] },
        ],
      },
      {
        rows: [
          { dimensionValues: [{ value: "desktop" }, { value: "South Korea" }], metricValues: [{ value: "180" }, { value: "210" }] },
          { dimensionValues: [{ value: "mobile" }, { value: "South Korea" }], metricValues: [{ value: "70" }, { value: "90" }] },
        ],
      },
    ],
  };

  const normalized = normalizeGa4BatchResponse(mockBatch, { source: "ga4-live", propertyId: "999", days: 7 });
  assert.equal(normalized.summary.activeUsers, 250);
  assert.equal(normalized.summary.sessions, 300);
  assert.equal(normalized.summary.pageviews, 700);
  assert.equal(normalized.summary.totalClicks, 225);
  assert.equal(normalized.summary.avgEngagementSec, 120);
  assert.equal(normalized.daily[0].date, "2026-12-06");
  assert.equal(normalized.countries[0].name, "South Korea");
  assert.equal(normalized.countries[0].users, 250);
  assert.equal(normalized.devices[0].name, "desktop");

  const demo = createDemoSnapshot(14);
  assert.equal(demo.source, "demo");
  assert.equal(demo.daily.length, 14);
  assert.ok(demo.summary.activeUsers > 0);
});
