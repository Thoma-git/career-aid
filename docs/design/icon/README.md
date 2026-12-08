# App icon (D.9)

![The icon from 16 to 256 px on light and dark backgrounds](preview.png)

A lowercase **ca** monogram in white on the accent tile. It is the same mark the app shows in the sidebar next to "career-aid" (D.7 mock-ups, `.mark` in `mockups/mockup.css`), so the window, the launcher and the app all show one sign.

| Part | Value | Source |
| --- | --- | --- |
| Tile | `#4F5BD5`, 896 px on a 1024 px canvas (64 px transparent edge) | `ui.primary` (light), [direction.md](../direction.md) |
| Corner radius | 207 px (6/26 of the tile) | Sidebar mark: 26 px tile, `radius-sm` 6 px |
| Monogram | Inter Bold, white, 62 % of the tile width, ink box centred | `ui.primary-foreground`; Inter is bundled under the OFL ([fonts/OFL.txt](../templates/fonts/OFL.txt)) |

The tile keeps the light-mode accent in both themes: an app icon sits on desktops and docks we don't control, and the indigo tile reads on light and dark backgrounds alike (see the preview). The dark-mode accent `#8B93F0` is for text and controls inside the app only.

## Files

| File | For |
| --- | --- |
| `icon.svg` | Master. The letters are outlined paths, so it renders the same without Inter installed. Use it for the sidebar mark from M0.8 on. |
| `build/icons/NxN.png` | Linux: 16, 24, 32, 48, 64, 128, 256, 512, 1024 px. electron-builder reads the size from the file name. |
| `build/icon.png` | 1024 px; the fallback electron-builder uses when a platform file is missing, and the README image. |
| `build/icon.ico` | Windows: 16, 24, 32, 48, 64, 128, 256 px. |
| `build/icon.icns` | macOS: 16–1024 px. Pillow writes the retina entries; macOS scales the rest. |
| `build.py` | Writes all of the above. |
| `preview.png` | The contact sheet above (made by hand for review, not by `build.py`). |

M0.11 copies `build/` to `apps/desktop/build/`. electron-builder then finds `icon.icns`, `icon.ico` and `icons/` there without extra configuration (its `directories.buildResources` default).

## Rebuild

```bash
python3 docs/design/icon/build.py
```

Needs Python 3 with `fontTools` and `Pillow`, and the Typst CLI (decision 0006), which draws the SVG at each size: a 1-inch page compiled at N ppi gives N × N px. Two runs give byte-identical files.

Change the colours, margin or monogram width in the constants at the top of `build.py`, never in `icon.svg` by hand: the script overwrites it.
