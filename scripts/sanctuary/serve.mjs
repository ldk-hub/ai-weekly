#!/usr/bin/env node
/**
 * Google Cloud Run (Antigravity Apps Starter Tier 포함) 전용 위클리 서울(Sanctuary) 경량 정적 서버.
 * 외부 npm 의존성 없이 Node.js 표준 라이브러리만으로 0.0.0.0:${PORT:-8080}을 서빙한다.
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DIST_DIR = path.resolve(__dirname, "..", "..", "dist");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".glb": "model/gltf-binary",
  ".gltf": "model/gltf+json",
  ".bin": "application/octet-stream",
  ".wasm": "application/wasm",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".woff2": "font/woff2",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const COMPRESSIBLE_EXTS = new Set([
  ".html",
  ".js",
  ".mjs",
  ".css",
  ".json",
  ".svg",
  ".glb",
  ".gltf",
  ".xml",
  ".txt",
]);

const IMMUTABLE_PREFIXES = ["/assets/", "/models/", "/textures/", "/sanctuary-assets/"];

function isSubPath(rootDir, targetPath) {
  const rel = path.relative(rootDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function resolveRequestFile(distDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return { status: 400 };
  }

  if (decoded.includes("\0")) return { status: 400 };
  if (/(^|\/)\.\.(\/|$)/.test(decoded) || decoded.includes("\\")) {
    return { status: 403 };
  }

  const normalized = path.posix.normalize(decoded);
  const trimmed =
    normalized === "/" || normalized === "/sanctuary" || normalized === "/sanctuary/"
      ? "sanctuary.html"
      : normalized.replace(/^\/+/, "");

  const candidates = [trimmed];
  if (!path.extname(trimmed)) {
    candidates.push(`${trimmed}.html`, path.posix.join(trimmed, "index.html"));
  }

  for (const rel of candidates) {
    const abs = path.resolve(distDir, rel);
    if (!isSubPath(distDir, abs)) return { status: 403 };
    try {
      const stat = fs.statSync(abs);
      if (stat.isFile()) {
        return { status: 200, filePath: abs, stat, cachePath: `/${rel}` };
      }
    } catch {
      // 다음 후보 확인
    }
  }

  return { status: 404 };
}

function getCacheControl(cachePath, ext) {
  if (IMMUTABLE_PREFIXES.some((p) => cachePath.startsWith(p))) {
    return "public, max-age=31536000, immutable";
  }
  if (ext === ".html" || ext === ".json" || ext === ".xml") {
    return "public, max-age=60, must-revalidate";
  }
  return "public, max-age=3600";
}

function pickEncoding(req, ext, size) {
  if (size < 1024 || !COMPRESSIBLE_EXTS.has(ext)) return null;
  const ae = String(req.headers["accept-encoding"] || "");
  if (/\bbr\b/i.test(ae)) return "br";
  if (/\bgzip\b/i.test(ae)) return "gzip";
  return null;
}

export function createSanctuaryServer({ distDir = DEFAULT_DIST_DIR } = {}) {
  const rootDir = path.resolve(distDir);

  return http.createServer((req, res) => {
    const method = req.method || "GET";
    if (method !== "GET" && method !== "HEAD") {
      res.writeHead(405, { "Content-Type": "text/plain; charset=utf-8", Allow: "GET, HEAD" });
      res.end("Method Not Allowed");
      return;
    }

    const rawPath = String(req.url || "/").split("?")[0];
    if (rawPath === "/healthz") {
      const body = JSON.stringify({ ok: true, service: "weekly-seoul-sanctuary" });
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(method === "HEAD" ? undefined : body);
      return;
    }

    const resolved = resolveRequestFile(rootDir, rawPath);
    if (resolved.status !== 200) {
      res.writeHead(resolved.status, {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
      });
      const msg = resolved.status === 400 ? "Bad Request" : resolved.status === 403 ? "Forbidden" : "Not Found";
      res.end(method === "HEAD" ? undefined : msg);
      return;
    }

    const stat = resolved.stat || fs.statSync(resolved.filePath);
    const ext = path.extname(resolved.filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const encoding = pickEncoding(req, ext, stat.size);

    const headers = {
      "Content-Type": contentType,
      "Cache-Control": getCacheControl(resolved.cachePath, ext),
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      Vary: "Accept-Encoding",
    };

    if (encoding) {
      headers["Content-Encoding"] = encoding;
    } else {
      headers["Content-Length"] = String(stat.size);
    }

    res.writeHead(200, headers);
    if (method === "HEAD") {
      res.end();
      return;
    }

    const fileStream = fs.createReadStream(resolved.filePath);
    fileStream.on("error", () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });

    if (encoding === "br") {
      fileStream.pipe(zlib.createBrotliCompress()).pipe(res);
    } else if (encoding === "gzip") {
      fileStream.pipe(zlib.createGzip()).pipe(res);
    } else {
      fileStream.pipe(res);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 8080;
  const host = process.env.HOST || "0.0.0.0";
  const distDir = process.env.DIST_DIR ? path.resolve(process.env.DIST_DIR) : DEFAULT_DIST_DIR;

  if (!fs.existsSync(path.join(distDir, "sanctuary.html"))) {
    console.error(`[sanctuary-server] dist/sanctuary.html 없음 (${distDir}). 먼저 npm run build를 실행하세요.`);
    process.exit(1);
  }

  const server = createSanctuaryServer({ distDir });
  server.listen(port, host, () => {
    console.log(`[sanctuary-server] listening on http://${host}:${port} (dist=${distDir})`);
  });

  const shutdown = (signal) => {
    console.log(`[sanctuary-server] received ${signal}, shutting down...`);
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
