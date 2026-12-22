# <Feature> – Early bug report
Status: DRAFT | FINAL

| Input | Value |
|---|---|
| Analysis report | <path> |
| Code | <folder> (<branch>@<commit>, + uncommitted changes) – one row per folder |
| Scope | whole feature / focus area / files changed since <base> |
| Method | Code reading only. Nothing was run. |

Confirmed decisions (phase 2):
- C1: <concern> → <user's answer>

## 1. Bugs
Most severe first.

| ID | Severity | Confidence | Requirement | Bug | Location |
|---|---|---|---|---|---|

### BUG-1 <what goes wrong, for whom or when>
- **Requirement:** REQ-1/AC2 – <what it says>
- **Code:** `<path/file.ext:line>` – <what it does>, with the lines that matter (max 10)
- **Example:** <exact input or starting state> → expected <result>, code gives <result>
- **Ruled out:** <where you looked for a guard and found none>; for `Likely`: <what you could not see>
- **How to confirm:** <steps or request to run, with exact values>
- **Fix hint:** <one line, no patch>

## 2. Not implemented
No code found for these. They may still be in progress.

| Criterion | What is missing | Searched for |
|---|---|---|

## 3. To confirm
The code decides something the requirement does not say.

| ID | Question | What the code does | Location | Criterion |
|---|---|---|---|---|

## 4. Traceability
Result: `Matches` (read, no difference found), `Bug`, `Not implemented`, `To confirm`, `Not checked`.

| Criterion | Summary | Code | Result | Note |
|---|---|---|---|---|

## 5. Not checked
| Area | Why |
|---|---|

## 6. Fixed since last run
Only when the report is updated.

| ID | Bug | Fixed at |
|---|---|---|
