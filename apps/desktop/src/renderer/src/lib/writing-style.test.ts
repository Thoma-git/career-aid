import { expect, it } from 'vitest';

import { asTyped, withLetter } from './writing-style';

it('shows a file the way a text field holds it', () => {
  expect(asTyped(null)).toBe('');
  expect(asTyped('a\r\nb\rc\n')).toBe('a\nb\nc\n');
});

it('adds a heading for a letter at the end, one blank line apart', () => {
  expect(withLetter('', 'Sample letter')).toBe('## Sample letter\n\n');
  expect(withLetter('Short.\n\n\n', 'Sample letter')).toBe('Short.\n\n## Sample letter\n\n');
});
