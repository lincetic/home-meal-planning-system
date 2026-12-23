For every new behavior, write and run its test before implementing it. Confirm the test fails for the expected reason (Red), implement the minimum change and rerun it (Green), then refactor with the affected tests passing. Test tooling setup can precede Red.

## 1. Contracts and application query

- [x] 1.1 Add and run failing contract tests for valid `GET /plan/accepted` query/response data, leap-day acceptance, non-leap February 29 rejection, missing parameters, invalid UUIDs, malformed dates, inverted intervals, cross-month and cross-year intervals, and invalid response items
- [x] 1.2 Implement and export the minimum `@tfm/contracts` request and response Zod schemas needed to make the contract tests Green
- [x] 1.3 Add failing `ListAcceptedMealsUseCase` tests for empty and populated results, deterministic ordering, household/date forwarding, and absence of generation, acceptance, or inventory collaborators; run them and confirm Red
- [x] 1.4 Extend `SuggestionRepository` with a minimal accepted-date-range read and implement the use case/application DTOs to make the use-case tests Green, then refactor with tests passing

## 2. Persistence adapter

- [x] 2.1 Add and run failing Prisma repository tests for UTC lower inclusion and next-day upper exclusion, including February 29 to March 1 and December 31 to January 1, plus household/status filtering, minimal projection, and deterministic order
- [x] 2.2 Implement `listAcceptedByDateRange` with `gte` at UTC midnight on `from` and `lt` at UTC midnight on the day after `to`, using the existing model and index. Rerun repository tests to confirm Green
- [x] 2.3 Refactor shared `YYYY-MM-DD` conversion only where it reduces duplication, keeping all repository and use-case tests Green

## 3. HTTP endpoint and authorization

- [x] 3.1 Add and run failing mapper/route tests for response validation, populated and empty results, HTTP 400 with the existing `Invalid query` error and details, and absence of suggestion writes, plan generation, acceptance, and inventory mutation
- [x] 3.2 Add failing authorization route tests for missing/invalid JWT returning 401, a non-member returning 403 with no data, and an authorized household member returning only that household's accepted slots; run them and confirm Red
- [x] 3.3 Implement the minimal HTTP query mapper and protected route using the existing authentication and household-membership guard, invoke only `ListAcceptedMealsUseCase`, validate the response contract, and make route tests Green
- [x] 3.4 Refactor the HTTP slice with the new route and regression tests Green

## 4. Web calendar test foundation and component

- [x] 4.1 Set up the minimal Web Demo test stack (Vitest, React Testing Library, `user-event`, and a DOM environment) and verify it with a smoke test
- [x] 4.2 Add failing calendar-component tests for zero-to-three markers, canonical breakfast/lunch/dinner order, green/blue/orange semantics, visible legend, accessible marked-day descriptions, date selection, and month-change notification; run them and confirm Red
- [x] 4.3 Add the selected calendar library and implement the minimum application-owned wrapper and mobile-first styles. Rerun the component tests to confirm Green and refactor with tests passing. Verify actual layout in task 6.4

## 5. Web data loading and Plan integration

- [x] 5.1 Add failing Web API-client tests for encoding `householdId`, first/last visible-month dates, JWT-authenticated GET behavior, and response typing/validation expectations; run them and confirm Red
- [x] 5.2 Implement the typed `getAcceptedMeals` Web API client and make its tests Green
- [x] 5.3 Add and run failing Plan integration tests for initial month loading, month navigation including leap February and December/January in both directions, out-of-order responses, and keeping selection usable during failures. Cover hiding a displayed or late-arriving result and its acceptance controls after either the date or slot changes
- [x] 5.4 Integrate the calendar, preserve date/slot selection, and scope displayed plan results to the active selection and session. Implement non-blocking marker feedback and rerun the tests from 5.3 to confirm Green
- [x] 5.5 Add and run failing integration tests for clearing markers on logout, session expiration, or household change and rejecting stale success or error responses, including sign-in to the same household and switching away and back
- [x] 5.6 Implement marker invalidation and request guards by session, household, visible year/month, and request identity. Rerun the tests from 5.5 to confirm Green
- [x] 5.7 Add and run failing acceptance integration tests covering `FULL`, `HALF`, failed acceptance, and successful acceptance followed by inventory failure or plan-read failure separately. Change the date or slot while acceptance is pending and verify refresh uses the submitted plan's identity. Cover completion after leaving its month, changing household, or ending the originating session
- [x] 5.8 Capture the submitted plan identity and trigger eligible refresh when `acceptSuggestion` succeeds, independently of later reads. Rerun the tests from 5.7 to confirm Green and refactor with the Plan integration suite passing

## 6. Documentation and verification

- [x] 6.1 Update `docs/http-examples.md` with `GET /plan/accepted` examples for 200 (including empty results), 400, 401, and 403, and update README setup/demo steps for the calendar if the visible demo flow changes
- [x] 6.2 Run targeted tests after every Red-Green slice, then run the complete `pnpm test` backend suite and the new Web Demo test suite
- [x] 6.3 Run Web Demo lint and production build, fixing only issues within this change and keeping TypeScript strict mode enabled
- [x] 6.4 Verify layout in a real browser at a narrow mobile viewport. Check visibility and usability of controls, legend, and day markers, including three markers on one day, and verify there is no horizontal page overflow. In the seeded demo, navigate months, select date and slot, accept a full or half plan, observe the new marker, and confirm the accepted plan and inventory consumption
- [x] 6.5 Confirm the final diff contains no Prisma schema/migration change, no application behavior change outside the accepted-meal read/calendar flow, and no secrets or generated artifacts
