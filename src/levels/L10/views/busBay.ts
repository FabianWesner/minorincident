import { MathUtils } from 'three';
import { Rng } from '../../../core/Rng';
import { palette } from '../../../data/palette';
import type { View } from '../../../render/View';
import { cureFringeCheckpoint } from '../data/story';

const stop = cureFringeCheckpoint.at;
const roofClearancePolar = MathUtils.degToRad(26);
const laneHalfLength = 16;
const transitionM = 14;
export const bay = { x: stop.x + 2, z: stop.z - 1.5, width: 13, depth: 2.8 };

/** Look past the duplex eaves toward the shelter without rotating the movement axes. */
export function shelterCamera(view: View): NonNullable<View['composeFollow']> {
  return (camera, target, radius) => {
    const along = Math.abs(target.x - stop.x);
    const across = Math.abs(target.z - stop.z);
    const clear =
      (1 - MathUtils.smoothstep(along, laneHalfLength, laneHalfLength + transitionM)) * (1 - MathUtils.smoothstep(across, 3, 10));
    target.z -= clear * 1.32;
    const polar = MathUtils.lerp(view.polar, roofClearancePolar, clear);
    camera.position.setFromSphericalCoords(radius, polar, view.azimuth).add(target);
  };
}

export function boardingLane(c: CanvasRenderingContext2D) {
  const width = 1300,
    depth = 280;
  c.scale(c.canvas.width / width, c.canvas.height / depth);
  c.fillStyle = palette.tealDark;
  c.fillRect(0, 0, width, depth);
  c.fillStyle = palette.mustardLight;
  c.fillRect(0, 0, width, 12);
  for (let x = 0; x < width; x += 100) c.fillRect(x, depth - 12, 72, 12);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = '900 111px sans-serif';
  c.fillStyle = palette.bandage;
  c.fillText('BUS STOP', width / 2, depth / 2);
  for (const x of [98, 225, 1075, 1202]) {
    c.beginPath();
    c.moveTo(x - 25, 50);
    c.lineTo(x + 27, depth / 2);
    c.lineTo(x - 25, depth - 50);
    c.strokeStyle = palette.mustardLight;
    c.lineWidth = 19;
    c.stroke();
  }
  const rng = new Rng(87, 'boarding lane');
  for (const y of [63, 225]) {
    const track = c.createLinearGradient(0, y - 31, 0, y + 31);
    track.addColorStop(0, palette.navy + '00');
    track.addColorStop(0.5, palette.navy + '85');
    track.addColorStop(1, palette.navy + '00');
    c.fillStyle = track;
    c.fillRect(0, y - 31, width, 62);
  }
  for (let i = 0; i < 4300; i++) {
    c.fillStyle = i % 4 ? palette.pantsCargo + '84' : palette.bone + '52';
    c.fillRect(rng.next() * width, rng.next() * depth, 1 + 16 * rng.next() ** 3, 1 + rng.next() * 3);
  }
}
