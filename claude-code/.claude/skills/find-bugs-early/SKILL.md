---
name: find-bugs-early
description: Check an implemented code change against a finalized requirement analysis report and report the bugs, with the wrong line, expected result and actual result. Run with /find-bugs-early followed by the report, code folder and change.
argument-hint: report=<analysis file> [code=<folder>[,<folder>]] [change=<branch|commit|a..b|uncommitted|file.diff>] [base=<branch>] [gap=<gap report>] [req=<link|folder>] [sd=<link|folder>] [figma=<link>] [focus=<area>] [out=<file>]
disable-model-invocation: true
---
You orchestrate; the `huong-bug-finder` subagent reads the report, the diff and the code. Do not read them yourself, and never change code.

Input: $ARGUMENTS

Accepted (any order): `report=<analysis file> code=<folder>[,<folder>] change=<branch|commit|commit..commit|uncommitted|file.diff> base=<branch> gap=<gap report> req=<link|folder> sd=<link|folder> figma=<link with node-id> focus=<area> out=<file>`

1. Check the input: only `report` is required. If it is missing, ask for it and wait. Without `code`, the open workspace is used. Without `change`, the current branch is used. For a pull request link, ask for its branch name.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to find bugs?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-bug-finder` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
3. If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect it (`/mcp`).
4. Save the change to a file, once per code folder. Only the git commands below are allowed: they do not change the repository. Never run checkout, switch, stash, fetch, pull, commit or reset.
   - If `change` is a `.diff` or `.patch` file, use it as it is and go to step 5.
   - `git -C "<folder>" rev-parse --abbrev-ref HEAD` gives the current branch. If the folder is not a git repository, ask for a `.diff` file and wait.
   - If `change` is a branch, `git -C "<folder>" rev-parse HEAD "<change>"` must print the same commit twice. If not, ask the user to switch to that branch (or pull it) and say when it is done, because the subagent reads the files in the folder.
   - Base branch, for a branch only: use `base`. Without it, use the result of `git -C "<folder>" symbolic-ref --short refs/remotes/origin/HEAD`; if that fails, ask. If it is the same as the branch being checked, ask which base branch, commits or uncommitted changes to check.
   - Create the folder `qe-reports` in the workspace root if needed, then run one command, with an absolute path for the output:
     ```
     git -C "<folder>" -c core.quotepath=off diff <range> --relative --no-color --no-ext-diff --output="<workspace root>/qe-reports/<folder name>-change.diff" -- . ":(exclude,glob)**/.env*" ":(exclude)*.pem" ":(exclude)*.key" ":(exclude)*.lock" ":(exclude)*package-lock.json" ":(exclude)*pnpm-lock.yaml" ":(exclude)*.min.js" ":(exclude,glob)**/qe-reports/**"
     ```
     | change | `<range>` |
     |---|---|
     | branch, or not given | `--merge-base "<base>"` (also includes changes that are not committed yet) |
     | `uncommitted` | `HEAD` |
     | one commit | `"<commit>^" "<commit>"` |
     | `a..b` | `"<a>" "<b>"` |
   - For a branch or `uncommitted`, list the new files that git does not track yet: `git -C "<folder>" -c core.quotepath=off ls-files --others --exclude-standard`. Leave out `qe-reports`, `.env*` and key files.
   - If the diff is empty and there are no new files, say so with the branch and base you used, and stop. On a git error, show it and stop.
5. Launch `huong-bug-finder` with the chosen model and this prompt: `PHASE 1` + the user's input exactly as written + for each code folder: `CODE:` folder, `CHANGE:` branch or commits and base, `DIFF:` path, `NEW FILES:` the list or none.
6. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` first. For a folder without the change, ask the user to switch to the right branch.
7. Show the number of bugs and the concerns as is, and ask the user to answer by number ("skip" is fine). With no concerns, ask "No concerns found. Finalize the bug report?". Wait for the answer.
8. Launch the subagent again with the same model and `PHASE 2`, the bug report path, the CODE and DIFF lines, the concerns and the answers.
9. Show the final summary as is and link the report. Do not open or repeat the report unless asked. Remind the user once that actual results were read from the code, so follow the steps to reproduce before logging a bug.
