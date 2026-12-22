import { prisma } from "./prisma-client";
import {
    type AcceptedMeal,
    type AcceptedMealsReader,
    PersistedSuggestion,
    SuggestionRepository,
    SuggestionStatus,
} from "../../../application/ports/suggestion-repository";
import type { RecipePortionValue } from "../../../domain/value-objects/recipe-portion";

function toYYYYMMDD(d: Date): string {
    return d.toISOString().slice(0, 10);
}

function toDate(dateYYYYMMDD: string): Date {
    // Interpret as UTC midnight (OK for MVP). Later: timezone strategy.
    return new Date(`${dateYYYYMMDD}T00:00:00.000Z`);
}

function normalizeAcceptedRecipeId(v: unknown): string | null {
    if (typeof v === "string" && v.trim().length > 0) return v;
    return null;
}

function normalizeAcceptedPortion(v: unknown): RecipePortionValue {
    return v === "HALF" ? "HALF" : "FULL";
}

export class PrismaSuggestionRepository implements SuggestionRepository, AcceptedMealsReader {
    async listAcceptedByDateRange(householdId: string, from: string, to: string): Promise<AcceptedMeal[]> {
        const endExclusive = toDate(to);
        endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
        const items = await prisma.mealSuggestion.findMany({
            where: {
                householdId,
                status: "ACEPTADA",
                date: { gte: toDate(from), lt: endExclusive },
            },
            select: { date: true, slot: true },
            orderBy: [{ date: "asc" }, { slot: "asc" }],
        });
        return items.map(({ date, slot }) => ({ date: toYYYYMMDD(date), slot }));
    }

    async upsertDailySuggestion(
        data: Omit<PersistedSuggestion, "id">
    ): Promise<PersistedSuggestion> {
        const date = toDate(data.date);

        // Raw value as provided by the caller (could be undefined)
        const raw = (data as any).acceptedRecipeId;

        // Normalize for create / return safety
        const normalized = normalizeAcceptedRecipeId(raw);

        // ✅ Critical fix:
        // Only update acceptedRecipeId if the caller explicitly provides a string.
        // If it's undefined (typical "generate suggestion" flow), DO NOT touch DB value.
        const acceptedRecipePatch =
            typeof raw === "string" ? { acceptedRecipeId: normalized } : {};
        const acceptedPortionPatch =
            data.acceptedPortion !== undefined
                ? { acceptedPortion: normalizeAcceptedPortion(data.acceptedPortion) }
                : {};

        const upserted = await prisma.mealSuggestion.upsert({
            where: {
                householdId_date_slot: {
                    householdId: data.householdId,
                    date,
                    slot: data.slot,
                },
            },
            create: {
                householdId: data.householdId,
                date,
                slot: data.slot,
                status: data.status as any,
                // On create it is safe to store normalized (string|null)
                acceptedRecipeId: normalized,
                acceptedPortion: normalizeAcceptedPortion(data.acceptedPortion),
                recipes: {
                    create: data.recipes.map((r) => ({
                        recipeId: r.recipeId,
                        recipeName: r.name,
                        position: r.position,
                    })),
                },
            },
            update: {
                status: data.status as any,
                // ✅ Don't wipe acceptedRecipeId accidentally
                ...acceptedRecipePatch,
                ...acceptedPortionPatch,
                recipes: {
                    deleteMany: {},
                    create: data.recipes.map((r) => ({
                        recipeId: r.recipeId,
                        recipeName: r.name,
                        position: r.position,
                    })),
                },
            },
            include: { recipes: true },
        });

        return {
            id: upserted.id,
            householdId: upserted.householdId,
            date: toYYYYMMDD(upserted.date),
            slot: upserted.slot as any,
            status: upserted.status as SuggestionStatus,
            acceptedRecipeId: normalizeAcceptedRecipeId(upserted.acceptedRecipeId),
            acceptedPortion: normalizeAcceptedPortion(upserted.acceptedPortion),
            recipes: upserted.recipes
                .sort((a, b) => a.position - b.position)
                .map((r) => ({
                    recipeId: r.recipeId,
                    name: r.recipeName,
                    position: r.position,
                })),
        };
    }



    async getDailySuggestion(
        householdId: string,
        dateYYYYMMDD: string,
        slot: PersistedSuggestion["slot"]
    ): Promise<PersistedSuggestion | null> {
        const date = toDate(dateYYYYMMDD);

        const found = await prisma.mealSuggestion.findUnique({
            where: { householdId_date_slot: { householdId, date, slot } },
            include: { recipes: true },
        });

        if (!found) return null;

        return {
            id: found.id,
            householdId: found.householdId,
            date: toYYYYMMDD(found.date),
            slot: found.slot as any,
            status: found.status as SuggestionStatus,
            acceptedRecipeId: normalizeAcceptedRecipeId(found.acceptedRecipeId),
            acceptedPortion: normalizeAcceptedPortion(found.acceptedPortion),
            recipes: found.recipes
                .sort((a, b) => a.position - b.position)
                .map((r) => ({
                    recipeId: r.recipeId,
                    name: r.recipeName,
                    position: r.position,
                })),
        };
    }

    async setStatus(suggestionId: string, status: SuggestionStatus): Promise<void> {
        await prisma.mealSuggestion.update({
            where: { id: suggestionId },
            data: { status: status as any },
        });
    }

    async setAcceptedRecipe(
        suggestionId: string,
        recipeId: string,
        portion: RecipePortionValue
    ): Promise<void> {
        await prisma.mealSuggestion.update({
            where: { id: suggestionId },
            data: {
                acceptedRecipeId: recipeId,
                acceptedPortion: portion,
            },
        });
    }

    async getById(suggestionId: string): Promise<PersistedSuggestion | null> {
        const found = await prisma.mealSuggestion.findUnique({
            where: { id: suggestionId },
            include: { recipes: true },
        });

        if (!found) return null;

        return {
            id: found.id,
            householdId: found.householdId,
            date: toYYYYMMDD(found.date),
            slot: found.slot as any,
            status: found.status as SuggestionStatus,
            acceptedRecipeId: normalizeAcceptedRecipeId(found.acceptedRecipeId),
            acceptedPortion: normalizeAcceptedPortion(found.acceptedPortion),
            recipes: found.recipes
                .sort((a, b) => a.position - b.position)
                .map((r) => ({
                    recipeId: r.recipeId,
                    name: r.recipeName,
                    position: r.position,
                })),
        };
    }
}
