import { Color, Float32BufferAttribute, Mesh, Vector3, type Object3D } from 'three/webgpu';
import type { AssetViewTraits } from '../../assets/viewTraits';
import { palette } from '../../data/palette';
import { worldPalette } from '../../data/worldLook';

type Paint = NonNullable<AssetViewTraits['medicalPaint']>;

/** Model space, before a district fits the model to its placement. Keep
 * the emergency lights, flashing stripes and tent piping in their own red. */
function marked(kind: Paint, { x, y, z }: Vector3, teal: boolean) {
  // Teal is also used on beds, windows, counters and supply crates.
  if (teal) {
    if (kind === 'hospital') return x > 4.5 && y > 7 && Math.abs(z + 3.05) < 1.3;
    if (kind === 'camp') return Math.abs(x - 1.4) < 0.26 && Math.abs(z) < 0.18 && Math.abs(y - 1.43) < 0.15;
    if (kind === 'pharmacy') return (x > -1.16 && x < -1.12) || (x < -1.6 && z > 2.84 && z < 2.88);
    if (kind === 'aid' && y < 0.86) return false;
  }
  if (kind === 'rescue') return Math.abs(x + 0.407) < 0.45 && y > 1.92 && y < 2.8 && Math.abs(z) > 1.1;
  if (kind === 'aid') return x > 3.18 && x < 4.2 && (
    (y > 2.89 && z < -3 && z > -4) || (y > 0.84 && y < 1.2 && z < -2.95 && z > -3.48)
  );
  if (kind === 'hospital') return y > 7;
  if (kind === 'flight') return x > -0.5 && x < 0.3 && y > 1.65 && y < 2.5 && Math.abs(z) > 0.8;
  if (kind === 'camp') return y > 0.9 && z < 4;
  if (kind === 'pharmacy') return x < -1;
  return true;
}

/** Preserve the old world tint on the new teal surfaces. The palette
 * multiplies the shaded vertex colour by the material swatch in linear RGB. */
export function medicalPaint(root: Object3D, kind: Paint) {
  const pos = new Vector3();
  const target = new Color(kind === 'case' ? '#00c6ba' : palette.tealDark);
  const red = new Color(palette.survivorRed);
  const teal = new Color(palette.backpackTeal);
  const world = new Color(worldPalette.survivorRed);
  const ratio = new Color(target.r / red.r, target.g / red.g, target.b / red.b);
  const tealRatio = ratio.clone().multiply(world).multiply(new Color(1 / teal.r, 1 / teal.g, 1 / teal.b));
  root.updateMatrixWorld(true);
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    // The ring case ships teal. Use the original world swatch for the tint
    // calculation and the subsequent palette swap, including night lighting.
    if (kind === 'case' && node.material.name === 'pal_backpackTeal') node.material.name = 'pal_survivorRed';
    const isTeal = node.material.name === 'pal_backpackTeal';
    if (!isTeal && node.material.name !== 'pal_survivorRed') return;
    const tint = isTeal ? tealRatio : ratio;
    const { position, color } = node.geometry.attributes;
    const rgb = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
      const r = color?.getX(i) ?? 1, g = color?.getY(i) ?? 1, b = color?.getZ(i) ?? 1;
      if (marked(kind, pos.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld), isTeal)) {
        rgb.setXYZ(i, r * tint.r, r * tint.g, r * tint.b);
      } else rgb.setXYZ(i, r, g, b);
    }
    node.geometry.setAttribute('color', rgb);
  });
}
