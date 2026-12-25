import fs from "node:fs";
import path from "node:path";
import type { BrandKit } from "../schema/brand.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { runFfmpeg } from "../utils/ffmpeg.js";
import { createGeminiClient } from "../utils/gemini.js";

export interface TranscriptWord {
  text: string;
  startSec: number;
  endSec: number;
}

export interface TranscriptResult {
  provider: string;
  fullText: string;
  words: TranscriptWord[];
}

/**
 * Prepare compact 16kHz mono MP3 so even 10-min raw takes stay tiny (< 5 MB) for STT upload.
 */
async function prepareSttAudio(
  inputAudioOrVideo: string,
  workDir: string
): Promise<string> {
  const outMp3 = path.join(ensureDir(workDir), "stt_input.mp3");
  await runFfmpeg([
    "-i",
    inputAudioOrVideo,
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-b:a",
    "48k",
    outMp3,
  ]);
  return outMp3;
}

function buildGlossaryPrompt(brand: BrandKit): string {
  const base =
    "Transkripsi akurat konten edukasi influencer berbahasa Indonesia yang sering mencampur istilah bahasa Inggris (code-switching). Pertahankan ejaan istilah Inggris yang benar.";
  if (!brand.glossary || brand.glossary.length === 0) return base;
  return `${base} Istilah penting: ${brand.glossary.join(", ")}.`;
}

async function transcribeWithGroq(
  mp3Path: string,
  brand: BrandKit
): Promise<TranscriptResult> {
  const cfg = getAppConfig();
  if (!cfg.groqApiKey) {
    throw new Error(
      "GROQ_API_KEY is missing in .env (required when STT_PROVIDER=groq)."
    );
  }

  const audioBytes = fs.readFileSync(mp3Path);
  const form = new FormData();
  form.append(
    "file",
    new Blob([audioBytes], { type: "audio/mpeg" }),
    path.basename(mp3Path)
  );
  form.append("model", cfg.groqSttModel);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("temperature", "0");
  form.append("prompt", buildGlossaryPrompt(brand));

  const resp = await fetch(
    "https://api.groq.com/openai/v1/audio/transcriptions",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.groqApiKey}` },
      body: form,
    }
  );

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Groq STT failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as {
    text?: string;
    words?: Array<{ word: string; start: number; end: number }>;
  };

  const words: TranscriptWord[] = (data.words ?? [])
    .map((w) => ({
      text: w.word.trim(),
      startSec: Number(w.start.toFixed(3)),
      endSec: Number(Math.max(w.start + 0.05, w.end).toFixed(3)),
    }))
    .filter((w) => w.text.length > 0);

  return {
    provider: `groq:${cfg.groqSttModel}`,
    fullText: (data.text ?? words.map((w) => w.text).join(" ")).trim(),
    words,
  };
}

async function transcribeWithDeepgram(
  mp3Path: string,
  brand: BrandKit
): Promise<TranscriptResult> {
  const cfg = getAppConfig();
  if (!cfg.deepgramApiKey) {
    throw new Error(
      "DEEPGRAM_API_KEY is missing in .env (required when STT_PROVIDER=deepgram)."
    );
  }

  const params = new URLSearchParams({
    model: "nova-3",
    smart_format: "true",
    punctuate: "true",
    language: "multi",
  });
  for (const term of brand.glossary.slice(0, 50)) {
    params.append("keyterm", term);
  }

  const audioBytes = fs.readFileSync(mp3Path);
  const resp = await fetch(
    `https://api.deepgram.com/v1/listen?${params.toString()}`,
    {
      method: "POST",
      headers: {
        Authorization: `Token ${cfg.deepgramApiKey}`,
        "Content-Type": "audio/mpeg",
      },
      body: audioBytes,
    }
  );

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Deepgram STT failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as {
    results?: {
      channels?: Array<{
        alternatives?: Array<{
          transcript?: string;
          words?: Array<{
            word: string;
            punctuated_word?: string;
            start: number;
            end: number;
          }>;
        }>;
      }>;
    };
  };

  const alt = data.results?.channels?.[0]?.alternatives?.[0];
  const words: TranscriptWord[] = (alt?.words ?? [])
    .map((w) => ({
      text: (w.punctuated_word ?? w.word).trim(),
      startSec: Number(w.start.toFixed(3)),
      endSec: Number(Math.max(w.start + 0.05, w.end).toFixed(3)),
    }))
    .filter((w) => w.text.length > 0);

  return {
    provider: "deepgram:nova-3",
    fullText: (alt?.transcript ?? words.map((w) => w.text).join(" ")).trim(),
    words,
  };
}

async function transcribeWithOpenAI(
  mp3Path: string,
  brand: BrandKit
): Promise<TranscriptResult> {
  const cfg = getAppConfig();
  if (!cfg.openaiApiKey) {
    throw new Error(
      "OPENAI_API_KEY is missing in .env (required when STT_PROVIDER=openai)."
    );
  }

  const audioBytes = fs.readFileSync(mp3Path);
  const form = new FormData();
  form.append(
    "file",
    new Blob([audioBytes], { type: "audio/mpeg" }),
    path.basename(mp3Path)
  );
  form.append("model", "whisper-1");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("prompt", buildGlossaryPrompt(brand));

  const resp = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.openaiApiKey}` },
    body: form,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI STT failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as {
    text?: string;
    words?: Array<{ word: string; start: number; end: number }>;
  };

  const words: TranscriptWord[] = (data.words ?? [])
    .map((w) => ({
      text: w.word.trim(),
      startSec: Number(w.start.toFixed(3)),
      endSec: Number(Math.max(w.start + 0.05, w.end).toFixed(3)),
    }))
    .filter((w) => w.text.length > 0);

  return {
    provider: "openai:whisper-1",
    fullText: (data.text ?? words.map((w) => w.text).join(" ")).trim(),
    words,
  };
}

async function transcribeWithGemini(
  mp3Path: string,
  brand: BrandKit
): Promise<TranscriptResult> {
  const ai = createGeminiClient("v1beta");
  const uploaded = await ai.files.upload({
    file: mp3Path,
    config: { mimeType: "audio/mpeg" },
  });

  if (uploaded.name) {
    for (let i = 0; i < 40; i++) {
      const info = await ai.files.get({ name: uploaded.name });
      if (info.state === "ACTIVE") break;
      if (info.state === "FAILED") {
        throw new Error("Gemini audio upload failed.");
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  const interaction = await ai.interactions.create({
    model: "gemini-transcribe-1",
    input: [
      {
        type: "audio",
        uri: uploaded.uri,
        mime_type: uploaded.mimeType ?? "audio/mpeg",
      },
    ] as never,
    generation_config: {
      transcription_config: {
        mode: { type: "verbatim", timestamp_granularities: ["word"] },
        ...(brand.glossary.length > 0
          ? { custom_vocabulary: brand.glossary }
          : {}),
      },
    } as never,
    store: false,
  });

  const fullText = (interaction.output_text ?? "").trim();
  const words: TranscriptWord[] = [];

  // Extract word_info byte-offset timestamps from model_output annotations when present
  const steps = (interaction as unknown as {
    steps?: Array<{
      type?: string;
      content?: Array<{
        type?: string;
        text?: string;
        annotations?: Array<{
          type?: string;
          word_info?: Array<{
            start_time?: string | number;
            end_time?: string | number;
            start_index?: number;
            end_index?: number;
          }>;
        }>;
      }>;
    }>;
  }).steps;

  const parseSec = (v: string | number | undefined): number => {
    if (typeof v === "number") return v;
    if (typeof v === "string") return parseFloat(v.replace(/s$/i, "")) || 0;
    return 0;
  };

  for (const step of steps ?? []) {
    if (step.type !== "model_output") continue;
    for (const part of step.content ?? []) {
      if (part.type !== "text" || !part.text) continue;
      const textBuf = Buffer.from(part.text, "utf-8");
      for (const ann of part.annotations ?? []) {
        for (const wi of ann.word_info ?? []) {
          if (wi.start_index == null || wi.end_index == null) continue;
          const wordText = textBuf
            .subarray(wi.start_index, wi.end_index)
            .toString("utf-8")
            .trim();
          if (!wordText) continue;
          const startSec = parseSec(wi.start_time);
          const endSec = Math.max(startSec + 0.05, parseSec(wi.end_time));
          words.push({
            text: wordText,
            startSec: Number(startSec.toFixed(3)),
            endSec: Number(endSec.toFixed(3)),
          });
        }
      }
    }
  }

  return {
    provider: "gemini:gemini-transcribe-1",
    fullText,
    words,
  };
}

export async function transcribeAudio(opts: {
  inputAudioOrVideo: string;
  workDir: string;
  brand: BrandKit;
  providerOverride?: "groq" | "deepgram" | "openai" | "gemini";
  onLog?: (msg: string) => void;
}): Promise<TranscriptResult> {
  const cfg = getAppConfig();
  const provider = opts.providerOverride ?? cfg.sttProvider;
  const mp3Path = await prepareSttAudio(opts.inputAudioOrVideo, opts.workDir);

  switch (provider) {
    case "deepgram":
      return transcribeWithDeepgram(mp3Path, opts.brand);
    case "openai":
      return transcribeWithOpenAI(mp3Path, opts.brand);
    case "gemini":
      return transcribeWithGemini(mp3Path, opts.brand);
    case "groq":
    default:
      try {
        return await transcribeWithGroq(mp3Path, opts.brand);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const isQuotaOrSize =
          msg.includes("(413)") ||
          msg.includes("(429)") ||
          msg.includes("rate_limit_exceeded") ||
          msg.includes("too large");
        if (isQuotaOrSize && cfg.geminiApiKey) {
          opts.onLog?.(
            "Kuota/durasi Groq STT terlampaui (413/429) — otomatis beralih ke Gemini Transcribe 1..."
          );
          return transcribeWithGemini(mp3Path, opts.brand);
        }
        throw err;
      }
  }
}
