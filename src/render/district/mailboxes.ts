import { assetView } from '../../assets/viewTraits';
import { Color, Group, Mesh, PlaneGeometry } from 'three';
import type { Materials } from '../Materials';
import { paint } from './signCanvas';

type Brush = CanvasRenderingContext2D;
const cream = '#fff2ca',
  gold = '#ffbd42',
  red = '#ee5840',
  pine = '#153f43';

function card(c: Brush, x: number, y: number, w: number, h: number, r: number, fill: string) {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function wings(c: Brush, x: number, y: number) {
  for (const k of [1, -1]) {
    c.save();
    c.translate(x, y);
    c.scale(k, 1);
    c.transform(1, -0.25, 0, 1, 0, 0);
    for (let i = 0; i < 3; i++) card(c, 56, -26 + i * 27, 109 - i * 24, 19, 9.5, cream);
    c.restore();
  }
  card(c, x - 68, y - 59, 136, 122, 12, pine);
  card(c, x - 61, y - 52, 122, 107, 9, '#e18835');
  card(c, x - 61, y - 52, 122, 91, 8, gold);
  card(c, x - 10, y - 52, 20, 107, 0, '#9a532f');
  card(c, x + 17, y - 38, 35, 23, 2, cream);
}

/** Keep the old enamel colors, parcel wings, airmail stripes and lettering.
 * A printed face survives simplification of the extruded glyphs at a distance. */
function depot(c: Brush) {
  const bg = c.createLinearGradient(0, 0, 0, 192);
  bg.addColorStop(0, '#2b7070');
  bg.addColorStop(0.55, '#154252');
  bg.addColorStop(1, '#122e40');
  c.fillStyle = bg;
  c.fillRect(0, 0, 1536, 192);
  for (const y of [10, 178]) card(c, 8, y, 1520, 4, 2, gold);
  for (const x of [18, 1427]) {
    c.save();
    c.translate(x, 0);
    c.transform(1, 0, -0.285, 1, 0, 0);
    for (const [j, ink] of [red, cream, red].entries()) card(c, 48 + j * 27, 22, 16, 148, 1, ink);
    c.restore();
  }
  wings(c, 286, 96);
  c.font = '900 116px Georgia, serif';
  c.fillStyle = '#101f2a';
  c.fillText('PARCEL SERVICE', 944, 108, 938);
  c.fillStyle = cream;
  c.fillText('PARCEL SERVICE', 944, 100, 938);
}

function van(c: Brush, district: string) {
  card(c, 0, 0, 768, 384, 0, cream);
  card(c, 9, 8, 750, 368, 12, '#197570');
  card(c, 15, 14, 738, 356, 9, cream);
  c.font = '900 128px Arial, sans-serif';
  c.fillStyle = pine;
  c.fillText('MEDICAL', 384, 105, 664);
  c.fillText('COURIER', 384, 224, 664);
  card(c, 34, 291, 700, 62, 9, '#126261');
  c.fillStyle = cream;
  c.font = 'bold 43px Arial, sans-serif';
  c.fillText(district, 384, 325, 544);
  for (const x of [82, 686]) card(c, x - 17, 319, 34, 7, 3, gold);
}

/** The collection door and both end panels carry a fired enamel badge.
 * Leave a border around the original hinge, lock, front slot and legs. */
function collection(c: Brush) {
  card(c, 0, 0, 512, 608, 0, '#142961');
  card(c, 6, 6, 500, 596, 26, cream);
  card(c, 17, 17, 478, 574, 18, '#173f92');
  card(c, 29, 32, 454, 416, 5, '#1656be');
  for (const y of [64, 414]) {
    c.save();
    c.translate(0, y);
    c.transform(1, 0, -0.5, 1, 0, 0);
    for (let i = 0; i < 13; i++) card(c, 62 + i * 33, -14, 21, 28, 1, i % 2 ? red : cream);
    c.restore();
  }
  wings(c, 256, 193);
  c.fillStyle = cream;
  c.font = '900 110px Arial, sans-serif';
  c.fillText('POST', 256, 338, 386);
  c.font = 'bold 42px Arial, sans-serif';
  c.fillText('COLLECTION', 256, 516, 388);
  for (const x of [51, 461]) for (const y of [48, 560]) card(c, x - 6, y - 6, 12, 12, 6, gold);
}

export function parcelPanel(id: string, materials: Materials, district = 'C O L D   C H A I N') {
  const panel = assetView(id)?.parcelPanel;
  if (!panel) return;
  const draw = panel === 'van' ? (c: Brush) => van(c, district) : panel === 'collection' ? collection : depot;
  const shop = panel === 'depot';
  const box = panel === 'collection';
  const texture = shop ? paint(1536, 192, draw) : box ? paint(512, 608, draw) : paint(768, 384, draw);
  const geometry = shop ? new PlaneGeometry(4.352, 0.544) : box ? new PlaneGeometry(0.502, 0.596) : new PlaneGeometry(1.626, 0.83);
  const root = new Group();
  const material = materials.fromTexture('surface:dispatch', texture, new Color(1.37, 1.37, 1.37));
  material.userData.batchFeatures = 'surface:dispatch';
  for (const side of shop ? [1] : box ? [-1, 0, 1] : [-1, 1]) {
    const mesh = new Mesh(geometry, material);
    mesh.name = 'parcel-lettering';
    mesh.receiveShadow = true;
    if (box) {
      mesh.position.set(side ? 0 : -0.339, 0.767, side ? 0.461 * side : 0.025);
      mesh.rotation.y = side === 0 ? -Math.PI / 2 : side < 0 ? Math.PI : 0;
    } else if (shop) {
      mesh.position.set(1.627, 3.075, 0);
      mesh.rotation.y = Math.PI / 2;
    } else {
      mesh.position.set(-0.425, 2.03, side * 1.061);
      mesh.rotation.y = side < 0 ? Math.PI : 0;
    }
    root.add(mesh);
  }
  return { root, geometry, texture };
}
