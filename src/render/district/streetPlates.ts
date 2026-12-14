import type { Placement } from '../../content/districts/types';
/** The enamel, rim and two bolt heads share one facade atlas cell. */
export function enamel(c: CanvasRenderingContext2D, name: string, width: number, height: number) {
  const tile = 768,
    row = 216;
  c.scale(width / tile, height / row);
  c.translate(0, row / 2);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const coat = c.createLinearGradient(0, -row / 2, 0, row / 2);
  coat.addColorStop(0, '#2f8778');
  coat.addColorStop(0.54, '#155955');
  coat.addColorStop(1, '#113f46');
  c.fillStyle = coat;
  c.fillRect(0, -row / 2, tile, row);
  c.strokeStyle = '#f9dd9d';
  c.lineWidth = 6;
  c.beginPath();
  c.roundRect(11, -row / 2 + 11, tile - 22, row - 22, 24);
  c.stroke();
  c.font = 'bold 153px Georgia, serif';
  c.fillStyle = '#12323c';
  c.fillText(name, tile / 2, 12, 634);
  c.fillStyle = '#fff6db';
  c.fillText(name, tile / 2, 6, 634);
  for (const x of [42, tile - 42]) {
    c.beginPath();
    c.fillStyle = '#ffbd47';
    c.arc(x, 0, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#985625';
    c.fillRect(x - 7, -1.5, 14, 3);
  }
}

const bladeWidth = 1.292,
  bladeHeight = 0.354,
  bladeCentres = [2.265, 2.65];
const faceOffset = { front: 0.112, back: -0.126 };
/** Four corners in placement space for one face of one blade. */
export function streetQuad(positions: number[], p: Pick<Placement, 'position' | 'yaw' | 'scale'>, blade: number, side: number) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  const x = (side > 0 ? faceOffset.front : faceOffset.back) * p.scale[0];
  for (const [across, up] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const z = (-side * across * bladeWidth * p.scale[2]) / 2;
    const y = (bladeCentres[blade] + (up * bladeHeight) / 2) * p.scale[1];
    positions.push(p.position[0] + c * x + s * z, p.position[1] + y, p.position[2] - s * x + c * z);
  }
}
