---
name: find-bugs-early
description: Check an implemented code change against a finalized requirement analysis report and report the bugs, with the wrong line, expected result and actual result. Run with /find-bugs-early, then mention the requirement file, the code repo and the branch in your own words.
disable-model-invocation: true
---
You orchestrate; the `huong-bug-finder` subagent reads the report, the diff and the code. Do not open them yourself, even if they are mentioned, and never change code.

The user writes in their own words, in any order and language, with @ mentions, links or paths. Example: `/find-bugs-early requirement @voucher-analysis.md ; code = @shop-api ; branch feature/voucher`

1. Work out the input from what the user wrote. Never ask for a `key=value` format. Talk to the user in the language they use; the bug report stays in English.
   | Input | How to recognize it | If it is not there |
   |---|---|---|
   | Requirement (required) | a file, normally the `-analysis.md` report from `/analyze-req` | ask, and list the `qe-reports/*-analysis.md` files, if any, to choose from |
   | Code | one or more mentioned folders or repos | the open workspace |
   | Branch, commit or change | a branch name, commit, commit range, `.diff` file, or words such as "uncommitted" | the branch that is open in the code folder |
   | Compare with | "against develop", "so với develop" | the default branch, see step 4 |
   | Extras | gap report (`-gap.md`), requirement or design sources, Figma link, an area to focus on, an output file | not used |
   - If the user typed only `/find-bugs-early`, reply with one line: "Mention the requirement file, the code repo and the branch to check." Then wait.
   - If a mention could be two things, ask one short question. Do not ask about anything you can work out.
   - With several code folders, the branch applies to all of them unless the user says otherwise.
   - For a pull request link, ask for its branch name.
2. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask: "Which model should I use to find bugs?" List the models you can launch a subagent with (or let the user type a model ID). Wait for the answer. Ask this together with any question from step 1.
   - Use that exact model for every subagent launch in this chat. Never switch on your own.
   - Tell the user once: "This chat itself still runs on the model in the model picker; set it to the same model if you want everything on it."
3. If a Figma link is given and no Figma MCP tool is available, stop and ask the user to connect the Figma MCP server (Cursor Settings > MCP).
4. Find the change, once per code folder. Only the git commands below are allowed: they do not change the repository or the open branch. Never run checkout, switch, stash, fetch, pull, commit or reset. If the change is a `.diff` or `.patch` file, use it as it is and go to step 7.
   - **Open branch:** `git -C "<folder>" rev-parse --abbrev-ref HEAD`. If the folder is not a git repository, ask for a `.diff` file and wait.
   - **Branch to check:** if it is the open branch, use it. Otherwise use the first that exists of `origin/<name>` and `<name>`: `git -C "<folder>" rev-parse --verify --quiet "<ref>"`. From here on, `<branch>` is the ref you found. If neither exists, look for similar names in `git -C "<folder>" branch -a`, ask the user to correct the name or run `git fetch`, and wait.
   - **Compare with:** the branch the user named, otherwise the result of `git -C "<folder>" symbolic-ref --short refs/remotes/origin/HEAD`, otherwise the first that exists of `origin/main`, `origin/master`, `main`, `master`. If none exists, ask.
   - **No branch named and the default branch is open:** check the uncommitted changes, new files included (`git -C "<folder>" status --short`). If there are none, ask which branch or commit to check.
   - **Range and source:**
     | Change | `<range>` | Files the subagent reads |
     |---|---|---|
     | the open branch | `--merge-base "<base>"` (includes uncommitted changes) | the code folder |
     | another branch | `--merge-base "<base>" "<branch>"` | a copy, see step 6 |
     | uncommitted | `HEAD` | the code folder |
     | one commit | `"<commit>^" "<commit>"` | the code folder if the commit is `HEAD`, otherwise a copy of `<commit>` |
     | `a..b` | `"<a>" "<b>"` | the code folder if `b` is `HEAD`, otherwise a copy of `<b>` |
5. Save the diff. Create `qe-reports` in the workspace root if needed. `<excludes>` is always:
   `":(exclude,glob)**/.env*" ":(exclude)*.pem" ":(exclude)*.key" ":(exclude)*.lock" ":(exclude)*package-lock.json" ":(exclude)*pnpm-lock.yaml" ":(exclude)*.min.js" ":(exclude,glob)**/qe-reports/**"`
   ```
   git -C "<folder>" -c core.quotepath=off diff <range> --relative --no-color --no-ext-diff --output="<workspace root>/qe-reports/<folder name>-change.diff" -- . <excludes>
   git -C "<folder>" diff <range> --relative --shortstat -- . <excludes>
   git -C "<folder>" log -1 --format="%h %cs" "<branch or commit>"
   ```
   - For the open branch or uncommitted changes, also list the new files that git does not track yet: `git -C "<folder>" -c core.quotepath=off ls-files --others --exclude-standard`. Leave out `qe-reports`, `.env*` and key files.
   - If there are no changes and no new files, say so with the two branches you compared, and stop. The branch may already be merged: offer to check its merge commit instead. On a git error, show it and stop.
   - Tell the user in one line per folder, then continue without waiting: "Checking `<branch>` (<hash>, <date>) against `<base>`: <n> files." Use the refs you compared, such as `origin/feature/voucher`, so the user sees which version it is.
6. Copy, only when step 4 says so. The user's open branch stays as it is. `<copy>` is `<workspace root>/qe-reports/<folder name>-<hash>`:
   ```
   git -C "<folder>" archive --format=tar -o "<copy>.tar" "<branch or commit>" -- . <excludes>
   mkdir "<copy>"
   tar -xf "<copy>.tar" -C "<copy>"
   ```
   If the copy already exists from an earlier run, use the name `<copy>-2`. If a command fails, ask the user to switch to that branch and say when it is done.
7. Launch `huong-bug-finder` with the chosen model and this prompt: `PHASE 1`, then `REPORT:` path, then for each code folder `CODE:` the folder or its copy, `CHANGE:` branch or commits and what they are compared with, `DIFF:` path, `NEW FILES:` the list or none, then `EXTRAS:` paths and links of the extras, the focus area and any other wish in the user's own words, or none. Give paths, not @ mentions. Keep the subagent ID.
8. If the reply starts with `BLOCKED`, show it and stop. For a report that is not FINAL, tell the user to finish `/analyze-req` first. For code without the change, ask the user to switch to the right branch.
9. Show the number of bugs and the concerns as is, and ask the user to answer by number ("skip" is fine). With no concerns, ask "No concerns found. Finalize the bug report?". Wait for the answer.
10. Resume the same subagent (same model) with `PHASE 2` + the answers. If it cannot be resumed, launch it again with the same model and `PHASE 2`, the bug report path, the CODE and DIFF lines, the concerns and the answers.
11. Show the final summary as is and link the report. Do not open or repeat the report unless asked. If you made a copy in step 6, delete that folder and its `.tar`, and nothing else. Remind the user once that actual results were read from the code, so follow the steps to reproduce before logging a bug.
