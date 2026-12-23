import * as THREE from 'three';

const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
const cache = new Map();
let anisotropy = 8;
export const setAnisotropy = (n) => { anisotropy = Math.min(16, n); };

/** Loads and decodes off the main thread. Resolves to a texture ready for the GPU. */
export function loadTexture(file, { srgb = true, mipmaps = true, wrap = true } = {}) {
  if (!cache.has(file)) {
    cache.set(file, loader.loadAsync(`textures/${file}`).then((bitmap) => {
      const t = new THREE.Texture(bitmap);
      t.flipY = false;
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.anisotropy = mipmaps ? anisotropy : 1;
      t.generateMipmaps = mipmaps;
      t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
      t.needsUpdate = true;
      return t;
    }));
  }
  return cache.get(file);
}

export async function loadBinary(file, Type = Float32Array) {
  const r = await fetch(`data/${file}`);
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return new Type(await r.arrayBuffer());
}
