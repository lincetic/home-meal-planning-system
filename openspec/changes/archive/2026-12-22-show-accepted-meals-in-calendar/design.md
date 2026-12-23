## Context

The Plan tab currently stores a selected `date` and `slot` in `App.tsx`, renders them with a native date input and select, and calls `POST /plan/today`. That endpoint is an orchestration command/query: when no persisted suggestion exists it can generate and store one, so it is unsuitable for populating calendar decorations.

Accepted plans already live in `MealSuggestion`, keyed uniquely by household, date, and slot. The table contains the required `status`, `acceptedRecipeId`, and `acceptedPortion` data and has an index on household and date. The application repository port currently supports only single-day/single-slot reads. HTTP household access is enforced with JWT authentication and the existing membership guard.

The Web Demo uses React 19 and Tailwind but has neither a calendar dependency nor a frontend test runner. The change crosses contracts, application, infrastructure, HTTP, and UI, and must follow Red-Green-Refactor without changing plan acceptance or inventory behavior.

## Goals / Non-Goals

**Goals:**

- Show zero to three accepted-meal indicators per calendar day with stable slot-to-color semantics.
- Preserve the selected date and slot as the inputs to the existing plan flow.
- Read accepted meals for the visible month without creating or modifying suggestions.
- Enforce the same authentication and household authorization as every household-scoped endpoint.
- Refresh calendar data on month navigation and after successful acceptance.
- Keep the calendar usable on narrow mobile screens and understandable without relying on color alone.
- Implement each architectural slice through failing tests before production code.

**Non-Goals:**

- Changing suggestion generation, acceptance, idempotency, accepted portions, or inventory consumption.
- Displaying proposed or modified suggestions in the calendar.
- Editing or deleting accepted meals from the calendar.
- Returning recipe details when only date and slot are needed for indicators.
- Redesigning household selection, time zones, or the database schema.
- Building an unbounded accepted-plan history API or adding pagination in this change.

## Decisions

### Add a dedicated read-only interval endpoint

Add `GET /plan/accepted` with query parameters `householdId`, `from`, and `to`, where dates use inclusive `YYYY-MM-DD` boundaries and the requested interval is limited to one calendar month. Its response is `{ items: [{ date, slot }] }`, ordered by date and canonical slot order (`DESAYUNO`, `COMIDA`, `CENA`). The response deliberately omits recipe and portion data because calendar decoration does not need them.

This endpoint is preferred over `POST /plan/today` because the latter can generate and persist suggestions. It is also preferred over issuing one request per day and slot because that would multiply latency and server work. A month-bounded interval keeps validation and query cost predictable while matching the UI's access pattern.

Both query and response are parsed with new schemas exported by `@tfm/contracts`. Invalid query parameters return HTTP 400 with `{ error: "Invalid query", details }` using the API's flattened Zod errors, before the use case executes. Validate required parameters, household UUIDs, real calendar dates, interval order, and a shared calendar month.

### Keep authorization at the HTTP boundary and household filtering in every lower layer

The route uses the existing JWT authentication and membership guard with the requested `householdId`, producing 401 for a missing/invalid token and 403 for a valid user outside the household. The use-case input still requires `householdId`, and the repository query includes it together with `status = ACEPTADA` and the inclusive date range. This defense-in-depth prevents cross-household data from being returned even if repository data contains identical dates.

An alternative of deriving a single household solely from the token was rejected because users may belong to more than one household and current API contracts explicitly identify the household.

### Extend the existing suggestion port with a purpose-specific read

Add a repository operation such as `listAcceptedByDateRange(householdId, from, to)` returning minimal `{ date, slot }` records. A new `ListAcceptedMealsUseCase` delegates this read and returns application primitives; it neither loads recipes nor invokes generation or acceptance use cases.

The Prisma adapter queries `MealSuggestion` using the existing household/date index plus `status: ACEPTADA`, selects only `date` and `slot`, and applies deterministic ordering. Translate the inclusive HTTP range to Prisma `date.gte` at UTC midnight on `from` and `date.lt` at UTC midnight on the day after `to`. Advance the end by one UTC calendar day, including leap days and month and year rollover. No Prisma model or migration is needed.

A direct Prisma query in the controller was rejected because it violates Clean Architecture and would couple HTTP behavior to persistence.

### Use a focused calendar component and isolate its state from plan loading

Introduce a React calendar component (using a maintained calendar library such as `react-day-picker`) instead of implementing date-grid, keyboard, and month-navigation behavior manually. Wrap the library in an application-owned component so slot markers, labels, styling, and date conversion remain under project control.

`App.tsx` retains `date` and `slot` state and adds `visibleMonth`, accepted-marker data, and marker loading/error state. Selecting a day updates the existing `date`, and selecting a meal type updates `slot`. Render a plan result and its acceptance controls only when its household, date, and slot match the current selection and it belongs to the active session. Guard late plan results against changes in that context.

Navigating months requests the first through last calendar date of the month, using a year-and-month key. Scope marker requests and their loading, success, and error state to the active session, household, visible year/month, and latest request identity. Clear marker data and request state on logout, session expiration, or household change, and invalidate pending work. A new login or a switch back to a previously selected household must not revive responses from the old context.

Before calling `acceptSuggestion`, capture the submitted suggestion ID and the household, date, and slot from that plan result, along with its session context. Use the acceptance response for the submitted suggestion as the success signal. On success, independently trigger a marker reload if that context is still active and the accepted date belongs to the month visible when success arrives. A later inventory or plan read can fail without blocking the marker reload or turning the successful acceptance into a failed one. Evaluate refresh eligibility from the captured plan identity and the latest active context even if the form selection changes while acceptance is pending.

### Make indicators accessible as well as color-coded

Each day renders markers in canonical meal order: green `DESAYUNO`, blue `COMIDA`, and orange `CENA`. A visible legend repeats both color and meal name. Day cells expose accepted slots through accessible text/labels, so meaning is available to screen readers and does not depend on color perception. Marker size, spacing, focus states, and a single-column calendar layout are designed for mobile widths.

### Establish minimal frontend behavioral testing

Add Vitest, React Testing Library, `user-event`, and a DOM test environment to the Web Demo. Cover marker rendering, legend semantics, selection, month and year navigation, session and household isolation, and refresh after acceptance at the wrapper/App boundary. Verify responsive layout in a real browser at a narrow mobile viewport, checking controls, markers, and horizontal page overflow. Vitest's DOM environment covers behavior and markup without verifying layout.

For each new behavior, write and run its test first and confirm it fails for the expected reason. Implement the minimum change, rerun it to confirm Green, and refactor only with tests passing. Backend tests continue using the existing Vitest setup.

## Risks / Trade-offs

- **Local dates can shift when converted through JavaScript `Date`** → Keep API values as `YYYY-MM-DD`, centralize local-calendar formatting/parsing in the UI, and use explicit UTC boundaries only inside the Prisma adapter.
- **Responses can arrive after navigation, logout, or a household change** → Check the current session, household, month, and request identity before updating marker state.
- **Color-only dots are inaccessible** → Provide a text legend, stable order, and accessible day labels containing the accepted meal names.
- **Adding a calendar and test stack increases Web bundle and tooling size** → Select a focused, tree-shakeable calendar dependency and keep the wrapper API small.
- **The existing composite index does not include status** → Use the current household/date index for bounded monthly reads; measure before proposing a schema/index migration.
- **Accepted-plan data can change after initial load** → Refresh after successful local acceptance; cross-client real-time synchronization remains outside scope.
- **Frontend test setup expands the change** → Keep it minimal and targeted to calendar behaviors required by this capability.

## Migration Plan

1. Add and verify contracts, repository query, use case, mapper, and protected endpoint without changing existing routes.
2. Add the calendar/test dependencies and the isolated calendar component.
3. Integrate month loading and post-acceptance refresh into the Plan tab.
4. Update HTTP examples and demo documentation, then run backend tests, frontend tests, lint, and build.
5. No data migration is required. Rollback removes the UI integration and additive endpoint; existing plan and acceptance flows remain compatible.

## Open Questions

None. The first implementation should use a one-calendar-month inclusive interval and the minimal `{ date, slot }` read model; richer accepted-meal details can be proposed separately if the calendar later needs them.
