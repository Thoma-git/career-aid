/**
 * Exhaustiveness check for discriminated unions: the compiler rejects a call
 * whose argument isn't `never`, and at run time an unexpected value throws.
 *
 * The message names only the value's type and an enum-like tag (a string
 * literal or a `kind`/`type`/`status` discriminant), never other contents:
 * errors end up in logs, and logs never carry profile data (spec §16).
 */
export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${describe(value)}`);
}

const DISCRIMINANTS = ['kind', 'type', 'status'] as const;
const TAG = /^[\w-]{1,40}$/;

function describe(value: unknown): string {
  if (typeof value === 'string') return TAG.test(value) ? `string "${value}"` : 'string';
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value !== 'object') return typeof value;
  for (const key of DISCRIMINANTS) {
    const tag: unknown = (value as Record<string, unknown>)[key];
    if (typeof tag === 'string' && TAG.test(tag)) return `object with ${key} "${tag}"`;
  }
  return 'object';
}
