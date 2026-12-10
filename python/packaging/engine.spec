# PyInstaller build of the recognition engine: `main.py` plus Python, RapidOCR,
# ONNX Runtime, OpenCV, and the OCR models, frozen into one folder that the
# desktop installer ships. See packaging/README.md.
#
# Build from python/ with the virtual environment's interpreter:
#     python -m PyInstaller packaging/engine.spec --noconfirm
# Output: python/dist/dynastyiq-engine/ (git-ignored).

from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files

ROOT = Path(SPECPATH).parent  # noqa: F821 (SPECPATH is set by PyInstaller)

# RapidOCR reads config.yaml and default_models.yaml at start-up, and downloads
# a model it can't find. The models must be inside the bundle so the engine
# never touches the network.
datas = collect_data_files("rapidocr", includes=["*.yaml", "models/*.onnx"])

# RapidOCR can run on several inference back ends; DynastyIQ uses ONNX Runtime
# only. Leaving the others out keeps the bundle small, as does dropping modules
# the engine never uses.
excludes = [
    "rapidocr.inference_engine.mnn",
    "rapidocr.inference_engine.openvino",
    "rapidocr.inference_engine.paddle",
    "rapidocr.inference_engine.pytorch",
    "rapidocr.inference_engine.tensorrt",
    "torch",
    "paddle",
    "openvino",
    "tkinter",
    "pytest",
    "IPython",
    "matplotlib",
]

a = Analysis(  # noqa: F821
    [str(ROOT / "main.py")],
    pathex=[str(ROOT)],
    datas=datas,
    excludes=excludes,
    noarchive=False,
)
pyz = PYZ(a.pure)  # noqa: F821

exe = EXE(  # noqa: F821
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="dynastyiq-engine",
    console=True,  # the app reads its JSON from stdout; the app hides the window on Windows
    upx=False,  # UPX-packed files start slower and trip antivirus scanners
)

coll = COLLECT(  # noqa: F821
    exe,
    a.binaries,
    a.datas,
    name="dynastyiq-engine",
    upx=False,
)
