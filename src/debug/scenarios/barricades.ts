import { registerScenarioSetup } from '../../sim/world/scenarioSetups';
import { SimPhase } from '../../core/EventBus';
import type { ScenarioDefinition } from '../../sim/district/loader';
export const barricadeScenarios: Record<string, ScenarioDefinition> = {
  'prop-yard': {
    name: 'prop-yard',
    survivor: true,
    combat: true,
    ground: { width: 100, depth: 100 },
    player: { x: 0, y: 0.705, z: -30 },
    physicsProps: Array.from({ length: 300 }, (_, i) => ({
      assetId: i % 3 === 0 ? 'prop.shopping-cart' : 'prop.traffic-cone',
      x: ((i % 20) - 10) * 3,
      z: (Math.floor(i / 20) - 7) * 3,
    })),
  },
  'barricade-lab': {
    name: 'barricade-lab',
    survivor: true,
    combat: true,
    infected: true,
    navigationClearance: 0.3,
    ground: { width: 40, depth: 40 },
    player: { x: 0, y: 0.705, z: 3 },
    walls: [
      { x: -3, y: 1, z: 0, halfX: 1, halfY: 1, halfZ: 18 },
      { x: 3, y: 1, z: 0, halfX: 1, halfY: 1, halfZ: 18 },
    ],
    physicsProps: [
      { assetId: 'prop.bench', x: 0, z: 0, yaw: Math.PI / 2 },
      { assetId: 'prop.bench', x: 0, z: 6, yaw: Math.PI / 2 },
    ],
    barricadeSlots: [
      { id: 'door', groupId: 'defense', a: { x: -1, z: 0 }, b: { x: 1, z: 0 }, height: 0.8 },
      { id: 'back', groupId: 'defense', a: { x: -1, z: 4 }, b: { x: 1, z: 4 }, height: 1 },
      { id: 'window', groupId: 'defense', a: { x: -1, z: 8 }, b: { x: 1, z: 8 }, height: 1, boardUp: true },
    ],
  },
  'barricade-stress': {
    name: 'barricade-stress',
    survivor: true,
    combat: true,
    infected: true,
    navigationClearance: 0.3,
    ground: { width: 80, depth: 80 },
    player: { x: 0, y: 0.705, z: 4 },
    physicsProps: Array.from({ length: 60 }, (_, i) => ({
      assetId: 'prop.traffic-cone',
      x: ((i % 12) - 6) * 0.8,
      z: 7 + Math.floor(i / 12) * 0.8,
    })),
    barricadeSlots: [{ id: 'stress', groupId: 'defense', a: { x: -40, z: 0 }, b: { x: 40, z: 0 }, height: 1, initialHp: 1e9 }],
  },
};
registerScenarioSetup(['barricade-stress'], world => {
  world.systems.props!.awakeBudget = 60;
  for (let i = 0; i < 30; i++) world.systems.infected!.spawn('infected.runner', { x: (i - 15) * 0.65, z: -1.2 }, { state: 'chase' });
  world.events.on(
    'sim.tick',
    () => {
      for (const p of world.systems.props!.items) {
        const v = p.body.linvel();
        p.body.setLinvel({ x: 0.1, y: v.y, z: 0 }, true);
      }
    },
    SimPhase.ai,
  );
});
