import { describe, expect, it } from 'vitest';

// The bare package name on purpose: this is the import the shadcn components use.
import { cn } from 'cn';

describe('cn', () => {
  it('keeps a text colour next to a type style', () => {
    expect(cn('text-muted-foreground', 'text-caption')).toBe('text-muted-foreground text-caption');
  });

  it('lets a type style replace a font size, and an elevation a shadow', () => {
    expect(cn('text-sm', 'text-body')).toBe('text-body');
    expect(cn('shadow-sm', 'shadow-raised')).toBe('shadow-raised');
  });
});
