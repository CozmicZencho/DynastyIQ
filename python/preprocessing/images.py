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
    return decode_image(data.tobytes(), str(path))


def decode_image(data: bytes, name: str) -> np.ndarray:
    """Decodes a PNG, JPEG, or WebP screenshot held in memory as a BGR image."""
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR) if data else None
    if image is None:
        raise ImageError(f"could not read image: {name}")
    return image


def upscale(image: np.ndarray, factor: float) -> np.ndarray:
    return cv2.resize(image, None, fx=factor, fy=factor, interpolation=cv2.INTER_CUBIC)
