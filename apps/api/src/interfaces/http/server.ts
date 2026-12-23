import jwt from "jsonwebtoken";
import argon2 from "argon2";

import {
    zRegisterRequest,
    zRegisterResponse,
    zLoginRequest,
    zLoginResponse,
    zMeResponse,
} from "@tfm/contracts";

import { requireAuth } from "./auth/auth";
import { zListAcceptedMealsQuery, zListAcceptedMealsResponse } from "@tfm/contracts";
import { ListAcceptedMealsUseCase } from "../../application/use-cases/list-accepted-meals/list-accepted-meals.usecase";
import { assertHouseholdAccess } from "./auth/household-access";

import Fastify from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import {
    zUpdateInventoryRequest,
    zUpdateInventoryResponse,
} from "@tfm/contracts";

import { UpdateInventoryUseCase } from "../../application/use-cases/update-inventory/update-inventory.usecase";
import { InMemoryInventoryRepository } from "../../infrastructure/persistence/in-memory/in-memory-inventory-repository";
import { PrismaInventoryRepository } from "../../infrastructure/persistence/prisma/prisma-inventory-repository";
import { PrismaRecipeRepository } from "../../infrastructure/persistence/prisma/prisma-recipe-repository";
import { toUpdateInventoryInput, toUpdateInventoryResponse } from "../mappers/update-inventory.mapper";
import { InMemoryRecipeRepository } from "../../infrastructure/persistence/in-memory/in-memory-recipe-repository";
import { GenerateDailySuggestionUseCase } from "../../application/use-cases/generate-daily-suggestion/generate-daily-suggestion.usecase";
import {
    toGenerateDailySuggestionInput,
    toGenerateDailySuggestionResponse,
} from "../mappers/daily-suggestion.mapper";

import {
    zGenerateDailySuggestionRequest,
    zGenerateDailySuggestionResponse,
} from "@tfm/contracts";

import {
    zGenerateShoppingListRequest,
    zGenerateShoppingListResponse,
} from "@tfm/contracts";

import { GenerateShoppingListUseCase } from "../../application/use-cases/generate-shopping-list/generate-shopping-list.usecase";
import {
    toGenerateShoppingListInput,
    toGenerateShoppingListResponse,
} from "../mappers/shopping-list.mapper";
import {
    zGenerateShoppingListFromRecipesRequest,
    zGenerateShoppingListFromRecipesResponse,
} from "@tfm/contracts";

import { GenerateShoppingListFromRecipesUseCase } from "../../application/use-cases/generate-shopping-list-from-recipes/generate-shopping-list-from-recipes.usecase";

import {
    toGenerateShoppingListFromRecipesInput,
    toGenerateShoppingListFromRecipesResponse,
} from "../mappers/shopping-list-from-recipes.mapper";

import {
    zGenerateDailySuggestionPersistedRequest,
    zGenerateDailySuggestionPersistedResponse,
} from "@tfm/contracts";

import { PrismaSuggestionRepository } from "../../infrastructure/persistence/prisma/prisma-suggestion-repository";
import { GenerateAndStoreDailySuggestionUseCase } from "../../application/use-cases/generate-and-store-daily-suggestion/generate-and-store-daily-suggestion.usecase";

import {
    toGenerateDailySuggestionInput as toGenerateDailySuggestionPersistedInput,
    toPersistedSuggestionResponse,
} from "../mappers/daily-suggestion-persisted.mapper";

import { zGetDailySuggestionQuery } from "@tfm/contracts";

import { zAcceptSuggestionRequest, zAcceptSuggestionResponse } from "@tfm/contracts";
import { AcceptSuggestionUseCase } from "../../application/use-cases/accept-suggestion/accept-suggestion.usecase";
import {
    toAcceptSuggestionInput,
    toAcceptSuggestionResponse,
} from "../mappers/accept-suggestion.mapper";

import { zModifySuggestionRequest, zModifySuggestionResponse } from "@tfm/contracts";
import { ModifySuggestionUseCase } from "../../application/use-cases/modify-suggestion/modify-suggestion.usecase";

import {
    zSearchIngredientsQuery,
    zSearchIngredientsResponse,
    zCreateIngredientRequest,
    zCreateIngredientResponse,
} from "@tfm/contracts";

import { zGetCookingPlanRequest, zGetCookingPlanResponse } from "@tfm/contracts";
import { GetCookingPlanUseCase } from "../../application/use-cases/get-cooking-plan/get-cooking-plan.usecase";

import { zGetInventoryQuery, zGetInventoryResponse } from "@tfm/contracts";
import { GetInventoryUseCase } from "../../application/use-cases/get-inventory/get-inventory.usecase";
import { prisma } from "../../infrastructure/persistence/prisma/prisma-client";
import { zGetIngredientsByIdsQuery, zGetIngredientsByIdsResponse } from "@tfm/contracts";

const ACCESS_TOKEN_EXPIRES = "15m";
const REFRESH_TOKEN_EXPIRES = "7d";
const app = Fastify({ logger: true });

app.register(cookie, {
    secret: process.env.COOKIE_SECRET || "dev-secret",
});

app.register(cors, {
    origin: [
        "http://localhost:5173",
        process.env.FRONTEND_URL
    ].filter(Boolean),
    credentials: true,
});

// Manual DI (por ahora)
// const inventoryRepo = new InMemoryInventoryRepository(); //Dejamos de momento el inmemory
const inventoryRepo = new PrismaInventoryRepository();
const updateInventoryUC = new UpdateInventoryUseCase(inventoryRepo);

// const recipeRepo = new InMemoryRecipeRepository();
// const generateSuggestionUC = new GenerateDailySuggestionUseCase(inventoryRepo, recipeRepo);
const recipeRepo = new PrismaRecipeRepository();
const generateSuggestionUC = new GenerateDailySuggestionUseCase(inventoryRepo, recipeRepo);

const generateShoppingListUC = new GenerateShoppingListUseCase(inventoryRepo);
const generateShoppingListFromRecipesUC = new GenerateShoppingListFromRecipesUseCase(inventoryRepo, recipeRepo);

const suggestionRepo = new PrismaSuggestionRepository();
const listAcceptedMeals = new ListAcceptedMealsUseCase(suggestionRepo);

const generateAndStoreSuggestionUC = new GenerateAndStoreDailySuggestionUseCase(
    generateSuggestionUC,
    suggestionRepo
);

const acceptSuggestionUC = new AcceptSuggestionUseCase(
    suggestionRepo,
    inventoryRepo,
    recipeRepo
);

const modifySuggestionUC = new ModifySuggestionUseCase(suggestionRepo, recipeRepo);


const getCookingPlanUC = new GetCookingPlanUseCase(inventoryRepo, recipeRepo, suggestionRepo, generateAndStoreSuggestionUC);
const getInventoryUC = new GetInventoryUseCase(inventoryRepo);

const DEFAULT_HOUSEHOLD_ID = "550e8400-e29b-41d4-a716-446655440000";

async function resolveDemoHouseholdId(): Promise<string | null> {
    // 1) Preferimos el ID conocido si realmente tiene recetas
    const countDefault = await prisma.recipe.count({
        where: { householdId: DEFAULT_HOUSEHOLD_ID },
    });
    if (countDefault > 0) return DEFAULT_HOUSEHOLD_ID;

    // 2) Si no, buscamos cualquier household que tenga recetas
    const any = await prisma.recipe.findFirst({
        select: { householdId: true },
    });
    return any?.householdId ?? null;
}

async function cloneDemoRecipesToHousehold(targetHouseholdId: string) {
    const demoHouseholdId = await resolveDemoHouseholdId();
    if (!demoHouseholdId) return; // no hay recetas en BD para clonar

    const demoRecipes = await prisma.recipe.findMany({
        where: { householdId: demoHouseholdId },
        include: { ingredients: true },
    });

    if (demoRecipes.length === 0) return;

    for (const r of demoRecipes) {
        const newRecipeId = crypto.randomUUID();

        await prisma.recipe.create({
            data: {
                id: newRecipeId,
                householdId: targetHouseholdId,
                name: r.name,
                ingredients: {
                    create: r.ingredients.map((i) => ({
                        ingredientId: i.ingredientId,
                        amount: i.amount,
                    })),
                },
            },
        });
    }
}

app.post("/auth/register", async (request, reply) => {
    const parsed = zRegisterRequest.safeParse(request.body);
    if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid request", details: parsed.error.flatten() });
    }

    const { email, password, name } = parsed.data;

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) return reply.status(409).send({ error: "Email already exists" });

    const passwordHash = await argon2.hash(password);

    const created = await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
            data: { email, passwordHash, name: name ?? null },
            select: { id: true, email: true, name: true },
        });

        const household = await tx.household.create({
            data: { id: crypto.randomUUID() },
            select: { id: true },
        });

        await tx.householdMember.create({
            data: { userId: user.id, householdId: household.id, role: "OWNER" },
        });

        return { user, household };
    });

    // Clonación fuera o dentro de transaction: aquí fuera está OK (es “best effort”)
    // pero si quieres 100% atomicidad, se mete dentro del $transaction usando tx en helpers.
    await cloneDemoRecipesToHousehold(created.household.id);

    const accessToken = jwt.sign(
        { sub: created.user.id },
        process.env.JWT_SECRET!,
        { expiresIn: ACCESS_TOKEN_EXPIRES }
    );

    const refreshToken = jwt.sign(
        { sub: created.user.id, type: "refresh" },
        process.env.JWT_SECRET!,
        { expiresIn: REFRESH_TOKEN_EXPIRES }
    );

    reply.setCookie("refreshToken", refreshToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
    });

    const res = { user: created.user, accessToken };
    const ok = zRegisterResponse.safeParse(res);
    if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

    return reply.status(201).send(ok.data);
});

app.post("/auth/login", async (request, reply) => {
    const parsed = zLoginRequest.safeParse(request.body);
    if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid request", details: parsed.error.flatten() });
    }

    const { email, password } = parsed.data;

    const user = await prisma.user.findUnique({
        where: { email },
        select: { id: true, email: true, name: true, passwordHash: true },
    });

    if (!user) return reply.status(401).send({ error: "Invalid credentials" });

    const okPass = await argon2.verify(user.passwordHash, password);
    if (!okPass) return reply.status(401).send({ error: "Invalid credentials" });

    // ✅ Ensure the user has at least 1 household (fix for old users)
    const memberships = await prisma.householdMember.findMany({
        where: { userId: user.id },
        select: { householdId: true, role: true },
    });

    if (memberships.length === 0) {
        const created = await prisma.$transaction(async (tx) => {
            const household = await tx.household.create({
                data: { id: crypto.randomUUID() },
                select: { id: true },
            });

            await tx.householdMember.create({
                data: { userId: user.id, householdId: household.id, role: "OWNER" },
            });

            return household;
        });

        await cloneDemoRecipesToHousehold(created.id);
    }

    const accessToken = jwt.sign(
        { sub: user.id },
        process.env.JWT_SECRET!,
        { expiresIn: ACCESS_TOKEN_EXPIRES }
    );

    const refreshToken = jwt.sign(
        { sub: user.id, type: "refresh" },
        process.env.JWT_SECRET!,
        { expiresIn: REFRESH_TOKEN_EXPIRES }
    );

    reply.setCookie("refreshToken", refreshToken, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        secure: process.env.NODE_ENV === "production",
    });

    const res = { user: { id: user.id, email: user.email, name: user.name }, accessToken };
    const ok = zLoginResponse.safeParse(res);
    if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

    return reply.status(200).send(ok.data);
});

app.get("/auth/me", async (request, reply) => {
    try {
        const { userId } = requireAuth(request);

        const user = await prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, email: true, name: true },
        });
        if (!user) return reply.status(401).send({ error: "Unauthorized" });

        const memberships = await prisma.householdMember.findMany({
            where: { userId },
            select: { householdId: true, role: true },
        });

        const res = {
            user,
            households: memberships.map((m) => ({ id: m.householdId, role: m.role })),
        };

        const ok = zMeResponse.safeParse(res);
        if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

        return reply.status(200).send(ok.data);
    } catch (e: any) {
        const msg = String(e?.message ?? "");
        if (msg === "AUTH_MISSING" || msg === "AUTH_INVALID") {
            return reply.status(401).send({ error: "Unauthorized" });
        }
        return reply.status(500).send({ error: "Unexpected error" });
    }
});

app.post("/auth/refresh", async (request, reply) => {
    try {
        const refreshToken = request.cookies.refreshToken;
        if (!refreshToken) {
            return reply.status(401).send({ error: "Unauthorized" });
        }

        const payload = jwt.verify(
            refreshToken,
            process.env.JWT_SECRET!
        ) as { sub: string; type?: string };

        if (payload.type !== "refresh") {
            return reply.status(401).send({ error: "Invalid refresh token" });
        }

        const accessToken = jwt.sign(
            { sub: payload.sub },
            process.env.JWT_SECRET!,
            { expiresIn: ACCESS_TOKEN_EXPIRES }
        );

        return reply.send({ accessToken });

    } catch {
        return reply.status(401).send({ error: "Unauthorized" });
    }
});

app.post("/auth/logout", async (_request, reply) => {

    reply.clearCookie("refreshToken", {
        path: "/",
    });

    return reply.send({ ok: true });
});

app.post("/inventory/update", async (request, reply) => {
    const parsedReq = zUpdateInventoryRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({
            error: "Invalid request",
            details: parsedReq.error.flatten(),
        });
    }

    try {
        // 🔐 Auth
        const { userId } = requireAuth(request);
        await assertHouseholdAccess(userId, parsedReq.data.householdId);

        const input = toUpdateInventoryInput(parsedReq.data);
        const out = await updateInventoryUC.execute(input);

        const response = toUpdateInventoryResponse(out);
        const parsedRes = zUpdateInventoryResponse.safeParse(response);

        if (!parsedRes.success) {
            request.log.error(parsedRes.error, "Invalid response shape");
            return reply.status(500).send({ error: "Invalid response shape" });
        }

        return reply.status(200).send(parsedRes.data);
    } catch (e: any) {
        const msg = String(e?.message ?? "");

        if (msg === "AUTH_MISSING" || msg === "AUTH_INVALID") {
            return reply.status(401).send({ error: "Unauthorized" });
        }

        if (msg === "HOUSEHOLD_FORBIDDEN") {
            return reply.status(403).send({ error: "Forbidden" });
        }

        if (msg.includes("negative") || msg.includes("insufficient")) {
            return reply.status(409).send({ error: msg });
        }

        return reply.status(500).send({ error: "Unexpected error" });
    }
});


app.get("/inventory", async (request, reply) => {
    const parsed = zGetInventoryQuery.safeParse(request.query);
    if (!parsed.success) {
        return reply.status(400).send({
            error: "Invalid query",
            details: parsed.error.flatten(),
        });
    }

    try {
        // 🔐 Auth
        const { userId } = requireAuth(request);
        await assertHouseholdAccess(userId, parsed.data.householdId);

        const out = await getInventoryUC.execute({
            householdId: parsed.data.householdId,
        });

        const ok = zGetInventoryResponse.safeParse(out);
        if (!ok.success) {
            return reply.status(500).send({ error: "Invalid response shape" });
        }

        return reply.status(200).send(ok.data);
    } catch (e: any) {
        const msg = String(e?.message ?? "");

        if (msg === "AUTH_MISSING" || msg === "AUTH_INVALID") {
            return reply.status(401).send({ error: "Unauthorized" });
        }

        if (msg === "HOUSEHOLD_FORBIDDEN") {
            return reply.status(403).send({ error: "Forbidden" });
        }

        return reply.status(500).send({ error: "Unexpected error" });
    }
});


app.post("/suggestions/generate", async (request, reply) => {
    const parsedReq = zGenerateDailySuggestionPersistedRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({
            error: "Invalid request",
            details: parsedReq.error.flatten(),
        });
    }

    const input = toGenerateDailySuggestionPersistedInput(parsedReq.data);
    const persisted = await generateAndStoreSuggestionUC.execute(input);
    const response = toPersistedSuggestionResponse(persisted);

    const parsedRes = zGenerateDailySuggestionPersistedResponse.safeParse(response);
    if (!parsedRes.success) {
        request.log.error(parsedRes.error, "Invalid response shape");
        return reply.status(500).send({ error: "Invalid response shape" });
    }

    return reply.status(200).send(parsedRes.data);
});


app.post("/shopping-list/generate", async (request, reply) => {
    const parsedReq = zGenerateShoppingListRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({
            error: "Invalid request",
            details: parsedReq.error.flatten(),
        });
    }

    const input = toGenerateShoppingListInput(parsedReq.data);
    const out = await generateShoppingListUC.execute(input);
    const response = toGenerateShoppingListResponse(out);

    const parsedRes = zGenerateShoppingListResponse.safeParse(response);
    if (!parsedRes.success) {
        request.log.error(parsedRes.error, "Invalid response shape");
        return reply.status(500).send({ error: "Invalid response shape" });
    }

    return reply.status(200).send(parsedRes.data);
});

app.post("/shopping-list/from-recipes", async (request, reply) => {
    const parsedReq = zGenerateShoppingListFromRecipesRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({
            error: "Invalid request",
            details: parsedReq.error.flatten(),
        });
    }

    const input = toGenerateShoppingListFromRecipesInput(parsedReq.data);
    const out = await generateShoppingListFromRecipesUC.execute(input);
    const response = toGenerateShoppingListFromRecipesResponse(out);

    const parsedRes = zGenerateShoppingListFromRecipesResponse.safeParse(response);
    if (!parsedRes.success) {
        request.log.error(parsedRes.error, "Invalid response shape");
        return reply.status(500).send({ error: "Invalid response shape" });
    }

    return reply.status(200).send(parsedRes.data);
});

app.get("/suggestions/daily", async (request, reply) => {
    const parsed = zGetDailySuggestionQuery.safeParse(request.query);
    if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid query", details: parsed.error.flatten() });
    }

    const { householdId, date, slot } = parsed.data;

    const found = await suggestionRepo.getDailySuggestion(householdId, date, slot);
    if (!found) return reply.status(404).send({ error: "Suggestion not found" });

    return reply.status(200).send(toPersistedSuggestionResponse(found));
});

app.post("/suggestions/accept", async (request, reply) => {
    const parsedReq = zAcceptSuggestionRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({ error: "Invalid request", details: parsedReq.error.flatten() });
    }

    try {
        const { userId } = requireAuth(request);
        const suggestion = await suggestionRepo.getById(
            parsedReq.data.suggestionId
        );
        if (!suggestion) throw new Error("Suggestion not found");
        await assertHouseholdAccess(userId, suggestion.householdId);

        const out = await acceptSuggestionUC.execute(
            toAcceptSuggestionInput(parsedReq.data)
        );

        const parsedRes = zAcceptSuggestionResponse.safeParse(
            toAcceptSuggestionResponse(out)
        );
        if (!parsedRes.success) return reply.status(500).send({ error: "Invalid response shape" });
        return reply.status(200).send(parsedRes.data);
    } catch (e: any) {
        const message = String(e?.message ?? "");
        if (message === "AUTH_MISSING" || message === "AUTH_INVALID") {
            return reply.status(401).send({ error: "Unauthorized" });
        }
        if (message === "HOUSEHOLD_FORBIDDEN") {
            return reply.status(403).send({ error: "Forbidden" });
        }

        // MVP error mapping (improve later)
        if (String(e?.message).includes("not found")) return reply.status(404).send({ error: e.message });
        if (
            String(e?.message).includes("negative") ||
            String(e?.message).includes("insufficient") ||
            String(e?.message).includes("Not enough inventory")
        )
            return reply.status(409).send({ error: e.message });
        if (String(e?.message).includes("not part of the suggestion"))
            return reply.status(400).send({ error: e.message });
        return reply.status(500).send({ error: "Unexpected error" });
    }
});

app.post("/suggestions/modify", async (request, reply) => {
    const parsedReq = zModifySuggestionRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({
            error: "Invalid request",
            details: parsedReq.error.flatten(),
        });
    }

    try {
        const out = await modifySuggestionUC.execute({
            suggestionId: parsedReq.data.suggestionId,
            recipeIds: parsedReq.data.recipeIds,
        });

        const parsedRes = zModifySuggestionResponse.safeParse(out);
        if (!parsedRes.success) {
            return reply.status(500).send({ error: "Invalid response shape" });
        }

        return reply.status(200).send(parsedRes.data);
    } catch (e: any) {
        const msg = String(e?.message ?? "Unexpected error");

        if (msg.includes("not found")) return reply.status(404).send({ error: msg });
        if (msg.includes("already accepted")) return reply.status(409).send({ error: msg });
        if (msg.includes("Some recipes")) return reply.status(400).send({ error: msg });

        return reply.status(500).send({ error: "Unexpected error" });
    }
});

app.get("/ingredients/by-ids", async (request, reply) => {
    const parsed = zGetIngredientsByIdsQuery.safeParse(request.query);
    if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid query", details: parsed.error.flatten() });
    }

    const ids = parsed.data.ids.split(",").map((s) => s.trim()).filter(Boolean);

    // Prisma: fetch by ids
    const items = await prisma.ingredient.findMany({
        where: { id: { in: ids } },
        select: { id: true, name: true, category: true },
    });

    const res = { items };
    const ok = zGetIngredientsByIdsResponse.safeParse(res);
    if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

    return reply.status(200).send(res);
});


app.get("/ingredients/search", async (request, reply) => {
    const parsed = zSearchIngredientsQuery.safeParse(request.query);
    if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid query", details: parsed.error.flatten() });
    }

    const q = parsed.data.q;
    const limit = parsed.data.limit ?? 10;

    // Simple search: by normalizedName contains normalized query
    const norm = q
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");

    const items = await prisma.ingredient.findMany({
        where: { normalizedName: { contains: norm } },
        take: limit,
        orderBy: { normalizedName: "asc" },
        select: { id: true, name: true, category: true },
    });

    const res = { items };
    const ok = zSearchIngredientsResponse.safeParse(res);
    if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

    return reply.send(res);
});

app.post("/ingredients", async (request, reply) => {
    const parsed = zCreateIngredientRequest.safeParse(request.body);
    if (!parsed.success) {
        return reply.status(400).send({ error: "Invalid request", details: parsed.error.flatten() });
    }

    const name = parsed.data.name.trim();
    const normalizedName = name
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, " ");

    const existing = await prisma.ingredient.findUnique({
        where: { normalizedName },
        select: { id: true, name: true, category: true },
    });
    if (existing) {
        const ok = zCreateIngredientResponse.safeParse(existing);
        if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });
        return reply.status(200).send(existing);
    }

    const created = await prisma.ingredient.create({
        data: {
            name,
            normalizedName,
            category: parsed.data.category ?? null,
        },
        select: { id: true, name: true, category: true },
    });

    const ok = zCreateIngredientResponse.safeParse(created);
    if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

    return reply.status(201).send(created);
});

app.get("/plan/accepted", async (request, reply) => {
    try {
        const { userId } = requireAuth(request);
        const query = zListAcceptedMealsQuery.safeParse(request.query);
        if (!query.success) {
            return reply.status(400).send({ error: "Invalid query", details: query.error.flatten() });
        }

        await assertHouseholdAccess(userId, query.data.householdId);
        const items = await listAcceptedMeals.execute(query.data);
        const response = zListAcceptedMealsResponse.safeParse({ items });
        if (!response.success) {
            return reply.status(500).send({ error: "Invalid response shape" });
        }
        return reply.status(200).send(response.data);
    } catch (error: unknown) {
        const code = error instanceof Error ? error.message : "";
        if (code === "AUTH_MISSING" || code === "AUTH_INVALID") {
            return reply.status(401).send({ error: "Unauthorized" });
        }
        if (code === "HOUSEHOLD_FORBIDDEN") {
            return reply.status(403).send({ error: "Forbidden" });
        }
        return reply.status(500).send({ error: "Unexpected error" });
    }
});

app.post("/plan/today", async (request, reply) => {
    const parsedReq = zGetCookingPlanRequest.safeParse(request.body);
    if (!parsedReq.success) {
        return reply.status(400).send({ error: "Invalid request", details: parsedReq.error.flatten() });
    }

    try {
        // 🔐 Auth + household access FIRST
        const { userId } = requireAuth(request);
        await assertHouseholdAccess(userId, parsedReq.data.householdId);

        // Business
        const out = await getCookingPlanUC.execute(parsedReq.data);

        // Contract validation
        const ok = zGetCookingPlanResponse.safeParse(out);
        if (!ok.success) return reply.status(500).send({ error: "Invalid response shape" });

        return reply.status(200).send(ok.data);
    } catch (e: any) {
        const msg = String(e?.message ?? "Unexpected error");
        request.log.error({ msg, e }, "plan/today failed");

        if (msg === "AUTH_MISSING" || msg === "AUTH_INVALID") {
            return reply.status(401).send({ error: "Unauthorized" });
        }

        if (msg === "HOUSEHOLD_FORBIDDEN") {
            return reply.status(403).send({ error: "Forbidden" });
        }

        // Si tu UC lanza "No recipes available", esto es un 409 razonable (o 400)
        if (msg.includes("No recipes available")) {
            return reply.status(409).send({ error: msg });
        }

        return reply.status(500).send({ error: msg });
    }
});

export function buildApp() {
    return app;
}

export async function start() {
    await app.listen({
        port: Number(process.env.PORT ?? 3000),
        host: "0.0.0.0",
    });
}


if (process.env.NODE_ENV !== "test") {
    start();
}

