/**
 * Exhaustiveness check for discriminated unions: the compiler rejects a call
 * whose argument isn't `never`, and at run time an unexpected value throws.
 */
export function assertNever(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}
