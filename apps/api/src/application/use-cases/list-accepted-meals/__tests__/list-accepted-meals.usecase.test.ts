import { describe, expect, it, vi } from "vitest";
import { ListAcceptedMealsUseCase } from "../list-accepted-meals.usecase";

const query = { householdId: "household-1", from: "2028-02-01", to: "2028-02-29" };

describe("ListAcceptedMealsUseCase", () => {
    it("forwards the household and range to its read-only repository", async () => {
        const items = [
            { date: "2028-02-01", slot: "CENA" },
            { date: "2028-02-29", slot: "DESAYUNO" },
            { date: "2028-02-29", slot: "COMIDA" },
        ] as const;
        const listAcceptedByDateRange = vi.fn().mockResolvedValue([...items]);
        const useCase = new ListAcceptedMealsUseCase({ listAcceptedByDateRange });

        await expect(useCase.execute(query)).resolves.toEqual([...items]);
        expect(listAcceptedByDateRange).toHaveBeenCalledExactlyOnceWith(
            query.householdId, query.from, query.to,
        );
    });

    it("returns an empty list when no meals are accepted", async () => {
        const useCase = new ListAcceptedMealsUseCase({
            listAcceptedByDateRange: vi.fn().mockResolvedValue([]),
        });
        await expect(useCase.execute(query)).resolves.toEqual([]);
    });
});
