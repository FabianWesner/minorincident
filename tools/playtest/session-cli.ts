/** Runs the session module as a command and prints its stable CLI summary. */
import type { SessionOptions, LevelRun, Issue } from './types';
export function runSessionCli(run: (options: SessionOptions) => Promise<{ runs: LevelRun[]; issues: Issue[]; yielded: boolean }>): void {
  const options = JSON.parse(process.argv[2]) as SessionOptions;
  run(options).then(
    r => {
      console.log(
        JSON.stringify({
          runs: r.runs.map(x => ({ level: x.level, finished: x.finished, skipped: x.skipped, wall: x.wallSeconds })),
          issues: r.issues.length,
        }),
      );
      process.exit(0);
    },
    error => {
      console.error(error);
      process.exit(1);
    },
  );
}
