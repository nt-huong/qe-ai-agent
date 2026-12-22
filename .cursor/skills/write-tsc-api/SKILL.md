---
name: write-tsc-api
description: Write API test cases from a finalized requirement analysis report, as .md, .html and Excel files. Run with /write-tsc-api followed by the report, requirement, solution design links or folders.
disable-model-invocation: true
---
You orchestrate; the `huong-write-testcases` subagent reads the documents and writes the test cases. Do not read the report, requirement, SD, Figma, the test case file or any code yourself.

Input after `/write-tsc-api` (free text, any order): `report=<analysis file> gap=<gap report> req=<link|folder> sd=<link|folder> figma=<link with node-id> focus=<area> out=<file>`

1. Check the input: `report`, `req` and `sd` are required; `figma` is optional. `gap` (the report from `/analyze-gap`) is always optional. If a required one is missing, ask for it and wait.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by `/analyze-req`), reuse it.
   - Otherwise ask: "Which model should I use to write the test cases?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer.
   - Use that exact model for every subagent launch in this chat. Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
3. If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect the Figma MCP server (Cursor Settings > MCP).
4. Launch `huong-write-testcases` with the chosen model and this prompt: `MODE API, PHASE 1` + the user's input exactly as written. Keep the subagent ID.
5. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` (or `/analyze-gap` for the gap report) first.
6. If there are concerns, show them as is and ask the user to answer by number ("skip" is fine). Wait. Then resume the same subagent (same model) with `MODE API, PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model, the file path, the concerns and the answers.
7. Convert the file. The scripts are in `.cursor/skills/write-tsc-shared/` (or `~/.cursor/skills/write-tsc-shared/`). Use `python`, or `py` / `python3` if that is not found:
   ```
   python .cursor/skills/write-tsc-shared/md_to_html.py <file.md>
   python .cursor/skills/write-tsc-shared/md_to_xlsx.py <file.md>
   ```
   - If the scripts are in the user folder, run them with its full path in quotes, never `~`: on Windows `"C:\Users\<name>\.cursor\skills\write-tsc-shared\md_to_html.py"` (get the folder from `$env:USERPROFILE`), on macOS/Linux `"$HOME/.cursor/skills/write-tsc-shared/md_to_html.py"`.
   - On `ERROR` or `WARNING` lines, resume the subagent with `FIX` + those lines, then run both scripts again. Do this at most twice, then show what is left.
   - If Python is not installed, say so, give the two commands to run later, and still deliver the .md. Do not write the .html or .xlsx by hand.
8. Show the subagent's final summary as is, and link the .md, .html and .xlsx. Do not repeat the test cases in chat.
