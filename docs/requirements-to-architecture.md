# Requirements-to-architecture mapping

The supplied workbook contains 128 functional requirements. This skeleton preserves their module boundaries without implementing the workflows. The curriculum sheet identifies MET faculty and CS/DMET course data; it will be imported later rather than seeded now.

| Requirement area from workbook | Architectural location | Future implementation |
| --- | --- | --- |
| GUC identity, password reset, profiles, roles | `client/pages/PageCatalog.jsx`, `server/routes/auth`, `server/models/User.js`, `StudentProfile.js` | Authentication, OTP, profile views, RBAC |
| Student directory and advisor assignment | `client/src/components/students`, `server/src/routes/students`, `advisors` | Requirements 6.0–10.0 directory, search, eight combined filters, student detail modal and reversible soft account activation/deactivation implemented against `StudentProfile`/`User`; account mutations update only `User.accountStatus` and retain student, schedule and audit records. Workflow actions must maintain derived status fields. Filter options are based on the full loaded result set, while active search and filters combine with AND semantics. Login/authentication and advisor assignment history remain future work |
| Terms, catalogue, CS/DMET curriculum, offerings and slots | Catalogue route, `server/routes/terms,courses,offerings`, related models | CRUD, CSV import, slot capacity and publication |
| Standard schedules and normal-student swaps | Schedules and Requests routes, `schedule-templates`, `schedules`, `swaps` APIs | Template assignment, eligibility and atomic exchanges |
| Advising schedules and slot changes | Advising route, `advising`, `slot-change-requests` APIs, `Schedule.js` | Draft builder, validation, conflicts and transactions |
| Academic history, preferences and mandatory-course decisions | Students/Advising routes, `mandatory-course-removals` API | Transcript, eligibility and approval workflow |
| Extra-hours approvals, wallet and settlement | Finance route, `extra-hours-requests`, `financial-records` APIs | Requirement 89 wallet balance and transaction-history read API is implemented at `/api/advisor-wallet` (with `/api/view_advisor_wallet_bal_trans` retained as a compatibility alias) using `Wallet` and `WalletTransaction` models. Pricing, payment gateway, wallet funding/debits, refunds and receipts remain future work |
| Graduation plans and exit exams | Graduation route, `graduation-plans`, `exit-exam-requests` APIs | Private drafts, review and acceptance |
| Notifications, email, calendar OAuth and audit exports | Settings/Dashboard routes, `notifications`, `calendar-integrations`, `activity-history` APIs | Providers, event delivery and exports |

## Assumptions retained for later design

- The workbook specifies rules, but not final document formats, payment provider, token strategy, or external calendar provider. Those are integration decisions for their feature branches.
- `Schedule` uses a deliberately minimal entry shape. Capacity allocation, overlap validation and audit transactions require detailed design before implementation.
- Placeholder API mutating endpoints return `501` and never claim a database write succeeded.
