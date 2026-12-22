# <Feature> – Code gap analysis
Status: DRAFT | FINAL

## Inputs
| Source | Location | Note |
|---|---|---|
| Analysis report | | change list from section 11, or built from sections 5 and 7 |
| Code | <folder(s)> | branch if known; folders not checked |

Confirmed decisions (phase 2):
- <concern> → <user's answer>

## Summary
| REQ | Type (New/Changed/Removed/Unclear) | What changes | Conflicts | To edit | Gaps | New | Highest severity |
|---|---|---|---|---|---|---|---|

## 1. Current flow
**REQ-1 <name>**: 1. <step> (`file:line`) → 2. <step> (`file:line`) → …

## 2. Conflicts
| ID | Severity | REQ | How it works today | Proof | Requirement says | What happens if we apply the change |
|---|---|---|---|---|---|---|
| CF-1 | | | | `file:line` | | |

## 3. Existing code to edit
| ID | Severity | REQ | Screen/API/rule | Proof | What must change | Other flows that use it and could break |
|---|---|---|---|---|---|---|
| ED-1 | | | | `file:line` | | |

## 4. Gaps (existing cases the requirement does not mention)
| ID | Severity | REQ | Existing case | Proof | What is undefined after the change | Question | To (BA/Dev/Design) |
|---|---|---|---|---|---|---|---|
| GP-1 | | | | `file:line` | | | |

## 5. New parts
| ID | Severity | REQ | What must be built | Searched for | Connects to |
|---|---|---|---|---|---|
| NW-1 | | | | | |

## 6. Flows to retest
| ID | Flow (screen/API/job) | What to check | Because of | Priority (High/Medium/Low) |
|---|---|---|---|---|
| RT-1 | | | CF-1, ED-2 | |

## 7. Open questions
| ID | To | Question | REQ | Blocks |
|---|---|---|---|---|

## 8. Already in the code / not checked
- Already works: REQ-… (`file:line`)
- Not checked: <what> – <why>
