/**
 * L4 HUD toasts for the opening's consequences (PO 2026-12-17): the siren turning the horde, and the squad it calls in.
 */
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelHudHost, LevelHudWidget } from '../../../render/levelView';

export const sirenToasts = {
  siren: 'Siren on: the horde turns to the town hall',
  squad: 'Squad Bravo inbound, they hold the Lakeshore post with you',
  squadIn: 'Squad Bravo in position at the Lakeshore post',
} as const;

export function sirenWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const root = document.createElement('div');
  const stops = [
    world.events.on('l4.siren', event => host.showToast(sirenToasts.siren, event.tick + 300)),
    world.events.on('l4.squad', event => {
      if (event.type === 'l4.squad' && (event.phase === 'called' || event.phase === 'arrived'))
        host.showToast(event.phase === 'called' ? sirenToasts.squad : sirenToasts.squadIn, event.tick + 300);
    }),
  ];
  return {
    root,
    update: () => {},
    dispose: () => {
      for (const stop of stops) stop();
      root.remove();
    },
  };
}
