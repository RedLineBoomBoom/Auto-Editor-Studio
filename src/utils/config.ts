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

export function listBrandIds(): string[] {
  if (!fs.existsSync(PRESETS_DIR)) return [];
  return fs
    .readdirSync(PRESETS_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => f.replace(/\.json$/i, ""));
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
