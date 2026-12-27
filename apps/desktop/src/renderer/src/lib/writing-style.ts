/** A file's text as a text field holds it: with plain line feeds; empty without a file. */
export const asTyped = (stored: string | null): string => (stored ?? '').replace(/\r\n?/g, '\n');

/** `text` with a heading at its end to paste a letter under. */
export function withLetter(text: string, heading: string): string {
  const before = text.trimEnd();
  return `${before}${before ? '\n\n' : ''}## ${heading}\n\n`;
}
