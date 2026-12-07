# Test Screenshots

Screenshots used by the end-to-end accuracy test (`tests/test_ocr_accuracy.py`)
and `python -m tools.accuracy`. Image files in this folder are not committed;
copy them here locally to run those tests.

Expected files for sample game 1 (BYU at Maryland):

| File | Screen |
| --- | --- |
| `sample-01_box-score-1.webp` | Post-game box score, top half |
| `sample-01_box-score-2.webp` | Post-game box score, bottom half |
| `sample-01_passing.png` | Maryland passing |
| `sample-01_rushing.png` | Maryland rushing |
| `sample-01_receiving.webp` | Maryland receiving |

The hand-checked values for these screenshots are in `../expected/`, and the
OCR engine's recorded output is in `../ocr/` (used by the fast parser tests).
