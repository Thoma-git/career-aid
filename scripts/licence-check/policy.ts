// Licence policy (decision 0007): which licences may ship, and the check over a pnpm report.

/** Licences that may ship with the app (decision 0007). */
const ALLOWED = new Set([
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  '0BSD',
  'ISC',
  'MPL-2.0',
]);

/** `pnpm licenses list --json`: packages grouped by their licence expression. */
export type Report = Record<string, { name: string; versions: string[] }[]>;

/** A reviewed package whose licence is outside the allowlist (decision 0020). */
export interface Exception {
  name: string;
  licence: string;
  reason: string;
}

/**
 * Whether an SPDX expression is allowed: an OR needs one allowed side, an AND needs both.
 * Expressions in the npm registry are flat, so one level of parentheses is enough.
 */
export function isAllowedExpression(expression: string): boolean {
  const flat = expression.trim().replace(/^\((.*)\)$/, '$1');
  if (flat.includes(' OR ')) return flat.split(' OR ').some(isAllowedExpression);
  if (flat.includes(' AND ')) return flat.split(' AND ').every(isAllowedExpression);
  return ALLOWED.has(flat);
}

/** Returns one problem per line; empty when every package passes. */
export function checkLicences(report: Report, exceptions: readonly Exception[]): string[] {
  const problems: string[] = [];
  const used = new Set<Exception>();

  for (const [licence, packages] of Object.entries(report)) {
    if (isAllowedExpression(licence)) continue;
    for (const { name, versions } of packages) {
      const exception = exceptions.find((e) => e.name === name && e.licence === licence);
      if (exception) {
        used.add(exception);
        continue;
      }
      problems.push(
        `${name}@${versions.join(', ')}: ${licence} is not allowed (decision 0007) and has no reviewed exception`,
      );
    }
  }

  for (const exception of exceptions) {
    if (!used.has(exception)) {
      problems.push(
        `${exception.name}: the exception covers ${exception.licence}, but no installed package has it any more; remove it`,
      );
    }
  }
  return problems;
}
