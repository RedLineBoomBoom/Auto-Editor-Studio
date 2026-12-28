import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { BrandKitSchema, type BrandKit } from "../schema/brand.js";

dotenv.config();

export const ROOT_DIR = process.cwd();
export const PRESETS_DIR = path.join(ROOT_DIR, "presets", "brands");
export const ASSETS_DIR = path.join(ROOT_DIR, "assets");
export const DEFAULT_PROJECTS_DIR = path.join(ROOT_DIR, "projects");
/** @deprecated Prefer getProjectsDir() so custom output folder changes take effect live. */
export const PROJECTS_DIR = DEFAULT_PROJECTS_DIR;

export function getProjectsDir(): string {
  const custom = process.env.PROJECTS_DIR?.trim();
  if (custom) {
    return path.resolve(custom);
  }
  return DEFAULT_PROJECTS_DIR;
}

export interface AppConfig {
  geminiApiKey: string;
  geminiDirectorModel: string;
  geminiVisionModel: string;
  geminiImageModel: string;
  geminiVideoModel: string;
  sttProvider: "groq" | "deepgram" | "openai" | "gemini";
  groqApiKey: string;
  groqSttModel: string;
  deepgramApiKey: string;
  openaiApiKey: string;
  pexelsApiKey: string;
  pixabayApiKey: string;
  ffmpegEncoder: "auto" | "nvenc" | "libx264";
  outputDir: string;
  defaultOutputDir: string;
}

export function getAppConfig(): AppConfig {
  const providerRaw = (process.env.STT_PROVIDER ?? "groq").toLowerCase();
  const sttProvider =
    providerRaw === "deepgram" ||
    providerRaw === "openai" ||
    providerRaw === "gemini"
      ? providerRaw
      : "groq";

  const encoderRaw = (process.env.FFMPEG_ENCODER ?? "auto").toLowerCase();
  const ffmpegEncoder =
    encoderRaw === "nvenc" || encoderRaw === "libx264" ? encoderRaw : "auto";

  return {
    geminiApiKey: process.env.GEMINI_API_KEY ?? "",
    geminiDirectorModel: process.env.GEMINI_DIRECTOR_MODEL ?? "gemini-helium",
    geminiVisionModel: process.env.GEMINI_VISION_MODEL ?? "gemini-helium",
    geminiImageModel: process.env.GEMINI_IMAGE_MODEL ?? "gemini-nano-banana-2.1",
    geminiVideoModel: process.env.GEMINI_VIDEO_MODEL ?? "gemini-omni-1.2-flash",
    sttProvider,
    groqApiKey: process.env.GROQ_API_KEY ?? "",
    groqSttModel: process.env.GROQ_STT_MODEL ?? "whisper-large-v3-turbo",
    deepgramApiKey: process.env.DEEPGRAM_API_KEY ?? "",
    openaiApiKey: process.env.OPENAI_API_KEY ?? "",
    pexelsApiKey: process.env.PEXELS_API_KEY ?? "",
    pixabayApiKey: process.env.PIXABAY_API_KEY ?? "",
    ffmpegEncoder,
    outputDir: getProjectsDir(),
    defaultOutputDir: DEFAULT_PROJECTS_DIR,
  };
}

// Chronological newest-first order for built-in presets (so even after fresh git clones
// where file timestamps match, newest-added templates always appear at the top).
const BUILTIN_BRAND_ORDER_NEWEST_FIRST: readonly string[] = [
  "royal-cobalt-cream",
  "kinetic-lime",
  "quiet-luxury-plum",
  "amber-noir",
  "apple-keynote",
  "saas-studio",
  "emerald-lime",
  "data-ledger",
  "dome-cobalt",
  "sketch-board",
  "paper-collage",
  "noir-spotlight",
  "atelier-emerald",
  "kinetic-blueprint",
  "swiss-modular",
  "obsidian-studio",
  "soft-sand",
  "warm-paper",
];

export function listBrandIds(): string[] {
  if (!fs.existsSync(PRESETS_DIR)) return [];
  const rankMap = new Map(
    BUILTIN_BRAND_ORDER_NEWEST_FIRST.map((id, idx) => [id, idx])
  );
  const items = fs
    .readdirSync(PRESETS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const id = f.replace(/\.json$/i, "");
      const fullPath = path.join(PRESETS_DIR, f);
      let createdMs = 0;
      try {
        const st = fs.statSync(fullPath);
        createdMs = st.birthtimeMs > 0 ? st.birthtimeMs : st.mtimeMs;
      } catch {
        createdMs = 0;
      }
      return {
        id,
        isCustom: !rankMap.has(id),
        builtinRank: rankMap.get(id) ?? Number.MAX_SAFE_INTEGER,
        createdMs,
      };
    });

  items.sort((a, b) => {
    // 1. User-created custom Brand Kits always appear first (newest creation time at top)
    if (a.isCustom !== b.isCustom) return a.isCustom ? -1 : 1;
    if (a.isCustom && b.isCustom) {
      if (b.createdMs !== a.createdMs) return b.createdMs - a.createdMs;
      return a.id.localeCompare(b.id);
    }
    // 2. Built-in Brand Kits ordered strictly newest-added -> oldest
    return a.builtinRank - b.builtinRank;
  });

  return items.map((x) => x.id);
}

export function loadBrandKit(brandIdOrPath: string): BrandKit {
  const directPath = fs.existsSync(brandIdOrPath)
    ? brandIdOrPath
    : path.join(PRESETS_DIR, `${brandIdOrPath}.json`);

  if (!fs.existsSync(directPath)) {
    const available = listBrandIds().join(", ");
    throw new Error(
      `Brand kit "${brandIdOrPath}" not found. Available presets: ${available || "(none)"}`
    );
  }

  const raw = JSON.parse(fs.readFileSync(directPath, "utf-8"));
  return BrandKitSchema.parse(raw);
}

export function ensureDir(dirPath: string): string {
  fs.mkdirSync(dirPath, { recursive: true });
  return dirPath;
}
