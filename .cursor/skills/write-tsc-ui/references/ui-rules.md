# UI test case rules

Sections: one `##` per screen, in the order the user meets them, plus one for end-to-end flows if a scenario crosses screens.

Cover per screen, when the sources describe it
- Display: fields, labels, buttons, default values, enabled/disabled state
- Validation: required, format, min/max length, message text and where it shows
- States: empty, loading, error, success, no permission
- Actions and navigation: click, submit, cancel, back, refresh, double click on submit
- Roles: what each role sees and can do
- Responsive sizes and accessibility (keyboard, focus, labels) only if REQ, SD or Figma asks for them
- Regression on the screens listed under "Impact on existing features"

Writing steps
- Name an element by its visible label and type: `"Log in" button`, `"Email" field`. Figma has no real locators, so never invent an id, CSS selector or data-testid.
- Start each case with how to reach the screen. State exact message text in quotes, as in Figma or REQ.
- Pure visual comparison with Figma is `Manual: visual comparison with Figma`.

Split with API
- Check here only what the user sees. For a rule with many data combinations, use one accepted and one rejected example; the full set belongs to the API test cases.
