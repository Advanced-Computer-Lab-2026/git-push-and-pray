# GUC University Schedule Management System

A MERN foundation for centralizing GUC scheduling and advising for Normal Students, Advising Students, Advisors, Coordinators, and Administrators. This repository is intentionally a runnable skeleton: it establishes module boundaries without implementing the scheduling workflows.

## Stack

React + Vite, Node.js, Express, MongoDB + Mongoose, React Router, Axios, ESLint, Prettier, and Node's built-in test runner with Supertest.

## Structure

```
client/src/          React pages, reusable components, routes, services, styles, constants
server/src/          Express config, routes, controllers, services, models, middleware, validators
docs/                Requirements mapping and future-design assumptions
```

The backend flow is `routes → controllers → services → models`. Generic placeholder route wiring keeps this initial repository small; each feature should replace its route/controller/service placeholder in its own branch as it is implemented.

## Install and run

Prerequisites: Node.js 20+ and MongoDB (only needed once a feature queries the database).

```bash
git clone <repository-url>
cd ACL_PROJECT
copy .env.example .env
npm install
npm run dev
```

This is an npm workspace. You can also start each app independently:

```bash
npm run client
npm run server
npm test
```

Client: `http://localhost:5173` · API health check: `http://localhost:5000/health`.

## Environment

Copy `.env.example` to `.env`. Never commit `.env`. The server starts without MongoDB when `MONGODB_URI` is omitted so that the skeleton can be explored; database-backed features must require a successful connection when implemented.

## Development guidelines

- Add screens in `client/src/pages` and reusable UI in `client/src/components`.
- Add frontend paths centrally in `client/src/routes/AppRoutes.jsx`; authorization belongs in `ProtectedRoute` and `RoleRoute`.
- Add API modules in `server/src/routes`, then controllers, services, models, and validators. Do not put business rules in route files.
- Keep roles in the shared role constants until a shared package is justified.
- Use focused feature branches and PRs. See `Ground_Rules!!!.md` for the team workflow.

## Requirements mapping

See [requirements-to-architecture.md](docs/requirements-to-architecture.md) for the workbook-derived module map, entities, and documented assumptions.
