// Shared by the privacy-guard tests, which run git and the guard in temporary repositories.

/**
 * The parent's environment without GIT_* variables, so a git hook's index or directory can't leak
 * into the temporary repositories (works on every OS, unlike a hand-built PATH).
 */
export const gitEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.toUpperCase().startsWith('GIT_')),
);

/** A key-shaped string, built at run time so this file passes the guard (decision 0017). */
export const fakeKey = ['sk', 'ant', 'api03'].join('-') + '-' + 'A1b2C3d4E5'.repeat(4);
