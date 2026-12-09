# Spike S3 — Keychain (M0.14)

Throwaway. Its own pnpm root (not a workspace package), outside the app's build, lint, knip and
coverage. One script, `probe.mjs`, runs the same checks against whatever keychain the machine has,
through `@napi-rs/keyring` 2.1.2 with the Linux store pinned to the Secret Service. Every value is a
dummy, under the service `career-aid-spike-s3`, and is deleted again at the end.

```sh
pnpm install
node probe.mjs <label>                        # all checks under Node
pnpm probe:electron <label>                   # the same inside Electron 45's main process
S3_ONLY=probe node probe.mjs <label>          # only the startup-probe candidates
S3_ONLY=seed node probe.mjs <label>           # write the entry `existing` (before locking a keyring)
S3_ONLY=probe S3_EXISTING=existing node probe.mjs <label>   # … and read it while locked
S3_ONLY=cleanup node probe.mjs <label>        # delete what seed and probe left behind
S3_ONLY=unpinned node probe.mjs <label>       # an entry without the pin: the silent fallback
```

Linux desktops without a display run in Docker (`docker/Dockerfile`, official `node:24-bookworm-slim`
plus Debian's `dbus` and, with `--build-arg KEYRING=gnome-keyring`, `gnome-keyring`):

```sh
docker build -t s3-nokeyring docker
docker build -t s3-gnomekeyring --build-arg KEYRING=gnome-keyring docker
docker run --rm -v "$PWD:/spike" s3-nokeyring dbus-run-session -- node probe.mjs no-secret-service
docker run --rm -v "$PWD:/spike" s3-gnomekeyring dbus-run-session -- sh -c \
  'echo -n dummy-pw | gnome-keyring-daemon --unlock --components=secrets; node probe.mjs gnome-keyring-unlocked'
```

macOS and Windows run on CI runners (`.github/workflows/spike-s3.yml`, results as an artifact).
Each run saves `results/<label>-<runtime>-<mode>.json` (ignored). Results are recorded in
[`docs/milestones.md`](../../docs/milestones.md) (S3).
