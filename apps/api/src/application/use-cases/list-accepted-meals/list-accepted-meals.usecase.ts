import type { AcceptedMealsReader } from "../../ports/suggestion-repository";

type ListAcceptedMealsInput = { householdId: string; from: string; to: string };

export class ListAcceptedMealsUseCase {
    constructor(private readonly reader: AcceptedMealsReader) {}

    execute({ householdId, from, to }: ListAcceptedMealsInput) {
        return this.reader.listAcceptedByDateRange(householdId, from, to);
    }
}
