import { assertLiteralRules, assertPolicyAllowlist, singleLevelBooleanRules } from '../../helpers/architecture/policyArchitecture';
import { assertSentinelRules } from '../../helpers/architecture/sentinelArchitecture';
import { test } from 'vitest';
import * as support from '../../helpers/architecture/architectureSupport';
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
