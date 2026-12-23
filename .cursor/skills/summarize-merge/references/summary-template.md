# <branch>: what changed
Range: <old>..<new> | Found: <date> | <merges, commits, files>

Read from the code change only. Nothing was run.

## In short
- <max 3 bullets: what a user or API caller will notice>

## What changed
One row per behaviour, not per file. Most important first. Inside a table, write `|` as `\|`.
| # | Area (screen, API, job) | Before → now | Came from (branch or commit, author) | Where |
|---|---|---|---|---|

Changes without a visible effect (refactoring, tests, build): <one line, or none>

## Retest
| Priority (High/Medium/Low) | What to test | Why (row in "What changed") |
|---|---|---|

## Before you test
- <database migration, new or changed setting or environment variable, new dependency, feature flag, test data that must change; or "Nothing found">

## Not clear
- <question for the developer, with file and line in the diff; or "None">
- Not read: <files and why; or "none">
