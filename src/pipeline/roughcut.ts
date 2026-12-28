import path from "node:path";
import { z } from "zod";
import type { BrandKit } from "../schema/brand.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { detectVideoEncoder, probeMedia, runFfmpeg } from "../utils/ffmpeg.js";
import { generateStructuredJson } from "../utils/gemini.js";
import type { TranscriptResult, TranscriptWord } from "./stt.js";

export interface SpeechChunk {
  index: number;
  startSec: number;
  endSec: number;
  text: string;
  words: TranscriptWord[];
}

export interface KeepSegment {
  startSec: number;
  endSec: number;
  reason?: string;
}

export interface RoughCutResult {
  roughCutVideoPath: string;
  durationSec: number;
  keptSegments: KeepSegment[];
  removedSec: number;
  remappedTranscript: TranscriptResult;
}

const RetakeSelectionSchema = z.object({
  keepChunkIndices: z.array(z.number().int().nonnegative()),
  notes: z.array(z.string()).default([]),
});

/**
 * Group word-level transcript into natural speech phrases split wherever a gap
 * exceeds brand.audio.silenceThresholdMs.
 */
export function buildSpeechChunks(
  words: TranscriptWord[],
  silenceThresholdMs: number
): SpeechChunk[] {
  if (words.length === 0) return [];
  const gapSec = silenceThresholdMs / 1000;
  const chunks: SpeechChunk[] = [];
  let current: TranscriptWord[] = [words[0]];

  for (let i = 1; i < words.length; i++) {
    const prev = words[i - 1];
    const curr = words[i];
    const gap = curr.startSec - prev.endSec;

    // Split on silence gap OR sentence boundary if phrase already long enough
    const isSentenceEnd = /[.!?]$/.test(prev.text) && current.length >= 6;
    if (gap >= gapSec || (isSentenceEnd && gap >= 0.18)) {
      chunks.push({
        index: chunks.length,
        startSec: current[0].startSec,
        endSec: current[current.length - 1].endSec,
        text: current.map((w) => w.text).join(" "),
        words: current,
      });
      current = [curr];
    } else {
      current.push(curr);
    }
  }

  if (current.length > 0) {
    chunks.push({
      index: chunks.length,
      startSec: current[0].startSec,
      endSec: current[current.length - 1].endSec,
      text: current.map((w) => w.text).join(" "),
      words: current,
    });
  }

  return chunks;
}

/**
 * Ask Gemini to detect retakes, stumbles, false starts, and pure filler chunks,
 * keeping only the clean final take of each idea.
 */
async function selectBestTakeChunks(
  chunks: SpeechChunk[]
): Promise<{ keepIndices: number[]; notes: string[] }> {
  if (chunks.length <= 1) {
    return { keepIndices: chunks.map((c) => c.index), notes: [] };
  }

  const chunkListing = chunks
    .map(
      (c) =>
        `[${c.index}] (${c.startSec.toFixed(2)}s - ${c.endSec.toFixed(2)}s): ${c.text}`
    )
    .join("\n");

  const result = await generateStructuredJson({
    systemInstruction: `You are a precision rough-cut video editor for Indonesian/English influencer talking-head reels.
Your job is to inspect numbered spoken chunks from an ALREADY-CURATED highlight clip and decide which chunk indices to KEEP.

CRITICAL RULES:
1. PRESERVE THE FULL HIGHLIGHT: This clip was already chosen as a standalone highlight (~45-90s). Keep ALMOST ALL chunks (~80-100% of total duration)! NEVER summarize, condense, or delete valid storytelling/opinions!
2. CLEAN OPENING: Only if chunk [0] is an obvious broken half-sentence fragment carried over from a pre-cut safety buffer before the real hook begins, drop chunk [0].
3. CLEAN CLOSING (ZERO CLIFFHANGERS): NEVER cut mid-sentence at the end! Always keep the complete final concluding sentence through its payoff word. Only drop trailing chunks if they clearly start a brand-new unrelated topic after a clean conclusion.
4. RETAKES & FILLERS ONLY: Only drop earlier false starts if the speaker literally stumbles and repeats the EXACT same sentence, or pure mic-check fillers ("tes tes", "oke ulang").
5. Preserve chronological order of kept chunk indices.
6. Return ONLY JSON: { "keepChunkIndices": number[], "notes": string[] }`,
    prompt: `Analyze these spoken chunks from a curated highlight clip and return ALL chunk indices to KEEP (only omit obvious retakes or broken buffer edges):\n\n${chunkListing}`,
    parse: (val) => RetakeSelectionSchema.parse(val),
  });

  const validSet = new Set(chunks.map((c) => c.index));
  const cleaned = Array.from(
    new Set(result.keepChunkIndices.filter((i) => validSet.has(i)))
  ).sort((a, b) => a - b);

  // Programmatic Minimum Retention Safety Guard:
  // Never allow AI retake filtering to accidentally nuke a 60s highlight down to 5 seconds!
  const totalSpeechSec = chunks.reduce(
    (sum, c) => sum + Math.max(0.2, c.endSec - c.startSec),
    0
  );
  const keptSpeechSec = cleaned.reduce((sum, idx) => {
    const c = chunks[idx];
    return sum + (c ? Math.max(0.2, c.endSec - c.startSec) : 0);
  }, 0);

  if (
    cleaned.length === 0 ||
    keptSpeechSec < totalSpeechSec * 0.68 ||
    (totalSpeechSec >= 20 && keptSpeechSec < 18)
  ) {
    // Reject over-aggressive cut — keep full clip cleanly!
    return {
      keepIndices: chunks.map((c) => c.index),
      notes: [
        `Safety guard: prevented over-trimming (${keptSpeechSec.toFixed(1)}s / ${totalSpeechSec.toFixed(1)}s) — kept full highlight.`,
      ],
    };
  }

  return { keepIndices: cleaned, notes: result.notes };
}

/**
 * Merge adjacent keep ranges that are separated by < 140ms so cuts never stutter.
 */
function buildKeepSegments(
  chunks: SpeechChunk[],
  keepIndices: number[],
  totalDurationSec: number
): KeepSegment[] {
  const prePad = 0.065;
  const postPad = 0.095;
  const selected = keepIndices.map((idx) => chunks[idx]).filter(Boolean);

  const snapTo30fps = (sec: number) =>
    Number((Math.round(sec * 30) / 30).toFixed(4));

  const rawRanges: KeepSegment[] = selected.map((c, idx) => {
    const isLast = idx === selected.length - 1;
    // Give the final sentence natural breathing room (+0.38s) so the ending never feels abruptly chopped
    const tailPad = isLast ? 0.38 : postPad;
    return {
      startSec: Math.max(0, snapTo30fps(c.startSec - prePad)),
      endSec: Math.min(totalDurationSec, snapTo30fps(c.endSec + tailPad)),
    };
  });

  const merged: KeepSegment[] = [];
  for (const seg of rawRanges) {
    const last = merged[merged.length - 1];
    if (last && seg.startSec <= last.endSec + 0.14) {
      last.endSec = Math.max(last.endSec, seg.endSec);
    } else {
      merged.push({ ...seg });
    }
  }

  return merged;
}

/**
 * Remap word timestamps from raw video time into concatenated rough-cut timeline.
 */
function remapWordsToSegments(
  words: TranscriptWord[],
  segments: KeepSegment[],
  provider: string
): TranscriptResult {
  const remapped: TranscriptWord[] = [];
  let cursorSec = 0;

  // Groq Whisper word timestamps typically trigger ~80ms before audible vocal onset;
  // applying a subtle onset calibration keeps live & rendered subtitles tight with lip movement!
  const onsetCalibrationSec = provider.toLowerCase().includes("groq") ? 0.08 : 0.0;

  for (const seg of segments) {
    const segLen = seg.endSec - seg.startSec;
    for (const w of words) {
      const mid = (w.startSec + w.endSec) / 2;
      if (mid >= seg.startSec && mid <= seg.endSec) {
        const newStart = Math.max(
          cursorSec,
          Math.min(
            cursorSec + segLen - 0.06,
            cursorSec + (w.startSec - seg.startSec) + onsetCalibrationSec
          )
        );
        const newEnd = Math.min(
          cursorSec + segLen,
          Math.max(
            newStart + 0.05,
            cursorSec + (w.endSec - seg.startSec) + onsetCalibrationSec
          )
        );
        remapped.push({
          text: w.text,
          startSec: Number(newStart.toFixed(3)),
          endSec: Number(newEnd.toFixed(3)),
        });
      }
    }
    cursorSec += segLen;
  }

  return {
    provider,
    fullText: remapped.map((w) => w.text).join(" "),
    words: remapped,
  };
}

/**
 * Execute full rough-cut: silence removal + AI retake selection + FFmpeg trim/concat
 * using polished voice audio so the rough-cut video already sounds studio-clean.
 */
export async function performRoughCut(opts: {
  rawVideoPath: string;
  polishedVoicePath: string;
  transcript: TranscriptResult;
  brand: BrandKit;
  workDir: string;
  skipAiRetake?: boolean;
}): Promise<RoughCutResult> {
  const probe = await probeMedia(opts.rawVideoPath);
  const chunks = buildSpeechChunks(
    opts.transcript.words,
    opts.brand.audio.silenceThresholdMs
  );

  let keepIndices = chunks.map((c) => c.index);
  if (!opts.skipAiRetake && chunks.length > 1) {
    const selection = await selectBestTakeChunks(chunks);
    keepIndices = selection.keepIndices;
  }

  const keptSegments = buildKeepSegments(chunks, keepIndices, probe.durationSec);
  const outPath = path.join(ensureDir(opts.workDir), "roughcut.mp4");

  if (keptSegments.length === 0) {
    throw new Error("No speech segments detected during rough-cut.");
  }

  const cfg = getAppConfig();
  const encoder = await detectVideoEncoder(cfg.ffmpegEncoder);

  // Build FFmpeg trim + concat filter graph (video from input 0, polished audio from input 1)
  const filterLines: string[] = [];
  const concatInputs: string[] = [];

  // Normalize source video to exact 30fps BEFORE trimming so every cut segment's
  // video and audio duration match identically (zero cumulative concat A/V drift!)
  keptSegments.forEach((seg, idx) => {
    filterLines.push(
      `[0:v]fps=30,trim=start=${seg.startSec.toFixed(4)}:end=${seg.endSec.toFixed(4)},setpts=PTS-STARTPTS[v${idx}]`
    );
    filterLines.push(
      `[1:a]atrim=start=${seg.startSec.toFixed(4)}:end=${seg.endSec.toFixed(4)},asetpts=PTS-STARTPTS[a${idx}]`
    );
    concatInputs.push(`[v${idx}][a${idx}]`);
  });

  filterLines.push(
    `${concatInputs.join("")}concat=n=${keptSegments.length}:v=1:a=1[vout][aout]`
  );

  await runFfmpeg([
    "-i",
    opts.rawVideoPath,
    "-i",
    opts.polishedVoicePath,
    "-filter_complex",
    filterLines.join(";"),
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-r",
    "30",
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
    outPath,
  ]);

  const cutDurationSec = keptSegments.reduce(
    (sum, s) => sum + (s.endSec - s.startSec),
    0
  );
  const remappedTranscript = remapWordsToSegments(
    opts.transcript.words,
    keptSegments,
    opts.transcript.provider
  );

  return {
    roughCutVideoPath: outPath,
    durationSec: Number(cutDurationSec.toFixed(3)),
    keptSegments,
    removedSec: Number(Math.max(0, probe.durationSec - cutDurationSec).toFixed(2)),
    remappedTranscript,
  };
}
