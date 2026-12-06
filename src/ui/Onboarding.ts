// Pattern from folio-2025 InputFlag.js / World/Intro.js (Bruno Simon, MIT, 41046b5):
// persistent prompt identity and active input-mode glyphs. Completion uses sim events.
import { actionTraits } from '../data/actions/catalog';
import { levelConfig } from '../presentation/levelPresentation';
import type { Bindings } from '../input/Bindings';
import type { InputFrame, Scheme } from '../core/InputFrame';
import type { SimWorld } from '../sim/root/SimWorld';
import type { GameEvent } from '../sim/world/types';
import { node, text, setHidden, attribute } from './dom';
import { isLevelId, levelPackage } from '../sim/level/levelRegistry';
export const onboardingKey = 'minor-incident.onboarding.v1';
const lessons = ['move', 'evade', 'interact', 'pickup', 'attack', 'selector', 'second-side', 'vehicle'] as const;
type Lesson = (typeof lessons)[number];
const descriptions: Record<Lesson, string> = {
  move: 'Move toward your objective',
  evade: 'Infected nearby. Keep moving',
  interact: 'Stand in the ring to interact',
  pickup: 'Walk over the weapon to pick it up',
  attack: 'Attack with your active weapon',
  selector: 'Switch to your next weapon',
  'second-side': 'Try your other weapon',
  vehicle: 'Stand by the door to enter',
};
/** Distinct carried weapons a selector can switch between (the lure, kick and fists are not weapons to switch to). */
export function carriedWeapons(state: { LEFT: { rack: { id: string }[] }; RIGHT: { rack: { id: string }[] } } | undefined): number {
  if (!state) return 0;
  const ids = new Set<string>();
  for (const side of [state.LEFT, state.RIGHT]) for (const slot of side.rack) if (!actionTraits(slot.id)?.innate) ids.add(slot.id);
  return ids.size;
}
export class Onboarding {
  readonly element = node('div', 'onboarding-prompt');
  private readonly seen = new Set<Lesson>();
  private readonly completed = new Set<Lesson>();
  private current: Lesson | null = null;
  private notice: { text: string; action: string } | undefined;
  private readonly deferred = new Set<Lesson>();
  private readonly suppressed = new Set<Lesson>();
  private storage: Storage | undefined;
  private x = 0;
  private z = 0;
  private startTick = 0;
  private readonly stops: (() => void)[] = [];
  constructor(
    private readonly world: SimWorld,
    private readonly bindings: Bindings,
  ) {
    this.element.className = 'onboarding hud-panel';
    this.element.hidden = true;
    this.element.setAttribute('role', 'status');
    try {
      this.storage = localStorage;
      const saved: unknown = JSON.parse(localStorage.getItem(onboardingKey) ?? '[]');
      if (Array.isArray(saved)) for (const value of saved) if (lessons.includes(value)) this.seen.add(value);
    } catch {
      /* Fresh session if storage is unavailable. */
    }
  }
  clear(): void {
    for (const stop of this.stops) stop();
    this.stops.length = 0;
    this.current = null;
    this.notice = undefined;
    this.deferred.clear();
    this.suppressed.clear();
    this.element.hidden = true;
  }
  reset(): void {
    this.clear();
    this.current = null;
    this.completed.clear();
    this.element.hidden = true;
    const player = this.world.entities.get(1);
    this.x = player?.transform.x ?? 0;
    this.z = player?.transform.z ?? 0;
    this.startTick = this.world.tick;
    for (const type of ['interact.completed', 'pickup.collected', 'combat.attack', 'loadout.switched', 'vehicle.entered'] as const)
      this.stops.push(this.world.events.on(type, this.event, 20));
  }
  private readonly event = (event: GameEvent): void => {
    if (event.type === 'interact.completed') this.completed.add('interact');
    if (event.type === 'pickup.collected') this.completed.add('pickup');
    if (event.type === 'combat.attack' && event.sourceId === 1) {
      this.completed.add('attack');
      if (event.side === 'RIGHT') this.completed.add('second-side');
    }
    if (event.type === 'loadout.switched') {
      this.completed.add('selector');
      this.completed.add('second-side');
    }
    if (event.type === 'vehicle.entered') this.completed.add('vehicle');
  };
  observe(frame: InputFrame): void {
    const player = this.world.entities.get(1);
    if (!player) return;
    if (Math.hypot(player.transform.x - this.x, player.transform.z - this.z) > 1) this.completed.add('move');
    if (this.current === 'evade' && this.world.tick - this.startTick > 60 && Math.hypot(frame.move.x, frame.move.z) > 0.1)
      this.completed.add('evade');
  }
  /** Clear presentation commands before the active level supplies its frame. */
  beginFrame(): void {
    this.deferred.clear();
    this.suppressed.clear();
  }
  defer(lesson: Lesson): void {
    this.deferred.add(lesson);
  }
  get activeLessonAge(): number | undefined {
    return this.current ? this.world.tick - this.startTick : undefined;
  }
  suppressCurrent(): void {
    if (this.current) this.suppressed.add(this.current);
  }
  /** Allow level views to complete a lesson when their own story advances. */
  complete(lesson: Lesson, onlyIfActive = false): void {
    if (!onlyIfActive || this.current === lesson) this.completed.add(lesson);
  }
  /** Show a level-owned message in the onboarding panel. */
  setNotice(message: { text: string; action: string } | undefined): void {
    this.notice = message;
  }
  private glyph(lesson: Lesson, scheme: Scheme): string {
    if (scheme === 'touch')
      return lesson === 'move' || lesson === 'evade'
        ? '◉ Stick'
        : ['attack', 'second-side'].includes(lesson)
          ? lesson === 'attack'
            ? '☝ LEFT'
            : '☝ RIGHT'
          : lesson === 'selector'
            ? 'Swipe up LEFT / RIGHT'
            : 'ACTION / Stand';
    if (scheme === 'mouse-only' || scheme === 'mouse-keyboard')
      return lesson === 'move' || lesson === 'evade'
        ? 'WASD / arrows move'
        : lesson === 'attack'
          ? 'LMB shoots · Space aim assist'
          : lesson === 'second-side'
            ? 'Q / Shift+Q cycle · LMB / Space attack'
            : lesson === 'selector'
              ? 'Q / Shift+Q cycle · RMB next'
              : 'Stand / E / F';
    return lesson === 'move' || lesson === 'evade'
      ? this.bindings.keyLabel('moveUp') +
          this.bindings.keyLabel('moveLeft') +
          this.bindings.keyLabel('moveDown') +
          this.bindings.keyLabel('moveRight')
      : this.bindings.keyLabel(
          lesson === 'attack' ? 'left' : lesson === 'second-side' ? 'right' : lesson === 'selector' ? 'selector' : 'interact',
        );
  }
  /** Prime native font fallback/text shaping without selecting or consuming a lesson. */
  prepare(scheme: Scheme): void {
    const hidden = this.element.hidden,
      value = this.element.textContent;
    this.element.hidden = false;
    for (const lesson of lessons) {
      text(this.element, `${this.glyph(lesson, scheme)} · ${descriptions[lesson]}`);
      this.element.getBoundingClientRect();
    }
    this.element.textContent = value;
    this.element.hidden = hidden;
  }
  update(scheme: Scheme, playing: boolean): void {
    const level = this.world.systems.missions?.def.id ?? this.world.scenario;
    if (!playing || !level || !levelConfig(levelPackage(isLevelId(level) ? level : undefined)).hud.onboardingLessons) {
      setHidden(this.element, true);
      return;
    }
    if (this.notice) {
      setHidden(this.element, false);
      attribute(this.element, 'data-action', this.notice.action);
      text(this.element, this.notice.text);
      return;
    }
    if (this.current === 'vehicle' && this.world.tick - this.startTick >= 180) this.completed.add('vehicle');
    if (this.current && this.completed.has(this.current)) {
      this.current = null;
      this.startTick = this.world.tick;
    }
    if (!this.current) {
      const [first, last] = levelConfig(levelPackage(isLevelId(level) ? level : undefined)).hud.onboardingLessons!;
      for (let i = first; i < last; i++) {
        const lesson = lessons[i];
        if (this.seen.has(lesson) || this.completed.has(lesson)) continue;
        const player = this.world.entities.get(1)!;
        if (lesson === 'evade') {
          let nearby = false;
          for (const entity of this.world.entities.iterate())
            if (
              entity.faction === 'infected' &&
              entity.health.current > 0 &&
              Math.hypot(entity.transform.x - player.transform.x, entity.transform.z - player.transform.z) < 12
            ) {
              nearby = true;
              break;
            }
          if (!nearby) break;
        }
        if (
          lesson === 'interact' &&
          this.world.systems.interactables?.activeId == null &&
          this.world.systems.missions?.def.steps.find(s => this.world.systems.missions!.state.steps[s.id].status === 'active')?.type !==
            'interact'
        )
          break;
        if (lesson === 'pickup') {
          let nearby = false;
          for (const entity of this.world.entities.iterate())
            if (entity.pickup && Math.hypot(entity.transform.x - player.transform.x, entity.transform.z - player.transform.z) < 8) {
              nearby = true;
              break;
            }
          if (!nearby) break;
        }
        if (this.deferred.has(lesson)) break;
        // Never show 'switch to your next weapon' with a single carried weapon. Wait until there is a second one.
        if ((lesson === 'selector' || lesson === 'second-side') && carriedWeapons(player.weapons) < 2) break;
        if (lesson === 'vehicle' && !this.world.systems.vehicles?.canInteract()) break;
        this.current = lesson;
        this.seen.add(lesson);
        this.startTick = this.world.tick;
        try {
          this.storage?.setItem(onboardingKey, JSON.stringify([...this.seen]));
        } catch {
          /* Once per session when storage is disabled. */
        }
        break;
      }
    }
    setHidden(
      this.element,
      !this.current ||
        (!!this.current && this.suppressed.has(this.current)) ||
        (this.current === 'vehicle' && !this.world.systems.vehicles?.canInteract()),
    );
    if (!this.current) return;
    attribute(this.element, 'data-action', this.current);
    attribute(this.element, 'data-scheme', scheme);
    text(this.element, `${this.glyph(this.current, scheme)} · ${descriptions[this.current]}`);
  }
  dispose(): void {
    this.clear();
    this.element.remove();
  }
}
