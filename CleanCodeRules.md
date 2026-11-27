# Clean Code & Dead Code Removal Rules

Instructions for an AI coding assistant (or a human reviewer) on how to remove dead code and keep the codebase clean. Drop this file in the project root and reference it from `CLAUDE.md`, `AGENTS.md`, or `.cursorrules`.

---

## 1. Core Principles

1. **Delete, don't comment out.** Version control is the history. Commented-out code is dead code.
2. **Behavior must not change.** Cleanup is refactoring. If a change alters what the program does, it is not cleanup. Stop and flag it.
3. **Prove it's unused before deleting.** Never delete based on a guess or a name that "looks unused."
4. **Small, reviewable steps.** One kind of cleanup per commit.
5. **Leave the code better than you found it, but only within the scope of the task.**

---

## 2. What Counts as Dead Code

Remove the following when verified unused:

- Unused variables, constants, and parameters
- Unused imports / `require` / `using` / `#include`
- Unused functions, methods, classes, and modules
- Unreachable code (after `return`, `throw`, `break`, `continue`; branches that can never run)
- Conditions that are always true or always false (`if (true)`, `if (false)`)
- Commented-out code blocks
- Obsolete feature flags and the branches they guard
- Unused routes, endpoints, and controllers
- Unused CSS classes, assets, and static files
- Unused config keys and environment variables
- Unused dependencies in `package.json`, `requirements.txt`, `pom.xml`, etc.
- Stale `TODO` / `FIXME` comments that refer to work already done
- Debug leftovers: `console.log`, `print`, `debugger`, temporary test data
- Empty files, empty `catch` blocks that serve no purpose, empty handlers
- Duplicate code that can be replaced by a single shared function

---

## 3. Verification Checklist (Before Deleting Anything)

Run through every step. If any step is uncertain, **do not delete**; leave a note instead.

- [ ] Search the whole repo for the symbol name (functions, classes, constants, routes, CSS classes).
- [ ] Check for **dynamic usage**: string-based lookups, reflection, `eval`, `require(variable)`, `getattr`, dependency injection, decorators, dynamic imports.
- [ ] Check for **external consumers**: public APIs, exported library functions, REST endpoints called by a frontend or another service, CLI commands, scheduled jobs.
- [ ] Check **config and non-code files**: JSON/YAML, templates, SQL, migrations, Dockerfiles, CI pipelines, docs.
- [ ] Check **tests**: if only tests use it, the code may still be dead. Remove the code and its tests together, and say so.
- [ ] Run the linter / static analyzer (see Section 8) and confirm it agrees.
- [ ] Run the full test suite and build **before and after** the change.

### Do NOT delete without explicit approval

- Public or exported APIs of a library or shared package
- Database migrations, seed files, and schema definitions
- Framework entry points and lifecycle hooks that are called implicitly (e.g. `main`, `componentDidMount`, Express error-handling middleware, Django signals)
- Code behind a feature flag that is still active in any environment
- Anything marked `@deprecated` that may still have external callers
- Code with a comment explaining why it looks unused

---

## 4. Cleanup Workflow

1. **Baseline:** run tests, lint, and build. Record the results.
2. **Detect:** use tooling (Section 8) to list candidates.
3. **Verify:** apply the checklist in Section 3 to each candidate.
4. **Remove:** delete in small groups, one category at a time (imports, then variables, then functions, then files).
5. **Re-run:** tests, lint, and build must match or beat the baseline.
6. **Report:** summarize what was removed, what was skipped, and why.

### Commit rules

- Separate commits for: dead code removal, formatting, renaming, and logic changes.
- Never mix cleanup with feature work or bug fixes.
- Commit message format: `chore: remove unused <thing> from <area>`

---

## 5. Clean Code Rules

### Naming
- Names reveal intent: `getActiveUsers()`, not `getData()`.
- No single-letter names except short loop indices.
- Functions are verbs, variables and classes are nouns, booleans read like questions (`isValid`, `hasAccess`).
- Be consistent: pick one convention (`camelCase`, `snake_case`) per language and keep it.

### Functions
- Do one thing. If you need "and" to describe it, split it.
- Keep functions short (aim for under ~30 lines).
- Limit parameters (aim for 3 or fewer). Group related ones into an object.
- Avoid boolean flag parameters. Prefer two clearly named functions.
- Use early returns to avoid deep nesting (max ~3 levels).
- Avoid side effects, or make them obvious from the name.

### Structure
- Remove duplication (DRY), but don't abstract until the same code appears at least three times.
- Keep files focused: one responsibility per module.
- Group related code together and keep imports at the top, ordered and grouped.
- Avoid circular dependencies.

### Constants and magic values
- Replace magic numbers and strings with named constants.
- Keep configuration out of code (use environment variables or config files).

### Comments
- Comments explain **why**, not **what**. If a comment restates the code, delete the comment or improve the code.
- Remove outdated, misleading, and redundant comments.
- Use docstrings / JSDoc / Javadoc for public interfaces.

### Error handling
- No empty `catch` blocks. Handle, log with context, or rethrow.
- Fail fast with clear error messages.
- Don't swallow errors to make code look tidy.

### Modern language use
- Prefer `const` over `let`, and never use `var` (JavaScript).
- Prefer `async/await` over nested callbacks and long promise chains.
- Use built-in methods (`map`, `filter`, `reduce`, list comprehensions) over manual loops when clearer.
- Remove deprecated API usage when a supported replacement exists.

---

## 6. Language-Specific Notes

### JavaScript / Node.js / Express
- Remove unused `require` / `import` statements and unused `npm` packages.
- Remove unused middleware, routes, and controller methods (verify the frontend doesn't call them).
- Remove stray `console.log` statements. Use a proper logger.
- Don't leave unused `async` on functions that never `await`.
- Check `package.json` scripts that reference files that no longer exist.

### React
- Remove unused components, hooks, props, and state variables.
- Remove unused CSS / Bootstrap classes and unused assets.
- Don't leave empty `useEffect` hooks or unused imports of icons and libraries.

### Python
- Remove unused imports and variables (`_` prefix for intentionally unused ones).
- Remove unused functions, classes, and `if __name__ == "__main__":` blocks that run nothing useful.
- Prefer f-strings, comprehensions, and context managers where clearer.

### Java
- Remove unused imports, private methods, fields, and local variables.
- Remove unused classes only after checking reflection, Spring annotations, and XML config.
- Avoid empty methods and unnecessary getters/setters.

### SQL
- Remove unused tables, columns, views, and stored procedures only with explicit approval and a migration.
- Replace `SELECT *` with explicit column lists.

---

## 7. Safety Rules for the AI Assistant

- **When unsure, don't delete.** Add a note and ask.
- Never delete files outside the scope the user asked about.
- Never rewrite working logic "to make it cleaner" without being asked.
- Never change public interfaces, function signatures, or API responses as part of cleanup.
- If tests fail after a removal, **revert that removal** and report it.
- Do not remove code just because tests don't cover it.
- Always list what was removed in the final summary.

### Final report format

```
## Cleanup Summary

Removed:
- <file>: <what> (verified unused by: <how>)

Skipped (needs confirmation):
- <file>: <what> (reason: <why uncertain>)

Verification:
- Tests: <pass/fail, before vs after>
- Lint: <result>
- Build: <result>
```

---

## 8. Recommended Tooling

| Language | Tools |
|---|---|
| JavaScript / TypeScript | ESLint (`no-unused-vars`, `no-unreachable`, `no-console`), `knip`, `ts-prune`, `depcheck`, `unimported`, Prettier |
| Python | `vulture`, `ruff` (`F401`, `F841`), `autoflake`, `pylint`, `black` |
| Java | IntelliJ inspections, SonarLint, Checkstyle, PMD, SpotBugs |
| CSS | PurgeCSS, `uncss` |
| General | `git grep`, `git log -S <symbol>`, test coverage reports, SonarQube |

Example commands:

```bash
# JavaScript
npx eslint . --rule '{"no-unused-vars":"warn"}'
npx depcheck
npx knip

# Python
vulture .
ruff check . --select F401,F841
```

---

## 9. Definition of Done

A cleanup is complete when:

- [ ] No unused imports, variables, functions, or files remain in the touched area
- [ ] No commented-out code remains
- [ ] Linter reports no new warnings
- [ ] All tests pass and the build succeeds
- [ ] Behavior is unchanged
- [ ] The summary lists everything removed and everything skipped