# Third-Party Components & Licenses

DarkroomPro itself is licensed under CC BY-NC-SA 4.0 (see `LICENSE`). The
following third-party components are used at runtime or bundled with the app.

## Fonts

### Inter
- Copyright © 2016 The Inter Project Authors (<https://github.com/rsms/inter>)
- License: SIL Open Font License 1.1
- License text: `public/fonts/LICENSE.txt` (bundled as
  `resources/licenses/fonts-LICENSE.txt`)
- The `(c)` notice inside that upstream license file is left unmodified.

## Libraries

### jsPDF
- License: MIT — <https://github.com/parallax/jsPDF/blob/master/LICENSE>
- Used for PDF export in the web build.

### Tauri
- Tauri, `@tauri-apps/api`, `@tauri-apps/cli` and `tauri-plugin-shell`
- License: Apache-2.0 OR MIT — <https://github.com/tauri-apps/tauri>
- The desktop app uses Tauri as its application shell.

### Rust / JavaScript dependencies
All Rust crates and npm packages are pinned in `src-tauri/Cargo.lock` and
`package-lock.json`. Their licenses are listed in their respective package
metadata.

No AI models, inference engines, or sidecar binaries are bundled with
DarkroomPro.

## Bundled license files

The Windows installer places these documents under
`<install dir>\resources\licenses\`:

`LICENSE`, `NOTICE`, `COMMERCIAL.md`, `CLA.md`, `THIRD_PARTY_LICENSES.md`,
and `fonts-LICENSE.txt`.
