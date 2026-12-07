"""Image loading and preparation."""

from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np


class ImageError(ValueError):
    pass


def load_image(path: str | Path) -> np.ndarray:
    """Loads a PNG, JPEG, or WebP screenshot as a BGR image."""
    data = np.fromfile(str(path), dtype=np.uint8)  # works with non-ASCII Windows paths
    image = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if image is None:
        raise ImageError(f"could not read image: {path}")
    return image


def upscale(image: np.ndarray, factor: float) -> np.ndarray:
    return cv2.resize(image, None, fx=factor, fy=factor, interpolation=cv2.INTER_CUBIC)
