# Bundling the recognition engine

The installer ships the engine as a frozen program, so DynastyIQ reads
screenshots on a computer with no Python installed and no internet.
[PyInstaller](https://pyinstaller.org/) freezes `main.py` together with
Python, RapidOCR, ONNX Runtime, OpenCV, and the OCR models into one folder,
and Tauri copies that folder into the app's resources.

## Build

From the repository root, with the virtual environment activated:

```bash
pip install -r python/requirements-build.txt
npm run build:engine       # python/dist/dynastyiq-engine/
npm run build:installer    # the engine, then the installer with the engine inside
```

`build:installer` writes `THIRD_PARTY_NOTICES.txt` (`npm run notices`, using
the same Python that built the engine), then runs
`tauri build --config src-tauri/tauri.engine.conf.json`. That extra config
file adds the engine folder, `LICENSE`, and the notices to `bundle.resources`. It is
kept out of `tauri.conf.json` on purpose: Tauri checks that every resource
exists whenever the app is compiled, so listing the engine there would break
`npm run tauri dev` and `cargo test` until the engine was built.

Check a build by hand:

```bash
python/dist/dynastyiq-engine/dynastyiq-engine selftest
# {"schema_version": 4, "engine_version": "0.1.0", "frozen": true, "ok": true, ...}
```

`selftest` draws a line of text and reads it back. It proves that Python,
the native libraries, and the models all loaded. The app runs it for
`get_recognition_status`.

## How the app finds the engine

`src-tauri/src/recognition.rs` looks in this order:

1. `DYNASTYIQ_ENGINE`, the path of an engine executable. Use it to try a
   frozen build under `npm run tauri dev`.
2. `<resources>/engine/dynastyiq-engine(.exe)`, the installed app.
3. Debug builds only: `python/.venv`'s Python running `python/main.py`.

The engine runs once per request, prints one JSON document, and exits. On
Windows it starts with `CREATE_NO_WINDOW`, so no console window flashes.

## Findings from the v0.5.0 prototype (December 2026)

Measured on Linux x86-64, Python 3.13, PyInstaller 6.22, RapidOCR 3.10.1.

| | Result |
| --- | --- |
| Engine folder | 347 MB (OpenCV and its libraries are 172 MB of it) |
| Engine folder, xz-compressed | 106 MB, a rough guide to the installer's added size |
| `.deb` package with the engine | 192 MB |
| Self-test run time | about 2.3 s, nearly all of it loading the OCR models |
| No network (`unshare -n`) | Self-test passes: the models are inside the bundle |
| Engine folder moved elsewhere | Still runs: no absolute paths are baked in |

Choices, and why:

- **One folder, not one file.** A one-file build unpacks itself to a temp
  folder on every run. It took 3.9 s per self-test against 2.3 s for the
  folder, and the unpacking is slower again under Windows antivirus
  scanning. A folder can't be a Tauri `externalBin` (that takes a single
  file per platform), so it ships as a resource instead.
- **Models inside the bundle.** RapidOCR downloads a model it can't find.
  The spec collects `rapidocr/models/*.onnx` and its YAML files, so this
  never happens.
- **Unused back ends left out.** RapidOCR's Paddle, PyTorch, OpenVINO,
  TensorRT, and MNN modules are excluded. Pillow, Shapely, and pyclipper
  stay: RapidOCR imports them.
- **No UPX.** Compressed executables start slower and trip antivirus
  scanners.

Things to know:

- **Symlinks are copied as files on Linux and macOS.** PyInstaller links
  some shared libraries; Tauri's resource copy follows the links, so the
  `.deb` holds 483 MB of engine instead of 347 MB. Windows builds have no
  links, so the NSIS installer is not affected. Revisit this only if Linux
  or macOS builds ship.
- **The engine is built per platform.** PyInstaller doesn't cross-compile,
  so the Windows engine must be built on Windows.
  `.github/workflows/windows-installer.yml` builds it, builds the NSIS
  installer, installs it silently, and runs the installed engine's
  self-test with no Python on the PATH. Its summary reports the Windows
  sizes. First run (windows-latest, December 2026): engine folder 271 MB,
  NSIS installer 93 MB, self-test 1.6 s, and the installed engine passed
  with no Python on the PATH.
- **Two seconds per request.** Each run loads the models again. That is fine
  for one import of five screenshots (they go in one call), but if imports
  become frequent, a long-running mode that reads requests from stdin would
  pay this once.

## In the app

- The Settings page shows whether the engine was found and passed its
  self-test (`get_recognition_status`).
- `read_screenshots` (game page) and `read_schedule_screenshots` (schedule
  editor) send screenshots to the engine and fill the normal forms for
  review (v0.5.1 onward).
- A missing or broken engine never stops the app from starting: Settings
  reports it, and reading a screenshot shows the engine's error.
