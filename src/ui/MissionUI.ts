import { below } from './hud/panelRects';
import { nextLevelOf } from '../sim/level/levelRegistry';
import { devicePrompt } from './devicePrompt';
import { objectiveView, storyHidesHud } from '../presentation/objectiveView';
import { checkpointName, presentationOf } from '../presentation/levelPresentation';
// Notification identity/text presentation adapted from Bruno Simon folio-2025
// Notifications.js (MIT, 41046b5); sim tick deadlines replace wall-clock timers.
import { Vector3 } from 'three';
import type { PerspectiveCamera } from 'three';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { Mission } from '../sim/missions/Mission';
import type { ObjectiveDef } from '../sim/missions/types';
import { missionResultStats } from '../presentation/resultStats';
import { acknowledgeResult, resultCardPending, resultCardVisible } from './resultCard';
import './mission.css';
import { CaptionPlace, CaptionSide } from './hud/CaptionPlace';
import { attribute, setHidden, style } from './dom';
import type { LineVoice, SpokenLine, VoicedLine } from './readableLines';
import type { FilmLine } from '../render/filmLine';
import { lineSpeaker } from '../presentation/lineSpeaker';
import { lineRule, StoryCaptions } from './storyCaptions';
import { storyShot as currentStoryShot } from '../sim/missions/story';

/** Identify in-person speakers when the authored line omits their name. */
function captionText(world: SimWorld, id: string, text: string): string {
  return presentationOf(world).story?.caption?.(world, id, text) ?? text;
}

/** The current mission UI state supplied to level-owned views after each update. */
export interface MissionUIFrame {
  readonly mission: Mission;
  readonly objective: ObjectiveDef | undefined;
  readonly objectiveChanged: boolean;
  readonly boundary: boolean;
  readonly cinematic: boolean;
}

/** Mission-only UI; progression choices and the full combat HUD remain E13/E14 consumers. */
export class MissionUI {
  readonly root = document.createElement('div');
  private readonly subtitle = document.createElement('div');
  private readonly captionSide = new CaptionSide();
  private readonly captionPlace = new CaptionPlace(this.subtitle);
  private readonly captions = new StoryCaptions(() => this.lineVoice(), id => lineRule(this.world, id));
  private captionSeen = { id: '', until: -1, at: 0 };
  private film?: FilmLine;
  /** Who said the words on screen; a line may stay up longer than the game says it. */
  private readonly speakers = new Map<string, number | undefined>();
  private readonly toast = document.createElement('div');
  private readonly marker = document.createElement('div');
  private readonly map = document.createElement('div');
  private readonly panel = document.createElement('section');
  private readonly heading = document.createElement('h1');
  private readonly detail = document.createElement('p');
  private readonly button = document.createElement('button');
  private readonly result = document.createElement('dl');
  private readonly observers = new Set<(frame: MissionUIFrame) => void>();
  private statsMission: Mission | null = null;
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
    private readonly lineVoice: () => LineVoice | undefined = () => undefined,
  ) {
    for (const [name, element] of Object.entries({
      root: this.root,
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
    this.panel.append(this.heading, this.detail, this.result, this.button);
    this.root.append(this.map, this.marker, this.subtitle, this.toast, this.panel);
    document.querySelector('#game')!.append(this.root);
    this.subtitleLayout = new ResizeObserver(this.positionCaptions);
    this.subtitleLayout.observe(this.subtitle);
    window.addEventListener('resize', this.positionCaptions);
  }
  private readonly accept = (): void => {
    const mission = this.world.systems.missions;
    if (!mission) return;
    if (mission.state.phase === 'briefing') mission.begin();
    else if (mission.state.phase === 'retry') mission.restore();
    else if (resultCardPending(mission)) {
      // Autocontinuing levels are already in 'progression': the click only releases the held hand-over.
      acknowledgeResult(mission);
      if (mission.state.phase === 'result') mission.continue();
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
  update(camera: PerspectiveCamera, width: number, height: number, storyShot = false, film?: import('../render/shots').Shots, street = false, filmLine?: FilmLine, left = false): void {
    const mission = this.world.systems.missions;
    if (this.displayedMission !== mission) {
      this.reset();
      this.displayedMission = mission;
    }
    setHidden(this.root, !mission);
    if (!mission) return;
    const state = mission.state,
      playing = state.phase === 'playing';
    const shot = currentStoryShot(mission.world),
      cinematic = shot?.pausesSim ? shot : null;
    this.root.classList.toggle('is-cinematic', !!cinematic);
    // Short tactical cuts keep the full battlefield visible.
    this.root.classList.remove('is-full-frame');
    const { said, line } = this.lines(filmLine, state.subtitle, playing),
      spoken = said?.text;
    this.root.classList.toggle('is-film', !!film);
    this.root.classList.toggle('is-street', street);
    setHidden(this.subtitle, film ? !spoken : !spoken && !cinematic && (!line || !playing));
    this.text(this.subtitle, spoken ?? cinematic?.caption ?? (line ? captionText(this.world, line.id, line.text) : ''));
    attribute(this.subtitle, 'data-line-id', line?.id ?? '');
    this.root.classList.toggle('is-left', street && this.captionSide.of(this.world.tick, this.subtitle.hidden ? '' : this.subtitle.textContent, left));
    // A caption placed before the cut can cover the entire fall.
    const falling = playing && !film && !cinematic && this.world.entities.get(1)?.survivor?.diedAt != null;
    const moved = this.root.classList.contains('is-falling') !== falling;
    this.root.classList.toggle('is-falling', falling);
    if (this.captionPlace.update(this.world, camera, playing && !film && !street && !cinematic && !falling) || moved) this.positionCaptions();
    // A held result card shows in 'progression' too (levels that continue on their own); the sim phase is unchanged.
    const phase = resultCardVisible(this.world) ? 'result' : state.phase;
    setHidden(this.panel, playing || !!cinematic);
    if (this.panel.hidden && this.panel.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
    const hideNavigation = !!film || !playing || storyHidesHud(this.world);
    setHidden(this.map, hideNavigation);
    setHidden(this.result, phase !== 'result');
    // The result card sits above a level's scripted fade to black (L7's departure shot ends in black and holds it). The
    // mission UI root is the stacking context (fixed, z 22): the layer must rise there, a z-index on the panel stays below.
    this.root.classList.toggle('is-result', phase === 'result');
    // Keep the closing line legible over a scripted cut to black. Only the subtitle should rise.
    const overBlack = playing && !film && !this.subtitle.hidden && this.world.level?.shell?.fade?.(this.world)?.dark;
    this.root.classList.toggle('is-end-caption', !!overBlack);
    if (this.phase !== phase) this.showPhase(mission, phase);
    if (phase === 'result') this.showResult(mission);
    const player = this.world.entities.get(1);
    const view = objectiveView(mission, player?.transform),
      objective = view.active,
      anchor = view.anchor;
    setHidden(this.routePin, true);
    setHidden(this.marker, storyShot || hideNavigation || !anchor || !player);
    let objectiveChanged = false,
      boundary = false;
    if (player && objective && playing) {
      // The route marker may follow a walkable waypoint while the distance stays measured to the objective.
      if (this.active !== objective.id) {
        this.active = objective.id;
        objectiveChanged = true;
        // Only what is to be done: counts and clocks behind it stand in the line that keeps up with them.
        this.text(this.toast, `New objective: ${view.text.split(' · ')[0]}`);
      }
      boundary = !!this.world.controls.blockedMove && this.world.controls.blockedMove.until > this.world.tick;
      if (boundary) this.text(this.toast, 'MILITARY ZONE · Stay inside the perimeter');
      setHidden(this.toast, hideNavigation || (!boundary && this.world.tick - state.steps[objective.id].started >= 180));
      if (anchor) this.placeMarker(camera, width, height, anchor, state.marker!);
      this.placeMapPins(mission, player, anchor);
    } else {
      setHidden(this.toast, true);
    }
    const frame = { mission, objective, objectiveChanged, boundary, cinematic: !!cinematic };
    for (const observer of this.observers) observer(frame);
  }
  /** Subscribe a level view to mission UI updates. */
  onUpdated(observer: (frame: MissionUIFrame) => void): () => void {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }
  hideObjective(): void {
    this.map.hidden = true;
  }
  hidePanel(): void {
    this.panel.hidden = true;
    if (this.panel.contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
  }
  announce(text: string): void {
    this.text(this.toast, `New objective: ${text}`);
  }
  setFullFrame(enabled: boolean): void {
    this.root.classList.toggle('is-full-frame', enabled);
  }
  /** Present a level-owned explanation on the shared retry card. */
  setRetryFailure(mission: Mission, failure: string): void {
    this.text(this.detail, `${failure}. Retry from ${checkpointName(mission.world.level, mission.state.checkpoint)}.`);
  }
  /** Briefing / retry / result / progression panel texts for a new phase. */
  private showPhase(mission: Mission, phase: Mission['state']['phase']): void {
    const state = mission.state;
    this.phase = phase;
    this.panel.dataset.phase = phase;
    const presentation = presentationOf(mission.world).objective;
    const card = presentation?.resultCard?.(mission);
    const last = !!card?.campaignEnd && !nextLevelOf(mission.def.id);
    const labels = {
      briefing: ['Mission briefing', mission.def.briefing, 'Begin mission'],
      retry: ['Mission failed', `${state.failure}. Retry from ${checkpointName(mission.world.level, state.checkpoint)}.`, 'Retry'],
      result: card
        ? [card.title, last ? this.campaignSummary() : card.detail, last ? 'Credits' : card.button]
        : ['Level complete', 'Mission results', 'Continue'],
      progression: ['Progression', 'Next: upgrades and loadout setup.', ''],
      playing: ['', '', ''],
      cinematic: ['', '', ''],
    };
    const [title, detail, button] = labels[phase];
    this.text(this.heading, title);
    this.text(this.detail, detail);
    this.text(this.button, button);
    this.button.hidden = !button;
    if (!this.panel.hidden && !this.button.hidden) this.button.focus({ preventScroll: true });
  }
  /** The short stat list (presentation/resultStats.ts), built once per finished mission so live counters cannot drift on screen. */
  private showResult(mission: Mission): void {
    if (this.statsMission === mission) return;
    this.statsMission = mission;
    const rows = missionResultStats(mission);
    this.result.replaceChildren();
    for (const row of rows) {
      const title = document.createElement('dt'),
        value = document.createElement('dd');
      title.textContent = row.label;
      title.dataset.testid = `result-label-${row.key}`;
      value.textContent = row.value;
      value.dataset.testid = `result-${row.key}`;
      value.dataset.stat = row.key;
      this.result.append(title, value);
    }
  }
  /** The objective marker: on the target, or an edge arrow when it is off-screen or behind the camera. */
  private placeMarker(
    camera: PerspectiveCamera,
    width: number,
    height: number,
    anchor: NonNullable<ReturnType<typeof objectiveView>['anchor']>,
    markerId: string,
  ): void {
    const direction = this.routePin.hidden ? anchor : this.cellarTurn;
    this.point.set(direction.x, (this.world.systems.districts?.groundHeight(direction.x, direction.z) ?? anchor.y ?? 0) + 1.8, direction.z);
    const behind = this.cameraPoint.copy(this.point).applyMatrix4(camera.matrixWorldInverse).z >= 0;
    this.point.project(camera);
    attribute(this.marker, 'data-guidance', this.routePin.hidden ? 'destination' : 'street-route');
    const margin = 42,
      cx = width / 2,
      cy = height / 2,
      top = document.body.classList.contains('debug-ui') ? 78 : margin;
    let dx = this.point.x * cx,
      dy = -this.point.y * cy;
    // Beyond the far plane is still in front of the camera, and on screen where it lies in the picture. Reversing it
    // like a behind-camera target sent long-range guidance into HUD panels.
    if (behind) {
      dx = -dx;
      dy = -dy;
    }
    const offscreen = behind || this.point.z < -1 || Math.abs(dx) > cx - margin || dy < -cy + top || dy > cy - margin;
    if (offscreen && Math.abs(dx) + Math.abs(dy) < 1e-6) {
      dy = behind ? 1 : -1;
    }
    const scale = offscreen
      ? Math.min((cx - margin) / Math.max(1e-6, Math.abs(dx)), (cy - (dy < 0 ? top : margin)) / Math.max(1e-6, Math.abs(dy)))
      : 1;
    const markerX = cx + dx * scale;
    let markerY = cy + dy * scale;
    // The off-screen arrow sat on top of hotbar slot 1 (bottom-left weapon rack): keep it above the rack.
    if (offscreen) {
      const rack = document.querySelector('.hud-weapon-rack')?.getBoundingClientRect();
      if (rack && rack.width > 0 && markerX < rack.right + 30 && markerY > rack.top - 30) markerY = rack.top - 30;
      // Nor on the words of a message.
      const words = this.subtitle.hidden ? undefined : this.subtitle.getBoundingClientRect();
      markerY = below(document.querySelector('[data-testid=view-hint]')?.getBoundingClientRect(), markerX, markerY);
      if (words?.width && markerX > words.left - 24 && markerX < words.right + 24 && markerY > words.top - 26 && markerY < words.bottom + 26)
        markerY = words.top > 26 + top ? words.top - 26 : words.bottom + 26;
    }
    style(this.marker, 'left', `${markerX}px`);
    style(this.marker, 'top', `${markerY}px`);
    attribute(this.marker, 'data-offscreen', String(offscreen));
    attribute(this.marker, 'data-anchor', markerId);
    style(this.marker, '--direction', `${Math.atan2(dy, dx)}rad`);
    this.text(this.marker, offscreen ? '➜' : '◆');
    this.marker.classList.toggle('offscreen', offscreen);
  }
  private placeMapPins(mission: Mission, player: EntitySnapshot, anchor: ReturnType<typeof objectiveView>['anchor']): void {
    const state = mission.state;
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
  }
  /** The line of the film, if there is one, and that of the mission; the one on screen speaks. */
  private lines(film: FilmLine | undefined, subtitle: Mission['state']['subtitle'], playing: boolean) {
    this.film = film;
    const said = film?.shown(this.world.tick, id => lineRule(this.world, id)?.holds?.() ?? true);
    // A line of the mission waits while that of the film is read, and what the film has said is not said again.
    if (said) this.captions.drop(caption => film!.said(caption));
    const line = this.caption(film?.said(subtitle) ? null : subtitle, !said);
    this.speak(playing, line, said);
    return { said, line };
  }
  /** Gives the line on screen its voice, and the text the time the voice needs. */
  private speak(playing: boolean, line: SpokenLine<string> | undefined, said: ReturnType<FilmLine['shown']>): void {
    const voice = this.lineVoice();
    if (!voice) return;
    const shown = said ?? line;
    let heard: VoicedLine | undefined;
    if (shown && (playing || said)) {
      // Somebody may only come up while the line stands, so a line without a speaker is asked about now and then.
      const known = this.speakers.get(shown.text),
        ask = known === undefined && (!this.speakers.has(shown.text) || this.world.tick % 15 === 0);
      const speaker = ask ? lineSpeaker(this.world, shown.text) : known;
      this.speakers.set(shown.text, speaker);
      heard = said ? { id: voice.lineOf(said.text) ?? '', ...said, speaker, film: true } : { ...line!, speaker };
    }
    if (this.film?.silent) voice.hush(this.film.silent);
    if (this.film) this.film.silent = undefined;
    const until = voice.speak(heard);
    if (said) this.film!.hold(until);
    else this.captions.hold(until);
  }
  /** The subtitle to show: each line stays for its reading time and a later line waits behind an unread one. */
  private caption(subtitle: Mission['state']['subtitle'], drawn: boolean): SpokenLine<string> | undefined {
    const tick = this.world.tick;
    if (subtitle && (subtitle.id !== this.captionSeen.id || subtitle.until !== this.captionSeen.until || tick < this.captionSeen.at))
      this.captionSeen = { id: subtitle.id, until: subtitle.until, at: tick };
    // The record has no start tick: the first tick it was seen stands in. An expired or cleared record is "no line" (not a scene cut).
    return this.captions.update(tick, subtitle ? { ...subtitle, at: this.captionSeen.at } : undefined, drawn);
  }
  /** Follows the checkpoints of the world being loaded; returns the unsubscriber. */
  listen(): () => void {
    const savedAt = new Map<string, number>(),
      stops = [
        this.world.events.on('checkpoint.set', e => void (e.type === 'checkpoint.set' && savedAt.set(e.id, e.tick))),
        this.world.events.on('checkpoint.restored', e => void (e.type === 'checkpoint.restored' && this.restored(savedAt.get(e.id) ?? -1))),
      ];
    return () => stops.forEach(stop => stop());
  }
  /** A checkpoint was restored: no voice or caption of the lost attempt runs on. */
  private restored(savedTick: number): void {
    this.lineVoice()?.forget();
    this.film?.clear();
    this.speakers.clear();
    this.captions.rewind(savedTick, this.world.systems.missions?.state.subtitle?.id);
    this.captionSeen = { id: '', until: -1, at: 0 };
  }
  reset(): void {
    this.lineVoice()?.speak(undefined);
    this.speakers.clear();
    this.captions.reset();
    this.captionSeen = { id: '', until: -1, at: 0 };
    this.displayedMission = this.statsMission = null;
    this.root.hidden = true;
    this.routePin.hidden = true;
    this.phase = this.active = '';
    this.toast.textContent = '';
    this.toast.hidden = true;
    this.marker.hidden = true;
    for (const pin of this.pins.values()) pin.remove();
    this.pins.clear();
  }
  private campaignSummary(): string {
    const result = this.world.systems.missions?.state.result,
      level = this.world.systems.missions?.def.id,
      previous = this.world.systems.progression?.campaign?.results ?? {};
    // The live result belongs to the level being finished (the last one), not to a fixed key.
    const results = { ...previous, ...(result && level ? { [level]: result } : {}) },
      all = Object.values(results);
    const events = all.reduce((n, r) => n + r.rescued, 0);
    const rescueText = `Level rescue events ${events} (people may repeat)`;
    return `Campaign summary · ${all.length} levels · Time ${all.reduce((n, r) => n + r.time, 0).toFixed(1)} s · Deaths ${all.reduce((n, r) => n + r.deaths, 0)} · ${rescueText}`;
  }
  dispose(): void {
    this.observers.clear();
    this.subtitleLayout.disconnect();
    window.removeEventListener('resize', this.positionCaptions);
    style(document.documentElement, '--mission-caption-bottom', '0px');
    this.button.removeEventListener('click', this.accept);
    this.root.remove();
  }
}
