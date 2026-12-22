# Access module: design

Status: agreed, not yet implemented. Written 22 Dec 2026 from the `/improve-codebase-architecture` review and the grilling round that followed.

## Why

`app/lib/access.server.ts` is the one place that decides who may read a course's content and who counts as course staff. Four routes import it. About 26 role and ownership checks sit inline in 11 other route files. Nothing tests the access rules, and the module reads the database and the country at call time, so a test can't run it directly.

## Decisions

Glossary terms (in `GLOSSARY.md`):

- **Access**: the right to read a Course's content (lesson bodies, comments). An Enrollment gives a Student Access, unless the country check blocks it. Course Staff always have Access.
- **Course Staff**: the Instructor who owns a Course, and any Platform Admin, for that one Course. Exempt from the country check.
- "Enrollment" keeps "Access" on its avoid list. "Platform Admin" keeps "Staff" on its avoid list.

Design:

1. **Factory with dependencies.** `createAccess({ db, resolveCountry })` replaces the module-level `db` import and the direct call to `resolveCountry`. The entry point keeps the existing names for routes. Tests pass the in-memory database from `createTestDb()` and a stub country resolver.
2. **Real database in tests, stubs only for outside things.** Data comes from seeded rows, not mocks of Drizzle.
3. **PPP purchase.** Use the newest individual purchase, ordered by `createdAt` then `id`, the same rule `getRefundOffer` uses. The current `findPurchase` has no ordering, so a student who rebuys after a refund gets an arbitrary row.
4. **Rename `isStaff` to `isCourseStaff`** in `access.server.ts` and the parameter in `comments.server.ts`.
5. **Shared guards.**
   - One 403 message per guard. Status codes don't change.
   - The 401 text "Select a user from the DevUI panel." stays, because CLAUDE.md documents it.
   - `requireAdmin` moves from the local `requirePlatformAdmin` in `admin.refunds.tsx`, and replaces the 7 admin sites.
   - `requireInstructor` covers the 3 instructor-only sites. It excludes admins, unlike `requireInstructorOrAdmin`.
   - `requireCourseStaff` checks only role and ownership. It is used for the 8 owner-or-admin route sites, so they skip the enrollment, purchase, and country lookups. `requireStaff` stays for content routes.
6. **Copy.** `instructor.analytics.tsx`: "Students with access, seats included." becomes "Students with an enrollment, seats included." The generic "Access denied" headings stay.

## Facts behind the decisions

- All 26 inline checks throw. None redirects. Failures are 401 (no user) or 403 (wrong role or not owner). Only the messages differ.
- `getRefundOffer` (`app/lib/refunds.server.ts`) orders purchases newest first and picks the newest individual purchase.
- `purchase` route redirects an already-enrolled student, and a refund removes the enrollment, so a student can buy the same course again.

## Plan

Order matters: tests for the rules come first, so the callers move onto tested code.

1. **Candidate 2.** Add `createAccess` and the factory. Add `access.server.test.ts` covering:
   - the `canViewContent` table
   - ADR 0004 (enrollment without a purchase)
   - ADR 0009 (course staff exempt from the country check)
   - ADR 0012 (unknown country pays full price)
   - the newest-individual-purchase rule
   Rename `isStaff`.
2. **Candidate 1.** Add `requireAdmin`, `requireInstructor`, and `requireCourseStaff`. Replace the inline checks route by route. Keep one commit per route file.
3. **Copy change** in `instructor.analytics.tsx`.

Each step must pass `npm run typecheck`, `npm run test`, and `npm run lint:boundaries`.

## Out of scope

- The full candidate 3 split of `getAccess` into viewer and course access. Only `requireCourseStaff` moves forward.
- The security items from the earlier review: the dev-only `api.switch-user` endpoint and the hardcoded session secret.
- The students roster and the instructor view of student notes (PR #22).

## Open

- Nothing is decided that blocks implementation.
- The branch name and whether to open a PR are not decided. Commits and pushes need an explicit go-ahead.
