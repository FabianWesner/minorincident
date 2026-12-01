import { existsSync } from 'node:fs';

/** Final status requires an evidenced checklist, not just a verdict string. */
export function reviewErrors(text: string, imageExists: (path: string) => boolean = existsSync): string[] {
  const errors: string[] = [];
  if (!/^Verdict:\s*PASS\s*$/im.test(text)) errors.push('review verdict must be PASS');
  const comparison = text.match(/^Comparison:\s*`?([^`\n]+\.png)`?\.?\s*$/im)?.[1];
  if (!comparison || !imageExists(comparison)) errors.push('review comparison image missing');
  const must = text.split('\n').filter(line => line.includes('[must]'));
  const should = text.split('\n').filter(line => line.includes('[should]'));
  if (must.length < 4 || must.some(line => !/:\s*PASS\s*[—-]\s*\S+/.test(line))) errors.push('review must checklist incomplete/failed');
  if (should.length < 2 || should.filter(line => /:\s*PASS\s*[—-]\s*\S+/.test(line)).length / should.length < 0.7)
    errors.push('review should checklist below 70%');
  return errors;
}
