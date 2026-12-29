import type { SessionCliPolicy } from '../../../../playtest/cli-policy';
import type { SessionOptions } from '../../../../playtest/types';
export const sessionCli: SessionCliPolicy = {
  options: { 'l9-route': { type: 'string' } },
  read(values, levels) {
    const route = values['l9-route'];
    if (route && (typeof route !== 'string' || !['road', 'countryside', 'dry-shortcut'].includes(route) || !levels.includes('L9')))
      throw new Error('--l9-route requires L9 and road, countryside or dry-shortcut');
    return { l9Route: route as SessionOptions['l9Route'] };
  },
};
declare module '../../../../playtest/types' {
  interface SessionOptions {
    /** Authored road selected by a logged map assist; all driving stays WASD. */
    l9Route?: 'road' | 'countryside' | 'dry-shortcut';
    l9Waypoints?: [number, number][];
  }
}
export const acceptanceSession = (level: string): Partial<SessionOptions> => ({ l9Route: level === 'L9' ? 'road' : undefined });
