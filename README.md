# QE requirement analyst (Cursor)

A Cursor subagent plus a `/analyze-req` skill that checks a requirement against its solution design and Figma design, and writes a report of conflicts, gaps, open questions, acceptance criteria and test scenarios.

## Files
```
.cursor/
  agents/req-analyst.md                 # subagent: does all the reading and writes the report
  skills/analyze-req/SKILL.md           # /analyze-req: hands the job to the subagent
  skills/analyze-req/references/
    figma.md                            # how to read Figma cheaply
    checklist.md                        # cross-check rules and severity
    report-template.md                  # report layout
```

## Install
- One project: copy the `.cursor/` folder into the project root.
- All projects: copy `agents/` and `skills/` into `~/.cursor/`. The subagent looks for the reference files in both places.
- Restart Cursor. Check that typing `/analyze-req` in Agent chat finds the skill and that `req-analyst` is listed under subagents.

## Connect sources (once)
- Figma: add the Figma MCP server in Cursor Settings > MCP (or `.cursor/mcp.json`) and sign in.
- Private links (Confluence, Jira, Drive...): add that tool's MCP server too. Local folders are read directly.

## Use
```
/analyze-req req=docs/login-req/ sd=https://confluence/.../SD-Login figma=https://www.figma.com/design/ABC/App?node-id=12-345
/analyze-req req=PROJ-123 sd=./sd/login.pdf figma=<link> focus=password reset out=qe-reports/login.md
```
You can also call the subagent directly: `/req-analyst req=... sd=... figma=...`.
The report goes to `qe-reports/<feature>-analysis.md`. Your main chat only gets a 12-line summary.

## Why it is cheap on tokens
- The subagent has its own context: all documents and Figma data stay there, and only the summary comes back.
- `disable-model-invocation: true`: the skill loads only when you type `/analyze-req`.
- The skill is 10 lines; the steps live in the subagent; the reference files are read only at the step that needs them.
- Index first, read second: folders are searched before reading; Figma uses metadata first, design context on chosen frames only, max 3 screenshots.
- `focus=` limits a big spec to one area.
- No always-apply rules: nothing is added to your other chats.

## Model
`model: inherit` uses the model of your chat. To save more, set a cheaper model ID, e.g. `model: claude-sonnet-5-5` or `composer-2.5`. Some Cursor versions have ignored the subagent `model` field, so check which model ran in the chat.

## Read-only option
The subagent has `readonly: false` only so it can write the report file. If you set `readonly: true`, it cannot write, so it has to send the full report back to the main chat, which costs more tokens there.

## Tune
- Severity rules and domain checks: `checklist.md`.
- Report sections (e.g. a TestRail CSV section): `report-template.md`.
