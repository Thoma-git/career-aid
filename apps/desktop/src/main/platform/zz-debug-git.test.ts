// TEMPORARY: diagnose git on Windows CI. Removed before merge.
import { execFile } from 'node:child_process';
import { devNull } from 'node:os';
import { dirname } from 'node:path';

import { it } from 'vitest';

function run(env: Record<string, string> | undefined, cwd?: string) {
  return new Promise<string>((resolve) => {
    execFile(
      'git',
      ['--version'],
      { env, cwd, encoding: 'utf8', windowsHide: true },
      (error, stdout, stderr) => {
        resolve(
          JSON.stringify({
            code: error?.code,
            msg: error?.message.slice(0, 200),
            stdout,
            stderr: stderr.slice(0, 300),
          }),
        );
      },
    );
  });
}

it('debug git env on this OS', async () => {
  const pick = (keys: string[]) =>
    Object.fromEntries(
      keys.flatMap((k) => {
        const v = process.env[k];
        return v === undefined ? [] : [[k, v]];
      }),
    ) as Record<string, string>;
  const base = pick(['PATH', 'Path', 'SystemRoot', 'SYSTEMROOT', 'TEMP', 'TMP', 'TMPDIR']);
  const variants: Record<string, Record<string, string> | undefined> = {
    inherit: undefined,
    base,
    pathOnlyUpper: pick(['PATH', 'SystemRoot']),
    baseNullHome: { ...base, HOME: devNull, USERPROFILE: devNull, XDG_CONFIG_HOME: devNull },
    baseNullHomeOnly: { ...base, HOME: devNull },
    baseNullProfileOnly: { ...base, USERPROFILE: devNull },
  };
  for (const [name, env] of Object.entries(variants)) {
    console.log(
      `DEBUGGIT ${name} keys=${env ? Object.keys(env).join(',') : '-'} =>`,
      await run(env, dirname(process.execPath)),
    );
  }
});
