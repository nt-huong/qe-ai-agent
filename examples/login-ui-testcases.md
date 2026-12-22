# Login: UI test cases

Status: FINAL
Source: made-up example, not a real feature

## Login screen

| Test ID | Test name | Test step | Expected result | Priority | Business cover | Automation type | Precondition | Test data | Cleanup |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UI-LOGIN-001 | Verify Username, Password and Log in display on Login screen when user opens the page | 1. Open the Login screen | "Username" field, "Password" field and "Log in" button are displayed | High | User can see everything needed to log in (REQ-1/AC1) | Automation | User is logged out | None | None |
|  |  | 2. Check the "Log in" button | Button is disabled while both fields are empty |  |  |  |  |  |  |
| UI-LOGIN-002 | Verify error "Invalid password" displays on Login screen when password is wrong | 1. Open the Login screen | Login screen is displayed | High | User is told why login fails (REQ-1/AC2) | Automation | Active user user01 exists | user01 / Wrong@123 | Reset failed login count |
|  |  | 2. Enter "user01" in "Username" and "Wrong@123" in "Password" | Username is shown and password is masked |  |  |  |  |  |  |
|  |  | 3. Click "Log in" | Error "Invalid password" is displayed and user stays on Login screen |  |  |  |  |  |  |

## Forgot password screen

| Test ID | Test name | Test step | Expected result | Priority | Business cover | Automation type | Precondition | Test data | Cleanup |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| UI-RESET-001 | Verify confirmation message displays on Forgot password screen when email is registered | 1. Open the Forgot password screen | "Email" field and "Send link" button are displayed | Medium | User can request a reset link (REQ-2/AC1) | Partially automation: Checking the received email is manual | user01@example.com is registered | user01@example.com | Expire the reset link |
|  |  | 2. Enter "user01@example.com" and click "Send link" | Message "Check your email" is displayed |  |  |  |  |  |  |
|  |  | 3. Open the mailbox of user01@example.com | Reset email is received |  |  |  |  |  |  |
| UI-RESET-002 | Verify Forgot password screen matches the design when width is 375 px | 1. Open the Forgot password screen at 375 px width | No horizontal scrolling | Low | Screen works on mobile (REQ-2/AC3) | Manual: Visual comparison with Figma | None | Screen width 375 px | None |
|  |  | 2. Compare the screen with the Figma frame | Layout and text match the frame |  |  |  |  |  |  |

## Coverage

| Criterion | Summary | Test cases |
| --- | --- | --- |
| REQ-1/AC1 | Login form is displayed | UI-LOGIN-001 |
| REQ-1/AC2 | Error for wrong password | UI-LOGIN-002 |
| REQ-2/AC1 | Request a reset link | UI-RESET-001 |
| REQ-2/AC2 | Reset link expires after 24 hours | No test |
| REQ-2/AC3 | Works on mobile | UI-RESET-002 |
