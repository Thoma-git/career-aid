import { describe, expect, it, vi } from 'vitest';

const add = vi.hoisted(() => vi.fn());
vi.mock('./toasts', () => ({ toastManager: { add } }));

import { warnChoiceNotSaved } from './save-warning';

describe('warnChoiceNotSaved', () => {
  it('shows one warning per run, however often saving fails', () => {
    warnChoiceNotSaved();
    warnChoiceNotSaved();
    warnChoiceNotSaved();
    expect(add).toHaveBeenCalledOnce();
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'warning', timeout: 0, data: { message: 'choiceNotSaved' } }),
    );
  });
});
