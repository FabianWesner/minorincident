/** Links between visual effect emitters and the event coordinator. */
import type { VfxBallistics } from './VfxBallistics';
import type { VfxTelegraphs } from './VfxTelegraphs';
import type { VfxEnvironment } from './VfxEnvironment';
import type { VfxGore } from './VfxGore';
import type { Vfx } from '../Vfx';
export interface VfxServices {
  ballistics: VfxBallistics;
  telegraphs: VfxTelegraphs;
  environment: VfxEnvironment;
  gore: VfxGore;
  receive: Vfx['receive'];
  effect: Vfx['effect'];
}
