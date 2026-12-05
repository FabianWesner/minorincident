import { assertLiteralRules, assertPolicyAllowlist, singleLevelBooleanRules } from '../../helpers/policyArchitecture';
import { assertSentinelRules } from '../../helpers/sentinelArchitecture';
import { test } from 'vitest';
import * as support from '../../helpers/architectureSupport';
const { expect, singleLevelAllowlist } = support;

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
