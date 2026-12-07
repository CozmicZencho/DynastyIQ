"""Recognized text and helpers for arranging it into rows."""

from __future__ import annotations

import statistics
from dataclasses import dataclass


@dataclass(frozen=True)
class TextBox:
    """One piece of text found in a screenshot, with its bounding box in pixels."""

    x0: float
    y0: float
    x1: float
    y1: float
    text: str
    confidence: float

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2

    @property
    def cy(self) -> float:
        return (self.y0 + self.y1) / 2

    @property
    def height(self) -> float:
        return self.y1 - self.y0

    def scaled(self, factor: float) -> TextBox:
        return TextBox(
            self.x0 * factor, self.y0 * factor, self.x1 * factor, self.y1 * factor,
            self.text, self.confidence,
        )

    def to_json(self) -> list:
        return [round(self.x0, 1), round(self.y0, 1), round(self.x1, 1), round(self.y1, 1),
                self.text, round(self.confidence, 4)]

    @staticmethod
    def from_json(item: list) -> TextBox:
        x0, y0, x1, y1, text, confidence = item
        return TextBox(float(x0), float(y0), float(x1), float(y1), str(text), float(confidence))


def median_height(boxes: list[TextBox]) -> float:
    return statistics.median(b.height for b in boxes) if boxes else 0.0


def group_rows(boxes: list[TextBox], tolerance: float | None = None) -> list[list[TextBox]]:
    """Groups boxes whose vertical centers line up, top to bottom, each row left to right."""
    if not boxes:
        return []
    tol = tolerance if tolerance is not None else max(4.0, 0.5 * median_height(boxes))
    rows: list[list[TextBox]] = []
    centers: list[float] = []
    for box in sorted(boxes, key=lambda b: b.cy):
        if rows and abs(box.cy - centers[-1]) <= tol:
            rows[-1].append(box)
            centers[-1] = sum(b.cy for b in rows[-1]) / len(rows[-1])
        else:
            rows.append([box])
            centers.append(box.cy)
    return [sorted(row, key=lambda b: b.x0) for row in rows]


def row_text(row: list[TextBox]) -> str:
    return " ".join(b.text for b in row)
