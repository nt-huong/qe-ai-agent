# QE requirement analyst (Claude Code)

A subagent plus one command that checks a requirement against its solution design and Figma design, and writes a report of conflicts, gaps, open questions, acceptance criteria and test scenarios.

## Files
```
.claude/
  agents/huong-req-analyst.md                 # the subagent (model you pick, no Edit/Bash, skips CLAUDE.md)
  skills/analyze-req/SKILL.md           # the /analyze-req command, runs inside the subagent
  skills/analyze-req/references/
    figma.md                            # how to read Figma cheaply
    checklist.md                        # cross-check rules and severity
    report-template.md                  # report layout
```

## Install
- One project: copy the `.claude/` folder into the project root.
- All projects: copy `agents/` and `skills/` into `~/.claude/`.
- Restart Claude Code, then check `/agents` lists `huong-req-analyst` and typing `/analyze-req` autocompletes.

## Connect sources (once)
- Figma: add the Figma MCP server (`claude mcp add ...` per Figma's docs) and sign in. Check with `/mcp`.
- Private links (Confluence, Jira, Drive...): add that tool's MCP server too. Public links are read with WebFetch; local folders are read directly.

## Use
```
/analyze-req req=docs/login-req/ sd=https://confluence/.../SD-Login figma=https://www.figma.com/design/ABC/App?node-id=12-345
/analyze-req req=PROJ-123 sd=./sd/login.pdf figma=<link> focus=password reset out=qe-reports/login.md
```
The report goes to `qe-reports/<feature>-analysis.md`. Your main chat only gets a 12-line summary.

## Why it is cheap on tokens
- All reading happens in the subagent's own context; only the concerns and the summary come back.
- `disable-model-invocation: true`: the skill is not loaded unless you type the command.
- `omitClaudeMd: true` and a 15-line system prompt: no repo instructions loaded.
- Model `sonnet` with `effort: medium` (switch to `haiku` for small features).
- Reference files are read only when a step needs them.
- Index-then-read: folders are grepped first; Figma uses metadata first, then design context on chosen frames only, max 3 screenshots.
- Use `focus=` to analyze one area of a big spec.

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
python .claude/skills/write-tsc-shared/md_to_html.py qe-reports/login-ui-testcases.md
python .claude/skills/write-tsc-shared/md_to_xlsx.py qe-reports/login-ui-testcases.md
```
- This needs Python 3 and no extra packages (check with `python --version`). The scripts also warn about duplicate IDs, empty fields and steps without an expected result.
- To check your setup, run them on the files in the repo's `examples/` folder.
- Status in the `.html` is saved in your browser only, not in the `.md` or Excel file. Use Download CSV to keep or share it. It stays when you export the same `.md` again, as long as the file name and Test IDs do not change.

Files: `agents/huong-write-testcases.md`, `skills/write-tsc-ui/`, `skills/write-tsc-api/`, and `skills/write-tsc-shared/` (file layout, scripts and HTML page). Change what gets covered in `ui-rules.md` and `api-rules.md`.

## Tune
- Change severity rules or add domain checks in `checklist.md`.
- Change sections in `report-template.md` (e.g. add a TestRail CSV section).
- Check cost after a run with `/cost`, and what loaded with `/context`.

## Rules and flow
Same as the Cursor version (see the main README): no source code, concerns are confirmed with you before the report is final, you pick the model first (passed to every subagent launch; the main session stays on the `/model` you chose), and Figma only through the Figma MCP.
