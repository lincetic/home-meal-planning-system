import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { clearAccessToken, setAccessToken } from "./api/client";
import * as api from "./api/endpoints";

vi.mock("./api/endpoints", async (importOriginal) => ({
  ...await importOriginal<typeof api>(),
  me: vi.fn(),
  getInventory: vi.fn(),
  getAcceptedMeals: vi.fn(),
  getPlanToday: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  acceptSuggestion: vi.fn(),
}));

const householdId = "550e8400-e29b-41d4-a716-446655440000";
const member = { id: "member", email: "member@example.test" };
const recipe = { recipeId: "recipe", name: "Rice Bowl", position: 0 };
const proposed = (date = "2026-02-03", slot: api.MealSlot = "CENA"): api.CookingPlanSuggestion => ({
  kind: "SUGGESTION", status: "PROPUESTA", suggestionId: "suggestion", householdId, date, slot,
  recipes: [recipe],
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  vi.resetAllMocks();
  setAccessToken("test-token");
  vi.mocked(api.me).mockResolvedValue({ user: member, households: [{ id: householdId, role: "OWNER" }] });
  vi.mocked(api.getInventory).mockResolvedValue({ householdId, items: [] });
  vi.mocked(api.getAcceptedMeals).mockResolvedValue({ items: [] });
  vi.mocked(api.getPlanToday).mockResolvedValue(proposed());
});

afterEach(() => {
  cleanup();
  clearAccessToken();
});

async function openPlan() {
  const user = userEvent.setup();
  render(<App />);
  await screen.findByRole("button", { name: "Show me a plan" });
  return user;
}

function expectMonth(from: string, to: string) {
  expect(vi.mocked(api.getAcceptedMeals).mock.lastCall?.[0]).toEqual({ householdId, from, to });
}

it("loads the initial month and ignores a late response from the previous month", async () => {
  const feb = deferred<Awaited<ReturnType<typeof api.getAcceptedMeals>>>();
  const mar = deferred<Awaited<ReturnType<typeof api.getAcceptedMeals>>>();
  vi.mocked(api.getAcceptedMeals).mockReturnValueOnce(feb.promise).mockReturnValueOnce(mar.promise);
  const user = await openPlan();
  await waitFor(() => expectMonth("2026-02-01", "2026-02-28"));
  await user.click(screen.getByRole("button", { name: /next month/i }));
  await waitFor(() => expectMonth("2026-03-01", "2026-03-31"));
  await act(async () => mar.resolve({ items: [{ date: "2026-03-03", slot: "COMIDA" }] }));
  await act(async () => feb.resolve({ items: [{ date: "2026-02-03", slot: "CENA" }] }));
  expect(screen.getByRole("button", { name: /March 3rd.*Lunch/i })).toBeDefined();
  expect(api.getPlanToday).not.toHaveBeenCalled();
});

it("loads the correct year and leap-month endpoints when navigating", async () => {
  const user = await openPlan();
  const next = screen.getByRole("button", { name: /next month/i });
  for (let month = 0; month < 10; month++) await user.click(next);
  expectMonth("2026-12-01", "2026-12-31");
  await user.click(next);
  expectMonth("2027-01-01", "2027-01-31");
  await user.click(screen.getByRole("button", { name: /previous month/i }));
  expectMonth("2026-12-01", "2026-12-31");
  for (let month = 0; month < 14; month++) await user.click(next);
  expectMonth("2028-02-01", "2028-02-29");
});

it("keeps plan selection usable when calendar loading fails", async () => {
  vi.mocked(api.getAcceptedMeals).mockRejectedValueOnce(new Error("Markers offline"));
  const user = await openPlan();
  expect(await screen.findByText(/Markers offline/)).toBeDefined();
  await user.click(screen.getByRole("button", { name: /February 4th/i }));
  await user.selectOptions(screen.getByRole("combobox"), "COMIDA");
  await user.click(screen.getByRole("button", { name: "Show me a plan" }));
  expect(api.getPlanToday).toHaveBeenCalledWith(
    expect.objectContaining({ householdId, date: "2026-02-04", slot: "COMIDA" }),
  );
});

it.each(["date", "slot"])("hides displayed and late results after changing the %s", async (field) => {
  const user = await openPlan();
  const change = async (back = false) => {
    if (field === "date") {
      await user.click(screen.getByRole("button", { name: back ? /February 3rd/i : /February 4th/i }));
    } else {
      await user.selectOptions(screen.getAllByRole("combobox")[0], back ? "CENA" : "COMIDA");
    }
  };
  await user.click(screen.getByRole("button", { name: "Show me a plan" }));
  expect(await screen.findByRole("button", { name: "Accept selected recipe" })).toBeDefined();
  await change();
  expect(screen.queryByRole("button", { name: "Accept selected recipe" })).toBeNull();
  await change(true);
  const pending = deferred<api.CookingPlan>();
  vi.mocked(api.getPlanToday).mockReturnValueOnce(pending.promise);
  await user.click(screen.getByRole("button", { name: "Show me a plan" }));
  await change();
  await act(async () => pending.resolve(proposed()));
  expect(screen.queryByRole("button", { name: "Accept selected recipe" })).toBeNull();
});

async function signIn(user: ReturnType<typeof userEvent.setup>, home: string) {
  vi.mocked(api.login).mockResolvedValueOnce({ user: member, accessToken: "test-token" });
  vi.mocked(api.me).mockResolvedValueOnce({ user: member, households: [{ id: home, role: "OWNER" }] });
  await user.click(screen.getAllByRole("button", { name: "Login" }).at(-1)!);
  await screen.findByRole("button", { name: "Show me a plan" });
}

it.each(["logout", "expiration", "other household"] as const)(
  "clears markers and invalidates pending requests after %s",
  async (transition) => {
    type Result = Awaited<ReturnType<typeof api.getAcceptedMeals>>;
    const pending = deferred<Result>();
    const fresh = deferred<Result>();
    const otherHome = "11111111-1111-4111-8111-111111111111";
    vi.mocked(api.getAcceptedMeals)
      .mockResolvedValueOnce({ items: [{ date: "2026-02-03", slot: "CENA" }] })
      .mockReturnValueOnce(pending.promise)
      .mockReturnValueOnce(fresh.promise);
    const user = await openPlan();
    expect(await screen.findByRole("button", { name: /February 3rd.*Dinner/i })).toBeDefined();
    await user.click(screen.getByRole("button", { name: /inventory/i }));
    await user.click(screen.getByRole("button", { name: /plan/i }));
    const signal = vi.mocked(api.getAcceptedMeals).mock.lastCall?.[1];
    if (transition === "expiration") {
      act(() => { window.dispatchEvent(new Event("auth:expired")); });
    } else {
      await user.click(screen.getByRole("button", { name: "Logout" }));
    }
    await signIn(user, transition === "other household" ? otherHome : householdId);
    expect(screen.queryByRole("button", { name: /February 3rd.*Dinner/i })).toBeNull();
    expect(signal?.aborted).toBe(true);

    if (transition === "other household") {
      expect(vi.mocked(api.getAcceptedMeals).mock.lastCall?.[0].householdId).toBe(otherHome);
      await user.click(screen.getByRole("button", { name: "Logout" }));
      await signIn(user, householdId);
      expect(vi.mocked(api.getAcceptedMeals).mock.lastCall?.[0].householdId).toBe(householdId);
      await act(async () => fresh.reject(new Error("Stale failure")));
    } else {
      await act(async () => fresh.resolve({ items: [] }));
    }
    await act(async () => pending.resolve({ items: [{ date: "2026-02-04", slot: "COMIDA" }] }));
    expect(screen.queryByRole("button", { name: /February 4th.*Lunch/i })).toBeNull();
    expect(screen.queryByText(/Stale failure/)).toBeNull();
  },
);

const accepted = (portion: api.RecipePortion = "FULL") => ({
  suggestionId: "suggestion", status: "ACEPTADA" as const, acceptedRecipeId: recipe.recipeId,
  acceptedPortion: portion,
});

async function showSuggestion() {
  const user = await openPlan();
  await user.click(screen.getByRole("button", { name: "Show me a plan" }));
  await screen.findByRole("button", { name: "Accept selected recipe" });
  return user;
}

function refreshWithAcceptedMarker() {
  vi.mocked(api.getAcceptedMeals).mockResolvedValueOnce({ items: [{ date: "2026-02-03", slot: "CENA" }] });
}

it.each(["FULL", "HALF"] as const)("refreshes markers immediately after a %s acceptance", async (portion) => {
  const user = await showSuggestion();
  const pendingInventory = deferred<api.InventoryDto>();
  vi.mocked(api.acceptSuggestion).mockResolvedValueOnce(accepted(portion));
  vi.mocked(api.getInventory).mockReturnValueOnce(pendingInventory.promise);
  refreshWithAcceptedMarker();
  await user.selectOptions(screen.getAllByRole("combobox")[1], portion);
  await user.click(screen.getByRole("button", { name: "Accept selected recipe" }));
  expect(api.acceptSuggestion).toHaveBeenCalledWith({
    suggestionId: "suggestion", recipeId: recipe.recipeId, portion,
  });
  expect(await screen.findByRole("button", { name: /February 3rd.*Dinner/i })).toBeDefined();
  expect(api.getPlanToday).toHaveBeenCalledTimes(1);
  vi.mocked(api.getPlanToday).mockResolvedValueOnce({ ...proposed(), ...accepted(portion) });
  await act(async () => pendingInventory.resolve({ householdId, items: [] }));
});

it.each(["inventory", "plan"] as const)("refreshes and retains acceptance when the %s read fails", async (read) => {
  const user = await showSuggestion();
  vi.mocked(api.acceptSuggestion).mockResolvedValueOnce(accepted());
  if (read === "inventory") vi.mocked(api.getInventory).mockRejectedValueOnce(new Error("Inventory offline"));
  else vi.mocked(api.getPlanToday).mockRejectedValueOnce(new Error("Plan offline"));
  refreshWithAcceptedMarker();
  await user.click(screen.getByRole("button", { name: "Accept selected recipe" }));
  expect(await screen.findByRole("button", { name: /February 3rd.*Dinner/i })).toBeDefined();
  expect(await screen.findByText(/Status: ACEPTADA/)).toBeDefined();
  expect(await screen.findByText(/Plan accepted.*offline/i)).toBeDefined();
});

it("keeps the calendar unchanged when acceptance fails", async () => {
  const user = await showSuggestion();
  vi.mocked(api.acceptSuggestion).mockRejectedValueOnce(new Error("Acceptance rejected"));
  await user.click(screen.getByRole("button", { name: "Accept selected recipe" }));
  expect(await screen.findByText("Acceptance rejected")).toBeDefined();
  expect(api.getAcceptedMeals).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole("button", { name: /February 3rd.*Dinner/i })).toBeNull();
});

it("refreshes the submitted plan's marker after the date and slot change", async () => {
  const user = await showSuggestion();
  const pending = deferred<ReturnType<typeof accepted>>();
  vi.mocked(api.acceptSuggestion).mockReturnValueOnce(pending.promise);
  refreshWithAcceptedMarker();
  await user.click(screen.getByRole("button", { name: "Accept selected recipe" }));
  await user.click(screen.getByRole("button", { name: /February 4th/i }));
  await user.selectOptions(screen.getByRole("combobox", { name: "Meal" }), "COMIDA");
  await act(async () => pending.resolve(accepted()));
  expect(await screen.findByRole("button", { name: /February 3rd.*Dinner/i })).toBeDefined();
  expect(screen.queryByRole("button", { name: /February 4th.*Lunch/i })).toBeNull();
  expect(screen.queryByText(/Status: ACEPTADA/)).toBeNull();
  expect(api.getPlanToday).toHaveBeenCalledTimes(1);
});

it.each(["next month", "logout", "other household"] as const)(
  "does not refresh an unrelated calendar when acceptance completes after %s",
  async (change) => {
    const user = await showSuggestion();
    const pending = deferred<ReturnType<typeof accepted>>();
    vi.mocked(api.acceptSuggestion).mockReturnValueOnce(pending.promise);
    await user.click(screen.getByRole("button", { name: "Accept selected recipe" }));
    if (change === "next month") {
      await user.click(screen.getByRole("button", { name: /next month/i }));
    } else {
      await user.click(screen.getByRole("button", { name: "Logout" }));
      await signIn(user, change === "logout" ? householdId : "11111111-1111-4111-8111-111111111111");
    }
    const requested = vi.mocked(api.getAcceptedMeals).mock.calls.length;
    await act(async () => pending.resolve(accepted()));
    expect(api.getAcceptedMeals).toHaveBeenCalledTimes(requested);
    if (change !== "next month") {
      expect(api.getPlanToday).toHaveBeenCalledTimes(1);
      expect(screen.queryByText(/Status: ACEPTADA/)).toBeNull();
    }
  },
);
