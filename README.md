# git-push-and-pray

## Requirement 58: View advising preferences

The advising lookup at `/advising` retrieves a student's submitted scheduling
preferences for a selected academic term. It uses stored student and preference
records; no sample or dummy records are provided.

The API endpoint is
`GET /api/advising/students/:studentId/preferences?termId=:termId`. Access is
limited to authenticated Advisors and Coordinators. Each preference is returned
in priority order with its days, time ranges, groups, requested days off, and
optional note, along with the last-updated timestamp.

## Requirements 14 and 15: Postman checks

Base URL `http://localhost:5000/api`. Log in first with `POST /auth/login`
(`{ "email": "...", "password": "Seed@2026" }` for the accounts created by
`npm run seed:dev --workspace=@guc-schedule/server`) and send the returned token as
`Authorization: Bearer <token>`.

Seeded accounts used below:

| Account | Role | Notes |
| --- | --- | --- |
| `seed.coordinator@guc.edu.eg` | Coordinator | assigns advisors |
| `seed.advisor1@guc.edu.eg` | Advisor | Mona Adel, active |
| `ahmed.hassan@student.guc.edu.eg` | Advising student `52-10001` | advisor: Mona Adel |
| `nour.ibrahim@student.guc.edu.eg` | Advising student `58-10004` | no advisor |
| `seif.ashraf@student.guc.edu.eg` | Normal student `58-20001` | must never get an advisor |

### Req 14 — `PUT /students/:id/advisor` (Coordinator only)

`:id` is the student-profile id, user id or student ID (e.g. `58-10004`).
Body: `{ "advisorEmail": "seed.advisor1@guc.edu.eg" }` or `{ "advisorId": "<advisor user id>" }`.

| # | As | Request | Expected |
| --- | --- | --- | --- |
| 1 | Coordinator | `PUT /students/58-10004/advisor` with an active advisor | `200`, "Advisor assigned successfully.", `data.advisor` set; persists in `studentprofiles` |
| 2 | Coordinator | `PUT /students/52-10001/advisor` with a different active advisor | `200`, "Advisor reassigned successfully."; the previous advisor stays in `advisorHistory` with `removedAt` and `reason: "reassigned"` |
| 3 | Coordinator | `PUT /students/58-20001/advisor` (normal student) | `400`, "Advisors can only be assigned to advising students." |
| 4 | Coordinator | `PUT /students/<coordinator user id>/advisor` (not a student) | `400`, same message |
| 5 | Coordinator | `PUT /students/99-99999/advisor` (unknown) | `404`, "Advising student not found." |
| 6 | Coordinator | body with a removed advisor's email | `400`, "This advisor has been removed from advising." |
| 7 | Administrator / Advisor / student | any of the above | `403` |
| 8 | no token | any of the above | `401` |

### Req 15 — `GET /students/me/advisor` (Advising students only)

Returns only the logged-in student's own advisor: `{ "advisor": { "fullName", "email" } }`, or `{ "advisor": null }`.

| # | As | Expected |
| --- | --- | --- |
| 1 | `ahmed.hassan@student.guc.edu.eg` | `200`, `{ "advisor": { "fullName": "Mona Adel", "email": "seed.advisor1@guc.edu.eg" } }` |
| 2 | `nour.ibrahim@student.guc.edu.eg` | `200`, `{ "advisor": null }`, message "No advisor has been assigned to you yet." |
| 3 | an advising student whose advisor was removed (Req 12) | `200`, `{ "advisor": null }` |
| 4 | `seif.ashraf@student.guc.edu.eg` (normal student) | `403` |
| 5 | Advisor / Coordinator / Administrator | `403` |
| 6 | no token | `401` |

In the app, advising students see this under the **Advising** tab ("My assigned advisor").

## Req 2 and Req 13 — allowlisted real email

Real email is opt-in per feature. Req 2 may send OTP mail only to
`adham.abdelkareem@student.guc.edu.eg` and `hadwa.hassan@guc.edu.eg`. Req 13 may
send advisor-added/removed mail only to `hadwa.hassan@guc.edu.eg`. All advisor
messages are still stored in the in-app **Mails** tab. Other OTP and advisor
recipients keep the existing behavior. SMTP must be fully configured as well as
the matching feature allowlist before a real send is attempted.

Copy `.env.example` settings into the existing `server/.env` file (retain any
other local settings already there). For Gmail, add:

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=adhamalaa20052005@gmail.com
SMTP_PASS=<your Gmail App Password>
MAIL_FROM_NAME=GUC Advising System
OTP_REAL_EMAIL_ALLOWLIST=adham.abdelkareem@student.guc.edu.eg,hadwa.hassan@guc.edu.eg
ADVISOR_MAIL_REAL_ALLOWLIST=hadwa.hassan@guc.edu.eg
```

Replace the `SMTP_PASS` placeholder with an App Password created for the sender
Gmail account; do not commit `server/.env`. Port `465` uses secure SMTP; `587`
uses STARTTLS. The sender address is `SMTP_USER`, and the visible sender name is
`MAIL_FROM_NAME`.

Seed both demo accounts with the existing password-hashing method by running
from the repository root:

```sh
npm run seed:dev --workspace=@guc-schedule/server
```

The script is safe to rerun and does not create another Coordinator. Adham is
seeded as an advising student without an advisor. Hadwa's GUC account is active
for login and password reset, while her separate advising-system status starts
as pending so the Coordinator can add her.

Automated coverage includes:

1. Both Req 2 allowlisted addresses use the mocked SMTP transport and the OTP is
   present only in the mail body, not console output.
2. The Req 13 allowlist sends only Hadwa's advisor message; Adham and other
   addresses are not sent real advisor mail.
3. Missing SMTP configuration does not attempt a send and falls back to the
   existing OTP console behavior.
4. Mocked SMTP failure does not block the OTP flow or Req 13 advisor addition;
   Req 13 returns `mailWarning: true` while retaining its normal in-app Mail
   behavior.

Manual verification (use a test inbox you can access):

1. Start the server and client after adding the local SMTP settings, then log in
   as the existing seeded Coordinator (`seed.coordinator@guc.edu.eg` in the
   current dev seed; if your database already has `coord@guc.edu.eg`, continue
   using that account). Add `hadwa.hassan@guc.edu.eg`, then remove her. Confirm
   both in-app Mail documents remain visible in Hadwa's **Mails** tab and check
   her inbox and spam folder for the added and removed messages.
2. Use **Forgot password** for `adham.abdelkareem@student.guc.edu.eg`, retrieve
   the OTP from the real email, and complete the reset.
3. Repeat **Forgot password** for `hadwa.hassan@guc.edu.eg` and complete the
   reset with her real OTP. Her account must still be able to log in while her
   advising status is pending or removed.

## Test data scripts (dev database)

Run from the repository root. Every script is safe to re-run (no duplicates) and never deletes data unless stated.

| Script | Purpose |
| --- | --- |
| `npm run seed:records --workspace=@guc-schedule/server` | Reqs 54-56: academic history and transcripts (with First/Second Makeup results) for `ahmed.hassan` and `salma.youssef`. |
| `npm run seed:notifications --workspace=@guc-schedule/server` | Req 5: 6-7 dummy notifications per role (tagged `dummySeed: "req5-dummy-notifications"`). Add `-- --reset` to restore their read/unread states, `-- --remove` to delete them. Mails are not touched. |
| `npm run cleanup:normal-advisors --workspace=@guc-schedule/server` | Reqs 4, 6, 14, 15: lists normal students linked to an advisor (profile, advisor history, user fields). Dry run by default; `-- --apply` removes the links and prints the after-state. |
| `npm run seed:schedules --workspace=@guc-schedule/server` | Req 31: assigns every seeded normal student to a published standard schedule group of Spring 2026/2027 through the Req 30 mechanism, and seeds one advising student per schedule state. Dry run by default; `-- --apply` writes. |

Accounts used for testing: `seif.ashraf@student.guc.edu.eg` (normal student), `ahmed.hassan@student.guc.edu.eg` (advising, Draft), `salma.youssef@student.guc.edu.eg` (advising, Ready for Student Review), `youssef.ali@student.guc.edu.eg` (advising, Processed), `nour.ibrahim@student.guc.edu.eg` (advising, no schedule), `seed.advisor1@guc.edu.eg`, `seed.coordinator@guc.edu.eg`, `seed.admin@guc.edu.eg`.
