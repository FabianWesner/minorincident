import { Group } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { DistrictView } from '../DistrictView';
import type { ImpactSound } from '../district/SceneryView';
import { LooseView } from '../loose/LooseView';
import type { Materials } from '../Materials';
import { HangingCover } from './HangingCover';
import { WearView } from './WearView';

/** One owner for loose scenery and cosmetic wear: both load, step and dispose together. */
export class LandscapeView extends Group {
  readonly loose: LooseView;
  readonly wear: WearView;
  private readonly hanging: HangingCover;
  constructor(district: DistrictView, materials: Materials) {
    super();
    this.name = 'landscape';
    this.loose = new LooseView(district, materials);
    this.wear = new WearView(district);
    this.hanging = new HangingCover(district, this.wear);
    district.scenery.wear = this.wear;
    this.add(this.loose, this.wear);
  }
  populate(low: boolean): void {
    this.loose.populate(low);
    this.wear.prewarmLoad();
  }
  update(world: SimWorld, low: boolean, sound?: ImpactSound): void {
    this.loose.update(world, low, sound);
    this.wear.update(world);
    this.hanging.update(world);
  }
  dispose(): void {
    this.loose.dispose();
    this.wear.dispose();
    this.clear();
  }
}
