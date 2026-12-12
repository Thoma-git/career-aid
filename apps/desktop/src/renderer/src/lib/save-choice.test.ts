import { afterEach, describe, expect, it, vi } from 'vitest';

const add = vi.hoisted(() => vi.fn());
vi.mock('./toasts', () => ({ toastManager: { add } }));

import { saveChoice } from './save-choice';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('saveChoice', () => {
  it('stores the choice', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    saveChoice('career-aid.theme', 'dark');
    expect(setItem).toHaveBeenCalledWith('career-aid.theme', 'dark');
    expect(add).not.toHaveBeenCalled();
  });

  it('warns once per run, however often saving fails', () => {
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    });
    saveChoice('career-aid.theme', 'dark');
    saveChoice('career-aid.language', 'de');
    saveChoice('career-aid.theme', 'light');
    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'warning', timeout: 0, data: { message: 'choiceNotSaved' } }),
    );
  });
});
