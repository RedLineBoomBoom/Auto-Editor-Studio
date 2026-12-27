import fs from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { getAppConfig } from "./config.js";

export function createGeminiClient(apiVersion?: "v1" | "v1beta"): GoogleGenAI {
  const { geminiApiKey } = getAppConfig();
  if (!geminiApiKey) {
    throw new Error(
      "GEMINI_API_KEY is missing. Copy .env.example to .env and set GEMINI_API_KEY."
    );
  }
  return new GoogleGenAI({
    apiKey: geminiApiKey,
    ...(apiVersion ? { httpOptions: { apiVersion } } : {}),
  });
}

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback: locate outermost JSON object or array
    const firstObj = candidate.indexOf("{");
    const lastObj = candidate.lastIndexOf("}");
    const firstArr = candidate.indexOf("[");
    const lastArr = candidate.lastIndexOf("]");

    if (
      firstObj !== -1 &&
      lastObj > firstObj &&
      (firstArr === -1 || firstObj < firstArr)
    ) {
      return JSON.parse(candidate.slice(firstObj, lastObj + 1));
    }
    if (firstArr !== -1 && lastArr > firstArr) {
      return JSON.parse(candidate.slice(firstArr, lastArr + 1));
    }
    throw new Error(`Failed to parse JSON from model response:\n${trimmed.slice(0, 500)}`);
  }
}

const FALLBACK_MODELS = [
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

// Avoid re-hitting a quota-exhausted model on every call during multi-clip runs
const modelCooldownUntil = new Map<string, number>();

export async function generateStructuredJson<T>(opts: {
  model?: string;
  systemInstruction: string;
  prompt: string;
  images?: Array<{ path: string; mimeType?: string; label?: string }>;
  parse: (val: unknown) => T;
}): Promise<T> {
  const cfg = getAppConfig();
  const client = createGeminiClient();
  const primaryModel = opts.model ?? cfg.geminiDirectorModel;
  const allCandidates = [
    primaryModel,
    ...FALLBACK_MODELS.filter((m) => m !== primaryModel),
  ];
  const now = Date.now();
  const fresh = allCandidates.filter((m) => (modelCooldownUntil.get(m) ?? 0) <= now);
  const candidateModels = fresh.length > 0 ? fresh : allCandidates;

  const inputParts: Array<Record<string, unknown>> = [];
  if (opts.images && opts.images.length > 0) {
    for (const img of opts.images) {
      if (img.label) {
        inputParts.push({ type: "text", text: img.label });
      }
      const b64 = fs.readFileSync(img.path).toString("base64");
      inputParts.push({
        type: "image",
        mime_type: img.mimeType ?? "image/jpeg",
        data: b64,
      });
    }
  }
  inputParts.push({ type: "text", text: opts.prompt });

  let lastErr: unknown;
  for (const model of candidateModels) {
    try {
      const interaction = await client.interactions.create({
        model,
        system_instruction: `${opts.systemInstruction}\n\nCRITICAL: Respond with ONLY valid raw JSON. Do not include markdown prose outside the JSON.`,
        input: inputParts.length === 1 ? opts.prompt : (inputParts as never),
        store: false,
      });

      const text = interaction.output_text ?? "";
      if (!text.trim()) {
        throw new Error(`Gemini (${model}) returned empty text response.`);
      }

      const parsed = extractJsonFromText(text);
      return opts.parse(parsed);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isQuota =
        msg.includes("429") ||
        msg.includes("Rate limit") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("quota");
      if (isQuota) {
        modelCooldownUntil.set(model, Date.now() + 5 * 60_000);
        console.warn(`[gemini] ${model} hit 429 quota, cooling down 5m and trying next model...`);
        continue;
      }
      throw err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("All Gemini models failed.");
}
