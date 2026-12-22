import { describe, expect, it } from "vitest";
import { zListAcceptedMealsQuery, zListAcceptedMealsResponse } from "@tfm/contracts";

const query = {
    householdId: "33333333-3333-4333-8333-333333333333",
    from: "2028-02-01",
    to: "2028-02-29",
};

describe("accepted meals contracts", () => {
    it("accepts a leap-month query and minimal response", () => {
        expect(zListAcceptedMealsQuery.parse(query)).toEqual(query);
        const response = { items: [{ date: query.to, slot: "COMIDA" }] };
        expect(zListAcceptedMealsResponse.parse(response)).toEqual(response);
        expect(zListAcceptedMealsResponse.parse({ items: [] })).toEqual({ items: [] });
    });

    it.each([
        { from: "2027-02-01", to: "2027-02-29" },
        { from: undefined },
        { householdId: "invalid" },
        { to: "2028-2-29" },
        { from: "2028-02-28", to: "2028-02-27" },
        { to: "2028-03-01" },
        { from: "2028-12-31", to: "2029-01-01" },
    ])("rejects invalid query input %o", (override) => {
        expect(zListAcceptedMealsQuery.safeParse({ ...query, ...override }).success).toBe(false);
    });

    it.each([
        { date: "2027-02-29", slot: "COMIDA" },
        { date: query.to, slot: "SNACK" },
    ])("rejects invalid response item %o", (item) => {
        expect(zListAcceptedMealsResponse.safeParse({ items: [item] }).success).toBe(false);
    });
});
