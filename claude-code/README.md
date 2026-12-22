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

## Tune
- Change severity rules or add domain checks in `checklist.md`.
- Change sections in `report-template.md` (e.g. add a TestRail CSV section).
- Check cost after a run with `/cost`, and what loaded with `/context`.

## Rules and flow
Same as the Cursor version (see the main README): no source code, concerns are confirmed with you before the report is final, you pick the model first (passed to every subagent launch; the main session stays on the `/model` you chose), and Figma only through the Figma MCP.
