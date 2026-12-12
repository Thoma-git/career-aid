import { describe, expect, it } from 'vitest';

import { inspectCommand } from './inspect-command.ts';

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
      'git -C .. commit -n -m x',
      'git -c x=y commit -n -m x',
      'git --no-pager commit -n -m x',
      'git commit "--no-verify" -m x',
      "git commit '-n' -m x",
      "git -c 'core.hooksPath=/dev/null' commit -m x",
      'git commit --no-veri -m x',
      'export LEFTHOOK=0; git commit -m x',
      'LEFTHOOK=false git commit -m x',
      'LEFTHOOK_EXCLUDE=privacy-guard git commit -m x',
      'cat <<EOF\nEOF\ngit commit -n -m x\nEOF',
    ]) {
      expect(inspectCommand(cmd).block).toMatch(/hooks/);
    }
  });

  it('blocks skipping the git hooks behind a shell wrapper or git config', () => {
    for (const cmd of [
      'bash -c "git commit --no-verify -m x"',
      "sh -c 'git commit -n -m x'",
      "zsh -lc 'cd .. && git commit -nm x'",
      'eval "git commit -n -m x"',
      'bash -c "LEFTHOOK=0 git commit -m x"',
      'g\\it commit -n -m x',
      'git comm\\it -n -m x',
      '"git" commit -n -m x',
      "git 'commit' -n -m x",
      'git -c alias.ci="commit --no-verify" ci -m x',
      'git -c alias.ci=commit ci -n -m x',
      'git config alias.ci "commit -n"',
      'git config --global alias.ci "commit --no-verify"',
      'GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x',
      "GIT_CONFIG_PARAMETERS=\"'core.hooksPath'='/dev/null'\" git commit -m x",
      'export GIT_CONFIG_COUNT=1',
      'git config set alias.ci "commit -n"',
      'git config set core.hooksPath /dev/null',
      'git config --add core.hooksPath /dev/null',
      'git --config-env=core.hooksPath=HP commit -m x',
      'GIT_CONFIG_GLOBAL=/tmp/x git commit -m x',
      'GIT_CONFIG_SYSTEM=/tmp/x git commit -m x',
      'GIT_CONFIG=/tmp/x git commit -m x',
      'bash -c -- "git commit -n -m x"',
      "bash <<'EOF'\ngit commit -n -m x\nEOF",
      'sh -s <<EOF\ngit commit --no-verify -m x\nEOF',
      'echo "git commit -n -m x" | bash',
    ]) {
      expect(inspectCommand(cmd).block, cmd).toMatch(/hooks/);
    }
  });

  it('checks a commit inside a shell wrapper', () => {
    expect(inspectCommand('bash -c "git commit -m x"')).toEqual({ mode: '--staged' });
    expect(inspectCommand("sh -c 'git commit -am x'")).toEqual({ mode: '--worktree' });
  });

  it('ignores hook flags mentioned outside git commands', () => {
    for (const cmd of [
      "cat > docs/a.md <<'EOF'\nNever use --no-verify or core.hooksPath.\nEOF\nwc -l docs/a.md",
      'grep -n "no-verify" docs/a.md',
      'grep -rn core.hooksPath docs',
      'git config --get core.hooksPath',
      'git config core.hooksPath',
      'git grep core.hooksPath',
    ]) {
      expect(inspectCommand(cmd)).toEqual({});
    }
  });

  it('sees a commit behind git global options', () => {
    expect(inspectCommand('git -C .. commit -am x')).toEqual({ mode: '--worktree' });
    expect(inspectCommand('git --no-pager -c a=b commit -m x')).toEqual({ mode: '--staged' });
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
