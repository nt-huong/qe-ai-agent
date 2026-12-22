# Cross-check checklist (per requirement item)

Coverage
- REQ item has a matching SD component/API/flow? Has a matching UI screen/state?
- UI or SD shows behaviour that no REQ item asks for (scope creep)?

Consistency
- Field names, types, lengths, formats, defaults match across REQ / SD / UI?
- Business rules, limits and calculations agree?
- Error messages and codes agree between SD (API) and UI?
- Status/state names and transitions agree?
- SD vs UI directly: every field, error and state shown in UI is provided by an SD API/flow, and every SD error/state has a UI treatment?

Completeness (flag if silent)
- Validation: required, min/max, format, duplicates
- Negative paths: errors, timeouts, partial failure, retry
- Empty / loading / no-permission states
- Roles and permissions
- Boundaries: 0, 1, max, max+1, special characters, locale/timezone
- Non-functional: performance, security, audit/logging, accessibility, responsive sizes
- Data: migration, backward compatibility, integrations and their failure modes

Testability
- Each item has a measurable, observable outcome? If vague ("fast", "user-friendly"), list it under "Untestable items" with a measurable rewrite to propose.

Impact on existing features (from REQ/SD only, never code)
- Existing screens, APIs, data, reports or flows that REQ/SD say will change or be reused?
- Regression areas to retest; behaviour that changes for existing users or data?
- If impact cannot be judged from REQ/SD, raise a concern.

Change list (from REQ/SD/UI only, never code)
- One row per requirement item: New, Changed or Removed compared with the existing product? If the sources do not say, write Unclear; do not guess the "Before".
- Copy names exactly as the sources write them, so the change can be found later.

Dependencies
- Items that must be built or released in order; shared business rules between items?
- Other teams, external/third-party APIs, feature flags, config or release toggles?

Test data and environment
- Data sets needed (states, volumes, edge records), user accounts per role?
- Third-party sandboxes/mocks, config or flags per environment, devices/browsers/screen sizes?

Severity
- Blocker: conflict or gap that stops dev or test from starting
- Major: wrong or missing behaviour likely to become a defect
- Minor: wording, cosmetics, nice-to-have clarification
