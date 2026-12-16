"""Shared result types for parsers."""

from __future__ import annotations

from dataclasses import dataclass, field

# Recognition confidence (0 to 1) of a value. Below LOW_CONFIDENCE a value is
# flagged as an issue; below REVIEW_CONFIDENCE it is counted as "fairly sure"
# so the app can mark it lightly. The app mirrors both (src/lib/confidence.ts).
LOW_CONFIDENCE = 0.90
REVIEW_CONFIDENCE = 0.97


@dataclass
class Issue:
    """Something the user should review. Issues never stop an import."""

    field: str
    message: str
    kind: str = "review"  # "review": check this value; "missing": value not found

    def to_json(self) -> dict:
        return {"field": self.field, "kind": self.kind, "message": self.message}


@dataclass
class ParseResult:
    screen_type: str
    data: dict
    issues: list[Issue] = field(default_factory=list)
    # How sure the engine is of each value in `data`, shaped per screen type:
    # box score {"stats": {field: [left, right]}, "scoreboard": [[period..., final], [...]]};
    # player table {"players": [{field: confidence}, ...]} in the order of data["players"].
    # A value that wasn't read has None.
    confidence: dict = field(default_factory=dict)

    def to_json(self) -> dict:
        return {"screen_type": self.screen_type, "data": self.data,
                "issues": [i.to_json() for i in self.issues],
                "confidence": self.confidence, "summary": confidence_summary(self.confidence)}


# Values the game calculates (the app shows them but doesn't keep them), and the box
# score's "Score" row, which repeats the scoreboard. Summaries leave them out, so the
# counts match the values the app fills in.
NOT_KEPT = {"score", "yards_per_play", "yards_per_rush", "yards_per_pass", "average", "completion_pct",
            "yards_per_completion", "yards_per_attempt", "run_after_catch_average",
            # Season player tables.
            "td_pct", "int_pct", "td_int_ratio", "tackles", "interception_average"}


def _values(node) -> list[float]:
    if isinstance(node, dict):
        return [c for k, v in node.items() if k not in NOT_KEPT for c in _values(v)]
    if isinstance(node, list):
        return [c for v in node for c in _values(v)]
    return [node] if isinstance(node, (int, float)) else []


def confidence_summary(confidence: dict) -> dict:
    """Counts of the values read: all of them, those only fairly sure, and those unclear."""
    values = _values(confidence)
    return {
        "values": len(values),
        "fairly_sure": sum(1 for c in values if LOW_CONFIDENCE <= c < REVIEW_CONFIDENCE),
        "unclear": sum(1 for c in values if c < LOW_CONFIDENCE),
        "lowest": round(min(values), 4) if values else None,
    }
