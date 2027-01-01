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

/**
 * Safely repair common minor LLM JSON syntax flaws (trailing commas, stray JS comments,
 * or raw newlines/tabs inside JSON strings) without corrupting valid string payloads.
 */
function repairCommonJsonIssues(input: string): string {
  // 1. Escape raw control characters (newlines/tabs) inside double-quoted strings,
  //    and strip JS-style // and /* */ comments outside strings.
  let out = "";
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1];
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      if (ch === "\n") {
        out += "\\n";
        continue;
      }
      if (ch === "\r") {
        out += "\\r";
        continue;
      }
      if (ch === "\t") {
        out += "\\t";
        continue;
      }
      out += ch;
    } else {
      if (ch === '"') {
        inString = true;
        out += ch;
        continue;
      }
      // Strip // line comment outside string
      if (ch === "/" && next === "/") {
        while (i < input.length && input[i] !== "\n") i++;
        out += "\n";
        continue;
      }
      // Strip /* ... */ block comment outside string
      if (ch === "/" && next === "*") {
        i += 2;
        while (i < input.length && !(input[i] === "*" && input[i + 1] === "/")) i++;
        i++;
        continue;
      }
      out += ch;
    }
  }

  // 2. Remove trailing commas before `}` or `]` outside strings
  let finalOut = "";
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      if (escaped) {
        finalOut += ch;
        escaped = false;
      } else if (ch === "\\") {
        finalOut += ch;
        escaped = true;
      } else {
        if (ch === '"') inString = false;
        finalOut += ch;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      finalOut += ch;
      continue;
    }
    if (ch === ",") {
      let j = i + 1;
      while (j < out.length && /\s/.test(out[j])) j++;
      if (out[j] === "}" || out[j] === "]") {
        // Drop trailing comma
        continue;
      }
    }
    finalOut += ch;
  }
  return finalOut;
}

export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const tryParse = (str: string): { ok: true; value: unknown } | { ok: false; err: unknown } => {
    try {
      return { ok: true, value: JSON.parse(str) };
    } catch (err) {
      try {
        return { ok: true, value: JSON.parse(repairCommonJsonIssues(str)) };
      } catch {
        return { ok: false, err };
      }
    }
  };

  const direct = tryParse(candidate);
  if (direct.ok) return direct.value;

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
    const res = tryParse(candidate.slice(firstObj, lastObj + 1));
    if (res.ok) return res.value;
    throw res.err;
  }
  if (firstArr !== -1 && lastArr > firstArr) {
    const res = tryParse(candidate.slice(firstArr, lastArr + 1));
    if (res.ok) return res.value;
    throw res.err;
  }
  throw new Error(`Failed to parse JSON from model response:\n${trimmed.slice(0, 500)}`);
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
    for (let jsonAttempt = 0; jsonAttempt < 2; jsonAttempt++) {
      try {
        const strictSuffix =
          jsonAttempt === 0
            ? "CRITICAL: Respond with ONLY valid raw JSON (RFC 8259 strict, double-quoted property names, NO trailing commas, NO comments, NO markdown prose outside the JSON)."
            : "CRITICAL RETRY: Your previous output had a JSON syntax error. Output STRICT valid RFC 8259 JSON ONLY. Every property name MUST be double-quoted, NO trailing commas, NO unescaped newlines inside strings, NO prose.";
        const interaction = await client.interactions.create({
          model,
          system_instruction: `${opts.systemInstruction}\n\n${strictSuffix}`,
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
          break; // try next model
        }
        const isJsonSyntax =
          err instanceof SyntaxError ||
          msg.includes("JSON") ||
          msg.includes("Unexpected token") ||
          msg.includes("Expected double-quoted") ||
          msg.includes("Expected ',' or '}'") ||
          msg.includes("Unterminated string") ||
          msg.includes("empty text response");
        if (isJsonSyntax && jsonAttempt === 0) {
          console.warn(`[gemini] ${model} returned malformed JSON (${msg.slice(0, 90)}), retrying once...`);
          continue;
        }
        if (isJsonSyntax) {
          console.warn(`[gemini] ${model} failed JSON twice, trying next model...`);
          break; // try next fallback model
        }
        throw err;
      }
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error("All Gemini models failed.");
}
