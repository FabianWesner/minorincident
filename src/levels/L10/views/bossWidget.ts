import { l10PursuitOf } from '../services';
import type { SimWorld } from '../../../sim/root/SimWorld';
import type { LevelHudWidget, LevelHudHost } from '../../../render/levelView';
import { node, button, setHidden, style, text, attribute } from '../../../ui/dom';
import { healthFraction } from '../../../ui/health';
import { devicePrompt } from '../../../ui/devicePrompt';
import { l10EncountersOf } from '../services';
import { checkpointName } from '../../../presentation/levelPresentation';
import { l10Of } from '../access';
import { hangarBriefingText } from '../hangarBriefing';

/** Attach the paused credits control while this level's HUD is mounted. */
export function installCreditsSkip(world: SimWorld): () => void {
  return world.events.on('mission.signal', event => {
    if (event.type === 'mission.signal' && event.name === 'credits.skip') l10Of(world.systems.missions)?.epilogue.skip();
  });
}

/** The finale's Mega Alpha health bar. */
export function bossWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const stopCredits = installCreditsSkip(world);
  const container = document.createElement('div');
  const action = button('dispersal-action', 'Activate dispersal console', () => host.interact());
  action.className = 'hud-dispersal-action';
  action.hidden = true;
  const actions: Record<string, { label: string; explicit: boolean }> = {
    install: { label: 'Install cure', explicit: false },
    hold: { label: 'Activate dispersal console', explicit: true },
    release: { label: 'Release cure', explicit: true },
  };
  const root = node('div', 'mega-boss-bar'), name = document.createElement('span');
  const fill = document.createElement('i'), track = document.createElement('div');
  root.className = 'hud-boss-bar';
  root.hidden = true;
  root.setAttribute('role', 'progressbar');
  root.setAttribute('aria-label', 'Mega Alpha health');
  track.className = 'hud-boss-track';
  track.append(fill);
  root.append(name, track);
  container.append(root, action);
  const stop = world.events.on('checkpoint.set', event => {
    if (event.type === 'checkpoint.set')
      host.showToast(`Checkpoint: ${checkpointName(world.level, event.id)}`, event.tick + 240);
  }, 20);
  return {
    root: container,
    prepare() {
      // The fixed console ring is still useful during the fight. Its distance would read as the range to the Mega.
      const mission = world.systems.missions;
      if (hangarBriefingText(mission) || mission?.state.steps.mega?.status === 'active' ||
          (mission?.state.steps.hold?.status === 'active' && mission.state.states['charge-ready'] && !mission.state.states['mega-dead']))
        host.presentObjectiveDistance(null);
      const player = world.entities.get(1);
      const markers = new Map<number, string>();
      if (player) for (const entity of world.entities.iterate())
        if (entity.pickup && !entity.hidden && !('collected' in entity.pickup && entity.pickup.collected) &&
          Math.hypot(entity.transform.x - player.transform.x, entity.transform.z - player.transform.z) <= 25)
          markers.set(entity.id, 'Optional discovery');
      host.presentMapMarkers(markers);
    },
    update() {
      const hint = roadblockHint(world);
      if (hint) host.presentInteractionHint(hint);
      const mission = world.systems.missions;
      const inRange = mission?.interactStepInRange();
      const label = inRange && actions[inRange.id]?.label;
      setHidden(action, !label);
      if (label) text(action, devicePrompt(label, document.body.classList.contains('touch-ui')));
      const tracker = host.tracker();
      if (tracker.ring) {
        const explicit = !!actions[tracker.ring.id]?.explicit;
        const prompt = explicit ? 'Press E or tap the console action' : `Hold still or press E · ${tracker.progress}%`;
        const line = tracker.base.includes(tracker.ring.text)
          ? `${tracker.base} · ${prompt}`
          : explicit ? `${prompt} · ${tracker.ring.text}` : `Hold still or press E · ${tracker.ring.text.replace(/^Optional: /, '')} · ${tracker.progress}%`;
        text(tracker.element, devicePrompt(line, document.body.classList.contains('touch-ui')));
      }
      const state = mission?.state;
      const mega = state?.states['cure-installed'] && !state.states['cure-released']
        ? l10PursuitOf(world)?.entity() : undefined;
      const player = world.entities.get(1);
      const show = !!mega && !!player && mega.health.current > 0 && !mega.hidden && !mega.infected?.hidden &&
        Math.hypot(mega.transform.x - player.transform.x, mega.transform.z - player.transform.z) < 60;
      setHidden(root, !show);
      if (!show || !mega) return;
      const fraction = healthFraction(mega.health.current, mega.health.max), phase = mega.infected?.megaPhase ?? 1;
      style(fill, 'width', `${fraction * 100}%`);
      text(name, `Mega Alpha · phase ${phase}/3${(mega.infected?.megaWeakTicks ?? 0) > 0 || mega.levelActor?.l10Finale?.armourBroken ? ' · WEAK SPOT' : ''}`);
      attribute(root, 'aria-valuenow', String(Math.round(fraction * 100)));
      attribute(root, 'data-phase', String(phase));
    },
    dispose() { stop(); stopCredits(); container.remove(); },
  };
}

function roadblockHint(world: SimWorld): string | undefined {
  const player = world.entities.get(1), bike = world.systems.vehicles?.bicycle, vehicle = bike?.entity;
  if (!player || !bike || !vehicle?.bicycle?.motorbike) return;
  const gates = Object.values(l10EncountersOf(world)?.state.roadblockGates ?? {});
  const nearby = (open: boolean, distance: number): boolean => gates.some(id => {
    const gate = world.entities.get(id);
    if (!gate?.interactable || !!gate.interactable.open !== open) return false;
    const face = world.systems.interactables?.barrierFace(id);
    return Math.hypot(
      Math.max(0, Math.abs(player.transform.x - gate.transform.x) - (face?.halfX ?? 0)),
      Math.max(0, Math.abs(player.transform.z - gate.transform.z) - (face?.halfZ ?? 0)),
    ) <= distance;
  });
  if (nearby(false, 32))
    return bike.riding ? 'Road blocked · Press E to dismount' : 'Road blocked · Take down the infected to open the gate';
  const dx = vehicle.transform.x - player.transform.x, dz = vehicle.transform.z - player.transform.z;
  const distance = Math.hypot(dx, dz);
  if (bike.riding || distance > 40 || !nearby(true, 45)) return;
  if (bike.canInteract()) return 'Back on the bike · Press E';
  const angle = Math.atan2(-(dx + dz), dx - dz);
  const arrows = ['→', '↗', '↑', '↖', '←', '↙', '↓', '↘'];
  const arrow = arrows[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
  return `Back on the bike · ${arrow} ${Math.round(distance)} m`;
}
