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
      systemInstruction: `Locate the primary speaker's face center in this frame using normalized coordinates from 0.0 to 1.0 (x=0 left edge, 0.5 exact center, 1.0 right edge; y=0 top, 1.0 bottom). Return JSON: { "faceCenterX": number, "faceCenterY": number }`,
      prompt: "Return the normalized center coordinates of the main speaker's face.",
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

    // Process all shots in ONE batched Vision call to conserve API quota (saves 50% RPD!)
    const cfg = getAppConfig();
    const tracked = await generateStructuredJson({
      model: cfg.geminiVisionModel,
      systemInstruction: `You are a precision auto-reframe camera tracker cropping 16:9 footage into vertical 9:16 Reels.
For EACH numbered shot frame, measure the EXACT horizontal center (focusX) and vertical center (focusY) of the main speaking person's FACE (between their eyes/nose), normalized from 0.00 to 1.00:
- focusX = 0.00 is the FAR LEFT edge of the 16:9 frame; 0.50 is exact horizontal middle; 1.00 is FAR RIGHT edge.
- Be VERY precise! If the speaker sits on the right side of the 16:9 frame, focusX MUST be ~0.62 to 0.80 (NOT 0.50!). If they sit on the left side, focusX MUST be ~0.22 to 0.38!
- If no speaker face is visible (scenery/crowd B-roll), return the center of the main visual subject.
Return ONLY valid JSON: { "shots": [{ "id": "shot-1", "focusX": 0.68, "focusY": 0.34 }] }`,
      prompt: `Measure the exact normalized face center (focusX, focusY) for all ${samples.length} camera shots.`,
      images: samples.map((s) => ({
        path: s.path,
        mimeType: "image/jpeg",
        label: `Shot ${s.id} (${s.startSec.toFixed(1)}s - ${s.endSec.toFixed(1)}s):`,
      })),
      parse: (val) => MultiShotFocusSchema.parse(val),
    });

    const map = new Map<string, { focusX: number; focusY: number }>();
    for (const s of tracked.shots) {
      map.set(s.id, { focusX: s.focusX, focusY: s.focusY });
    }
    return samples.map((s) => {
      const hit = map.get(s.id);
      return {
        id: s.id,
        startSec: s.startSec,
        endSec: s.endSec,
        focusX: Number((hit?.focusX ?? opts.fallbackX).toFixed(3)),
        focusY: Number((hit?.focusY ?? opts.fallbackY).toFixed(3)),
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
