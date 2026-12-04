import { test } from 'vitest';
import * as support from '../../helpers/architectureSupport';
const { assertLiteralRules, assertPolicyAllowlist, assertSentinelRules, expect, singleLevelAllowlist, singleLevelBooleanRules } = support;

test('one-level boolean LevelRules fields are eliminated (short justified allowlist only)', () => {
  const singleLevel = singleLevelBooleanRules();
  assertPolicyAllowlist();
  expect(
    singleLevel.filter(path => !singleLevelAllowlist[`rules.${path}`]),
    `single-level boolean rules: ${singleLevel.join(', ')}`,
  ).toEqual([]);
  assertLiteralRules();
  assertSentinelRules();
});
