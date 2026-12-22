# Cross-check checklist (per requirement item)

Coverage
- REQ item has a matching SD component/API/flow? Has a matching UI screen/state?
- UI or SD shows behaviour that no REQ item asks for (scope creep)?

Consistency
- Field names, types, lengths, formats, defaults match across REQ / SD / UI?
- Business rules, limits and calculations agree?
- Error messages and codes agree between SD (API) and UI?
- Status/state names and transitions agree?

Completeness (flag if silent)
- Validation: required, min/max, format, duplicates
- Negative paths: errors, timeouts, partial failure, retry
- Empty / loading / no-permission states
- Roles and permissions
- Boundaries: 0, 1, max, max+1, special characters, locale/timezone
- Non-functional: performance, security, audit/logging, accessibility, responsive sizes
- Data: migration, backward compatibility, integrations and their failure modes

Testability
- Each item has a measurable, observable outcome? If vague ("fast", "user-friendly"), flag it.

Severity
- Blocker: conflict or gap that stops dev or test from starting
- Major: wrong or missing behaviour likely to become a defect
- Minor: wording, cosmetics, nice-to-have clarification
