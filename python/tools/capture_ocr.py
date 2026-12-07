"""Records the OCR engine's output for each test screenshot.

Parser tests read these recordings, so they run in milliseconds and do not
need the OCR engine or the screenshots. Re-run after changing the engine:

    python -m tools.capture_ocr
"""

from __future__ import annotations

import json
from pathlib import Path

from preprocessing.images import load_image
from recognition.engine import OcrEngine

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures"
IMAGE_SUFFIXES = {".png", ".jpg", ".jpeg", ".webp"}


def main() -> None:
    engine = OcrEngine()
    for image_path in sorted((FIXTURES / "screenshots").iterdir()):
        if image_path.suffix.lower() not in IMAGE_SUFFIXES:
            continue
        image = load_image(image_path)
        boxes = engine.read(image)
        out = FIXTURES / "ocr" / f"{image_path.stem}.json"
        payload = {"image": image_path.name, "width": image.shape[1], "height": image.shape[0],
                   "boxes": [b.to_json() for b in boxes]}
        out.write_text(json.dumps(payload, indent=1) + "\n")
        print(f"{image_path.name}: {len(boxes)} text boxes -> {out.relative_to(FIXTURES.parent)}")


if __name__ == "__main__":
    main()
