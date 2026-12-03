/** Defines the generic setup, proof, mutation and presentation steps supplied by A/B tour policies. */
import type { Game } from '../../src/game/Game';
import type { TourStop } from './tour-types';
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface TourProofFields {}
type Api = NonNullable<Window['__SS__']>;
type Context = { a: Api; g: Game };
type Focus = { cameraTarget: [number, number, number] | null; actorFocus: { id: number; accessory: string; model?: string } | null };
export interface TourBrowserPolicy {
  level: string;
  setup(
    context: Context & {
      stop: TourStop;
      seed: number;
      seek(predicate: () => boolean, maxTicks?: number): Promise<void>;
      walkTo(target: { x: number; z: number }, stopM?: number): Promise<void>;
      driveRoute?: readonly (readonly number[])[];
      walkRoute?: readonly (readonly number[])[];
    },
  ): Promise<void>;
  proof(context: Context & { stop: TourStop; state: NonNullable<ReturnType<Api['missions']['state']>> }): object;
  mutate(
    context: Context & { ticks: number; stopId: string; scriptedNpc?: number; enabled(name: string): boolean; mutations: unknown[] },
  ): void;
  focus(context: Context & Focus & { stop: TourStop }): Focus;
  present(context: Context & { ticks: number; stopId: string; presentationReset: number[] }): void;
}
export const ordinaryTourPolicy: TourBrowserPolicy = {
  level: '',
  async setup() {},
  proof() {
    return {};
  },
  mutate() {},
  focus({ cameraTarget, actorFocus }) {
    return { cameraTarget, actorFocus };
  },
  present() {},
};
