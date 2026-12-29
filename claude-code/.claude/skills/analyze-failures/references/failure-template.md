# Failed tests – <run date and time>
Status: DRAFT | FINAL

## Inputs
| Source | Location | Note |
|---|---|---|
| Run | <facts file> | <failed, passed on a retry, passed, all>; tests without a recording |
| Requirement / test cases | | or "not given" |
| Run again | <number of tests, result> | or "not run again" |

Confirmed decisions (phase 2):
- D1: <concern> → <user's answer>

## Summary
| Group | Tests | Causes |
|---|---|---|

| Test | Group | Why | Next step |
|---|---|---|---|

One row per failed test, real bugs first. "Test" is the Test ID, or the title if it has none. "Why" is one short sentence. "Next step" names the bug ID or who does what.

Leave out the sections below that are empty. Inside a table, write `|` as `\|`.

## 1. Real bugs
Highest severity first. One table per bug, also if several tests found it.

### BUG-1: <what goes wrong for the user, and when>
| Field | Content |
|---|---|
| Severity | |
| Details | <what is wrong> |
| Related requirement | <REQ/AC ID>: "<text>", or the test case or decision that says what is right |
| Found by | <Test IDs> |
| Steps to reproduce | 1. <setup and test data> 2. <action on the screen or API> 3. <where to look> |
| Expected result | |
| Actual result | <exact value, message, status or screen> |
| Seen in | <page or endpoint>, step "<step>", <call and answer if it shows the bug> |
| Screenshot | `<run>-failures/<file>` |

## 2. Script problems
| Test | Where (`file:line`) | Problem | Proof | Suggested fix |
|---|---|---|---|---|

## 3. Flaky tests
| Test | What failed first | Passed on | Likely reason | Suggestion |
|---|---|---|---|---|

## 4. Test data
| Test | Precondition | Proof that it was not true | How to make it true |
|---|---|---|---|

## 5. Environment
| What did not work | Tests | Proof | Who or what to check |
|---|---|---|---|

## 6. Not clear
| Tests | Question | What is known | What would decide it |
|---|---|---|---|

## 7. Known bugs
| Test | Issue | Same failure as described? |
|---|---|---|
