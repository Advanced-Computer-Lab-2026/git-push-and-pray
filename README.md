# Nazamly (نظّملي)

University Schedule Management System for the German University in Cairo (GUC). Nazamly brings course scheduling, academic advising, registration requests, and schedule history into a role-based web application.

Team **git-push-and-pray** · Advanced Computer Lab (CSEN 704 / DMET 706) · Winter 2026

[Set up locally](#installation) · [Demo accounts](#demo-accounts) · [Role workflows](#features-and-role-workflows) · [API reference](#api-reference) · [Tests](#tests)

## Motivation

Advisors need to reconcile prerequisites, credit limits, and available sections before a student can use a schedule. A shared timetable and request history give students and staff a single place to see what is ready, what needs action, and why. Coordinators can review exceptions and trace schedule changes, while administrators maintain the common catalogue and academic terms.

## Build status

Build the production client from the repository root with `npm run build --workspace=@guc-schedule/client`. Run the two test suites before evaluating a change. [Tests](#tests)

| Area | Current limitation or setup dependency |
| --- | --- |
| Development data | Use a dedicated MongoDB database. Calendar, deadline, swap, and review scenarios need a matching term, student, and schedule. Seed dates are fixed test fixtures. |
| Google Calendar, req. 116 | Configure Google OAuth and use a processed schedule in the active teaching period. The supported provider is Google Calendar. |
| Email delivery, reqs. 2, 13, and 118 | Configure SMTP and use a test mailbox or mail sink to verify institutional delivery. For a local-only password reset demonstration, `PASSWORD_RESET_LOG_OTP=true` prints the code to the development API terminal when SMTP is absent. |
| Financial notifications, req. 120 | The finance hub can execute eligible reversals. A separate user-submitted reversal request and Coordinator notification remain a gap. |
| Payments | Extra-hours checkout uses a sandbox gateway. Use test card values and seeded balances. |
| Bundle size | Vite can warn that the main JavaScript bundle exceeds 500 KB. |
| Evaluation coverage | Automated tests cover selected behaviors. End-to-end sign-off for all 128 workbook requirements requires role-specific fixtures, real browser runs, and configured integrations. |

## Code style

- Name React components and model files with `PascalCase`. Use `camelCase` for functions, variables, and hooks.
- Use ECMAScript modules and keep HTTP calls in client service modules. Place server routing, request handling, and domain rules in their respective route, controller, and service modules.
- Format changes with the repository’s Prettier settings. These use single quotes, trailing commas, semicolons, and a 100-character print width. Run ESLint in both workspaces.
- Use the shared color, spacing, and typography variables in `client/src/styles`. Use real labels on form fields and keyboard-accessible controls.
- Name regression tests after the behavior they cover. Include the workbook requirement number when it clarifies the purpose.

## Screenshots

These repository captures use demonstration data. The current local build is the reference for the latest layout.

| Student workflows | Staff workflows |
| --- | --- |
| ![Sign-in screen with the weekly schedule preview](docs/screenshots/01-login.png) **Sign in** | ![Advisor dashboard and role navigation](docs/screenshots/09-advisor-dashboard.png) **Advisor dashboard** |
| ![Student dashboard with schedule and quick actions](docs/screenshots/02-student-dashboard.png) **Student dashboard** | ![Coordinator dashboard with operations links](docs/screenshots/03-coordinator-dashboard.png) **Coordinator dashboard** |
| ![Weekly timetable showing class slots and days off](docs/screenshots/04-weekly-schedule.png) **Weekly timetable** | ![Student directory detail view](docs/screenshots/06-student-details.png) **Student directory** |
| ![Eligible destination groups and schedule comparison](docs/screenshots/05-swap-groups.png) **Group swaps** | ![Coordinator queue for extra-hours requests](docs/screenshots/07-extra-hours-requests.png) **Extra-hours review** |

## Technology and frameworks

| Layer | Technology |
| --- | --- |
| Web client | React 18, React Router 7, Vite 6, and Axios |
| Service | Node.js and Express 5 |
| Database | MongoDB with Mongoose 8 |
| Authentication | JSON Web Tokens (JWTs) and bcrypt password hashing |
| Documents and import | PDFKit for PDFs, Multer and csv-parse for course CSVs |
| External services | Google Calendar through OAuth 2.0 and email through Nodemailer |
| Quality | Vitest, React Testing Library, jsdom, Node’s test runner, Supertest, ESLint, and Prettier |

The client and server are npm workspaces. Shared timetable helpers keep the weekly schedule and its printable export aligned.

## Features and role workflows

| Role | Features and where to begin |
| --- | --- |
| All accounts | Sign in with a GUC account, request a password reset, view your own profile, and sign out. Open the notification bell from an authenticated page to see and mark notifications as read. |
| Normal Student | Open **Schedule → My Schedule** to view the weekly timetable, class details, and print or download the processed schedule. Use **Swap Groups** and **Swap Requests** to compare eligible groups, submit or withdraw a request, and complete an eligible exchange. Use **View Profile → Calendar synchronization** to connect Google Calendar. |
| Advising Student | Open **Schedule → My Schedule** to review a schedule that is ready for review or processed. Use **Preferences** and **Slot Changes** before the deadline. **Advising** shows the assigned Advisor, accepted graduation plan, and exit-exam requests. **Records** contains academic history and transcript. **Finance** contains wallet transactions, payment choices, gateway retry, receipts, and extra-hours history. |
| Advisor | Open **Students → Advisees** to search and filter, review academic records and preferences, and open the schedule builder. **Mandatory Courses** shows failed and unattended course candidates and supports removal requests. Select courses, manage draft slots, validate and mark ready, process, or reopen a processed schedule. **Graduation Plans** supports private drafts and exit-exam requests. **Finance → Extra Hours** supports requesting or withdrawing additional credit hours and reviewing decisions. |
| Coordinator | Use **People → Students** and **Advisor Management** to review records and add, remove, assign, or reassign Advisors. **Scheduling → Schedule Templates** manages standard schedules and group assignment. **Requests** contains Pending Work and removal, slot change, graduation, and exit-exam queues. **Finance → Extra Hours** contains decisions, settlements, reversals, and exports. **Scheduling → Activity History** shows processing and reopening events. |
| Administrator | Use **Scheduling → Students** to find and activate or deactivate accounts. **Catalogue & Terms** manages terms, courses, and offerings, including copying past offerings. **Import Courses** validates and imports catalogue CSVs. **Activity History** and **Finance → Extra Hours** provide audit records and CSV export. |

The advising schedule lifecycle is **Draft → Ready for Student Review → Processed**. Resolve validation issues and pending decisions before processing. **Reopen** returns a processed schedule to Draft and records the staff member’s reason.

## Code examples

**1. Match a swap group’s course set.** The caller normalizes and sorts the course codes before comparing the groups. [Swap groups controller](server/src/controllers/swapGroupsController.js)

```js
const haveSameCourseCodes = (left, right) =>
  left.length === right.length && left.every((code, index) => code === right[index]);
```

**2. Detect an open interval during a teaching day.** The timetable distinguishes an empty slot from a full day off. [Shared timetable](shared/scheduleTimetable.mjs)

```js
export function isFreeSlot(slot, sessions) {
  return sessions.length > 0 && sessions.every(session =>
    session.endTime <= slot.startTime || session.startTime >= slot.endTime);
}
```

**3. Move a draft to student review.** The client posts an empty JSON object and passes the selected term. [Schedule workflow client](client/src/services/scheduleWorkflowService.js)

```js
export async function markScheduleReady(studentId, termId) {
  const { data } = await apiClient.post(`${base(studentId)}/ready`, {}, { params: { termId } });
  return data;
}
```

**4. Escape spreadsheet cells.** The export neutralizes formula-like values and doubles embedded quotation marks. [Activity history export](server/src/services/scheduleActivityHistoryService.js)

```js
function csvCell(value) {
  const text = value === undefined || value === null ? '' : String(value);
  const spreadsheetSafeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${spreadsheetSafeText.replace(/"/g, '""')}"`;
}
```

**5. Return a consistent API result.** Controllers use the helper to send the status code and response body. [API response helpers](server/src/utils/apiResponse.js)

```js
export const success = (res, data, message = 'OK', statusCode = 200) =>
  res.status(statusCode).json({ success: true, message, data });
```

## Installation

Use Node.js **24.15 or later in the 24.x line**, npm, Git, and a dedicated MongoDB instance or Atlas database. The locked browser-test dependencies support 24.15+. An Atlas cluster or local replica set enables transactional workflows.

### Install and configure

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/git-push-and-pray.git
cd git-push-and-pray
npm ci
```

Use [the environment template](.env.example) to configure the API. If your checkout already has `server/.env`, preserve your local settings and review the values before running any seed or tests. Use local environment variables for secrets or a private, untracked environment file.

| Variable | Configuration |
| --- | --- |
| `MONGODB_URI`, `MONGODB_DB_NAME` | Point both to your development database. The name is explicit because the API can override the database in the connection URI. |
| `JWT_SECRET` | Set a private random secret. Production requires it. |
| `PORT`, `CLIENT_URL` | API port defaults to `5000`, and the local browser origin defaults to `http://localhost:5173`. |
| `CALENDAR_TOKEN_ENCRYPTION_KEY` | Set a base64-encoded 32-byte key for Google Calendar token storage. |
| `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_REDIRECT_URI` | Enable the Google Calendar API, add your test users to the consent screen, and register the exact callback URI. The default local callback is `http://localhost:5173/api/calendar-integrations/providers/google/callback`. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_FROM` | Supply the test email transport and sender. Set `SMTP_USER` and `SMTP_PASSWORD` if the transport requires authentication. |
| `PASSWORD_RESET_LOG_OTP` | Optional local-only fallback. Enable with `true` on a private development instance without SMTP. |

Generate a local random key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`.

### Seed and start

```bash
npm run seed:dev --workspace=@guc-schedule/server
npm run dev
```

Open [the local web app](http://localhost:5173). Vite proxies `/api` and `/health` to port 5000 during development. `npm run client` and `npm run server` start the workspaces separately.

If you allocate different ports, export `PORT`, `VITE_PORT`, and `CLIENT_URL` in the shell before starting both workspaces. Update the Google OAuth redirect URI to match the web port. A production client served separately from the API can set `VITE_API_URL` at build time.

### Demo accounts

`seed:dev` gives these accounts the development password `password123`. Use the seeded accounts only on the local test database.

| Role or fixture | GUC email | Student ID |
| --- | --- | --- |
| Administrator | `seed.admin@guc.edu.eg` | |
| Coordinator | `seed.coordinator@guc.edu.eg` | |
| Advisor | `seed.advisor1@guc.edu.eg` | |
| Second Advisor | `seed.advisor2@guc.edu.eg` | |
| Advising Student, draft | `ahmed.hassan@student.guc.edu.eg` | `52-10001` |
| Advising Student, review | `salma.youssef@student.guc.edu.eg` | `52-10002` |
| Advising Student, processed | `youssef.ali@student.guc.edu.eg` | `49-10005` |
| Normal Student | `seif.ashraf@student.guc.edu.eg` | `58-20001` |

Run fixtures with `npm run <script> --workspace=@guc-schedule/server`. **seed:records** supplies academic histories. **seed:notifications** provides sample notifications. **seed:removal-requests** sets up the Coordinator queue. **seed:schedules** supplies weekly schedule examples, and **seed:validation-scenarios** sets up the 79–82 workflow. The two schedule scripts preview changes by default. Review the dry run and append `-- --apply` on a disposable database when you want to write their data.

## API reference

The API base path is `/api`. Get a session from `POST /api/auth/login` using a GUC email and password. The browser can use the session cookie. For a test client, send the returned token as `Authorization: Bearer your_access_token_here`.

| Method | Path under `/api` | Access and purpose |
| --- | --- | --- |
| `POST` | `/auth/login` | Verify existing GUC credentials and start a session. |
| `GET` | `/users/profile/me` | Return profile information for the current account. |
| `GET` | `/weekly-schedules/me` | Show the current student’s visible weekly schedule. |
| `GET` | `/schedules/me/processed?format=pdf` | Download a student’s processed schedule. |
| `GET`, `POST` | `/schedules/me/swap-requests` | A Normal Student lists and submits their whole-schedule swap requests. |
| `GET` | `/advisor/students` | An Advisor searches and filters the advisee directory. |
| `PUT` | `/students/:id/advisor` | A Coordinator assigns or reassigns an Advisor. |
| `GET` | `/schedule-workflow/students/:studentId/validation` | An Advisor or Coordinator sees validation issues for the selected draft. |
| `POST` | `/schedule-workflow/students/:studentId/ready` | An Advisor or Coordinator marks a valid draft ready for student review. |
| `POST` | `/schedule-workflow/students/:studentId/reopen` | An Advisor or Coordinator reopens a processed schedule with a reason. |
| `GET` | `/schedule-activity-history/export` | A Coordinator or Administrator downloads the filtered activity CSV. |
| `POST` | `/admin/courses/import/validate` | An Administrator checks a CSV in multipart form field `file`. |
| `POST` | `/admin/courses/import` | An Administrator imports a CSV in multipart form field `file`. |
| `POST` | `/calendar-integrations/providers/google/sync` | A connected student synchronizes their current processed schedule. |

Resource endpoints generally return `{ success, message, data }`. Login also returns session and user information. File endpoints return their binary or CSV payload.

## Tests

Run these commands from the repository root. Client tests use mocked services. For server integration tests, use a dedicated test MongoDB instance and leave `MONGODB_DB_NAME` unset so the test configuration can select its isolated `guc_test_*` databases.

```bash
npm test --workspace=@guc-schedule/client
npm test --workspace=@guc-schedule/server
npm run lint
npm run build --workspace=@guc-schedule/client
```

| Requirement | Automated check | Test file |
| --- | --- | --- |
| 14 | Reassignment saves the new Advisor and retains the previous assignment history. | [Advisor assignment](server/tests/assignAdvisor.req14.test.js) |
| 31 | The timetable aligns standard and custom times with the right day and slot. | [Weekly schedule UI](client/src/pages/WeeklySchedulePage.test.jsx) |
| 66–69 | Search and combine filters in the removal queue, then validate the required decision note. | [Removal queue UI](client/src/pages/CoordinatorRemovalRequests.test.jsx) |
| 80–82 | Blocking issues prevent a status transition. The lifecycle test checks database state and student visibility. | [Schedule workflow API](server/tests/scheduleWorkflow.req79-82.test.js) |
| 116 | Repeated sync inputs retain stable event identifiers and schedules stay within teaching dates. | [Google Calendar integration](server/tests/calendarIntegration.req116.test.js) |
| 126 | A spreadsheet-safe export contains the rows matching the activity filters. | [Activity history export](server/tests/activityExport.req126.test.js) |
| 128 | A CSV with one invalid course imports zero rows, and a valid re-import avoids duplicates. | [Course import](server/tests/courseImport.test.js) |

To verify the full scheduling flow in the browser, keep separate Advisor and Advising Student sessions. Save a draft, confirm the student cannot see it, validate and mark it ready, then check student visibility again. Process the schedule and open the student PDF. Reopen it with a reason and confirm the Coordinator sees the entry in **Activity History**.

## Contribute

Branch from an up-to-date `main` and follow the repository’s [ground rules](Ground_Rules!!!.md). Keep each pull request focused and include the applicable workbook requirement, test coverage, and any screenshots that help reviewers. Verify affected role workflows before submitting. Improvements to fixture coverage, accessibility, and bundle size are welcome.

## Credits

Course requirements and guidance come from Assoc. Prof. Mervat Abuelkheir and the GUC Advanced Computer Lab teaching team.

Project references include the [React documentation](https://react.dev/), [React Router documentation](https://reactrouter.com/), [Vite documentation](https://vite.dev/), [Express documentation](https://expressjs.com/), [Mongoose documentation](https://mongoosejs.com/docs/), [MongoDB documentation](https://www.mongodb.com/docs/), [Testing Library documentation](https://testing-library.com/docs/react-testing-library/intro/), [PDFKit documentation](https://pdfkit.org/), and [Google Calendar API documentation](https://developers.google.com/workspace/calendar/api/guides/overview).

Visual references include [Lucide](https://lucide.dev/) and the Google Fonts families Space Grotesk, Plus Jakarta Sans, Inter, and JetBrains Mono. The team used generative AI for development and kept chat logs for the course submission.

## License

The repository does not currently include a standalone project license. Confirm redistribution terms with the authors.

| Third-party dependency | License |
| --- | --- |
| MongoDB Node.js driver | Apache-2.0 |
| React, React Router, Vite, Axios, Express, Mongoose, Multer, csv-parse, PDFKit, Vitest, and Supertest | MIT |
| Nodemailer | MIT-0 |
| bcryptjs | BSD-3-Clause |
| dotenv | BSD-2-Clause |
| Lucide | ISC |
| Google Fonts families listed above | SIL Open Font License 1.1 |
