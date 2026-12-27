import fs from "node:fs";
import path from "node:path";
import { getProjectsDir } from "./config.js";

export interface ResolvedProjectPaths {
  /** Full logical project ID (e.g. "my-video" or "my-video__clip-1") */
  id: string;
  /** Top-level folder name inside projects/ */
  folderId: string;
  /** Clip subfolder key if grouped (e.g. "clip-1"), null for single projects */
  clipKey: string | null;
  /** Where timeline.json, work/, qa/ live */
  dataDir: string;
  /** Where final rendered video files live (shared parent folder for multi-clip batches!) */
  outputDir: string;
}

const EXPORT_EXTS = new Set([
  ".mp4",
  ".mov",
  ".mkv",
  ".webm",
  ".avi",
  ".flv",
  ".wmv",
]);

/**
 * Resolve a logical project ID into its workspace dataDir and video outputDir.
 * - Single project "foo" -> dataDir = projects/foo, outputDir = projects/foo
 * - Multi-clip batch item "foo__clip-2" -> dataDir = projects/foo/clips/clip-2, outputDir = projects/foo
 */
export function resolveProjectPaths(rawId: string): ResolvedProjectPaths {
  const cleaned = rawId
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const id = cleaned || "untitled";

  const projectsRoot = getProjectsDir();
  const match = id.match(/^(.+)__(clip-\d+(?:-\d+)?)$/);
  if (match) {
    const folderId = match[1];
    const clipKey = match[2];
    const outputDir = path.join(projectsRoot, folderId);
    const dataDir = path.join(outputDir, "clips", clipKey);
    return { id, folderId, clipKey, dataDir, outputDir };
  }

  const dir = path.join(projectsRoot, id);
  return { id, folderId: id, clipKey: null, dataDir: dir, outputDir: dir };
}

/**
 * Convert a highlight title into a clean, readable, Windows-safe video filename stem
 * (e.g., "01_GTA-6-200GB-Worth-It-vs-Game-Lain").
 */
export function buildTitledVideoStem(
  title: string,
  clipIndex: number,
  usedStems?: Set<string>
): string {
  const prefix = String(clipIndex).padStart(2, "0");
  const cleanTitle = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, " ")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 58);

  const base = cleanTitle ? `${prefix}_${cleanTitle}` : `${prefix}_Highlight-${clipIndex}`;
  let candidate = base;
  let n = 2;
  while (usedStems && usedStems.has(candidate.toLowerCase())) {
    candidate = `${base}-${n}`;
    n++;
  }
  usedStems?.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Extract the base output stem (without extension) from a timeline's outputFileName,
 * falling back to "final" for classic single-video projects.
 */
export function getOutputStemFromTimeline(
  timeline?: { outputFileName?: string } | null
): string {
  const raw = timeline?.outputFileName?.trim();
  if (!raw) return "final";
  const base = path.basename(raw);
  const ext = path.extname(base);
  const stem = ext ? base.slice(0, -ext.length) : base;
  return stem || "final";
}

/**
 * Find the browser-playable MP4 preview file for a project/clip inside outputDir.
 */
export function findProjectPreviewMp4(
  outputDir: string,
  stem: string
): { name: string; fullPath: string } | null {
  const primary = path.join(outputDir, `${stem}.mp4`);
  if (fs.existsSync(primary)) {
    return { name: `${stem}.mp4`, fullPath: primary };
  }
  const fallback = path.join(outputDir, "final.mp4");
  if (stem === "final" && fs.existsSync(fallback)) {
    return { name: "final.mp4", fullPath: fallback };
  }
  return null;
}

/**
 * List all exported video files belonging to this clip/project inside outputDir.
 */
export function listProjectExportedFiles(
  outputDir: string,
  stem: string
): Array<{ name: string; format: string; sizeMb: number; mtimeMs: number }> {
  if (!fs.existsSync(outputDir)) return [];
  const lowerStem = stem.toLowerCase();
  return fs
    .readdirSync(outputDir)
    .filter((f) => {
      const ext = path.extname(f).toLowerCase();
      if (!EXPORT_EXTS.has(ext)) return false;
      const base = f.slice(0, -ext.length).toLowerCase();
      return base === lowerStem;
    })
    .map((f) => {
      const full = path.join(outputDir, f);
      const st = fs.statSync(full);
      return {
        name: f,
        format: path.extname(f).replace(".", "").toLowerCase(),
        sizeMb: Number((st.size / (1024 * 1024)).toFixed(2)),
        mtimeMs: st.mtimeMs,
      };
    });
}
