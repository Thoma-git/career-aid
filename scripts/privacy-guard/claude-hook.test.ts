import { describe, expect, it } from 'vitest';

import { inspectCommand } from './claude-hook.ts';

describe('inspectCommand', () => {
  it('lets commands that do not commit through', () => {
    for (const cmd of [
      'git status',
      'ls -n',
      'pnpm test',
      'git log --oneline -n 5',
      'echo commit',
    ]) {
      expect(inspectCommand(cmd)).toEqual({});
    }
  });

  it('runs the staged check before a plain commit', () => {
    expect(inspectCommand('git commit -m "feat: x"')).toEqual({ mode: '--staged' });
    expect(inspectCommand('git add . && git commit -qm "feat: x"')).toEqual({ mode: '--staged' });
  });

  it('checks the working copy too when the commit stages tracked files', () => {
    for (const cmd of [
      'git commit -a -m "x"',
      'git commit -am "x"',
      'git commit --all -m x',
      'git commit -qam x',
    ]) {
      expect(inspectCommand(cmd)).toEqual({ mode: '--worktree' });
    }
  });

  it('blocks every way of skipping the git hooks', () => {
    for (const cmd of [
      'git commit --no-verify -m "x"',
      'git commit -n -m "x"',
      'git commit -nm "x"',
      'git push --no-verify',
      'LEFTHOOK=0 git commit -m x',
      'git -c core.hooksPath=/dev/null commit -m x',
      'git config core.hooksPath .nohooks',
    ]) {
      expect(inspectCommand(cmd).block).toMatch(/hooks/);
    }
  });

  it('ignores hook flags mentioned outside git commands', () => {
    for (const cmd of [
      "cat > docs/a.md <<'EOF'\nNever use --no-verify or core.hooksPath.\nEOF\nwc -l docs/a.md",
      'grep -n "no-verify" docs/a.md',
      'grep -rn core.hooksPath docs',
    ]) {
      expect(inspectCommand(cmd)).toEqual({});
    }
  });

  it('still sees a commit after a heredoc', () => {
    expect(inspectCommand("cat > a.md <<'EOF'\ntext\nEOF\ngit commit -am x")).toEqual({
      mode: '--worktree',
    });
  });

  it('reads flags only, not the commit message text', () => {
    expect(inspectCommand('git commit -m "docs: explain -n and -a flags"')).toEqual({
      mode: '--staged',
    });
    expect(inspectCommand(`git commit -m "$(cat <<'EOF'\nfix: handle -a\nEOF\n)"`)).toEqual({
      mode: '--staged',
    });
  });
});
