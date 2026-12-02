/** Writes the campaign-level playtest summary from completed session results. */
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import type { Issue, LevelRun } from './types';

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
