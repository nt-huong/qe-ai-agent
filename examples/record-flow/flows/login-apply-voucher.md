# Flow: login-apply-voucher

- Test case: UI-VOUCHER-001
- Base URL: http://localhost:8124
- Recorded: 2026-12-22
- Hidden values to provide: `{{PASSWORD}}`
- Locators: [locators.md](../locators.md)

## Test steps

**Verify user can apply voucher SAVE20 after login**

| Test step | Expected result |
| --- | --- |
| 1. Open the Login screen | Login screen is displayed |
| 2. Enter "user01" in "Username" and the password in "Password" | To confirm |
| 3. Click "Log in" | "Vouchers" heading is displayed |
| 4. Click "Apply" for SAVE20 | To confirm |
| 5. Click the Settings icon | To confirm |

Taken from what the app did while recording, so check against the requirement: step 1.

To confirm: step 2, 4, 5.

## Recorded steps

| Step | Screen | Action | Element | Value |
| --- | --- | --- | --- | --- |
| 1 | Login | Open |  | `/login.html` |
| 2 | Login | Fill | Username | `user01` |
| 3 | Login | Fill | Password | `{{PASSWORD}}` |
| 4 | Login | Click | Log in |  |
| 5 | Vouchers | Expect visible | Vouchers heading |  |
| 6 | Vouchers | Click | Apply voucher, voucherCode = "SAVE20" |  |
| 7 | Vouchers | Click | Settings icon |  |
