"""Measurements of small icons that OCR can't read, such as the roster's dev trait icon.

An icon is measured inside a rectangle of the screenshot: the pixels that stand out from
the cell's background (its median colour) make up the icon. The measurements are ratios,
so they don't depend on the screenshot's size, and they work on the highlighted row too,
where the background is light instead of dark.
"""

from __future__ import annotations

import numpy as np

# How far (0-255, any channel) a pixel must be from the background to count as the icon.
STANDS_OUT = 60


def measure_icon(image: np.ndarray, rect: tuple[float, float, float, float]) -> dict | None:
    """Measures the icon inside `rect` (x0, y0, x1, y1) of a BGR image.

    Returns `aspect` (width over height of the icon), `orange` (the share of its pixels
    that are orange or red), `gold` (the share that are gold or yellow) and `colour` (the
    share that are any other strong colour), or None when nothing stands out.
    """
    height, width = image.shape[:2]
    x0, y0, x1, y1 = (int(round(v)) for v in rect)
    x0, x1 = max(0, x0), min(width, x1)
    y0, y1 = max(0, y0), min(height, y1)
    if x1 - x0 < 4 or y1 - y0 < 4:
        return None
    cell = image[y0:y1, x0:x1].astype(np.int16)
    background = np.median(cell.reshape(-1, 3), axis=0)
    icon = np.abs(cell - background).max(axis=2) > STANDS_OUT
    ys, xs = np.nonzero(icon)
    if len(xs) < 10:
        return None
    blue, green, red = cell[..., 0], cell[..., 1], cell[..., 2]
    warm = icon & (red - blue > 70) & (red > 120)
    gold = warm & (green > 110) & (red - green <= 60)
    orange = warm & ~gold & (red - green > 30)
    strong = icon & (cell.max(axis=2) - cell.min(axis=2) > 80)
    pixels = int(icon.sum())
    return {
        "aspect": round(float(np.ptp(xs) + 1) / float(np.ptp(ys) + 1), 3),
        "orange": round(int(orange.sum()) / pixels, 3),
        "gold": round(int(gold.sum()) / pixels, 3),
        "colour": round(int((strong & ~orange & ~gold).sum()) / pixels, 3),
    }
