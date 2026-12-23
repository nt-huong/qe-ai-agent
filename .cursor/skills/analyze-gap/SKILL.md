---
name: analyze-gap
description: Compare a finalized requirement analysis report with the current code and report the conflicts, code to edit, gaps and new parts if the change is implemented. Run with /analyze-gap followed by the report and code folders.
disable-model-invocation: true
---
You orchestrate; the `huong-gap-analyst` subagent reads the report and the code. Do not read them yourself, and never change code.

Input after `/analyze-gap` (free text, any order): `report=<analysis file> code=<folder>[,<folder>] req=<link|folder> sd=<link|folder> figma=<link with node-id> focus=<area> out=<file>`

1. Check the input: only `report` is required. If it is missing, ask for it and wait. Without `code`, the open workspace is used.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by `/analyze-req`), reuse it.
   - Otherwise ask: "Which model should I use for the gap analysis?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer.
   - Use that exact model for every subagent launch in this chat. Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
3. If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect the Figma MCP server (Cursor Settings > MCP).
4. Launch `huong-gap-analyst` with the chosen model and this prompt: `PHASE 1` + the user's input exactly as written. Keep the subagent ID.
5. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` first. For no source code, ask for `code=<folder>`.
6. Show the concerns as is and ask the user to answer by number ("skip" is fine). With no concerns, ask "No concerns found. Finalize the gap report?". Wait for the answer.
7. Resume the same subagent (same model) with `PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the gap report path, the concerns and the answers.
8. Show the final summary as is and link the report. Do not open or repeat the report unless asked. Tell the user it can be passed to `/write-tsc-ui` and `/write-tsc-api` as `gap=<file>`.
