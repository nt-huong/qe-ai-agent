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

## Write test cases from the report
After `/analyze-req` has produced a FINAL report, two commands turn it into test cases. Both use the subagent `huong-write-testcases` and follow the same four rules as the analyst (no source code, concerns confirmed with you, model picked first, Figma only through the MCP).
```
/write-tsc-ui  report=qe-reports/login-analysis.md req=docs/login-req/ sd=docs/sd/login.pdf figma=https://www.figma.com/design/ABC/App?node-id=12-345
/write-tsc-api report=qe-reports/login-analysis.md req=docs/login-req/ sd=docs/sd/login.pdf
```
`focus=<area>` and `out=<file.md>` are optional, and so is `figma=` for API.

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

## Find bugs in the code early
After `/analyze-req` has produced a FINAL report, `/detect-bugs` compares the code of the feature with it, before testing starts. The subagent `huong-bug-detector` reads the code; it never runs or changes it.
```
/detect-bugs report=qe-reports/login-analysis.md code=../shop-backend,../shop-web
/detect-bugs report=qe-reports/login-analysis.md code=../shop-backend base=main focus=password reset
```
- `code=` is one or more local folders (your clone, on the branch to check). List every repo the feature touches: a criterion whose code is not there ends up as "Not implemented" or "Not checked".
- `base=<branch>` starts from the files changed since that branch, including uncommitted ones. Leave it out to check the whole feature.
- `req=` and `sd=` (local files or folders), `focus=` and `out=` are optional. Normally the report and its notes file are enough.
- The code folders must be readable by Cursor: open them in the same workspace if they are outside the project.

The report goes to `qe-reports/<feature>-bugs.md`:
| Section | Content |
|---|---|
| Bugs | Severity, confidence, the requirement, `file:line`, an example input with expected and actual result, and how to confirm it |
| Not implemented | Acceptance criteria with no code found |
| To confirm | The code decides something the requirement does not say. You answer these like the analyst's concerns |
| Traceability | Every acceptance criterion: `Matches`, `Bug`, `Not implemented`, `To confirm` or `Not checked` |

How it decides
1. The requirement is right and the code is what is checked. Comments and existing tests in the code do not count as proof.
2. No requirement for it means no bug: it comes back to you as a question.
3. Before a bug is reported, the subagent looks for a guard elsewhere that would prevent it. `Likely` means it depends on something outside the code it could read.

Run the same command again after fixes: bug IDs stay the same, and fixed bugs move to "Fixed since last run".

It is a first check, not a replacement for testing. `Matches` means no difference was found by reading, and two runs can find slightly different bugs, so confirm each bug with the steps given and still run the test cases.

Files: `agents/huong-bug-detector.md` and `skills/detect-bugs/`. Change what is checked and the severity rules in `code-checklist.md`, and the layout in `bug-report-template.md`.

## Model choice: what Cursor can and cannot enforce
- The skill launches the subagent with the model you picked, every time. Cursor lets the parent agent name a model when it launches a subagent.
- The main chat itself always runs on the model in Cursor's model picker. An agent cannot change that, so set the picker yourself if you want the main chat on the same model.
- Some Cursor versions have been reported to ignore the subagent model and run the parent's model instead. If you need to be sure, set the model picker to the same model; the subagent's `model: inherit` then gives the same result either way.

## Read-only option
The subagent has `readonly: false` only so it can write the report file. If you set `readonly: true`, it cannot write, so it has to send the full report back to the main chat, which costs more tokens there.

## Tune
- Severity rules and domain checks: `checklist.md`.
- Report sections (e.g. a TestRail CSV section): `report-template.md`.
