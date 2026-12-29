# Sorting rules

Go through the groups in this order and take the first one whose proof you have.

| Group | Proof you need | Seen for example as |
|---|---|---|
| Known bug | An `Issue` annotation on the test | The test fails at its own check. If it already fails before that, such as at sign-in, sort it by what happened. |
| Environment | Something outside the test and the feature did not work | `no connection`, `ERR_NAME_NOT_RESOLVED`, 502, 503 or 504, "not available", sign-in or database down, the same failed call in tests of different features |
| Flaky | The same test passed on a retry or a re-run, and nothing was changed | "PASSED on a retry", "Run again: PASSED" |
| Test data | The precondition was not true when the test started | 404, 409 or 422 with a message about the record, "already used", "expired", an empty list, a locked or expired test user |
| Script problem | The app shows the right thing, but the test looks for it, waits for it or checks it in the wrong way | The element is there under another ID or name, the locator matches several elements, an error in the test code, an expected value that the requirement does not support |
| Real bug | The step, the locator and the data are right, and the app gives another result than the requirement or test case | A wrong value, message, status or screen, and the call or the page shows the same wrong value |
| Not clear | None of the above can be proven | Ask, and say what is missing |

How to decide the hard cases
- **Where does the expected value come from?** A real bug needs a source outside the check itself: the requirement, the test case, a confirmed decision, or a test title or step that states the result ("a 10 % voucher lowers the total": 100.00 must become 90.00). If only the check in the spec says so, it is "Not clear", and you ask: "The page shows X, the test expects Y. Which one is right?"
- **Server error (5xx).** 502, 503, 504 and "not available" are environment. A 500 that comes back each time for one action only, while the rest of the app works, points to a real bug: ask if you have no more proof.
- **401 and 403.** Every test: environment or the test user. One role or one feature: compare with the requirement, it can be a real bug.
- **Element not found.** Look at "Similar elements" and search the page text for the word on it.
  - Found under another ID, role or name: script problem. Name the old and the new one.
  - The page is another one than expected, or shows an error message: the cause is before this step. Sort that.
  - Nowhere on the right page: removed, renamed, or a bug. Ask, unless the requirement decides it.
- **Element there but not usable** (covered, disabled, not visible): the requirement or the page says why. A dialog or cookie bar the test does not close is a script problem. A button that must be enabled is a real bug.
- **Out of time.** Look for what the page was waiting for. A slow or missing answer in the calls is environment. If the page was ready and only the test waited for something else, it is a script problem.
- **Failed in a hook or fixture:** the test itself never ran. It is environment, test data or a script problem, not a real bug of the feature in the title.
- **Failed calls that do not matter:** calls to other hosts, such as statistics, and calls that also fail in passed tests are no proof.
- **Flaky is not harmless.** Compare the failed try with the one that passed and write the likely reason: a slow answer, an animation, shared data, order of tests. If the app itself shows a wrong value for a moment, say so: it can be a real bug.
- **Tests without a recording:** you have only the error text and a screenshot. Sort them only if that is enough.

Severity of a real bug
- Blocker: a main flow does not work, or money, data or access is wrong
- Major: a requirement or an existing flow gives a wrong result in a realistic case
- Minor: wording, cosmetics, or a rare case with a simple way around
