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

## Test data scripts (dev database)

Run from the repository root. Every script is safe to re-run (no duplicates) and never deletes data unless stated.

| Script | Purpose |
| --- | --- |
| `npm run seed:records --workspace=@guc-schedule/server` | Reqs 54-56: academic history and transcripts (with First/Second Makeup results) for `ahmed.hassan` and `salma.youssef`. |
| `npm run seed:notifications --workspace=@guc-schedule/server` | Req 5: 6-7 dummy notifications per role (tagged `dummySeed: "req5-dummy-notifications"`). Add `-- --reset` to restore their read/unread states, `-- --remove` to delete them. Mails are not touched. |
| `npm run cleanup:normal-advisors --workspace=@guc-schedule/server` | Reqs 4, 6, 14, 15: lists normal students linked to an advisor (profile, advisor history, user fields). Dry run by default; `-- --apply` removes the links and prints the after-state. |
| `npm run seed:schedules --workspace=@guc-schedule/server` | Req 31: assigns every seeded normal student to a published standard schedule group of Spring 2026/2027 through the Req 30 mechanism, and seeds one advising student per schedule state. Dry run by default; `-- --apply` writes. |

Accounts used for testing: `seif.ashraf@student.guc.edu.eg` (normal student), `ahmed.hassan@student.guc.edu.eg` (advising, Draft), `salma.youssef@student.guc.edu.eg` (advising, Ready for Student Review), `youssef.ali@student.guc.edu.eg` (advising, Processed), `nour.ibrahim@student.guc.edu.eg` (advising, no schedule), `seed.advisor1@guc.edu.eg`, `seed.coordinator@guc.edu.eg`, `seed.admin@guc.edu.eg`.

## Requirements 103-111: Graduation plans and exit-exam requests

Server tests: `node --test tests/graduationPlans.req103-111.test.js` (run from `server/`). API prefix `/api/graduation`, Advisor + Coordinator only.

| Req | Endpoint | Role | Behavior |
| --- | --- | --- | --- |
| 103 | `GET /students/:studentId/remaining` | Advisor | Remaining courses (curriculum − passed − approved removals) with offering seasons and failed flags, the next Winter/Spring/Summer terms, and per-term credit-hour limits (Req 88 util). |
| 103/106 | `POST /plans` | Advisor | Creates a plan that always starts as a private `Draft` (invisible to other Advisors, the Coordinator and the student). |
| 104 | `PUT /plans/:id` | Creator | Updates a draft. `403` for other Advisors, `409` once submitted. |
| 105 | `DELETE /plans/:id` | Creator | Deletes a draft only (`409` after submission). |
| 107 | `POST /plans/:id/submit` | Creator | Validates: every remaining course assigned (exception: one failed course with an approved exit exam), offering seasons, prerequisite order across terms, per-term credit-hour limit. `422` returns `data.errors = [{field, message}]`; submitted plans are read-only. |
| 108 | `POST /students/:studentId/exit-exam-requests` | Advisor | Allowed only when the student has exactly one remaining failed course; one `Pending` request per student+course. |
| 109 | `GET /exit-exam-requests`, `POST /exit-exam-requests/:id/approve` / `.../reject` | Coordinator | Decisions require a `responseNote`. Approval lets the plan override the course (Req 103/107). |
| 110 | `GET /plans`, `GET /plans/:id` | Advisor / Coordinator | Advisors see their own plans (drafts included); the Coordinator sees every non-draft plan. Foreign drafts return `404`. |
| 111 | `GET /plans?status=&advisorId=&submittedFrom=&submittedTo=` | Coordinator | Filters by status, advisor and submission date; `status=Draft` is rejected and drafts never appear. |

Request/plan markers are mirrored in `StudentProfile.pendingRequestTypes` using the existing directory vocabulary (`'Exit Exam'`, `'Graduation Plan'`), so Req 52 filtering keeps working. Coordinator decisions on the plan itself (Accepted/Rejected) are Req 113 and only the statuses are pre-declared here.

In the app: the Advisor **Graduation Plans** tab lists plans and opens the builder (`/graduation/new`, `/graduation/:id`); the Coordinator gets **Graduation Plans** (all submitted, with filters) and **Exit Exams** (review queue). Tests run against isolated `guc_test_*` databases on Atlas and never touch dev data.

