import type { RecipePortionValue } from "../../domain/value-objects/recipe-portion";

export type SuggestionStatus = "PROPUESTA" | "ACEPTADA" | "MODIFICADA";

export type PersistedSuggestion = {
    id: string;
    householdId: string;
    date: string; // YYYY-MM-DD
    slot: "DESAYUNO" | "COMIDA" | "CENA";
    status: SuggestionStatus;
    acceptedRecipeId?: string | null;
    acceptedPortion?: RecipePortionValue | null;
    recipes: Array<{ recipeId: string; name: string; position: number }>;
    
};

export type AcceptedMeal = Pick<PersistedSuggestion, "date" | "slot">;

export interface AcceptedMealsReader {
    listAcceptedByDateRange(householdId: string, from: string, to: string): Promise<AcceptedMeal[]>;
}

export interface SuggestionRepository {
    upsertDailySuggestion(data: Omit<PersistedSuggestion, "id">): Promise<PersistedSuggestion>;
    getDailySuggestion(householdId: string, date: string, slot: PersistedSuggestion["slot"]): Promise<PersistedSuggestion | null>;
    setStatus(suggestionId: string, status: SuggestionStatus): Promise<void>;
    getById(suggestionId: string): Promise<PersistedSuggestion | null>;
    setAcceptedRecipe(
        suggestionId: string,
        recipeId: string,
        portion: RecipePortionValue
    ): Promise<void>;
}
