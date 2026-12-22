"""Test case .md to one .html page: python md_to_html.py qe-reports/login-ui-testcases.md"""
import json
from pathlib import Path

from tsc_common import COLUMNS, run


def build(doc, source):
    data = {**doc, "columns": COLUMNS, "file": source.stem}
    text = json.dumps(data, ensure_ascii=False).replace("<", "\\u003c")
    template = (Path(__file__).parent / "template.html").read_text(encoding="utf-8")
    return template.replace("__DATA__", text, 1).encode("utf-8")


if __name__ == "__main__":
    run(".html", build)
