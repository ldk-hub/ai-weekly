#!/usr/bin/env node
/**
 * scripts/analytics/fetch-ga4.js
 * 로컬 비공개 GA4 Data API v1 스냅샷 수집기 (.tmp/admin_analytics.json 저장 — .gitignore 보호)
 *
 * 사용법:
 *   1) Access Token 직접 전달:
 *      GA4_PROPERTY_ID=123456789 GA4_ACCESS_TOKEN="$(gcloud auth print-access-token)" node scripts/analytics/fetch-ga4.js --days=30
 *   2) 서비스 계정 JSON 키 파일 (외부 패키지 불필요, Node 내장 crypto RS256 JWT 서명):
 *      GA4_PROPERTY_ID=123456789 GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json node scripts/analytics/fetch-ga4.js --days=30
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import {
  GA4_API_BASE,
  sanitizePropertyId,
  buildGa4BatchRequest,
  normalizeGa4BatchResponse,
} from "../../site/src/shared/ga4-adapter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const OUT_FILE = path.join(ROOT, ".tmp", "admin_analytics.json");

function base64Url(input) {
  return Buffer.from(input)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

async function mintServiceAccountToken(keyPath) {
  const key = JSON.parse(fs.readFileSync(keyPath, "utf8"));
  if (!key.client_email || !key.private_key) {
    throw new Error("서비스 계정 JSON에 client_email 또는 private_key가 없습니다.");
  }
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: key.client_email,
      scope: "https://www.googleapis.com/auth/analytics.readonly",
      aud: key.token_uri || "https://oauth2.googleapis.com/token",
      exp: now + 3600,
      iat: now,
    })
  );
  const unsigned = `${header}.${claim}`;
  const sig = crypto
    .createSign("RSA-SHA256")
    .update(unsigned)
    .sign(key.private_key)
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

  const res = await fetch(key.token_uri || "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${sig}`,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(`OAuth 토큰 발급 실패: ${json.error_description || json.error || res.status}`);
  }
  return json.access_token;
}

async function resolveAccessToken() {
  if (process.env.GA4_ACCESS_TOKEN) return process.env.GA4_ACCESS_TOKEN.trim();
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return mintServiceAccountToken(process.env.GOOGLE_APPLICATION_CREDENTIALS);
  }
  throw new Error(
    "인증 수단이 필요합니다: GA4_ACCESS_TOKEN 또는 GOOGLE_APPLICATION_CREDENTIALS 환경변수를 설정하세요."
  );
}

async function main() {
  const propertyId = sanitizePropertyId(process.env.GA4_PROPERTY_ID);
  if (!propertyId) {
    throw new Error("GA4_PROPERTY_ID 환경변수가 필요합니다 (예: GA4_PROPERTY_ID=123456789).");
  }

  const daysArg = process.argv.find((a) => a.startsWith("--days="));
  const days = daysArg ? Number(daysArg.split("=")[1]) : 30;
  const token = await resolveAccessToken();

  const endpoint = `${GA4_API_BASE}/properties/${propertyId}:batchRunReports`;
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(buildGa4BatchRequest(days)),
  });

  const payload = await res.json();
  if (!res.ok) {
    throw new Error(`GA4 API 오류 (${res.status}): ${payload?.error?.message || "알 수 없는 오류"}`);
  }

  const normalized = normalizeGa4BatchResponse(payload, {
    source: "local-cli",
    propertyId,
    days,
  });

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(normalized, null, 2), "utf8");
  console.log(
    `✅ 로컬 비공개 GA4 스냅샷 저장 완료: ${OUT_FILE} (최근 ${normalized.days}일 · 방문자 ${normalized.summary.activeUsers} · PV ${normalized.summary.pageviews} · 클릭 ${normalized.summary.totalClicks})`
  );
}

main().catch((err) => {
  console.error(`❌ [fetch-ga4] ${err.message}`);
  process.exit(1);
});
