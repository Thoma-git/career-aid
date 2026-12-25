import { describe, expect, it } from 'vitest';

import { NAV_ITEMS } from './nav';
import { shortcutAction, shortcutKeys } from './shortcuts';

const press = (
  key: string,
  mods: Partial<Record<'ctrl' | 'meta' | 'alt' | 'shift', boolean>> = {},
  code = /^[0-9]$/.test(key) ? `Digit${key}` : '',
) => ({
  key,
  code,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
  altKey: mods.alt ?? false,
  shiftKey: mods.shift ?? false,
});

describe('shortcutAction', () => {
  it('opens the palette with Ctrl K, or ⌘ K on macOS (IA §5)', () => {
    expect(shortcutAction(press('k', { ctrl: true }), false)).toEqual({ kind: 'palette' });
    expect(shortcutAction(press('K', { ctrl: true }), false)).toEqual({ kind: 'palette' });
    expect(shortcutAction(press('k', { meta: true }), true)).toEqual({ kind: 'palette' });
  });

  it('goes to sidebar items 1–8 and to Settings with Ctrl ,', () => {
    expect(shortcutAction(press('1', { ctrl: true }), false)).toEqual({ kind: 'go', to: '/' });
    expect(shortcutAction(press('2', { ctrl: true }), false)).toEqual({ kind: 'go', to: '/inbox' });
    expect(shortcutAction(press('8', { ctrl: true }), false)).toEqual({
      kind: 'go',
      to: '/statistics',
    });
    expect(shortcutAction(press(',', { meta: true }), true)).toEqual({
      kind: 'go',
      to: '/settings',
    });
  });

  it('matches digits on the physical key, so AZERTY works without Shift', () => {
    expect(shortcutAction(press('&', { ctrl: true }, 'Digit1'), false)).toEqual({
      kind: 'go',
      to: '/',
    });
  });

  it('ignores keys without the platform modifier, with Alt or Shift, and unbound keys', () => {
    expect(shortcutAction(press('k'), false)).toBeUndefined();
    expect(shortcutAction(press('k', { meta: true }), false)).toBeUndefined();
    expect(shortcutAction(press('k', { ctrl: true }), true)).toBeUndefined();
    expect(shortcutAction(press('2', { ctrl: true, alt: true }), false)).toBeUndefined();
    expect(shortcutAction(press('2', { ctrl: true, shift: true }), false)).toBeUndefined();
    expect(shortcutAction(press('9', { ctrl: true }), false)).toBeUndefined();
  });
});

describe('shortcutKeys', () => {
  it('names the keys per platform', () => {
    expect(shortcutKeys('K', false)).toEqual(['Ctrl', 'K']);
    expect(shortcutKeys('K', true)).toEqual(['⌘', 'K']);
  });
});

describe('NAV_ITEMS', () => {
  it('follows IA §2: shortcuts 1–8 in sidebar order, Settings on ",", Repair Center without one', () => {
    expect(NAV_ITEMS.map((item) => [item.to, item.shortcut])).toEqual([
      ['/', '1'],
      ['/inbox', '2'],
      ['/tracker', '3'],
      ['/profile', '4'],
      ['/cvs', '5'],
      ['/letters', '6'],
      ['/documents', '7'],
      ['/statistics', '8'],
      ['/repair', undefined],
      ['/settings', ','],
    ]);
  });

  it('hides only Repair Center from the sidebar while there are no issues', () => {
    expect(NAV_ITEMS.filter((item) => item.badge === 'issues').map((item) => item.to)).toEqual([
      '/repair',
    ]);
  });
});
