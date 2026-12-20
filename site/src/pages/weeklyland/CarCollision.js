/**
 * 서울 차량 충돌 모듈 (THREE 비의존 순수 로직 · Node 단위 테스트 가능).
 * - 건물 풋프린트 폴리곤 / AABB 와 원형 차체의 정밀 충돌 해소
 * - 균일 격자 공간 인덱스로 근방 후보만 검사
 */

const DEFAULT_CELL = 24;

function pointSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq)) : 0;
  const cx = ax + dx * t;
  const cz = az + dz * t;
  return { cx, cz, d: Math.hypot(px - cx, pz - cz) };
}

function pointInPolygon(px, pz, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** 사각형(AABB) → 폴리곤 변환 헬퍼 */
export function rectToPolygon(minX, maxX, minZ, maxZ) {
  return [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]];
}

/**
 * @param {Array<{pts:number[][], topY:number}>} polys  월드 XZ 폴리곤 + 지붕 높이
 */
export function buildCollisionIndex(polys, cell = DEFAULT_CELL) {
  const grid = new Map();
  let count = 0;
  for (const poly of polys || []) {
    const pts = poly?.pts;
    if (!Array.isArray(pts) || pts.length < 3 || !Number.isFinite(poly.topY)) continue;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (!Number.isFinite(px) || !Number.isFinite(pz)) { minX = Infinity; break; }
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    if (!Number.isFinite(minX)) continue;
    const entry = { pts, topY: poly.topY, minX, maxX, minZ, maxZ, stamp: -1 };
    const gx0 = Math.floor(minX / cell), gx1 = Math.floor(maxX / cell);
    const gz0 = Math.floor(minZ / cell), gz1 = Math.floor(maxZ / cell);
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gz = gz0; gz <= gz1; gz++) {
        const k = `${gx},${gz}`;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(entry);
      }
    }
    count++;
  }
  return { grid, cell, count, stampCounter: 0 };
}

/**
 * 원형 차체(x,z,radius) 와 인덱스된 폴리곤 충돌 해소. state.x/z 를 직접 보정한다.
 * @returns {{roofY:number, hit:boolean, impact:number}}  impact = 법선 방향 진입 속도(m/s)
 */
export function resolveCarCollisions(index, state, radius = 1.65) {
  const result = { roofY: -Infinity, hit: false, impact: 0 };
  if (!index || !index.count) return result;
  const { grid, cell } = index;
  index.stampCounter++;
  const stamp = index.stampCounter;
  const gx0 = Math.floor((state.x - radius) / cell), gx1 = Math.floor((state.x + radius) / cell);
  const gz0 = Math.floor((state.z - radius) / cell), gz1 = Math.floor((state.z + radius) / cell);

  for (let gx = gx0; gx <= gx1; gx++) {
    for (let gz = gz0; gz <= gz1; gz++) {
      const list = grid.get(`${gx},${gz}`);
      if (!list) continue;
      for (const b of list) {
        if (b.stamp === stamp) continue;
        b.stamp = stamp;
        if (state.x < b.minX - radius || state.x > b.maxX + radius || state.z < b.minZ - radius || state.z > b.maxZ + radius) continue;

        const inside = pointInPolygon(state.x, state.z, b.pts);
        let bestD = Infinity, bx = 0, bz = 0;
        for (let i = 0, j = b.pts.length - 1; i < b.pts.length; j = i++) {
          const q = pointSegment(state.x, state.z, b.pts[j][0], b.pts[j][1], b.pts[i][0], b.pts[i][1]);
          if (q.d < bestD) { bestD = q.d; bx = q.cx; bz = q.cz; }
        }
        if (!inside && bestD >= radius) continue;

        // 지붕 위에 충분히 높게 올라탄 경우: 충돌 대신 지붕을 바닥으로 취급
        if (state.y >= b.topY - 1.35) {
          if (b.topY > result.roofY) result.roofY = b.topY;
          continue;
        }

        let nx, nz, pen;
        if (inside) {
          nx = bx - state.x; nz = bz - state.z; // 가장 가까운 변 쪽(바깥)으로 탈출
          const l = Math.hypot(nx, nz);
          if (l > 1e-6) { nx /= l; nz /= l; } else { nx = 1; nz = 0; }
          pen = bestD + radius;
        } else {
          nx = state.x - bx; nz = state.z - bz;
          const l = Math.hypot(nx, nz) || 1;
          nx /= l; nz /= l;
          pen = radius - bestD;
        }
        state.x += nx * pen;
        state.z += nz * pen;

        const fx = Math.sin(state.heading);
        const fz = Math.cos(state.heading);
        const into = fx * nx + fz * nz; // 법선(바깥) 대비 전진방향: 음수면 벽을 향함
        if (into < 0) {
          const impactSpeed = Math.abs(state.speed) * -into;
          if (impactSpeed > result.impact) result.impact = impactSpeed;
          state.speed *= Math.max(0.45, 1 + into * 0.5);
        }
        result.hit = true;
      }
    }
  }
  return result;
}

/** 수면 판정 (다리 위/육지는 false). terrain: getHeightAt / getWalkableHeightAt / waterLevel */
export function isWaterAt(terrain, x, z) {
  if (!terrain?.getHeightAt) return false;
  const water = terrain.waterLevel ?? -0.6;
  if (terrain.getHeightAt(x, z) >= water + 0.15) return false;
  const walk = terrain.getWalkableHeightAt ? terrain.getWalkableHeightAt(x, z) : water;
  return walk <= water + 0.16;
}

/** 속도 기반 서브스텝 개수 (프레임당 이동거리 ≤ maxStep m). */
export function computeSubSteps(speed, dt, maxStep = 1.0, maxSubSteps = 8) {
  const travel = Math.abs(speed) * Math.max(0, dt);
  return Math.max(1, Math.min(maxSubSteps, Math.ceil(travel / maxStep)));
}
