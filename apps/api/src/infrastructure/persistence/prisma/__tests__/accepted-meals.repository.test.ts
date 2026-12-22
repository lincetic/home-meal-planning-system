import { describe, expect, it, vi } from "vitest";
import { PrismaSuggestionRepository } from "../prisma-suggestion-repository";

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock("../prisma-client", () => ({ prisma: { mealSuggestion: { findMany } } }));

describe("accepted meal persistence", () => {
    it.each([
        ["2028-02-01", "2028-02-29", "2028-03-01"],
        ["2028-12-01", "2028-12-31", "2029-01-01"],
    ])("uses UTC bounds for %s through %s", async (from, to, nextDay) => {
        findMany.mockClear().mockResolvedValue([{ date: new Date(`${to}T23:59:59Z`), slot: "CENA" }]);
        const repository = new PrismaSuggestionRepository();
        await expect(repository.listAcceptedByDateRange("home", from, to)).resolves.toEqual([
            { date: to, slot: "CENA" },
        ]);
        expect(findMany).toHaveBeenCalledExactlyOnceWith({
            where: {
                householdId: "home",
                status: "ACEPTADA",
                date: { gte: new Date(`${from}T00:00:00Z`), lt: new Date(`${nextDay}T00:00:00Z`) },
            },
            select: { date: true, slot: true },
            orderBy: [{ date: "asc" }, { slot: "asc" }],
        });
    });
});
