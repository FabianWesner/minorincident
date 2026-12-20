import { writeFileSync } from 'node:fs';
import { Vector3, Color } from 'three/webgpu';
import type { Page } from '@playwright/test';
import { ImpactMarks } from '../../src/render/district/ImpactMarks';
import { finishes } from '../../src/render/district/ImpactSurface';
import { cameraFraming } from '../../src/data/cameraFraming';

/** Project the actual GPU triangles onto flat swatches. One metre at the target of a 720p game camera. */
export async function matrix(page: Page, output: string) {
  const marks = new ImpactMarks(),
    normal = new Vector3(0, 0, 1),
    direction = new Vector3(0, 0, -1);
  const names = ['handgun', 'shotgun', 'army-mg', 'fire-axe', 'bat', 'fists', 'rocket-launcher'];
  const surfaces = Object.keys(finishes) as (keyof typeof finishes)[];
  const cells = surfaces.flatMap((finish, row) =>
    names.map((name, col) => {
      marks.reset();
      const count = name === 'shotgun' ? 7 : name === 'army-mg' ? 6 : 1;
      for (let i = 0; i < count; i++) {
        const point = new Vector3(
          (i - (count - 1) / 2) * 0.11,
          count === 1 ? 0 : Math.sin(i * 2.4) * (name === 'shotgun' ? 0.14 : 0.042),
          0,
        );
        marks.stamp({ point, normal, finish }, 'weapon.' + name, name === 'rocket-launcher' ? 5 : 0, direction, normal);
      }
      const position = marks.geometry.getAttribute('position'),
        color = marks.geometry.getAttribute('color');
      const faces = [];
      for (let i = 0; i < marks.geometry.drawRange.count; i += 3) {
        const xy = [0, 1, 2].flatMap(j => [position.getX(i + j), position.getY(i + j)]);
        const rgb = new Color(0);
        for (let j = 0; j < 3; j++) rgb.add(new Color().fromBufferAttribute(color, i + j));
        faces.push({ xy, fill: '#' + rgb.multiplyScalar(1 / 3).getHexString() });
      }
      return { row, col, faces };
    }),
  );
  marks.dispose();
  const scale = 720 / (2 * cameraFraming.radiusM * Math.tan((cameraFraming.fovDeg * Math.PI) / 360));
  const result = await page.evaluate(
    ({ cells, surfaces, scale }) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1760;
      canvas.height = 1256;
      const c = canvas.getContext('2d')!;
      c.fillStyle = '#192330';
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.textAlign = 'center';
      const swatches = ['#d9b795', '#aa6154', '#9d9890', '#455c6c', '#bc8858', '#477583', '#698147', '#b69a75', '#836048', '#4b8fa8'];
      const labels = ['Handgun', 'Pellets', 'MG', 'Axe', 'Bat', 'Fists', 'Rocket'];
      for (let panel = 0; panel < 2; panel++) {
        const x0 = 182 + panel * 794;
        c.font = 'bold 24px sans-serif';
        c.fillStyle = '#ffcf80';
        c.fillText(panel ? 'Zoom 1' : 'Close · zoom 0.5', x0 + 330, 37);
        c.font = '16px sans-serif';
        c.fillStyle = '#fff';
        labels.forEach((s, i) => c.fillText(s, x0 + i * 110, 74));
        for (const { row, col, faces } of cells) {
          const x = x0 + col * 110,
            y = 147 + row * 114;
          if (!panel && !col) {
            c.fillStyle = '#fff';
            c.fillText(surfaces[row], 64, y + 6);
          }
          c.save();
          c.translate(x, y);
          c.beginPath();
          c.rect(-53, -55, 106, 110);
          c.clip();
          c.fillStyle = swatches[row];
          c.fill();
          c.scale(scale * (panel ? 1 : 2), -scale * (panel ? 1 : 2));
          for (const { xy, fill } of faces) {
            c.beginPath();
            c.moveTo(xy[0], xy[1]);
            c.lineTo(xy[2], xy[3]);
            c.lineTo(xy[4], xy[5]);
            c.closePath();
            c.fillStyle = c.strokeStyle = fill;
            c.lineWidth = 0.004;
            c.fill();
            c.stroke();
          }
          c.restore();
        }
      }
      return canvas.toDataURL('image/jpeg', 0.91).split(',')[1];
    },
    { cells, surfaces, scale },
  );
  writeFileSync(output, Buffer.from(result, 'base64'));
}
