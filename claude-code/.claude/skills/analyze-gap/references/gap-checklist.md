# Gap checklist (per change)

1. Conflicts: the change contradicts how the code works today
- Rule, limit, calculation or default is different or assumes the old value?
- Field type, length, format or required/optional differs?
- Status or step order in the code does not allow the new flow?
- Role or permission check blocks or wrongly allows it?
- Two changes in the list contradict each other once both are applied?

2. Existing code to edit: it must change for the requirement to work
- Screens, APIs, rules, jobs, messages, database fields, reports, exports, notifications
- The same rule written in more than one place (frontend, backend, job)?
- Other flows that call or read it, and could break: other screens, other APIs, mobile, reports, integrations
- Existing automated tests that assert the old behaviour
- An edit that only fixes a conflict names the conflict ID instead of explaining it again

3. Gaps: the code handles a case today, and the requirement does not mention it
- Cancel, refund, edit, retry, timeout, duplicate or concurrent request
- Existing records created under the old rule; in-progress items at release time
- Other roles, channels, countries, currencies, feature flags
- Error, empty and limit cases the code has a branch for
- Old clients or integrations that still send or expect the old format

4. New parts: nothing in the code today
- Only after a search with synonyms found nothing. Say which words you searched and what the new part must connect to.

Not a finding
- Change already works in the code: one line in section 8.
- Not visible in code (database content, live settings, a service outside the folders): question in section 7.
- Code quality or style that has nothing to do with the change: leave out.

Severity
- Blocker: the change cannot work, or would corrupt data, money or access, until this is settled
- Major: an existing flow or user would get wrong behaviour
- Minor: wording, cosmetics, or a small edit with no effect on other flows
