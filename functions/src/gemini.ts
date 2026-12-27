// Thin client for the Gemini generateContent REST endpoint.
// Uses structured output (responseSchema) so the model returns JSON we can validate,
// and sends the key in a header so it never appears in URLs or request logs.

export const GEMINI_MODEL = "gemini-2.5-flash";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";

// Subset of the OpenAPI schema format that Gemini accepts for responseSchema.
export type GeminiSchema =
  | { type: "STRING"; description?: string }
  | { type: "ARRAY"; items: GeminiSchema; minItems?: number; maxItems?: number }
  | {
      type: "OBJECT";
      properties: Record<string, GeminiSchema>;
      required?: string[];
      propertyOrdering?: string[];
    };

export interface GeminiUsage {
  promptTokens: number;
  outputTokens: number;
}

export interface GeminiResult {
  json: unknown;
  usage: GeminiUsage;
  latencyMs: number;
  finishReason?: string;
}

export interface GeminiRequest {
  apiKey: string;
  prompt: string;
  schema: GeminiSchema;
  model?: string;
  temperature?: number;
  fetchImpl?: typeof fetch;
}

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly kind: "http" | "blocked" | "empty" | "parse",
    readonly status?: number,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

export async function generateJson(req: GeminiRequest): Promise<GeminiResult> {
  const fetchImpl = req.fetchImpl ?? fetch;
  const model = req.model ?? GEMINI_MODEL;
  const started = Date.now();

  const res = await fetchImpl(`${ENDPOINT}/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": req.apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: req.prompt }] }],
      generationConfig: {
        responseMimeType: "application/json",
        responseSchema: req.schema,
        temperature: req.temperature ?? 0.7,
      },
    }),
  });
  const latencyMs = Date.now() - started;

  if (!res.ok) {
    throw new GeminiError(`Gemini returned HTTP ${res.status}`, "http", res.status);
  }

  const data: any = await res.json();
  const usage: GeminiUsage = {
    promptTokens: data.usageMetadata?.promptTokenCount ?? 0,
    outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
  };

  if (data.promptFeedback?.blockReason) {
    throw new GeminiError(`Prompt blocked: ${data.promptFeedback.blockReason}`, "blocked");
  }
  const candidate = data.candidates?.[0];
  const text: string = (candidate?.content?.parts ?? [])
    .map((p: { text?: string }) => p.text ?? "")
    .join("");
  if (!text) {
    throw new GeminiError(`Empty response (finishReason: ${candidate?.finishReason ?? "none"})`, "empty");
  }

  try {
    return { json: JSON.parse(text), usage, latencyMs, finishReason: candidate?.finishReason };
  } catch {
    throw new GeminiError("Response was not valid JSON", "parse");
  }
}
