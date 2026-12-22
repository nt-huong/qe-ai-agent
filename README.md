# QE requirement analyst (Cursor)

A Cursor subagent plus a `/analyze-req` skill that checks a requirement against its solution design and Figma design, and writes a report of conflicts, gaps, open questions, acceptance criteria and test scenarios.

## Files
```
.cursor/
  agents/huong-req-analyst.md                 # subagent: does all the reading and writes the report
  skills/analyze-req/SKILL.md           # /analyze-req: hands the job to the subagent
  skills/analyze-req/references/
    figma.md                            # how to read Figma cheaply
    checklist.md                        # cross-check rules and severity
    report-template.md                  # report layout
```

## Install
- One project: copy the `.cursor/` folder into the project root.
- All projects: copy `agents/` and `skills/` into `~/.cursor/`. The subagent looks for the reference files in both places.
- Upgrading from the old `req-analyst` name: delete `req-analyst.md` from `.cursor/agents/` or `~/.cursor/agents/`.
- Restart Cursor. Check that typing `/analyze-req` in Agent chat finds the skill and that `huong-req-analyst` is listed under subagents.

## Connect sources (once)
- Figma: add the Figma MCP server in Cursor Settings > MCP (or `.cursor/mcp.json`) and sign in.
- Private links (Confluence, Jira, Drive...): add that tool's MCP server too. Local folders are read directly.

## Use
```
/analyze-req req=docs/login-req/ sd=https://confluence/.../SD-Login figma=https://www.figma.com/design/ABC/App?node-id=12-345
/analyze-req req=PROJ-123 sd=./sd/login.pdf figma=<link> focus=password reset out=qe-reports/login.md
```
You can also call the subagent directly: `/huong-req-analyst req=... sd=... figma=...`.
The report goes to `qe-reports/<feature>-analysis.md`. Your main chat only gets the concerns and a 12-line summary.

## Why it is cheap on tokens
- The subagent has its own context: all documents and Figma data stay there, and only the summary comes back.
- `disable-model-invocation: true`: the skill loads only when you type `/analyze-req`.
- The skill is short and only orchestrates; the steps live in the subagent; the reference files are read only at the step that needs them.
- Index first, read second: folders are searched before reading; Figma uses metadata first, design context on chosen frames only, max 3 screenshots.
- `focus=` limits a big spec to one area.
- No always-apply rules: nothing is added to your other chats.

## Rules the analyst follows
1. Sources are the requirement, solution design and Figma only. It never reads or cites source code, even if the code is in the workspace.
2. It never guesses. Unclear or conflicting points come back to you as numbered concerns, and the report stays DRAFT until you answer.
3. It asks which model to use before it starts, and uses that model for every later step in the chat.
4. Figma is read only through the Figma MCP. If the MCP is not connected, it stops and asks you to connect it.

## Flow
1. `/analyze-req ...` asks you to pick a model.
2. Phase 1: the subagent reads the sources, writes `qe-reports/<feature>-notes.md` and a draft report, and returns its concerns.
3. You answer the concerns (by number, or "skip").
4. Phase 2: the same subagent applies your answers from the notes file (no re-reading of sources) and marks the report FINAL.

## Compare the change with the current code
After `/analyze-req` has produced a FINAL report, `/analyze-gap` answers: if we implement this change, what will conflict, break or stay undefined in the current code? The subagent `huong-gap-analyst` does the reading.
```
/analyze-gap report=qe-reports/login-analysis.md
/analyze-gap report=qe-reports/login-analysis.md code=../web,../api focus=password reset
```
- Only `report=` is required. Without `code=`, it checks the project that is open. `req=`, `sd=`, `figma=`, `focus=` and `out=` are optional.
- It asks for the model first, sends you its concerns, and finishes `qe-reports/<feature>-gap.md` after you answer.
- Findings are in four groups: conflicts, existing code to edit (with the other flows that could break), gaps (existing cases the requirement does not mention) and new parts. Conflicts, edits and gaps have the file and line as proof. The report also lists the flows to retest and the open questions.
- It reads code only as proof of how things work today, and never edits or runs it. It cannot see database content, live settings or services outside the folders you give it. `huong-req-analyst` still never reads code.
- Reports made before the "Change list" section existed also work; the list is then built from the other sections.

Files: `agents/huong-gap-analyst.md` and `skills/analyze-gap/`. Change what it looks for in `gap-checklist.md` and the layout in `gap-template.md`.

## Write test cases from the report
After `/analyze-req` has produced a FINAL report, two commands turn it into test cases. Both use the subagent `huong-write-testcases` and follow the same four rules as the analyst (no source code, concerns confirmed with you, model picked first, Figma only through the MCP).
```
/write-tsc-ui  report=qe-reports/login-analysis.md req=docs/login-req/ sd=docs/sd/login.pdf figma=https://www.figma.com/design/ABC/App?node-id=12-345
/write-tsc-api report=qe-reports/login-analysis.md req=docs/login-req/ sd=docs/sd/login.pdf
```
`focus=<area>` and `out=<file.md>` are optional, and so is `figma=` for API.
Add `gap=qe-reports/login-gap.md` to include regression cases for the flows that `/analyze-gap` found. Expected results still come from the requirement, SD and Figma, not from the code.

Each command writes three files with the same content to `qe-reports/`:
| File | Content |
|---|---|
| `<feature>-ui-testcases.md` or `<feature>-api-testcases.md` | The source: one table per screen or endpoint, one row per step, then the coverage table. Edit this one. |
| `.html` | Sections on the left, their test cases on the right, with an editable Status, search, filters, CSV download and print. |
| `.xlsx` | One row per step, plus a sheet for coverage. |

After editing the `.md`, make the other two again:
```
python .cursor/skills/write-tsc-shared/md_to_html.py qe-reports/login-ui-testcases.md
python .cursor/skills/write-tsc-shared/md_to_xlsx.py qe-reports/login-ui-testcases.md
```
- This needs Python 3 and no extra packages (check with `python --version`). The scripts also warn about duplicate IDs, empty fields and steps without an expected result.
- To check your setup, run them on the files in `examples/`.
- Status in the `.html` is saved in your browser only, not in the `.md` or Excel file. Use Download CSV to keep or share it. It stays when you export the same `.md` again, as long as the file name and Test IDs do not change.

Files: `agents/huong-write-testcases.md`, `skills/write-tsc-ui/`, `skills/write-tsc-api/`, and `skills/write-tsc-shared/` (file layout, scripts and HTML page). Change what gets covered in `ui-rules.md` and `api-rules.md`.

## Model choice: what Cursor can and cannot enforce
- The skill launches the subagent with the model you picked, every time. Cursor lets the parent agent name a model when it launches a subagent.
- The main chat itself always runs on the model in Cursor's model picker. An agent cannot change that, so set the picker yourself if you want the main chat on the same model.
- Some Cursor versions have been reported to ignore the subagent model and run the parent's model instead. If you need to be sure, set the model picker to the same model; the subagent's `model: inherit` then gives the same result either way.

## Read-only option
The subagent has `readonly: false` only so it can write the report file. If you set `readonly: true`, it cannot write, so it has to send the full report back to the main chat, which costs more tokens there.

## Tune
- Severity rules and domain checks: `checklist.md`.
- Report sections (e.g. a TestRail CSV section): `report-template.md`.
