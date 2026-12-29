/** Generic discovery-search session contract; levels own their route memory and screen goals. */
import type { Page } from 'playwright';
import type { Eyes } from './eyes';
import type { CaptureContext } from './capture-context';
type Point = { x: number; y: number; z: number };
export interface SearchSession {
  reset(): void;
  startFields(): object;
  run(
    eyes: Eyes,
    services: Pick<CaptureContext, 'page' | 'log' | 'press' | 'releaseAim' | 'hold'> & {
      run: { assists: number };
      assist(what: string, data?: object): void;
    },
    ring: Point | null,
  ): Promise<{ handled: boolean; ring: Point | null } | undefined>;
  screen(eyes: Eyes, page: Page, ring: Point | null): Promise<{ x: number; y: number } | null>;
}
const ordinarySearchSession: SearchSession = {
  reset() {},
  startFields() {
    return {};
  },
  async run() {
    return undefined;
  },
  async screen() {
    return null;
  },
};
export const ordinarySearch = (): SearchSession => ordinarySearchSession;
