// ULIDs (https://github.com/ulid/spec) from a time and 10 random bytes, both supplied by Platform
// (decision 0029), so ids are repeatable in tests.

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const MAX_TIME = 2 ** 48 - 1;

/** Encode a millisecond time (48 bits) and 80 bits of randomness as a canonical uppercase ULID. */
export function encodeUlid(timeMs: number, random: Uint8Array): string {
  if (!Number.isInteger(timeMs) || timeMs < 0 || timeMs > MAX_TIME) {
    throw new RangeError('ULID time must be an integer from 0 to 2^48 - 1');
  }
  if (random.length !== 10) throw new RangeError('ULID randomness must be 10 bytes');

  let time = '';
  for (let t = timeMs, i = 0; i < 10; i++, t = Math.floor(t / 32)) {
    time = ALPHABET.charAt(t % 32) + time;
  }

  let rest = '';
  let bits = 0;
  let value = 0;
  for (const byte of random) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      rest += ALPHABET.charAt((value >> bits) & 31);
    }
    value &= (1 << bits) - 1;
  }
  return time + rest;
}
