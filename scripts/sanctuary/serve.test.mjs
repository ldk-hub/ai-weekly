import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createSanctuaryServer } from "./serve.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "..", "..", "dist");

function request(port, reqPath, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: reqPath, method, headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on("error", reject);
    req.end();
  });
}

test("sanctuary Cloud Run static server: routing, compression, MIME, cache, and security guards", async (t) => {
  const server = createSanctuaryServer({ distDir: DIST_DIR });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  t.after(() => new Promise((resolve) => server.close(resolve)));

  // 1. /healthz
  const health = await request(port, "/healthz");
  assert.equal(health.status, 200);
  assert.deepEqual(JSON.parse(health.body.toString("utf8")), { ok: true, service: "weekly-seoul-sanctuary" });

  // 2. / -> sanctuary.html (with gzip compression)
  const rootRes = await request(port, "/", { headers: { "Accept-Encoding": "gzip" } });
  assert.equal(rootRes.status, 200);
  assert.match(rootRes.headers["content-type"], /text\/html/);
  assert.equal(rootRes.headers["content-encoding"], "gzip");
  assert.equal(rootRes.headers["x-content-type-options"], "nosniff");
  const html = zlib.gunzipSync(rootRes.body).toString("utf8");
  assert.match(html, /위클리 서울/);

  // 3. Clean URL /news -> news.html
  const newsRes = await request(port, "/news", { method: "HEAD" });
  assert.equal(newsRes.status, 200);
  assert.match(newsRes.headers["content-type"], /text\/html/);

  // 4. GLB 3D asset MIME & immutable cache header
  const glbRes = await request(port, "/models/cars/han-v12.glb", { method: "HEAD" });
  assert.equal(glbRes.status, 200);
  assert.equal(glbRes.headers["content-type"], "model/gltf-binary");
  assert.match(glbRes.headers["cache-control"], /immutable/);

  // 5. Security guards: Path traversal (403), invalid method (405), missing file (404)
  const traversal = await request(port, "/%2e%2e/package.json");
  assert.equal(traversal.status, 403);

  const postRes = await request(port, "/", { method: "POST" });
  assert.equal(postRes.status, 405);

  const missing = await request(port, "/non-existent-path-xyz");
  assert.equal(missing.status, 404);
});
