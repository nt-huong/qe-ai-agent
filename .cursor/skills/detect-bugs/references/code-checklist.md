# Code checklist (per acceptance criterion)

Use only the points that fit the criterion. Each point asks: does the code do what the requirement says?

Values and boundaries
- Limits: `>` or `>=`, min and max included or not, off by one, length counted in characters or bytes
- Format: pattern anchored at both ends, upper/lower case, spaces trimmed, special characters, empty, null and missing handled separately
- Defaults, units, currency and number of decimals

Business rules
- Every condition of the rule is present, joined with the right AND/OR, in the right order
- Calculations: formula, rounding method and moment, result below zero, cap or maximum applied. Money in floating point: work out an amount that lands on half a cent, and look at the value that is returned
- Dates: time zone, last day included or not, start date checked as well as end date
- Every value of a status or type is handled, and unknown values too

Results
- Status code, error code, message text and response fields are exactly those in the requirement
- The right error wins when several apply
- UI: field, button, message, and the loading, empty, error and disabled states exist

Permission
- The server checks login and role, not only the UI
- A user cannot read or change another user's record by changing an ID

State and data
- Allowed status changes only; nothing is changed when the request is refused
- Several writes succeed or fail together; the total, stock or counter is updated with them
- The same request twice, a double click, or two users at once: duplicates, limits passed, lost updates
- A failed update, delete or lookup is noticed (zero rows, null, not found)

Failure
- Errors that are caught and ignored, or answered as success
- Missing `await` or unhandled async error; timeout or error of a connected system
- What stays stored after a failure halfway

Between layers
- Field names, types, enum values and date formats agree between UI, API and database
- The UI handles every error the API returns
- New table, column, config or flag has its migration or default in every environment listed

Existing features ("Impact on existing features" in the report)
- Every caller of a changed function, API, table or enum still works
- Old data without the new field still works

Severity
- Blocker: the main flow fails, or money, data or access is wrong in normal use
- Major: an acceptance criterion is not met in a negative, boundary or less common case
- Minor: wording, cosmetics, or a small difference with no effect on the result

Not tied to a criterion
- Report it only if the feature's own code crashes, loses data or exposes data for an input a real user can send. Write `No criterion` as the requirement and say what happens.
