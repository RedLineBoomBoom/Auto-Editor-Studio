import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { detectVideoEncoder, probeMedia, runFfmpeg } from "../utils/ffmpeg.js";
import { createGeminiClient, extractJsonFromText } from "../utils/gemini.js";
import type { StitchedSourceRange } from "./stitcher.js";

const HighlightWindowSchema = z.object({
  startSec: z.number().nonnegative(),
  endSec: z.number().positive(),
  title: z.string(),
  reason: z.string(),
});

export type HighlightWindow = z.infer<typeof HighlightWindowSchema>;

const SingleSliceHighlightSchema = z.object({
  startTime: z.string().optional(),
  endTime: z.string().optional(),
  startSec: z.number().optional(),
  endSec: z.number().optional(),
  title: z.string().min(1),
  reason: z.string().optional().default("Momen highlight terbaik"),
  hookScore: z.number().min(1).max(10).optional().default(8),
});

interface ScanSlice {
  index: number;
  /** Full chapter bounds in master video */
  chapterStartSec: number;
  chapterEndSec: number;
  /** Actual <=15-min sub-window extracted & sent to Gemini for razor-accurate timestamps */
  scanStartSec: number;
  scanEndSec: number;
  sourceLabel?: string;
}

/**
 * Parse "mm:ss", "hh:mm:ss", or plain seconds string into seconds (or null if empty).
 */
export function parseTimecode(raw?: string | null): number | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parts = trimmed.split(":").map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function formatTimecode(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

/**
 * Fast, frame-accurate trim of a long video to [startSec, endSec].
 */
export async function trimVideoWindow(opts: {
  inputVideoPath: string;
  startSec: number;
  endSec: number;
  outputPath: string;
}): Promise<string> {
  ensureDir(path.dirname(opts.outputPath));
  const duration = Math.max(2, opts.endSec - opts.startSec);
  const cfg = getAppConfig();
  const encoder = await detectVideoEncoder(cfg.ffmpegEncoder);

  await runFfmpeg([
    "-ss",
    opts.startSec.toFixed(3),
    "-i",
    opts.inputVideoPath,
    "-t",
    duration.toFixed(3),
    "-c:v",
    encoder.codec,
    ...encoder.extraArgs,
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "256k",
    "-movflags",
    "+faststart",
    opts.outputPath,
  ]);

  return opts.outputPath;
}

const FALLBACK_AUDIO_MODELS = [
  "gemini-helium",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];

// Keep each audio clip sent to Gemini <= 15 minutes so audio timestamps stay accurate within ~2s
// instead of drifting on 1-hour+ recordings!
const MAX_SCAN_SLICE_SEC = 900;

/**
 * Partition the master video into disjoint chapter slices so:
 * 1) Multi-video requests (e.g. 5 clips) ALWAYS return 5 distinct non-overlapping highlights spread across the video.
 * 2) Long recordings (e.g. 70+ minutes) never suffer from Gemini long-audio timestamp drift or outro clamping.
 * 3) Stitched multi-footage videos stay inside individual footage boundaries whenever possible (zero jumping).
 */
function buildScanSlices(
  totalDurationSec: number,
  requestedCount: number,
  targetSec: number,
  sourceRanges?: StitchedSourceRange[]
): ScanSlice[] {
  // Exclude the very last outro ("sampai jumpa lagi...") on long videos so AI never picks a sign-off
  const outroGuard =
    totalDurationSec > targetSec + 90
      ? Math.min(25, Math.round(totalDurationSec * 0.02))
      : 0;
  const usableEnd = Math.max(
    Math.min(totalDurationSec, targetSec),
    totalDurationSec - outroGuard
  );

  const clampScanWindow = (
    index: number,
    chStart: number,
    chEnd: number,
    sourceLabel?: string
  ): ScanSlice => {
    const span = chEnd - chStart;
    if (span <= MAX_SCAN_SLICE_SEC) {
      return {
        index,
        chapterStartSec: chStart,
        chapterEndSec: chEnd,
        scanStartSec: chStart,
        scanEndSec: chEnd,
        sourceLabel,
      };
    }
    // Center a crisp 15-minute scan window inside this chapter
    const margin = (span - MAX_SCAN_SLICE_SEC) / 2;
    return {
      index,
      chapterStartSec: chStart,
      chapterEndSec: chEnd,
      scanStartSec: Number((chStart + margin).toFixed(2)),
      scanEndSec: Number((chStart + margin + MAX_SCAN_SLICE_SEC).toFixed(2)),
      sourceLabel,
    };
  };

  // Single-clip mode: if video <= 20 min scan all in 1 slice; if > 20 min scan 3 chapters (early/mid/late) and pick best!
  if (requestedCount === 1) {
    if (usableEnd <= 1200) {
      return [
        {
          index: 0,
          chapterStartSec: 0,
          chapterEndSec: usableEnd,
          scanStartSec: 0,
          scanEndSec: usableEnd,
        },
      ];
    }
    const chapters = 3;
    const step = usableEnd / chapters;
    return Array.from({ length: chapters }, (_, i) =>
      clampScanWindow(i, i * step, (i + 1) * step)
    );
  }

  // Multi-footage stitched mode: allocate slices strictly inside individual footages when they're long enough
  if (sourceRanges && sourceRanges.length > 1) {
    const minEligible = Math.max(25, targetSec * 0.72);
    const eligible = sourceRanges.filter((r) => r.durationSec >= minEligible);
    if (eligible.length > 0) {
      const totalEligibleDur = eligible.reduce((s, r) => s + r.durationSec, 0);
      // Proportional allocation of requestedCount across eligible footages
      const counts = eligible.map((r) =>
        Math.max(
          0,
          Math.min(
            Math.floor(r.durationSec / Math.max(25, targetSec * 0.65)),
            Math.round((r.durationSec / totalEligibleDur) * requestedCount)
          )
        )
      );
      let assigned = counts.reduce((a, b) => a + b, 0);
      // Adjust counts to match requestedCount as closely as feasible
      while (assigned < requestedCount) {
        let bestIdx = -1;
        let bestHeadroom = 0;
        for (let i = 0; i < eligible.length; i++) {
          const cap = Math.max(
            1,
            Math.floor(eligible[i].durationSec / Math.max(25, targetSec * 0.65))
          );
          const headroom = cap - counts[i];
          if (headroom > bestHeadroom) {
            bestHeadroom = headroom;
            bestIdx = i;
          }
        }
        if (bestIdx === -1) break;
        counts[bestIdx]++;
        assigned++;
      }
      while (assigned > requestedCount) {
        const idx = counts.findIndex((c) => c > 1);
        if (idx === -1) break;
        counts[idx]--;
        assigned--;
      }

      const slices: ScanSlice[] = [];
      for (let i = 0; i < eligible.length; i++) {
        const c = counts[i];
        if (c <= 0) continue;
        const r = eligible[i];
        const segLen = r.durationSec / c;
        for (let k = 0; k < c; k++) {
          slices.push(
            clampScanWindow(
              slices.length,
              r.startSec + k * segLen,
              r.startSec + (k + 1) * segLen,
              r.fileName
            )
          );
        }
      }
      if (slices.length > 0) return slices;
    }
  }

  // Standard single-source multi-video mode: partition [0, usableEnd] into `requestedCount` disjoint chapters
  const chapterLen = usableEnd / requestedCount;
  return Array.from({ length: requestedCount }, (_, i) =>
    clampScanWindow(i, i * chapterLen, (i + 1) * chapterLen)
  );
}

/**
 * Safely parse and validate Gemini's returned timestamps for a slice, catching:
 * - milliseconds instead of seconds (e.g. 125000 -> 125s)
 * - master-video timestamps instead of slice-relative timestamps
 * - out-of-range / outro-clamped hallucinated timestamps
 * - overly short clips (< 65% of targetSec)
 */
function resolveValidSliceWindow(
  parsed: z.infer<typeof SingleSliceHighlightSchema>,
  slice: ScanSlice,
  targetSec: number
): { startSec: number; endSec: number; usedFallback: boolean } {
  const sliceDur = Math.max(10, slice.scanEndSec - slice.scanStartSec);
  const minDur = Math.min(
    Math.max(12, sliceDur - 2),
    Math.max(24, Math.round(targetSec * 0.62))
  );
  const maxDur = Math.min(sliceDur, Math.round(targetSec + 25));
  const preferredDur = Math.min(sliceDur, Math.max(minDur, targetSec));

  const normalizePair = (
    rawStart: number | null | undefined,
    rawEnd: number | null | undefined
  ): { start: number; end: number } | null => {
    if (
      rawStart == null ||
      rawEnd == null ||
      !Number.isFinite(rawStart) ||
      !Number.isFinite(rawEnd)
    ) {
      return null;
    }
    let s = rawStart;
    let e = rawEnd;

    // 1. Auto-detect milliseconds (e.g., 140000 instead of 140)
    if (s > sliceDur * 10 && s / 1000 < sliceDur) {
      s = s / 1000;
      e = e / 1000;
    }

    // 2. Auto-detect master-timeline timestamps instead of slice-relative [0..sliceDur]
    if (
      slice.scanStartSec > 10 &&
      s >= slice.scanStartSec - 2 &&
      s < slice.scanEndSec - minDur * 0.5
    ) {
      s = s - slice.scanStartSec;
      e = e - slice.scanStartSec;
    }

    // 3. Reject clearly invalid / out-of-range starts (e.g. past end of slice!)
    if (s < 0 || s >= sliceDur - Math.min(18, minDur * 0.5)) {
      return null;
    }
    if (e <= s + 10) {
      return null;
    }

    // 4. Enforce realistic target duration bounds (prevent 10s snippets or 5-min dumps)
    let clampedEnd = Math.min(sliceDur, e);
    if (clampedEnd - s < minDur) {
      clampedEnd = Math.min(sliceDur, s + preferredDur);
      if (clampedEnd - s < minDur) {
        s = Math.max(0, clampedEnd - preferredDur);
      }
    } else if (clampedEnd - s > maxDur) {
      clampedEnd = s + maxDur;
    }

    return { start: s, end: clampedEnd };
  };

  // Prefer MM:SS string parsing first (LLMs estimate MM:SS much more reliably than raw seconds),
  // then fall back to numeric startSec/endSec
  const fromStrings = normalizePair(
    parseTimecode(parsed.startTime),
    parseTimecode(parsed.endTime)
  );
  const fromNumbers = normalizePair(parsed.startSec, parsed.endSec);

  const chosen = fromStrings ?? fromNumbers;
  if (chosen) {
    // Apply anti-cliffhanger safety cushion strictly inside this chapter's bounds
    const masterStart = Math.max(
      slice.chapterStartSec,
      slice.scanStartSec + chosen.start - 2.0
    );
    const masterEnd = Math.min(
      slice.chapterEndSec,
      slice.scanStartSec + chosen.end + 4.5
    );
    return {
      startSec: Number(masterStart.toFixed(2)),
      endSec: Number(masterEnd.toFixed(2)),
      usedFallback: false,
    };
  }

  // Clean interior fallback inside this slice (NEVER clamped to the final 15s outro!)
  const fbOffset = Math.max(
    0,
    Math.min(sliceDur - preferredDur, Math.round((sliceDur - preferredDur) * 0.32))
  );
  return {
    startSec: Number((slice.scanStartSec + fbOffset).toFixed(2)),
    endSec: Number(
      Math.min(slice.chapterEndSec, slice.scanStartSec + fbOffset + preferredDur).toFixed(2)
    ),
    usedFallback: true,
  };
}

/**
 * Scan ONE compact <=15-minute audio slice with Gemini to find its single strongest
 * standalone Reels/Shorts highlight.
 */
async function scanSingleSlice(opts: {
  inputVideoPath: string;
  workDir: string;
  slice: ScanSlice;
  totalSlices: number;
  targetSec: number;
  onLog?: (msg: string) => void;
}): Promise<HighlightWindow & { hookScore: number }> {
  const { slice, targetSec } = opts;
  const sliceDur = Math.max(10, slice.scanEndSec - slice.scanStartSec);

  // If the slice itself is already tight (<= targetSec + 18s), no need to waste an API call guessing sub-ranges —
  // still run Gemini only if there's meaningful room to select a sub-window, OR use the full slice cleanly!
  const sliceMp3 = path.join(
    ensureDir(opts.workDir),
    `highlight_slice_${slice.index + 1}.mp3`
  );

  await runFfmpeg([
    "-ss",
    slice.scanStartSec.toFixed(3),
    "-i",
    opts.inputVideoPath,
    "-t",
    sliceDur.toFixed(3),
    "-vn",
    "-ac",
    "1",
    "-ar",
    "16000",
    "-b:a",
    "24k",
    sliceMp3,
  ]);

  const cfg = getAppConfig();
  const ai = createGeminiClient();
  let uploadedName: string | undefined;

  try {
    const uploaded = await ai.files.upload({
      file: sliceMp3,
      config: { mimeType: "audio/mpeg" },
    });
    uploadedName = uploaded.name;

    if (uploaded.name) {
      for (let i = 0; i < 40; i++) {
        const info = await ai.files.get({ name: uploaded.name });
        if (info.state === "ACTIVE") break;
        if (info.state === "FAILED") {
          throw new Error("Gemini file upload failed during slice scan.");
        }
        await new Promise((r) => setTimeout(r, 1200));
      }
    }

    const candidateModels = [
      cfg.geminiDirectorModel,
      ...FALLBACK_AUDIO_MODELS.filter((m) => m !== cfg.geminiDirectorModel),
    ];

    let parsed: z.infer<typeof SingleSliceHighlightSchema> | null = null;
    let lastErr: unknown;

    const minAllowed = Math.min(
      Math.max(20, Math.round(sliceDur - 4)),
      Math.max(25, targetSec - 15)
    );
    const maxAllowed = Math.min(Math.round(sliceDur), targetSec + 20);

    for (const model of candidateModels) {
      try {
        const interaction = await ai.interactions.create({
          model,
          system_instruction: `You are a senior short-form video producer selecting the SINGLE BEST standalone Reels/Shorts highlight from an Indonesian/English audio clip.

CRITICAL TIMESTAMP RULES:
1. This audio clip starts at 00:00 and has a total duration of ${formatTimecode(sliceDur)} (${sliceDur.toFixed(1)} seconds).
2. Return timestamps RELATIVE TO THIS CLIP'S 00:00 START — both as "MM:SS" strings ("startTime", "endTime") AND as numbers in seconds ("startSec", "endSec") strictly within [0, ${Math.floor(sliceDur)}].
3. Choose ONE continuous segment of approximately ${targetSec} seconds (allowed range: ${minAllowed}s to ${maxAllowed}s) with:
   - Strong opening hook (attention-grabbing statement, opinion, or story)
   - Complete middle insight/argument
   - Clean, satisfying ending sentence (NEVER pick an outro/sign-off like "sampai jumpa di video berikutnya" and NEVER cut mid-sentence).
4. Return ONLY valid raw JSON:
{ "startTime": "MM:SS", "endTime": "MM:SS", "startSec": number, "endSec": number, "title": "Short punchy Indonesian/English title", "reason": "1-sentence explanation", "hookScore": 1-10 }`,
          input: [
            {
              type: "audio",
              uri: uploaded.uri,
              mime_type: uploaded.mimeType ?? "audio/mpeg",
            },
            {
              type: "text",
              text: `Listen to this ${formatTimecode(sliceDur)} audio segment (00:00 to ${formatTimecode(sliceDur)}) and pick the single strongest ~${targetSec}-second standalone Reels highlight as JSON.`,
            },
          ] as never,
          store: false,
        });

        const text = interaction.output_text ?? "";
        parsed = SingleSliceHighlightSchema.parse(extractJsonFromText(text));
        break;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes("429") ||
          msg.includes("Rate limit") ||
          msg.includes("RESOURCE_EXHAUSTED")
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!parsed) {
      throw lastErr instanceof Error
        ? lastErr
        : new Error("Failed to scan highlight slice.");
    }

    const resolved = resolveValidSliceWindow(parsed, slice, targetSec);
    opts.onLog?.(
      `  ✓ Bagian ${slice.index + 1}/${opts.totalSlices} (${formatTimecode(slice.scanStartSec)}–${formatTimecode(slice.scanEndSec)}) -> [${formatTimecode(resolved.startSec)} – ${formatTimecode(resolved.endSec)}]: "${parsed.title}"`
    );

    return {
      startSec: resolved.startSec,
      endSec: resolved.endSec,
      title: parsed.title,
      reason: parsed.reason,
      hookScore: parsed.hookScore,
    };
  } catch (err) {
    // Graceful per-slice fallback so one transient error never reduces 5 clips to fewer clips!
    const fallbackDur = Math.min(sliceDur, targetSec);
    const fbOffset = Math.max(
      0,
      Math.min(sliceDur - fallbackDur, Math.round((sliceDur - fallbackDur) * 0.3))
    );
    const startSec = Number((slice.scanStartSec + fbOffset).toFixed(2));
    const endSec = Number(
      Math.min(slice.chapterEndSec, startSec + fallbackDur).toFixed(2)
    );
    const msg = err instanceof Error ? err.message : String(err);
    opts.onLog?.(
      `  ⚠ Bagian ${slice.index + 1}/${opts.totalSlices} memakai segmen cadangan [${formatTimecode(startSec)} – ${formatTimecode(endSec)}] (${msg.slice(0, 80)})`
    );
    return {
      startSec,
      endSec,
      title: `Highlight Bagian ${slice.index + 1}`,
      reason: "Segmen otomatis dari bagian ini",
      hookScore: 6,
    };
  } finally {
    if (uploadedName) {
      await ai.files.delete({ name: uploadedName }).catch(() => undefined);
    }
    fs.rmSync(sliceMp3, { force: true });
  }
}

/**
 * Extract N distinct, non-overlapping standalone Reels/Shorts highlight segments
 * from a single (or stitched) long source video using chapter-partitioned Gemini audio scans.
 * Guarantees accurate timestamps even on 1-hour+ recordings and always returns up to `clipCount` clips!
 */
export async function detectMultipleHighlightWindows(opts: {
  inputVideoPath: string;
  workDir: string;
  targetDurationSec?: number;
  clipCount: number;
  sourceRanges?: StitchedSourceRange[];
  onLog?: (msg: string) => void;
}): Promise<HighlightWindow[]> {
  const probe = await probeMedia(opts.inputVideoPath);
  const requestedCount = Math.max(1, Math.min(10, Math.round(opts.clipCount)));
  const targetSec = Math.min(180, Math.max(25, opts.targetDurationSec ?? 60));

  // Cap clipCount realistically based on total source video duration
  const maxFeasible = Math.max(
    1,
    Math.floor(probe.durationSec / Math.max(25, targetSec * 0.65))
  );
  const count = Math.min(requestedCount, maxFeasible);

  const slices = buildScanSlices(
    probe.durationSec,
    count,
    targetSec,
    opts.sourceRanges
  );

  if (slices.length > 1) {
    opts.onLog?.(
      `Membagi video ${formatTimecode(probe.durationSec)} menjadi ${slices.length} zona pemindaian (maks. 15 mnt/zona) agar timestamp presisi dan tidak tumpang tindih...`
    );
  }

  // Run slice scans with bounded concurrency (2 at a time) for speed + low RAM + rate-limit safety
  const results: Array<HighlightWindow & { hookScore: number }> = new Array(
    slices.length
  );
  const concurrency = Math.min(2, slices.length);
  let cursor = 0;

  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (cursor < slices.length) {
        const idx = cursor++;
        results[idx] = await scanSingleSlice({
          inputVideoPath: opts.inputVideoPath,
          workDir: opts.workDir,
          slice: slices[idx],
          totalSlices: slices.length,
          targetSec,
          onLog: opts.onLog,
        });
      }
    })
  );

  // Single-clip mode with multi-chapter scan (long >20 min video): pick the single highest-scoring highlight
  if (count === 1) {
    const best = [...results].sort((a, b) => b.hookScore - a.hookScore)[0];
    return [
      {
        startSec: best.startSec,
        endSec: best.endSec,
        title: best.title,
        reason: best.reason,
      },
    ];
  }

  // Multi-clip mode: keep all distinct chapter highlights in chronological order (guaranteed count === slices.length!)
  return results.map((r) => ({
    startSec: r.startSec,
    endSec: r.endSec,
    title: r.title,
    reason: r.reason,
  }));
}

/**
 * Convenience single-highlight wrapper.
 */
export async function detectBestHighlightWindow(opts: {
  inputVideoPath: string;
  workDir: string;
  targetDurationSec?: number;
  sourceRanges?: StitchedSourceRange[];
  onLog?: (msg: string) => void;
}): Promise<HighlightWindow> {
  const list = await detectMultipleHighlightWindows({
    ...opts,
    clipCount: 1,
  });
  return list[0];
}
