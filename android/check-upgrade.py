#!/usr/bin/env python3
"""Check that a candidate APK can replace an installed APK (static checks only)."""
import argparse
import os
import re
import subprocess
from pathlib import Path


def apk_info(apk, tools):
    badging = subprocess.check_output(
        [str(tools / "aapt"), "dump", "badging", str(apk)], text=True
    )
    package = re.search(r"^package: name='([^']+)' versionCode='([0-9]+)'", badging, re.M)
    if not package:
        raise ValueError(f"Cannot read package/versionCode from {apk}")
    if re.search(r"^package:.*\bsplit='", badging, re.M):
        raise ValueError(f"Split APK is not supported: {apk}")
    signed = subprocess.check_output(
        [str(tools / "apksigner"), "verify", "--print-certs", str(apk)],
        text=True,
    )
    certs = frozenset(
        digest.lower()
        for digest in re.findall(
            r"^Signer #[0-9]+ certificate SHA-256 digest:\s*([0-9a-fA-F]{64})\s*$",
            signed, re.M,
        )
    )
    if not certs:
        raise ValueError(f"No verified signing certificate in {apk}")
    return package[1], int(package[2]), certs


def check(old, new):
    failures = []
    if old[0] != new[0]:
        failures.append(f"Package ID changed: {old[0]} -> {new[0]}")
    if new[1] <= old[1]:
        failures.append(f"Version code must increase: {old[1]} -> {new[1]}")
    if old[2] != new[2]:
        failures.append("Signing certificate changed; use the original release key")
    if failures:
        raise ValueError("\n".join(failures))


def self_test():
    a, b = frozenset({"a" * 64}), frozenset({"b" * 64})
    old = ("example.app", 2, a)
    check(old, ("example.app", 3, a))
    for candidate in [
        ("other.app", 3, a),
        ("example.app", 2, a),
        ("example.app", 1, a),
        ("example.app", 3, b),
    ]:
        try:
            check(old, candidate)
        except ValueError:
            continue
        raise AssertionError(f"Accepted incompatible candidate: {candidate}")
    print("PASS: upgrade compatibility rules")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("previous", type=Path, nargs="?")
    parser.add_argument("candidate", type=Path, nargs="?")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--build-tools", type=Path, default=Path(
        os.environ.get("BUILD_TOOLS", str(Path(os.environ.get("ANDROID_HOME", "")) / "build-tools/35.0.0"))
    ))
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    if not args.previous or not args.candidate:
        parser.error("Provide the original released APK and candidate APK")
    try:
        old = apk_info(args.previous, args.build_tools)
        new = apk_info(args.candidate, args.build_tools)
        check(old, new)
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"APK upgrade check FAILED: {error}\n")
    print(f"PASS: {old[0]} versionCode {old[1]} -> {new[1]}, matching verified signers")
    print("Still required: adb install -r and verify existing app data on Android")


if __name__ == "__main__":
    main()
