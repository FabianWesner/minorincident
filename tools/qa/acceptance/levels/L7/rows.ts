/** L7 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { globalTargets } from '../../targets';
import type { RowContext } from '../../../accept/evaluate';
import { carriedSaveArtifactFor } from '../../carriedSaveArtifact';

export function l7Rows(ctx: RowContext): void {
  corridorProofRows(ctx);
  arsenalRows(ctx);
  routeRows(ctx);
}
/** The committed final-corridor proof (cohort and survivor crossing), when it matches this receipt. */
function corridorProofRows(ctx: RowContext): void {
  const { receipt, add, competent } = ctx;
  const corridorPath = 'docs/reports/fix55-c/L7-corridor.json';
  if (competent && existsSync(corridorPath)) {
    const proof = JSON.parse(readFileSync(corridorPath, 'utf8')) as {
      sourceHash: string;
      observerHash: string;
      toolSha256: string;
      rows: {
        tier: string;
        controlIdentical: boolean;
        nativeStateHash: string;
        initial: { id: number; archetype: string; hp: number; hidden?: boolean; pending?: boolean }[];
        crossings: unknown[];
      }[];
    };
    const row = proof.rows.find(row => row.tier === receipt.tier);
    if (
      proof.sourceHash === receipt.sourceHash &&
      proof.observerHash === receipt.observerHash &&
      proof.toolSha256 === createHash('sha256').update(readFileSync('tools/qa/acceptance/levels/L7/corridor.ts')).digest('hex') &&
      row?.controlIdentical &&
      row.nativeStateHash === receipt.nativeStateHash
    ) {
      const regulars = row.initial.filter(e => e.archetype === 'infected.runner'),
        alphas = row.initial.filter(e => e.archetype === 'infected.alpha');
      add(
        'L7-08',
        'initial live final-corridor cohort',
        { regulars, alphas },
        `at least 120 live regulars and2Alphas admitted before first tick`,
        regulars.length >= 120 && alphas.length >= 2 && row.initial.every(e => e.hp > 0 && !e.hidden && !e.pending),
        corridorPath,
      );
      add(
        'L7-08',
        'observed native survivor crossing prior rocket footprint',
        row.crossings,
        'living visible unboarded human beyondx=-68 within6m of an earlier actual rocket impact; zero observations remain inconclusive',
        row.crossings.length > 0 ? true : undefined,
        corridorPath,
      );
    }
  }
}
/** Launcher placement, the story weapons and the carried L6 arrival proof. */
function arsenalRows(ctx: RowContext): void {
  const { receipt, add, number, initial, final, competent } = ctx;
  const launcher = initial.census.find(
      entity => entity.pickup && 'actionId' in entity.pickup && entity.pickup.actionId === 'weapon.rocket-launcher',
    ),
    exit = initial.checkpoints.find(checkpoint => checkpoint.id === 'night-exit');
  number(
    'L7-01',
    'native launcher horizontal distance from night-exit checkpoint',
    launcher && exit ? Math.hypot(launcher.x - exit.position[0], launcher.z - exit.position[2]) : null,
    0,
    5,
  );
  // PO 2026-11-19 s190: L7 opens with axe/handgun/MG/rifle; its rocket pickup makes five selectable weapons.
  number(
    'L7-02',
    'selectable story weapons after native launcher pickup (PO 2026-11-19 s190 authored L7 start)',
    [...new Set([...(final.racks?.LEFT ?? []), ...(final.racks?.RIGHT ?? [])])].filter(id =>
      ['weapon.fire-axe', 'weapon.handgun', 'weapon.army-mg', 'weapon.assault-rifle', 'weapon.rocket-launcher'].includes(id),
    ).length,
    5,
    5,
  );
  if (competent) {
    const proofPath = 'docs/reports/acceptance/receipts/L7-arrival.json',
      carriedSave = carriedSaveArtifactFor('L7'),
      producerPath = carriedSave.provenance;
    if (existsSync(proofPath) && existsSync(producerPath)) {
      const proof = JSON.parse(readFileSync(proofPath, 'utf8')) as {
        sourceHash: string;
        observerHash: string;
        toolSha256: string;
        rows: {
          tier: string;
          expectedIds: number[];
          initial: { id: number; hp: number; max: number }[];
          idsMatch: boolean;
          allFullHealth: boolean;
          formationTicks: number;
          samples: number;
          minimumClearance: number;
          storyWeapons: string[];
          nativeStateHash: string;
          controlHash: string;
          controlIdentical: boolean;
        }[];
      };
      const producer = JSON.parse(readFileSync(producerPath, 'utf8')) as {
        sourceHash: string;
        toolSha256: string;
        rows: { tier: string; archiveSha256: string; roster: { id: number }[] }[];
      };
      const result = proof.rows.find(item => item.tier === receipt.tier),
        seed = producer.rows.find(item => item.tier === receipt.tier);
      const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
      const fresh =
        proof.sourceHash === receipt.sourceHash &&
        proof.observerHash === receipt.observerHash &&
        proof.toolSha256 === sha('tools/qa/acceptance/levels/L7/arrival.ts') &&
        producer.sourceHash === receipt.sourceHash &&
        producer.toolSha256 === sha(carriedSave.producerTool) &&
        seed?.archiveSha256 === sha(carriedSave.archive(receipt.tier as 'low' | 'high')) &&
        result?.nativeStateHash === result?.controlHash &&
        result?.controlIdentical;
      if (fresh && result && seed)
        add(
          'L7-02',
          'actual L6 carried identities full-health formation and arsenal',
          result,
          'exact nonempty L6 roster; full HP; every first-ten-second relative segment clears actual body radii; six story weapons; control identical',
          result.initial.length > 0 &&
            result.idsMatch &&
            result.allFullHealth &&
            JSON.stringify(result.expectedIds) === JSON.stringify(seed.roster.map(actor => actor.id).sort((a, b) => a - b)) &&
            result.formationTicks === 600 &&
            result.samples > 0 &&
            result.minimumClearance >= 0 &&
            result.storyWeapons.length === 6,
          proofPath,
        );
    }
  }
}
/** Admissions, the concurrent cap, the corridor marker and counter, and the boarding. */
function routeRows(ctx: RowContext): void {
  const { receipt, add, number, observation, initial, final, competent } = ctx;
  if (competent && receipt.run?.completed) {
    // The runner prepares L7's resident encounters before beforeBegin installs
    // the spawn observer. Its initial census and later birth transactions are
    // disjoint: l7.started is still false in this first-tick snapshot.
    const residents = (archetype: string) => initial.census.filter(e => e.infected && e.hp > 0 && e.archetype === archetype).length;
    number(
      'L7-04',
      'actual resident and later regular admissions',
      residents('infected.runner') + (observation.births['infected.runner'] ?? 0),
      560,
      Infinity,
    );
    number(
      'L7-04',
      'actual resident and later Alpha admissions',
      residents('infected.alpha') + (observation.births['infected.alpha'] ?? 0),
      14,
      14,
    );
  }
  number('L7-04', 'concurrent cap', observation.peakAlive, 0, globalTargets.infectedPeak.max);
  if (competent) {
    const ids = new Set(
      observation.markerChanges.filter(change => change.step.includes('corridor') && change.marker).map(change => change.marker),
    );
    add('L7-07', 'corridor marker identity changes', [...ids], 'one fixed corridor destination', ids.size ? ids.size === 1 : undefined);
    const counterPath = 'docs/reports/acceptance/receipts/L7-counter.json';
    if (existsSync(counterPath)) {
      const proof = JSON.parse(readFileSync(counterPath, 'utf8')) as {
        sourceHash: string;
        observerHash: string;
        toolSha256: string;
        rows: {
          tier: string;
          samples: number;
          mismatches: number;
          movingMarkers: number;
          nativeStateHash: string;
          controlIdentical: boolean;
        }[];
      };
      const result = proof.rows.find(item => item.tier === receipt.tier);
      const hash = createHash('sha256').update(readFileSync('tools/qa/acceptance/levels/L7/counter.ts')).digest('hex');
      const fresh =
        proof.sourceHash === receipt.sourceHash &&
        proof.observerHash === receipt.observerHash &&
        proof.toolSha256 === hash &&
        result?.nativeStateHash === receipt.nativeStateHash &&
        result.controlIdentical;
      if (fresh && result)
        add(
          'L7-07',
          'every corridor HUD counter matches independent live roster census',
          result,
          'nonempty sample; zero count mismatches and zero moving marker ticks',
          result.samples > 0 ? result.mismatches === 0 && result.movingMarkers === 0 : undefined,
          counterPath,
        );
    }
    const board = final.departure?.boarded ?? [],
      roster = final.l7?.roster.filter(entry => entry.status === 'following') ?? [];
    add(
      'L7-10',
      'every living roster identity boarded',
      { alive: roster.map(entry => entry.id), boarded: board },
      'all living followers are in boarded ledger',
      final.departure?.phase === 'done' ? roster.every(entry => board.includes(entry.id)) : undefined,
    );
  }
}
