import { test } from 'vitest';
import { proveThreatAudit } from '../../tools/qa/threat/proof';

// Asserts inside: every threat flag fires on a broken fixture and stays quiet on a good one, and the authored level data keeps its contracts.
test('the threat check proves its own thresholds', async () => {
  await proveThreatAudit();
}, 60_000);
