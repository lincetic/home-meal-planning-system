# Accepted Meals Calendar

## Purpose

Let household members see which meal slots have already been accepted for each date in the planning calendar. The calendar uses a household-scoped monthly read to display those meals.

## Requirements

### Requirement: Accepted meals can be queried by calendar month
The system SHALL expose a read-only query that returns every accepted meal slot for one household within an inclusive date interval of at most one calendar month. Each result SHALL contain only a `YYYY-MM-DD` date and one of `DESAYUNO`, `COMIDA`, or `CENA`, and results SHALL be ordered by date and meal slot.

#### Scenario: Month contains accepted meals
- **WHEN** an authorized household member requests an interval containing accepted breakfast, lunch, and dinner suggestions
- **THEN** the system returns an item for each accepted date and meal slot in deterministic date and meal-slot order

#### Scenario: Month contains no accepted meals
- **WHEN** an authorized household member requests an interval with no accepted suggestions
- **THEN** the system returns 200 with an empty `items` array

#### Scenario: Non-accepted suggestions exist in the interval
- **WHEN** the requested interval contains suggestions whose status is `PROPUESTA` or `MODIFICADA`
- **THEN** the system excludes those suggestions from the response

#### Scenario: Accepted meals exist outside the interval
- **WHEN** accepted suggestions exist before `from` or after `to`
- **THEN** the system excludes those suggestions from the response

#### Scenario: Inclusive range ends on leap day
- **WHEN** an authorized member requests February 2028 from `2028-02-01` through `2028-02-29`
- **THEN** the read includes records from midnight UTC on February 1 through the end of February 29 and excludes records at or after midnight UTC on March 1

#### Scenario: Inclusive range ends on the last day of the year
- **WHEN** an authorized member requests December 2028 through `2028-12-31`
- **THEN** the read includes the last day of December and excludes records at or after `2029-01-01T00:00:00.000Z`

#### Scenario: Another household has accepted meals in the interval
- **WHEN** another household has accepted suggestions on dates inside the requested interval
- **THEN** the system does not return the other household's suggestions

### Requirement: Accepted meal query contracts are validated
The `GET /plan/accepted` endpoint SHALL validate its query and response with `@tfm/contracts`. The query SHALL require a UUID household identifier and valid inclusive `from` and `to` calendar dates in `YYYY-MM-DD` format, with `from` not after `to` and both dates belonging to the same calendar month. Query validation failures SHALL return HTTP 400 using the API's `Invalid query` error and validation details, before the use case executes.

#### Scenario: Valid monthly query
- **WHEN** a caller supplies a UUID household identifier and valid `from` and `to` dates in the same month with `from` not after `to`
- **THEN** request validation succeeds and the accepted-meal query executes

#### Scenario: Invalid calendar date
- **WHEN** a caller supplies a malformed or impossible calendar date
- **THEN** the endpoint returns HTTP 400 before the use case executes

#### Scenario: Non-leap year has no February 29
- **WHEN** an authenticated caller supplies `2027-02-29` as a range boundary
- **THEN** the endpoint returns HTTP 400 before the use case executes

#### Scenario: Required parameter is missing or household ID is invalid
- **WHEN** an authenticated caller omits a required query parameter or supplies a household ID that is not a UUID
- **THEN** the endpoint returns HTTP 400 before the use case executes

#### Scenario: Inverted interval
- **WHEN** `from` is later than `to`
- **THEN** the endpoint returns HTTP 400 before the use case executes

#### Scenario: Interval spans calendar months
- **WHEN** `from` and `to` belong to different calendar months, including a December-to-January interval
- **THEN** the endpoint returns HTTP 400 before the use case executes

#### Scenario: Invalid response shape
- **WHEN** the endpoint attempts to return an item with an invalid date or meal slot
- **THEN** response validation fails instead of exposing an invalid API representation

### Requirement: Household access protects accepted meal history
The accepted-meal query SHALL require a valid JWT and SHALL verify that the authenticated user belongs to the requested household before returning data.

#### Scenario: Unauthenticated query
- **WHEN** a caller requests accepted meals without a valid JWT
- **THEN** the endpoint returns 401

#### Scenario: Authenticated non-member query
- **WHEN** an authenticated user requests accepted meals for a household to which the user does not belong
- **THEN** the endpoint returns 403 and returns no accepted-meal data

#### Scenario: Authenticated household member query
- **WHEN** an authenticated member requests accepted meals for their household with a valid interval
- **THEN** the endpoint returns 200 with only that household's accepted meal slots

### Requirement: Accepted meal query has no planning side effects
Reading calendar indicators SHALL NOT create or update meal suggestions, generate plans, accept suggestions, or consume inventory.

#### Scenario: Query an unplanned month
- **WHEN** an authorized member requests a month that contains no meal suggestions
- **THEN** the response is empty and no suggestion is created

#### Scenario: Query a month with existing suggestions
- **WHEN** an authorized member requests a month containing accepted and non-accepted suggestions
- **THEN** no suggestion status, accepted decision, recipe, or inventory quantity is changed

### Requirement: Calendar displays accepted meal indicators
The Plan tab SHALL display a mobile-first calendar in place of the native date input. Each day SHALL show zero to three indicators for accepted slots, using green for `DESAYUNO`, blue for `COMIDA`, and orange for `CENA`, in that canonical order.

#### Scenario: Day has all accepted meal types
- **WHEN** accepted-meal data contains `DESAYUNO`, `COMIDA`, and `CENA` for one date
- **THEN** that day displays three indicators in breakfast, lunch, and dinner order with the specified colors

#### Scenario: Day has some accepted meal types
- **WHEN** accepted-meal data contains only lunch for one date
- **THEN** that day displays one blue lunch indicator and no breakfast or dinner indicator

#### Scenario: Day has no accepted meal
- **WHEN** accepted-meal data contains no item for a displayed date
- **THEN** that day displays no meal indicator

#### Scenario: Calendar is shown on a mobile viewport
- **WHEN** the Plan tab is viewed in a real browser at the application's supported narrow mobile width
- **THEN** the calendar, day indicators, and controls remain visible and usable without horizontal page scrolling

### Requirement: Calendar indicator meaning is accessible
The Plan tab SHALL include a visible legend naming each meal type and its color, and SHALL expose the accepted meal types for each marked date to assistive technology without relying on color alone.

#### Scenario: User reads the legend
- **WHEN** the calendar is displayed
- **THEN** the user can associate green with breakfast, blue with lunch, and orange with dinner through visible text

#### Scenario: Screen reader reaches a marked day
- **WHEN** a day contains one or more accepted meal indicators
- **THEN** its accessible name or description identifies the date and accepted meal types

### Requirement: Calendar preserves plan selection behavior
Selecting a calendar day SHALL update the current plan date, and the existing meal-type control SHALL continue to select the current slot used by the plan flow. The UI SHALL show the plan result and its acceptance controls only for the current household, date, and slot in the active session.

#### Scenario: Select a calendar date
- **WHEN** the user selects a day in the calendar
- **THEN** the current plan date becomes that day and subsequent plan requests use its `YYYY-MM-DD` value

#### Scenario: Select a meal type
- **WHEN** the user changes the existing meal-type control after selecting a date
- **THEN** subsequent plan requests use the selected date and meal slot together

#### Scenario: Selection changes while a result is displayed or pending
- **WHEN** a plan result is displayed or loading and the user selects another date or meal type
- **THEN** the previous result and its acceptance controls are hidden for the new selection, including if the previous request completes afterward

### Requirement: Calendar data follows the visible month
The Plan tab SHALL request accepted meals for the visible calendar month when the calendar is first shown and whenever the user navigates to another month. Only data for the latest visible month SHALL be applied to the calendar.

#### Scenario: Plan tab first displays the calendar
- **WHEN** the authenticated Plan tab displays a calendar month
- **THEN** the Web Demo requests that month's first and last dates from `GET /plan/accepted`

#### Scenario: User changes month
- **WHEN** the user navigates from one calendar month to another
- **THEN** the Web Demo requests accepted meals for the newly visible month and renders the returned indicators

#### Scenario: Navigate to February in a leap year
- **WHEN** the user navigates from January to February 2028
- **THEN** the Web Demo requests `2028-02-01` through `2028-02-29` and can show markers on February 29

#### Scenario: Navigate across the year boundary
- **WHEN** the user navigates from December 2028 to January 2029 or back
- **THEN** the Web Demo requests the first and last dates of the newly visible month with the corresponding year

#### Scenario: Older request finishes last
- **WHEN** a previous month's request completes after the latest visible month's request
- **THEN** the previous response does not replace the indicators for the latest visible month

#### Scenario: Monthly query fails
- **WHEN** loading accepted meals for the visible month fails
- **THEN** the Plan tab communicates the failure without removing the user's selected date or preventing the existing plan flow

### Requirement: Calendar data is scoped to the active session and household
The Web Demo SHALL clear marker data and request state when a session ends or the household changes. Responses from an invalidated context SHALL NOT update the calendar.

#### Scenario: Session ends while a request is pending
- **WHEN** the user signs out or the session expires while a marker request is pending
- **THEN** existing markers are cleared and the pending response cannot update markers, loading, or errors, even after signing in again to the same household

#### Scenario: Household changes while a request is pending
- **WHEN** the active household changes while a marker request for the previous household is pending
- **THEN** previous markers are cleared, the visible month is requested for the new household, and the old response is ignored even if the user switches back before it completes

### Requirement: Calendar refreshes after successful acceptance
When `acceptSuggestion` succeeds, the Web Demo SHALL refresh accepted-meal data if the accepted date belongs to the month visible at success and the accepted plan belongs to the active household and originating session context. Determine the accepted household, date, and slot from the plan submitted for acceptance. Refresh SHALL be independent of subsequent inventory and plan reads.

#### Scenario: Accept a plan in the visible month
- **WHEN** the user successfully accepts a plan whose date belongs to the visible calendar month
- **THEN** the Web Demo reloads that month's accepted meals and displays the indicator for the accepted slot

#### Scenario: Inventory or plan read fails after acceptance
- **WHEN** `acceptSuggestion` succeeds for a plan in the active household and visible month and a subsequent inventory or plan read fails
- **THEN** the Web Demo still requests the marker refresh and treats acceptance as successful

#### Scenario: Form selection changes while acceptance is pending
- **WHEN** the user changes the selected date or slot before acceptance succeeds
- **THEN** refresh eligibility and the resulting marker correspond to the submitted plan's household, date, and slot

#### Scenario: Accepted plan belongs to a context that is no longer visible
- **WHEN** acceptance completes after navigation away from the accepted month, a household change, or the end of the originating session
- **THEN** that acceptance does not refresh or update indicators in the unrelated calendar context

#### Scenario: Acceptance fails
- **WHEN** a plan acceptance request fails
- **THEN** the Web Demo does not add an accepted indicator or perform a success-triggered calendar refresh

#### Scenario: Refresh after partial-recipe acceptance
- **WHEN** the user successfully accepts either a `FULL` or `HALF` recipe portion
- **THEN** the calendar refresh behavior is identical and the existing portion-aware inventory consumption remains unchanged
