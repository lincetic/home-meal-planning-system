import { z } from "zod";
import { zMealSlot } from "../common/enums";
import { zId } from "../common/ids";

const zCalendarDate = z.string().date();

export const zListAcceptedMealsQuery = z.object({
    householdId: zId,
    from: zCalendarDate,
    to: zCalendarDate,
}).refine(
    ({ from, to }) => from <= to && from.slice(0, 7) === to.slice(0, 7),
    { path: ["to"], message: "Expected an ordered interval within one calendar month" },
);

export const zListAcceptedMealsResponse = z.object({
    items: z.array(z.object({ date: zCalendarDate, slot: zMealSlot })),
});

export type ListAcceptedMealsQuery = z.infer<typeof zListAcceptedMealsQuery>;
export type ListAcceptedMealsResponse = z.infer<typeof zListAcceptedMealsResponse>;
