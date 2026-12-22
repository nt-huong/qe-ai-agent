# Test case file layout

The converter scripts read this layout, so keep the headings, column names and column order exactly.

```
# <Feature>: UI test cases            (or: API test cases)

Status: DRAFT | FINAL
Source: <analysis report file>

## <Section>

| Test ID | Test name | Test step | Expected result | Priority | Business cover | Automation type | Precondition | Test data | Cleanup |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UI-LOGIN-001 | Verify error "Invalid password" displays on Login screen when password is wrong | 1. Open the Login screen | Login screen is displayed | High | User is told why login fails (REQ-1/AC2) | Automation | Active user `user01` exists | `user01` / `Wrong@123` | Reset failed login count |
|  |  | 2. Enter `user01` in "Username" and `Wrong@123` in "Password" | Username is shown and password is masked |  |  |  |  |  |  |
|  |  | 3. Click "Log in" | Error "Invalid password" is displayed and user stays on Login screen |  |  |  |  |  |  |

## Coverage

| Criterion | Summary | Test cases |
| --- | --- | --- |
| REQ-1/AC2 | Error for wrong password | UI-LOGIN-001 |
| REQ-1/AC3 | Lock after 5 failures | No test |

## Open questions                      (only if some remain)

| ID | Question | Affected test cases |
| --- | --- | --- |
```

Rows
- One row per step. The first row of a case has every column; the next rows have only Test step and Expected result, other cells stay empty.
- Every row has all 10 cells. Write a pipe inside a cell as `\|` and a line break as `<br>`. Put exact values, JSON and code in backticks.

Columns
- Test ID: `UI-<AREA>-001` or `API-<AREA>-001`, unique in the file. Never renumber existing IDs when you update a file.
- Test name: says the purpose. "Verify <what> <result> on <screen or endpoint> when <condition>".
- Test step: numbered, one action per step, with the exact element or request and the exact value. No "check that it works".
- Expected result: one observable result for every step (text, state, status code, field value, stored data).
- Priority: `High`, `Medium` or `Low`, from the scenario priority in the report.
- Business cover: short summary of every requirement the case covers, with the IDs in brackets, e.g. `(REQ-1/AC2, REQ-3/AC1)`.
- Automation type: `Automation`, `Manual: <reason>` or `Partially automation: <which steps are manual and why>`. Use Manual only when a script cannot judge the result or reach the system.
- Precondition: user role, starting state, flags or config. Test data: exact values. Cleanup: what to reset so the test can run again. Write `None` when empty.

Cases
- Each case runs on its own, in any order, and checks one purpose. Cases that differ only in data are one case per result, with the values listed in Test data.
- Cover the positive path first, then negative, boundary (min-1, min, max, max+1), permission and regression.
- Coverage lists every acceptance criterion in the report. For one that the other file covers (UI or API) or that has no test, write `No test` and give the reason in Summary.
