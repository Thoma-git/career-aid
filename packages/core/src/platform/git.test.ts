import { describe, expect, it } from 'vitest';

import { isCommitId, isOwnGitConfig, isSupportedGit, parseGitVersion } from './git';

describe('git helpers', () => {
  it('reads the version git prints, on every OS', () => {
    expect(parseGitVersion('git version 2.53.0\n')).toEqual([2, 53, 0]);
    expect(parseGitVersion('git version 2.45.1.windows.1')).toEqual([2, 45, 1]);
    expect(parseGitVersion('git version 2.39.5 (Apple Git-154)')).toEqual([2, 39, 5]);
    expect(parseGitVersion('git version 3.0')).toEqual([3, 0, 0]);
    expect(parseGitVersion('hub version 2.14')).toBeNull();
  });

  it('needs git 2.24 or later', () => {
    expect(isSupportedGit([2, 24, 0])).toBe(true);
    expect(isSupportedGit([3, 0, 0])).toBe(true);
    expect(isSupportedGit([2, 23, 4])).toBe(false);
    expect(isSupportedGit([1, 99, 0])).toBe(false);
  });

  it('takes full lowercase commit ids only', () => {
    expect(isCommitId('a'.repeat(40))).toBe(true);
    expect(isCommitId('b'.repeat(64))).toBe(true);
    for (const id of ['A'.repeat(40), 'a'.repeat(39), 'HEAD', '--all', `${'a'.repeat(40)}\n`]) {
      expect(isCommitId(id)).toBe(false);
    }
  });

  it('accepts the config git init writes on Linux, macOS and Windows', () => {
    const linux =
      '[core]\n\trepositoryformatversion = 0\n\tfilemode = true\n\tbare = false\n\tlogallrefupdates = true\n';
    const mac = `${linux}\tignorecase = true\n\tprecomposeunicode = true\n`;
    const windows =
      '[core]\r\n\trepositoryformatversion = 1\r\n\tfilemode = false\r\n\tbare = false\r\n\tlogallrefupdates = true\r\n\tsymlinks = false\r\n\tignorecase = true\r\n[extensions]\r\n\tobjectformat = sha256\r\n';
    for (const text of [linux, mac, windows, '']) expect(isOwnGitConfig(text)).toBe(true);
  });

  it('refuses any config that could run a program or point elsewhere', () => {
    const base = '[core]\n\tbare = false\n';
    for (const extra of [
      '\tfsmonitor = touch-x\n',
      '\thooksPath = hooks\n',
      '\tbare\n',
      '[filter "x"]\n\tclean = rm\n',
      '[remote "origin"]\n\turl = x\n',
      '[include]\n\tpath = other\n',
      '[core]\n\tpager = less\n',
      '\tbare = "false"\n',
      '\tfilemode = true # comment\n',
      '\tfilemode = \\\n\ttrue\n',
      '[extensions]\n\tworktreeConfig = true\n',
      '[core.x]\n\tbare = false\n',
    ]) {
      expect(isOwnGitConfig(base + extra), extra).toBe(false);
    }
    expect(isOwnGitConfig('bare = false\n')).toBe(false);
  });
});
