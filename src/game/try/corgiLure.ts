/**
 * `?try=corgi-lure`: a small open street test for the corgi lure. Opens directly without menus or campaign progress,
 * never writes the player's save and never records telemetry. Twelve mixed infected stand at 3-18 m around the corgi;
 * some are chasing the courier. G lures without cooldown, R respawns the group, T toggles the 15 m radius.
 */
import { CircleGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, RingGeometry } from 'three/webgpu';
import { registerScenarios } from '../../sim/district/loader';
import { registerScenarioSetup } from '../../sim/world/scenarioSetups';
import { SimPhase } from '../../core/EventBus';
import { dCos, dSin } from '../../core/deterministicMath';
import type { Game } from '../Game';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import type { TryRoute } from './registry';

const scenarioName = 'try-corgi-lure';
const corgiStart = { x: 4.5, z: 0 };
const group: readonly { archetype: string; distance: number; angleDeg: number; chase: boolean }[] = [
  { archetype: 'infected.runner', distance: 2.5, angleDeg: 20, chase: true },
  { archetype: 'infected.runner', distance: 4, angleDeg: -25, chase: true },
  { archetype: 'infected.sprinter', distance: 5.5, angleDeg: 70, chase: false },
  { archetype: 'infected.runner', distance: 10, angleDeg: 0, chase: true },
  { archetype: 'infected.sprinter', distance: 10, angleDeg: 35, chase: true },
  { archetype: 'infected.runner', distance: 10, angleDeg: -35, chase: false },
  { archetype: 'infected.runner', distance: 14, angleDeg: 15, chase: true },
  { archetype: 'infected.sprinter', distance: 14, angleDeg: -15, chase: true },
  { archetype: 'infected.crawler', distance: 14, angleDeg: 80, chase: false },
  { archetype: 'infected.runner', distance: 18, angleDeg: 45, chase: false },
  { archetype: 'infected.sprinter', distance: 18, angleDeg: -45, chase: false },
  { archetype: 'infected.crawler', distance: 18, angleDeg: 100, chase: false },
];

function corgiOf(world: SimWorld): EntitySnapshot | undefined {
  for (const e of world.entities.iterate()) if (e.companion) return e;
  return undefined;
}

function spawnGroup(world: SimWorld): void {
  const ai = world.systems.infected!;
  for (const old of [...ai.active]) ai.release(old);
  world.systems.combat?.effects.zones.splice(0);
  ai.clearLures();
  const corgi = corgiOf(world);
  const player = world.entities.get(1)!;
  if (!corgi) {
    const id = world.systems.npcs!.companion.spawn();
    const at = world.systems.infected!.nav.clear(corgiStart.x, corgiStart.z, 0.4)
      ? corgiStart
      : { x: player.transform.x + 1.5, z: player.transform.z };
    world.solids.relocate(world.entities.get(id)!, { ...at, y: 0.3 }, 'try.corgi', 0, false);
  }
  const dog = corgiOf(world)!;
  for (const row of group) {
    const angle = (row.angleDeg * Math.PI) / 180,
      x = dog.transform.x + dCos(angle) * row.distance,
      z = dog.transform.z + dSin(angle) * row.distance;
    const id = ai.spawn(row.archetype, { x, z }, { state: row.chase ? 'chase' : 'idle' });
    const e = world.entities.get(id)!;
    const brain = e.infected?.human;
    if (row.chase && brain) {
      brain.mode = 'chase';
      brain.targetId = 1;
      brain.pauseUntil = 0;
      brain.looking = false;
      brain.seenX = player.transform.x;
      brain.seenZ = player.transform.z;
      brain.seenTick = world.tick;
      e.infected!.state = 'chase';
    } else if (brain) {
      brain.mode = 'wander';
      brain.targetId = 0;
      brain.ignoreId = 1;
      brain.ignoreUntil = world.tick + 1200;
      brain.pauseUntil = world.tick + 1200;
      brain.looking = true;
      const yaw = -Math.atan2(z - dog.transform.z, x - dog.transform.x);
      e.transform.yaw = yaw;
      brain.lookYaw = yaw;
      e.infected!.state = 'wander';
    } else {
      // Archetype bodies (crawlers) stand still until the lure reaches them.
      Object.assign(e.infected!, { state: 'wander', until: world.tick + 1200, dx: 0, dz: 0 });
    }
  }
}

registerScenarios({
  [scenarioName]: {
    name: scenarioName,
    ground: { width: 80, depth: 80 },
    player: { x: 0, y: 0.705, z: 0 },
    survivor: true,
    combat: true,
    infected: true,
    navigationClearance: 0.35,
    physicsProps: [
      { assetId: 'prop.bench', x: -4, z: 12, yaw: 0.2 },
      { assetId: 'prop.shopping-cart', x: 16, z: -8, yaw: 1.1 },
      { assetId: 'prop.traffic-cone', x: 7, z: 11 },
      { assetId: 'prop.traffic-cone', x: 8, z: 12.2 },
    ],
  },
});
registerScenarioSetup([scenarioName], world => {
  world.debug.god = true;
  const ai = world.systems.infected!;
  ai.configureHumanBrain();
  ai.population.levelCap = Math.max(ai.population.levelCap, 24);
  const npcs = world.systems.npcs!;
  npcs.companion.forceSafe = true;
  const corgiId = npcs.companion.spawn();
  const corgi = world.entities.get(corgiId)!;
  world.solids.relocate(corgi, { ...corgiStart, y: 0.3 }, 'try.corgi', 0, false);
  // The test corgi holds its spot outside the lure too, so the 15 m ring and the placed group keep their geometry.
  npcs.companion.events.on('companion.lookout', event => {
    if (!world.systems.combat?.effects.lureOn(event.actorId)) npcs.companion.waitAt(event.actorId, corgiStart);
  });
  const combat = world.systems.combat!;
  combat.rackCapacity = 3;
  combat.setLoadout(['weapon.fire-axe'], ['ability.corgi-lure', 'weapon.handgun']);
  spawnGroup(world);
  world.events.on(
    'sim.tick',
    () => {
      const held = world.entities.get(1)?.weapons;
      if (held) held.corgiReady = 0;
    },
    SimPhase.missions,
  );
});

function luredCount(world: SimWorld): number {
  let n = 0;
  const tick = world.tick;
  for (const e of world.entities.iterate()) {
    const lure = e.noiseTarget;
    if (
      e.infected &&
      e.health.current > 0 &&
      !e.hidden &&
      !e.infected.hidden &&
      lure &&
      tick < lure.until &&
      world.entities.get(lure.id)?.companion &&
      (!e.infected.human || e.infected.human.mode === 'lured')
    )
      n++;
  }
  return n;
}

export const route: TryRoute = {
  id: 'corgi-lure',
  scenario: scenarioName,
  install(game: Game): void {
    const world = game.world;
    game.ui.show(null);
    game.clock.resume();
    game.clock.reset();
    const rig = game.view.view;
    rig.framing = () => ({ scale: 3.6, fovDeg: 25 });
    rig.regionScale = 3.6;
    game.view.update(1);

    const overlay = document.createElement('div');
    overlay.dataset.testid = 'try-hud';
    overlay.style.cssText =
      'position:fixed;left:50%;top:14px;transform:translateX(-50%);z-index:1500;pointer-events:none;text-align:center;' +
      'padding:7px 13px;border:1px solid #ffd166;border-radius:10px;background:#101722e8;color:#fff3da;' +
      'font:600 13px/1.45 system-ui,sans-serif;white-space:nowrap;box-shadow:0 4px 14px #000a';
    const title = document.createElement('div');
    title.textContent = 'Corgi Lure · debug route';
    const countLine = document.createElement('div');
    countLine.dataset.testid = 'try-lured';
    const radiusLine = document.createElement('div');
    radiusLine.dataset.testid = 'try-radius';
    const keys = document.createElement('div');
    keys.style.cssText = 'font-weight:500;opacity:.9';
    keys.textContent = 'G lure · R respawn group · T toggle 15 m radius';
    overlay.append(title, countLine, radiusLine, keys);
    (document.querySelector('#game') ?? document.body).append(overlay);

    const radius = 15;
    const ringMaterial = new MeshBasicNodeMaterial({
      color: '#ffd166',
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      fog: false,
    });
    const disc = new Mesh(
      new CircleGeometry(radius, 96),
      new MeshBasicNodeMaterial({
        color: '#ffd166',
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        fog: false,
      }),
    );
    const line = new Mesh(new RingGeometry(radius - 0.09, radius + 0.09, 128), ringMaterial);
    for (const mesh of [disc, line]) {
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 94;
      mesh.frustumCulled = false;
    }
    const radiusGroup = new Group();
    radiusGroup.add(disc, line);
    radiusGroup.position.y = 0.04;
    game.view.scene.add(radiusGroup);

    let radiusOn = true;
    let shownCount = -1;
    const update = () => {
      const corgi = corgiOf(world);
      if (corgi) radiusGroup.position.set(corgi.transform.x, 0.04, corgi.transform.z);
      radiusGroup.visible = radiusOn && !!corgi;
      const n = luredCount(world);
      if (n !== shownCount) {
        shownCount = n;
        countLine.textContent = `Lured: ${n} / ${group.length}`;
        countLine.dataset.lured = String(n);
      }
      radiusLine.textContent = radiusOn ? '15 m radius: on' : '15 m radius: off';
      radiusLine.dataset.on = String(radiusOn);
    };
    update();
    game.ticker.events.on('frame', update);

    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'KeyR') {
        event.preventDefault();
        spawnGroup(world);
        update();
      } else if (event.code === 'KeyT') {
        event.preventDefault();
        radiusOn = !radiusOn;
        update();
      }
    };
    window.addEventListener('keydown', onKey);
  },
};
