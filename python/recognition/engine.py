"""OCR engine wrapper.

The rest of the recognition code only sees `TextBox` lists, so the OCR
runtime can be swapped (for example, for full PaddleOCR) by changing this
module alone.
"""

from __future__ import annotations

import logging

import numpy as np

from preprocessing.images import upscale
from recognition.boxes import TextBox, median_height

log = logging.getLogger(__name__)

# Text shorter than this (in pixels) is often missed by the text detector,
# especially single digits. Small screenshots are enlarged and read again.
MIN_TEXT_HEIGHT = 22.0
MAX_UPSCALE = 3.0


class OcrEngine:
    def __init__(self) -> None:
        from rapidocr import RapidOCR  # imported lazily: loading the models takes a moment

        # Screenshots are always upright, so the text-rotation step is turned off:
        # it only adds chances to flip small labels ("COMP%" read upside down).
        self._ocr = RapidOCR(params={"Global.log_level": "warning", "Global.use_cls": False})

    def read(self, image: np.ndarray) -> list[TextBox]:
        """Reads all text in an image. Coordinates are in the original image's pixels."""
        boxes = self._read_once(image)
        height = median_height(boxes)
        if boxes and height < MIN_TEXT_HEIGHT:
            factor = min(MAX_UPSCALE, MIN_TEXT_HEIGHT * 1.6 / height)
            log.info("text is %.0f px tall; reading again at %.1fx", height, factor)
            boxes = [b.scaled(1 / factor) for b in self._read_once(upscale(image, factor))]
        return boxes

    def _read_once(self, image: np.ndarray) -> list[TextBox]:
        result = self._ocr(image)
        if result.boxes is None:
            return []
        boxes = []
        for polygon, text, score in zip(result.boxes, result.txts, result.scores):
            xs = [float(p[0]) for p in polygon]
            ys = [float(p[1]) for p in polygon]
            boxes.append(TextBox(min(xs), min(ys), max(xs), max(ys), str(text).strip(), float(score)))
        return [b for b in boxes if b.text]
