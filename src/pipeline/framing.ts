import path from "node:path";
import { z } from "zod";
import type { CameraShot, SceneSegment } from "../schema/timeline.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { probeMedia, runFfmpeg } from "../utils/ffmpeg.js";
import { generateStructuredJson } from "../utils/gemini.js";

export interface FramingAnalysis {
  width: number;
  height: number;
  sourceAspect: "9:16" | "16:9" | "other";
  faceCenterX: number;
  faceCenterY: number;
}

const FaceBoxSchema = z.object({
  faceCenterX: z.number().min(0.05).max(0.95),
  faceCenterY: z.number().min(0.05).max(0.85),
});

const MultiShotFocusSchema = z.object({
  shots: z.array(
    z.object({
      id: z.string(),
      focusX: z.number().min(0.05).max(0.95),
      focusY: z.number().min(0.05).max(0.85),
      speakers: z
        .array(
          z.object({
            focusX: z.number().min(0.05).max(0.95),
            focusY: z.number().min(0.05).max(0.85),
          })
        )
        .optional(),
    })
  ),
});

/**
 * Inspect video dimensions and detect baseline speaker face anchor (normalized 0..1).
 */
export async function analyzeFraming(opts: {
  videoPath: string;
  workDir: string;
  useVision?: boolean;
}): Promise<FramingAnalysis> {
  const probe = await probeMedia(opts.videoPath);

  if (opts.useVision === false) {
    return {
      width: probe.width,
      height: probe.height,
      sourceAspect: probe.aspect,
      faceCenterX: 0.5,
      faceCenterY: 0.36,
    };
  }

  try {
    const sampleImg = path.join(ensureDir(opts.workDir), "framing_sample.jpg");
    const sampleTime = Math.min(2.5, Math.max(0.2, probe.durationSec * 0.25));
    await runFfmpeg([
      "-ss",
      sampleTime.toFixed(2),
      "-i",
      opts.videoPath,
      "-frames:v",
      "1",
      "-vf",
      "scale=640:-2",
      "-q:v",
      "4",
      sampleImg,
    ]);

    const res = await generateStructuredJson({
      systemInstruction: `Locate ONE clearly visible foreground speaker's face center in this frame using normalized coordinates from 0.0 to 1.0 (x=0 left edge, 0.5 exact center, 1.0 right edge; y=0 top, 1.0 bottom).
IMPORTANT: If there are 2 or more speakers side-by-side (e.g. a podcast), pick ONE real speaker's face (e.g. x=0.28 or x=0.72) — NEVER return the empty wall midpoint (0.50) between them!
Return JSON: { "faceCenterX": number, "faceCenterY": number }`,
      prompt: "Return the normalized center coordinates of a foreground speaker's face.",
      images: [{ path: sampleImg, mimeType: "image/jpeg" }],
      parse: (val) => FaceBoxSchema.parse(val),
    });

    return {
      width: probe.width,
      height: probe.height,
      sourceAspect: probe.aspect,
      faceCenterX: Number(res.faceCenterX.toFixed(3)),
      faceCenterY: Number(res.faceCenterY.toFixed(3)),
    };
  } catch {
    return {
      width: probe.width,
      height: probe.height,
      sourceAspect: probe.aspect,
      faceCenterX: 0.5,
      faceCenterY: 0.36,
    };
  }
}

/**
 * Use FFmpeg visual scene-change detector to find EVERY real camera cut inside
 * the raw/rough-cut video (e.g. Angle A -> Angle B -> Street B-roll -> Angle A).
 */
async function detectShotBoundaries(
  videoPath: string,
  durationSec: number
): Promise<Array<{ startSec: number; endSec: number }>> {
  const cutTimes: number[] = [0];

  try {
    const stderr = await runFfmpeg([
      "-i",
      videoPath,
      "-vf",
      "scale=320:-2,scdet=t=10",
      "-f",
      "null",
      "-",
    ]);

    const regex = /lavfi\.scd\.time:\s*([0-9]+(?:\.[0-9]+)?)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(stderr)) !== null) {
      const t = Number(match[1]);
      if (t > 0.4 && t < durationSec - 0.4) {
        const prev = cutTimes[cutTimes.length - 1];
        if (t - prev >= 0.7) {
          cutTimes.push(Number(t.toFixed(3)));
        }
      }
    }
  } catch {
    // Fallback below if scene detect fails
  }

  cutTimes.push(Number(durationSec.toFixed(3)));

  // Build shot ranges, subdividing any very long shot (> 12s) in case the speaker shifts
  const rawShots: Array<{ startSec: number; endSec: number }> = [];
  for (let i = 0; i < cutTimes.length - 1; i++) {
    const s = cutTimes[i];
    const e = cutTimes[i + 1];
    const len = e - s;
    if (len > 12) {
      const parts = Math.ceil(len / 8);
      const step = len / parts;
      for (let p = 0; p < parts; p++) {
        rawShots.push({
          startSec: Number((s + p * step).toFixed(3)),
          endSec: Number((p === parts - 1 ? e : s + (p + 1) * step).toFixed(3)),
        });
      }
    } else if (len >= 0.35) {
      rawShots.push({ startSec: s, endSec: e });
    }
  }

  // Cap at 18 shots max to keep Gemini Vision call fast & crisp
  if (rawShots.length > 18) {
    const merged: Array<{ startSec: number; endSec: number }> = [];
    for (const sh of rawShots) {
      const last = merged[merged.length - 1];
      if (last && sh.endSec - sh.startSec < 1.8) {
        last.endSec = sh.endSec;
      } else {
        merged.push({ ...sh });
      }
    }
    return merged;
  }

  return rawShots.length > 0
    ? rawShots
    : [{ startSec: 0, endSec: Number(durationSec.toFixed(3)) }];
}

/**
 * Detect every real camera shot via FFmpeg and locate the EXACT face/subject center
 * for each shot in ONE batched Gemini Vision call — so multi-angle 16:9 monologues
 * snap dead-center on the exact frame every camera cut happens!
 */
export async function detectAndTrackCameraShots(opts: {
  videoPath: string;
  fallbackX: number;
  fallbackY: number;
  workDir: string;
}): Promise<CameraShot[]> {
  const probe = await probeMedia(opts.videoPath);
  const boundaries = await detectShotBoundaries(
    opts.videoPath,
    probe.durationSec
  );

  try {
    const dir = ensureDir(path.join(opts.workDir, "shot_focus"));
    const samples: Array<{
      id: string;
      startSec: number;
      endSec: number;
      path: string;
      midSec: number;
    }> = [];

    for (let i = 0; i < boundaries.length; i++) {
      const b = boundaries[i];
      const id = `shot-${i + 1}`;
      const midSec = Number(((b.startSec + b.endSec) / 2).toFixed(2));
      const outImg = path.join(dir, `${id}.jpg`);
      await runFfmpeg([
        "-ss",
        Math.max(0.04, midSec).toFixed(2),
        "-i",
        opts.videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=360:-2",
        "-q:v",
        "6",
        outImg,
      ]);
      samples.push({ id, startSec: b.startSec, endSec: b.endSec, path: outImg, midSec });
    }

    // Process shots in chunks of max 8 images per Vision call with automatic retry
    // so multi-clip batch runs NEVER hit payload/429 failures and lose multi-speaker tracking!
    const cfg = getAppConfig();
    const map = new Map<
      string,
      {
        focusX: number;
        focusY: number;
        speakers?: Array<{ focusX: number; focusY: number }>;
      }
    >();

    const CHUNK_SIZE = 8;
    const systemPrompt = `You are a precision auto-reframe camera tracker cropping 16:9 video into vertical 9:16 Reels (supporting BOTH solo speakers AND multi-speaker podcast split-screens!).
For EACH numbered shot frame:
1. Measure the EXACT horizontal center (focusX) and vertical center (focusY) of ONE clearly visible foreground speaking person's FACE (between eyes/nose), normalized from 0.00 to 1.00 (x=0.00 FAR LEFT, 0.50 CENTER, 1.00 FAR RIGHT; y=0.00 TOP, 1.00 BOTTOM).
   CRITICAL: If 2 people are seated left and right (e.g. at x=0.27 and x=0.72), set focusX to ONE of the people's faces (0.27 or 0.72) — NEVER set focusX to the empty background wall (0.50) between them!
2. ALSO return "speakers": an array listing EVERY distinct foreground human speaker clearly visible in this shot (1 to 3 people max), sorted left-to-right by focusX!
   - Solo close-up / 1 person talking: "speakers": [{ "focusX": 0.52, "focusY": 0.34 }] (length 1)
   - Two-person podcast / interview side-by-side: "speakers": [{ "focusX": 0.27, "focusY": 0.30 }, { "focusX": 0.72, "focusY": 0.28 }] (length 2)
   - Three-person panel: list all 3 faces (length 3)
   - Pure scenery / movie clip / game footage with NO foreground speaker: "speakers": [] and put the main visual focal point in focusX/focusY.
   - Ignore tiny background posters/figurines/TV faces — ONLY include real foreground people in the room!
Return ONLY valid JSON: { "shots": [{ "id": "shot-1", "focusX": 0.72, "focusY": 0.28, "speakers": [{ "focusX": 0.27, "focusY": 0.30 }, { "focusX": 0.72, "focusY": 0.28 }] }] }`;

    for (let c = 0; c < samples.length; c += CHUNK_SIZE) {
      const chunk = samples.slice(c, c + CHUNK_SIZE);
      let tracked: z.infer<typeof MultiShotFocusSchema> | null = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          tracked = await generateStructuredJson({
            model: cfg.geminiVisionModel,
            systemInstruction: systemPrompt,
            prompt: `Detect all foreground speakers and exact normalized face centers for these ${chunk.length} camera shots (${chunk.map((s) => s.id).join(", ")}).`,
            images: chunk.map((s) => ({
              path: s.path,
              mimeType: "image/jpeg",
              label: `Shot ${s.id} (${s.startSec.toFixed(1)}s - ${s.endSec.toFixed(1)}s):`,
            })),
            parse: (val) => MultiShotFocusSchema.parse(val),
          });
          break;
        } catch (chunkErr) {
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 2500));
          } else {
            console.warn(
              `[framing] Chunk ${c / CHUNK_SIZE + 1} Vision retry failed: ${chunkErr instanceof Error ? chunkErr.message.slice(0, 120) : String(chunkErr)}`
            );
          }
        }
      }

      if (!tracked) continue;
      for (const s of tracked.shots) {
        // Deduplicate speakers so the same face is never counted twice (require >= 0.18 horizontal gap)
        const deduped: Array<{ focusX: number; focusY: number }> = [];
        const sortedSp = [...(s.speakers ?? [])].sort((a, b) => a.focusX - b.focusX);
        for (const sp of sortedSp) {
          if (deduped.every((d) => Math.abs(d.focusX - sp.focusX) >= 0.18)) {
            deduped.push({
              focusX: Number(sp.focusX.toFixed(3)),
              focusY: Number(sp.focusY.toFixed(3)),
            });
          }
          if (deduped.length >= 3) break;
        }

        // Guard: NEVER leave focusX stuck on the empty gap between two speakers!
        let safeFocusX = s.focusX;
        let safeFocusY = s.focusY;
        if (deduped.length >= 1) {
          let nearest = deduped[0];
          let bestDist = Math.abs(nearest.focusX - safeFocusX);
          for (const sp of deduped) {
            const d = Math.abs(sp.focusX - safeFocusX);
            if (d < bestDist) {
              bestDist = d;
              nearest = sp;
            }
          }
          if (bestDist > 0.1) {
            safeFocusX = nearest.focusX;
            safeFocusY = nearest.focusY;
          }
        }

        map.set(s.id, {
          focusX: safeFocusX,
          focusY: safeFocusY,
          speakers: deduped.length > 0 ? deduped : undefined,
        });
      }
    }

    // If any individual shot missed due to chunk hiccup, inherit from the nearest tracked shot in the same clip
    const findNearestTracked = (idx: number) => {
      for (let dist = 1; dist < samples.length; dist++) {
        const left = idx - dist >= 0 ? map.get(samples[idx - dist].id) : undefined;
        if (left) return left;
        const right = idx + dist < samples.length ? map.get(samples[idx + dist].id) : undefined;
        if (right) return right;
      }
      return undefined;
    };

    return samples.map((s, idx) => {
      const hit = map.get(s.id) ?? findNearestTracked(idx);
      return {
        id: s.id,
        startSec: s.startSec,
        endSec: s.endSec,
        focusX: Number((hit?.focusX ?? opts.fallbackX).toFixed(3)),
        focusY: Number((hit?.focusY ?? opts.fallbackY).toFixed(3)),
        ...(hit?.speakers && hit.speakers.length > 0
          ? { speakers: hit.speakers }
          : {}),
      };
    });
  } catch (err) {
    console.warn(
      `[framing] Per-shot focus fallback: ${err instanceof Error ? err.message : String(err)}`
    );
    return boundaries.map((b, i) => ({
      id: `shot-${i + 1}`,
      startSec: b.startSec,
      endSec: b.endSec,
      focusX: opts.fallbackX,
      focusY: opts.fallbackY,
    }));
  }
}

/** Backwards-compatible wrapper if scenes carry individual focus anchors. */
export async function trackPerSceneFaceFocus(opts: {
  videoPath: string;
  scenes: SceneSegment[];
  fallbackX: number;
  fallbackY: number;
  workDir: string;
}): Promise<SceneSegment[]> {
  const shots = await detectAndTrackCameraShots({
    videoPath: opts.videoPath,
    fallbackX: opts.fallbackX,
    fallbackY: opts.fallbackY,
    workDir: opts.workDir,
  });
  return opts.scenes.map((sc) => {
    const mid = (sc.startSec + sc.endSec) / 2;
    const hit = shots.find((sh) => mid >= sh.startSec && mid <= sh.endSec);
    return {
      ...sc,
      focusX: hit?.focusX ?? opts.fallbackX,
      focusY: hit?.focusY ?? opts.fallbackY,
    };
  });
}
