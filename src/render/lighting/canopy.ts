import { RepeatWrapping, TextureLoader } from 'three/webgpu';

// The deterministic shadow tile is baked by tools/assets/canopy.mjs.
// Leave it in data space. The shader reads coverage directly from red.
export async function canopy() {
  const tile = await new TextureLoader().loadAsync('/assets/textures/canopy.png');
  tile.wrapS = tile.wrapT = RepeatWrapping;
  return tile;
}
