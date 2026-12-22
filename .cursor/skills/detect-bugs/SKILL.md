---
name: detect-bugs
description: Find bugs early by comparing the source code of a feature with its finalized requirement analysis report, before testing starts. Run with /detect-bugs followed by the report and the code folders.
disable-model-invocation: true
---
You orchestrate; the `huong-bug-detector` subagent does the reading. Do not read the report, requirement, SD or code yourself.

Input after `/detect-bugs` (free text, any order): `report=<analysis file> code=<folder>[,<folder>] base=<branch> req=<file|folder> sd=<file|folder> focus=<area> out=<file>`

1. Check the input: `report` and `code` are required. If one is missing, ask for it and wait. `code` must be one or more local folders; for a repository link, ask the user for the folder of their local clone. `req` and `sd` are optional and must be local too; if they are links, leave them out and say that the notes file from `/analyze-req` is used instead.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by `/analyze-req`), reuse it.
   - Otherwise ask: "Which model should I use to look for bugs?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer.
   - Use that exact model for every subagent launch in this chat. Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
3. Get the revision of each code folder with read-only git commands, one command at a time. Skip this step for a folder that is not in a git repository.
   - `git -C <folder> rev-parse --abbrev-ref HEAD`, `git -C <folder> rev-parse --short HEAD`, and `git -C <folder> status --short -- .` to see if there are uncommitted changes.
   - Only if `base` is given: `git -C <folder> merge-base <base> HEAD`, then `git -C <folder> diff --name-only --relative <that commit> -- .`, plus `git -C <folder> ls-files --others --exclude-standard -- .` for new files. If the branch is unknown or no file changed, tell the user and ask how to continue.
   - Never check out, pull, fetch, stash or change anything.
4. Phase 1: launch `huong-bug-detector` with the chosen model and this prompt: `PHASE 1` + the user's input exactly as written + `Revision: <branch>@<commit>` per folder (add `+ uncommitted changes` if there are any) + `Changed files:` and the list, if `base` is given. Keep the subagent ID.
5. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` first.
6. Show the counts and top bugs as is. If there are concerns, show them as is and ask the user to answer by number ("skip" is fine). Wait. Then resume the same subagent (same model) with `PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model, `PHASE 2`, the bug report path, the code folders, the concerns and the answers. With no concerns, the report is already final.
7. Show the final summary as is and link the report. Do not repeat the report in chat, and do not fix the code unless the user asks.
