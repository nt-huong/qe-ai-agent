"""Test case .md to Excel: python md_to_xlsx.py qe-reports/login-ui-testcases.md

Sheet 1 has one row per step. The test case fields are repeated on every row (in grey after
the first), so filters and imports keep all steps. Coverage and other tables get their own sheet.
"""
import io
import re
import zipfile
from xml.sax.saxutils import escape

from tsc_common import COLUMNS, EXPECTED, STEP, run

NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG = "http://schemas.openxmlformats.org/package/2006"
HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
WIDTHS = [22, 17, 38, 44, 44, 10, 36, 22, 28, 28, 28]
NORMAL, HEADER, REPEAT = 0, 1, 2

STYLES = f"""{HEAD}<styleSheet xmlns="{NS}">
<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><name val="Calibri"/></font>
<font><sz val="11"/><color rgb="FF8A8A92"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFDCE8F7"/></patternFill></fill></fills>
<borders count="2"><border/><border><left/><right/><top/><bottom style="thin"><color rgb="FFDCDCE2"/></bottom></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="3">
<xf fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="2" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>"""


def column_name(index):
    name = ""
    index += 1
    while index:
        index, rest = divmod(index - 1, 26)
        name = chr(65 + rest) + name
    return name


def plain(text):
    """Drop Markdown code marks and characters that XML does not allow."""
    text = re.sub(r"`([^`]*)`", r"\1", text)
    return escape(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]", "", text))


def sheet_xml(rows, widths):
    """rows: [[(text, style)]], the header first."""
    cols = "".join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths, 1))
    body = "".join(
        f'<row r="{r}">' + "".join(
            f'<c r="{column_name(c)}{r}" s="{style}" t="inlineStr"><is><t xml:space="preserve">{plain(text)}</t></is></c>'
            for c, (text, style) in enumerate(row)) + "</row>"
        for r, row in enumerate(rows, 1))
    area = f"A1:{column_name(len(rows[0]) - 1)}{len(rows)}"
    return (f'{HEAD}<worksheet xmlns="{NS}"><sheetViews><sheetView workbookViewId="0">'
            '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            f'<cols>{cols}</cols><sheetData>{body}</sheetData><autoFilter ref="{area}"/></worksheet>')


def case_rows(doc):
    rows = [[(name, HEADER) for name in ["Section", *COLUMNS]]]
    for section in doc["sections"]:
        for case in section["cases"]:
            for i, (step, expected) in enumerate(case["steps"]):
                cells = list(case["cells"])
                cells[STEP], cells[EXPECTED] = step, expected
                rows.append([
                    (text, REPEAT if i and c - 1 not in (STEP, EXPECTED) else NORMAL)
                    for c, text in enumerate([section["title"], *cells])])
    return rows


def sheet_name(title, used):
    base = re.sub(r"[\[\]:*?/\\]", " ", title).strip(" '")[:31] or "Sheet"
    name, n = base, 2
    while name.lower() in used:
        name, n = f"{base[:27]} ({n})", n + 1
    used.add(name.lower())
    return name


def build(doc, source):
    used = set()
    sheets = [(sheet_name("Test cases", used), sheet_xml(case_rows(doc), WIDTHS))]
    for section in doc["sections"]:
        for table in section["tables"]:
            rows = [[(h, HEADER) for h in table["header"]]]
            rows += [[(cell, NORMAL) for cell in row] for row in table["rows"]]
            sheets.append((sheet_name(section["title"], used), sheet_xml(rows, [40] * len(table["header"]))))

    numbers = range(1, len(sheets) + 1)
    main = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    files = {
        "[Content_Types].xml": f'{HEAD}<Types xmlns="{PKG}/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            f'<Override PartName="/xl/workbook.xml" ContentType="{main}.sheet.main+xml"/>'
            f'<Override PartName="/xl/styles.xml" ContentType="{main}.styles+xml"/>'
            + "".join(f'<Override PartName="/xl/worksheets/sheet{n}.xml" ContentType="{main}.worksheet+xml"/>'
                      for n in numbers) + "</Types>",
        "_rels/.rels": f'{HEAD}<Relationships xmlns="{PKG}/relationships">'
            f'<Relationship Id="rId1" Type="{REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'{HEAD}<workbook xmlns="{NS}" xmlns:r="{REL}"><sheets>'
            + "".join(f'<sheet name="{escape(name, {chr(34): "&quot;"})}" sheetId="{n}" r:id="rId{n}"/>'
                      for n, (name, _) in zip(numbers, sheets)) + "</sheets></workbook>",
        "xl/_rels/workbook.xml.rels": f'{HEAD}<Relationships xmlns="{PKG}/relationships">'
            + "".join(f'<Relationship Id="rId{n}" Type="{REL}/worksheet" Target="worksheets/sheet{n}.xml"/>'
                      for n in numbers)
            + f'<Relationship Id="rId{len(sheets) + 1}" Type="{REL}/styles" Target="styles.xml"/></Relationships>',
        "xl/styles.xml": STYLES,
        **{f"xl/worksheets/sheet{n}.xml": xml for n, (_, xml) in zip(numbers, sheets)},
    }
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, text in files.items():
            archive.writestr(name, text)
    return buffer.getvalue()


if __name__ == "__main__":
    run(".xlsx", build)
