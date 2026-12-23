# <Feature> – Early bug report
Status: DRAFT | FINAL

## Inputs
| Source | Location | Note |
|---|---|---|
| Analysis report | | |
| Gap report | | or "not given" |
| Code | <folder(s)> | |
| Change | <branch or commits, compared with base> | number of files; files not checked |

Actual results were read from the code. Nothing was run.

Confirmed decisions (phase 2):
- D1: <concern> → <user's answer> (cite as D1, D2… in the bugs)

## Summary
| ID | Severity | Type (Wrong/Missing/Not handled/Regression) | Title | REQ | Wrong line |
|---|---|---|---|---|---|

Requirement coverage:
| REQ / AC | Result (OK in code / Bug / Not implemented / Question / Not checked) | Proof or bug ID |
|---|---|---|

## 1. Bugs
Highest severity first. One table per bug. Inside a table, write `|` as `\|`, also in quoted code.

### BUG-1: <what goes wrong, and when>
| Field | Content |
|---|---|
| Severity | |
| Details | <what is wrong and why it happens> |
| Related requirement | <REQ/AC ID>: "<text of the requirement or confirmed decision>". For a regression: the existing behaviour and its `file:line` |
| Wrong code line | `path/file.ext:line`: `<that line>`. For missing code: where it should be, marked "missing" |
| Steps to reproduce | 1. <setup and test data> 2. <action on the screen or API> 3. <where to look> |
| Expected result | <from the requirement> |
| Actual result | <exact value, message, status or screen the code gives> |

## 2. Changes without a requirement
| Change | `file:line` | Effect | Question |
|---|---|---|---|

## 3. Open questions
| ID | To (BA/Dev/Design) | Question | REQ | `file:line` | Could become a bug if |
|---|---|---|---|---|---|

## 4. Not implemented / not checked / outside this change
- Not implemented in this change: REQ-… – searched for: <words>
- Not checked: <what> – <why>
- Existed before this change: <one line> (`file:line`)
