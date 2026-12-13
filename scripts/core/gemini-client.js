"use strict";

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";
const DEFAULT_TIMEOUT_MS = Number(process.env.GEMINI_TIMEOUT_MS || 90000);
const DEFAULT_MAX_RETRIES = Number(process.env.GEMINI_MAX_RETRIES || 2);
const DEFAULT_MAX_OUTPUT_TOKENS = Number(process.env.GEMINI_MAX_OUTPUT_TOKENS || 32768);
const RETRYABLE_STATUS = new Set([408, 429, 500, 502, 503, 504]);

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 마크다운 코드 펜스(```json ... ```)나 앞뒤 부가 텍스트가 섞인 응답에서도
 * JSON 페이로드를 안전하게 파싱합니다.
 */
function parseJsonLoose(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) throw new Error("Gemini returned empty response");
  try {
    return JSON.parse(trimmed);
  } catch {}

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    try {
      return JSON.parse(fenced[1].trim());
    } catch {}
  }

  const objStart = trimmed.indexOf("{");
  const objEnd = trimmed.lastIndexOf("}");
  if (objStart >= 0 && objEnd > objStart) {
    try {
      return JSON.parse(trimmed.slice(objStart, objEnd + 1));
    } catch {}
  }

  const arrStart = trimmed.indexOf("[");
  const arrEnd = trimmed.lastIndexOf("]");
  if (arrStart >= 0 && arrEnd > arrStart) {
    try {
      return JSON.parse(trimmed.slice(arrStart, arrEnd + 1));
    } catch {}
  }

  throw new Error(`Gemini returned non-JSON response: ${trimmed.slice(0, 120)}`);
}

function parseRetryAfterMs(headerVal) {
  if (!headerVal) return null;
  const secs = Number(headerVal);
  if (Number.isFinite(secs) && secs >= 0) return Math.min(secs * 1000, 30000);
  const ts = Date.parse(headerVal);
  if (Number.isFinite(ts)) return Math.min(Math.max(0, ts - Date.now()), 30000);
  return null;
}

async function callGeminiJson({
  apiKey,
  model = DEFAULT_MODEL,
  prompt,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  maxRetries = DEFAULT_MAX_RETRIES,
  maxOutputTokens = DEFAULT_MAX_OUTPUT_TOKENS,
  fetchImpl = fetch,
  sleepImpl = defaultSleep,
}) {
  if (!apiKey) throw new Error("GEMINI_API_KEY is missing");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const payload = JSON.stringify({
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: "application/json",
      maxOutputTokens,
    },
  });

  let lastErr = null;
  const totalAttempts = Math.max(1, maxRetries + 1);

  for (let attempt = 0; attempt < totalAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: payload,
        signal: controller.signal,
      });

      if (!res.ok) {
        let detail = "";
        try {
          detail = (await res.text()).replace(/\s+/g, " ").trim().slice(0, 160);
        } catch {}
        const err = new Error(`Gemini API error: HTTP ${res.status}${detail ? ` (${detail})` : ""}`);
        err.status = res.status;
        if (RETRYABLE_STATUS.has(res.status) && attempt < totalAttempts - 1) {
          const retryMs = parseRetryAfterMs(res.headers?.get?.("retry-after")) ?? Math.min(15000, 1500 * (2 ** attempt));
          lastErr = err;
          await sleepImpl(retryMs);
          continue;
        }
        throw err;
      }

      const data = await res.json();
      const parts = data.candidates?.[0]?.content?.parts || [];
      const text = parts.map((p) => p?.text || "").join("").trim();
      if (!text) {
        const blockReason = data.promptFeedback?.blockReason || data.candidates?.[0]?.finishReason || "empty";
        const err = new Error(`Gemini returned empty response (${blockReason})`);
        err.retryable = blockReason === "empty";
        if (err.retryable && attempt < totalAttempts - 1) {
          lastErr = err;
          await sleepImpl(1500 * (2 ** attempt));
          continue;
        }
        throw err;
      }
      return parseJsonLoose(text);
    } catch (err) {
      const isTimeout = err?.name === "AbortError" || err?.name === "TimeoutError";
      const isNetwork = err instanceof TypeError || /fetch failed|ECONNRESET|ETIMEDOUT|socket/i.test(err?.message || "");
      const isRetryable = isTimeout || isNetwork || RETRYABLE_STATUS.has(err?.status);
      lastErr = isTimeout ? new Error(`Gemini API timeout after ${timeoutMs}ms`) : err;
      if (isRetryable && attempt < totalAttempts - 1) {
        await sleepImpl(Math.min(15000, 1500 * (2 ** attempt)));
        continue;
      }
      throw lastErr;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastErr || new Error("Gemini API request failed");
}

module.exports = { DEFAULT_MODEL, callGeminiJson, parseJsonLoose };
