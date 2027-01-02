import { syncObjectiveToast, trackerLabel } from './objectiveToast';
import { streetMap } from './minimapSurface';
import { corgiFetchToast } from './corgiFetch';
import { radarCameraFactor, radarPlacement, radarRange } from './radarScale';
import { placeRadarArea, turnRadar } from './radarTurn';
import type { LevelHudWidget, LevelViewRegistry, LevelWorldCue, LevelMapRegion } from '../render/levelView';
import { survivorCuePosition } from './hud/survivorCuePosition';
import { HudVehicleIndicators } from './hud/HudVehicleIndicators';
import { HudWeapons } from './hud/HudWeapons';
import { interactionPromptPosition, type PromptRect } from './promptPosition';
import { survivorName } from '../sim/missions/survivorName';
import { objectiveView, storyBubbleOverShot, storyHidesHud } from '../presentation/objectiveView';
import { presentationOf } from '../presentation/levelPresentation';
import { devicePrompt } from './devicePrompt';
import { isMega } from '../data/megaPresentation';
import { SurvivorRadar } from './SurvivorRadar';
import { VoiceSignRadar, compassFrom } from './VoiceSignRadar';
import { healthFraction } from './health';
import type { SimWorld } from '../sim/root/SimWorld';
import { HudStatusBadges } from './hud/HudStatusBadges';
// Adapted from folio-2025 Map.js / Notifications.js by Bruno Simon (MIT, 41046b5):
// world-to-map projection, persistent DOM pins, and identity-preserving text updates.
import type { Game } from '../game/Game';
import { infectedTraits } from '../data/infected';
import { weaponKey } from '../data/weaponKeys';
import { button, node, text as domText, setHidden, attribute, style } from './dom';
import { Onboarding } from './Onboarding';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import type { Mission } from '../sim/missions/Mission';
import type { ObjectiveView } from '../presentation/objectiveView';
import type { ObjectiveDef } from '../sim/missions/types';
import { viewProbes } from '../presentation/ViewQa';
import { ReadableLines, lineFadeOutTicks } from './readableLines';
const text: typeof domText = (element, value) => domText(element, devicePrompt(value, document.body.classList.contains('touch-ui')));
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
export class Hud {
  private prepared = false;
  readonly root = node('div', 'hud');
  readonly onboarding: Onboarding;
  private readonly portrait = node('div', 'survivor-portrait');
  private readonly health = this.bar('health');
  private readonly durability = this.bar('durability');
  private readonly durabilityPanel = node('div', 'vehicle-durability');
  /** E32 mounted minigun: normalized heat bar, lock-out state and the mount prompt. */
  private readonly heat = this.bar('heat');
  private readonly heatPanel = node('div', 'minigun-heat');
  private readonly companion = node('span', 'corgi-state');
  private readonly corgiMedkit = node('span', 'corgi-medkit', '○');
  private readonly corgiBadge = node('span', 'corgi-badge', '🐕');
  private readonly detail = node('dialog', 'objective-detail');
  private readonly fullText = node('p', 'objective-full-text');
  private readonly trackerText = node('span', 'objective-text');
  private readonly map = node('div', 'minimap');
  private readonly arenaBoundary = node('span', 'minimap-arena-boundary');
  private readonly playerPin = this.pin('player', '▲');
  private readonly objectivePin = this.pin('objective');
  private readonly routePin = this.pin('route', '◆');
  private ringHold: { step: ObjectiveDef; until: number } | null = null;
  private readonly homePin = this.pin('home', '⌂');
  /** E23: the direction of the sign of life the courier just heard (4 s), and the survivors counter beside the objective. */
  private readonly cuePin = this.pin('cue', '♪');
  private readonly survivorVitals = node('div', 'survivor-vitals');
  private streetSurface?: ReturnType<typeof streetMap>;
  private mapRegion: LevelMapRegion | undefined;
  private mapMarkers: ReadonlyMap<number, string> | undefined;
  private worldCue: LevelWorldCue | undefined;
  private interactionHint: string | undefined;
  private presentedVehicle: EntitySnapshot | undefined;
  private levelWidget: LevelHudWidget | undefined;
  private widgetLevel: string | undefined;
  private suppressedBark: GameEvent | undefined;
  private objectiveDistance: number | null | undefined;
  private objectiveText: string | undefined;
  private widgetTracker: { base: string; ring: ObjectiveDef | null; progress: number } = { base: '', ring: null, progress: 0 };
  private readonly survivorText = node('span', 'survivors-found');
  private readonly cueText = node('span', 'sign-of-life');
  private readonly followerRadar = new SurvivorRadar(this.map);
  private readonly voiceRadar = new VoiceSignRadar(this.map);
  private readonly threats: HTMLSpanElement[] = [];
  private readonly tracker = node('div', 'objective-tracker');
  private readonly vignette = node('div', 'low-health-vignette');
  private readonly damage = node('div', 'damage-direction', '▼');
  private readonly shieldBlock = node('div', 'shield-block', 'SHIELD STRAIN · CHIP');
  private shieldBlockUntil = -1;
  private readonly bark = node('div', 'corgi-bark', 'Woof!');
  private readonly civilianBark = node('div', 'civilian-bark', 'Hey!');
  private civilianBarkUntil = -1;
  /** E19 story beat line above the speaker (one at a time, follows the speaker). */
  private readonly storyBubble = node('div', 'story-bubble', '');
  private readonly storyLines = new ReadableLines();
  private readonly storyLayer = node('div', 'hud-story');
  private storyWorld: SimWorld | undefined;
  /** Sign-of-life subtitle, projected at its source or clamped to the view edge. */
  private readonly survivorCue = node('div', 'survivor-world-cue', '');
  private readonly survivorCueArrow = node('span', 'survivor-cue-arrow', '›');
  private readonly survivorCueLine = node('span', 'survivor-cue-line');
  private cueLayoutSignature = '';
  private cueSize = { width: 340, height: 96 };
  private cuePanels: HTMLElement[] = [];
  private cueObstacles: PromptRect[] = [];
  private storyX = 0;
  private storyZ = 0;
  private storyLayoutSignature = '';
  private storySize = { width: 0, height: 0 };
  private storyObstacles: PromptRect[] = [];
  private readonly interaction = node('div', 'interaction-ring');
  private readonly stops: (() => void)[] = [];
  private damagedUntil = -1;
  private barkUntil = -1;
  private threatCount = 0;
  private readonly discoveries: HTMLSpanElement[] = [];
  private readonly checkpointToast = node('div', 'checkpoint-toast');
  /** "I need to know that I need to press E to leave the car. Many users will not know". Always-visible key line in any vehicle. */
  private readonly vehicleHint = node('div', 'hud-vehicle-hint');
  private checkpointToastUntil = -1;
  private loadedScenario: string | null = null;
  private readonly weapons: HudWeapons;
  private readonly vehicleIndicators: HudVehicleIndicators;
  constructor(
    private readonly game: Game,
    private readonly levelViews: LevelViewRegistry = {},
  ) {
    this.weapons = new HudWeapons(game, this.root);
    this.vehicleIndicators = new HudVehicleIndicators(game, {
      durability: this.durability,
      durabilityPanel: this.durabilityPanel,
      heat: this.heat,
      heatPanel: this.heatPanel,
      vehicleHint: this.vehicleHint,
    });
    this.onboarding = new Onboarding(game.world, game.input.bindings);
    this.buildOverlays();
    const { vitals, companion } = this.buildVitals();
    this.buildMap();
    this.buildTracker();
    this.vignette.className = 'hud-vignette';
    this.damage.className = 'hud-damage';
    this.bark.className = 'hud-bark';
    this.interaction.className = 'hud-interaction';
    this.shieldBlock.className = 'hud-shield-block';
    this.damage.hidden = this.shieldBlock.hidden = this.bark.hidden = this.interaction.hidden = true;
    const stick = node('div', 'stick-zone');
    stick.className = 'hud-stick-zone';
    const navigation = node('div', 'radar-navigation');
    navigation.className = 'hud-navigation';
    navigation.append(this.map, this.badges.weather, this.badges.concealed, this.tracker);
    this.root.append(
      this.weapons.weaponRack,
      this.weapons.rackTooltip,
      stick,
      this.vignette,
      vitals,
      companion,
      navigation,
      this.damage,
      this.shieldBlock,
      this.bark,
      this.interaction,
      this.onboarding.element,
      this.detail,
    );
    this.cuePanels = [
      vitals,
      companion,
      this.survivorVitals,
      this.map,
      this.badges.weather,
      this.badges.concealed,
      this.tracker,
      this.weapons.weaponRack,
      this.onboarding.element,
    ];
  }
  /** World-anchored bubbles, toasts, the vehicle hint and the vehicle/minigun gauges. */
  private buildOverlays(): void {
    this.civilianBark.className = 'hud-panel';
    this.civilianBark.style.cssText = 'position:absolute;pointer-events:none';
    this.civilianBark.hidden = true;
    this.root.append(this.civilianBark);
    this.vehicleHint.className = 'hud-vehicle-hint';
    this.vehicleHint.hidden = true;
    this.root.append(this.vehicleHint);
    this.checkpointToast.style.cssText =
      'position:absolute;left:50%;top:12%;transform:translateX(-50%);padding:9px 16px;border-radius:10px;background:#171b20e8;color:#fff;font:700 16px/1.2 system-ui,sans-serif;text-shadow:0 1px 2px #000;pointer-events:none;white-space:pre;text-align:center';
    this.checkpointToast.hidden = true;
    this.root.append(this.checkpointToast);
    // Story bubbles read comfortably: larger outlined text, fade in/out, kept inside the frame above the speaker.
    this.storyBubble.className = 'hud-panel story-bubble';
    this.storyBubble.style.cssText =
      'position:absolute;pointer-events:none;transform:translate(-50%,-100%);width:max-content;max-width:min(340px,80vw);padding:8px 14px;border-radius:12px;font:700 19px/1.3 system-ui,sans-serif;color:#fff;text-shadow:0 0 3px #0b0f18,0 0 3px #0b0f18,1px 1px 0 #0b0f18,-1px -1px 0 #0b0f18,1px -1px 0 #0b0f18,-1px 1px 0 #0b0f18;white-space:normal;text-align:center;opacity:0';
    this.storyBubble.hidden = true;
    this.storyLayer.className = 'hud-story';
    // Its own layer: a story beat hides the HUD root but keeps the bubble of the line it says.
    this.storyLayer.append(this.storyBubble);
    this.survivorCue.className = 'hud-panel survivor-world-cue';
    this.survivorCue.style.cssText = this.storyBubble.style.cssText;
    this.survivorCue.style.width = 'min(340px,80vw)';
    this.survivorCue.style.boxSizing = 'border-box';
    this.survivorCue.style.transform = 'none';
    this.survivorCueArrow.style.cssText = 'position:absolute;font:700 26px/1 system-ui,sans-serif;transform-origin:center';
    this.survivorCueArrow.setAttribute('aria-hidden', 'true');
    this.survivorCue.hidden = this.survivorCueArrow.hidden = true;
    this.survivorCue.append(this.survivorCueArrow, this.survivorCueLine);
    this.root.append(this.survivorCue);
    // E31 vehicle durability: only while seated in the APC; no repair affordance exists.
    this.durabilityPanel.className = 'hud-durability-panel hud-panel';
    this.durabilityPanel.hidden = true;
    this.durabilityPanel.setAttribute('aria-label', 'Vehicle durability');
    this.durabilityPanel.append(this.durability.root);
    this.root.append(this.durabilityPanel);
    this.heatPanel.className = 'hud-heat-panel hud-panel';
    this.heatPanel.hidden = true;
    this.heatPanel.setAttribute('aria-label', 'Minigun heat');
    this.heatPanel.append(this.heat.root);
    this.root.append(this.heatPanel);
    this.root.className = 'hud';
    this.root.hidden = true;
  }
  private buildVitals() {
    const vitals = node('div', 'vitals');
    vitals.className = 'hud-vitals hud-panel';
    this.portrait.className = 'hud-portrait';
    this.portrait.setAttribute('aria-label', 'Survivor portrait');
    const bars = node('div', 'vital-bars');
    bars.className = 'hud-bars';
    bars.append(this.health.root);
    this.corgiBadge.className = 'hud-corgi-badge';
    this.weapons.weaponRack.className = 'hud-weapon-rack hud-panel';
    this.weapons.weaponRack.setAttribute('aria-label', 'Carried weapons and number keys');
    this.weapons.rackTooltip.className = 'weapon-rack-tooltip';
    this.weapons.rackTooltip.hidden = true;
    this.weapons.rackTooltip.setAttribute('role', 'tooltip');
    this.weapons.bindRackTooltip(this.weapons.corgiLure);
    this.weapons.corgiLure.addEventListener('mousedown', event => event.preventDefault());
    vitals.append(this.portrait, bars, this.weapons.weapon.root, this.corgiBadge);
    const companion = node('div', 'corgi-companion');
    companion.className = 'hud-companion hud-panel';
    const face = node('div', 'corgi-portrait');
    face.className = 'hud-portrait';
    this.corgiMedkit.className = 'corgi-medkit';
    this.corgiMedkit.hidden = true;
    attribute(this.corgiMedkit, 'title', 'Medkit in corgi backpack');
    companion.append(face, this.companion, this.corgiMedkit);
    this.root.append(this.survivorVitals);
    return { vitals, companion };
  }
  private buildMap(): void {
    this.map.className = 'hud-map';
    const north = node('span', 'minimap-north', 'N');
    north.className = 'hud-map-n';
    this.cuePin.hidden = true;
    this.survivorText.hidden = this.cueText.hidden = true;
    this.routePin.style.background = '#64d9ee';
    this.routePin.setAttribute('aria-label', 'Next turn on the cellar route');
    this.arenaBoundary.className = 'minimap-arena-boundary';
    this.arenaBoundary.hidden = true;
    this.map.append(north, this.arenaBoundary, this.routePin, this.playerPin, this.objectivePin, this.homePin, this.cuePin);
    // Allocated once; no entity snapshots, DOM creation, or pin lists per frame.
    for (let i = 0; i < 256; i++) {
      const pin = this.pin(`threat-${i}`);
      pin.classList.add('hud-pin-threat');
      pin.hidden = true;
      this.threats.push(pin);
      this.map.append(pin);
    }
    for (let i = 0; i < 16; i++) {
      const pin = this.pin(`discovery-${i}`, '✦');
      pin.classList.add('hud-pin-discovery');
      pin.hidden = true;
      this.discoveries.push(pin);
      this.map.append(pin);
    }
  }
  private buildTracker(): void {
    this.tracker.className = 'hud-tracker hud-panel';
    this.tracker.setAttribute('aria-live', 'polite');
    this.tracker.append(this.trackerText, this.survivorText, this.cueText);
    this.detail.className = 'hud-objective-detail hud-panel';
    this.detail.setAttribute('aria-label', 'Current objective');
    this.detail.append(
      this.fullText,
      button('objective-close', 'Close', () => this.detail.close()),
    );
    const activate = (element: HTMLElement, callback: () => void): void => {
      if (!(navigator.maxTouchPoints > 0 || matchMedia('(pointer:coarse)').matches)) return;
      element.setAttribute('role', 'button');
      element.tabIndex = 0;
      element.addEventListener('click', callback);
      element.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          callback();
        }
      });
    };
    activate(this.map, () => {
      const collapsed = this.map.classList.toggle('is-collapsed');
      this.map.setAttribute('aria-expanded', String(!collapsed));
    });
    if (this.map.getAttribute('role') === 'button') this.map.setAttribute('aria-expanded', 'true');
    activate(this.tracker, () => {
      text(this.fullText, this.trackerText.textContent ?? '');
      this.detail.showModal();
    });
  }
  private bar(name: string) {
    const root = node('div', `${name}-bar`),
      fill = node('div', `${name}-fill`),
      label = node('span', `${name}-label`);
    root.className = `hud-bar hud-${name}`;
    fill.className = 'hud-bar-fill';
    label.className = 'hud-bar-label';
    root.setAttribute('role', 'meter');
    root.setAttribute('aria-label', name);
    root.setAttribute('aria-valuemin', '0');
    root.setAttribute('aria-valuemax', '100');
    root.append(fill, label);
    return { root, fill, label };
  }
  private pin(id: string, label = ''): HTMLSpanElement {
    const pin = node('span', `minimap-${id}`, label);
    pin.className = `hud-pin hud-pin-${id}`;
    return pin;
  }
  /** One small icon for the active weapon in the vitals panel; ring = cooldown/reload progress, name as tooltip and brief hint on change. */
  init(): void {
    this.root.querySelector('.hud-navigation')!.append(this.tracker);
    document.querySelector('#game')!.append(this.root, this.storyLayer);
  }
  initCompact(): void {
    document.querySelector('#game')!.append(this.tracker);
  }
  updateCompact(): void {
    const world = this.game.world,
      player = world.entities.get(1),
      mission = world.systems.missions;
    if (this.game.view.view.showingFilm || !player || !mission || !['playing', 'cinematic'].includes(mission.state.phase) || storyHidesHud(world)) {
      this.tracker.hidden = true;
      syncObjectiveToast(null);
      return;
    }
    if (this.loadedScenario !== world.scenario) this.loaded();
    this.prepareLevelWidget();
    this.updateTracker(mission, objectiveView(mission, player.transform));
    this.levelWidget?.update();
    syncObjectiveToast(this.tracker.hidden ? null : this.trackerText.textContent);
  }
  /** Reset subscriptions after EventBus.reset; old-level feedback cannot survive a load. */
  clear(): void {
    for (const stop of this.stops) stop();
    this.stops.length = 0;
    this.levelWidget?.dispose();
    this.streetSurface?.dispose();
    this.streetSurface = undefined;
    this.levelWidget = undefined;
    this.widgetLevel = undefined;
    this.suppressedBark = undefined;
    this.onboarding.clear();
    this.detail.close();
    this.prepared = false;
    this.root.hidden = true;
    text(this.trackerText, '');
    text(this.survivorText, '');
    text(this.cueText, '');
    this.tracker.hidden = true;
  }
  /** Shape the real HUD during loading. Its layout survives the briefing;
   * Begin changes visibility without constructing the first text layout. */
  async prepare(): Promise<void> {
    if (!this.game.world.entities.get(1)) return;
    this.prepared = true;
    this.update(true);
    await Promise.all([...this.root.querySelectorAll<HTMLImageElement>('img[src]')].map(image => image.decode().catch(() => {})));
    await document.fonts.ready;
    this.onboarding.prepare(this.game.input.scheme);
    this.root.getBoundingClientRect();
    this.update();
  }
  loaded(): void {
    this.clear();
    this.shieldBlockUntil = -1;
    this.damagedUntil = this.barkUntil = this.civilianBarkUntil = this.weapons.weaponHintUntil = -1;
    this.weapons.weaponActionId = '';
    this.weapons.emptyWeapon = null;
    this.weapons.pickupRole = null;
    this.loadedScenario = this.game.world.scenario;
    if (!this.loadedScenario) return;
    this.onboarding.reset();
    this.ensureLevelWidget();
    for (const type of [
      'combat.hit',
      'combat.empty',
      'corgi.sound',
      'corgi.fetched',
      'civilian.bark',
      'ally.callout',
      'pickup.collected',
    ] as const)
      this.stops.push(this.game.world.events.on(type, this.event, 20));
  }
  private readonly event = (event: GameEvent): void => {
    if (event.type === 'pickup.collected' && 'actionId' in event && weaponKey(event.actionId) !== undefined) {
      this.weapons.pickupRole = { id: event.actionId, until: event.tick + 240, replaced: event.replaced };
    }
    if (event.type === 'combat.hit' && (event.blocked || event.shieldGlance) && event.sourceId === 1) {
      const p = this.game.view.project(event.position.x, event.position.y + 1.2, event.position.z);
      this.shieldBlock.textContent = event.shieldBreak
        ? 'SHIELD BROKEN · 1.5s'
        : event.shieldGlance
          ? 'SHIELD STRAIN · CHIP'
          : 'BLOCKED · FLANK';
      this.shieldBlock.style.left = `${Math.max(10, Math.min(90, (p[0] + 1) * 50))}%`;
      // Leave the head-anchored health bar visible beneath the shield cue.
      this.shieldBlock.style.top = `calc(${Math.max(18, Math.min(85, (1 - p[1]) * 50))}% - 48px)`;
      this.shieldBlockUntil = this.game.world.tick + (event.shieldBreak ? 90 : 30);
      return;
    }
    if (event.type === 'combat.empty' && event.sourceId === 1) {
      this.weapons.emptyWeapon = {
        id: event.actionId,
        until: this.game.world.tick + 120,
        ...(event.reason === 'too-close' ? { tooClose: true } : {}),
      };
      return;
    }
    if (event.type === 'civilian.bark' || event.type === 'ally.callout') {
      const suppressed = this.suppressedBark === event;
      this.suppressedBark = undefined;
      if (suppressed) return;
      if (this.civilianBark.textContent !== event.text) this.civilianBark.textContent = event.text;
      const p = this.game.view.project(event.position.x, 1.8, event.position.z);
      this.civilianBark.style.left = `${(p[0] + 1) * 50}%`;
      this.civilianBark.style.top = `${(1 - p[1]) * 50}%`;
      this.civilianBarkUntil = this.game.world.tick + 72;
      this.keepBarkOffPanels();
    } else if (event.type === 'combat.hit' && event.targetId === 1) {
      this.damagedUntil = isMega(this.game.world.entities.get(event.sourceId)) ? -1 : this.game.world.tick + 60;
      const source = this.game.world.entities.get(event.sourceId),
        player = this.game.world.entities.get(1);
      if (source && player && !isMega(source)) {
        const origin = this.game.view.project(player.transform.x, player.transform.y, player.transform.z);
        const projected = this.game.view.project(source.transform.x, source.transform.y, source.transform.z);
        this.damage.style.setProperty('--direction', `${Math.atan2(origin[1] - projected[1], projected[0] - origin[0]) - Math.PI / 2}rad`);
      }
    } else if (event.type === 'corgi.fetched') {
      const toast = corgiFetchToast(event, this.game.world.systems.progression?.campaign?.seed);
      text(this.checkpointToast, toast);
      this.checkpointToastUntil = this.game.world.tick + (toast.includes('\n') ? 360 : 200);
      this.checkpointToast.hidden = false;
      const dog = this.game.world.entities.get(event.id);
      if (dog) {
        this.barkUntil = this.game.world.tick + 90;
        const p = this.game.view.project(dog.transform.x, 0.9, dog.transform.z);
        this.bark.style.left = `${Math.max(10, Math.min(90, (p[0] + 1) * 50))}%`;
        this.bark.style.top = `${Math.max(10, Math.min(80, (1 - p[1]) * 50))}%`;
      }
    } else if (event.type === 'corgi.sound' && event.kind === 'warning') {
      this.barkUntil = this.game.world.tick + 120;
      const p = this.game.view.project(event.position.x, event.position.y ?? 0.7, event.position.z);
      this.bark.style.left = `${Math.max(10, Math.min(90, (p[0] + 1) * 50))}%`;
      this.bark.style.top = `${Math.max(10, Math.min(80, (1 - p[1]) * 50))}%`;
    }
  };
  /** A callout projected onto the objective tracker/toast read as struck through; lift it above the panel.
   * Runs only when a bark/callout starts (rare), so the layout read is cheap. */
  private keepBarkOffPanels(): void {
    const bark = this.civilianBark,
      wasHidden = bark.hidden;
    bark.hidden = false;
    const b = bark.getBoundingClientRect();
    for (const panel of document.querySelectorAll<HTMLElement>('.hud-tracker, .mission-toast')) {
      if (panel.hidden || !panel.offsetParent) continue;
      const r = panel.getBoundingClientRect();
      if (b.right < r.left || b.left > r.right || b.bottom < r.top || b.top > r.bottom) continue;
      // r26 selector never matched the real tracker (hud-tracker): c5 D8 "They're inside!" over the objective box.
      bark.style.top = `${Math.max(4, bark.offsetTop - (b.bottom - r.top) - 6)}px`;
      break;
    }
    bark.hidden = wasHidden;
  }
  /** Camera factor of the radar this frame (`View.groundWidthScale`). */
  private radarFactor = 1;
  private radarYawRad = 0; // radarTurn.ts: screen-up = radar-up
  private place(pin: HTMLElement, x: number, z: number, px: number, pz: number, clampEdge = false): void {
    const { left, top, clamped } = radarPlacement(x - px, z - pz, clampEdge, this.radarFactor, this.radarYawRad);
    style(pin, 'left', `${left}%`);
    style(pin, 'top', `${top}%`);
    viewProbes.mapPin?.(pin, x, z);
    attribute(pin, 'data-clamped', String(clamped));
  }
  private readonly badges = new HudStatusBadges();
  update(preparing = false): void {
    this.badges.update(this.game.world);
    const world = this.game.world,
      player = world.entities.get(1),
      mission = world.systems.missions;
    if (this.checkpointToastUntil >= 0 && world.tick >= this.checkpointToastUntil) {
      this.checkpointToast.hidden = true;
      this.checkpointToastUntil = -1;
    }
    const visible =
      !!player && document.body.dataset.uiScreen === 'game' && (!mission || ['playing', 'cinematic'].includes(mission.state.phase));
    // Keep HUD visible beneath Pause / Settings, and update independently of the renderer.
    const hidden =
      this.game.view.view.showingFilm ||
      !player ||
      document.body.classList.contains('cinematic-ui') ||
      (document.body.dataset.uiScreen !== 'game' && !['pause', 'settings'].includes(document.body.dataset.uiScreen ?? '')) ||
      (!!mission && !['playing', 'cinematic'].includes(mission.state.phase));
    setHidden(this.root, hidden && !this.prepared);
    const visibility = hidden ? 'hidden' : '';
    if (this.root.style.visibility !== visibility) this.root.style.visibility = visibility;
    if (player && hidden && !preparing) this.updateStory(visible && !this.game.view.view.filmShot && storyBubbleOverShot(world));
    if (!player || (hidden && !preparing)) return;
    if (this.loadedScenario !== world.scenario) this.loaded();
    const hp = healthFraction(player.health.current, player.health.max);
    style(this.health.fill, 'width', `${hp * 100}%`);
    text(this.health.label, `${Math.ceil(player.health.current)} / ${player.health.max}`);
    attribute(this.health.root, 'aria-valuenow', String(hp * 100));
    const gun = this.vehicleIndicators.updateMinigunHeat(world);
    this.vehicleIndicators.updateVehicleHint(world, gun);
    attribute(this.portrait, 'data-variant', player.survivor?.variant ?? 'female');
    style(this.vignette, 'opacity', String(clamp((0.3 - hp) / 0.3)));
    const px = player.transform.x,
      pz = player.transform.z;
    this.prepareLevelWidget();
    const objective = this.updateMinimap(world, mission, player);
    this.updateTracker(mission, objective);
    this.weapons.update(world, mission, player, gun);
    this.updateSurvivors(mission, px, pz);
    this.vehicleIndicators.updateApcDurability(world, this.presentedVehicle);
    this.updateInteractionPrompt(world);
    setHidden(this.damage, world.tick > this.damagedUntil);
    setHidden(this.bark, world.tick > this.barkUntil);
    setHidden(this.shieldBlock, world.tick > this.shieldBlockUntil);
    setHidden(this.civilianBark, world.tick > this.civilianBarkUntil);
    if (!preparing) {
      this.updateStory(true);
      this.onboarding.update(this.game.input.scheme, visible);
    }
    this.updateSurvivorCue(px, pz);
  }
  /** Minimap pins (threats, discoveries, player, objective, home), the arena outline and the corgi status. */
  private updateMinimap(world: SimWorld, mission: Mission | null | undefined, player: EntitySnapshot): ObjectiveView {
    let corgi = null,
      pinCount = 0,
      discoveryCount = 0;
    const px = player.transform.x,
      pz = player.transform.z;
    // One radar scale for every level: its range follows the visible ground width (radarScale.ts), quantised against jitter;
    // the lenses at her height (behind her, her eyes, a cab) keep the fixed 30 m range.
    this.radarFactor = Math.round(radarCameraFactor(this.game.view.view) * 100) / 100;
    this.radarYawRad = turnRadar(this.map, this.game.view.view.camera);
    attribute(this.map, 'aria-label', `View-up minimap, range ${Math.round(radarRange(this.radarFactor))} meters`);
    const district = world.systems.districts?.districts[0];
    if (district && world.systems.districts?.districts.length === 1 && !this.mapRegion) {
      this.streetSurface ??= streetMap(district.layout, this.map);
      this.streetSurface.move(px - district.origin[0], pz - district.origin[1], this.radarFactor, this.radarYawRad);
    }
    placeRadarArea(this.arenaBoundary, this.mapRegion?.bounds, px, pz, this.radarFactor, this.radarYawRad);
    for (const entity of world.entities.iterate()) {
      if (entity.archetype.includes('corgi')) corgi = entity;
      const marker = this.mapMarkers?.get(entity.id);
      if (marker && discoveryCount < this.discoveries.length) {
        const pin = this.discoveries[discoveryCount++];
        setHidden(pin, false);
        attribute(pin, 'aria-label', marker);
        this.place(pin, entity.transform.x, entity.transform.z, px, pz);
      }
      if (
        entity.faction !== 'infected' ||
        entity.health.current <= 0 ||
        ((entity.hidden || entity.infected?.hidden) && !world.systems.weather?.reveals.has(entity.id)) ||
        Math.hypot(entity.transform.x - px, entity.transform.z - pz) >
          radarRange(this.radarFactor) * (world.systems.weather?.reveals.has(entity.id) ? 4 / 3 : 1)
      )
        continue;
      if (this.mapRegion && !this.mapRegion.threatIds.has(entity.id)) continue;
      const pin = this.threats[pinCount];
      if (!pin) break;
      pinCount++;
      setHidden(pin, false);
      attribute(pin, 'data-entity-id', String(entity.id));
      attribute(pin, 'data-mega', String(isMega(entity)));
      attribute(
        pin,
        'data-kind',
        infectedTraits(entity.archetype)?.dogLook ? 'dog' : infectedTraits(entity.archetype)?.alpha ? 'alpha' : 'regular',
      );
      if (isMega(entity)) pin.setAttribute('aria-label', 'Mega Alpha');
      else pin.removeAttribute('aria-label');
      this.place(pin, entity.transform.x, entity.transform.z, px, pz);
    }
    for (let i = pinCount; i < this.threatCount; i++) setHidden(this.threats[i], true);
    this.threatCount = pinCount;
    for (let i = discoveryCount; i < this.discoveries.length; i++) setHidden(this.discoveries[i], true);
    const corgiHiding = corgi?.hidden || corgi?.companion?.state === 'hide';
    const rejoining = !!corgi?.companion?.rejoining;
    const corgiStatus = corgi
      ? rejoining
        ? 'Corgi · rejoining'
        : corgiHiding
          ? 'Corgi · hiding'
          : corgi.companion?.carrying
            ? 'Corgi · bringing you supplies'
            : corgi.companion?.state === 'fetch'
              ? 'Corgi · fetching'
              : 'Corgi · following'
      : 'Corgi · awaiting rescue';
    text(this.companion, corgiStatus);
    setHidden(this.corgiMedkit, !corgi?.companion?.stored);
    attribute(this.corgiBadge, 'title', corgiStatus);
    attribute(this.corgiBadge, 'aria-label', corgiStatus);
    attribute(this.corgiBadge, 'data-state', corgi ? (rejoining ? 'rejoining' : corgiHiding ? 'hiding' : 'following') : 'awaiting-rescue');
    this.place(this.playerPin, px, pz, px, pz);
    // One transform, centred first: the separate `rotate` property turned the arrow about its box centre BEFORE the pin's
    // translate(-50%,-50%), swinging the arrow up to 13 px off the radar centre (PO 12-18: the player seemed to stand off-centre).
    style(this.playerPin, 'transform', `translate(-50%,-50%) rotate(${-player.transform.yaw + Math.PI / 2 + this.radarYawRad}rad)`);
    const objective = objectiveView(mission, player.transform),
      anchor = objective.anchor;
    // The map shows the destination only; route discovery is left to the player.
    setHidden(this.routePin, true);
    setHidden(this.objectivePin, !anchor);
    if (anchor) this.place(this.objectivePin, anchor.x, anchor.z, px, pz, true);
    const home = mission?.def.anchors.home ?? player.survivor?.checkpoint;
    setHidden(this.homePin, !home);
    if (home) this.place(this.homePin, home.x, home.z, px, pz, true);
    return objective;
  }
  /** Objective tracker line: active step, distance, ring prompt and optional steps; finale action. */
  private updateTracker(mission: Mission | null | undefined, view: ObjectiveView): void {
    const objective = view.active;
    setHidden(this.tracker, !objective);
    const distance = this.objectiveDistance !== undefined ? this.objectiveDistance : view.distance;
    text(this.trackerText, objective ? trackerLabel(this.objectiveText ?? view.text, distance) : '');
    this.widgetTracker = { base: this.trackerText.textContent ?? '', ring: null, progress: 0 };
    // Explain standing interactions in their ring; optional objectives remain visible alongside the main task.
    if (objective && mission) {
      const optional = mission.def.steps.filter(
        step => step.optional && step !== objective && mission.state.steps[step.id].status === 'active',
      );
      // Linger 0.75 s to avoid flicker at the ring edge.
      const nowIn = mission.interactStepInRange(),
        tick = this.game.world.tick;
      if (nowIn) this.ringHold = { step: nowIn, until: tick + 45 };
      const inRing =
        nowIn ??
        (this.ringHold && this.ringHold.until > tick && mission.state.steps[this.ringHold.step.id]?.status === 'active'
          ? this.ringHold.step
          : null);
      if (inRing) {
        const seconds = inRing.complete.kind === 'interact' ? inRing.complete.seconds : 0;
        const progress = seconds ? Math.min(100, Math.round((mission.state.steps[inRing.id].interaction / (seconds * 60)) * 100)) : 0;
        this.widgetTracker = { base: this.widgetTracker.base, ring: inRing, progress };
        text(this.trackerText, `Hold still or press E · ${inRing.text.replace(/^Optional: /, '')} · ${progress}%`);
      } else if (optional.length) {
        const current = this.trackerText.textContent ?? '';
        const extra = optional[0].text.replace(/^Optional: /, '');
        if (!current.split(' · ').some(part => part === extra || part.startsWith(`${extra} · `)))
          text(this.trackerText, `${current} · ${optional[0].text}`);
      }
    }
  }
  /** Active weapon panel, touch weapon buttons, weapon rack and corgi lure tile. */
  /** Interaction ring prompt and optional level-owned hint. */
  private updateInteractionPrompt(world: SimWorld): void {
    const id = world.systems.interactables?.activeId,
      device = id != null ? world.entities.get(id)?.interactable : null;
    setHidden(this.interaction, !device && !this.interactionHint);
    if (device) {
      this.interaction.style.background = `conic-gradient(#64dccc ${device.progress * 360}deg,#182333 0)`;
      text(this.interaction, device.hint || `${device.label} · ${Math.round(device.progress * 100)}%`);
      attribute(this.interaction, 'data-progress', String(device.progress));
    } else if (this.interactionHint) {
      this.interaction.style.background = '#171b20e8';
      text(this.interaction, this.interactionHint);
      attribute(this.interaction, 'data-progress', '0');
    }
  }
  presentObjectiveText(value: string): void {
    this.objectiveText = value;
  }
  presentObjectiveDistance(value: number | null): void {
    this.objectiveDistance = value;
  }
  hideObjectiveTracker(): void {
    this.tracker.hidden = this.map.hidden = true;
  }
  /** Install the active level's HUD widget before it receives events or updates. */
  private ensureLevelWidget(): void {
    const level = this.game.world.level?.id;
    if (level !== this.widgetLevel) {
      this.levelWidget?.dispose();
      this.streetSurface?.dispose();
      this.streetSurface = undefined;
      this.widgetLevel = level;
      this.levelWidget = level
        ? this.levelViews[level]?.hudWidget?.(this.game.world, {
            interact: () => this.game.input.interactOnce(),
            suppressBark: event => {
              this.suppressedBark = event;
            },
            showToast: (message, untilTick) => {
              text(this.checkpointToast, message);
              this.checkpointToastUntil = untilTick;
              this.checkpointToast.hidden = false;
            },
            homePin: this.homePin,
            weaponPanel: this.weapons.weapon.root,
            onboarding: this.onboarding,
            presentWorldCue: cue => {
              this.worldCue = cue;
            },
            presentInteractionHint: hint => {
              this.interactionHint = hint;
            },
            presentVehicle: entity => {
              this.presentedVehicle = entity;
            },
            presentVehicleHint: action => this.vehicleIndicators.presentVehicleHint(action),
            presentMapRegion: region => {
              this.mapRegion = region;
            },
            presentMapMarkers: markers => {
              this.mapMarkers = markers;
            },
            presentCompletedObjective: value => {
              this.tracker.hidden = false;
              text(this.trackerText, `✓ ${value}`);
            },
            presentObjectiveDistance: distance => {
              this.objectiveDistance = distance;
            },
            presentObjectiveText: value => {
              this.objectiveText = value;
            },
            tracker: () => ({ element: this.trackerText, ...this.widgetTracker }),
          })
        : undefined;
      if (this.levelWidget) this.survivorVitals.append(this.levelWidget.root);
    }
  }
  private prepareLevelWidget(): void {
    this.ensureLevelWidget();
    this.mapRegion = undefined;
    this.mapMarkers = undefined;
    this.objectiveDistance = undefined;
    this.objectiveText = undefined;
    this.levelWidget?.prepare?.();
  }
  /** E23: survivor counter, the transient world caption, and the nearby interaction prompt. */
  private updateSurvivors(mission: Mission | null | undefined, px: number, pz: number): void {
    this.followerRadar.update(this.game.world.entities, px, pz, this.radarFactor, this.radarYawRad);
    this.worldCue = undefined;
    this.interactionHint = undefined;
    this.presentedVehicle = undefined;
    this.onboarding.beginFrame();
    this.levelWidget?.update();
    const world = this.game.world;
    const panel = presentationOf(world).hud?.survivorPanel?.(world, { x: px, z: pz });
    this.voiceRadar.update(panel?.kind === 'search' ? panel.signs : undefined, px, pz, this.radarFactor, this.radarYawRad);
    if (panel?.kind === 'wait') {
      const target = panel.target;
      setHidden(this.survivorText, true);
      if (!panel.keepPin) {
        setHidden(this.cuePin, true);
        setHidden(this.cueText, true);
      }
      this.waitCue(target ? { ...target.transform, name: survivorName(target), id: String(target.id) } : undefined, px, pz);
      // The shared objective line already includes this person's name and distance.
      setHidden(this.cueText, true);
      return;
    }
    if (panel?.kind === 'boarding') {
      setHidden(this.survivorText, false);
      text(this.survivorText, panel.count);
      setHidden(this.cuePin, !panel.target);
      setHidden(this.cueText, !panel.waiting);
      text(this.cueText, panel.waiting ? ` · ${panel.waiting}` : '');
      if (panel.target) {
        this.place(this.cuePin, panel.target.x, panel.target.z, px, pz, true);
        attribute(this.cuePin, 'aria-label', `Find ${panel.target.name}`);
        attribute(this.cuePin, 'data-survivor', String(panel.target.id));
      }
      return;
    }
    if (panel?.kind === 'none') {
      setHidden(this.survivorText, true);
      if (panel.clear) text(this.survivorText, '');
      setHidden(this.cuePin, true);
      setHidden(this.cueText, true);
      if (panel.clear) text(this.cueText, '');
      return;
    }
    setHidden(this.survivorText, !panel);
    if (!panel) {
      setHidden(this.cueText, true);
      setHidden(this.cuePin, true);
      return;
    }
    setHidden(this.survivorText, panel.countHidden);
    text(this.survivorText, panel.count);
    // No pin, place name or distance to a hiding place; the sign-of-life sounds lead the search.
    // The ♪ ping shows only while a call is heard, at its source, and goes with the sound.
    const cue = panel.cue;
    // The simulated ping window is a maximum duration, not proof that the
    // positional one-shot is still audible. Audio voices can end earlier
    // (for example Mia's recorded call), so keep the minimap note tied to the
    // live source at that exact hiding-place position.
    const voicePlaying =
      cue &&
      [...this.game.audio.graph.active.values()].some(
        voice => !voice.stopped && voice.position && Math.hypot(voice.position.x - cue.x, voice.position.z - cue.z) < 0.01,
      );
    // A level with persistent voice marks shows the call there (pulsing), not as a second transient note.
    const heard = !panel.signs && cue && cue.until > this.game.world.tick && voicePlaying ? cue : null;
    text(this.cuePin, '♪');
    setHidden(this.cuePin, !heard);
    if (heard) {
      this.place(this.cuePin, heard.x, heard.z, px, pz, true);
      attribute(this.cuePin, 'aria-label', 'A sign of life');
      attribute(this.cuePin, 'data-survivor', heard.key);
    }
    setHidden(this.cueText, !panel.prompt);
    if (panel.prompt) text(this.cueText, panel.prompt);
  }
  private updateSurvivorCue(px: number, pz: number): void {
    const tick = this.game.world.tick;
    const world = this.game.world;
    const warning = presentationOf(world).hud?.alarm?.(world) ?? undefined;
    const ping = this.worldCue;
    const alarm = warning && tick < warning.until ? warning : undefined;
    const source = alarm && 'id' in alarm ? this.game.world.entities.get(alarm.id) : undefined;
    const fromPing =
      !!ping?.cue &&
      tick < ping.cue.until &&
      Math.hypot(ping.cue.x - px, ping.cue.z - pz) <= ping.rangeM &&
      (!alarm || (ping.priority ?? 0) > 1);
    const cue = fromPing ? ping!.cue : alarm && source && !source.hidden ? { ...alarm, ...source.transform } : alarm;
    attribute(this.survivorCue, 'data-alarm', String(!!alarm));
    if (!cue || tick >= cue.until) {
      setHidden(this.survivorCue, true);
      return;
    }
    const p = this.game.view.project(cue.x, ((fromPing ? ping?.cue?.y : source?.transform.y) ?? -0.2) + 0.9, cue.z);
    const { left, top, offsetX, offsetY, arrowAngle, arrowLeft, arrowTop, offscreen } = survivorCuePosition(p, innerWidth, innerHeight);
    const remaining = (cue.until - tick) / (60 * (fromPing ? (ping?.durationS ?? 1) : 5));
    // A grab's rescue window is only one second: urgent alarms must be fully
    // readable on arrival, rather than spending that window fading in.
    const opacity = fromPing ? (ping?.opacity ?? Math.min(1, (1 - remaining) * 6, remaining * 6)) : Math.min(1, remaining * 6);
    text(this.survivorCueLine, fromPing && ping?.direction ? `${cue.text} (to the ${compassFrom(px, pz, cue.x, cue.z)})` : cue.text);
    setHidden(this.survivorCue, false);
    const found = this.worldCue?.layoutRevision;
    const bubble = this.storyBubble;
    const speech = this.game.view.view.streetLevel && !bubble.hidden ? bubble.style.left + bubble.style.top + bubble.textContent : '';
    const signature = `${speech}:${this.weapons.weapon.hint.hidden}:${cue.key}:${cue.until}:${innerWidth}:${innerHeight}:${found}:${this.tracker.textContent}`;
    if (signature !== this.cueLayoutSignature) {
      this.cueLayoutSignature = signature;
      const rect = this.survivorCue.getBoundingClientRect();
      this.cueSize = { width: rect.width, height: rect.height };
      const subtitle = document.querySelector<HTMLElement>('.mission-subtitle');
      this.cueObstacles = [...this.cuePanels, this.weapons.weapon.hint, ...(speech ? [bubble] : []), ...(subtitle ? [subtitle] : [])].flatMap(panel => {
        const box = panel.getBoundingClientRect();
        return panel.hidden || !box.width || !box.height ? [] : [{ left: box.left, top: box.top, right: box.right, bottom: box.bottom }];
      });
    }
    const position = interactionPromptPosition(
      { x: (innerWidth * left) / 100 - this.cueSize.width * offsetX, y: (innerHeight * top) / 100 - this.cueSize.height * offsetY },
      this.cueSize,
      { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
      this.cueObstacles,
    );
    style(this.survivorCue, 'left', `${position.x}px`);
    style(this.survivorCue, 'top', `${position.y}px`);
    style(this.survivorCue, 'opacity', String(opacity));
    this.survivorCueArrow.hidden = !offscreen;
    if (offscreen) {
      style(this.survivorCueArrow, 'left', arrowLeft);
      style(this.survivorCueArrow, 'top', arrowTop);
      style(this.survivorCueArrow, 'transform', `translate(-50%,-50%) rotate(${arrowAngle}rad)`);
    }
    setHidden(this.survivorCue, false);
  }
  /** The same persistent cue locates people, a waiting transport, or a long finale objective. */
  private waitCue(target: { x: number; z: number; name: string; id: string } | undefined, px: number, pz: number): void {
    text(this.cuePin, '☺');
    setHidden(this.cuePin, !target);
    setHidden(this.cueText, !target);
    if (!target) return;
    const distance = Math.ceil(Math.hypot(target.x - px, target.z - pz));
    this.place(this.cuePin, target.x, target.z, px, pz, true);
    attribute(this.cuePin, 'aria-label', `${target.name}, ${distance} meters`);
    attribute(this.cuePin, 'data-survivor', target.id);
    text(this.cueText, ` · ${target.name} · ${distance} m`);
  }
  /** Story bubble from the mission state: fades in over 10 ticks, out over 15 after its reading time. `drawn` = it may
   * show this frame; while it may not (HUD hidden by a cinematic or the ending), its line is held for later. */
  private updateStory(drawn: boolean): void {
    const { world } = this.game, { tick } = world;
    if (world !== this.storyWorld) {
      this.storyWorld = world;
      this.storyLines.reset();
    }
    // Every line stays up for its reading time, and a later line waits instead of replacing an unread one.
    const { filmLine } = this.game.view.view,
      bubble = presentationOf(world).story?.bubble?.(world);
    const say = this.storyLines.update(tick, filmLine.said(bubble) ? undefined : bubble, drawn);
    const opacity = say ? Math.min(1, (tick - say.at) / 10, 1 - (tick - say.until) / lineFadeOutTicks) : 0;
    setHidden(this.storyBubble, !drawn || !say || filmLine.said(say) || opacity <= 0);
    this.game.view.voices?.bubble.bubble(this.storyLines, say, !this.storyBubble.hidden, filmLine.said(say));
    if (!say || this.storyBubble.hidden) return;
    text(this.storyBubble, say.text);
    style(this.storyBubble, 'opacity', String(Math.max(0, opacity)));
    const { streetLevel: street, talkLeft } = this.game.view.view;
    if (!street && say.id === 0) {
      style(this.storyBubble, 'left', '50%');
      style(this.storyBubble, 'top', '78%');
      return;
    }
    const speaker = world.entities.get(say.id);
    if (speaker && !speaker.hidden) {
      this.storyX = speaker.transform.x;
      this.storyZ = speaker.transform.z;
    }
    // In the close views keep the chosen side, but give the companion and weapon panels the same clearance.
    const p = street ? undefined : this.game.view.project(this.storyX, (speaker?.transform.y ?? 0.7) + 1.6, this.storyZ);
    // Clamp the whole bubble and keep it clear of the fixed HUD. Clamping only
    // its speaker anchor left offscreen dialogue behind the portrait and bars.
    const signature = `${street}:${this.weapons.weapon.hint.hidden}:${say.text}:${innerWidth}:${innerHeight}:${this.tracker.textContent}:${document.body.className}`;
    if (signature !== this.storyLayoutSignature) {
      this.storyLayoutSignature = signature;
      const rect = this.storyBubble.getBoundingClientRect();
      this.storySize = { width: rect.width, height: rect.height };
      this.storyObstacles = [
        ...this.cuePanels,
        this.weapons.weapon.hint,
        ...document.querySelectorAll<HTMLElement>('.mission-subtitle,[data-testid="pause-button"],[data-testid="camera-button"],[data-testid="home-button"]'),
      ].flatMap(panel => {
        const box = panel.getBoundingClientRect();
        return panel.hidden || !box.width || !box.height ? [] : [box];
      });
      const debugRow = parseFloat(getComputedStyle(document.body).getPropertyValue('--debug-row')) || 0;
      if (debugRow) this.storyObstacles.push({ left: 0, top: 0, right: innerWidth, bottom: debugRow });
    }
    const { width, height } = this.storySize;
    const position = interactionPromptPosition(
      p
        ? { x: ((p[0] + 1) * innerWidth) / 2 - width / 2, y: ((1 - p[1]) * innerHeight) / 2 - height }
        : { x: (talkLeft ? 0.27 : 0.67) * innerWidth - width / 2, y: (talkLeft ? 0.34 : 0.2) * innerHeight - height },
      this.storySize,
      { left: 0, top: 0, right: innerWidth, bottom: innerHeight },
      this.storyObstacles,
    );
    style(this.storyBubble, 'left', `${position.x + width / 2}px`);
    style(this.storyBubble, 'top', `${position.y + height}px`);
  }
  dispose(): void {
    this.clear();
    this.levelWidget?.dispose();
    this.streetSurface?.dispose();
    this.streetSurface = undefined;
    this.onboarding.dispose();
    this.root.remove();
    this.storyLayer.remove();
  }
}
