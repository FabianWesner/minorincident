/** Weapon rack tiles, active-weapon feedback, touch controls and rack tooltip ownership. */
import type { Game } from '../../game/Game';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Mission } from '../../sim/missions/Mission';
import { action, actionTraits } from '../../data/actions/catalog';
import { weaponName } from '../../data/weaponNames';
import { weaponKey } from '../../data/weaponKeys';
import { weaponRoles } from '../../data/weaponRoles';
import { weaponRackSlots } from '../../data/weaponSlots';
import { levelRackWeapons } from '../../sim/progression/arsenal';
import { corgiLureAvailable } from '../../sim/npc/corgiLure';
import { actionIconUrl } from '../../assets/icons';
import { button, node, text as domText, attribute, style, setHidden } from '../dom';
import { devicePrompt } from '../devicePrompt';
const text: typeof domText = (element, value) => domText(element, devicePrompt(value, document.body.classList.contains('touch-ui')));
const sides = ['LEFT', 'RIGHT'] as const;
const clamp = (x: number): number => Math.max(0, Math.min(1, x));
/** What the active weapon panel shows. */
type ShownWeapon = { id: string; name: string; stats: string; progress: number; ammo: number; charges: number; state: string };
type RackEntry = { side: 'LEFT' | 'RIGHT'; index: number; id: string };
/** The rack's owned tiles (one per number key, the selected or best variant) and the holes of this level's rack. */
function weaponRackTiles(mission: Mission | null | undefined, entries: RackEntry[], shown: ShownWeapon | null) {
  const id = mission?.world.level?.id;
  const levelWeapons = levelRackWeapons(id);
  const rackSlots = levelWeapons
    ? weaponRackSlots(
        levelWeapons,
        entries.map(entry => entry.id),
      )
    : [];
  const levelKeys = new Set(rackSlots.map(slot => slot.key));
  const displayEntries = [
    ...new Set(
      entries
        .map(entry => weaponKey(entry.id))
        .filter((key): key is number => key !== undefined && (!rackSlots.length || levelKeys.has(key))),
    ),
  ].map(
    key =>
      entries
        .filter(entry => weaponKey(entry.id) === key)
        // A shared key shows the selected variant (press 0 → molotov shows the molotov), otherwise the best owned one.
        .sort(
          (a, b) =>
            Number(b.id === shown?.id) - Number(a.id === shown?.id) || action(b.id).tier - action(a.id).tier || a.id.localeCompare(b.id),
        )[0],
  );
  const holes = rackSlots.filter(slot => !slot.owned).map(slot => ({ key: slot.key, id: `slot-hole-${slot.key}`, weapon: slot.weapon }));
  return { displayEntries, holes };
}
/** The number shown for a weapon key ('' when it has none). */
export const weaponShortcut = (key: number | undefined): string => (key !== undefined && key <= 9 ? String(key) : key === 10 ? '0' : '');
/** Pickup feedback (PO 2026-12-16): what she got, its job and the key that selects it; an upgrade names what it replaced. */
export function pickupHint(id: string, replaced: string | null): string {
  const key = weaponShortcut(weaponKey(id)),
    press = key ? ` · press ${key}` : '';
  return replaced
    ? `${weaponName(id)} replaces ${weaponName(replaced)}${press}`
    : `New weapon: ${weaponName(id)} · ${weaponRoles[id] ?? 'Weapon'}${press}`;
}
export class HudWeapons {
  constructor(
    private readonly game: Game,
    private readonly root: HTMLElement,
  ) {}
  readonly weapon = this.weaponIcon();
  weaponActionId = '';
  readonly weaponRack = node('div', 'weapon-rack');
  readonly rackTooltip = node('div', 'weapon-rack-tooltip');
  rackTooltipTimer = 0;
  readonly corgiLure = button('corgi-lure', 'Corgi lure · G', () => {
    if (this.corgiLure.getAttribute('aria-disabled') !== 'true') this.game.input.corgiLureOnce();
  });
  weaponRackSignature = '';
  readonly weaponRackItems = new Map<string, HTMLElement>();
  weaponHintUntil = -1;
  pickupRole: { id: string; until: number; replaced?: string | null } | null = null;
  emptyWeapon: { id: string; until: number; tooClose?: boolean } | null = null;
  weaponIcon() {
    const root = node('div', 'weapon-active'),
      icon = node('img', 'weapon-icon'),
      hint = node('span', 'weapon-hint');
    root.className = 'hud-weapon';
    icon.className = 'hud-weapon-icon';
    icon.alt = '';
    hint.className = 'hud-weapon-hint';
    root.setAttribute('role', 'button');
    root.tabIndex = 0;
    root.append(icon, hint);
    const cycle = (): void => {
      const side = this.game.world.entities.get(1)?.weapons?.selectedSide ?? 'LEFT';
      this.game.input.cycle(side);
    };
    root.addEventListener('click', cycle);
    root.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        cycle();
      }
    });
    return { root, icon, hint };
  }
  update(world: SimWorld, mission: Mission | null | undefined, player: EntitySnapshot, gun: SimWorld['systems']['mountedGun']): void {
    let shown = this.updateTouchWeapons(world, player);
    const entries = player.weapons ? (world.systems.combat?.runner.loadout.activeEntries() ?? []) : [];
    const { displayEntries, holes } = weaponRackTiles(mission, entries, shown);
    const hasLure =
      !!world.systems.progression?.campaign?.ownedActions.some(id => actionTraits(id)?.companion) ||
      (!!player.weapons && sides.some(side => player.weapons![side].rack.some(slot => actionTraits(slot.id)?.companion)));
    const signature =
      entries.map(entry => entry.id).join(',') +
      `|${holes.map(hole => hole.key).join(',')}|${displayEntries.map(entry => entry.id).join(',')}` +
      (hasLure ? ',corgi-lure' : '');
    if (signature !== this.weaponRackSignature) {
      this.weaponRackSignature = signature;
      this.weaponRack.replaceChildren();
      this.weaponRackItems.clear();
      const tiles = [
        ...displayEntries.map(entry => ({ id: entry.id, key: weaponKey(entry.id), weapon: entry.id, hole: false })),
        ...holes.map(hole => ({ ...hole, hole: true })),
      ].sort((a, b) => (a.key ?? 99) - (b.key ?? 99));
      for (const tile of tiles) this.addRackTile(tile);
      if (hasLure) this.addCorgiLureTile();
    }
    this.refreshRackItems(world, player, entries, shown, gun);
    const corgiRecharging = (player.weapons?.corgiReady ?? 0) > world.tick;
    const corgiAvailable = corgiLureAvailable(world);
    const corgiClosed = corgiRecharging || !corgiAvailable;
    attribute(this.corgiLure, 'aria-disabled', String(corgiClosed));
    const corgiCooldown = Math.max(0, ((player.weapons?.corgiReady ?? 0) - world.tick) / 60);
    this.corgiLure.dataset.tipName = 'Corgi Lure';
    this.corgiLure.dataset.tipRole = 'Draws infected within 15 m to the corgi for 5 seconds';
    this.corgiLure.dataset.tipKey = 'G';
    this.corgiLure.dataset.tipExtra = !corgiAvailable
      ? ' · Unavailable'
      : corgiCooldown > 0
        ? ` · Recharging · ${corgiCooldown.toFixed(1)}s`
        : ' · Ready';
    setHidden(this.weaponRack, !entries.length && !holes.length && !hasLure);
    attribute(this.weaponRack, 'data-touch', String(this.game.input.scheme === 'touch'));
    // Manned minigun: the weapon icon shows the gun she holds, not the weapon she carries (rack and touch slots are untouched).
    if (gun?.mounted)
      shown = {
        id: 'weapon.rotary-minigun',
        name: 'Minigun',
        stats: gun.locked ? 'Overheated' : `Heat ${Math.round(gun.heat * 100)}%`,
        progress: 1,
        ammo: 0,
        charges: 0,
        state: gun.locked ? 'cooldown' : 'ready',
      };
    setHidden(this.weapon.root, !shown || (!player.weapons?.LEFT && !player.weapons?.RIGHT));
    if (shown) this.updateActiveWeapon(world, shown);
  }
  /** Touch weapon buttons per side; returns the selected side's panel contents. */
  private updateTouchWeapons(world: SimWorld, player: EntitySnapshot): ShownWeapon | null {
    let shown: ShownWeapon | null = null;
    for (const side of sides) {
      const state = player.weapons?.[side],
        touchSide = side === 'LEFT' ? 'left' : 'right';
      if (!state) {
        this.game.input.touch.setEmpty(touchSide);
        if (side === (player.weapons?.selectedSide ?? 'LEFT'))
          shown = {
            id: side === 'LEFT' ? 'weapon.fists' : 'weapon.kick',
            name: side === 'LEFT' ? 'Unarmed' : 'Locked',
            stats: 'Find a weapon',
            progress: 1,
            ammo: 0,
            charges: 0,
            state: 'empty',
          };
        continue;
      }
      const slot = world.systems.combat!.runner.loadout.current(side),
        def = world.systems.combat?.runner.loadout.definition(slot.id) ?? action(slot.id),
        selected = player.weapons!.selectedSide === side;
      const name = weaponName(slot.id);
      const empty = !world.systems.combat!.runner.loadout.hasAmmo(slot);
      const stats = empty
        ? 'Empty'
        : def.stream
          ? `Fuel ${Math.round((slot.magazine / def.magazine) * 100)}%`
          : def.magazine
            ? `${slot.magazine} / ${def.magazine}`
            : def.charges
              ? `${slot.charges} charges`
              : def.cooldown
                ? `${Math.max(0, (slot.readyAt - world.tick) / 60).toFixed(1)}s`
                : 'Ready';
      const until = slot.reloadUntil || slot.nextCharge || slot.readyAt;
      const duration =
        (slot.reloadUntil
          ? def.reloadTime
          : slot.nextCharge
            ? def.recharge
            : Math.max(def.cooldown, def.windup + def.active + def.recovery)) * 60;
      const progress = until > world.tick ? 1 - clamp((until - world.tick) / (duration || 1)) : 1;
      if (selected)
        shown = {
          id: slot.id,
          name,
          stats,
          progress,
          ammo: slot.magazine,
          charges: slot.charges,
          state: empty
            ? 'empty'
            : slot.reloadUntil > world.tick
              ? 'reloading'
              : until > world.tick && stats !== 'Ready'
                ? 'cooldown'
                : 'ready',
        };
      this.game.input.touch.setWeapon(
        touchSide,
        actionIconUrl(def.iconId),
        `${name}, ${stats}`,
        progress,
        selected,
        slot.magazine,
        slot.charges,
      );
    }
    return shown;
  }
  /** One rack button (an owned weapon, or a hole for a weapon the level offers but she has not found). */
  private addRackTile({ id, key, weapon, hole }: { id: string; key: number | undefined; weapon: string; hole: boolean }): void {
    const item = node('button', `weapon-rack-${id}`),
      icon = document.createElement('img');
    item.className = 'hud-weapon-choice';
    item.dataset.weapon = weapon;
    item.dataset.hole = String(hole);
    item.dataset.empty = String(hole);
    if (hole) item.setAttribute('aria-disabled', 'true');
    icon.src = actionIconUrl(action(weapon).iconId);
    icon.alt = '';
    const shortcut = weaponShortcut(key);
    item.title = `${hole ? 'Not found yet' : weaponName(weapon)}${weaponRoles[weapon] ? ` · ${weaponRoles[weapon]}` : ''}${shortcut ? ` · ${shortcut}` : ''}`;
    item.setAttribute('aria-label', item.title);
    item.dataset.tipKey = shortcut;
    this.bindRackTooltip(item);
    item.type = 'button';
    // Same input path as the number key. mousedown/pointerdown never reach the canvas (HUD is a sibling), so no shot, move or aim.
    item.addEventListener('mousedown', event => event.preventDefault()); // keep keyboard focus on the canvas so Space/Enter never re-click a slot
    item.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (!hole && key !== undefined) this.game.input.selectWeaponKey(key);
    });
    item.append(icon);
    if (shortcut) {
      const badge = node('span', `weapon-key-${key}`, shortcut);
      badge.className = 'hud-weapon-key';
      item.append(badge);
    }
    this.weaponRackItems.set(id, item);
    this.weaponRack.append(item);
  }
  private addCorgiLureTile(): void {
    this.corgiLure.className = 'hud-weapon-choice';
    this.corgiLure.title = 'Corgi lure · G';
    this.corgiLure.setAttribute('aria-label', this.corgiLure.title);
    const icon = document.createElement('img');
    icon.src = actionIconUrl('icon.corgi-lure');
    icon.alt = '';
    const badge = node('span', 'corgi-lure-key', 'G');
    badge.className = 'hud-weapon-key';
    this.corgiLure.replaceChildren(icon, badge);
    this.weaponRack.append(this.corgiLure);
  }
  /** Per-frame rack state: selected, dimmed (motorbike), empty, titles and tooltip data. */
  private refreshRackItems(
    world: SimWorld,
    player: EntitySnapshot,
    entries: RackEntry[],
    shown: ShownWeapon | null,
    gun: SimWorld['systems']['mountedGun'],
  ): void {
    // The kick shows on the fists' slot.
    const selectedId = shown && actionTraits(shown.id)?.kick ? 'weapon.fists' : shown?.id;
    for (const [id, item] of this.weaponRackItems) {
      if (id.startsWith('slot-hole-')) {
        attribute(item, 'data-selected', 'false');
        continue;
      }
      attribute(item, 'data-selected', String(selectedId !== undefined && weaponKey(id) === weaponKey(selectedId) && !gun?.mounted));
      const entry = entries.find(entry => entry.id === id)!;
      const motorbike = !!player.riding && world.entities.get(player.riding)?.bicycle?.motorbike;
      const dimmed = !!motorbike && !actionTraits(id)?.motorbike;
      attribute(item, 'data-dimmed', String(dimmed));
      item.toggleAttribute('disabled', dimmed);
      const empty =
        entry.index >= 0 &&
        !world.systems.combat!.runner.loadout.hasAmmo(world.systems.combat!.runner.loadout.state[entry.side].rack[entry.index]);
      attribute(item, 'data-empty', String(empty));
      const key = weaponKey(id),
        shortcut = weaponShortcut(key);
      item.title = `${weaponName(id)}${weaponRoles[id] ? ` · ${weaponRoles[id]}` : ''}${empty ? ' · Empty' : ''}${shortcut ? ` · ${shortcut}` : ''}`;
      item.setAttribute('aria-label', item.title);
      const variants = entries.filter(candidate => weaponKey(candidate.id) === key);
      const selectedVariant = variants.find(candidate => candidate.id === selectedId);
      const switchHint =
        variants.length > 1 ? ` · Selected: ${weaponName(selectedVariant?.id ?? id)} · press ${shortcut} again to switch` : '';
      item.dataset.tipName = weaponName(id);
      item.dataset.tipRole = weaponRoles[id] ?? 'Weapon';
      item.dataset.tipKey = shortcut;
      item.dataset.tipExtra = `${empty ? 'Empty · ' : ''}${switchHint}`;
    }
  }
  /** The active weapon panel: icon, pickup/empty hint and its data attributes. */
  private updateActiveWeapon(world: SimWorld, shown: ShownWeapon): void {
    const label = weaponName;
    const w = this.weapon.root;
    if (this.weaponActionId !== shown.id) {
      if (this.weaponActionId) this.weaponHintUntil = world.tick + 120;
      this.weaponActionId = shown.id;
      this.weapon.icon.src = actionIconUrl(action(shown.id).iconId);
    }
    const emptyCue =
      this.emptyWeapon && world.tick <= this.emptyWeapon.until
        ? this.emptyWeapon.tooClose
          ? 'Too close!'
          : `${label(this.emptyWeapon.id)} · Empty`
        : null;
    const pickup = this.pickupRole && world.tick <= this.pickupRole.until ? this.pickupRole.id : null;
    const replaced = this.pickupRole?.replaced && world.tick <= this.pickupRole.until ? this.pickupRole.replaced : null;
    text(this.weapon.hint, pickup ? pickupHint(pickup, replaced) : (emptyCue ?? `${shown.name} · ${weaponRoles[shown.id] ?? ''}`));
    const hintVisible = pickup !== null || emptyCue !== null || world.tick <= this.weaponHintUntil;
    setHidden(this.weapon.hint, !hintVisible);
    if (hintVisible) {
      const panels = this.root.querySelectorAll<HTMLElement>(
        window.innerWidth <= 600 ? '.hud-vitals,.hud-companion,.hud-navigation' : '.hud-vitals,.hud-companion',
      );
      const bottom = Math.max(...Array.from(panels, panel => panel.getBoundingClientRect().bottom));
      if (Number.isFinite(bottom)) this.weapon.hint.style.top = `${Math.ceil(bottom + 6)}px`;
    }
    const description = `${shown.name}, ${shown.stats}`;
    attribute(
      w,
      'title',
      `${description} · ${this.game.input.scheme === 'touch' ? 'swipe up LEFT / RIGHT to switch' : 'weapon slot or Q / Shift+Q to cycle'}`,
    );
    attribute(w, 'aria-label', `Active weapon: ${description}`);
    attribute(w, 'data-weapon', shown.id);
    attribute(w, 'data-state', shown.state);
    attribute(w, 'data-ammo', String(shown.ammo));
    attribute(w, 'data-charges', String(shown.charges));
    style(w, '--progress', String(shown.progress));
  }
  bindRackTooltip(source: HTMLElement): void {
    let longPressed = false;
    source.addEventListener('pointerenter', event => {
      if (event.pointerType !== 'touch') this.showRackTooltip(source);
    });
    source.addEventListener('pointerleave', () => this.hideRackTooltip());
    source.addEventListener('focus', () => this.showRackTooltip(source));
    source.addEventListener('blur', () => this.hideRackTooltip());
    source.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch') {
        longPressed = false;
        window.clearTimeout(this.rackTooltipTimer);
        this.rackTooltipTimer = window.setTimeout(() => {
          longPressed = true;
          this.showRackTooltip(source);
        }, 150);
      }
    });
    source.addEventListener('pointerup', event => {
      if (event.pointerType === 'touch') {
        window.clearTimeout(this.rackTooltipTimer);
        if (!this.rackTooltip.hidden) window.setTimeout(() => this.hideRackTooltip(), 1800);
      }
    });
    source.addEventListener('pointercancel', () => {
      window.clearTimeout(this.rackTooltipTimer);
      this.hideRackTooltip();
    });
    source.addEventListener(
      'click',
      event => {
        if (longPressed) {
          event.preventDefault();
          event.stopImmediatePropagation();
          longPressed = false;
        }
      },
      true,
    );
  }
  private showRackTooltip(source: HTMLElement): void {
    const name = source.dataset.tipName ?? (source.dataset.hole === 'true' ? 'Not found yet' : 'Corgi Lure');
    const role = source.dataset.tipRole ?? '';
    const key = source.dataset.tipKey ?? '';
    const extra = source.dataset.tipExtra ?? '';
    this.rackTooltip.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = name;
    const body = document.createElement('span');
    body.textContent = source.dataset.hole === 'true' ? `Key ${key}` : `${role}${key ? ` · ${key}` : ''}${extra}`;
    this.rackTooltip.append(title, body);
    this.rackTooltip.hidden = false;
    const rack = this.weaponRack.getBoundingClientRect(),
      target = source.getBoundingClientRect();
    const box = this.rackTooltip.getBoundingClientRect();
    this.rackTooltip.style.left = `${Math.max(8, Math.min(innerWidth - box.width - 8, target.left + target.width / 2 - box.width / 2))}px`;
    this.rackTooltip.style.top = `${Math.max(8, rack.top - box.height - 8)}px`;
  }
  private hideRackTooltip(): void {
    window.clearTimeout(this.rackTooltipTimer);
    this.rackTooltip.hidden = true;
  }
}
