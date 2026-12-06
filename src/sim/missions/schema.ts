import { catalog } from '../../data/actions/catalog';
import { dialogue } from '../../data/dialogue';
import { objectiveTypes, type AnyMissionDef, type ScriptAction, type Trigger } from './types';

/** Boot-time validation; returns actionable errors for authoring fixtures and campaign data. */
export function validateMission(def: AnyMissionDef): string[] {
  const errors: string[] = [],
    ids = new Set<string>();
  for (const step of def.steps) {
    if (!step.id || ids.has(step.id)) errors.push(`Duplicate/empty objective ID: ${step.id}`);
    ids.add(step.id);
  }
  const { ref, positive, trigger, actions } = missionChecks(def, errors, ids);
  for (const [id, a] of Object.entries(def.anchors))
    if (![a.x, a.z, a.radius].every(Number.isFinite) || a.radius <= 0) errors.push(`Invalid anchor: ${id}`);
  for (const gate of Object.values(def.gates)) ref(gate.anchor, def.anchors, 'anchor');
  for (const c of Object.values(def.cinematics ?? {})) {
    positive(c.seconds, 'cinematic duration');
    if (![...c.position, ...c.target].every(Number.isFinite)) errors.push('Invalid camera pose');
    actions(c.actions);
  }
  for (const s of def.steps) {
    if (!objectiveTypes.includes(s.type)) errors.push(`Unknown objective type: ${s.type}`);
    if (!s.text) errors.push('Missing objective text');
    ref(s.anchor, def.anchors, 'anchor');
    trigger(s.start);
    trigger(s.complete);
    if (!s.fail) errors.push('Missing fail triggers');
    else
      s.fail.forEach(f => {
        trigger(f.trigger);
        if (!['timeout', 'escort-died', 'target-destroyed', 'player-died'].includes(f.reason)) errors.push('Unknown fail reason');
      });
    if (s.timer !== undefined) positive(s.timer, 'objective timer');
    actions(s.onStart ?? []);
    actions(s.onComplete ?? []);
    actions(s.onFail ?? []);
  }
  if (!def.finish.length) errors.push('Missing finish objectives');
  def.finish.forEach(id => ref(id, [...ids], 'objective'));
  actions(def.onStart);
  actions(def.onComplete);
  const requireCompatibleChoices = (required: string[]): void => {
    const choices = new Set<string>();
    for (const id of required) {
      const choice = def.steps.find(s => s.id === id)?.choice;
      if (choice) {
        if (choices.has(choice)) errors.push(`Unreachable choice conjunction: ${choice}`);
        choices.add(choice);
      }
    }
  };
  requireCompatibleChoices(def.finish);
  for (const s of def.steps) if (s.start?.kind === 'objectives' && s.start.mode === 'all') requireCompatibleChoices(s.start.ids);
  const reachable = new Set<string>();
  for (let pass = 0; pass < def.steps.length; pass++)
    for (const s of def.steps) {
      if (
        s.start?.kind === 'start' ||
        s.start?.kind === 'state' ||
        (s.start?.kind === 'objectives' &&
          s.start.ids.length &&
          (s.start.mode === 'all' ? s.start.ids.every(id => reachable.has(id)) : s.start.ids.some(id => reachable.has(id))))
      )
        reachable.add(s.id);
    }
  for (const s of def.steps) if (!reachable.has(s.id)) errors.push(`Unreachable objective: ${s.id}`);
  return errors;
}

/** The reference, duration, trigger and script-action checks of `validateMission`; each records into `errors`. */
function missionChecks(def: AnyMissionDef, errors: string[], ids: Set<string>) {
  const ref = (id: string, collection: object | string[], label: string): void => {
    if (Array.isArray(collection) ? !collection.includes(id) : !Object.hasOwn(collection, id)) errors.push(`Unknown ${label}: ${id}`);
  };
  const positive = (value: number, label: string): void => {
    if (!Number.isFinite(value) || value <= 0) errors.push(`Invalid ${label}`);
  };
  const trigger = (t: Trigger | undefined): void => {
    if (!t) {
      errors.push('Missing trigger');
      return;
    }
    switch (t.kind) {
      case 'start':
        break;
      case 'objectives':
        if (!t.ids.length || !['all', 'any'].includes(t.mode)) errors.push('Invalid objective trigger');
        t.ids.forEach(id => ref(id, [...ids], 'objective'));
        break;
      case 'volume':
        ref(t.anchor, def.anchors, 'anchor');
        if (!['inside', 'enter', 'exit'].includes(t.edge)) errors.push('Invalid volume edge');
        break;
      case 'interact':
        ref(t.anchor, def.anchors, 'anchor');
        positive(t.seconds, 'interaction duration');
        break;
      case 'state':
        ref(t.key, def.states, 'state');
        break;
      case 'count':
        ref(t.key, def.counters, 'counter');
        positive(t.atLeast, 'count');
        break;
      case 'event':
        if (!t.type) errors.push('Missing event type');
        positive(t.count, 'event count');
        break;
      case 'all':
        if (!t.triggers.length) errors.push('Missing triggers');
        t.triggers.forEach(trigger);
        break;
      default:
        errors.push('Unknown trigger kind');
    }
  };
  const actions = (list: ScriptAction[]): void => {
    for (const a of list)
      switch (a.kind) {
        case 'arsenal':
          if ([...a.add, ...a.remove].some(id => !catalog[id]) || a.add.some(id => a.remove.includes(id)))
            errors.push('Invalid arsenal transaction');
          break;
        case 'gate':
          ref(a.id, def.gates, 'gate');
          break;
        case 'radio':
          ref(a.id, dialogue, 'dialogue');
          break;
        case 'cinematic':
          ref(a.id, def.cinematics ?? {}, 'cinematic');
          break;
        case 'checkpoint':
          ref(a.id, def.checkpoints, 'checkpoint');
          break;
        case 'grant':
          ref(a.item, def.items, 'item');
          break;
        case 'marker':
          ref(a.anchor, def.anchors, 'anchor');
          break;
        case 'state':
          ref(a.key, def.states, 'state');
          break;
        default:
          errors.push('Unknown action kind');
      }
  };
  return { ref, positive, trigger, actions };
}
