# Corruption fixtures

One data folder per case of spec §4 "Validation on open", all of them Jane Doe's (fictional). The test
[`apps/desktop/src/main/platform/corruption-fixtures.test.ts`](../../../apps/desktop/src/main/platform/corruption-fixtures.test.ts)
opens a temporary copy of each through `NodePlatform` and checks the outcome below. It also checks that no
file was deleted or overwritten (each is in place or in `.quarantine/`, byte for byte) and that the folders
here are unchanged afterwards. Never open a fixture in place.

| Folder | What is wrong | Expected outcome |
| --- | --- | --- |
| `missing-manifest` | No `career-aid.json`; the layout is there | `manifest-missing`: offer to recreate it; nothing written, no lock |
| `invalid-yaml` | `profile/criteria.yaml` is not valid YAML | Opens; the file goes to `.quarantine/<timestamp>/` with `reason.json` (`parse`) |
| `wrong-field-type` | The job's `niceToHave` is text, not a list | Opens; the job is quarantined (`schema`), the issue names the field, it is not indexed |
| `newer-schema-version` | `schemaVersion: 99` | `newer`: read-only, "update the app"; nothing written, no lock |
| `older-schema-version` | `schemaVersion: 1`, opened as if the app were at 2 | Backup in `.backups/`, then migrated to 2 |
| `missing-directory` | `jobs/` is missing | Opens; `jobs/` recreated empty |
| `dangling-reference` | An application whose job is missing | Opens; `missing-job` with a `restore-file` fix; nothing moved |
| `tampered-snapshot` | A sent letter changed after its hash was recorded | Opens; `snapshot-file-changed` with a `restore-file` fix; the file stays |
| `stale-lock` | `.lock` of a process that no longer runs on this host | The lock is cleared (`dead-process`, holder reported) and taken |
| `sync-conflict-copy` | `job (conflicted copy).yaml` beside `job.yaml` | Opens; the copy is listed with its original; both stay |

Notes:

- Every layout folder holds a `.gitkeep`, so git keeps it; only `missing-directory` lacks one folder.
- The data format is still version 1, so the older-version case uses a test migration that changes only
  the manifest. When a real migration ships, point the test at it.
- The stale lock names the host `jane-laptop` and pid 999999; the test makes the platform report that host
  and that pid as gone, so the case holds on any machine.
