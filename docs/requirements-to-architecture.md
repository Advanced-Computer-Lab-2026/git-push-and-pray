# Requirements-to-architecture mapping

The supplied workbook contains 128 functional requirements. This map preserves their module boundaries and records which workflows are implemented versus still planned. The curriculum sheet identifies MET faculty and CS/DMET course data; administrators can import catalogue rows through the course CSV import workflow.

| Requirement area from workbook | Architectural location | Future implementation |
| --- | --- | --- |
| GUC identity, password reset, profiles, roles | `client/src/pages`, `server/src/routes/auth.routes.js`, `server/src/models/User.js`, `StudentProfile.js` | Main-branch JWT authentication, OTP password reset, profile views and role-based access are implemented |
| Student directory and advisor assignment | `client/src/components/students`, `client/src/pages/AdvisorStudents.jsx`, `server/src/routes/students.js`, `advisorRoutes.js` | Requirements 6–10 directory, search, combined filters, student details and reversible soft account activation/deactivation are implemented against `StudentProfile`/`User`. Requirements 50–53 add an advisor view of all advising students, cross-advisor ID/name/email search, combinable advisor/major/reason/schedule/request filters, and student details. Advisor assignment history is retained |
| Terms, catalogue, CS/DMET curriculum, offerings and slots | Catalogue route, `server/src/routes/terms,courses,offerings,adminCourseRoutes.js`, related models | Requirements 22–27 manage term offerings and slots. Requirement 24 is implemented by administrator-only `POST /api/offerings/duplicate`: copies eligible prior Winter/Spring/Summer offerings as unpublished drafts, skips target-term duplicates, resets slot assignments, and returns room/instructor conflict details. Requirement 128 administrator CSV import validates required columns and row values before any writes, reports row-level errors, and creates or updates courses by normalized course code |
| Standard schedules and normal-student swaps | Schedules and Requests routes, `schedule-templates`, `schedules`, `swaps` APIs | Template assignment, eligibility and atomic exchanges |
| Advising schedules and slot changes | Advising route, `advising`, `slot-change-requests` APIs, `Schedule.js` | Draft builder, validation, conflicts and transactions |
| Academic history, preferences and mandatory-course decisions | Students/Advising routes, `mandatory-course-removals` API | Transcript, eligibility and approval workflow |
| Extra-hours approvals, wallet and settlement | Finance route, `extra-hours-requests`, `financial-records` APIs | Requirement 89 wallet balance and transaction-history read API is implemented at `/api/advisor-wallet` (with `/api/view_advisor_wallet_bal_trans` retained as a compatibility alias) using `Wallet` and `WalletTransaction` models. Pricing, payment gateway, wallet funding/debits, refunds and receipts remain future work |
| Graduation plans and exit exams | `server/src/models/GraduationPlan.js`, `server/src/models/ExitExamRequest.js`, `server/src/routes/graduationPlanRoutes.js`, `server/src/routes/graduationPlanStudentRoutes.js`, `server/src/routes/exitExamStudentRoutes.js` | Requirements 112-115 include Coordinator graduation-plan review and advising-student views of accepted plans and their own exit-exam request statuses/Coordinator responses. Exit-exam request creation/review remains future work. |
| Notifications, email, calendar OAuth and audit exports | Settings/Dashboard routes, `notifications`, `calendar-integrations`, `activity-history` APIs | Providers, event delivery and exports |

## Assumptions retained for later design

- The workbook specifies rules, but not final document formats, payment provider, token strategy, or external calendar provider. Those are integration decisions for their feature branches.
- `Schedule` uses a deliberately minimal entry shape. Capacity allocation, overlap validation and audit transactions require detailed design before implementation.
- Placeholder API mutating endpoints return `501` and never claim a database write succeeded.
