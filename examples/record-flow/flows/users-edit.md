# Flow: users-edit

- Base URL: http://localhost:8124
- Recorded: 2026-12-22
- Locators: [locators.md](../locators.md)

## Test steps

**Verify user status is shown and user Ben can be edited**

| Test step | Expected result |
| --- | --- |
| 1. Open the Users screen | "Users heading" shows "Users" |
| 2. Look at the status of Ben | "User status" shows "Blocked" |
| 3. Click "Edit" for Ben | To confirm |

To confirm: step 3.

## Recorded steps

| Step | Screen | Action | Element | Value |
| --- | --- | --- | --- | --- |
| 1 | Users | Open |  | `/g/table.html` |
| 2 | Users | Expect text | Users heading | `Users` |
| 3 | Users | Expect text | User status, userName = "Ben" | `Blocked` |
| 4 | Users | Click | Edit user, userName = "Ben" |  |
