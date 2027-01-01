import type { BrandKit } from "../schema/brand";
import type { ExportOptions } from "../schema/export";
import type {
  BatchDiversityMode,
  CaptionChunk,
  EditingStyle,
  FacecamBox,
  FramingMode,
  GraphicOverlay,
  OutputAspectRatio,
  SceneSegment,
  SfxEvent,
  SfxType,
  StyleMode,
  TimelineEDL,
} from "../schema/timeline";

export type {
  BatchDiversityMode,
  BrandKit,
  CaptionChunk,
  EditingStyle,
  ExportOptions,
  FacecamBox,
  FramingMode,
  GraphicOverlay,
  OutputAspectRatio,
  SceneSegment,
  SfxEvent,
  SfxType,
  StyleMode,
  TimelineEDL,
};

export interface HardwareProfileInfo {
  totalRamGb: number;
  freeRamGb: number;
  cpuThreads: number;
  tier: "low" | "balanced" | "fast";
  mode: "auto" | "low" | "balanced" | "fast";
  remotionConcurrency: number;
  offthreadVideoCacheMb: number;
  ffmpegThreads: number;
  ffmpegPreset: string;
  label: string;
}

export type AutoBRollMode =
  | "off"
  | "hybrid"
  | "stock"
  | "ai-motion"
  | "ai-video";

export interface SettingsState {
  hasGeminiKey: boolean;
  hasGroqKey: boolean;
  hasDeepgramKey: boolean;
  hasOpenaiKey: boolean;
  hasPexelsKey?: boolean;
  hasPixabayKey?: boolean;
  sttProvider: "groq" | "deepgram" | "openai" | "gemini";
  geminiDirectorModel: string;
  geminiVisionModel: string;
  geminiImageModel: string;
  geminiVideoModel?: string;
  groqSttModel: string;
  ffmpegEncoder: "auto" | "nvenc" | "libx264";
  perfMode?: "auto" | "low" | "balanced" | "fast";
  hardware?: HardwareProfileInfo;
  outputDir?: string;
  defaultOutputDir?: string;
}

export interface ProjectSummary {
  id: string;
  displayTitle?: string;
  folderId?: string;
  outputFileName?: string;
  brandId: string;
  durationSec: number;
  scenesCount: number;
  graphicsCount: number;
  hasTimeline: boolean;
  hasFinalMp4: boolean;
  finalUrl: string | null;
  qaStills: string[];
  updatedAt: string;
}

export interface ExportedFileItem {
  name: string;
  format: string;
  sizeMb: number;
  url: string;
}

export interface MasterSourceInfo {
  hasMaster: boolean;
  masterDurationSec: number;
  windowStartSec: number;
  windowEndSec: number;
  knownWindow: boolean;
  masterVideoUrl?: string | null;
}

export interface ProjectDetail {
  id: string;
  displayTitle?: string;
  folderId?: string;
  outputFileName?: string;
  timeline: TimelineEDL | null;
  qaStills: Array<{ name: string; url: string }>;
  hasFinalMp4: boolean;
  finalUrl: string | null;
  roughCutUrl: string | null;
  exportedFiles?: ExportedFileItem[];
  canFastExport?: boolean;
  masterSource?: MasterSourceInfo | null;
}

export interface JobState {
  id: string;
  type: "run" | "render" | "demo" | "qa";
  projectId: string;
  brandId: string;
  clipCount?: number;
  completedProjectIds?: string[];
  status: "queued" | "running" | "completed" | "failed";
  stage: string;
  progress: number;
  logs: string[];
  error?: string;
  createdAt: string;
  finishedAt?: string;
}

export interface AssetsInventory {
  sfx: Array<{
    category: string;
    customFiles: Array<{ name: string; relPath: string; builtIn: boolean }>;
    builtIn: { name: string; relPath: string } | null;
  }>;
  bgm: Array<{
    mood: string;
    files: Array<{ name: string; relPath: string }>;
  }>;
}

export type LicenseTier = "TRIAL" | "PRO" | "STUDIO" | "AGENCY" | "LIFETIME";

export interface LicenseEntitlements {
  tier: LicenseTier;
  allowedBrandIds: string[] | null;
  allowGenerativeStyle: boolean;
  allowAutoBRoll: boolean;
  maxClipCount: number;
  forceWatermarkText: string | null;
}

export interface LicenseStatus {
  licensed: boolean;
  licensingEnabled?: boolean;
  hwid: string;
  onlineServerConfigured?: boolean;
  entitlements?: LicenseEntitlements;
  reason?: string;
  license?: {
    id: string;
    name: string;
    tier: LicenseTier;
    hwidBound: boolean;
    hwid: string;
    issuedAt: string;
    expiresAt: string | null;
    daysRemaining: number | null;
    keyPreview: string;
    shortCode?: string;
    activatedAt: string;
  };
}

export async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? `Request failed (${res.status})`);
  }
  return data as T;
}
