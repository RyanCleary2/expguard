import { describe, expect, it, vi } from "vitest";
import { GeminiError, generateJson } from "../src/gemini";
import { generateIdeas, generateRecipe, ideasInput, ideasPrompt, recipeInput } from "../src/recipes";

// Builds a fake fetch that returns the given Gemini responses in order.
function fakeGemini(...responses: { status?: number; body?: unknown }[]) {
  const queue = [...responses];
  return vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = queue.shift() ?? { status: 500 };
    const status = next.status ?? 200;
    return new Response(JSON.stringify(next.body ?? {}), { status });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

function geminiBody(json: unknown, usage = { promptTokenCount: 40, candidatesTokenCount: 120 }) {
  return {
    candidates: [{ content: { parts: [{ text: typeof json === "string" ? json : JSON.stringify(json) }] }, finishReason: "STOP" }],
    usageMetadata: usage,
  };
}

const IDEAS = {
  recipes: Array.from({ length: 6 }, (_, i) => ({ title: `Idea ${i + 1}`, description: "Tasty." })),
};

const RECIPE = {
  title: "Spinach Omelette",
  ingredients: [
    { name: "eggs", amount: "3" },
    { name: "spinach", amount: "1 cup" },
  ],
  steps: ["Whisk eggs.", "Cook with spinach."],
  prepTime: "5 min",
  cookTime: "5 min",
};

describe("generateJson", () => {
  it("sends the key in a header and requests structured JSON", async () => {
    const fetchImpl = fakeGemini({ body: geminiBody({ ok: true }) });
    const res = await generateJson({
      apiKey: "secret-key",
      prompt: "hi",
      schema: { type: "STRING" },
      fetchImpl,
    });

    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).not.toContain("secret-key");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret-key");
    const body = JSON.parse(init!.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseSchema).toEqual({ type: "STRING" });
    expect(res.json).toEqual({ ok: true });
    expect(res.usage).toEqual({ promptTokens: 40, outputTokens: 120 });
  });

  it("reports HTTP failures with the status code", async () => {
    const fetchImpl = fakeGemini({ status: 429 });
    await expect(generateJson({ apiKey: "k", prompt: "p", schema: { type: "STRING" }, fetchImpl })).rejects.toMatchObject({
      kind: "http",
      status: 429,
    });
  });

  it("reports blocked prompts", async () => {
    const fetchImpl = fakeGemini({ body: { promptFeedback: { blockReason: "SAFETY" } } });
    await expect(generateJson({ apiKey: "k", prompt: "p", schema: { type: "STRING" }, fetchImpl })).rejects.toMatchObject({
      kind: "blocked",
    });
  });
});

describe("generateIdeas", () => {
  it("returns at most 5 validated ideas with usage stats", async () => {
    const fetchImpl = fakeGemini({ body: geminiBody(IDEAS) });
    const { ideas, stats } = await generateIdeas({ apiKey: "k", fetchImpl }, { ingredients: ["eggs", "spinach"] });

    expect(ideas.recipes).toHaveLength(5);
    expect(stats.attempts).toBe(1);
    expect(stats.usage.outputTokens).toBe(120);
  });

  it("retries once when the response fails validation and sums usage", async () => {
    const fetchImpl = fakeGemini({ body: geminiBody({ recipes: [] }) }, { body: geminiBody(IDEAS) });
    const { stats } = await generateIdeas({ apiKey: "k", fetchImpl }, { ingredients: ["eggs"] });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(stats.attempts).toBe(2);
    expect(stats.usage.promptTokens).toBe(80);
  });

  it("retries when the response is not JSON, then gives up", async () => {
    const fetchImpl = fakeGemini({ body: geminiBody("not json") }, { body: geminiBody("still not json") });
    await expect(generateIdeas({ apiKey: "k", fetchImpl }, { ingredients: ["eggs"] })).rejects.toBeInstanceOf(GeminiError);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("does not retry HTTP errors", async () => {
    const fetchImpl = fakeGemini({ status: 500 }, { body: geminiBody(IDEAS) });
    await expect(generateIdeas({ apiKey: "k", fetchImpl }, { ingredients: ["eggs"] })).rejects.toMatchObject({ kind: "http" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("includes every selected ingredient in the prompt", () => {
    expect(ideasPrompt(["eggs", "spinach", "feta"])).toContain("eggs, spinach, feta");
  });
});

describe("generateRecipe", () => {
  it("returns a validated recipe", async () => {
    const fetchImpl = fakeGemini({ body: geminiBody(RECIPE) });
    const { recipe } = await generateRecipe({ apiKey: "k", fetchImpl }, { title: "Spinach Omelette", ingredients: ["eggs"] });
    expect(recipe).toEqual(RECIPE);
  });

  it("rejects recipes with no steps", async () => {
    const bad = { ...RECIPE, steps: [] };
    const fetchImpl = fakeGemini({ body: geminiBody(bad) }, { body: geminiBody(bad) });
    await expect(
      generateRecipe({ apiKey: "k", fetchImpl }, { title: "Spinach Omelette", ingredients: ["eggs"] }),
    ).rejects.toMatchObject({ kind: "parse" });
  });
});

describe("input validation", () => {
  it("rejects empty and oversized ingredient lists", () => {
    expect(ideasInput.safeParse({ ingredients: [] }).success).toBe(false);
    expect(ideasInput.safeParse({ ingredients: Array(31).fill("egg") }).success).toBe(false);
    expect(ideasInput.safeParse({ ingredients: ["x".repeat(81)] }).success).toBe(false);
  });

  it("trims ingredient names and requires a title", () => {
    expect(ideasInput.parse({ ingredients: ["  eggs "] }).ingredients).toEqual(["eggs"]);
    expect(recipeInput.safeParse({ title: "", ingredients: ["eggs"] }).success).toBe(false);
  });
});
