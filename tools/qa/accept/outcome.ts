/**
 * Classify a finished `qa:accept` run (its QA_ACCEPT_ROOT) into the three things a batch reader must keep apart:
 *   machine  — native/fixture/checkpoint rows with a failing measured clause, or a policy error: a real FAIL;
 *   threat   — threat-view flags (11-01 rule: gameplay threat is a gate), listed per flag;
 *   review   — rows with only browser/timing/PO clauses left: the open checklist, never a FAIL.
 * `qa:accept` exits 1 for machine or threat failures (never for review rows); 12-12 batch runs exited 1 on an L4 threat
 * flag (war-0 first attack after 26.8 s) while printing "review rows remain open", which read as a review-row failure.
 *   node --import tsx/esm tools/qa/accept/outcome.ts <root>   prints JSON, exit 1 on machine/policy failures, 2 on threat
 *   flags only, 0 otherwise.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export type AcceptOutcome = {
  levels: string[];
  machineFailing: string[];
  policyErrors: string[];
  threatFlags: string[];
  reviewRows: number;
  verdict: 'PASS' | 'FAIL' | 'THREAT';
};

type Machine = { failing?: string[]; reviewRows?: unknown[] };
type LevelReport = { level: string; policies?: { policy: string; tier?: string; error?: string }[] };

export function classifyAcceptance(machine: Machine | undefined, reports: LevelReport[], threatFlags: string[]): AcceptOutcome {
  const machineFailing = machine?.failing ?? [];
  const policyErrors = reports.flatMap(report =>
    (report.policies ?? []).filter(p => p.error).map(p => `${report.level} ${p.tier ?? ''}/${p.policy}: ${p.error}`),
  );
  return {
    levels: reports.map(report => report.level),
    machineFailing,
    policyErrors,
    threatFlags,
    reviewRows: machine?.reviewRows?.length ?? 0,
    verdict: machineFailing.length || policyErrors.length ? 'FAIL' : threatFlags.length ? 'THREAT' : 'PASS',
  };
}

export function readAcceptance(root: string): AcceptOutcome {
  const json = <T>(path: string): T | undefined => (existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : undefined);
  const reports = existsSync(root)
    ? readdirSync(root)
        .filter(file => /^L\d+\.json$/.test(file))
        .map(file => json<LevelReport>(join(root, file))!)
    : [];
  const flags = json<{ flags?: string[] }>(join(root, 'threat', 'audit.json'))?.flags ?? [];
  return classifyAcceptance(json<Machine>(join(root, 'machine.json')), reports, flags);
}

if (process.argv[1]?.endsWith('outcome.ts') && process.argv[2]) {
  const outcome = readAcceptance(process.argv[2]);
  console.log(JSON.stringify(outcome));
  process.exitCode = outcome.verdict === 'FAIL' ? 1 : outcome.verdict === 'THREAT' ? 2 : 0;
}
