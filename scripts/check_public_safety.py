#!/usr/bin/env python3
"""Block accidental publication of private consulting and job-search materials."""

from __future__ import annotations

import importlib.util
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path


REPO_ROOT = Path(__file__).resolve().parents[1]
BUILD_SCRIPT = REPO_ROOT / "scripts" / "build_public_bundle.py"
STATIC_INVENTORY = "release/static-inventory.json"

PATH_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("private env", re.compile(r"(^|/)\.env($|[./])")),
    ("private docs", re.compile(r"(^|/)assets/docs/private/")),
    ("application packet", re.compile(r"(^|/)assets/docs/applications/")),
    ("application tracker", re.compile(r"(^|/)assets/docs/APPLICATION_TRACKER\.md$", re.IGNORECASE)),
    ("generated Netlify files", re.compile(r"^\.netlify(?:/|$)", re.IGNORECASE)),
    ("private research and documentation", re.compile(r"^Research and Documentation(?:/|$)", re.IGNORECASE)),
)


@dataclass(frozen=True)
class Finding:
    kind: str
    path: str
    detail: str


def run_git(*args: str) -> bytes:
    result = subprocess.run(["git", *args], cwd=REPO_ROOT, check=True, capture_output=True)
    return result.stdout


def tracked_files() -> list[Path]:
    top_level = Path(run_git("rev-parse", "--show-toplevel").decode("utf-8").rstrip("\r\n"))
    if top_level.resolve() != REPO_ROOT:
        raise ValueError(f"Public safety audit requires its own Git worktree at {REPO_ROOT}")
    raw_paths = run_git("ls-files", "-z").decode("utf-8", errors="surrogateescape").split("\0")
    return [REPO_ROOT / entry for entry in raw_paths if entry]


def path_violation(path: str) -> str | None:
    for label, pattern in PATH_RULES:
        if label == "private env" and path.lower().endswith(".env.example"):
            continue
        if pattern.search(path):
            return label
    return None


def load_bundle_module():
    spec = importlib.util.spec_from_file_location("build_public_bundle", BUILD_SCRIPT)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load {BUILD_SCRIPT}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def scan_bundle() -> list[Finding]:
    bundle = load_bundle_module()
    if hasattr(bundle, "load_inventory"):
        try:
            files, overrides = bundle.load_inventory(REPO_ROOT)
        except (KeyError, OSError, TypeError, ValueError) as error:
            return [Finding("bundle", STATIC_INVENTORY, str(error))]
        findings = []
        for key in files:
            reason = path_violation(key.removeprefix("/"))
            if reason:
                findings.append(Finding("bundle output", key, reason))
        for key, source in overrides.items():
            reason = path_violation(source)
            if reason:
                findings.append(Finding("bundle source", source, f"{reason} for {key}"))
        return findings

    public_docs = getattr(bundle, "PUBLIC_DOC_FILES", None)
    if (REPO_ROOT / STATIC_INVENTORY).exists() or public_docs is None:
        return [Finding("bundle", STATIC_INVENTORY, "Unable to identify the public build inputs")]
    findings = []
    for entry in public_docs:
        normalized = str(entry).replace("\\", "/")
        if "private/" in normalized or "applications/" in normalized or normalized.endswith("APPLICATION_TRACKER.md"):
            findings.append(Finding("bundle", "scripts/build_public_bundle.py", f"unsafe public doc selection: {entry}"))
    return findings


def scan() -> list[Finding]:
    findings = []
    for path in tracked_files():
        rel = path.relative_to(REPO_ROOT).as_posix()
        reason = path_violation(rel)
        if reason:
            findings.append(Finding("path", rel, reason))
    return findings + scan_bundle()


def main() -> int:
    try:
        findings = scan()
    except (OSError, RuntimeError, subprocess.CalledProcessError, ValueError) as error:
        print(f"Public safety check could not verify the checkout: {error}")
        return 1
    if not findings:
        print("Public safety check passed.")
        return 0

    print("Public safety check failed:")
    for finding in findings:
        print(f"- [{finding.kind}] {finding.path}: {finding.detail}")
    print("\nMove private content to assets/docs/private/ on private-main before publishing.")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
