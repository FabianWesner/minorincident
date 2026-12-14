import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelHudHost, LevelHudWidget } from '../../../render/levelView';
import { completedObjective, parcelAccepted } from './completedObjective';
import type { GameEvent } from '../../../sim/world/types';

/** Keep the unarmed control visible while the courier learns to use weapons. */
export function onboardingWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const root = document.createElement('div');
  const suppressCaptionedBark = (event: GameEvent): void => {
    if ((event.type === 'civilian.bark' || event.type === 'ally.callout') && world.systems.missions?.state.l1 &&
      world.systems.missions?.state.l1?.say?.id === event.id) host.suppressBark(event);
  };
  const stops = [world.events.on('civilian.bark', suppressCaptionedBark, 19), world.events.on('ally.callout', suppressCaptionedBark, 19)];
  return {
    root,
    prepare() {
      if (parcelAccepted(world.systems.missions)) {
        host.presentObjectiveText('The technician has the parcel');
        host.presentObjectiveDistance(null);
      }
    },
    update() {
      const player = world.entities.get(1);
      const mission = world.systems.missions;
      const completed = mission?.state.l1 ? completedObjective(mission) : undefined;
      if (completed) host.presentCompletedObjective(completed.text);
      if (mission && player && !player.weapons?.LEFT && !player.weapons?.RIGHT) host.weaponPanel.hidden = false;
      if (!mission?.state.l1 || !player) {
        host.onboarding.setNotice(undefined);
        return;
      }
      if (player.health.current <= 0) {
        const place = mission.state.checkpoint === 'bat' ? 'the garage' : mission.state.checkpoint === 'accident' ? 'the facility' : 'the morning';
        host.onboarding.setNotice({ text: `You died · Returning to ${place}…`, action: 'respawn' });
        return;
      }
      host.onboarding.setNotice(undefined);
      host.onboarding.complete('selector');
      if (!player.weapons) {
        host.onboarding.defer('attack');
        host.onboarding.defer('second-side');
      }
      if ((host.onboarding.activeLessonAge ?? 0) >= 180) host.onboarding.suppressCurrent();
      if (mission.state.steps.weapon?.status === 'completed') {
        host.onboarding.complete('pickup');
        host.onboarding.complete('interact');
      }
      if (mission.state.steps.escape?.status === 'completed') host.onboarding.complete('evade', true);
    },
    dispose() { for (const stop of stops) stop(); root.remove(); },
  };
}
