"""Build the reviewed static inventory without regenerating public copy."""

import hashlib
import json
import os
import re
import shutil
import stat
import tempfile
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
INVENTORY = "release/static-inventory.json"
PUBLIC_CONFIG = "release/public-netlify.toml"
PATH_COMPONENT = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")
NON_PUBLIC_COMPONENTS = {"logs", "private", "applications", "internal-docs", "node_modules"}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_keys(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f"Duplicate inventory key: {key}")
        result[key] = value
    return result


def describe(data):
    return [len(data), hashlib.sha1(data).hexdigest(), hashlib.sha256(data).hexdigest()]


def map_sha256(files):
    canonical = json.dumps(files, sort_keys=True, separators=(",", ":")).encode("ascii")
    return hashlib.sha256(canonical).hexdigest()


def relative_path(path):
    components = path.split("/")
    require(all(PATH_COMPONENT.fullmatch(part) and not part.endswith(".") for part in components),
            f"Unsafe inventory path: {path}")
    require(not NON_PUBLIC_COMPONENTS.intersection(part.lower() for part in components),
            f"Non-public inventory path: {path}")
    return Path(*components)


def checked_kind(path, expected):
    status = path.lstat()
    reparse = getattr(status, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
    require(not reparse and expected(status.st_mode), f"Unexpected path type: {path}")


def read_source(root, relative):
    path = root / relative_path(relative)
    for parent in path.parents:
        if parent == root:
            break
        checked_kind(parent, stat.S_ISDIR)
    checked_kind(path, stat.S_ISREG)
    return path.read_bytes()


def load_inventory(root):
    inventory = json.loads(read_source(root, INVENTORY), object_pairs_hook=unique_keys)
    require(inventory["schemaVersion"] == 1, "Unsupported static inventory version")
    files = inventory["files"]
    overrides = inventory["sourceOverrides"]
    require(files and map_sha256(files) == inventory["mapSha256"], "Static inventory digest mismatch")
    require(overrides.keys() <= files.keys(), "Source override without a matching output path")
    require(overrides.get("/netlify.toml") == PUBLIC_CONFIG, "Missing pinned public config source")
    require(len({key.lower() for key in files}) == len(files), "Case-colliding output paths")
    for key in files:
        require(key.startswith("/"), f"Expected an absolute public inventory key: {key}")
        destination = key[1:]
        relative_path(destination)
        source = overrides.get(key, destination)
        relative_path(source)
        if key != "/netlify.toml":
            require(source.lower() == destination.lower(), f"Unexpected source override: {key}")
    return files, overrides


def filesystem_root(root):
    root = root.resolve()
    if os.name != "nt" or root.anchor.startswith("\\\\?\\"):
        return root
    name = str(root)
    if name.startswith("\\\\"):
        return Path("\\\\?\\UNC\\" + name[2:])
    return Path("\\\\?\\" + name)


def build(root=ROOT):
    output = root / "site-dist"
    root = filesystem_root(root)
    files, overrides = load_inventory(root)
    dist = root / "site-dist"
    work = Path(tempfile.mkdtemp(prefix=".public-bundle-", dir=root))
    stage = work / "stage"
    previous = work / "previous"
    complete = False
    try:
        stage.mkdir()
        for key, expected in files.items():
            relative = key[1:]
            data = read_source(root, overrides.get(key, relative))
            require(describe(data) == expected, f"Static source bytes differ from inventory: {key}")
            target = stage / relative_path(relative)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)

        if dist.exists() or dist.is_symlink():
            checked_kind(dist, stat.S_ISDIR)
            dist.rename(previous)
        try:
            stage.rename(dist)
            complete = True
        except OSError:
            if previous.exists():
                previous.rename(dist)
            raise
    finally:
        # If both installation and rollback fail, preserve the previous complete output.
        if complete or not previous.exists():
            shutil.rmtree(work)

    print(f"Public bundle built at {output} ({len(files)} verified paths)")


if __name__ == "__main__":
    build()
