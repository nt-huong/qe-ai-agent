# Solution design: reset password

Made-up example to try the agents. It differs from the requirement on purpose.

## POST /password-reset
Body: `{ "email": string }`

| Case | Response |
|---|---|
| Account found | `202`, an email with a token is sent. The token expires after 60 minutes. |
| Account not found | `404`, `"User not found"` |

## POST /password-reset/confirm
Body: `{ "token": string, "password": string }`

| Case | Response |
|---|---|
| Valid token and password | `200` |
| Password shorter than 8 characters | `400`, `"Password too short"` |
| Unknown or expired token | `410` |
