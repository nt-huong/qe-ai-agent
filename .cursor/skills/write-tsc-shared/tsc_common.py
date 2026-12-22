"""Reads a test case .md file (layout: testcase-template.md). Python 3 standard library only."""
import argparse
import re
import sys
from pathlib import Path

COLUMNS = [
    "Test ID", "Test name", "Test step", "Expected result", "Priority",
    "Business cover", "Automation type", "Precondition", "Test data", "Cleanup",
]
STEP, EXPECTED = 2, 3  # the two columns that change on every row of a test case
PRIORITIES = ("High", "Medium", "Low")
AUTOMATION = ("Automation", "Manual", "Partially automation")


class FormatError(Exception):
    pass


def split_row(line):
    """Split a table row into cells. A pipe inside a cell is written as \\|."""
    line = line.strip()[1:]
    if line.endswith("|") and not line.endswith("\\|"):
        line = line[:-1]
    cells = re.split(r"(?<!\\)\|", line)
    return [re.sub(r"<br\s*/?>", "\n", c.strip().replace("\\|", "|")) for c in cells]


def _table(rows):
    """rows: [(line number, cells)] including the header and the --- row."""
    number, header = rows[0]
    if len(rows) < 2 or not all(re.fullmatch(r":?-+:?", c) for c in rows[1][1]):
        raise FormatError(f"line {number}: the table needs a | --- | row under its header")
    for n, cells in rows[2:]:
        if len(cells) != len(header):
            raise FormatError(
                f"line {n}: {len(cells)} cells, expected {len(header)} (write a pipe inside a cell as \\|)")
    return header, rows[2:]


def _cases(rows):
    cases = []
    for n, cells in rows:
        if cells[0]:
            cases.append({"line": n, "cells": cells, "steps": []})
        elif not cases:
            raise FormatError(f"line {n}: the first row of a table needs a Test ID")
        cases[-1]["steps"].append([cells[STEP], cells[EXPECTED]])
    return cases


def parse(path):
    """Return {title, info, sections}. Each section has a title, text, cases, and other tables."""
    doc = {"title": "", "info": [], "sections": []}
    table = []

    def close_table():
        if not table:
            return
        if not doc["sections"]:
            raise FormatError(f"line {table[0][0]}: put the table under a ## section")
        header, rows = _table(table)
        section = doc["sections"][-1]
        if header == COLUMNS:
            section["cases"] += _cases(rows)
        elif header[0] == COLUMNS[0]:
            raise FormatError(f"line {table[0][0]}: the columns must be: " + " | ".join(COLUMNS))
        else:
            section["tables"].append({"header": header, "rows": [cells for _, cells in rows]})
        table.clear()

    lines = Path(path).read_text(encoding="utf-8-sig").splitlines()
    for n, line in enumerate(lines, 1):
        text = line.strip()
        if text.startswith("|"):
            table.append((n, split_row(text)))
            continue
        close_table()
        if text.startswith("## "):
            doc["sections"].append({"title": text[3:].strip(), "text": [], "cases": [], "tables": []})
        elif text.startswith("# ") and not doc["title"]:
            doc["title"] = text[2:].strip()
        elif text:
            (doc["sections"][-1]["text"] if doc["sections"] else doc["info"]).append(text)
    close_table()
    doc["title"] = doc["title"] or Path(path).stem
    if not any(s["cases"] for s in doc["sections"]):
        raise FormatError("no test cases found")
    return doc


def check(doc):
    """Return warnings about content that does not follow the template."""
    warnings, seen = [], set()
    for section in doc["sections"]:
        for case in section["cases"]:
            cells, where = case["cells"], f"line {case['line']} ({case['cells'][0]})"
            if cells[0] in seen:
                warnings.append(f"{where}: Test ID is used more than once")
            seen.add(cells[0])
            if cells[4] not in PRIORITIES:
                warnings.append(f"{where}: Priority must be " + ", ".join(PRIORITIES))
            kind, _, reason = cells[6].partition(":")
            if kind.strip() not in AUTOMATION:
                warnings.append(f"{where}: Automation type must be " + ", ".join(AUTOMATION))
            elif kind.strip() != "Automation" and not reason.strip():
                warnings.append(f"{where}: add the reason after '{kind.strip()}:'")
            for column in (1, 5, 7, 8, 9):
                if not cells[column]:
                    warnings.append(f"{where}: {COLUMNS[column]} is empty")
            for i, (step, expected) in enumerate(case["steps"], 1):
                if not step or not expected:
                    warnings.append(f"{where}: step {i} needs a Test step and an Expected result")
    coverage = [s for s in doc["sections"] if s["title"].lower() == "coverage" and s["tables"]]
    if not coverage:
        warnings.append("no '## Coverage' table")
    for section in coverage:
        for row in section["tables"][0]["rows"]:
            for test_id in re.split(r"[,\s]+", row[-1]):
                if row[-1] != "No test" and test_id and test_id not in seen:
                    warnings.append(f"Coverage {row[0]}: {test_id} is not in this file")
    return warnings


def run(suffix, build):
    """Command line for both converters: build(doc, source path) returns the output bytes."""
    parser = argparse.ArgumentParser(description=f"Convert test case .md files to {suffix}")
    parser.add_argument("files", nargs="+", help="test case .md files")
    failed = False
    for name in parser.parse_args().files:
        source = Path(name)
        try:
            doc = parse(source)
            target = source.with_suffix(suffix)
            target.write_bytes(build(doc, source))
        except (FormatError, OSError, UnicodeDecodeError) as error:
            print(ascii_only(f"ERROR {name}: {error}"), file=sys.stderr)
            failed = True
            continue
        for warning in check(doc):
            print(ascii_only(f"WARNING {name}: {warning}"))
        count = sum(len(s["cases"]) for s in doc["sections"])
        print(ascii_only(f"OK {target} ({count} test cases)"))
    sys.exit(1 if failed else 0)


def ascii_only(text):
    """Windows consoles may not be able to print every character."""
    return text.encode("ascii", "backslashreplace").decode()
