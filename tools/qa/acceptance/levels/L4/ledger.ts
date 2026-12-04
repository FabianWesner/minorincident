/** Owns read-only physical-input ledger evidence and browser event subscriptions for this level. */
import type { LedgerContext, LedgerExtension } from '../../../../playtest/ledger-policy';
export function createLedger(context: LedgerContext): LedgerExtension {
  const { world, mission, game, record, corpseVertices } = context;
  const cellarRoster = () =>
    context.roster(
      mission.def.anchors['l4-cellar-in'] ?? mission.def.anchors['l5-cellar-in'],
      mission.def.anchors['l4-cellar-door'] ?? mission.def.anchors['l5-cellar-door'],
    );
  if (corpseVertices && mission.def.id === 'L4') {
    const samples = (record.l4CorpseVertices = [] as unknown[]);
    const cache = new WeakMap<import('three/webgpu').BufferGeometry, Map<string, number>>();
    let lastTick = -Infinity;
    const rendered = () => {
      if (world.systems.missions !== mission) return;
      requestAnimationFrame(rendered);
      if (world.tick - lastTick < 60) return;
      lastTick = world.tick;
      const owners = new Set<import('three/webgpu').Object3D>();
      game.view.scene.traverse(node => {
        if (node.name.startsWith('corpses:') && node.parent) owners.add(node.parent);
      });
      const frozen = new Set<number>();
      let worst: { id: number; model: string; topM: number; x: number; y: number; z: number } | null = null;
      for (const owner of owners) {
        const pool = owner as unknown as {
          slots: Map<string, { page: { mesh: import('three/webgpu').InstancedMesh }; index: number }>;
          bodies: Map<string, import('../../../../../src/sim/world/types').EntitySnapshot>;
        };
        for (const [key, slot] of pool.slots) {
          const body = pool.bodies.get(key);
          if (!body || (body.corpseThrown && body.corpseBlast)) continue;
          const mesh = slot.page.mesh,
            im = mesh.instanceMatrix.array,
            mw = mesh.matrixWorld.elements,
            o = slot.index * 16;
          const x = mw[1] * im[o] + mw[5] * im[o + 1] + mw[9] * im[o + 2],
            y = mw[1] * im[o + 4] + mw[5] * im[o + 5] + mw[9] * im[o + 6],
            z = mw[1] * im[o + 8] + mw[5] * im[o + 9] + mw[9] * im[o + 10];
          const ty = mw[1] * im[o + 12] + mw[5] * im[o + 13] + mw[9] * im[o + 14] + mw[13],
            signature = `${x},${y},${z}`;
          let projections = cache.get(mesh.geometry);
          if (!projections) {
            projections = new Map();
            cache.set(mesh.geometry, projections);
          }
          let max = projections.get(signature);
          if (max === undefined) {
            const positions = mesh.geometry.getAttribute('position');
            max = -Infinity;
            for (let i = 0; i < positions.count; i++)
              max = Math.max(max, x * positions.getX(i) + y * positions.getY(i) + z * positions.getZ(i));
            projections.set(signature, max);
          }
          frozen.add(body.id);
          const topM = ty + max - (body.transform.y - 0.7);
          if (!worst || topM > worst.topM)
            worst = {
              id: body.id,
              model: mesh.name,
              topM,
              x: mw[0] * im[o + 12] + mw[4] * im[o + 13] + mw[8] * im[o + 14] + mw[12],
              y: ty,
              z: mw[2] * im[o + 12] + mw[6] * im[o + 13] + mw[10] * im[o + 14] + mw[14],
            };
        }
      }
      samples.push({
        tick: world.tick,
        phase: mission.state.l4?.phase,
        frozenCount: frozen.size,
        worst,
        permanentIds: [...world.entities.iterate()]
          .filter(e => e.corpse)
          .map(e => e.id)
          .sort((a, b) => a - b),
      });
    };
    requestAnimationFrame(rendered);
  }

  world.events.on('l4.descended', event => {
    if (world.systems.missions === mission) record.events.push({ ...event, roster: cellarRoster() });
  });
  if (mission.def.id === 'L4') {
    const audio = game.audio,
      analyser = audio.context.createAnalyser();
    for (const type of ['l4.gun', 'l4.firstTurn', 'pickup.collected'] as const)
      world.events.on(type, event => {
        if (
          world.systems.missions === mission &&
          (event.type !== 'pickup.collected' || (event as { actionId?: string }).actionId === 'weapon.army-mg')
        )
          record.events.push(structuredClone(event));
      });
    const onAlarm = audio.alarm.onEvent.bind(audio.alarm);
    audio.alarm.onEvent = (event, time) => {
      const handled = onAlarm(event, time);
      if (world.systems.missions === mission && event.type === 'l4.firstTurn')
        record.events.push({
          type: 'actual-klaxon-start',
          tick: event.tick,
          observedWorldTick: world.tick,
          handled,
          active: audio.alarm.active,
          scheduled: structuredClone(audio.alarm.log.slice(-4)),
          voices: [...audio.graph.active.values()]
            .filter(voice => voice.cue === 'base.klaxon')
            .map(voice => ({ id: voice.id, cue: voice.cue, gain: voice.gain.gain.value, loop: voice.source.loop })),
        });
      return handled;
    };
    let observedAdmissions = 0;
    world.events.on(
      'sim.tick',
      () => {
        if (world.systems.missions !== mission) return;
        const ids = mission.state.l4?.emergedIds ?? [];
        if (ids.length <= observedAdmissions) return;
        record.events.push({
          type: 'actual-l4-admissions',
          tick: world.tick,
          ids: ids.slice(observedAdmissions).map(id => {
            const entity = world.entities.get(id)!;
            return {
              id,
              x: entity.transform.x,
              z: entity.transform.z,
              hp: entity.health.current,
              hidden: !!entity.hidden,
              pendingAdmission: !!entity.pendingAdmission,
            };
          }),
        });
        observedAdmissions = ids.length;
      },
      8,
    );
    analyser.fftSize = 1024;
    const pcm = new Float32Array(analyser.fftSize),
      connected = new Set<number>();
    const evidence = (record.cellarAudio = { voices: [] as unknown[], samples: [] as unknown[] });
    const sample = () => {
      if (world.systems.missions !== mission) {
        analyser.disconnect();
        return;
      }
      requestAnimationFrame(sample);
      if (mission.state.l4?.phase !== 'cellar') return;
      for (const voice of audio.graph.active.values())
        if (!connected.has(voice.id) && !voice.position && voice.cutoff <= 750 && /army-mg|explosion\.boom/.test(voice.cue)) {
          connected.add(voice.id);
          voice.gain.connect(analyser);
          evidence.voices.push({
            id: voice.id,
            cue: voice.cue,
            tick: world.tick,
            filter: voice.filter.frequency.value,
            gain: voice.gain.gain.value,
          });
        }
      analyser.getFloatTimeDomainData(pcm);
      let energy = 0,
        peak = 0;
      for (const value of pcm) {
        energy += value * value;
        peak = Math.max(peak, Math.abs(value));
      }
      evidence.samples.push({
        tick: world.tick,
        time: audio.context.currentTime,
        state: audio.context.state,
        rms: Math.sqrt(energy / pcm.length),
        peak,
      });
    };
    requestAnimationFrame(sample);
  }
  const breachSites = new Set<string>();
  world.events.on('barricade.broken', event => {
    if (world.systems.missions !== mission || event.type !== 'barricade.broken' || event.groupId !== 'l4-wall') return;
    for (const [side, breach] of Object.entries(mission.state.l4?.breaches ?? {})) {
      if (!breach?.openAt || breachSites.has(side)) continue;
      breachSites.add(side);
      record.events.push({
        type: 'physical-l4-breach',
        side,
        tick: event.tick,
        levelSeconds: event.tick / 60,
        afterAlarmSeconds: (event.tick - mission.state.l4!.warAt) / 60,
        alive: world.systems.infected!.active.filter(e => e.health.current > 0 && !e.hidden && !e.pendingAdmission).length,
      });
    }
  });
  world.events.on('l4.doorBarred', event => {
    if (world.systems.missions === mission) record.events.push({ ...event });
  });
  world.events.on('l4.battle', event => {
    if (world.systems.missions === mission) record.events.push({ ...event });
  });
  return {
    attack(phase) {
      if (phase === 'before') {
        if (mission.def.id === 'L4' && !record.events.some(e => (e as { type?: string }).type === 'cellar-level-start'))
          record.events.push({ type: 'cellar-level-start', tick: world.tick, roster: cellarRoster() });
      }
    },
    sample(phase, living) {
      if (phase === 'before') {
        if (mission.def.id === 'L4' && !mission.state.l4?.gunAt) {
          const soldiers = new Set(mission.state.l4?.soldierIds ?? []);
          const people = [...world.entities.iterate()].filter(
            e => e.civilian && !e.civilian.pet && !e.hidden && !e.infected && e.health.current > 0,
          );
          (record.l4Calm ??= []).push({
            tick: world.tick,
            phase: mission.state.l4?.phase,
            infected: living.filter(e => !e.hidden && !e.pendingAdmission).length,
            vfx: structuredClone(game.view.diagnostics().snapshot().vfx),
            civilians: people
              .filter(e => !soldiers.has(e.id))
              .map(e => ({
                id: e.id,
                x: e.transform.x,
                z: e.transform.z,
                state: e.civilian!.state,
                routine: e.civilian!.routine,
                activity: e.civilian!.schedule?.[e.civilian!.scheduleStep ?? 0]?.activity,
              })),
            soldiers: people
              .filter(e => soldiers.has(e.id))
              .map(e => ({
                id: e.id,
                x: e.transform.x,
                z: e.transform.z,
                engaged: e.civilian!.ally?.engaged,
                activity: e.civilian!.schedule?.[e.civilian!.scheduleStep ?? 0]?.activity,
                prop: e.appearance?.handProp,
              })),
          });
        }
      }
      return {};
    },
  };
}
declare module '../../../../playtest/ledger-policy' {
  interface LedgerRecord {
    l4CorpseVertices?: unknown[];
    l4Calm?: unknown[];
  }
}
