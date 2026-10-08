# University Schedule Management System (GUC CSEN 704 / DMET 706), project rules

Stack: MERN (MongoDB, Express, React, Node). Follow the existing repo structure and conventions if present. If the repo is empty, use /backend (Express + Mongoose) and /frontend (React + Vite) with ESLint.

## Scope discipline (most important)
- Implement ONLY the requirement numbers named in the current prompt, from the "Functional Requirements" sheet of the course Excel file. Functional requirements are graded all-or-nothing: it must work on front-end, back-end AND be reflected in the database.
- If something outside the named requirements is needed ONLY to test (e.g. login, seed data), build the minimum possible and state the requirement number it belongs to in code comments and in your final report. Do not gold-plate those.
- Do not add extra pages, buttons, tabs, menus or placeholder UI for requirements that are not in scope. No dead controls.
- Sprint 1 only. Do not build Sprint 2 workflows. Where a Sprint 1 screen needs data that a Sprint 2 workflow would normally produce, use seeded fields.

## Roles and auth
- No sign-up exists. Credentials already exist in the DB. Staff emails end in @guc.edu.eg, student emails in @student.guc.edu.eg. Only active accounts can log in (Req 1).
- Enforce role checks on the SERVER for every protected route (401 unauthenticated, 403 wrong role). Hiding UI is never enough.
- Reuse the existing auth approach if one exists. Otherwise: bcrypt-hashed passwords, JWT in an httpOnly + SameSite cookie, never in localStorage. Never return password hashes or internal fields in API responses.

## Backend quality
- Validate and sanitise all input (query params, params, body, files). Coerce query params to strings to block NoSQL operator injection. Escape user text before using it in a regex.
- Consistent JSON error shape: { message, code, details? } with correct HTTP status codes.
- Secrets only in .env (provide .env.example). Never commit .env or node_modules.
- Seed scripts must be idempotent (safe to re-run) and documented in the README. Evaluation DB sheet requires: 10 advising students (student ID, full name, GPA, faculty MET, major CS or DMET, academic standing Probation/Good Academic Standing, study group/semester, enrollment status), all CS and DMET courses, 10 electives, 5 advisors, 1 coordinator, 1 administrator.
- Add Jest + supertest tests for the new endpoints (success, validation failure, 401, 403). The README needs at least 5 tests in total across the project.

## UI/UX rules (graded subjectively in Sprint 3 from the Non-functional sheet)
Information architecture: logical layout, no random buttons, no large empty areas, correct menus.
Feedback: loading, success and error states for every async action; disabled-while-submitting buttons.
Reversible navigation: every page has a visible way back (links/breadcrumbs). NEVER rely on the browser back button. Preserve search/filter state in the URL.
Design for errors: inline, specific, actionable messages; empty states; retry on failure.
Consistency: reuse shared components (Button, Input, Select, Table, Badge, PageHeader, EmptyState, ErrorState, Spinner). Same spacing, radii, typography and colour tokens everywhere. Define design tokens (CSS variables) once.
Accessibility and web basics: semantic HTML (header/nav/main, real table markup with scope on th, real <a>/<button>), every input has a visible label, visible focus rings, WCAG AA contrast, never colour-only status (badges include text), keyboard operable, aria-live for result counts and async status, responsive from 360px up (tables scroll inside their own overflow container, never the page body), prefers-reduced-motion respected, document title per page.

## Skills
Check which of these are installed (list skills) and USE them: Leonxlnx/taste-skill, emilkowalski/skill, vercel-labs/agent-skills. If any is missing, tell me in your report; do not silently skip it.
- taste-skill: avoid generic template-looking UI. Make deliberate typography, spacing and colour choices, but keep the result sober and professional, as a university tool.
- emilkowalski/skill: purposeful, subtle motion only. Roughly 120-200ms, ease-out, animate transform/opacity only, tactile :active feedback on buttons, no animation on high-frequency interactions (typing in search), reduced-motion fallback.
- vercel-labs/agent-skills: apply the React best-practices guidance while writing components (avoid fetch waterfalls, avoid unnecessary re-renders, keep bundles lean), and AFTER building run the web-design-guidelines review against every file you changed, then fix the findings.

## Git rules (course requirement)
- Only work on current branch , named in the prompt. Never commit directly to main.
- At least THREE meaningful commits per sprint per contributor: no 1-line, comma/semicolon, or copy-paste commits. Commit frequently with clear messages (e.g. feat(advisor): add students list endpoint).
- NEVER run: git push --force, git rebase, git switch -C, git reset --hard, git clean -fd, or any history-rewriting command. Do NOT push and do NOT merge. Commit locally on the feature branch only. I will push and open the PR myself.
- Main must always remain a working version.

## AI chatlog export (course deliverable, completion check only)
As the LAST step of every prompt, export this session's conversation to a .txt file in the project root, named as the prompt specifies.
1. Claude Code stores transcripts as JSONL in ~/.claude/projects/<project-folder-encoded>/. Pick the most recently modified .jsonl for the current working directory.
2. Run a ONE-OFF node script (do not commit the script) that writes each user and assistant text message, in order, as plain text: a "USER:" / "ASSISTANT:" label, a timestamp if present, then the message text. Skip tool-result noise but keep a one-line "[tool used: <name>]" marker for tool calls.
3. Save as the filename given, verify it is non-empty, and commit it on the feature branch.
4. Do not paste secrets (passwords, tokens, .env values) into the conversation. If any appear in the export, redact them.
5. If the transcript cannot be found, tell me, and I will use the built-in /export command instead.

## Final report format (every prompt)
1) Files created/changed, 2) requirement numbers implemented, 3) any extra requirement numbers touched only for testing, 4) assumptions made, 5) how to run and test (commands + seeded credentials), 6) known limitations to list in README "Build Status", 7) skills used and what for.