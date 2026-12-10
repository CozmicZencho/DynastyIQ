"""Lists the recognition engine's runtime packages and their license files as JSON.

Run with the engine's Python (the one that builds the bundle), from
`scripts/third-party-notices.mjs`:

    python -I scripts/python_licenses.py python/requirements.txt pyinstaller

Names after the requirements file are added on their own, without their
dependencies: PyInstaller's bootloader ships inside the bundle, but the rest
of PyInstaller does not.
"""

from __future__ import annotations

import json
import re
import sys
import sysconfig
from importlib import metadata
from pathlib import Path

LICENSE_FILE = re.compile(r"(LICEN[CS]E|COPYING|NOTICE|ATTRIBUTION)", re.IGNORECASE)
NAME = re.compile(r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)")


def normalize(name: str) -> str:
    return re.sub(r"[-_.]+", "-", name).lower()


def requirement_names(path: Path) -> list[str]:
    names = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.split("#", 1)[0].strip()
        if not line or line.startswith("-"):
            continue
        match = NAME.match(line)
        if match:
            names.append(match.group(1))
    return names


def runtime_closure(roots: list[str]) -> list[metadata.Distribution]:
    """The installed distributions the roots need at run time (extras are left out)."""
    seen: dict[str, metadata.Distribution] = {}
    queue = list(roots)
    while queue:
        name = normalize(queue.pop())
        if name in seen:
            continue
        try:
            dist = metadata.distribution(name)
        except metadata.PackageNotFoundError:
            continue
        seen[name] = dist
        for requirement in dist.requires or []:
            requirement_text, _, marker = requirement.partition(";")
            if "extra" in marker:
                continue
            match = NAME.match(requirement_text)
            if match:
                queue.append(match.group(1))
    return sorted(seen.values(), key=lambda d: normalize(d.metadata["Name"]))


def license_texts(dist: metadata.Distribution) -> list[dict]:
    texts = []
    for file in dist.files or []:
        if file.suffix in {".py", ".pyc", ".pyi"} or not LICENSE_FILE.search(file.name):
            continue
        path = Path(file.locate())
        if path.is_file():
            texts.append({"file": str(file), "text": path.read_text(encoding="utf-8", errors="replace")})
    return texts


def python_runtime() -> dict:
    """PyInstaller bundles the Python interpreter, which carries the PSF license."""
    candidates = [
        Path(sys.base_prefix) / "LICENSE.txt",  # Windows
        Path(sysconfig.get_path("stdlib")) / "LICENSE.txt",  # Linux and macOS
    ]
    found = next((path for path in candidates if path.is_file()), None)
    texts = [{"file": found.name, "text": found.read_text(encoding="utf-8", errors="replace")}] if found else []
    version = ".".join(str(n) for n in sys.version_info[:3])
    return {"name": "Python", "version": version, "license": "PSF-2.0", "texts": texts}


def main() -> None:
    roots = requirement_names(Path(sys.argv[1]))
    dists = runtime_closure(roots)
    for name in sys.argv[2:]:
        try:
            dists.append(metadata.distribution(name))
        except metadata.PackageNotFoundError:
            pass
    packages = [python_runtime()]
    for dist in dists:
        meta = dist.metadata
        packages.append(
            {
                "name": meta["Name"],
                "version": dist.version,
                "license": meta.get("License-Expression") or meta.get("License") or "",
                "homepage": meta.get("Home-page") or "",
                "texts": license_texts(dist),
            }
        )
    json.dump(packages, sys.stdout)


if __name__ == "__main__":
    main()
