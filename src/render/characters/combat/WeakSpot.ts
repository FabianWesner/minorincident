import {
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Float32BufferAttribute,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshBasicNodeMaterial,
  SRGBColorSpace,
} from 'three/webgpu';
import { megaAlphaDrawnHeight } from '../../npc/figureHeight';

/** Proportions of the Mega's exposed-back wound marker, measured against its drawn standing height.
 * The Mega's torso mesh spans 0.16 of its height behind the root and 0.2 of its height tall. */
export const weakSpotFractions = {
  backOffset: 0.165,
  centreHeight: 0.54,
  width: 0.1,
  height: 0.13,
  thickness: 0.018,
  pulse: 0.07,
} as const;

export function weakSpotMetrics(figureHeight: number) {
  return {
    backOffset: figureHeight * weakSpotFractions.backOffset,
    centreHeight: figureHeight * weakSpotFractions.centreHeight,
    width: figureHeight * weakSpotFractions.width,
    height: figureHeight * weakSpotFractions.height,
    thickness: figureHeight * weakSpotFractions.thickness,
  };
}

/** Surface pose of the Mega's back wound marker: behind the torso surface, centred on the back, scaled with the figure. */
export function weakSpotTransform(
  transform: { x: number; y: number; z: number; yaw: number },
  tick: number,
  figureHeight = megaAlphaDrawnHeight,
) {
  const size = weakSpotMetrics(figureHeight),
    pulse = 1 + weakSpotFractions.pulse * Math.sin(tick / 6);
  return {
    position: [
      transform.x - Math.cos(transform.yaw) * size.backOffset,
      transform.y - 0.7 + size.centreHeight,
      transform.z + Math.sin(transform.yaw) * size.backOffset,
    ] as const,
    yaw: transform.yaw,
    scale: [size.thickness * pulse, size.height * pulse, size.width * pulse] as const,
  };
}

/** A slightly domed patch in the YZ plane whose outward bulge points along local -X (the Mega's back). */
export function weakSpotGeometry() {
  const columns = 6,
    rows = 6,
    positions: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  for (let row = 0; row <= rows; row++) {
    const v = row / rows - 0.5;
    for (let column = 0; column <= columns; column++) {
      const u = column / columns - 0.5;
      const bulge = (1 - (2 * u) ** 2) * (1 - (2 * v) ** 2);
      positions.push(-0.5 * bulge, v, u);
      uv.push(u + 0.5, v + 0.5);
    }
  }
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const a = row * (columns + 1) + column,
        b = a + 1,
        c = a + columns + 1,
        d = c + 1;
      faces.push(a, c, b, b, c, d);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

/** Clotted, ragged torn-tissue swatch with a transparent cut-out edge (not an opaque disc). */
export function weakSpotTexture() {
  const size = 64,
    pixels = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = ((2 * i + 1) / size - 1) * 1.05,
        y = ((2 * j + 1) / size - 1) * 0.94;
      const angle = Math.atan2(y, x);
      const edge = 0.84 + 0.11 * Math.sin(3 * angle + 0.7) + 0.065 * Math.cos(5 * angle - 1.2) + 0.04 * Math.sin(9 * angle + 0.3);
      const grain = Math.sin(37 * x + 17 * y) * Math.sin(21 * y - 11 * x);
      const radius = Math.hypot(x, y) + 0.045 * Math.sin(7 * angle) + grain * 0.035;
      const alpha = radius < edge ? 255 : 0;
      // A diagonal raw core inside the dark clotted rim, with exposed pale fibres.
      const along = x * 0.78 + y * 0.62,
        across = x * 0.62 - y * 0.78;
      const core = Math.hypot(along / 0.5, across / (0.17 + 0.035 * Math.sin(11 * along))) + grain * 0.04;
      const slit = Math.abs(across - 0.07 * Math.sin(6 * along)) < 0.035 + 0.01 * grain;
      const fibre = Math.sin(18 * across + 6 * along) + Math.cos(13 * along - 3 * across) + grain * 0.4;
      let tint: number;
      if (radius > edge - 0.13) tint = 0x3c0b14;
      else if (radius > edge - 0.27) tint = 0x6d0f20;
      else if (slit) tint = 0x260810;
      else if (core < 0.72 && fibre > 0.45) tint = 0xd7a08b;
      else if (core < 1 && fibre > 1.05) tint = 0xc75a50;
      else if (fibre > 1.35) tint = 0xb5343c;
      else tint = radius > 0.42 ? 0x8b1324 : 0x9f1c2b;
      const k = (j * size + i) * 4;
      pixels[k] = tint >> 16;
      pixels[k + 1] = (tint >> 8) & 255;
      pixels[k + 2] = tint & 255;
      pixels[k + 3] = alpha;
    }
  const map = new DataTexture(pixels, size, size);
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function weakSpotMaterial() {
  const map = weakSpotTexture();
  const material = new MeshBasicNodeMaterial({
    map,
    alphaTest: 0.35,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  return { material, map };
}
