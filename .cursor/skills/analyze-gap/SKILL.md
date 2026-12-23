---
name: analyze-gap
description: Compare a finalized requirement analysis report with the current code and report the conflicts, code to edit, gaps and new parts if the change is implemented. Run with /analyze-gap, then mention the inputs in your own words.
disable-model-invocation: true
---
You orchestrate; the `huong-gap-analyst` subagent reads the report and the code. Do not read them yourself, and never change code.

The user writes in their own words, in any order and language, with @ mentions, links or paths. `key=value` also works. Example: `/analyze-gap report @login-analysis.md ; code = @web and @api`

1. Work out the input from what the user wrote.
   | Input | How to recognize it | Required |
   |---|---|---|
   | Analysis report → `report` | the `-analysis.md` file from `/analyze-req` | yes. If missing, list the `qe-reports/*-analysis.md` files to choose from |
   | Code → `code` | one or more mentioned folders or repos, unless the user calls it something else; separate several with commas | no, default is the open workspace |
   | Requirement → `req` | words such as "requirement", "REQ", "spec", "user story", "yêu cầu"; a Jira link | no |
   | Solution design → `sd` | words such as "solution design", "SD", "technical design", "thiết kế", or `sd` in the file name | no |
   | Figma → `figma` | a figma.com link | no |
   | Focus area → `focus` | "only the password reset part", "chỉ phần ..." | no |
   | Output file → `out` | "save it as ..." | no |
   - If the user typed only the command, reply with one line: "Mention the analysis report and the code folder." Then wait.
   - Decide from the user's words, the file name and the link. Do not open a file to find out what it is. If a file could be two things, or nothing says what it is, ask one short question; never guess.
   - If something required is missing, ask for everything that is missing in one message and wait. Do not ask about the optional inputs.
   - Talk to the user in the language they use: also translate the fixed texts below and what the subagent returns, without changing the content. The files stay in English.
   - When the input is complete, tell the user in one line what you will use for what, including the focus area and other wishes, then continue without waiting: "Report: `login-analysis.md`. Code: `web`, `api`."
2. Choose the model
   - If a model was already chosen earlier in this chat (also by `/analyze-req`), reuse it.
   - Otherwise ask: "Which model should I use for the gap analysis?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer. Ask it together with any question from step 1.
   - Use that exact model for every subagent launch in this chat. Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
3. If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect the Figma MCP server (Cursor Settings > MCP).
4. Launch `huong-gap-analyst` with the chosen model and this prompt: `PHASE 1` + the input from step 1, one `key=value` per line, with paths and links instead of @ mentions, plus `note=` for any other wish in the user's own words. Keep the subagent ID.
5. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` first. For no source code, ask which folder or repo has the code.
6. Show the concerns as is and ask the user to answer by number ("skip" is fine). With no concerns, ask "No concerns found. Finalize the gap report?". Wait for the answer.
7. Resume the same subagent (same model) with `PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the gap report path, the concerns and the answers.
8. Show the final summary as is and link the report. Do not open or repeat the report unless asked. Tell the user it can be passed to `/write-tsc-ui` and `/write-tsc-api` as `gap=<file>`.
