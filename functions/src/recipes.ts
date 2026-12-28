// Recipe generation logic, kept free of Firebase so it can be unit tested and reused by evals.
import { z } from "zod";
import { GeminiError, GeminiSchema, GeminiUsage, generateJson } from "./gemini";

const ingredient = z.string().trim().min(1).max(80);

export const ideasInput = z.object({
  ingredients: z.array(ingredient).min(1).max(30),
});

export const recipeInput = z.object({
  title: z.string().trim().min(1).max(120),
  ingredients: z.array(ingredient).min(1).max(30),
});

export const ideasOutput = z.object({
  recipes: z
    .array(z.object({ title: z.string().min(1), description: z.string().min(1) }))
    .min(1),
});

export const recipeOutput = z.object({
  title: z.string().min(1),
  ingredients: z.array(z.object({ name: z.string().min(1), amount: z.string() })).min(1),
  steps: z.array(z.string().min(1)).min(1),
  prepTime: z.string().optional(),
  cookTime: z.string().optional(),
});

export type Ideas = z.infer<typeof ideasOutput>;
export type Recipe = z.infer<typeof recipeOutput>;

const ideasSchema: GeminiSchema = {
  type: "OBJECT",
  properties: {
    recipes: {
      type: "ARRAY",
      minItems: 1,
      maxItems: 5,
      items: {
        type: "OBJECT",
        properties: { title: { type: "STRING" }, description: { type: "STRING" } },
        required: ["title", "description"],
      },
    },
  },
  required: ["recipes"],
};

const recipeSchema: GeminiSchema = {
  type: "OBJECT",
  properties: {
    title: { type: "STRING" },
    ingredients: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: { name: { type: "STRING" }, amount: { type: "STRING" } },
        required: ["name", "amount"],
      },
    },
    steps: { type: "ARRAY", items: { type: "STRING" } },
    prepTime: { type: "STRING" },
    cookTime: { type: "STRING" },
  },
  required: ["title", "ingredients", "steps"],
  propertyOrdering: ["title", "ingredients", "steps", "prepTime", "cookTime"],
};

const EXTRAS =
  "You MAY include reasonable additional/common ingredients (e.g., salt, pepper, oils, spices, broths, aromatics, small additions) as needed.";

export function ideasPrompt(ingredients: string[]): string {
  return `Given these core ingredients: ${ingredients.join(", ")}. Suggest 5 creative recipe ideas that prioritize using these items. ${EXTRAS} Each idea needs a short title and a one-sentence description.`;
}

export function recipePrompt(title: string, ingredients: string[]): string {
  return `Generate a detailed recipe for ${title}. Prioritize using these core ingredients: ${ingredients.join(", ")}. ${EXTRAS} Give each ingredient an amount, list the steps in order, and include prep and cook times.`;
}

export interface CallStats {
  attempts: number;
  latencyMs: number;
  usage: GeminiUsage;
}

export interface Deps {
  apiKey: string;
  fetchImpl?: typeof fetch;
  model?: string;
}

const MAX_ATTEMPTS = 2;

// Calls Gemini and validates the result, retrying once if the output is malformed.
async function generateValidated<T>(
  deps: Deps,
  prompt: string,
  schema: GeminiSchema,
  validator: z.ZodType<T>,
): Promise<{ value: T; stats: CallStats }> {
  const stats: CallStats = { attempts: 0, latencyMs: 0, usage: { promptTokens: 0, outputTokens: 0 } };
  let lastError: unknown;
  while (stats.attempts < MAX_ATTEMPTS) {
    stats.attempts++;
    try {
      const res = await generateJson({ ...deps, prompt, schema });
      stats.latencyMs += res.latencyMs;
      stats.usage.promptTokens += res.usage.promptTokens;
      stats.usage.outputTokens += res.usage.outputTokens;
      const parsed = validator.safeParse(res.json);
      if (parsed.success) return { value: parsed.data, stats };
      lastError = new GeminiError(`Response failed validation: ${parsed.error.message}`, "parse");
    } catch (e) {
      // HTTP errors and blocked prompts won't improve on retry.
      if (!(e instanceof GeminiError) || (e.kind !== "parse" && e.kind !== "empty")) throw e;
      lastError = e;
    }
  }
  throw lastError;
}

export async function generateIdeas(deps: Deps, input: z.infer<typeof ideasInput>) {
  const { value, stats } = await generateValidated(deps, ideasPrompt(input.ingredients), ideasSchema, ideasOutput);
  return { ideas: { recipes: value.recipes.slice(0, 5) }, stats };
}

export async function generateRecipe(deps: Deps, input: z.infer<typeof recipeInput>) {
  const { value, stats } = await generateValidated(
    deps,
    recipePrompt(input.title, input.ingredients),
    recipeSchema,
    recipeOutput,
  );
  return { recipe: value, stats };
}
