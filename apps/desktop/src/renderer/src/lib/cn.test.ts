import { describe, expect, it } from 'vitest';

// The bare package name on purpose: this is the import the shadcn components use.
import { cn } from 'cn';

import tokensCss from '../styles/tokens.css?raw';
import { SHADOWS, TEXT_STYLES } from './cn';

// `--text-body: 14px;` but not `--text-body--line-height: 1.45;`.
const themeNames = (prefix: string) =>
  [...tokensCss.matchAll(new RegExp(`^\\s*--${prefix}-([a-z0-9]+(?:-[a-z0-9]+)*):`, 'gm'))].map(
    ([, name]) => String(name),
  );

describe('cn', () => {
  it('knows every type style and elevation the generated theme defines', () => {
    expect(TEXT_STYLES.toSorted()).toEqual(themeNames('text').toSorted());
    expect(SHADOWS.toSorted()).toEqual(themeNames('shadow').toSorted());
  });

  it('keeps a text colour next to a type style', () => {
    expect(cn('text-muted-foreground', 'text-caption')).toBe('text-muted-foreground text-caption');
  });

  it('lets a type style replace a font size, and an elevation a shadow', () => {
    expect(cn('text-sm', 'text-body')).toBe('text-body');
    expect(cn('shadow-sm', 'shadow-raised')).toBe('shadow-raised');
  });
});
