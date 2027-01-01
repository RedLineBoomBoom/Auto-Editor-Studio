import path from "node:path";
import { z } from "zod";
import type {
  CameraShot,
  FacecamBox,
  SceneSegment,
} from "../schema/timeline.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { probeMedia, runFfmpeg } from "../utils/ffmpeg.js";
import { generateStructuredJson } from "../utils/gemini.js";

export interface FramingAnalysis {
  width: number;
  height: number;
  sourceAspect: "9:16" | "16:9" | "other";
  faceCenterX: number;
  faceCenterY: number;
  hasGamingFacecam?: boolean;
  facecamBox?: FacecamBox;
}

const FaceBoxSchema = z.object({
  faceCenterX: z.number().min(0.05).max(0.95),
  faceCenterY: z.number().min(0.05).max(0.85),
});

const GamingFacecamDetectSchema = z.object({
  isGamingWithFacecam: z.boolean(),
  facecamBox: z
    .object({
      x: z.number().min(0).max(0.92),
      y: z.number().min(0).max(0.92),
      w: z.number().min(0.08).max(0.65),
      h: z.number().min(0.08).max(0.65),
      corner: z
        .enum(["top-left", "top-right", "bottom-left", "bottom-right"])
        .optional(),
    })
    .nullable()
    .optional(),
});

const MultiShotFocusSchema = z.object({
  shots: z.array(
    z.object({
      id: z.string(),
      focusX: z.number().min(0.05).max(0.95),
      focusY: z.number().min(0.05).max(0.85),
      activeSpeakerIndex: z.number().int().min(0).max(2).optional(),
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
  durationSec: number,
  maxSegmentSec = 10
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

  // Build shot ranges, subdividing long shots so active-speaker switches are caught promptly
  const rawShots: Array<{ startSec: number; endSec: number }> = [];
  for (let i = 0; i < cutTimes.length - 1; i++) {
    const s = cutTimes[i];
    const e = cutTimes[i + 1];
    const len = e - s;
    if (len > maxSegmentSec) {
      const parts = Math.ceil(len / Math.max(3.5, maxSegmentSec * 0.72));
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

  // Cap at 24 shots max to keep Gemini Vision call fast & crisp
  if (rawShots.length > 24) {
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
 * AI Vision Gaming & Streamer Facecam Box Detector.
 * Analyzes 2 representative frames of a 16:9 video to determine whether it contains
 * gameplay / screen-recording with a corner webcam overlay, returning the exact
 * normalized bounding box { x, y, w, h, corner } for pixel-exact PiP or Split reframing.
 */
export async function detectGamingFacecam(opts: {
  videoPath: string;
  workDir: string;
  forceDetect?: boolean;
}): Promise<{ hasGamingFacecam: boolean; facecamBox?: FacecamBox }> {
  const probe = await probeMedia(opts.videoPath);
  const dir = ensureDir(path.join(opts.workDir, "facecam_detect"));
  const t1 = Math.max(0.3, Math.min(probe.durationSec * 0.22, probe.durationSec - 0.3));
  const t2 = Math.max(0.6, Math.min(probe.durationSec * 0.64, probe.durationSec - 0.3));
  const img1 = path.join(dir, "fc_1.jpg");
  const img2 = path.join(dir, "fc_2.jpg");

  try {
    await Promise.all([
      runFfmpeg([
        "-ss",
        t1.toFixed(2),
        "-i",
        opts.videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2",
        "-q:v",
        "5",
        img1,
      ]),
      runFfmpeg([
        "-ss",
        t2.toFixed(2),
        "-i",
        opts.videoPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=640:-2",
        "-q:v",
        "5",
        img2,
      ]),
    ]);

    const cfg = getAppConfig();
    const res = await generateStructuredJson({
      model: cfg.geminiVisionModel,
      systemInstruction: `You inspect 16:9 video frames to detect if the video is a GAMING / SCREEN-RECORDING / REACTION stream with a smaller STREAMER WEBCAM / FACECAM box overlaid in a corner or edge.
Rules:
1. Set isGamingWithFacecam = true ONLY if there is clearly a video game, software screen, or reaction video filling most of the frame PLUS a smaller rectangular/circular webcam overlay showing a real person's face/upper body.
   - Standard podcasts, vlogs, talking-head interviews without screen/gameplay = false!
2. Whenever a webcam/facecam overlay exists (OR if asked to find the tightest facecam crop), measure its EXACT normalized bounding box (0.00 to 1.00):
   - x: left edge of the webcam box
   - y: top edge of the webcam box
   - w: width of the webcam box (typically 0.14 to 0.35)
   - h: height of the webcam box (typically 0.20 to 0.48)
   - corner: which corner it sits closest to ("top-left" | "top-right" | "bottom-left" | "bottom-right")
Return ONLY valid JSON: { "isGamingWithFacecam": true, "facecamBox": { "x": 0.02, "y": 0.62, "w": 0.24, "h": 0.34, "corner": "bottom-left" } }`,
      prompt: opts.forceDetect
        ? "Locate the exact normalized bounding box (x, y, w, h) of the streamer facecam / person webcam overlay in these 16:9 frames."
        : "Determine if these 16:9 frames show gaming/screen footage with a streamer facecam overlay, and if so return its exact normalized bounding box.",
      images: [
        { path: img1, mimeType: "image/jpeg", label: "Frame 1:" },
        { path: img2, mimeType: "image/jpeg", label: "Frame 2:" },
      ],
      parse: (val) => GamingFacecamDetectSchema.parse(val),
    });

    if (res.facecamBox) {
      const x = Number(Math.max(0, Math.min(0.92, res.facecamBox.x)).toFixed(3));
      const y = Number(Math.max(0, Math.min(0.92, res.facecamBox.y)).toFixed(3));
      const w = Number(Math.max(0.1, Math.min(1 - x, res.facecamBox.w)).toFixed(3));
      const h = Number(Math.max(0.1, Math.min(1 - y, res.facecamBox.h)).toFixed(3));
      const cx = x + w / 2;
      const cy = y + h / 2;
      const inferredCorner: FacecamBox["corner"] =
        res.facecamBox.corner ??
        (cy < 0.5
          ? cx < 0.5
            ? "top-left"
            : "top-right"
          : cx < 0.5
            ? "bottom-left"
            : "bottom-right");
      return {
        hasGamingFacecam: res.isGamingWithFacecam || Boolean(opts.forceDetect),
        facecamBox: { x, y, w, h, corner: inferredCorner },
      };
    }

    if (opts.forceDetect) {
      return {
        hasGamingFacecam: true,
        facecamBox: { x: 0.02, y: 0.62, w: 0.24, h: 0.34, corner: "bottom-left" },
      };
    }
    return { hasGamingFacecam: false };
  } catch {
    if (opts.forceDetect) {
      return {
        hasGamingFacecam: true,
        facecamBox: { x: 0.02, y: 0.62, w: 0.24, h: 0.34, corner: "bottom-left" },
      };
    }
    return { hasGamingFacecam: false };
  }
}

/**
 * Detect every real camera shot via FFmpeg and locate the EXACT face/subject center
 * AND active speaker index for each shot in batched Gemini Vision calls.
 */
export async function detectAndTrackCameraShots(opts: {
  videoPath: string;
  fallbackX: number;
  fallbackY: number;
  workDir: string;
  activeSpeakerTracking?: boolean;
}): Promise<CameraShot[]> {
  const probe = await probeMedia(opts.videoPath);
  const boundaries = await detectShotBoundaries(
    opts.videoPath,
    probe.durationSec,
    opts.activeSpeakerTracking ? 4.5 : 10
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
        activeSpeakerIndex?: number;
        speakers?: Array<{ focusX: number; focusY: number }>;
      }
    >();

    const CHUNK_SIZE = 8;
    const systemPrompt = `You are a precision auto-reframe camera tracker & active-speaker detector cropping 16:9 video into vertical 9:16 Reels (supporting solo speakers, active-speaker switching, AND multi-speaker podcast split-screens!).
For EACH numbered shot frame:
1. Measure the EXACT horizontal center (focusX) and vertical center (focusY) of the ACTIVE SPEAKING person's FACE (between eyes/nose), normalized from 0.00 to 1.00 (x=0.00 FAR LEFT, 0.50 CENTER, 1.00 FAR RIGHT; y=0.00 TOP, 1.00 BOTTOM).
   CRITICAL: If 2 people are seated left and right (e.g. at x=0.27 and x=0.72), set focusX to the person who appears to be ACTIVELY SPEAKING (open mouth, hand gesture, expressive face, leaning in) — NEVER set focusX to the empty background wall (0.50) between them!
2. ALSO return "speakers": an array listing EVERY distinct foreground human speaker clearly visible in this shot (1 to 3 people max), sorted left-to-right by focusX!
   - Solo close-up / 1 person talking: "speakers": [{ "focusX": 0.52, "focusY": 0.34 }], "activeSpeakerIndex": 0
   - Two-person podcast / interview side-by-side: "speakers": [{ "focusX": 0.27, "focusY": 0.30 }, { "focusX": 0.72, "focusY": 0.28 }], and set "activeSpeakerIndex": 0 (left person talking) or 1 (right person talking)!
   - Three-person panel: list all 3 faces (length 3) + "activeSpeakerIndex": 0 | 1 | 2.
   - Pure scenery / movie clip / game footage with NO foreground speaker: "speakers": [] and put the main visual focal point in focusX/focusY.
   - Ignore tiny background posters/figurines/TV faces — ONLY include real foreground people in the room!
Return ONLY valid JSON: { "shots": [{ "id": "shot-1", "focusX": 0.72, "focusY": 0.28, "activeSpeakerIndex": 1, "speakers": [{ "focusX": 0.27, "focusY": 0.30 }, { "focusX": 0.72, "focusY": 0.28 }] }] }`;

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
        let activeIdx: number | undefined = undefined;
        if (deduped.length >= 1) {
          if (
            typeof s.activeSpeakerIndex === "number" &&
            s.activeSpeakerIndex >= 0 &&
            s.activeSpeakerIndex < deduped.length
          ) {
            activeIdx = s.activeSpeakerIndex;
            safeFocusX = deduped[activeIdx].focusX;
            safeFocusY = deduped[activeIdx].focusY;
          } else {
            let nearestIdx = 0;
            let bestDist = Math.abs(deduped[0].focusX - safeFocusX);
            for (let k = 1; k < deduped.length; k++) {
              const d = Math.abs(deduped[k].focusX - safeFocusX);
              if (d < bestDist) {
                bestDist = d;
                nearestIdx = k;
              }
            }
            activeIdx = nearestIdx;
            if (bestDist > 0.1) {
              safeFocusX = deduped[nearestIdx].focusX;
              safeFocusY = deduped[nearestIdx].focusY;
            }
          }
        }

        map.set(s.id, {
          focusX: safeFocusX,
          focusY: safeFocusY,
          activeSpeakerIndex: activeIdx,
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
        ...(hit?.activeSpeakerIndex != null
          ? { activeSpeakerIndex: hit.activeSpeakerIndex }
          : {}),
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
