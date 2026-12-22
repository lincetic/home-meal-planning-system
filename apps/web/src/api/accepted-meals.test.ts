import { afterEach, expect, it, vi } from "vitest";
import { setAccessToken, clearAccessToken } from "./client";
import { getAcceptedMeals } from "./endpoints";

const query = {
  householdId: "550e8400-e29b-41d4-a716-446655440000",
  from: "2028-02-01",
  to: "2028-02-29",
};

afterEach(() => {
  clearAccessToken();
  vi.unstubAllGlobals();
});

it("reads the requested month with bearer authentication and returns validated items", async () => {
  const data = { items: [{ date: query.to, slot: "COMIDA" }] };
  const fetch = vi.fn().mockResolvedValue(Response.json(data));
  vi.stubGlobal("fetch", fetch);
  setAccessToken("test-token");
  await expect(getAcceptedMeals(query)).resolves.toEqual(data);
  const [url, options] = fetch.mock.calls[0];
  const request = new URL(url, window.location.origin);
  expect(request.pathname).toMatch(/\/plan\/accepted$/);
  expect(Object.fromEntries(request.searchParams)).toEqual(query);
  expect(options).toMatchObject({ method: "GET", headers: { Authorization: "Bearer test-token" } });
});

it("rejects malformed response items", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
    items: [{ date: query.to, slot: "SNACK" }],
  })));
  await expect(getAcceptedMeals(query)).rejects.toThrow();
});

it("ignores an aborted calendar 401 before refreshing or expiring the active session", async () => {
  const controller = new AbortController();
  const expired = vi.fn();
  window.addEventListener("auth:expired", expired);
  const fetch = vi.fn().mockImplementationOnce(async () => {
    controller.abort();
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }).mockResolvedValueOnce(Response.json({}, { status: 401 }));
  vi.stubGlobal("fetch", fetch);
  try {
    await expect(getAcceptedMeals(query, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(expired).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener("auth:expired", expired);
  }
});
