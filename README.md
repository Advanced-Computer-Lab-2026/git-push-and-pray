<p align="center"><img src="client/public/favicon.svg" width="72" alt="Nazamly monogram" /></p>

# Nazamly (نظّملي) — Your schedule, sorted.

> **Team:** `git-push-and-pray` · **Course:** Advanced Computer Lab (CSEN 704 / DMET 706), Winter 2026 · German University in Cairo

Nazamly is Egyptian Arabic for "organize it for me". It is a web platform that moves the GUC advising and scheduling process off paper. Students see their weekly timetable, swap groups and records; advisors build and validate advising students' draft schedules; coordinators review requests and run the term; administrators manage the catalogue and student accounts. It is built on the MERN stack.

## Table of Contents

1. [Motivation](#motivation)
2. [Build Status](#build-status)
3. [Code Style](#code-style)
4. [Screenshots](#screenshots)
5. [Tech / Framework Used](#tech--framework-used)
6. [Features](#features)
7. [Code Examples](#code-examples)
8. [Installation](#installation)
9. [API References](#api-references)
10. [Tests](#tests)
11. [How to Use](#how-to-use)
12. [Contribute](#contribute)
13. [Credits](#credits)
14. [License](#license)

---

## Motivation

Advising at the GUC is mostly paper and email. Advising students wait for an advisor to hand-build a schedule. Advisors check clashes, credit-hour limits and prerequisites by hand. Coordinators approve removal, extra-hours and graduation-plan requests across many students without one place to see what is pending.

Nazamly puts that whole loop in one system:

- one source of truth for terms, course offerings and time slots;
- schedules that are validated before they move from **Draft → Ready for Student Review → Processed**;
- requests that move through clear states, with notifications, history and CSV exports;
- a role-specific workspace for each of the five user types.

## Build Status

The project builds and runs on the `main` branch, and the client test suite passes (54 files, 233 tests). It is not finished. These are the issues we know about:

- **Running the server tests needs a MongoDB connection.** Each test file creates and drops its own isolated `guc_test_*` database. On Windows, with VS Code's debugger "auto attach" turned on, some server test files have hung instead of finishing; run `npm test` from a plain terminal.
- **Some server tests fail.** For example, the five "Advisor Students API" tests in `server/tests/advisor.test.js` fail, and several older requirement tests no longer match the current response shapes.
- **`npm run lint` reports four errors** (unused sample-data helpers in `ExtraHoursReversalPanel.jsx` and `ExtraHoursWithdrawPanel.jsx`).
- **Emails are only delivered when SMTP is configured.** Without SMTP settings, password-reset codes (Req 2), the advisor added/removed emails (Req 13) and probation warnings (Req 118) are printed in the server console instead of being emailed. To send real email, set `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, and either `SMTP_FROM` or `SMTP_USER` in `server/.env`, plus `SMTP_PASSWORD` when the provider requires authentication.
- **The Processing History page (Req 123) is empty until a schedule is processed or reopened.** Seed data alone does not create entries.
- **Calendar sync (Req 116) needs Google OAuth credentials.** Configure the Google client ID, secret and callback URI in `server/.env` before using "Connect".
- **Extra-hours payments use a sandbox gateway.** No real money moves, and card details are never stored.
- **Some placeholder endpoints return `501 Not Implemented`** instead of pretending a write succeeded.
- **Three of the login page's "Quick test accounts" buttons** (Advisor, Advising Student, Normal Student) fill in email addresses that the seed scripts do not create. Use the accounts listed under [Installation](#installation) instead.
- **Some pages do not fit phone screens yet.** Pending Work and the Academic History table run off the right edge below about 400 px.
- **The browser tab title only changes on the Dashboard and Import Courses pages.** Other pages keep the last title.
- **Assign Students uses the browser's own confirmation dialog** instead of the app's modal.
- **Some pages crash to a blank screen if the API returns data in an unexpected shape.** Only dialogs have an error boundary; pages do not yet.
- **The Profile page shows a fixed location** ("Cairo, Egypt") rather than a stored value.
- **The client is shipped as a single JavaScript bundle (over 500 kB).** Vite warns about it; routes are not code-split yet.

## Code Style

- **Formatting:** [Prettier](https://prettier.io/) with the repository's `.prettierrc.json`: single quotes, semicolons, trailing commas, 100-character lines.
- **Linting:** ESLint 9 (`eslint:recommended`) in both workspaces. Unused variables are errors, except names starting with a capital letter (React components). Run `npm run lint` from the root.
- **Modules:** ES modules everywhere (`"type": "module"` on the server, Vite on the client).
- **Naming:**
  - React components and pages: `PascalCase.jsx` (e.g. `WeeklySchedulePage.jsx`).
  - Functions, hooks and services: `camelCase` (e.g. `getMyWeeklySchedule`, `useMinuteClock`).
  - Server files by layer: `routes/*Routes.js`, `controllers/*Controller.js`, `services/*Service.js`, `models/PascalCase.js`.
  - Tests are named after the requirement they cover, e.g. `scheduleWorkflow.req79-82.test.js`, with titles like `Req 80: ready is refused …`.
  - A few older files use `snake_case` (e.g. `view_advisor_wallet_bal_trans.jsx`). They are kept so existing imports do not break.
- **React:** function components and hooks only. Server calls go through `client/src/services/*` (never `axios` directly in components).
- **CSS:** one stylesheet per component or page with a short class prefix (`dash-`, `ls-`, `page-hero-`, `cehr-`). Shared colours, spacing, radii and easing curves live in `client/src/styles/variables.css`. Animations use only `transform` and `opacity` and respect `prefers-reduced-motion`.
- **API responses:** `{ success, message, data }`, produced by `server/src/utils/apiResponse.js`.
- **Git:** one branch per feature (`feature/…`, `bugfix/…`), merged through pull requests. See `Ground_Rules!!!.md`.

## Screenshots

Captured from the running client with sample data.

| | |
| --- | --- |
| ![Login page with the animated clock dial](docs/screenshots/01-login.png) | ![Student dashboard with the interactive day arc](docs/screenshots/02-student-dashboard.png) |
| **Login** | **Student dashboard** |
| ![Coordinator dashboard with the radar scene](docs/screenshots/03-coordinator-dashboard.png) | ![Weekly schedule with print and PDF download](docs/screenshots/04-weekly-schedule.png) |
| **Coordinator dashboard** | **Weekly schedule** |
| ![Eligible swap groups](docs/screenshots/05-swap-groups.png) | ![Student Directory details dialog](docs/screenshots/06-student-details.png) |
| **Swap groups** | **Student details (Coordinator)** |
| ![Coordinator extra-hours requests](docs/screenshots/07-extra-hours-requests.png) | ![Profile page with calendar synchronization](docs/screenshots/08-profile-calendar.png) |
| **Extra-hours requests** | **Profile and calendar sync** |
| ![Advisor dashboard with the advisee constellation](docs/screenshots/09-advisor-dashboard.png) | |
| **Advisor dashboard** | |

## Tech / Framework Used

**MERN stack**

| Layer | Technology |
| --- | --- |
| Database | **MongoDB** (local or MongoDB Atlas) with **Mongoose 8** |
| Back end | **Node.js** + **Express 5** (REST API under `/api`) |
| Front end | **React 18** + **React Router 7**, built with **Vite 6** |

**Other libraries and tools**

| Purpose | Library / tool |
| --- | --- |
| Authentication | `jsonwebtoken` (JWT in a Bearer header or an httpOnly cookie), `bcryptjs` (password hashing), OTP-based password reset |
| HTTP client | `axios` |
| File handling | `multer` (uploads), `csv-parse` (course CSV import), `pdfkit` (schedule and transcript PDFs) |
| Calendar sync | Google Calendar API (OAuth 2.0); tokens are encrypted before they are stored |
| Testing | Node's built-in test runner + `supertest` (server); **Vitest** + **React Testing Library** + `jsdom` (client) |
| Quality | ESLint 9, Prettier 3 |
| Workspace | npm workspaces (`client`, `server`) |

## Features

### Everyone

- Log in with a GUC email (`@guc.edu.eg` or `@student.guc.edu.eg`), with live domain checking.
- Reset a forgotten password with a one-time code (OTP); log out.
- A **role-specific dashboard** with an interactive animated scene, live unread counts and quick links.
- **Notifications** (bell and inbox, mark one or all as read).
- **Emails to the user's GUC address:** the password reset code (Req 2), the advisor added/removed emails (Req 13) and academic probation warnings (Req 118).
- A **profile** page with role details.
- A sidebar grouped by section, and a consistent page header on every page; works on phones.
- The **website assistant** answers natural-language questions from aggregated Capacity & Demand Analytics, reads permitted Risk Radar summaries, opens the Auto-Builder for a selected student's schedule, and can operate role-appropriate Opportunities workflows.

### Normal student

- Weekly schedule as a timetable, with **Print** and **Download PDF**.
- Registered courses and course details (rooms, instructors, slots).
- **Eligible swap groups**, each shown as a weekly timetable with its courses.
- **Whole-schedule swap requests** before the term's swap deadline: request one or more desired groups (only one active request at a time), browse anonymous open requests that match your group and courses, complete one to swap groups instantly, follow your requests' statuses and withdraw an open request.
- Processed schedule as a print-ready page.
- **Opportunities:** browse paid extracurricular work, reserve a place, manage sign-ups and download completion certificates; see [Opportunities](#opportunities-prefix-apiopportunities).
- **Calendar sync** of the processed schedule to Google Calendar.

### Advising student

- Review the draft schedule once it is *Ready for Student Review*, then see the processed schedule.
- Submit **scheduling preferences** as priority cards for the next term.
- **Slot-change requests:** while the schedule is *Ready for Student Review* and before the advising deadline, ask to change one lecture, tutorial or lab slot with an optional note, follow the status and response, and withdraw a pending request.
- See the assigned advisor, the accepted **graduation plan** and **exit-exam request** results.
- **Academic history** and **transcript** (with PDF).
- **Wallet** balance and transactions.
- **Extra hours:** view approved requests, choose to pay now (wallet or sandbox gateway) or defer to the next installment, retry a failed payment, view receipts and the full status and payment history.
- **Ask the Advisor (Sprint 3, Feature 2):** a floating chat that answers questions about the student's own records and complete degree roadmap (course statuses, prerequisites, remaining credits, critical path and graduation estimate), checks course eligibility, and plans grades toward a target GPA. It runs on a free local model through [Ollama](https://ollama.com); built-in answers remain available when the model is offline. See [Ask the Advisor chatbot](#ask-the-advisor-chatbot-prefix-apichat).
- **Opportunities:** paid extracurricular work with a certificate, the same as for normal students.

### Advisor

- **Advisees** list with search and combinable filters, and each student's details and records.
- Look up an advising student's **scheduling preferences**.
- **Mandatory courses:** failed and unattended course candidates, draft course selection within the credit-hour allowance, and **removal requests** to the coordinator.
- **Slot management:** assign, change or remove lecture, tutorial and lab slots with capacity and clash checks.
- **Student Risk Radar:** review ranked advising-student risk signals and record a note or snooze a review.
- **Auto-Builder:** generate a clash-free schedule proposal from student preferences, adjust slots, then save it as a draft.
- **Schedule validation** and workflow: *Ready for review*, *Process*, *Reopen* (with a reason).
- **Graduation plans:** build a private draft, then submit it, with validation of course coverage, offering seasons, prerequisites and credit limits. Raise **exit-exam requests**.
- Raise and withdraw **extra-hours requests**.
- **Slot-change requests** from assigned advisees: search, filter, open the details, compare alternative slots (capacity and clashes) and approve or reject with a note; the student is notified of the decision.
- An email when added to or removed from the advising system, plus notifications when a student is assigned and advising-deadline reminders.

### Coordinator

- **Student Directory** with search, eight filters and a details dialog (advising overview, schedule history, record links).
- **Advisor management:** add, remove, assign and reassign advisors, with history.
- **Schedule templates:** create, edit and publish standard group schedules, and assign normal students to them.
- **Catalogue, terms and course offerings** with slots.
- Review **mandatory-course removal requests**, **graduation plans** and **exit-exam requests** (accept or reject with a note).
- Review and decide **extra-hours requests**; view and export **financial records** (CSV).
- Review every advising student's **slot-change requests** with search and filters (status, advisor, course, dates), and approve one to move the student into the chosen slot, or reject it.
- **Capacity & Demand Analytics:** inspect fill rates, seat shortages, room utilization, request hotspots and recommendations; export the current view as CSV and ask the website assistant questions about the aggregated analytics data.
- **Student Risk Radar** and **Auto-Builder** for advising students.
- **Schedule activity history** with filters and search, plus a CSV export.
- A **Pending Work** dashboard and advising-deadline reminders.

### Administrator

- Student Directory with **account activation and deactivation**.
- **Catalogue and terms**, **bulk course import from CSV** (all-or-nothing, with row-level errors) and **offering duplication** from a past term.
- **Academic terms with deadlines:** term and teaching dates, the advising deadline and the normal-student swap deadline; actions are blocked after their deadline.
- **Publish or unpublish course offerings;** unpublishing is blocked while an active or processed schedule uses the offering.
- Extra-hours hub and records: **refund** payments and **cancel** deferred charges.
- Read-only **Student Risk Radar** and **Capacity & Demand Analytics**.
- **Opportunities:** publish, edit and close extracurricular opportunities, review sign-ups, and confirm who completed the full duration.
- Schedule activity history.

### Paid extracurricular opportunities

Normal and advising students can browse open paid opportunities, reserve a place, opt out of an active sign-up, and download a certificate after completion. Administrators can create or edit opportunities, review their sign-ups, and record completion decisions for ended opportunities. The website assistant supports these same role-appropriate workflows: it confirms sign-ups, opt-outs, edits and completion decisions before changing data, and the server still enforces role, ownership, capacity and completion rules.

## Code Examples

**1. Role guard used on every protected route** — `server/src/middleware/roleMiddleware.js`

```js
export const allowRoles =
  (...roles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication is required.', 401));
    }

    if (!roles.includes(req.user.role)) {
      return next(new AppError('Forbidden: insufficient permissions.', 403));
    }

    // Req 11/12: an advisor who was removed from (or not yet added to) the advising
    // system keeps their account but loses access to advisor-only features.
    if (
      req.user.role === ROLES.ADVISOR &&
      req.user.advisingStatus &&
      req.user.advisingStatus !== 'active'
    ) {
      return next(new AppError('You are not an active member of the advising system.', 403));
    }

    return next();
  };
```

**2. Declaring routes with authentication and role guards** — `server/src/routes/students.js`

```js
const coordinatorOrAdmin = [requireAuth, allowRoles(ROLES.COORDINATOR, ROLES.ADMINISTRATOR)];
const administratorOnly = [requireAuth, allowRoles(ROLES.ADMINISTRATOR)];
const coordinatorOnly = [requireAuth, allowRoles(ROLES.COORDINATOR)];

router.get('/me/advisor', requireAuth, allowRoles(ROLES.ADVISING_STUDENT), getMyAdvisor);
router.get('/', ...coordinatorOrAdmin, listStudents);
router.patch('/:id/account-status', ...administratorOnly, updateStudentAccountStatus);
router.put('/:id/advisor', ...coordinatorOnly, assignAdvisorToStudent);
```

**3. Swap-group eligibility: a group qualifies only if it has exactly the same courses** — `server/src/controllers/swapGroupsController.js`

```js
const normalizeCourseCodes = (courses) =>
  [...new Set(
    (Array.isArray(courses) ? courses : [])
      .map((course) => String(course.courseCode ?? '').trim().toUpperCase())
      .filter(Boolean),
  )].sort();

const haveSameCourseCodes = (left, right) =>
  left.length === right.length && left.every((code, index) => code === right[index]);
```

**4. Recording an immutable schedule-history entry (Req 123)** — `server/src/services/scheduleActivityHistoryService.js`

```js
export async function recordScheduleActivity({ target, schedule, action, actorId, reopeningReason = null }) {
  if (!ACTIONS.includes(action)) throw new AppError('Schedule activity action is invalid.', 400);
  if (action === 'Reopened' && !String(reopeningReason || '').trim()) {
    throw new AppError('A reopening reason is required in schedule history.', 400);
  }
  if (!mongoose.isValidObjectId(actorId)) throw new AppError('Authenticated staff member is missing.', 401);

  const staff = await User.findById(actorId).select('fullName email role').lean();
  if (!staff || ![ROLES.ADVISOR, ROLES.COORDINATOR].includes(staff.role)) {
    throw new AppError('The schedule action must be recorded with an Advisor or Coordinator account.', 400);
  }

  return ScheduleActivityHistory.create({
    schedule: schedule._id,
    term: schedule.term,
    student: target.profile._id,
    studentId: target.profile.studentId,
    studentName: target.user.fullName,
    action,
    scheduleVersion: schedule.activityVersion,
    staffMember: staff._id,
    staffFullName: staff.fullName,
    staffEmail: staff.email,
    staffRole: staff.role === ROLES.ADVISOR ? 'Advisor' : 'Coordinator',
    timestamp: new Date(),
    reopeningReason: action === 'Reopened' ? String(reopeningReason).trim() : null,
  });
}
```

**5. One API client that attaches the session token to every request** — `client/src/services/apiClient.js`

```js
export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '/api' : 'http://localhost:5000/api'),
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

apiClient.interceptors.request.use((config) => {
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    delete config.headers['Content-Type'];
  }

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('token') : null;
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }

  return config;
});
```

**6. Downloading the processed schedule as a PDF** — `client/src/services/scheduleService.js`

```js
export async function downloadProcessedSchedulePdf() {
  let response;
  try {
    response = await apiClient.get('/schedules/me/processed?format=pdf', {
      responseType: 'blob',
    });
  } catch (error) {
    // (reads the server's JSON error message out of the blob, then rethrows)
  }

  const url = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'processed-schedule.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
```

**7. Finding which sidebar section a page belongs to (used by every page header)** — `client/src/components/layout/navigation.js`

```js
export const findNavContext = (role, pathname) => {
  const roles = role && ROLE_LINKS[role] ? [role, ...Object.keys(ROLE_LINKS)] : Object.keys(ROLE_LINKS);
  for (const candidate of roles) {
    const link = (ROLE_LINKS[candidate] || []).find((item) => isNavLinkActive(pathname, item));
    if (link) return { group: link.group || null, link };
  }
  return { group: null, link: null };
};
```

## Installation

### Prerequisites

- **Node.js 20 or later** (developed on Node 24) and **npm**.
- **MongoDB**: a local server, or a MongoDB Atlas connection string.
- **Git**.

### Steps

```bash
# 1. Clone the repository
git clone https://github.com/Advanced-Computer-Lab-2026/git-push-and-pray.git
cd git-push-and-pray

# 2. Install all dependencies (root, client and server workspaces)
npm install

# 3. Create the server's environment file from the template
cp .env.example server/.env        # Windows PowerShell: Copy-Item .env.example server/.env
```

Then edit `server/.env`:

| Variable | Required | Meaning |
| --- | --- | --- |
| `MONGODB_URI` | yes | MongoDB connection string (local or Atlas) |
| `JWT_SECRET` | yes | Any long random string used to sign session tokens |
| `PORT` | no | API port (default `5000`) |
| `VITE_PORT` | no | Web app port (default `5173`) |
| `CLIENT_URL` | no | Front-end origin allowed by CORS (default `http://localhost:5173`) |
| `MONGODB_DNS_SERVERS` | no | DNS servers for Atlas SRV lookups, if your network blocks them |
| `CALENDAR_TOKEN_ENCRYPTION_KEY` | only for calendar sync | Base64-encoded 32-byte key used to encrypt saved tokens; generate with `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` |
| `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `GOOGLE_CALENDAR_REDIRECT_URI` | only for calendar sync | Google OAuth web application credentials; register the redirect URI exactly in Google Cloud |
| `OLLAMA_BASE_URL` | no | Local Ollama server for the chatbot (default `http://127.0.0.1:11434`) |
| `OLLAMA_MODEL` | no | Ollama model name (default `qwen2.5:3b`) |
| `OLLAMA_TIMEOUT_MS` | no | How long to wait for the model before answering without it (default `45000`) |
| `OLLAMA_ENABLED` | no | Set to `false` to disable the local model; the Advisor uses built-in answers and other features can use the hosted API |
| `CHAT_RATE_LIMIT_PER_MIN` | no | Chat messages allowed per student per minute (default `10`) |
| `LLM_PROVIDER` | no | `auto` prefers local Ollama then the hosted API; `ollama` or `api` selects the preferred provider (default `api` if unset) |
| `LLM_URL`, `LLM_MODEL`, `LLM_API_KEY` | no | Optional OpenAI-compatible chat-completions API settings; defaults to Pollinations.ai without a key |

During development, Vite proxies `/api` and `/health` requests to the API's `PORT` (default `5000`), so the browser uses the web app's port for both. Set `VITE_API_URL` only when the production client should call a different API URL.

The website's **Do it for me** assistant, Capacity & Demand analytics answers and Peer Tutor AI share the LLM client settings. For the assistant and analytics answers, `auto` uses the configured local Ollama model when it is ready, then falls back to the hosted API; `ollama` and `api` try that provider first and fall back to the other. Long-running Peer Tutor generation can explicitly prefer the hosted model. The assistant sends the role-filtered action and page catalog to the selected model, then runs the chosen task through the signed-in user's existing website APIs and permissions. Analytics answers use aggregated dashboard data only, honor the selected term and filters on the Analytics page, and fall back to a deterministic data-backed answer if both providers are unavailable. If both providers are unavailable, supported local commands still work.

To enable Google Calendar, enable the Google Calendar API in your Google Cloud project, configure the OAuth consent screen (add your Google account as a test user if the app is in testing), and create an OAuth client ID of type **Web application**. Add this authorized redirect URI:

```text
http://localhost:5173/api/calendar-integrations/providers/google/callback
```

Put the Google client ID, client secret, redirect URI, and generated token-encryption key in `server/.env`, then restart the server. If you change `VITE_PORT`, set `CLIENT_URL` to `http://localhost:<VITE_PORT>`, use that port in `GOOGLE_CALENDAR_REDIRECT_URI`, and add the matching redirect URI in Google Cloud. Do not commit `server/.env`.

```bash
# 4. Seed a development database with users, terms, courses and schedules
npm run seed:dev --workspace=@guc-schedule/server

# 5. Start the API and the web app together
npm run dev
```

- Web app and API: <http://localhost:5173> (`/api` and `/health` are proxied to the API on port `5000`)

To run them separately: `npm run server` and `npm run client`.

If multiple teammates are running the app on the **same computer**, assign each a unique API port and web port. The web server proxies API requests to the API port. For example, in separate PowerShell terminals:

```powershell
# Teammate 1
$env:PORT = "5001"
$env:VITE_PORT = "5174"
$env:CLIENT_URL = "http://localhost:5174"
npm run dev
```

```powershell
# Teammate 2
$env:PORT = "5002"
$env:VITE_PORT = "5175"
$env:CLIENT_URL = "http://localhost:5175"
npm run dev
```

Choose different unused port pairs for additional teammates. If each teammate runs the app on their own computer, the default ports do not conflict.

For Google OAuth on a non-default web port, also set `GOOGLE_CALENDAR_REDIRECT_URI` to `http://localhost:<VITE_PORT>/api/calendar-integrations/providers/google/callback` and register that exact URI in Google Cloud.

### Optional: local AI model for the chatbot

The "Ask the Advisor" chatbot uses a free, open-source model run locally by [Ollama](https://ollama.com). The website assistant and Peer Tutor features can use this same local model through `LLM_PROVIDER=auto` or `LLM_PROVIDER=ollama`. No API key and no internet connection are needed once the model is downloaded. Without Ollama the Advisor chatbot still works: it answers with built-in sentences made from the same data, and its header shows "AI offline: basic answers".

```powershell
winget install Ollama.Ollama    # or download the installer from https://ollama.com/download
ollama pull qwen2.5:3b          # about 2 GB, runs on a laptop with 8 GB of RAM
```

Ollama starts in the background after installation. On a machine with 16 GB of RAM or more, `qwen2.5:7b` or `llama3.1:8b` gives better wording: pull it and set `OLLAMA_MODEL` in `server/.env`. The first answer after a restart takes longer while the model loads; opening the chat window starts loading it.

### Seeded accounts

Every account created by `seed:dev` uses the password **`password123`**.

| Email | Role |
| --- | --- |
| `seed.admin@guc.edu.eg` | Administrator |
| `seed.coordinator@guc.edu.eg` | Coordinator |
| `seed.advisor1@guc.edu.eg` … `seed.advisor5@guc.edu.eg` | Advisors |
| `seed.advisor6@guc.edu.eg` | Advisor account not yet in the advising system, for trying *Add advisor* (Req 11) |
| `ahmed.hassan@student.guc.edu.eg` (`52-10001`) | Advising student, schedule in *Draft* |
| `salma.youssef@student.guc.edu.eg` (`52-10002`) | Advising student, *Ready for Student Review* |
| `youssef.ali@student.guc.edu.eg` (`49-10005`) | Advising student, *Processed* |
| `nour.ibrahim@student.guc.edu.eg` (`58-10004`) | Advising student with no advisor |
| `seif.ashraf@student.guc.edu.eg` (`58-20001`) | Normal student |
| Team members' GUC emails, e.g. `omar.hamedaly@student.guc.edu.eg` (`58-90001` to `58-90007`) | Normal students, for trying the password reset with a real inbox address |

### More test-data scripts

Run from the repository root. Each script is safe to re-run (no duplicates) and only deletes data where noted.

| Script | Purpose |
| --- | --- |
| `npm run seed:records --workspace=@guc-schedule/server` | Reqs 54-56: academic history and transcripts (with First/Second Makeup results). |
| `npm run seed:notifications --workspace=@guc-schedule/server` | Req 5: sample notifications per role. Add `-- --reset` to restore read states or `-- --remove` to delete them. |
| `npm run seed:schedules --workspace=@guc-schedule/server` | Req 31: assigns seeded normal students to published group schedules and seeds one advising student per schedule state. Dry run unless `-- --apply`. |
| `npm run seed:advising-drafts --workspace=@guc-schedule/server` | Draft schedules for advising students. |
| `npm run seed:validation-scenarios --workspace=@guc-schedule/server` | Draft schedules that trigger each validation issue (Reqs 79-82). |
| `npm run seed:removal-requests --workspace=@guc-schedule/server` | Sample mandatory-course removal requests. |
| `npm run seed:chatbot --workspace=@guc-schedule/server` | Feature 2: chatbot demo student `demo.seed.chatbot@student.guc.edu.eg` (`55-77001`, password `Password123!` or `SEED_DEFAULT_PASSWORD`): GPA 2.9, 103 completed hours and five current courses including CSEN 1003 Compiler. Needs the curriculum and an Active or Upcoming term. |
| `npm run seed:opportunities --workspace=@guc-schedule/server` | Opportunities: 7 open ones (nursery babysitter, GUC School tutors, graduation usher and others), 2 finished ones, and the demo students `opp.normal@student.guc.edu.eg` and `opp.advising@student.guc.edu.eg` (password `Opportunities-2026!`). Run it again once the open ones have started to add a new round. |
| `npm run seed:risk --workspace=@guc-schedule/server` | Creates scenarios for the Student Risk Radar. |
| `npm run seed:autobuilder --workspace=@guc-schedule/server` | Creates Auto-Builder schedule and preference scenarios. |
| `npm run seed:analytics --workspace=@guc-schedule/server` | Creates Capacity & Demand Analytics scenarios. |
| `npm run seed:opportunities --workspace=@guc-schedule/server` | Creates development opportunities and sign-up scenarios. |
| `npm run cleanup:normal-advisors --workspace=@guc-schedule/server` | Lists normal students wrongly linked to an advisor. Dry run unless `-- --apply`. |

## API References

- **Base URL:** `http://localhost:5000/api`
- **Authentication:** call `POST /auth/login`, then send `Authorization: Bearer <token>` (the browser also receives an httpOnly `token` cookie).
- **Response format:** `{ "success": true, "message": "…", "data": … }`; errors are `{ "success": false, "message": "…" }` with the matching HTTP status (`400`, `401`, `403`, `404`, `409`, `422`, `501`).

**Example: log in**

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "seed.coordinator@guc.edu.eg", "password": "password123" }
```

```json
{
  "success": true,
  "message": "Login successful.",
  "token": "<JWT>",
  "user": { "id": "…", "fullName": "Seed Coordinator", "email": "seed.coordinator@guc.edu.eg", "role": "coordinator", "accountStatus": "active" }
}
```

### Main endpoints

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | Public | Log in with a GUC email and password |
| `GET` | `/auth/me` | Logged in | Current user |
| `POST` | `/auth/forgot-password` → `/auth/verify-otp` → `/auth/reset-password` | Public | OTP password reset |
| `POST` | `/auth/logout` | Logged in | End the session |
| `GET` | `/users/profile/me` | Logged in | Profile with role-specific details |
| `GET` | `/notifications` · `PATCH /notifications/:id/read` · `PATCH /notifications/mark-all-read` | Logged in | Notification inbox |
| `GET` | `/mails` · `GET /mails/unread-count` · `PATCH /mails/:id/read` | Logged in | Stored copies of the official emails sent to you (API only) |
| `GET` | `/weekly-schedules/me` | Students | Own weekly schedule (Req 31) |
| `GET` | `/weekly-schedules/students/:id` | Staff | A student's weekly schedule |
| `GET` | `/schedules/me/processed` (add `?format=pdf` for a PDF) | Students | Processed schedule (Req 49) |
| `GET` | `/schedules/me/swap-groups` | Normal student | Eligible swap groups (Req 34) |
| `POST` / `GET` | `/schedules/me/swap-requests` | Normal student | Submit a whole-schedule swap request / list own requests (Reqs 35, 38) |
| `POST` | `/schedules/me/swap-requests/:id/withdraw` | Normal student | Withdraw an open swap request (Req 39) |
| `GET` | `/schedules/swap-requests/open` | Normal student | Anonymous open requests the student may complete (Req 36) |
| `POST` | `/schedules/swap-requests/:id/complete` | Normal student | Complete a swap; the first valid completion wins (Req 37) |
| `POST` / `GET` | `/slot-change-requests/me` | Advising student | Request a slot change / list own requests and responses (Reqs 40, 41) |
| `POST` | `/slot-change-requests/me/:id/withdraw` | Advising student | Withdraw a pending slot-change request (Req 42) |
| `GET` | `/slot-change-requests?q=&status=&advisorId=&courseCode=&from=&to=` | Advisor, Coordinator | List, search and filter slot-change requests (Reqs 43-45) |
| `GET` | `/slot-change-requests/:requestId` · `/slot-change-requests/:requestId/alternatives` | Advisor, Coordinator | Request details and alternative slots (Reqs 46, 47) |
| `PATCH` | `/slot-change-requests/:requestId/decision` | Advisor, Coordinator | Approve (with `replacementSlotId`) or reject a request (Req 48) |
| `POST` / `PUT` | `/terms` · `/terms/:id` | Administrator | Create or update an academic term and its deadlines (Reqs 16, 17) |
| `PATCH` | `/offerings/:id/publication` | Administrator | Publish or unpublish a course offering (Req 27) |
| `GET` | `/students` · `GET /students/:id` | Coordinator, Administrator | Student directory and details |
| `PATCH` | `/students/:id/account-status` | Administrator | Activate or deactivate an account |
| `PUT` | `/students/:id/advisor` | Coordinator | Assign or reassign an advisor (Req 14) |
| `GET` | `/students/me/advisor` | Advising student | Own advisor (Req 15) |
| `GET` | `/advisor/students` · `/advisor/students/filter-options` | Advisor | Advisees with search and filters |
| `GET` / `POST` / `PUT` / `DELETE` | `/slot-management/students/:studentId/offerings/:offeringId/slots[/:slotId]` | Advisor, Coordinator | Manage draft schedule slots (Reqs 75-78) |
| `GET` | `/schedule-workflow/students/:studentId/validation` | Advisor, Coordinator | Validate a draft (Req 79) |
| `POST` | `/schedule-workflow/students/:studentId/ready` · `/process` · `/reopen` | Advisor, Coordinator | Move a schedule through its statuses (Reqs 80-82) |
| `GET` | `/schedule-templates` · `POST /schedule-templates` · `POST /schedule-templates/:id/assign` | Coordinator | Standard group schedules and student assignment (Req 30) |
| `GET` / `POST` / `PUT` / `DELETE` | `/courses[/:id]` | Read: logged in · Write: Administrator | Course catalogue |
| `POST` | `/offerings/duplicate` | Administrator | Copy a past term's offerings (Req 24) |
| `GET` | `/schedule-activity-history` · `/schedule-activity-history/export` | Coordinator, Administrator | Filter, search and export activity as CSV (Reqs 124-126) |
| `GET` | `/schedule-history/student/:studentId` · `/schedule-history` | Coordinator, Administrator | Recorded schedule history (Req 123) |
| `GET` | `/extra-hours-requests/approved` · `PATCH …/approved/:id/payment-choice` · `POST …/approved/:id/pay-now` | Advising student | Approved extra hours and payment (Reqs 88-91) |
| `GET` | `/calendar-integrations/me` · `/calendar-integrations/providers/google/connect` | Students | Google Calendar connection status and OAuth sign-in link (Req 116) |
| `POST` | `/calendar-integrations/providers/google/sync` | Students | Sync the processed schedule to Google Calendar (Req 116) |

### Graduation plans and exit exams (prefix `/api/graduation`)

| Req | Endpoint | Role | Behaviour |
| --- | --- | --- | --- |
| 103 | `GET /students/:studentId/remaining` | Advisor | Remaining courses with offering seasons and failed flags, upcoming terms and per-term credit-hour limits. |
| 103/106 | `POST /plans` | Advisor | Creates a plan that always starts as a private `Draft`. |
| 104 | `PUT /plans/:id` | Creator | Updates a draft (`403` for other advisors, `409` once submitted). |
| 105 | `DELETE /plans/:id` | Creator | Deletes a draft only (`409` after submission). |
| 107 | `POST /plans/:id/submit` | Creator | Validates course coverage, offering seasons, prerequisite order and credit limits; `422` returns `data.errors = [{ field, message }]`. |
| 108 | `POST /students/:studentId/exit-exam-requests` | Advisor | Allowed only when exactly one failed course remains. |
| 109 | `GET /exit-exam-requests`, `POST /exit-exam-requests/:id/approve` or `/reject` | Coordinator | Decisions require a `responseNote`. |
| 110/111 | `GET /plans?status=&advisorId=&submittedFrom=&submittedTo=`, `GET /plans/:id` | Advisor / Coordinator | Advisors see their own plans; the coordinator sees every non-draft plan, with filters. |

### Ask the Advisor chatbot (prefix `/api/chat`)

Advising students only (`401` without a session, `403` for every other role). Every answer is about the logged-in student; no route accepts a student id.

| Method | Endpoint | Body | Response `data` |
| --- | --- | --- | --- |
| `POST` | `/` | `{ "message": "…", "sessionId": "<optional>" }` (1-1000 characters) | `{ sessionId, reply, mode, plan, links }`. `mode` is `llm` (worded by the model), `fallback` (built-in wording), `rules` (fixed reply) or `guardrail` (refused). `plan` is set when a GPA plan was made: `{ status, targetGpa, currentGpa, projectedGpa, termsUsed, minTermsNeeded, slack, rows: [{ code, name, creditHours, targetGrade, letter, cap, locked }], assumptions, warnings }`. `links` are in-app links such as `/roadmap?highlight=CSEN%20301`. Limited to `CHAT_RATE_LIMIT_PER_MIN` messages a minute (`429` with `Retry-After`). |
| `GET` | `/status` | | `{ provider, model, available, reason, mode }`; also starts loading the model. |
| `GET` | `/:sessionId` | | `{ sessionId, messages, plannerState }` for the caller's own session (`404` otherwise). |
| `DELETE` | `/:sessionId` | | Deletes the caller's own session (`404` otherwise). |

How it works: the backend calculates and the model only words the answer.

1. Fixed rules refuse questions about another student (another student ID, an email address, "my friend's GPA") before the model sees them.
2. A parser recognises common questions (course codes and names, target GPA, grade caps such as "Networks max B") and runs the matching tools. For other messages the model picks tools through Ollama's tool calling.
3. The tools are `get_my_profile`, `get_my_academic_history`, `get_my_degree_roadmap`, `check_course_eligibility`, `get_course_unlocks`, `get_my_schedule_status` and `plan_gpa`. All are read-only, scoped to the signed-in student and built on the shared academic-progress services. None returns the staff-only Risk Radar score.
4. A draft answer is built from the tool results. The model rewords it, and if the model adds a number or course code that is not in the draft, or is offline, the draft is sent instead. GPA plans are always sent in the exact draft wording, and the target, horizon and caps passed to the planner always come from the student's own words, never from the model.

The GPA planner (`server/src/services/chat/gpaPlanner.js`) is a pure function on the German scale (lower is better). For one term, the grade-point budget is `B = T × (H + Σh) − G × H`. If even the best allowed grades exceed `B`, it adds later terms (the student's credit-hour allowance at an assumed 1.7 average, or at the target itself when the target is better than 1.7) until the target fits, up to 8 terms. Otherwise it finds the easiest uniform grade that fits by bisection, keeps capped courses at their cap, snaps to real grades, and then improves the worst targets first until the budget holds. Caps accumulate across the conversation in the `chatsessions` collection, which expires 24 hours after the last message. The repeated-course rule (a retake replaces the old grade) lives in `applyRetakeRuleToBase`.

### Opportunities (prefix `/api/opportunities`)

Extracurricular work that any student, normal or advising, can sign up for, such as babysitting in the GUC nursery, tutoring in the GUC School or ushering at the graduation ceremony.

| Method | Endpoint | Who | Behaviour |
| --- | --- | --- | --- |
| `GET` | `/?q=&category=&page=` | Students | Opportunities that are open and have not started, with duration, pay and places left. Categories: `childcare`, `tutoring`, `events`, `campus`, `other`. |
| `POST` | `/:id/sign-ups` | Students | Takes a place immediately. `409` when already signed up, full, closed or started. |
| `GET` | `/sign-ups/me` | Students | Own sign-ups with their status. |
| `POST` | `/sign-ups/:signupId/opt-out` | Students | Leaves an active sign-up at any time and frees the place. |
| `GET` | `/sign-ups/:signupId/certificate` | Students | Certificate PDF of an own, completed sign-up; `409` otherwise. |
| `GET` | `/manage?q=&category=&page=` | Administrator | Every opportunity, including closed and finished ones. |
| `POST` / `PUT` | `/` · `/:id` | Administrator | Create or edit: `{ title, department, category, description, commitment, startDate, endDate, pay, places, status }`. `places: null` means no limit; `status` is `open` or `closed`. |
| `GET` | `/:id/sign-ups` | Administrator | Students who signed up. |
| `POST` | `/:id/completions` | Administrator | `{ signupIds, decision }` with `completed` or `not-completed`, only after the last day. |

The rules:

- **Pay** must be a whole amount from 2000 to 3500 EGP. It is shown to students but not paid through the app.
- **Duration** comes from the first and last day, both included. Twelve weeks or more is shown as a whole semester.
- **Sign-ups need no approval** and close on the first day, so everyone who gets a certificate was there for the full duration.
- **Certificates** exist only for sign-ups the administrator confirmed as completed after the last day. A sign-up that was opted out of can never be completed. A student who leaves before the first day may sign up again while there is a place.
- **Notifications** tell students when their certificate is ready, when they were recorded as not completed, and when the dates or pay change.
- A finished opportunity can no longer be edited, so certificates do not change afterwards.

## Tests

```bash
npm test                                   # both workspaces
npm test --workspace=@guc-schedule/client  # Vitest (no database needed)
npm test --workspace=@guc-schedule/server  # node:test + supertest (needs MONGODB_URI)
```

- **Client:** 54 test files and 233 tests with **Vitest** and **React Testing Library**. They render pages and components with mocked services and check what the user sees and can do.
- **Server:** 82 test files with Node's built-in runner and **supertest**, calling the real Express app. Each file runs in its own `guc_test_<file>` database and refuses to run against any other database, so development data is never touched.

### Examples of automated tests

| # | Test (file) | What it checks |
| --- | --- | --- |
| 1 | `Req 14: assigning an advisor to a NORMAL student is rejected with 400 and nothing is saved` (`server/tests/assignAdvisor.req14.test.js`) | Advisors can only be assigned to advising students. |
| 2 | `Req 80: ready is refused with the issues while blocking issues exist; DB unchanged` (`server/tests/scheduleWorkflow.req79-82.test.js`) | A draft with blocking issues cannot move to *Ready*. |
| 3 | `Req 31: an advising student never sees an incomplete draft, only Ready for Student Review or Processed` (`server/tests/weeklySchedule.req31.test.js`) | Students only see schedules they are allowed to see. |
| 4 | `Req 116: token envelopes encrypt OAuth credentials and detect tampering or the wrong key` (`server/tests/calendarIntegration.req116.test.js`) | Calendar tokens are encrypted and tamper-proof. |
| 5 | `Req 126: exports the matching displayed history as a spreadsheet-safe CSV` (`server/tests/activityExport.req126.test.js`) | The CSV export matches the filters and neutralises formula injection. |
| 6 | `Password Reset - OTP Generation produces valid 6-digit numeric strings` (`server/tests/passwordReset.test.js`) | OTP format for password reset. |
| 7 | `marks one notification as read and updates the page count and the bell badge together` (`client/src/pages/NotificationsPage.test.jsx`) | The inbox and the header bell stay in sync. |
| 8 | `lists connected calendar status and syncs a processed schedule` (`client/src/components/calendar/CalendarIntegrationPanel.test.jsx`) | The calendar panel shows the connection state and syncs. |

### Manual (Postman) checks for Requirements 14 and 15

Log in first with `POST /auth/login` and send the returned token as `Authorization: Bearer <token>`.

**Req 14 — `PUT /students/:id/advisor` (Coordinator only).** `:id` is a student-profile id, user id or student ID (e.g. `58-10004`). Body: `{ "advisorEmail": "seed.advisor1@guc.edu.eg" }` or `{ "advisorId": "<advisor user id>" }`.

| # | As | Request | Expected |
| --- | --- | --- | --- |
| 1 | Coordinator | `PUT /students/58-10004/advisor` with an active advisor | `200`, "Advisor assigned successfully.", `data.advisor` set |
| 2 | Coordinator | `PUT /students/52-10001/advisor` with a different active advisor | `200`, "Advisor reassigned successfully."; the previous advisor stays in `advisorHistory` |
| 3 | Coordinator | `PUT /students/58-20001/advisor` (normal student) | `400`, "Advisors can only be assigned to advising students." |
| 4 | Coordinator | `PUT /students/99-99999/advisor` (unknown) | `404`, "Advising student not found." |
| 5 | Coordinator | body with a removed advisor's email | `400`, "This advisor has been removed from advising." |
| 6 | Administrator / Advisor / student | any of the above | `403` |
| 7 | no token | any of the above | `401` |

**Req 15 — `GET /students/me/advisor` (Advising students only).**

| # | As | Expected |
| --- | --- | --- |
| 1 | `ahmed.hassan@student.guc.edu.eg` | `200`, `{ "advisor": { "fullName": "Mona Adel", "email": "seed.advisor1@guc.edu.eg" } }` |
| 2 | `nour.ibrahim@student.guc.edu.eg` | `200`, `{ "advisor": null }`, "No advisor has been assigned to you yet." |
| 3 | `seif.ashraf@student.guc.edu.eg` (normal student) | `403` |
| 4 | Advisor / Coordinator / Administrator | `403` |
| 5 | no token | `401` |

## How to Use

1. Start the app (see [Installation](#installation)) and open <http://localhost:5173>.
2. Sign in with one of the [seeded accounts](#seeded-accounts). The sidebar and dashboard adapt to your role.
3. Some typical journeys:
   - **Advisor:** *Advisees* → open a student → *Draft courses* → *Manage slots* → *Validate schedule* → *Ready for review*.
   - **Advising student:** *My Schedule* to review the draft; *Preferences* to submit priorities; *Extra Hours* to pay or defer an approved request.
   - **Coordinator:** *Pending Work* or the dashboard's latest updates → review removal, graduation-plan, exit-exam or extra-hours requests → *Process* advising schedules; export history as CSV.
   - **Normal student:** *My Schedule* → *Print* or *Download PDF*; *Swap Groups* to compare groups and request a swap; *Swap Requests* to complete an open swap or manage your own; *Profile* → *Calendar synchronization* to add the schedule to Google Calendar.
   - **Advising student (slot changes):** *Slot Changes* → *Request change* on a slot, then follow the response under *My requests*.
   - **Administrator:** *Import Courses* to upload a catalogue CSV; *Students* to activate or deactivate accounts.
   - **Any student:** *Opportunities* → *Sign up*, then *Opt out* or *Download certificate* under *My sign-ups*.
   - **Administrator (opportunities):** *Opportunities* → *New opportunity*; after the last day, *Sign-ups* → select students → *Confirm completion*.

## Contribute

Contributions are welcome, and the [Build Status](#build-status) list is a good place to start. Good first contributions:

- fix the failing server tests and the four lint errors listed under Build Status;
- make Pending Work and the Academic History table fit phone screens;
- add an app-wide error boundary and code-split the routes;
- set up a shared team SMTP account so every teammate's server delivers real email;
- add more end-to-end tests.

To contribute:

1. Read `Ground_Rules!!!.md` (one feature per branch, focused pull requests, no secrets in commits).
2. Branch from an up-to-date `main`: `git checkout -b feature/<short-name>`.
3. Keep `npm run lint` and `npm test` passing, and add a test named after the requirement you touch.
4. Open a pull request that explains what changed, which requirement it covers, and anything reviewers should know. Another team member reviews before merging.

## Credits

- **Course staff:** Assoc. Prof. Mervat Abuelkheir and the Advanced Computer Lab teaching assistants, for the requirements and guidance.
- **Documentation we relied on:** [React](https://react.dev/), [React Router](https://reactrouter.com/), [Vite](https://vite.dev/), [Express](https://expressjs.com/), [Mongoose](https://mongoosejs.com/docs/), [MongoDB](https://www.mongodb.com/docs/), [Node.js test runner](https://nodejs.org/api/test.html), [Vitest](https://vitest.dev/), [Testing Library](https://testing-library.com/docs/react-testing-library/intro/), [MDN Web Docs](https://developer.mozilla.org/), [PDFKit](https://pdfkit.org/), [Google Calendar API](https://developers.google.com/calendar/api).
- **Icons:** interface icons follow the [Lucide](https://lucide.dev/) icon set (ISC licence).
- **Fonts:** [Space Grotesk](https://fonts.google.com/specimen/Space+Grotesk), [Plus Jakarta Sans](https://fonts.google.com/specimen/Plus+Jakarta+Sans), [Inter](https://fonts.google.com/specimen/Inter) and [JetBrains Mono](https://fonts.google.com/specimen/JetBrains+Mono) via Google Fonts (SIL Open Font License).
- **AI assistance:** generative AI assistants were used for parts of the implementation and UI work. The chat logs are submitted with the project, as the course requires.
<!-- Team: add any YouTube videos, tutorials or articles you used below, one per line, e.g.
- [Video title](https://www.youtube.com/watch?v=...) — what it helped with
-->

## License

This project is released under the **MIT License**. Copyright © 2026 the `git-push-and-pray` team.

It uses third-party open-source software under these licences:

| Package(s) | Licence |
| --- | --- |
| `mongodb` (MongoDB Node.js driver) | **Apache License 2.0** |
| `react`, `react-dom`, `react-router-dom`, `axios`, `vite`, `@vitejs/plugin-react`, `express`, `mongoose`, `jsonwebtoken`, `cors`, `multer`, `csv-parse`, `pdfkit`, `vitest`, `@testing-library/react`, `jsdom`, `jest`, `supertest`, `eslint`, `prettier` | MIT |
| `bcryptjs` | BSD-3-Clause |
| `dotenv` | BSD-2-Clause |
| Lucide icons | ISC |
| Space Grotesk, Plus Jakarta Sans, Inter, JetBrains Mono | SIL Open Font License 1.1 |

No paid payment provider (such as Stripe) is used: extra-hours payments go through a sandbox gateway.
