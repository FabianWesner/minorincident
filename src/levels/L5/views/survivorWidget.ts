import { survivorRoster } from '../../../data/survivorRoster';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { node, setHidden, style, text, attribute } from '../../../ui/dom';
import { healthFraction } from '../../../ui/health';
import { l5 } from '../data';
import type { LevelHudWidget, LevelHudHost } from '../../../render/levelView';

/** L5's persistent health cards for rescued survivors. */
export function survivorWidget(world: SimWorld, host: LevelHudHost): LevelHudWidget {
  const root = document.createElement('div');
  root.className = 'hud-survivor-vitals';
  const cards = survivorRoster.map(def => {
    const card = node('div', `survivor-${def.key}`), face = node('div', `survivor-face-${def.key}`);
    const bar = node('div', `survivor-health-${def.key}-bar`), fill = node('div', `survivor-health-${def.key}-fill`);
    const label = node('span', `survivor-health-${def.key}-label`);
    card.className = 'hud-survivor-card hud-panel';
    card.hidden = true;
    face.className = 'hud-portrait';
    face.style.backgroundImage = `url(/assets/ui/portrait-survivor-${['rosa', 'mia'].includes(def.key) ? 'f' : 'm'}.png)`;
    face.setAttribute('aria-label', def.name);
    face.title = def.name;
    bar.className = `hud-bar hud-survivor-health-${def.key}`;
    fill.className = 'hud-bar-fill';
    label.className = 'hud-bar-label';
    bar.setAttribute('role', 'meter');
    bar.setAttribute('aria-label', `survivor-health-${def.key}`);
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    bar.append(fill, label);
    card.append(face, node('span', `survivor-name-${def.key}`, def.name), bar);
    root.append(card);
    return { def, card, bar, fill, label };
  });
  return {
    root,
    update() {
      const state = world.systems.missions?.state.l5;
      if (state) host.presentWorldCue({
        cue: state.phase === 'cellar' ? undefined : (state.cue ?? undefined),
        rangeM: l5.survivors.cueRangeM, durationS: l5.survivors.pingS, layoutRevision: state.found,
      });
      for (const card of cards) {
        const survivor = world.systems.missions?.state.l5?.survivors.find(row => row.key === card.def.key);
        const entity = survivor && world.entities.get(survivor.id);
        const alive = !!entity && !entity.hidden && !entity.infection && entity.health.current > 0 &&
          (survivor?.status === 'following' || survivor?.status === 'sheltered');
        setHidden(card.card, !alive);
        if (alive && entity) {
          const fraction = healthFraction(entity.health.current, entity.health.max);
          style(card.fill, 'width', `${fraction * 100}%`);
          text(card.label, `${Math.ceil(entity.health.current)}/${entity.health.max}`);
          attribute(card.bar, 'aria-valuenow', String(Math.round(fraction * 100)));
          attribute(card.card, 'aria-label', `${card.def.name}, health ${Math.round(fraction * 100)}%`);
        }
      }
    },
    dispose() { root.remove(); },
  };
}
