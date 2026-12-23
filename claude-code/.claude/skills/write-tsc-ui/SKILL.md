---
name: write-tsc-ui
description: Write UI test cases from a finalized requirement analysis report, as .md, .html and Excel files. Run with /write-tsc-ui, then mention the inputs in your own words.
argument-hint: report @file ; requirement @file or folder ; SD @file ; figma <link>
disable-model-invocation: true
---
You orchestrate; the `huong-write-testcases` subagent reads the documents and writes the test cases. Do not read the report, requirement, SD, Figma, the test case file or any code yourself.

The user writes in their own words, in any order and language, with @ mentions, links or paths. `key=value` also works. Example: `/write-tsc-ui report @login-analysis.md ; requirement @docs/login ; SD @login-sd.pdf ; figma <link>`

Input: $ARGUMENTS

1. Work out the input from what the user wrote.
   | Input | How to recognize it | Required |
   |---|---|---|
   | Analysis report → `report` | the `-analysis.md` file from `/analyze-req` | yes. If missing, list the `qe-reports/*-analysis.md` files to choose from |
   | Requirement → `req` | words such as "requirement", "REQ", "spec", "user story", "yêu cầu"; a Jira link | yes |
   | Solution design → `sd` | words such as "solution design", "SD", "technical design", "thiết kế", or `sd` in the file name | yes |
   | Figma → `figma` | a figma.com link | yes |
   | Gap report → `gap` | the `-gap.md` file from `/analyze-gap` | no |
   | Focus area → `focus` | "only the password reset part", "chỉ phần ..." | no |
   | Output file → `out` | "save it as ..." | no |
   - If the user typed only the command, reply with one line: "Mention the analysis report, the requirement, the solution design and the Figma link." Then wait.
   - Decide from the user's words, the file name and the link. Do not open a file to find out what it is. If a file could be two things, or nothing says what it is, ask one short question; never guess.
   - If something required is missing, ask for everything that is missing in one message and wait. Do not ask about the optional inputs.
   - Talk to the user in the language they use: also translate the fixed texts below and what the subagent returns, without changing the content. The files stay in English.
   - When the input is complete, tell the user in one line what you will use for what, including the focus area and other wishes, then continue without waiting: "Report: `login-analysis.md`. Requirement: `docs/login`. SD: `login-sd.pdf`. Figma: node 12-345."
2. Choose the model
   - If a model was already chosen earlier in this chat (also by `/analyze-req`), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to write the test cases?" options: sonnet, opus, haiku, fable. Wait for the answer. Ask it together with any question from step 1.
   - Pass that model in the `model` parameter of every `huong-write-testcases` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect it (`/mcp`).
4. Launch `huong-write-testcases` with the chosen model and this prompt: `MODE UI, PHASE 1` + the input from step 1, one `key=value` per line, with paths and links instead of @ mentions, plus `note=` for any other wish in the user's own words.
5. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` (or `/analyze-gap` for the gap report) first.
6. If there are concerns, show them as is and ask the user to answer by number ("skip" is fine). Wait. Then launch the subagent again with the same model and `MODE UI, PHASE 2`, the file path, the concerns and the answers.
7. Convert the file. The scripts are in `.claude/skills/write-tsc-shared/` (or `~/.claude/skills/write-tsc-shared/`). Use `python`, or `py` / `python3` if that is not found:
   ```
   python .claude/skills/write-tsc-shared/md_to_html.py <file.md>
   python .claude/skills/write-tsc-shared/md_to_xlsx.py <file.md>
   ```
   - If the scripts are in the user folder, run them with its full path in quotes, never `~`: on Windows `"C:\Users\<name>\.claude\skills\write-tsc-shared\md_to_html.py"` (get the folder from `$env:USERPROFILE`), on macOS/Linux `"$HOME/.claude/skills/write-tsc-shared/md_to_html.py"`.
   - On `ERROR` or `WARNING` lines, launch the subagent with the same model and `MODE UI, FIX`, the file path and those lines, then run both scripts again. Do this at most twice, then show what is left.
   - If Python is not installed, say so, give the two commands to run later, and still deliver the .md. Do not write the .html or .xlsx by hand.
8. Show the subagent's final summary as is, and link the .md, .html and .xlsx. Do not repeat the test cases in chat.
