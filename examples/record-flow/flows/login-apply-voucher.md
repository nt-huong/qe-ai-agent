# Flow: login-apply-voucher

- Test case: UI-VOUCHER-001
- Base URL: http://localhost:8124
- Recorded: 2026-12-22
- Hidden values to provide: `{{PASSWORD}}`
- Locators: [locators.md](../locators.md)

| Step | Screen | Action | Element | Value |
| --- | --- | --- | --- | --- |
| 1 | Login | Open |  | `/login.html` |
| 2 | Login | Fill | Username | `user01` |
| 3 | Login | Fill | Password | `{{PASSWORD}}` |
| 4 | Login | Click | Log in |  |
| 5 | Vouchers | Expect visible | Vouchers heading |  |
| 6 | Vouchers | Click | Apply SAVE20 |  |
| 7 | Vouchers | Click | Settings icon |  |
