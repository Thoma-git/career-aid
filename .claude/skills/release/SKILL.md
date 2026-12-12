---
name: release
description: "Cut a career-aid release: bump the app version, update CHANGELOG.md, push a `vX.Y.Z-rc.N` or `vX.Y.Z` tag after the owner's yes, watch the release workflow and verify the published assets. Use for the release-candidate and release items of a milestone gate (roadmap, \"Milestone gate\" 5 and 8), or whenever the owner asks to tag, release or publish a version."
---

# Release career-aid

Pushing a `v*` tag runs `.github/workflows/release.yml`: it builds the Linux AppImage, deb and rpm, writes `SHA256SUMS` and publishes a GitHub Release (`-rc.N` as a pre-release, otherwise a normal release). Decision 0025 has the reasons. A pushed tag is public and can't be taken back cleanly, so **never push a tag without the owner's yes for that tag**.

Versions: milestone M0 → `0.1.0`, M1 → `0.2.0` … M8 → `0.9.0`, M9 → `1.0.0` (roadmap overview). Fixes after a release are `0.N.1`, `0.N.2` … The version lives in `apps/desktop/package.json`; the workflow refuses a tag that doesn't match it.

## 1. Check the starting point

```bash
git checkout main && git pull --ff-only && git status --short
gh run list --branch main --limit 3          # the newest CI run on main must be green
git tag --list 'v*' --sort=-v:refname | head
gh pr list --state open
```

Stop and tell the owner if the tree isn't clean, CI on `main` isn't green, or a step PR is still open. For a candidate, the gate items before it (roadmap "Milestone gate" 1–4) must hold.

## 2. Choose the version

- **Release candidate:** `X.Y.Z-rc.N`, with N one higher than the newest existing `vX.Y.Z-rc.*` tag (1 if none).
- **Final release:** `X.Y.Z`, on the code of the demoed candidate. `git diff --stat vX.Y.Z-rc.N main` may show only `apps/desktop/package.json` and `CHANGELOG.md` after step 3; anything else needs a new candidate first.

## 3. Version commit, through a PR

On a branch `release/vX.Y.Z[-rc.N]`:

1. Set `"version"` in `apps/desktop/package.json`. Nothing else holds the app version.
2. `CHANGELOG.md` (Keep a Changelog):
   - Candidate: leave it as it is; candidates collect under `[Unreleased]`.
   - Final: rename `## [Unreleased]` to `## [X.Y.Z] - YYYY-MM-DD`, add an empty `## [Unreleased]` above it, and make sure the entries describe what a user notices. If `schemaVersion` changed, say "your data folder will be upgraded (a backup is made first)" (spec §16).
3. `pnpm typecheck && pnpm lint && pnpm test`, then commit as `chore(release): vX.Y.Z[-rc.N]`, push and open the PR with that title.
4. Ask the owner to merge it (squash), or merge after their yes. Then `git checkout main && git pull --ff-only`.

## 4. Tag, after the owner's yes

Create the annotated tag locally on the merged commit and show it:

```bash
git tag -a vX.Y.Z[-rc.N] -m "career-aid vX.Y.Z[-rc.N]"
git show --stat vX.Y.Z[-rc.N] | head -20
```

Then end your message with the question in a paragraph of its own, naming the tag and the commit, for example:

> Shall I push the tag v0.1.0-rc.1 (commit abc1234, "chore(release): v0.1.0-rc.1") to GitHub, which publishes the v0.1.0-rc.1 pre-release?

Only after a yes: `git push origin vX.Y.Z[-rc.N]`. If the owner says no, delete the local tag (`git tag -d`).

## 5. Watch the workflow

```bash
gh run list --workflow release.yml --limit 1
gh run watch <run-id> --exit-status
```

If it fails, read the log (`gh run view <run-id> --log-failed`), fix the cause through a normal PR, and cut the next candidate (`-rc.N+1`). Never move or re-push a tag that was published; if a final tag's build fails, ask the owner before deleting that tag and its draft release.

## 6. Verify the published release

Download into the session scratchpad (never into the repository) and check:

```bash
gh release view vX.Y.Z[-rc.N] --json isPrerelease,assets --jq '{isPrerelease, assets: [.assets[] | {name, size}]}'
gh release download vX.Y.Z[-rc.N] --dir "<scratchpad>/release"
cd "<scratchpad>/release" && sha256sum --check --strict SHA256SUMS
```

- Exactly four assets: `career-aid-X.Y.Z[-rc.N]-x86_64.AppImage`, `career-aid_X.Y.Z[-rc.N]_amd64.deb`, `career-aid-X.Y.Z[-rc.N].x86_64.rpm`, `SHA256SUMS`; `isPrerelease` is true for `-rc.N` only.
- deb: `dpkg-deb -I` shows the version; `dpkg-deb -c` lists `opt/career-aid/resources/apparmor-profile` and `opt/career-aid/resources/typst/{typst,LICENSE,NOTICE}`.
- rpm: `rpm -qip` shows the version (in the deb and the rpm an `-rc.N` appears as `X.Y.Z~rc.N`, which sorts before `X.Y.Z`); `rpm -qpl` lists `/opt/career-aid/resources/typst/typst`.
- AppImage: `./career-aid-…AppImage --appimage-extract` in the scratchpad; `squashfs-root/career-aid.desktop` has `Exec=AppRun %U` (no `--no-sandbox`); `node apps/desktop/scripts/check-fuses.ts <scratchpad>/release/squashfs-root/career-aid` passes; `squashfs-root/resources/typst/typst --version` prints the pinned version.
- Installer sizes in MB (10^6 bytes, one decimal), from the release itself:
  `gh release view vX.Y.Z[-rc.N] --json assets --jq '.assets[] | select(.name != "SHA256SUMS") | "\(.name) \(.size / 1e6 * 10 | round / 10) MB"'`

Report the release URL, the checks and the sizes to the owner. For a gate, the sizes and the release URL go into that milestone's demo note in `docs/milestones.md`.

## 7. Demo checklist (gate item 6)

After a candidate is verified, give the owner a checklist of at most 10 numbered steps, each "do X → you should see Y". Before writing it, read README → Install → Linux: the owner's laptop blocks unprivileged user namespaces, and the README's AppImage AppArmor profile only covers `~/Applications/career-aid-*.AppImage`. Started from anywhere else, the AppImage correctly refuses with its sandbox dialog.

Step 1 is always this download, which runs outside the repository and so names it:

```bash
mkdir -p ~/Applications && cd ~/Applications && gh release download vX.Y.Z-rc.N -R Thoma-git/career-aid -p '*.AppImage' -p SHA256SUMS && sha256sum --check --ignore-missing SHA256SUMS && chmod +x career-aid-X.Y.Z-rc.N-x86_64.AppImage
```

Dev-only pages (such as `/dev/kitchen-sink`) exist only under `pnpm dev`: open View → Toggle Developer Tools and run `location.hash = '#/dev/<page>'`; the release build answers the same hash with "This page doesn't exist". Look up shortcuts and screen names in `apps/desktop/src/renderer/src/lib/shortcuts.ts` and `locales/en.json` rather than guessing.
