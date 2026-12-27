import { describe, expect, it } from 'vitest';

import { commitMessage, describeChange, describePath, stamp } from './messages';

const JOB = 'jobs/01M8R9W90068460E9K0C5E11NM/job.yaml';
const VARIANT = 'cv/variants/01M8R9W90068460E9K0C5E11NN/variant.yaml';

describe('commit messages', () => {
  it('names a file by its kind, or by its path when it has none', () => {
    expect(describePath(VARIANT)).toBe('CV variant');
    expect(describePath('profile/profile.yaml')).toBe('master profile');
    expect(describePath('profile/writing-style.md')).toBe('writing style');
    expect(describePath('career-aid.json')).toBe('folder settings');
    expect(describePath('jobs/01M8R9W90068460E9K0C5E11NM/posting/text.md')).toBe(
      'jobs/01M8R9W90068460E9K0C5E11NM/posting/text.md',
    );
  });

  it('describes one save with its title', () => {
    expect(describeChange({ path: VARIANT, action: 'updated', title: 'AI Engineer DE' })).toBe(
      "Updated CV variant 'AI Engineer DE'",
    );
    expect(describeChange({ path: JOB, action: 'created' })).toBe('Created job');
  });

  it('keeps a title to one short line', () => {
    const title = `  Data\nEngineer\t${'x'.repeat(100)}  `;
    const line = describeChange({ path: JOB, action: 'created', title });
    expect(line).not.toMatch(/[\n\t]/);
    expect(line.startsWith("Created job 'Data Engineer x")).toBe(true);
    expect(line.length).toBeLessThanOrEqual('Created job '.length + 62);
    expect(line.endsWith("…'")).toBe(true);
  });

  it('gives one save its own subject', () => {
    expect(
      commitMessage([{ path: VARIANT, action: 'updated', title: 'AI Engineer DE' }], [VARIANT]),
    ).toBe("Updated CV variant 'AI Engineer DE'");
  });

  it('sums up a batch, one body line per item, the same path once', () => {
    const message = commitMessage(
      [
        { path: JOB, action: 'created', title: 'Data Engineer' },
        { path: VARIANT, action: 'updated', title: 'Old' },
        { path: VARIANT, action: 'updated', title: 'AI Engineer DE' },
      ],
      [JOB, VARIANT],
    );
    expect(message).toBe(
      "Saved 2 items\n\n- Created job 'Data Engineer'\n- Updated CV variant 'AI Engineer DE'\n",
    );
  });

  it('calls a path created once and updated later created', () => {
    expect(
      commitMessage(
        [
          { path: JOB, action: 'created', title: 'A' },
          { path: JOB, action: 'updated', title: 'B' },
        ],
        [JOB],
      ),
    ).toBe("Created job 'B'");
  });

  it('uses the same verb for a batch of one kind of change', () => {
    expect(
      commitMessage(
        [
          { path: JOB, action: 'updated' },
          { path: VARIANT, action: 'updated' },
        ],
        [JOB, VARIANT],
      )?.split('\n')[0],
    ).toBe('Updated 2 items');
  });

  it('lists changes the app did not note as made outside it', () => {
    expect(commitMessage([], ['notes.md', JOB])).toBe(
      `Changes made outside the app\n\n- notes.md\n- ${JOB}\n`,
    );
    expect(commitMessage([{ path: JOB, action: 'updated' }], [JOB, 'notes.md'])).toBe(
      'Updated job\n\nAlso changed outside the app:\n- notes.md\n',
    );
  });

  it('leaves out saves that changed nothing, and has no message when nothing changed', () => {
    expect(commitMessage([{ path: JOB, action: 'updated' }], [])).toBeNull();
    expect(
      commitMessage(
        [
          { path: JOB, action: 'updated' },
          { path: VARIANT, action: 'updated' },
        ],
        [VARIANT],
      ),
    ).toBe('Updated CV variant');
  });

  it('can put its own subject over the changes', () => {
    expect(commitMessage([{ path: JOB, action: 'updated' }], [JOB], 'Saved before migration')).toBe(
      'Saved before migration\n\n- Updated job\n',
    );
  });

  it('stamps a date in UTC to the minute', () => {
    expect(stamp(new Date('2026-12-15T09:05:59.900Z'))).toBe('2026-12-15 09:05 UTC');
  });
});
