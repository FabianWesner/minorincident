/**
 * The JSON request/response protocol of the headless game. One request object in, one response object out; the same
 * handler serves stdin JSON lines, the HTTP endpoint, the text REPL (after parsing) and script files.
 */
import { readFileSync } from 'node:fs';
import { isLevelId } from '../../src/sim/level/level';
import type { BotPolicy } from '../../src/debug/bot/registry';
import type { CampaignSave } from '../../src/sim/progression/Campaign';
import type { Controls } from './controls';
import type { HeadlessGame, LoadOptions, Snapshot } from './session';

export type Request =
  | {
      cmd: 'load';
      level: string;
      seed?: number;
      checkpoint?: string;
      /** A CampaignSave object, the browser's stored save text, or `@path` to a file holding either. */
      save?: CampaignSave | string;
      character?: 'female' | 'male';
      difficulty?: 'simple' | 'hard';
      gearTier?: number;
    }
  | { cmd: 'step'; controls?: Controls; ticks?: number; until?: string[] }
  | { cmd: 'observe' }
  | { cmd: 'bot'; ticks?: number; policy?: BotPolicy; options?: Record<string, string>; until?: string[] }
  | { cmd: 'release' }
  | { cmd: 'retry' }
  | { cmd: 'continue' }
  | { cmd: 'next' }
  | { cmd: 'checkpoints' }
  | { cmd: 'snapshot' }
  | { cmd: 'restore'; snapshot: Snapshot | string }
  | { cmd: 'save' }
  | { cmd: 'speed' }
  | { cmd: 'config'; radius?: number; maxActors?: number; filter?: 'all' | 'screen' | 'sight'; frustum?: boolean; zoom?: number }
  | { cmd: 'quit' };
export type Response = ({ ok: true } & Record<string, unknown>) | { ok: false; error: string };

const commands = [
  'load',
  'step',
  'observe',
  'bot',
  'release',
  'retry',
  'continue',
  'next',
  'checkpoints',
  'snapshot',
  'restore',
  'save',
  'speed',
  'config',
  'quit',
];
const fileOrValue = <T>(value: T | string): T | string =>
  typeof value === 'string' && value.startsWith('@') ? readFileSync(value.slice(1), 'utf8') : value;

/** Handles one request against a session. Errors become `{ ok: false, error }`, never exceptions. */
export async function handle(game: HeadlessGame, raw: unknown): Promise<Response> {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new TypeError('request must be a JSON object');
    const request = raw as Request;
    if (!commands.includes(request.cmd)) throw new TypeError(`unknown cmd: ${String(request.cmd)} (commands: ${commands.join(', ')})`);
    switch (request.cmd) {
      case 'load': {
        if (!isLevelId(request.level)) throw new RangeError(`unknown level: ${request.level}`);
        let save = request.save === undefined ? undefined : fileOrValue(request.save);
        // A file may hold a plain CampaignSave JSON or the browser's stored text; decodeSave reads both.
        if (typeof save === 'string' && save.trimStart().startsWith('{')) save = save.trim();
        const options: LoadOptions = {
          level: request.level,
          ...(request.seed !== undefined ? { seed: request.seed } : {}),
          ...(request.checkpoint ? { checkpoint: request.checkpoint } : {}),
          ...(save !== undefined ? { save } : {}),
          ...(request.character ? { character: request.character } : {}),
          ...(request.difficulty ? { difficulty: request.difficulty } : {}),
          ...(request.gearTier !== undefined ? { gearTier: request.gearTier } : {}),
        };
        return { ok: true, ...(await game.load(options)) };
      }
      case 'step':
        return { ok: true, ...game.step(request.controls, request.ticks ?? 1, request.until ?? []) };
      case 'observe':
        return { ok: true, ...game.observe() };
      case 'bot':
        return { ok: true, ...game.bot(request.ticks ?? 600, request.policy ?? 'complete', request.options, request.until ?? []) };
      case 'release':
        game.releaseBot();
        return { ok: true, ...game.observe() };
      case 'retry':
        return { ok: true, ...game.retry() };
      case 'continue':
        return { ok: true, ...game.continue() };
      case 'next':
        return { ok: true, ...(await game.next()) };
      case 'checkpoints':
        return { ok: true, ...game.checkpoints() };
      case 'snapshot':
        return { ok: true, snapshot: game.snapshot() };
      case 'restore': {
        const value = fileOrValue(request.snapshot);
        return { ok: true, ...(await game.restore(typeof value === 'string' ? (JSON.parse(value) as Snapshot) : value)) };
      }
      case 'save':
        return { ok: true, save: game.saveText() };
      case 'speed':
        return { ok: true, ...game.speed() };
      case 'config':
        if (request.radius !== undefined) game.observeOptions.radius = request.radius;
        if (request.maxActors !== undefined) game.observeOptions.maxActors = request.maxActors;
        if (request.filter !== undefined) {
          if (!['all', 'screen', 'sight'].includes(request.filter)) throw new TypeError('filter must be all, screen or sight');
          game.observeOptions.filter = request.filter;
        }
        if (request.frustum !== undefined) game.frustum = request.frustum;
        if (request.zoom !== undefined) game.zoom = request.zoom;
        return {
          ok: true,
          radius: game.observeOptions.radius ?? 40,
          maxActors: game.observeOptions.maxActors ?? 24,
          filter: game.observeOptions.filter ?? 'screen',
          frustum: game.frustum,
          zoom: game.zoom,
        };
      case 'quit':
        game.dispose();
        return { ok: true, quit: true };
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
