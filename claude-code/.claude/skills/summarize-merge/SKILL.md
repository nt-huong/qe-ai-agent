---
name: summarize-merge
description: Explain the new code that was merged into a watched branch - what changed, which screens and APIs are affected, and what to retest. Run with /summarize-merge, and optionally name a period, branch or area in your own words.
argument-hint: (optional) period, branch or area in your own words
disable-model-invocation: true
---
Input: $ARGUMENTS

You orchestrate. A script prepares the change, and the `huong-merge-summarizer` subagent reads it. Do not open the diff yourself, and never pull, switch or change code.

The user writes in their own words, in any order and language. Talk to the user in the language they use; the summary file stays in English. Examples: `/summarize-merge`, `/summarize-merge everything since Monday, only the voucher part`.

1. Work out the input. Nothing is required.
   | Input | Option | If it is not there |
   |---|---|---|
   | Period: "today", "since Monday" | `--since YYYY-MM-DD` | the code in the latest notice |
   | "What will I get when I pull", "since my last pull" | `--from local` | |
   | "Since commit abc123" | `--from <commit>` | |
   | Branch | `--watch "<branch>"` | the watched branch |
   | An area to focus on | passed to the subagent | everything |
2. Prepare the change, from the workspace root:
   ```
   bash "$HOME/.huong-merge-watcher/watch_branch.sh" export --out qe-reports <options>
   ```
   - It needs the network. If the sandbox blocks it, ask to run it outside the sandbox.
   - If the script does not exist or prints `NO WATCH`, tell the user to start with `/watch-branch <branch>` and stop. It summarizes only code that arrived after that.
   - If several branches are watched, ask which one.
   - On `NOTHING NEW`, say so and stop. With `--from local` it means that the user's folder is already up to date: offer the latest notice instead.
   - Show a `NOTE` or `WARNING` to the user. On any other error, show it and stop.
3. Choose the model
   - If a model was already chosen earlier in this chat (also by another QE skill), reuse it.
   - Otherwise ask with AskUserQuestion: "Which model should I use to summarize the change?" options: sonnet, opus, haiku, fable. Wait for the answer.
   - Pass that model in the `model` parameter of every `huong-merge-summarizer` launch in this session. Never switch on your own.
   - Tell the user once: "This main session still runs on the model in /model; switch it too if you want everything on it."
4. Tell the user in one line, then continue without waiting: "Summarizing `<branch>` <range>: <CHANGE line>."
5. Launch `huong-merge-summarizer` with the chosen model and this prompt: the `FACTS:`, `DIFF:` (with its number of lines) and `SUMMARY:` lines from the output, and `FOCUS:` the area and any other wish in the user's own words, or none.
6. Show its reply, translated to the user's language without changing the content, and link the summary file. Do not open or repeat the file unless asked.
