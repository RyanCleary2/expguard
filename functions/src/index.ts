import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import * as logger from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import { z } from "zod";
import { GEMINI_MODEL, GeminiError } from "./gemini";
import { CallStats, generateIdeas, generateRecipe, ideasInput, recipeInput } from "./recipes";

initializeApp();
const db = getFirestore();

const geminiKey = defineSecret("GEMINI_API_KEY");

// Per-user cap on AI calls per UTC day, so a leaked account can't run up the bill.
const DAILY_LIMIT = 50;

async function reserveCall(uid: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  const ref = db.collection("aiUsage").doc(`${uid}_${day}`);
  const allowed = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count: number = snap.exists ? snap.get("count") ?? 0 : 0;
    if (count >= DAILY_LIMIT) return false;
    tx.set(ref, { uid, day, count: count + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return true;
  });
  if (!allowed) {
    throw new HttpsError("resource-exhausted", `Daily limit of ${DAILY_LIMIT} AI requests reached.`);
  }
}

// One document per call; Phase 2 evals and dashboards read latency and token usage from here.
async function logCall(entry: {
  fn: string;
  uid: string;
  ok: boolean;
  stats?: CallStats;
  error?: string;
}): Promise<void> {
  try {
    await db.collection("aiCalls").add({
      fn: entry.fn,
      uid: entry.uid,
      model: GEMINI_MODEL,
      ok: entry.ok,
      attempts: entry.stats?.attempts ?? null,
      latencyMs: entry.stats?.latencyMs ?? null,
      promptTokens: entry.stats?.usage.promptTokens ?? null,
      outputTokens: entry.stats?.usage.outputTokens ?? null,
      error: entry.error ?? null,
      createdAt: FieldValue.serverTimestamp(),
    });
  } catch (e) {
    logger.warn("Failed to write aiCalls log", e);
  }
}

function toHttpsError(e: unknown): HttpsError {
  if (e instanceof HttpsError) return e;
  if (e instanceof GeminiError) {
    if (e.kind === "blocked") return new HttpsError("invalid-argument", "The request was blocked by the AI safety filter.");
    if (e.kind === "http" && e.status === 429) return new HttpsError("resource-exhausted", "The AI service is busy. Try again shortly.");
    if (e.kind === "http") return new HttpsError("unavailable", "The AI service is unavailable. Try again shortly.");
    return new HttpsError("internal", "The AI returned an unusable response. Try again.");
  }
  return new HttpsError("internal", "Something went wrong generating your recipe.");
}

function handler<I, O>(name: string, input: z.ZodType<I>, run: (data: I, apiKey: string) => Promise<O & { stats: CallStats }>) {
  return onCall({ secrets: [geminiKey], timeoutSeconds: 60, memory: "256MiB" }, async (request) => {
    const uid = request.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Sign in to use AI features.");

    const parsed = input.safeParse(request.data);
    if (!parsed.success) throw new HttpsError("invalid-argument", "Invalid request.", parsed.error.flatten());

    await reserveCall(uid);
    try {
      const { stats, ...result } = await run(parsed.data, geminiKey.value());
      await logCall({ fn: name, uid, ok: true, stats });
      return result;
    } catch (e) {
      logger.error(`${name} failed`, e);
      await logCall({ fn: name, uid, ok: false, error: e instanceof Error ? e.message : String(e) });
      throw toHttpsError(e);
    }
  });
}

export const recipeIdeas = handler("recipeIdeas", ideasInput, (data, apiKey) => generateIdeas({ apiKey }, data));
export const recipeDetails = handler("recipeDetails", recipeInput, (data, apiKey) => generateRecipe({ apiKey }, data));
