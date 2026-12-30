import * as THREE from 'three';

export interface VectorEarthData {
  land: Array<Array<[number, number]>>;
  lakes: Array<Array<[number, number]>>;
  rivers: Array<Array<[number, number]>>;
  coastalSparks: Array<[number, number]>;
}

let cachedEarthData: VectorEarthData | null = null;
let loadPromise: Promise<VectorEarthData> | null = null;

/** Loads clean Natural Earth 1:50m physical vectors from static `/worlds/earth-50m.json`. */
export async function loadVectorEarthData(url = '/worlds/earth-50m.json'): Promise<VectorEarthData> {
  if (cachedEarthData) return cachedEarthData;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to load vector earth data (${res.status})`);
      }
      const data = (await res.json()) as VectorEarthData;
      cachedEarthData = data;
      return data;
    } catch (error) {
      loadPromise = null;
      throw error;
    }
  })();

  return loadPromise;
}

/**
 * Rasterizes Natural Earth 1:50m land & lake polygons onto a crisp 4096x2048 mask
 * (R=255 for land, 0 for ocean/lakes). Falls back to a 1x1 dark texture without Canvas 2D.
 */
export function buildVectorLandTexture(data: VectorEarthData): THREE.Texture {
  const width = 4096;
  const height = 2048;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return fallback;
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);

  const toX = (lon: number) => ((lon + 180) / 360) * width;
  const toY = (lat: number) => ((90 - lat) / 180) * height;

  ctx.fillStyle = '#ffffff';
  for (const ring of data.land) {
    if (ring.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(toX(ring[0][0]), toY(ring[0][1]));
    for (let i = 1; i < ring.length; i += 1) {
      ctx.lineTo(toX(ring[i][0]), toY(ring[i][1]));
    }
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = '#000000';
  for (const ring of data.lakes) {
    if (ring.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(toX(ring[0][0]), toY(ring[0][1]));
    for (let i = 1; i < ring.length; i += 1) {
      ctx.lineTo(toX(ring[i][0]), toY(ring[i][1]));
    }
    ctx.closePath();
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}
