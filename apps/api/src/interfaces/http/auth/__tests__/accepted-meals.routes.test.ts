import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import { buildApp } from "../../server";

const db = vi.hoisted(() => ({
    householdMember: { findUnique: vi.fn() },
    mealSuggestion: { findMany: vi.fn(), upsert: vi.fn(), update: vi.fn() },
    inventoryItem: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    recipe: { findMany: vi.fn() },
}));
vi.mock("../../../../infrastructure/persistence/prisma/prisma-client", () => ({ prisma: db }));

const householdId = "550e8400-e29b-41d4-a716-446655440000";
const secret = "accepted-meals-test-only";
const url = `/plan/accepted?householdId=${householdId}&from=2028-02-01&to=2028-02-29`;
const app = buildApp();

function request(path = url, token = jwt.sign({ sub: "member" }, secret)) {
    return app.inject({ method: "GET", url: path, headers: { authorization: `Bearer ${token}` } });
}

beforeEach(() => {
    vi.stubEnv("JWT_SECRET", secret);
    vi.resetAllMocks();
    db.householdMember.findUnique.mockResolvedValue({ id: "membership" });
    db.mealSuggestion.findMany.mockResolvedValue([]);
});

afterEach(() => vi.unstubAllEnvs());

describe("GET /plan/accepted authorization", () => {
    it("returns 401 without a JWT", async () => {
        expect((await app.inject({ method: "GET", url })).statusCode).toBe(401);
        expect(db.householdMember.findUnique).not.toHaveBeenCalled();
        expect(db.mealSuggestion.findMany).not.toHaveBeenCalled();
    });

    it("returns 401 with an invalid JWT", async () => {
        expect((await request(url, "invalid")).statusCode).toBe(401);
        expect(db.mealSuggestion.findMany).not.toHaveBeenCalled();
    });

    it("returns 403 without querying meals for a non-member", async () => {
        db.householdMember.findUnique.mockResolvedValue(null);
        const response = await request();
        expect(response.statusCode).toBe(403);
        expect(response.json()).toEqual({ error: "Forbidden" });
        expect(db.mealSuggestion.findMany).not.toHaveBeenCalled();
    });

    it("checks membership and queries only the authorized household", async () => {
        expect((await request()).statusCode).toBe(200);
        expect(db.householdMember.findUnique).toHaveBeenCalledWith(expect.objectContaining({
            where: { userId_householdId: { userId: "member", householdId } },
        }));
        expect(db.mealSuggestion.findMany).toHaveBeenCalledWith(expect.objectContaining({
            where: expect.objectContaining({ householdId }),
        }));
    });
});

describe("GET /plan/accepted query", () => {
    it("returns an empty result without planning or inventory side effects", async () => {
        const response = await request();
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ items: [] });
        for (const call of [
            db.mealSuggestion.upsert, db.mealSuggestion.update,
            db.inventoryItem.findMany, db.inventoryItem.upsert, db.inventoryItem.deleteMany,
            db.recipe.findMany,
        ]) expect(call).not.toHaveBeenCalled();
    });

    it("returns the projected date and slot", async () => {
        db.mealSuggestion.findMany.mockResolvedValue([{ date: new Date("2028-02-29"), slot: "CENA" }]);
        const response = await request();
        expect(response.statusCode).toBe(200);
        expect(response.json()).toEqual({ items: [{ date: "2028-02-29", slot: "CENA" }] });
    });

    it("returns 400 with validation details before querying accepted meals", async () => {
        const response = await request(url.replace("2028-02-29", "2028-03-01"));
        expect(response.statusCode).toBe(400);
        expect(response.json()).toMatchObject({
            error: "Invalid query",
            details: { fieldErrors: { to: expect.any(Array) } },
        });
        expect(db.mealSuggestion.findMany).not.toHaveBeenCalled();
    });

    it("rejects an invalid response", async () => {
        db.mealSuggestion.findMany.mockResolvedValue([{ date: new Date("2028-02-29"), slot: "SNACK" }]);
        const response = await request();
        expect(response.statusCode).toBe(500);
        expect(response.json()).toEqual({ error: "Invalid response shape" });
    });
});
