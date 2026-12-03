/** Defines generic evacuation audit steps and the observation fields supplied by level policies. */
import type { Game } from '../../../../src/game/Game';
import type { SceneSession } from '../../../scenelab/session';
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface EvacFields {}
type Api = NonNullable<Window['__SS__']>;
export interface EvacPolicy {
  outputPrefix(review: string | undefined, rosterSize: number): string;
  selected(review: string | undefined, negative: boolean): boolean;
  run(ctx: {
    session: SceneSession;
    load(level: string): Promise<void>;
    capture(name: string, at: number[], expected?: number, busId?: number): Promise<void>;
    out: string;
    rosterSize: number;
  }): Promise<void>;
  prepareCapture(ctx: { session: SceneSession; name: string; expected?: number; negative: boolean; occluded: boolean }): Promise<void>;
  read(game: Game, api: Api): object;
  verifyCapture(name: string, actual: EvacFields): void;
}
export const ordinaryEvac: EvacPolicy = {
  outputPrefix: () => '',
  selected: () => true,
  async run() {},
  async prepareCapture() {},
  read: () => ({}),
  verifyCapture() {},
};
