/** Links between blast shading, pooled emission and live fire-source services. */
import type { BlastShaders } from './BlastShaders';
import type { BlastSources } from './BlastSources';
import type { BlastParticles } from './BlastParticles';
import type { BlastFlames } from './BlastFlames';
import type { Blasts } from '../Blasts';
export interface BlastServices {
  shaders: BlastShaders;
  sources: BlastSources;
  particles: BlastParticles;
  flames: BlastFlames;
  glow: Blasts['glow'];
  writeFireShadow: Blasts['writeFireShadow'];
  writeFireColumn: Blasts['writeFireColumn'];
  clearFlameJet: Blasts['clearFlameJet'];
}
