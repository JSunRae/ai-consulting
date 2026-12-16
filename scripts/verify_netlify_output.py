"""Check the deploy files emitted by Netlify after native function bundling."""

import argparse
import hashlib
import json
import os
import stat
from pathlib import Path
from zipfile import ZipFile

from build_public_bundle import checked_kind, describe, filesystem_root, load_inventory


ROOT = Path(__file__).resolve().parents[1]
METADATA_FILE = "___netlify-metadata.json"
ARCHIVE_FILE_ATTRIBUTES = {(0o100644 << 16) | 0x20, (0o100666 << 16) | 0x20}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify_static(publish):
    require(publish.resolve() == ROOT / "site-dist", "Unexpected Netlify publish directory")
    files, _ = load_inventory(filesystem_root(ROOT))
    actual = {}
    root = filesystem_root(publish)
    for path in root.rglob("*"):
        if path.is_dir():
            checked_kind(path, stat.S_ISDIR)
        else:
            checked_kind(path, stat.S_ISREG)
            actual["/" + path.relative_to(root).as_posix()] = describe(path.read_bytes())
    require(actual == files, "Netlify output differs from the reviewed static inventory")
    return len(actual)


def function_metadata(row):
    return {"name": row["name"], "runtimeVersion": row["runtimeVersion"],
            "invocationMode": row["invocationMode"], "buildData": row["buildData"],
            "priority": row["priority"], "routes": row.get("routes", []),
            "trafficRules": row.get("trafficRules"), "schedule": row.get("schedule")}


def verify_archive(path, members, metadata):
    checked_kind(path, stat.S_ISREG)
    with ZipFile(path) as package:
        names = package.namelist()
        require(len(names) == len(set(names)) and set(names) == set(members),
                f"Unexpected archive members in {path.name}")
        for entry in package.infolist():
            name = entry.filename
            require(entry.create_system == 3 and entry.external_attr in ARCHIVE_FILE_ATTRIBUTES,
                    f"Unexpected archive attributes in {path.name}: {name}")
            if name != METADATA_FILE:
                observed = hashlib.sha256(package.read(entry)).hexdigest()
                require(observed == members[name], f"Unexpected payload in {path.name}: {name}")
        actual = json.loads(package.read(METADATA_FILE))

    # Native Git builds add the deploy branch to the bootstrap metadata.
    # Keep that annotation and compare every other field with the reviewed ZIP.
    branch = None
    if "branch" in actual:
        branch = actual.pop("branch")
        require(isinstance(branch, str) and branch.strip(), f"Invalid branch annotation in {path.name}")
        expected_branch = os.environ.get("BRANCH")
        require(not expected_branch or branch == expected_branch, f"Build branch differs in {path.name}")
    require(actual == metadata, f"Bootstrap metadata changed in {path.name}")
    return branch


def verify_functions(destination, contract):
    checked_kind(destination, stat.S_ISDIR)
    manifest_path = destination / "manifest.json"
    checked_kind(manifest_path, stat.S_ISREG)
    manifest = json.loads(manifest_path.read_bytes())
    expected = contract["functions"]
    by_name = {row["name"]: row for row in manifest["functions"]}
    require(len(by_name) == len(manifest["functions"]) == len(expected), "Unexpected native function count")
    require(sorted(by_name) == sorted(row["name"] for row in expected), "Native function names changed")
    require({path.name for path in destination.glob("*.zip")} == {name + ".zip" for name in by_name},
            "Unexpected native ZIP inventory")

    branches = set()
    for row in expected:
        name = row["name"]
        actual = by_name[name]
        require(function_metadata(actual) == function_metadata(row), f"Native function metadata changed: {name}")
        archive = destination / f"{name}.zip"
        require(Path(actual["path"]).resolve() == archive.resolve(), f"Native manifest points to a different ZIP: {name}")
        branches.add(verify_archive(archive, contract["archiveMembers"][name], contract["bootstrapMetadata"][name]))
    require(len(branches) == 1, "The native function bundles disagree on deploy-branch metadata")
    return sorted(by_name), branches.pop() is not None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("publish", type=Path)
    parser.add_argument("functions", type=Path)
    args = parser.parse_args()
    contract = json.loads((ROOT / "release/functions-inventory.json").read_bytes())
    count = verify_static(args.publish)
    names, branch = verify_functions(args.functions, contract)
    print(json.dumps({"status": "NATIVE_NETLIFY_OUTPUT_VERIFIED", "staticFiles": count,
                      "functions": names, "checkedBranchAnnotation": branch}))


if __name__ == "__main__":
    main()
