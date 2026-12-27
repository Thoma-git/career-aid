import { useState } from 'react';

/**
 * What a page shows of a file: the document as `loaded`, or, when the file breaks outside the app
 * while someone types, the last one that could be read, so their text stays (decision 0046).
 */
export function useKept<T extends object>(
  loaded: T | null,
  refused: boolean,
): {
  shown: T | null;
  unreadable: boolean;
  /** A document was shown once: the editor stays, even if the file is removed outside the app. */
  opened: boolean;
} {
  const [good, setGood] = useState<T | null>(null);
  if (loaded && loaded !== good) setGood(loaded);
  const unreadable = refused && good !== null;
  return { shown: loaded ?? (unreadable ? good : null), unreadable, opened: good !== null };
}
