import * as THREE from "three";

export function surfaceHash(x, y, seed = 0) {
  const n = Math.imul(x + seed * 29, 1597334677) ^ Math.imul(y - seed * 13, 3812015801);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export function surfaceNoise(u, v, cellsX, cellsY, seed = 0) {
  const x = u * cellsX;
  const y = v * cellsY;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const fx = x - i;
  const fy = y - j;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const x0 = (i % cellsX + cellsX) % cellsX;
  const x1 = (x0 + 1) % cellsX;
  const y0 = (j % cellsY + cellsY) % cellsY;
  const y1 = (y0 + 1) % cellsY;
  return THREE.MathUtils.lerp(
    THREE.MathUtils.lerp(surfaceHash(x0, y0, seed), surfaceHash(x1, y0, seed), sx),
    THREE.MathUtils.lerp(surfaceHash(x0, y1, seed), surfaceHash(x1, y1, seed), sx),
    sy,
  );
}

function toTexture(data, width, height, label, srgb, wrapU) {
  const tex = new THREE.DataTexture(data, width, height);
  tex.name = label;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrapU ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// A single height field gives color wear, roughness and the relief the same UV registration.
// Pixel rows run from v=0 at the bottom, like non-flipped DataTextures.
export function bakeSurfaceMaps({ width, height, name, sample, wrapU = false, emissive = false, normalStrength = 7 }) {
  const count = width * height;
  const surface = new Float32Array(count);
  const color = new Uint8ClampedArray(count * 4);
  const rough = new Uint8ClampedArray(count * 4);
  const normal = new Uint8ClampedArray(count * 4);
  const emission = emissive ? new Uint8ClampedArray(count * 4) : null;
  const pixel = { rgb: 0xffffff, tint: 1, depth: 0, roughness: 1, emission: 0 };
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const offset = j * width + i;
      const k = offset * 4;
      sample((i + 0.5) / width, (j + 0.5) / height, pixel);
      color[k] = (pixel.rgb >> 16) * pixel.tint;
      color[k + 1] = ((pixel.rgb >> 8) & 255) * pixel.tint;
      color[k + 2] = (pixel.rgb & 255) * pixel.tint;
      color[k + 3] = 255;
      rough[k] = rough[k + 1] = rough[k + 2] = pixel.roughness * 255;
      rough[k + 3] = 255;
      surface[offset] = pixel.depth;
      if (emission) {
        const value = pixel.emission * 255;
        emission[k] = value;
        emission[k + 1] = value * 0.91;
        emission[k + 2] = value * 0.72;
        emission[k + 3] = 255;
      }
    }
  }
  for (let j = 0; j < height; j++) {
    const prevRow = Math.max(0, j - 1) * width;
    const nextRow = Math.min(height - 1, j + 1) * width;
    const row = j * width;
    for (let i = 0; i < width; i++) {
      const prev = i > 0 ? i - 1 : wrapU ? width - 1 : 0;
      const next = i < width - 1 ? i + 1 : wrapU ? 0 : width - 1;
      const nx = (surface[row + prev] - surface[row + next]) * normalStrength;
      const ny = (surface[prevRow + i] - surface[nextRow + i]) * normalStrength;
      const length = Math.hypot(nx, ny, 1);
      const k = (row + i) * 4;
      normal[k] = (nx / length * 0.5 + 0.5) * 255;
      normal[k + 1] = (ny / length * 0.5 + 0.5) * 255;
      normal[k + 2] = (1 / length * 0.5 + 0.5) * 255;
      normal[k + 3] = 255;
    }
  }
  const maps = {
    map: toTexture(color, width, height, name + " color", true, wrapU),
    normalMap: toTexture(normal, width, height, name + " normal", false, wrapU),
    roughnessMap: toTexture(rough, width, height, name + " roughness", false, wrapU),
  };
  if (emission) maps.emissiveMap = toTexture(emission, width, height, name + " window emission", true, wrapU);
  return maps;
}
