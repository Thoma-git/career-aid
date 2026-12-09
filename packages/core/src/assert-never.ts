/**
 * Exhaustiveness check for discriminated unions: the compiler rejects a call
 * whose argument isn't `never`, and at run time an unexpected value throws.
 *
 * The message names only the value's type, never its contents: errors end up
 * in logs, and logs never carry profile data (spec §16).
 */
export function assertNever(value: never): never {
  throw new Error(`Unexpected value of type ${typeOf(value)}`);
}

function typeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}
