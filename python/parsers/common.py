"""Shared result types for parsers."""

from __future__ import annotations

from dataclasses import dataclass, field

LOW_CONFIDENCE = 0.90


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

    def to_json(self) -> dict:
        return {"screen_type": self.screen_type, "data": self.data,
                "issues": [i.to_json() for i in self.issues]}
