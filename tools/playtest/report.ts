/** Writes the campaign-level playtest summary from completed session results. */
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import type { Issue, LevelRun } from './types';
import type { Eyes } from './eyes';
import type { LongFrame } from './frames';

/** Owns the playtest summary artifact so the launcher can focus on session orchestration. */
export function writePlaytestReport(
  out: string,
  data: {
    mode: string;
    checkpointIds: unknown;
    segments: unknown[] | undefined;
    acceptanceMode: string;
    immortal: boolean;
    routeOnly: boolean;
    quality: string;
    heroine: string;
    zoom: number;
    levels: string[];
    runs: LevelRun[];
    issues: Issue[];
  },
) {
  const { issues, ...summaryData } = data;
  const summary = {
    ...summaryData,
    issues: issues.length,
    bySeverity: Object.fromEntries(
      ['P0', 'P1', 'P2', 'P3'].map(severity => [severity, issues.filter(issue => issue.severity === severity).length]),
    ),
  };
  writeFileSync(join(out, 'summary.json'), JSON.stringify(summary, null, 2));
  return summary;
}

/** Creates the session's issue writer, including its capture and incremental JSON receipt. */
export function createIssueReporter(options: {
  out: string;
  tag: string;
  issues: Issue[];
  eyes: () => Eyes | null;
  capture: (name: string) => Promise<string>;
  log: (entry: object) => void;
}) {
  return async (severity: Issue['severity'], kind: string, text: string, shot = true, frame?: LongFrame): Promise<Issue> => {
    const e = options.eyes();
    const item: Issue = {
      level: frame?.level ?? e?.level ?? '?',
      tick: frame?.tick ?? e?.tick ?? -1,
      x: +(frame?.x ?? e?.player?.x ?? 0).toFixed(1),
      z: +(frame?.z ?? e?.player?.z ?? 0).toFixed(1),
      severity,
      kind,
      text,
      captures: [],
      step: frame ? null : (e?.step ?? null),
      objective: frame ? '' : (e?.objective ?? ''),
    };
    if (shot) item.captures.push(await options.capture(`${item.level}-${item.tick}-${kind}`));
    options.issues.push(item);
    options.log({ issue: item });
    console.log(`[${severity}] ${item.level} t${item.tick} (${item.x},${item.z}) ${kind}: ${text}`);
    writeFileSync(join(options.out, `issues-${options.tag}.json`), JSON.stringify(options.issues, null, 2));
    return item;
  };
}
