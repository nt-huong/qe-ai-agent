# Bug checklist (per REQ/AC)

1. Wrong: the code does something else than the requirement
- Limit, comparison (`>` or `>=`), calculation, rounding, order of steps, default, date or time zone
- Message, label, status, error code, response field, field type, length, format, required/optional
- Role, permission or ownership check
- Condition with the wrong operator, a wrong variable or a result that is never used

2. Missing: part of the requirement is not done
- An acceptance criterion, field, message, role or channel is left out
- One place is updated, but the same rule elsewhere is not (frontend, backend, job, database, export)
- Data is accepted but not saved, or saved but not returned or shown

3. Not handled: a case the requirement covers fails
- Boundary, empty, null, zero, maximum, duplicate, expired
- Failed call, timeout, or a save that fails halfway
- Same request sent twice or at the same time

4. Regression: the change breaks an existing flow that no requirement changes
- Other callers and readers of the changed function, API, field or status
- Existing records and callers that still use the old format
- Flows in section 5 "Impact" of the analysis report and "Flows to retest" of the gap report

Not a bug
- The requirement is silent, unclear or has an open question on this point: concern.
- A whole REQ has no code in the change: check whether it already worked before. If not, add it to "Not implemented in this change" and ask if it comes later. Do not write one bug per AC.
- The change does something no requirement asks for: section 2, and a concern if users or data can notice it.
- A wrong result that already existed and that this change should not fix: section 4, one line.
- Code style, naming, performance or missing tests without a requirement: leave out.
- Existing tests are not proof. If a changed test expects the wrong result, say so in Details.

Severity
- Blocker: main flow of the requirement does not work, or money, data or access is wrong
- Major: a requirement or an existing flow gives a wrong result in a realistic case
- Minor: wording, cosmetics, or a rare case with a simple way around
