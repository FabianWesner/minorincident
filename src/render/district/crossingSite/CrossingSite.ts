import { BufferGeometry, Float32BufferAttribute, Mesh, RepeatWrapping } from 'three/webgpu';
import { float } from 'three/tsl';
import type { LevelViewHost } from '../../levelView';
import { paint } from '../signCanvas';
import { DistrictDressing } from '../DistrictDressing';
import { crossingCrash, farBankRoad } from '../../../content/districts/crossingCrash';
import { channel, channelX, reflections, riverbanks } from './creek';
import { shoulder } from './shoulder';
import { span, spanBays } from './span';
import { surface } from './macadam';

function farBankStrip(): BufferGeometry {
  const x0 = crossingCrash.gully.x + crossingCrash.gully.half,
    r = farBankRoad.width / 2,
    pos: number[] = [],
    uv: number[] = [];
  for (const x of [x0, farBankRoad.toX])
    for (const side of [1, -1]) {
      pos.push(x, farBankRoad.height, side * r);
      uv.push(x / farBankRoad.repeatM, 0.5 - side * 0.5);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex([0, 2, 1, 1, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/**
 * The bridge crash site both levels draw (PO 2026-12-17: L10 has to open on what L9 ends on): the river in the shared gully
 * (water, cut banks, boulders and reeds), the far bank's road piece and the gravel run-off either side of it and, once the span has
 * broken, its four fallen bays hanging into the gully. L9 animates the bays itself while they fall (`fallen: false`).
 */
export class CrossingSite extends DistrictDressing {
  constructor(host: LevelViewHost, options: { fallen: boolean }) {
    super(host, 'crossing');
    const low = host.quality() === 'low',
      size = low ? 1024 : 2048;
    for (const district of host.districts()?.world.districts ?? []) {
      const remaining = district.decay.placements.filter(p => !district.decay.removed.includes(p.id));
      for (const bank of riverbanks(low, remaining)) this.model(bank, channelX, 0, 0, 'whole');
    }
    const flow = paint(size / 4, size, reflections);
    flow.wrapT = RepeatWrapping;
    this.paving('creek', flow, channel());
    // The far bank's run-off: from the gully lip 23 m east, outside the 12 m road (the near bank's belongs to L9's approach).
    const lip = crossingCrash.gully.x + crossingCrash.gully.half,
      length = 23,
      rim = 8;
    for (const side of [-1, 1])
      this.floor(
        'shoulder' + side,
        paint(size / 2, size / 8, shoulder),
        lip + length / 2,
        rim * side,
        length,
        4,
        0.028,
        side > 0 ? 0 : Math.PI,
      );
    const road = paint(size, Math.round((size * farBankRoad.width) / farBankRoad.repeatM), c => surface(c, 'road'));
    road.wrapS = RepeatWrapping;
    this.paving('far-bank-road', road, farBankStrip(), { road: float(0.92) });
    if (!options.fallen || !host.materials) return;
    const finish = host.materials.fromVertexColors('crossing:structure'),
      geometry = span(low).geometry();
    for (let i = 0; i < spanBays.count; i++) {
      const bay = new Mesh(geometry, finish);
      bay.castShadow = bay.receiveShadow = true;
      bay.position.set(spanBays.fromX + i * spanBays.length, spanBays.deckHeight - spanBays.drop, 0);
      bay.rotation.z = spanBays.roll;
      this.object.add(bay);
    }
  }
}
