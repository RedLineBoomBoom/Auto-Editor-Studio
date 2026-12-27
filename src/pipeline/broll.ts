import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { probeMedia, runFfmpeg } from "../utils/ffmpeg.js";
import { generateStructuredJson } from "../utils/gemini.js";

export interface BRollClipIndex {
  id: string;
  fileName: string;
  filePath: string;
  durationSec: number;
  summary: string;
  tags: string[];
  /** Optional target window when sourced by the AI Auto B-Roll Agent */
  suggestedStartSec?: number;
  suggestedEndSec?: number;
  suggestedLabel?: string;
  source?: "user" | "pexels" | "pixabay" | "openverse" | "wikimedia" | "ai-motion" | "ai-video";
}

const VIDEO_EXTS = new Set([".mp4", ".mov", ".mkv", ".webm", ".m4v"]);

const BRollTagResponseSchema = z.object({
  clips: z.array(
    z.object({
      id: z.string(),
      summary: z.string(),
      tags: z.array(z.string()),
    })
  ),
});

/**
 * Scan optional B-roll folder, extract midpoint thumbnails, and semantically tag
 * each clip via Gemini Vision so AI Director can insert contextual cutaways.
 */
export async function indexBRollFolder(opts: {
  brollDir: string;
  workDir: string;
  useVision?: boolean;
}): Promise<BRollClipIndex[]> {
  if (!fs.existsSync(opts.brollDir)) return [];

  const files = fs
    .readdirSync(opts.brollDir)
    .filter((f) => VIDEO_EXTS.has(path.extname(f).toLowerCase()))
    .sort();

  if (files.length === 0) return [];

  const cachePath = path.join(ensureDir(opts.workDir), "broll_index.json");
  const thumbDir = ensureDir(path.join(opts.workDir, "broll_thumbs"));

  const probed: Array<{
    id: string;
    fileName: string;
    filePath: string;
    durationSec: number;
    thumbPath: string;
  }> = [];

  for (let i = 0; i < files.length; i++) {
    const fileName = files[i];
    const filePath = path.join(opts.brollDir, fileName);
    const id = `broll_${i + 1}`;
    const probe = await probeMedia(filePath);
    const thumbPath = path.join(thumbDir, `${id}.jpg`);

    const midSec = Math.max(0.1, probe.durationSec * 0.45);
    await runFfmpeg([
      "-ss",
      midSec.toFixed(2),
      "-i",
      filePath,
      "-frames:v",
      "1",
      "-vf",
      "scale=480:-2",
      "-q:v",
      "5",
      thumbPath,
    ]);

    probed.push({
      id,
      fileName,
      filePath,
      durationSec: Number(probe.durationSec.toFixed(2)),
      thumbPath,
    });
  }

  if (opts.useVision === false) {
    const basic: BRollClipIndex[] = probed.map((c) => ({
      id: c.id,
      fileName: c.fileName,
      filePath: c.filePath,
      durationSec: c.durationSec,
      summary: path.basename(c.fileName, path.extname(c.fileName)),
      tags: path
        .basename(c.fileName, path.extname(c.fileName))
        .split(/[-_\s]+/)
        .filter(Boolean),
    }));
    fs.writeFileSync(cachePath, JSON.stringify(basic, null, 2));
    return basic;
  }

  const cfg = getAppConfig();
  const tagged = await generateStructuredJson({
    model: cfg.geminiVisionModel,
    systemInstruction: `You are indexing B-roll video clips for an editorial video editor.
For each numbered clip thumbnail, describe what is visually shown in 1 concise phrase (Indonesian or English) and list 3-6 semantic tags (concepts, emotions, settings, objects).
Return JSON: { "clips": [{ "id": "broll_1", "summary": "...", "tags": ["..."] }] }`,
    prompt: `Tag these ${probed.length} B-roll clips accurately based on their frames and filenames.`,
    images: probed.map((c) => ({
      path: c.thumbPath,
      mimeType: "image/jpeg",
      label: `Clip ${c.id} (filename: ${c.fileName}, duration: ${c.durationSec}s):`,
    })),
    parse: (val) => BRollTagResponseSchema.parse(val),
  });

  const tagMap = new Map(tagged.clips.map((c) => [c.id, c]));
  const result: BRollClipIndex[] = probed.map((c) => {
    const info = tagMap.get(c.id);
    return {
      id: c.id,
      fileName: c.fileName,
      filePath: c.filePath,
      durationSec: c.durationSec,
      summary: info?.summary ?? c.fileName,
      tags: info?.tags ?? [],
    };
  });

  fs.writeFileSync(cachePath, JSON.stringify(result, null, 2));
  return result;
}
