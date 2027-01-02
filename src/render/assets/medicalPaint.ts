import { Color, Float32BufferAttribute, Mesh, Vector3, type Object3D } from 'three/webgpu';
import type { AssetViewTraits } from '../../assets/viewTraits';
import { palette } from '../../data/palette';

type Paint = NonNullable<AssetViewTraits['medicalPaint']>;

/** Model space, before a district fits the model to its placement. Keep
 * the emergency lights, flashing stripes and tent piping in their own red. */
function marked(kind: Paint, { x, y, z }: Vector3) {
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

/** Raw GLBs use either shaded red paint or red vertices on a white
 * material. The imported material multiplies the vertex colour by its
 * swatch. Leave that swatch shared and compensate in linear RGB. */
export function medicalPaint(root: Object3D, kind: Paint) {
  const pos = new Vector3();
  const target = new Color(kind === 'case' ? '#00c6ba' : palette.tealDark);
  const base = new Color(palette.survivorRed);
  root.updateMatrixWorld(true);
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    // The ring case ships teal. Use the original world swatch for the tint
    // calculation and the subsequent palette swap, including night lighting.
    if (kind === 'case' && node.material.name === 'pal_backpackTeal') node.material.name = 'pal_survivorRed';
    if (node.material.name !== 'pal_survivorRed') return;
    const { position, color } = node.geometry.attributes;
    const rgb = new Float32BufferAttribute(new Float32Array(position.count * 3), 3);
    for (let i = 0; i < position.count; i++) {
      const r = color?.getX(i) ?? 1, g = color?.getY(i) ?? 1, b = color?.getZ(i) ?? 1;
      if (marked(kind, pos.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld))) {
        rgb.setXYZ(i, r * target.r / base.r, r * target.g / base.g, r * target.b / base.b);
      } else rgb.setXYZ(i, r, g, b);
    }
    node.geometry.setAttribute('color', rgb);
  });
}
