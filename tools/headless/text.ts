/**
 * The text front end of the headless game: short typed commands become protocol requests, observations become a few
 * readable lines. Pure functions, so they are unit-tested without a world.
 */
import { compassWords, type Compass, type Controls, type Point } from './controls';
import type { Observation } from './observation';
import type { Request } from './protocol';

export const textHelp = `Commands (ticks: 60 = 1 s; options as key=value; every step command accepts ticks=N until=a,b walk):
  load L3 [seed=1] [checkpoint=id] [save=@file] [character=male] [difficulty=hard] [gear=0-4]
  move N|NE|..|x,z [ticks]     walk/run like a stick (compass: N = -z, E = +x)
  keys WD [ticks]              hold movement keys as on the keyboard (W = screen up = NW)
  goto x z [ticks]             head straight for a point; stops on arrival (until=arrive)
  route x z [ticks]            follow the street network to a point (navigation assist); stops on arrival
  attack x z [ticks]           hold LMB with the cursor at x,z (fire/swing at it)
  assist [ticks]               hold Space (aim-assisted attack)
  e | interact                 tap E (use, talk, mount/dismount)
  hold [ticks]                 hold E (cranks, rings)
  weapon N | swap | cycle | lure
  drive throttle steer [ticks] car/bike keys (+1 = W / A); handbrake [ticks]
  wait [ticks]                 no input
  look                         observe without stepping
  bot [ticks] [policy=complete] let the level's QA bot play; release gives control back
  retry | continue | next | checkpoints | speed | save
  snapshot file.json | restore file.json
  json {...}                   any protocol request
  quit`;

function parsePoint(text: string | undefined, name: string): Point {
  const [x, z] = (text ?? '').split(',').map(Number);
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new TypeError(`${name} must be x,z`);
  return { x: x!, z: z! };
}
function parseNumber(text: string | undefined, name: string, fallback?: number): number {
  if (text === undefined) {
    if (fallback === undefined) throw new TypeError(`${name} is required`);
    return fallback;
  }
  const value = Number(text);
  if (!Number.isFinite(value)) throw new TypeError(`${name} must be a number`);
  return value;
}

/** Parses one typed command line into a protocol request (null for an empty line). */
export function parseCommand(line: string): Request | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (trimmed.startsWith('{')) return JSON.parse(trimmed) as Request;
  const [word, ...rest] = trimmed.split(/\s+/);
  const command = word!.toLowerCase();
  if (command === 'json') return JSON.parse(trimmed.slice(4)) as Request;
  const args: string[] = [],
    opts: Record<string, string> = {};
  const flags = new Set<string>();
  for (const token of rest) {
    const eq = token.indexOf('=');
    if (eq > 0) opts[token.slice(0, eq).toLowerCase()] = token.slice(eq + 1);
    else if (token === 'walk') flags.add(token);
    else args.push(token);
  }
  const until = opts.until ? opts.until.split(',').filter(Boolean) : undefined;
  const step = (controls: Controls, positionalTicks: string | undefined, fallback: number, extraUntil: string[] = []): Request => {
    const ticks = parseNumber(opts.ticks ?? positionalTicks, 'ticks', fallback);
    if (flags.has('walk')) controls.walk = true;
    if (opts.aim) controls.aim = parsePoint(opts.aim, 'aim');
    const all = [...(until ?? []), ...extraUntil];
    return { cmd: 'step', controls, ticks, ...(all.length ? { until: all } : {}) };
  };
  switch (command) {
    case 'load': {
      if (!args[0]) throw new TypeError('load needs a level (L1..L10)');
      return {
        cmd: 'load',
        level: args[0].toUpperCase(),
        ...(opts.seed ? { seed: parseNumber(opts.seed, 'seed') } : {}),
        ...(opts.checkpoint ? { checkpoint: opts.checkpoint } : {}),
        ...(opts.save ? { save: opts.save } : {}),
        ...(opts.character ? { character: opts.character as 'female' | 'male' } : {}),
        ...(opts.difficulty ? { difficulty: opts.difficulty as 'simple' | 'hard' } : {}),
        ...(opts.gear ? { gearTier: parseNumber(opts.gear, 'gear') } : {}),
      };
    }
    case 'move': {
      const target = args[0]?.toUpperCase();
      if (!target) throw new TypeError('move needs a direction');
      const move: Controls['move'] =
        target === 'STOP' ? 'stop' : compassWords.includes(target as Compass) ? (target as Compass) : parsePoint(args[0], 'move');
      return step({ move }, args[1], 30);
    }
    case 'keys':
      return step({ keys: (args[0] ?? '').toUpperCase() }, args[1], 30);
    case 'goto':
      return step({ moveTo: { x: parseNumber(args[0], 'x'), z: parseNumber(args[1], 'z') } }, args[2], 600, ['arrive']);
    case 'route':
      return step({ routeTo: { x: parseNumber(args[0], 'x'), z: parseNumber(args[1], 'z') } }, args[2], 1200, ['arrive']);
    case 'attack':
      return step({ aim: { x: parseNumber(args[0], 'x'), z: parseNumber(args[1], 'z') }, attack: true }, args[2], 30);
    case 'assist':
      return step({ assist: true }, args[0], 30);
    case 'e':
    case 'interact':
      return step({ interact: true }, args[0], 2);
    case 'hold':
      return step({ holdInteract: true }, args[0], 120);
    case 'weapon':
      return step({ weapon: parseNumber(args[0], 'weapon key') }, args[1], 2);
    case 'swap':
      return step({ swap: true }, args[0], 2);
    case 'cycle':
      return step({ cycle: true }, args[0], 2);
    case 'lure':
      return step({ lure: true }, args[0], 2);
    case 'drive':
      return step({ drive: { throttle: parseNumber(args[0], 'throttle'), steer: parseNumber(args[1], 'steer', 0) } }, args[2], 30);
    case 'handbrake':
      return step({ handbrake: true }, args[0], 30);
    case 'wait':
      return step({}, args[0], 60);
    case 'look':
    case 'obs':
      return { cmd: 'observe' };
    case 'bot':
      return {
        cmd: 'bot',
        ticks: parseNumber(opts.ticks ?? args[0], 'ticks', 600),
        ...(opts.policy ? { policy: opts.policy as never } : {}),
        ...(until ? { until } : {}),
      };
    case 'snapshot':
    case 'restore':
      throw new TypeError(`${command} is handled by the REPL (needs a file)`);
    case 'release':
    case 'retry':
    case 'continue':
    case 'next':
    case 'checkpoints':
    case 'speed':
    case 'save':
    case 'quit':
      return { cmd: command } as Request;
    default:
      throw new TypeError(`unknown command: ${word} (type help)`);
  }
}

/** A few readable lines for one observation. */
export function formatObservation(o: Observation & { ran?: number; stoppedBy?: string }, nearby = 8): string {
  const lines: string[] = [];
  const head = `t=${o.time}s tick=${o.tick} ${o.level ?? '-'} ${o.phase ?? '-'}${o.ran !== undefined ? ` (+${o.ran} ticks${o.stoppedBy ? `, stopped: ${o.stoppedBy}` : ''})` : ''}`;
  lines.push(head + (o.done ? ' LEVEL COMPLETE' : '') + (o.failure ? ` FAILED: ${o.failure}` : ''));
  if (o.objective) {
    const where =
      o.objective.distance !== null
        ? ` · ${Math.round(o.objective.distance)} m ${o.objective.dir ?? ''} (bearing ${o.objective.bearing})`
        : '';
    const ring = o.objective.ring ? ` [in ring ${o.objective.ring.progress}%: hold still or E]` : '';
    const at = o.objective.target ? ` @ ${o.objective.target.x},${o.objective.target.z}` : '';
    lines.push(`Objective [${o.objective.step}]: ${o.objective.text}${where}${at}${ring}`);
  } else lines.push('Objective: -');
  for (const text of o.optional) lines.push(`  Optional: ${text}`);
  if (o.player) {
    const p = o.player;
    const weapon = p.weapon
      ? `${p.weapon.id}${p.weapon.key !== undefined ? ` (key ${p.weapon.key})` : ''}${p.weapon.ammo !== undefined ? ` ammo ${p.weapon.ammo}` : ''}`
      : 'none';
    const vehicle = p.vehicle
      ? ` | in ${p.vehicle.type} #${p.vehicle.id} ${p.vehicle.speed} m/s${p.vehicle.damage ? ` ${p.vehicle.damage}` : ''}`
      : '';
    lines.push(`HP ${p.hp}/${p.max}${p.dead ? ' DEAD' : ''} | at ${p.x},${p.z} | weapon ${weapon}${vehicle}`);
    const others = p.weapons.filter(w => !w.selected).map(w => `${w.id}${w.key !== undefined ? `[${w.key}]` : ''}`);
    if (others.length) lines.push(`  Carried: ${others.join(', ')}`);
  }
  if (o.cues) {
    const c = o.cues;
    const parts = [
      c.count && `found ${c.count}`,
      c.waiting && `waiting: ${c.waiting}`,
      c.heard && `heard a sign of life ${c.heard.d} m ${c.heard.dir} @ ${c.heard.x},${c.heard.z}`,
      c.find && `find ${c.find.name} ${c.find.d} m ${c.find.dir} @ ${c.find.x},${c.find.z}`,
      c.alarm && `"${c.alarm.text}" ${c.alarm.d} m ${c.alarm.dir}`,
    ].filter(Boolean);
    if (parts.length) lines.push(`Cues: ${parts.join(' · ')}`);
  }
  if (o.story)
    lines.push(
      `Story: ${o.story.id}${o.story.lockInput ? ' (input held by the script)' : ''}${o.story.caption ? ` "${o.story.caption}"` : ''}`,
    );
  if (o.prompt) lines.push(`Prompt: ${o.prompt.label} (${Math.round(o.prompt.progress * 100)}%)`);
  if (o.open)
    lines.push(
      `Open: ${Object.entries(o.open)
        .map(([dir, m]) => `${dir} ${m}`)
        .join(' ')} (m to a wall)`,
    );
  lines.push(`Near (${o.counts.enemies} enemies, ${o.counts.allies} allies in view):`);
  // Threats first, then the rest by distance (the observation itself is nearest first).
  const listed = [...o.actors.filter(a => a.role === 'enemy'), ...o.actors.filter(a => a.role !== 'enemy')].slice(0, nearby);
  for (const a of listed)
    lines.push(
      `  #${a.id} ${a.role} ${a.type} ${a.d} m ${a.dir ?? ''}${a.hp !== undefined ? ` hp ${a.hp}/${a.max}` : ''}${a.state ? ` ${a.state}` : ''}${a.label ? ` "${a.label}"` : ''}`,
    );
  if (o.events.length) {
    const shown = o.events.slice(-12).map(e => {
      const detail = Object.entries(e)
        .filter(([k]) => k !== 't' && k !== 'e')
        .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
        .join(' ');
      return `${e.e}${detail ? ` ${detail}` : ''}`;
    });
    lines.push(`Events${o.events.length > 12 ? ` (last 12 of ${o.events.length})` : ''}: ${shown.join('; ')}`);
  }
  lines.push(`Stats: kills ${o.stats.kills}, deaths ${o.stats.deaths}, damage taken ${o.stats.damage}`);
  return lines.join('\n');
}
