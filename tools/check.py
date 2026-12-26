#!/usr/bin/env python3
"""Fail if a known weed is back: star imports, semicolon one-liners, empty catch."""
import ast
import io
import pathlib
import re
import subprocess
import sys
import tokenize

ROOT = pathlib.Path(__file__).resolve().parents[1]
EMPTY_CATCH = re.compile(r"catch\s*(\([^)]*\))?\s*\{\s*\}")


def fail(msg):
    print(msg, file=sys.stderr)
    return 1


def check_python():
    errors = 0
    for path in sorted((ROOT / "render").glob("*.py")):
        src = path.read_text()
        rel = path.relative_to(ROOT)
        try:
            tree = ast.parse(src, filename=str(rel))
        except SyntaxError as exc:
            errors += fail(f"{rel}: {exc}")
            continue
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and any(alias.name == "*" for alias in node.names):
                errors += fail(f"{rel}:{node.lineno}: import * is not allowed")
        for tok in tokenize.generate_tokens(io.StringIO(src).readline):
            if tok.type == tokenize.OP and tok.string == ";":
                errors += fail(f"{rel}:{tok.start[0]}: semicolon statements are not allowed")
        compiled = subprocess.run([sys.executable, "-m", "py_compile", str(path)], capture_output=True, text=True)
        if compiled.returncode:
            errors += fail(compiled.stderr.strip() or f"{rel}: py_compile failed")
    return errors


def check_js():
    errors = 0
    for path in sorted((ROOT / "js").glob("*.js")):
        src = path.read_text()
        rel = path.relative_to(ROOT)
        for match in EMPTY_CATCH.finditer(src):
            line = src.count("\n", 0, match.start()) + 1
            errors += fail(f"{rel}:{line}: empty catch is not allowed")
        checked = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
        if checked.returncode:
            errors += fail(checked.stderr.strip() or f"{rel}: node --check failed")
    return errors


def main():
    errors = check_python() + check_js()
    if errors:
        print(f"{errors} check(s) failed", file=sys.stderr)
        return 1
    print("ok")
    return 0


if __name__ == "__main__":
    sys.exit(main())
