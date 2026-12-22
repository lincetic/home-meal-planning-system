## Why

Users cannot see which days already contain accepted meals without querying one date and meal slot at a time. A month calendar with per-slot indicators makes previously accepted plans discoverable while preserving the existing plan-selection workflow.

## What Changes

- Replace the Plan tab's native date input with a mobile-first React calendar that keeps the selected date and meal slot as the inputs to the existing plan flow.
- Display up to three colored indicators on each day: green for `DESAYUNO`, blue for `COMIDA`, and orange for `CENA`, together with an accessible color legend.
- Add an authenticated, household-authorized, read-only `GET /plan/accepted` endpoint that returns accepted meal slots for a requested calendar interval without generating suggestions or changing inventory.
- Load accepted meals for the visible month, reload them when the displayed month changes, and refresh the current month after a plan is accepted successfully.
- Extend `@tfm/contracts`, the application repository port and use case, Prisma repository implementation, HTTP mapping, Web Demo client, tests, and API documentation for the new read model.
- Preserve the current generation, acceptance, partial-recipe consumption, and inventory-consumption behavior.
- Reuse the existing `MealSuggestion` model and indexes; no database schema change is planned.

## Capabilities

### New Capabilities

- `accepted-meals-calendar`: Securely list a household's accepted meal slots for a date interval and represent them as accessible, color-coded indicators in the planning calendar.

### Modified Capabilities

None.

## Impact

- Contracts: new Zod request and response schemas exported by `@tfm/contracts`.
- Application: a query use case and a date-range query on `SuggestionRepository`.
- Infrastructure: filtered Prisma read of `MealSuggestion` by household, accepted status, and date interval; no migration expected.
- HTTP: new protected `GET /plan/accepted` route with the established JWT and household-membership checks.
- Web Demo: calendar dependency/component, accepted-meal API client and state, legend, loading/error handling, and refresh behavior.
- Tests and docs: repository, use-case, contract, mapper, authorization/route, calendar/UI coverage, `docs/http-examples.md`, and README demo instructions where applicable.
