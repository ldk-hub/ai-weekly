import * as THREE from "three";
import { getHanRiverCenterZ } from "./SeoulMapData.js";

const CITY_TILES = 8;
const OUTER_RADIUS = 4;

function findRiverMouth(terrain, x) {
  const half = terrain.size * 0.5;
  const step = terrain.size / terrain.res;
  const approximate = getHanRiverCenterZ(x);
  let best = null;
  let start = null;
  for (let z = -half; z <= half + step; z += step) {
    if (z <= half && terrain.getHeightAt(x, z) < terrain.waterLevel - 0.3) {
      start ??= z;
    } else if (start !== null) {
      const width = z - start;
      const center = start + width * 0.5;
      const score = width - 0.2 * Math.abs(center - approximate);
      if (width > step && (!best || score > best.score)) best = { center, width, score };
      start = null;
    }
  }
  return best;
}

/** Height and rendering share the same seam and river branches. */
export function sampleOuterTerrain(terrain, mouths, x, z) {
  const half = terrain.size * 0.5;
  const edgeX = THREE.MathUtils.clamp(x, -half, half);
  const edgeZ = THREE.MathUtils.clamp(z, -half, half);
  const distance = Math.hypot(x - edgeX, z - edgeZ);
  if (!distance) return terrain.getHeightAt(x, z);

  const hills = Math.sin(x * 0.00155 - z * 0.00215) * Math.cos(z * 0.0018 + x * 0.0012);
  const ridges = Math.pow(0.5 + 0.5 * hills, 2.5);
  const rolling = 9 + 58 * ridges + 5 * Math.cos(x * 0.011 + z * 0.007)
    + 4 * Math.sin(z * 0.013 - x * 0.005);
  let height = Math.max(2.5, rolling);
  const mouth = x < -half ? mouths.west : x > half ? mouths.east : null;
  if (mouth) {
    const overflow = Math.abs(x) - half;
    const center = mouth.center + Math.sin(overflow / 570) * 143
      + Math.sin(overflow / 1390) * 195;
    const riverHalf = THREE.MathUtils.lerp(mouth.width * 0.5, 64, Math.min(1, overflow / 650));
    const bank = THREE.MathUtils.smoothstep(Math.abs(z - center), riverHalf * 0.78, riverHalf + 42);
    height = THREE.MathUtils.lerp(terrain.waterLevel - 3.2, height, bank);
  }
  const blend = THREE.MathUtils.smoothstep(distance, 0, 245);
  return THREE.MathUtils.lerp(terrain.getHeightAt(edgeX, edgeZ), height, blend);
}

/** Streams only the landscape around the aircraft. The detailed city stays on its own terrain. */
export class SeoulFlightTerrain {
  constructor(terrain) {
    this.terrain = terrain;
    this.group = new THREE.Group();
    this.group.name = "SeoulFlightOutskirts";
    this.group.visible = false;
    this.tiles = new Map();
    this.pending = [];
    this.center = "";
    this.tileSize = terrain.size / CITY_TILES;
    this.resolution = Math.max(8, Math.round(terrain.res / CITY_TILES));
    this.material = terrain.terrainMat?.clone() ?? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
    this.waterGeometry = new THREE.PlaneGeometry(this.tileSize + 0.1, this.tileSize + 0.1).rotateX(-Math.PI / 2);
    this.waterMaterial = new THREE.MeshStandardMaterial({ color: 0x256487, roughness: 0.34, metalness: 0.08 });
    terrain.group.add(this.group);
    this.refresh();
  }

  refresh() {
    const half = this.terrain.size * 0.5;
    this.mouths = {
      west: findRiverMouth(this.terrain, -half),
      east: findRiverMouth(this.terrain, half),
    };
    for (const tile of this.tiles.values()) this.removeTile(tile);
    this.tiles.clear();
    this.pending.length = 0;
    this.center = "";
  }

  heightAt(x, z) {
    return sampleOuterTerrain(this.terrain, this.mouths, x, z);
  }

  update(x, z, active, nightFactor = 0) {
    this.group.visible = active;
    if (!active) return;
    const half = this.terrain.size * 0.5;
    const ix = Math.floor((x + half) / this.tileSize);
    const iz = Math.floor((z + half) / this.tileSize);
    const center = `${ix}:${iz}`;
    if (center !== this.center) {
      this.center = center;
      const needed = new Set();
      this.pending.length = 0;
      for (let tx = ix - OUTER_RADIUS; tx <= ix + OUTER_RADIUS; tx++) {
        for (let tz = iz - OUTER_RADIUS; tz <= iz + OUTER_RADIUS; tz++) {
          if (tx >= 0 && tx < CITY_TILES && tz >= 0 && tz < CITY_TILES) continue;
          const key = `${tx}:${tz}`;
          needed.add(key);
          if (!this.tiles.has(key)) this.pending.push({ key, tx, tz, distance: Math.hypot(tx - ix, tz - iz) });
        }
      }
      for (const [key, tile] of this.tiles) {
        if (needed.has(key)) continue;
        this.removeTile(tile);
        this.tiles.delete(key);
      }
      this.pending.sort((a, b) => b.distance - a.distance);
    }
    for (let i = 0; i < 6 && this.pending.length; i++) {
      const { key, tx, tz } = this.pending.pop();
      this.tiles.set(key, this.buildTile(tx, tz));
    }
    this.waterMaterial.color.setRGB(0.033 - nightFactor * 0.023, 0.125 - nightFactor * 0.084, 0.197 - nightFactor * 0.116);
  }

  buildTile(tx, tz) {
    const terrain = this.terrain;
    const half = terrain.size * 0.5;
    const x = (tx + 0.5) * this.tileSize - half;
    const z = (tz + 0.5) * this.tileSize - half;
    const geo = new THREE.PlaneGeometry(this.tileSize, this.tileSize, this.resolution, this.resolution).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const colors = new Float32Array(pos.count * 3);
    const low = new THREE.Color(0x59744b);
    const high = new THREE.Color(0x334d3f);
    const meadow = new THREE.Color(0x87955c);
    const rock = new THREE.Color(0x747267);
    const shore = new THREE.Color(0x7a8272);
    const edge = new THREE.Color();
    const color = new THREE.Color();
    let hasWater = false;
    for (let i = 0; i < pos.count; i++) {
      const wx = x + pos.getX(i);
      const wz = z + pos.getZ(i);
      const h = this.heightAt(wx, wz);
      pos.setY(i, h);
      uv.setXY(i, (wx + half) / terrain.size, (half - wz) / terrain.size);
      hasWater ||= h < terrain.waterLevel;
      const pattern = Math.cos(wx * 0.023 + wz * 0.017) * Math.sin(wz * 0.021 - wx * 0.013);
      color.copy(low).lerp(high, THREE.MathUtils.clamp(0.36 + pattern * 0.36 + h * 0.006, 0, 1));
      const fields = Math.sin(wx * 0.049 + wz * 0.008) * Math.sin(wz * 0.036 - wx * 0.002);
      color.lerp(meadow, THREE.MathUtils.smoothstep(fields, 0.19, 0.74) * (1 - THREE.MathUtils.smoothstep(h, 13, 29)) * 0.56);
      if (h < terrain.waterLevel + 2.5) color.lerp(shore, 0.68);
      if (h > 54) color.lerp(rock, Math.min(0.65, (h - 54) / 32));
      const distance = Math.max(Math.abs(wx), Math.abs(wz)) - half;
      if (distance < 215 && terrain.colorAttr) {
        const ix = Math.round(THREE.MathUtils.clamp((wx + half) / terrain.size, 0, 1) * terrain.res);
        const iz = Math.round(THREE.MathUtils.clamp((wz + half) / terrain.size, 0, 1) * terrain.res);
        const sample = iz * (terrain.res + 1) + ix;
        edge.setRGB(terrain.colorAttr.getX(sample), terrain.colorAttr.getY(sample), terrain.colorAttr.getZ(sample));
        color.lerp(edge, 1 - THREE.MathUtils.smoothstep(distance, 0, 215));
      }
      color.toArray(colors, i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, this.material);
    land.position.set(x, 0, z);
    land.receiveShadow = true;
    this.group.add(land);
    let water = null;
    if (hasWater) {
      water = new THREE.Mesh(this.waterGeometry, this.waterMaterial);
      water.position.set(x, terrain.waterLevel - 0.012, z);
      this.group.add(water);
    }
    return { land, water };
  }

  removeTile({ land, water }) {
    land.geometry.dispose();
    this.group.remove(land);
    if (water) this.group.remove(water);
  }

  dispose() {
    for (const tile of this.tiles.values()) this.removeTile(tile);
    this.tiles.clear();
    this.pending.length = 0;
    this.group.removeFromParent();
    this.material.dispose();
    this.waterGeometry.dispose();
    this.waterMaterial.dispose();
  }
}
