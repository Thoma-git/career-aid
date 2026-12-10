# Spike S4 — OS integration (M0.15)

Throwaway. A tiny Electron app, packaged like the real one (AppImage with the static runtime, deb,
rpm), that tries the tray, close to tray, start at login minimised, OS notifications and the opt-in
update check. It has no dependencies of its own: it borrows Electron and electron-builder from
`apps/desktop`. It is outside the app's build, lint, knip and coverage.

```sh
pnpm start [--label=<name>] [--hidden] [--auto=update,quit]   # dev run
pnpm dist                                                    # release/: AppImage, deb, rpm (rpm needs `apt install rpm`)
```

- **Window:** buttons for a notification, the update check, a tray-host check and quit; checkboxes
  for close to tray and start at login. `--auto=<actions>` runs actions without clicks.
- **Log:** every event is appended to `~/.config/career-aid-spike-s4/results-<label>.jsonl` and
  shown in the window.
- **Tray host:** asks the session bus (`busctl`) whether `org.kde.StatusNotifierWatcher` exists
  and has a registered host, every 5 s.
- **Close:** hides to the tray when there is a host, minimises when there isn't.
- **Autostart:** writes `~/.config/autostart/career-aid-spike-s4.desktop`, with `$APPIMAGE` as the
  command when it runs as an AppImage.
- **Update check:** `releases/latest` of this repository and of `electron/electron`, plus a refused
  connection and a timeout.

The Fedora 45 KDE VM is the one from S3 (QEMU, see `spikes/s3/README.md`). `serve.py` hands it the
packages and takes its logs back, on the host's loopback only (`10.0.2.2` inside the VM):

```sh
python3 -I serve.py <folder-with-packages> 8044
# in the VM
curl --remote-name http://10.0.2.2:8044/<file>
curl --upload-file results.jsonl http://10.0.2.2:8044/   # lands in results/ (ignored)
```

Results are recorded in [`docs/milestones.md`](../../docs/milestones.md) (S4).
