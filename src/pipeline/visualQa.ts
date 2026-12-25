import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { BrandKit } from "../schema/brand.js";
import type { QaIssueSchema, TimelineEDL } from "../schema/timeline.js";
import { ensureDir, getAppConfig } from "../utils/config.js";
import { generateStructuredJson } from "../utils/gemini.js";
import { renderSampleStills } from "./renderer.js";

const QaResponseSchema = z.object({
  issues: z.array(
    z.object({
      timeSec: z.number(),
      severity: z.enum(["pass", "minor", "critical"]),
      summary: z.string(),
      action: z
        .enum([
          "none",
          "move_graphic_top",
          "switch_scene_split",
          "remove_overlapping_graphic",
        ])
        .default("none"),
    })
  ),
});

/**
 * Pick 4-5 high-signal timestamps to inspect (hook, graphic midpoints, split frame).
 */
function pickSampleTimestamps(timeline: TimelineEDL): number[] {
  const candidates: number[] = [];

  for (const g of timeline.graphics) {
    if (g.type === "chapter-pill") continue;
    candidates.push(Number(((g.startSec + g.endSec) / 2).toFixed(2)));
  }

  for (const s of timeline.scenes) {
    candidates.push(Number((s.startSec + Math.min(1.2, (s.endSec - s.startSec) * 0.4)).toFixed(2)));
  }

  // Deduplicate timestamps within 1.5s of each other, keep max 5
  const unique: number[] = [];
  for (const t of candidates.sort((a, b) => a - b)) {
    if (t < 0.2 || t > timeline.durationSec - 0.2) continue;
    if (unique.every((u) => Math.abs(u - t) >= 1.5)) {
      unique.push(t);
    }
    if (unique.length >= 5) break;
  }

  if (unique.length === 0) {
    unique.push(Number(Math.min(1.0, timeline.durationSec * 0.4).toFixed(2)));
  }

  return unique;
}

/**
 * Render keyframe stills, inspect them with Gemini Vision for layout/safe-zone/face-overlap
 * issues, and automatically apply targeted timeline fixes when critical defects are spotted.
 */
export async function runVisualQa(opts: {
  timeline: TimelineEDL;
  brand: BrandKit;
  qaDir: string;
}): Promise<{
  timeline: TimelineEDL;
  report: Array<z.infer<typeof QaIssueSchema>>;
  stills: Array<{ timeSec: number; path: string }>;
}> {
  const cfg = getAppConfig();
  const timestamps = pickSampleTimestamps(opts.timeline);
  const qaDir = ensureDir(opts.qaDir);
  // Clear stale QA frames from previous runs so gallery only reflects current render
  for (const oldFile of fs.readdirSync(qaDir)) {
    if (/^qa_frame_.*\.(jpe?g|png)$/i.test(oldFile)) {
      fs.unlinkSync(path.join(qaDir, oldFile));
    }
  }
  const stills = await renderSampleStills({
    timeline: opts.timeline,
    brand: opts.brand,
    timestampsSec: timestamps,
    outDir: qaDir,
  });

  if (!cfg.geminiApiKey) {
    return {
      timeline: opts.timeline,
      report: [
        {
          timeSec: 0,
          severity: "pass",
          summary: "Visual QA stills rendered (skipped Vision check: no GEMINI_API_KEY).",
        },
      ],
      stills,
    };
  }

  let qaResult: z.infer<typeof QaResponseSchema>;
  try {
    qaResult = await Promise.race([
      generateStructuredJson({
        model: cfg.geminiVisionModel,
        systemInstruction: `You are a strict visual QA art director inspecting rendered 9:16 Instagram Reels frames.
Check every frame for ONLY real visual defects:
1. Graphic card or caption overlapping the speaker's face/eyes.
2. Text or card clipped off-screen or colliding with Instagram right rail (right 130px) or bottom caption bar (bottom 380px).
3. Unreadable contrast or overlapping cards.

If the frame looks clean, readable, and well-balanced, mark severity "pass" and action "none".
Only choose a fix action ("move_graphic_top", "switch_scene_split", "remove_overlapping_graphic") for genuine "critical" issues.
Return JSON: { "issues": [{ "timeSec": number, "severity": "pass"|"minor"|"critical", "summary": string, "action": "none"|"move_graphic_top"|"switch_scene_split"|"remove_overlapping_graphic" }] }`,
        prompt: `Inspect these ${stills.length} rendered frames from the reel and return your QA JSON report.`,
        images: stills.map((s) => ({
          path: s.path,
          mimeType: "image/jpeg",
          label: `Frame at t=${s.timeSec.toFixed(2)}s (${path.basename(s.path)}):`,
        })),
        parse: (val) => QaResponseSchema.parse(val),
      }),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("Visual QA Vision timeout (45s)")), 45_000)
      ),
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const fallbackReport: Array<z.infer<typeof QaIssueSchema>> = [
      {
        timeSec: 0,
        severity: "minor",
        summary: `Visual QA dilewati otomatis (${msg}); lanjut ke render final.`,
      },
    ];
    return {
      timeline: { ...opts.timeline, qaReport: fallbackReport },
      report: fallbackReport,
      stills,
    };
  }

  let nextTimeline: TimelineEDL = {
    ...opts.timeline,
    scenes: opts.timeline.scenes.map((s) => ({ ...s })),
    graphics: opts.timeline.graphics.map((g) => ({ ...g })),
  };

  const report: Array<z.infer<typeof QaIssueSchema>> = [];

  for (const issue of qaResult.issues) {
    let fixApplied: string | undefined;

    if (issue.severity === "critical" && issue.action !== "none") {
      if (issue.action === "move_graphic_top") {
        const target = nextTimeline.graphics.find(
          (g) =>
            g.type !== "chapter-pill" &&
            issue.timeSec >= g.startSec &&
            issue.timeSec <= g.endSec
        );
        if (target && "position" in target) {
          (target as { position: string }).position = "top";
          fixApplied = `Moved graphic ${target.id} to top safe zone`;
        }
      } else if (issue.action === "switch_scene_split") {
        const scene = nextTimeline.scenes.find(
          (s) => issue.timeSec >= s.startSec && issue.timeSec <= s.endSec
        );
        if (scene && scene.layout === "talking-head") {
          scene.layout = "editorial-split";
          fixApplied = `Converted ${scene.id} to editorial-split to clear face`;
        }
      } else if (issue.action === "remove_overlapping_graphic") {
        const idx = nextTimeline.graphics.findIndex(
          (g) =>
            g.type !== "chapter-pill" &&
            issue.timeSec >= g.startSec &&
            issue.timeSec <= g.endSec
        );
        if (idx !== -1) {
          const [removed] = nextTimeline.graphics.splice(idx, 1);
          fixApplied = `Removed cluttered graphic ${removed.id}`;
        }
      }
    }

    report.push({
      timeSec: issue.timeSec,
      severity: issue.severity,
      summary: issue.summary,
      fixApplied,
    });
  }

  nextTimeline = { ...nextTimeline, qaReport: report };
  return { timeline: nextTimeline, report, stills };
}
