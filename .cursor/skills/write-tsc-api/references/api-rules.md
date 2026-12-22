# API test case rules

Sections: one `##` per endpoint, titled `POST /path`, plus one for flows that call several endpoints. If the SD does not give an endpoint's method, path, fields or codes, that is a concern.

Cover per endpoint, when the sources describe it
- Success: status code, response fields and types, data created or changed
- Request fields: missing, null, empty, wrong type, format, boundary (min-1, min, max, max+1), unknown value
- Business rules: every combination that gives a different result, including the full data sets the UI cases leave out
- Authentication and permission: no token, expired token, wrong role, another user's record
- Not found, conflict or duplicate, repeated request
- Dependencies: timeout or error from a connected system, and what is stored or rolled back
- Lists: paging, sorting, filters, empty result
- Performance or security limits only if REQ or SD gives a number or rule
- Regression on APIs and data listed under "Impact on existing features"

Writing steps
- Request step: method, path, headers that matter and body, e.g. ``Send `POST /api/login` with body `{"username":"user01","password":"Wrong@123"}` ``. Write `<token of role X>` for tokens; never a real secret.
- Expected result: status code first, then the fields to assert with exact values, e.g. ``Status `401`; `error.code` = `INVALID_PASSWORD` ``.
- Check stored data through another API call when one exists. If only a database or log can show it, say so and use `Partially automation` or `Manual` with the reason.
- Put setup calls in Precondition, not in the steps, unless they are what is tested.
