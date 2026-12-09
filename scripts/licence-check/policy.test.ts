import { describe, expect, it } from 'vitest';

import { checkLicences, isAllowedExpression, type Exception, type Report } from './policy.ts';

const pkg = (name: string, versions = ['1.0.0']) => ({ name, versions });

describe('isAllowedExpression', () => {
  it.each(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'MPL-2.0'])(
    'allows %s (decision 0007)',
    (licence) => {
      expect(isAllowedExpression(licence)).toBe(true);
    },
  );

  it.each(['GPL-3.0', 'LGPL-2.1', 'AGPL-3.0', 'SSPL-1.0', 'BUSL-1.1', 'WTFPL', 'Unknown', ''])(
    'refuses %s',
    (licence) => {
      expect(isAllowedExpression(licence)).toBe(false);
    },
  );

  it.each([
    ['(MIT OR CC0-1.0)', true],
    ['WTFPL OR ISC', true],
    ['(WTFPL OR MIT)', true],
    ['GPL-2.0 OR GPL-3.0', false],
    ['MIT AND ISC', true],
    ['(MIT AND GPL-3.0)', false],
    ['(MIT OR GPL-3.0) AND (GPL-3.0 OR SSPL-1.0)', false],
    ['(MIT OR GPL-3.0) AND (ISC OR SSPL-1.0)', true],
    ['MIT OR (GPL-3.0 AND ISC)', true],
    ['GPL-3.0 OR (MIT AND SSPL-1.0)', false],
    ['(MIT', false],
    ['MIT)', false],
    ['MIT OR', false],
  ])('reads the expression %s', (licence, allowed) => {
    expect(isAllowedExpression(licence)).toBe(allowed);
  });
});

describe('checkLicences', () => {
  const exceptions: Exception[] = [{ name: 'argparse', licence: 'Python-2.0', reason: 'dev only' }];

  it('passes allowed licences and reviewed exceptions', () => {
    const report: Report = {
      MIT: [pkg('zod')],
      '(MIT OR CC0-1.0)': [pkg('type-fest')],
      'Python-2.0': [pkg('argparse')],
    };
    expect(checkLicences(report, exceptions)).toEqual([]);
  });

  it('fails a package whose licence is neither allowed nor reviewed', () => {
    const report: Report = { MIT: [pkg('zod')], 'GPL-3.0': [pkg('copyleft', ['2.0.0', '3.1.0'])] };
    expect(checkLicences(report, [])).toEqual([
      'copyleft@2.0.0, 3.1.0: GPL-3.0 is not allowed (decision 0007) and has no reviewed exception',
    ]);
  });

  it('fails an exception whose package changed its licence', () => {
    const report: Report = { 'GPL-3.0': [pkg('argparse')] };
    expect(checkLicences(report, exceptions)).toEqual([
      'argparse@1.0.0: GPL-3.0 is not allowed (decision 0007) and has no reviewed exception',
      'argparse: the exception covers Python-2.0, but no installed package has it any more; remove it',
    ]);
  });

  it('fails an exception for a package that is no longer installed, so the list stays current', () => {
    expect(checkLicences({ MIT: [pkg('zod')] }, exceptions)).toEqual([
      'argparse: the exception covers Python-2.0, but no installed package has it any more; remove it',
    ]);
  });
});
