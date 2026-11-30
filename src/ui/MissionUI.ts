import { objectiveText, l8SanctuaryResting } from '../sim/missions/objectiveText';
import { devicePrompt } from './devicePrompt';
import { markerAnchor } from '../sim/missions/markerAnchor';
// Notification identity/text presentation adapted from Bruno Simon folio-2025
// Notifications.js (MIT, 41046b5); sim tick deadlines replace wall-clock timers.
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { SimWorld } from '../sim/world/SimWorld';
import type { Mission } from '../sim/missions/Mission';
import type { MissionResult } from '../sim/missions/types';
import './mission.css';
import { attribute, setHidden, style } from './dom';
import { nextLevelAfter } from '../sim/progression/Campaign';
import { checkpointName } from '../data/checkpointNames';

/** Identify in-person speakers when the authored line omits their name. */
function captionText(world: SimWorld, id: string, text: string): string {
  if (id === 'L2.captain') return `Captain: ${text}`;
  if (id === 'L3.sergeant' || id === 'L3.handgun') return `Sergeant: ${text}`;
  if (['L2.call', 'L2.dispatch', 'L2.radio', 'L3.dispatch', 'L3.alone', 'L8.broadcast'].includes(id)) return `Radio: ${text}`;
  if (world.scenario !== 'L9') return text;
  const driving = world.missions?.l9?.driving.state;
  const samName = world.entities.get(driving?.samId ?? 0)?.civilian?.survivor?.key === 'reyes' ? 'Private Reyes' : 'Sam';
  if (id === 'L9.mega-drive') return text.replace(/^Sam:/, `${samName}:`);
  const name = ['L9.briefing', 'L9.stall.sam', 'L9.sam-stays'].includes(id)
    ? samName
    : id === 'L9.clingers'
      ? 'Mia'
      : ['L9.bus.dale', 'L9.bus.dale-beat'].includes(id)
        ? 'Dale'
        : id === 'L9.okafor'
          ? 'Mr. Okafor'
          : undefined;
  return name ? `${name}: ${text}` : text;
}

/** Mission-only UI; progression choices and the full combat HUD remain E13/E14 consumers. */
export class MissionUI {
  readonly root = document.createElement('div');
  private readonly tracker = document.createElement('div');
  private readonly subtitle = document.createElement('div');
  private readonly toast = document.createElement('div');
  private readonly marker = document.createElement('div');
  private readonly map = document.createElement('div');
  private readonly panel = document.createElement('section');
  private readonly heading = document.createElement('h1');
  private readonly detail = document.createElement('p');
  private readonly button = document.createElement('button');
  private readonly result = document.createElement('dl');
  private readonly rows = new Map<Exclude<keyof MissionResult, 'companion'>, HTMLElement>();
  private readonly pins = new Map<string, HTMLSpanElement>();
  private readonly routePin = document.createElement('span');
  private readonly cellarTurn = { x: 0, z: 0 };
  private readonly point = new Vector3();
  private readonly cameraPoint = new Vector3();
  private displayedMission: Mission | null = null;
  private phase = '';
  private active = '';
  private readonly subtitleLayout: ResizeObserver;
  /** Reserve the actual visible subtitle height, including wrapping/text scale. */
  private readonly positionCaptions = (): void => {
    const bounds = this.subtitle.getBoundingClientRect();
    const bottom = !this.root.hidden && !this.subtitle.hidden && bounds.height ? Math.max(0, window.innerHeight - bounds.top + 12) : 0;
    style(document.documentElement, '--mission-caption-bottom', `${bottom}px`);
  };
  constructor(
    private readonly world: SimWorld,
    private readonly onChange: () => void,
  ) {
    for (const [name, element] of Object.entries({
      root: this.root,
      tracker: this.tracker,
      subtitle: this.subtitle,
      toast: this.toast,
      marker: this.marker,
      map: this.map,
      panel: this.panel,
      heading: this.heading,
      detail: this.detail,
      button: this.button,
      result: this.result,
    }))
      element.dataset.testid = `mission-${name}`;
    this.root.className = 'mission-ui';
    this.root.hidden = true;
    this.tracker.className = 'mission-tracker';
    this.tracker.setAttribute('aria-live', 'polite');
    this.subtitle.className = 'mission-subtitle';
    this.subtitle.setAttribute('role', 'status');
    this.toast.className = 'mission-toast';
    this.toast.setAttribute('aria-live', 'polite');
    this.marker.className = 'mission-marker';
    this.marker.setAttribute('aria-label', 'Objective direction');
    this.map.className = 'mission-minimap';
    this.map.setAttribute('aria-label', 'Objective minimap');
    this.routePin.className = 'mission-map-pin';
    this.routePin.dataset.testid = 'mission-route-pin';
    this.routePin.setAttribute('aria-label', 'Next turn on the cellar route');
    this.routePin.style.background = '#64d9ee';
    this.routePin.hidden = true;
    this.map.append(this.routePin);
    this.panel.className = 'mission-panel';
    this.panel.setAttribute('aria-label', 'Mission');
    this.button.type = 'button';
    this.button.addEventListener('click', this.accept);
    for (const [key, label] of [
      ['time', 'Time (seconds)'],
      ['knockdowns', 'Knockdowns'],
      ['kills', 'Kills'],
      ['damage', 'Damage taken'],
      ['deaths', 'Deaths'],
      ['rescued', 'Survivors out'],
      ['survivorsIn', 'Group at start'],
      ['survivorsLost', 'Lost or turned'],
      ['optionalObjectives', 'Optional objectives'],
      ['delivered', 'Delivery'],
      ['infected', 'Infected now'],
      ['turned', 'Pedestrians turned'],
      ['escaped', 'Pedestrians escaped'],
    ] as const) {
      const title = document.createElement('dt'),
        value = document.createElement('dd');
      title.textContent = label;
      title.dataset.testid = `result-label-${key}`;
      value.dataset.testid = `result-${key}`;
      value.dataset.stat = key;
      this.result.append(title, value);
      this.rows.set(key, value);
    }
    this.panel.append(this.heading, this.detail, this.result, this.button);
    this.root.append(this.tracker, this.map, this.marker, this.subtitle, this.toast, this.panel);
    document.querySelector('#game')!.append(this.root);
    this.subtitleLayout = new ResizeObserver(this.positionCaptions);
    this.subtitleLayout.observe(this.subtitle);
    window.addEventListener('resize', this.positionCaptions);
  }
  private readonly accept = (): void => {
    const mission = this.world.missions;
    if (!mission) return;
    if (mission.state.phase === 'briefing') mission.begin();
    else if (mission.state.phase === 'retry') mission.restore();
    else if (mission.state.phase === 'result') {
      mission.continue();
    }
    this.onChange();
  };
  private text(element: HTMLElement, value: string): void {
    value = devicePrompt(value, document.body.classList.contains('touch-ui'));
    if (element.textContent !== value) element.textContent = value;
  }
  /** Native font fallback for the objective arrow must finish before Begin. */
  prepare(): void {
    const rootHidden = this.root.hidden,
      markerHidden = this.marker.hidden,
      value = this.marker.textContent;
    const visibility = this.root.style.visibility;
    this.root.style.visibility = 'hidden';
    this.root.hidden = this.marker.hidden = false;
    for (const glyph of ['➜', '◆']) {
      this.text(this.marker, glyph);
      this.marker.getBoundingClientRect();
    }
    this.marker.textContent = value;
    this.marker.hidden = markerHidden;
    this.root.hidden = rootHidden;
    this.root.style.visibility = visibility;
  }
  update(camera: PerspectiveCamera, width: number, height: number, storyShot = false): void {
    const mission = this.world.missions;
    if (this.displayedMission !== mission) {
      this.reset();
      this.displayedMission = mission;
    }
    setHidden(this.root, !mission);
    if (!mission) return;
    const state = mission.state,
      playing = state.phase === 'playing';
    const cinematic = state.cinematic ? mission.def.cinematics[state.cinematic.id] : null;
    this.root.classList.toggle('is-cinematic', !!cinematic);
    // L4's short tactical cuts keep the full battlefield visible (Q-282).
    this.root.classList.toggle('is-full-frame', !!cinematic && mission.def.l4 === true);
    setHidden(this.subtitle, !cinematic && (!state.subtitle || !playing));
    this.text(this.subtitle, cinematic?.caption ?? (state.subtitle ? captionText(this.world, state.subtitle.id, state.subtitle.text) : ''));
    attribute(this.subtitle, 'data-line-id', state.subtitle?.id ?? '');
    setHidden(this.panel, playing || !!cinematic || (!!mission.def.l9 && state.phase === 'progression'));
    if (this.panel.hidden && this.panel.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
    setHidden(this.tracker, !playing);
    setHidden(this.map, !playing);
    setHidden(this.result, state.phase !== 'result');
    if (this.phase !== state.phase) {
      this.phase = state.phase;
      const failure = mission.def.l8 && state.failure === 'target-destroyed' ? 'The armored vehicle was destroyed' : state.failure;
      const labels = {
        briefing: ['Mission briefing', mission.def.briefing, 'Begin mission'],
        retry: ['Mission failed', `${failure}. Retry from ${checkpointName(mission.def.id, state.checkpoint)}.`, 'Retry'],
        result: mission.def.l6
          ? [
              'Night. Still alive.',
              nextLevelAfter(6) ? 'The group is out of the tunnels. Above, Fairhaven burns.' : this.campaignSummary(),
              nextLevelAfter(6) ? 'Continue' : 'Credits',
            ]
          : mission.def.l1
            ? ['Delivery complete. Outbreak: not contained.', 'The fire station shutter holds, for now.', 'Continue']
            : ['Level complete', 'Mission results', 'Continue'],
        progression: ['Progression', 'Next: upgrades and loadout setup.', ''],
        playing: ['', '', ''],
        cinematic: ['', '', ''],
      };
      const [title, detail, button] = labels[state.phase];
      this.text(this.heading, title);
      this.text(this.detail, detail);
      this.text(this.button, button);
      this.button.hidden = !button;
      if (!this.panel.hidden && !this.button.hidden) this.button.focus({ preventScroll: true });
    }
    if (state.result)
      for (const [key, element] of this.rows) {
        const value = state.result[key],
          row = element.previousElementSibling as HTMLElement;
        row.hidden = element.hidden = value === undefined;
        this.text(
          element,
          value === undefined
            ? ''
            : Array.isArray(value)
              ? value.join(', ') || 'None'
              : typeof value === 'boolean'
                ? value
                  ? '✓'
                  : '✗'
                : String(Math.round(value * 100) / 100),
        );
      }
    const objective = mission.def.steps.find(s => state.steps[s.id].status === 'active');
    if (mission.def.l8 && playing && !objective) this.tracker.hidden = this.map.hidden = true;
    const anchor = markerAnchor(mission),
      player = this.world.entities.get(1);
    // No turn-by-turn street route (PO 10-31: "You just show the final checkpoint and the user will figure out the way").
    const cellarDistance: number | null = null;
    setHidden(
      this.routePin,
      cellarDistance === null || (!!anchor && Math.hypot(this.cellarTurn.x - anchor.x, this.cellarTurn.z - anchor.z) < 2),
    );
    setHidden(this.marker, storyShot || !!this.world.storyLock || !!this.world.l7Departure?.cinematic || !playing || !anchor || !player);
    if (player && objective && playing) {
      // L3's route marker follows the next walkable waypoint, while the HUD
      // distance remains measured to the active mission objective.
      const distanceAnchor = mission.def.l3 ? mission.def.anchors[objective.anchor] : anchor;
      const distance =
        cellarDistance ??
        (distanceAnchor && !l8SanctuaryResting(mission)
          ? Math.hypot(distanceAnchor.x - player.transform.x, distanceAnchor.z - player.transform.z)
          : null);
      const seconds = state.deadlineTicks === null ? null : Math.ceil(state.deadlineTicks / 60);
      const timer = seconds === null ? '' : ` · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      this.text(
        this.tracker,
        `${objectiveText(mission, objective.text)}${distance === null ? '' : ` · ${Math.round(distance)}\u00a0m`}${timer}`,
      );
      attribute(this.tracker, 'data-objective', objective.id);
      attribute(this.tracker, 'data-distance', distance === null ? '' : String(distance));
      if (this.active !== objective.id) {
        this.active = objective.id;
        const announcement = mission.def.l8 ? objective.text : objectiveText(mission, objective.text);
        this.text(this.toast, `New objective: ${announcement}`);
      }
      const boundary = this.world.controls.blockedMove && this.world.controls.blockedMove.until > this.world.tick;
      if (boundary) this.text(this.toast, 'MILITARY ZONE · Stay inside the perimeter');
      setHidden(this.toast, !boundary && this.world.tick - state.steps[objective.id].started >= 180);
      if (anchor) {
        const direction = this.routePin.hidden ? anchor : this.cellarTurn;
        this.point.set(direction.x, (this.world.districts?.groundHeight(direction.x, direction.z) ?? anchor.y ?? 0) + 1.8, direction.z);
        const behind = this.cameraPoint.copy(this.point).applyMatrix4(camera.matrixWorldInverse).z >= 0;
        this.point.project(camera);
        attribute(this.marker, 'data-guidance', this.routePin.hidden ? 'destination' : 'street-route');
        const margin = 42,
          cx = width / 2,
          cy = height / 2,
          top = document.body.classList.contains('debug-ui') ? 78 : margin;
        let dx = this.point.x * cx,
          dy = -this.point.y * cy;
        // Beyond the far plane is still in front of the camera. Reversing it
        // like a behind-camera target sent long-range L7 guidance into HUD panels.
        if (behind) {
          dx = -dx;
          dy = -dy;
        }
        const offscreen =
          behind || this.point.z > 1 || this.point.z < -1 || Math.abs(dx) > cx - margin || dy < -cy + top || dy > cy - margin;
        if (offscreen && Math.abs(dx) + Math.abs(dy) < 1e-6) {
          dy = behind ? 1 : -1;
        }
        const scale = offscreen
          ? Math.min((cx - margin) / Math.max(1e-6, Math.abs(dx)), (cy - (dy < 0 ? top : margin)) / Math.max(1e-6, Math.abs(dy)))
          : 1;
        const markerX = cx + dx * scale;
        let markerY = cy + dy * scale;
        // r36-l9l5 (r35-vqa P3-4): the off-screen arrow sat on top of hotbar slot 1 (bottom-left weapon rack): keep it above the rack.
        if (offscreen) {
          const rack = document.querySelector('.hud-weapon-rack')?.getBoundingClientRect();
          if (rack && rack.width > 0 && markerX < rack.right + 30 && markerY > rack.top - 30) markerY = rack.top - 30;
        }
        style(this.marker, 'left', `${markerX}px`);
        style(this.marker, 'top', `${markerY}px`);
        attribute(this.marker, 'data-offscreen', String(offscreen));
        attribute(this.marker, 'data-anchor', state.marker!);
        style(this.marker, '--direction', `${Math.atan2(dy, dx)}rad`);
        this.text(this.marker, offscreen ? '➜' : '◆');
        this.marker.classList.toggle('offscreen', offscreen);
      }
      const extent = 100;
      if (!this.routePin.hidden) {
        const dx = ((this.cellarTurn.x - player.transform.x) / extent) * 40,
          dy = ((this.cellarTurn.z - player.transform.z) / extent) * 40,
          scale = Math.min(1, 40 / Math.max(1, Math.hypot(dx, dy)));
        style(this.routePin, 'left', `${50 + dx * scale}%`);
        style(this.routePin, 'top', `${50 + dy * scale}%`);
      }
      for (const s of mission.def.steps) {
        let pin = this.pins.get(s.id);
        if (!pin) {
          pin = document.createElement('span');
          pin.className = 'mission-map-pin';
          pin.dataset.testid = `mission-pin-${s.id}`;
          pin.dataset.objective = s.id;
          this.map.append(pin);
          this.pins.set(s.id, pin);
        }
        setHidden(pin, state.steps[s.id].status !== 'active' || s.waypoint === false || !anchor);
        if (pin.hidden) continue;
        const a = anchor!;
        const dx = ((a.x - player.transform.x) / extent) * 40,
          dy = ((a.z - player.transform.z) / extent) * 40,
          scale = Math.min(1, 40 / Math.max(1, Math.hypot(dx, dy)));
        style(pin, 'left', `${50 + dx * scale}%`);
        style(pin, 'top', `${50 + dy * scale}%`);
      }
    } else {
      setHidden(this.toast, true);
      const done =
        !objective && playing && mission.def.l1
          ? [...mission.def.steps].reverse().find(s => state.steps[s.id].status === 'completed')
          : undefined;
      if (done) this.text(this.tracker, `✓ ${done.text}`);
    }
  }
  reset(): void {
    this.displayedMission = null;
    this.root.hidden = true;
    this.routePin.hidden = true;
    this.phase = this.active = '';
    this.tracker.textContent = '';
    this.tracker.hidden = true;
    this.tracker.removeAttribute('data-objective');
    this.tracker.removeAttribute('data-distance');
    this.toast.textContent = '';
    this.toast.hidden = true;
    this.marker.hidden = true;
    for (const pin of this.pins.values()) pin.remove();
    this.pins.clear();
  }
  private campaignSummary(): string {
    const result = this.world.missions?.state.result,
      previous = this.world.progression?.campaign?.results ?? {};
    const results = { ...previous, ...(result ? { L6: result } : {}) },
      all = Object.values(results);
    // A survivor carried through several level handovers is one campaign rescue, not a new person per level.
    const identityResults = all.filter(r => r.survivors),
      rescued = new Set(identityResults.flatMap(r => r.survivors ?? []));
    // Earlier missions/legacy saves can record rescue events without identities. Preserve those events explicitly;
    // neither adding them to the evacuees nor taking a maximum can establish a unique person count.
    const events = all.filter(r => !r.survivors).reduce((n, r) => n + r.rescued, 0);
    const rescueText = identityResults.length
      ? `Distinct group evacuees ${rescued.size}${events ? ` · Other level rescue events ${events}` : ''}`
      : `Level rescue events ${events} (people may repeat)`;
    return `Campaign summary · ${all.length} levels · Time ${all.reduce((n, r) => n + r.time, 0).toFixed(1)} s · Deaths ${all.reduce((n, r) => n + r.deaths, 0)} · ${rescueText}`;
  }
  dispose(): void {
    this.subtitleLayout.disconnect();
    window.removeEventListener('resize', this.positionCaptions);
    style(document.documentElement, '--mission-caption-bottom', '0px');
    this.button.removeEventListener('click', this.accept);
    this.root.remove();
  }
}
