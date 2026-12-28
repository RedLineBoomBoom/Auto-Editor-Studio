import path from "node:path";
import { z } from "zod";
import { AVAILABLE_ICON_NAMES } from "../remotion/components/IconGlyph.js";
import type { BrandKit } from "../schema/brand.js";
import {
  GraphicOverlaySchema,
  SceneSegmentSchema,
  type CaptionChunk,
  type EditingStyle,
  type GraphicOverlay,
  type SceneSegment,
  type SfxEvent,
  type TimelineEDL,
} from "../schema/timeline.js";
import { getAppConfig } from "../utils/config.js";
import { generateStructuredJson } from "../utils/gemini.js";
import type { BRollClipIndex } from "./broll.js";
import type { FramingAnalysis } from "./framing.js";
import type { TranscriptResult, TranscriptWord } from "./stt.js";

const DirectorPlanSchema = z.object({
  scenes: z.array(SceneSegmentSchema).min(1),
  graphics: z.array(GraphicOverlaySchema).default([]),
  captionStyles: z
    .array(
      z.object({
        wordIndex: z.number().int().nonnegative(),
        style: z.enum(["normal", "serif", "accent"]),
      })
    )
    .default([]),
  wordCorrections: z
    .array(
      z.object({
        wordIndex: z.number().int().nonnegative(),
        text: z.string().min(1),
      })
    )
    .default([]),
});

function asStr(v: unknown, fallback = ""): string {
  if (typeof v === "string") return v.trim();
  if (typeof v === "number") return String(v);
  return fallback;
}

function asNum(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const cleaned = Number(v.replace(/[^0-9.-]+/g, ""));
    if (Number.isFinite(cleaned)) return cleaned;
  }
  return fallback;
}

/**
 * Self-healing sanitizer so minor LLM field-name variations (e.g. label vs tag,
 * numeric strings, or one malformed overlay) NEVER abort a nearly-finished job.
 */
function sanitizeDirectorRaw(raw: unknown): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const obj = raw as Record<string, unknown>;

  const rawScenes = Array.isArray(obj.scenes) ? obj.scenes : [];
  const scenes = rawScenes.map((s, idx) => {
    const sc = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
    const layout =
      sc.layout === "editorial-split" ||
      sc.layout === "talking-head" ||
      sc.layout === "broll-cutaway"
        ? sc.layout
        : "talking-head";
    return {
      ...sc,
      id: asStr(sc.id, `scene-${idx + 1}`),
      startSec: Math.max(0, asNum(sc.startSec, 0)),
      endSec: Math.max(0.5, asNum(sc.endSec, 5)),
      layout,
      sfxOnEnter: asStr(sc.sfxOnEnter, "none"),
    };
  });

  const rawGraphics = Array.isArray(obj.graphics) ? obj.graphics : [];
  const validGraphics: GraphicOverlay[] = [];

  rawGraphics.forEach((g, idx) => {
    if (!g || typeof g !== "object") return;
    const item = g as Record<string, unknown>;
    const type = asStr(item.type);
    const id = asStr(item.id, `g-${idx + 1}`);
    const startSec = Math.max(0, asNum(item.startSec, 0));
    const endSec = Math.max(startSec + 1.2, asNum(item.endSec, startSec + 3));

    let candidate: Record<string, unknown> | null = null;

    if (type === "comparison-card") {
      const normSide = (sideRaw: unknown, fallbackTag: string) => {
        if (typeof sideRaw === "string") {
          return { tag: fallbackTag, value: sideRaw };
        }
        const s = (sideRaw && typeof sideRaw === "object"
          ? sideRaw
          : {}) as Record<string, unknown>;
        const tag =
          asStr(s.tag) ||
          asStr(s.label) ||
          asStr(s.eyebrow) ||
          asStr(s.title) ||
          fallbackTag;
        const value =
          asStr(s.value) ||
          asStr(s.text) ||
          asStr(s.heading) ||
          asStr(s.title) ||
          asStr(s.main) ||
          tag;
        const detail =
          asStr(s.detail) || asStr(s.subtitle) || asStr(s.description) || undefined;
        return { tag, value, ...(detail ? { detail } : {}) };
      };
      candidate = {
        id,
        type: "comparison-card",
        startSec,
        endSec,
        position: item.position === "upper-mid" ? "upper-mid" : "top",
        ...(asStr(item.title) ? { title: asStr(item.title) } : {}),
        left: normSide(item.left, "UMUM"),
        right: normSide(item.right, "INTI"),
        sfx: asStr(item.sfx, "soft_pop"),
      };
    } else if (type === "floating-insight") {
      const title =
        asStr(item.title) || asStr(item.heading) || asStr(item.text);
      if (!title) return;
      candidate = {
        id,
        type: "floating-insight",
        startSec,
        endSec,
        position:
          item.position === "top" ||
          item.position === "upper-mid" ||
          item.position === "lower-mid"
            ? item.position
            : "upper-mid",
        icon: asStr(item.icon, "Sparkles"),
        ...(asStr(item.imagePrompt) ? { imagePrompt: asStr(item.imagePrompt) } : {}),
        ...(asStr(item.eyebrow) ? { eyebrow: asStr(item.eyebrow) } : {}),
        title,
        ...(asStr(item.subtitle) || asStr(item.description)
          ? { subtitle: asStr(item.subtitle) || asStr(item.description) }
          : {}),
        sfx: asStr(item.sfx, "soft_pop"),
      };
    } else if (type === "process-flow") {
      const rawSteps = Array.isArray(item.steps) ? item.steps : [];
      const steps = rawSteps
        .slice(0, 4)
        .map((st) => {
          if (typeof st === "string") return { label: st };
          const stObj = (st && typeof st === "object"
            ? st
            : {}) as Record<string, unknown>;
          const label =
            asStr(stObj.label) || asStr(stObj.title) || asStr(stObj.text);
          if (!label) return null;
          return {
            label,
            ...(asStr(stObj.icon) ? { icon: asStr(stObj.icon) } : {}),
            ...(stObj.revealOffsetSec != null
              ? { revealOffsetSec: Math.max(0, asNum(stObj.revealOffsetSec, 0)) }
              : {}),
          };
        })
        .filter(Boolean);
      if (steps.length < 2) return;
      candidate = {
        id,
        type: "process-flow",
        startSec,
        endSec,
        position: item.position === "upper-mid" ? "upper-mid" : "top",
        ...(asStr(item.title) ? { title: asStr(item.title) } : {}),
        steps,
        sfx: asStr(item.sfx, "mech_tick"),
      };
    } else if (type === "animated-metric") {
      const toValue = asNum(item.toValue ?? item.value, 0);
      const fromValue = asNum(item.fromValue, 0);
      const inferredDecimals = Number.isInteger(toValue) ? 0 : 1;
      candidate = {
        id,
        type: "animated-metric",
        startSec,
        endSec,
        position: item.position === "top" ? "top" : "upper-mid",
        ...(asStr(item.eyebrow) ? { eyebrow: asStr(item.eyebrow) } : {}),
        prefix: asStr(item.prefix, ""),
        fromValue,
        toValue,
        suffix: asStr(item.suffix, ""),
        decimals: Math.min(2, Math.max(0, Math.round(asNum(item.decimals, inferredDecimals)))),
        label: asStr(item.label) || asStr(item.title) || "Metrik utama",
        sfx: asStr(item.sfx, "counter_click"),
      };
    } else if (type === "keyword-callout") {
      const primaryText =
        asStr(item.primaryText) || asStr(item.text) || asStr(item.title);
      if (!primaryText) return;
      candidate = {
        id,
        type: "keyword-callout",
        startSec,
        endSec,
        position: item.position === "upper-mid" ? "upper-mid" : "top",
        ...(asStr(item.eyebrow) ? { eyebrow: asStr(item.eyebrow) } : {}),
        primaryText,
        ...(asStr(item.serifWord) ? { serifWord: asStr(item.serifWord) } : {}),
        ...(asStr(item.accentWord) ? { accentWord: asStr(item.accentWord) } : {}),
        treatment:
          item.treatment === "cut" ||
          item.treatment === "mask-rise" ||
          item.treatment === "track-in"
            ? item.treatment
            : "mask-rise",
        sfx: asStr(item.sfx, "air_whoosh"),
      };
    } else if (type === "chapter-pill") {
      const label = asStr(item.label) || asStr(item.title);
      if (!label) return;
      candidate = {
        id,
        type: "chapter-pill",
        startSec,
        endSec,
        number: asStr(item.number, "01"),
        label,
        sfx: asStr(item.sfx, "chapter_chime"),
      };
    } else if (type === "chat-sequence") {
      const rawMsgs = Array.isArray(item.messages) ? item.messages : [];
      const messages = rawMsgs
        .slice(0, 3)
        .map((m) => {
          const mo = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
          const text = asStr(mo.text);
          if (!text) return null;
          return {
            sender: mo.sender === "out" ? "out" : "in",
            text,
            ...(asStr(mo.time) ? { time: asStr(mo.time) } : {}),
          };
        })
        .filter(Boolean);
      if (messages.length < 1) return;
      candidate = {
        id,
        type: "chat-sequence",
        startSec,
        endSec,
        position: item.position === "upper-mid" ? "upper-mid" : "top",
        ...(asStr(item.header) ? { header: asStr(item.header) } : {}),
        messages,
        ...(asStr(item.statusBadge) ? { statusBadge: asStr(item.statusBadge) } : {}),
        sfx: asStr(item.sfx, "soft_pop"),
      };
    } else if (type === "cta-prompt") {
      const keyword = asStr(item.keyword) || asStr(item.text);
      if (!keyword) return;
      candidate = {
        id,
        type: "cta-prompt",
        startSec,
        endSec,
        position: item.position === "upper-mid" ? "upper-mid" : "top",
        keyword,
        actionLabel: asStr(item.actionLabel, "Komen di bawah"),
        sfx: asStr(item.sfx, "soft_pop"),
      };
    }

    if (!candidate) return;
    const parsed = GraphicOverlaySchema.safeParse(candidate);
    if (parsed.success) {
      validGraphics.push(parsed.data);
    }
  });

  const rawCaptionStyles = Array.isArray(obj.captionStyles)
    ? obj.captionStyles
    : [];
  const captionStyles = rawCaptionStyles
    .map((cs) => {
      if (!cs || typeof cs !== "object") return null;
      const c = cs as Record<string, unknown>;
      const wordIndex = Math.round(asNum(c.wordIndex, -1));
      const style = c.style;
      if (
        wordIndex < 0 ||
        (style !== "normal" && style !== "serif" && style !== "accent")
      ) {
        return null;
      }
      return { wordIndex, style };
    })
    .filter(Boolean);

  const rawCorrections = Array.isArray(obj.wordCorrections)
    ? obj.wordCorrections
    : [];
  const wordCorrections = rawCorrections
    .map((wc) => {
      if (!wc || typeof wc !== "object") return null;
      const c = wc as Record<string, unknown>;
      const wordIndex = Math.round(asNum(c.wordIndex, -1));
      const text = asStr(c.text);
      if (wordIndex < 0 || !text) return null;
      return { wordIndex, text };
    })
    .filter(Boolean);

  return {
    scenes,
    graphics: validGraphics,
    captionStyles,
    wordCorrections,
  };
}

/**
 * Group word-level timestamps into crisp 3-5 word scannable editorial chunks.
 */
export function buildCaptionChunks(
  words: TranscriptWord[],
  styleOverrides?: Map<number, "normal" | "serif" | "accent">
): CaptionChunk[] {
  if (words.length === 0) return [];
  const chunks: CaptionChunk[] = [];
  let bucket: Array<TranscriptWord & { idx: number }> = [];
  let charCount = 0;

  const flush = () => {
    if (bucket.length === 0) return;
    chunks.push({
      id: `cap-${chunks.length + 1}`,
      startSec: bucket[0].startSec,
      endSec: bucket[bucket.length - 1].endSec,
      words: bucket.map((w) => ({
        text: w.text,
        startSec: w.startSec,
        endSec: w.endSec,
        style: styleOverrides?.get(w.idx) ?? "normal",
      })),
    });
    bucket = [];
    charCount = 0;
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = bucket[bucket.length - 1];
    const gap = prev ? w.startSec - prev.endSec : 0;

    if (
      bucket.length >= 5 ||
      (bucket.length >= 2 && charCount + w.text.length > 26) ||
      (bucket.length >= 1 && gap > 0.35)
    ) {
      flush();
    }

    bucket.push({ ...w, idx: i });
    charCount += w.text.length + 1;

    if (/[.!?]$/.test(w.text) && bucket.length >= 2) {
      flush();
    }
  }
  flush();

  return chunks;
}

/**
 * Guarantee scenes cleanly cover [0, durationSec] with no gaps or overlaps.
 */
function normalizeScenes(
  rawScenes: SceneSegment[],
  durationSec: number,
  brollMap: Map<string, BRollClipIndex>
): SceneSegment[] {
  const sorted = [...rawScenes].sort((a, b) => a.startSec - b.startSec);
  const cleaned: SceneSegment[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const s = sorted[i];
    const startSec = i === 0 ? 0 : cleaned[cleaned.length - 1].endSec;
    const rawEnd =
      i === sorted.length - 1
        ? durationSec
        : Math.min(durationSec, Math.max(startSec + 1.5, s.endSec));
    if (rawEnd <= startSec + 0.1) continue;

    // Resolve broll ID or filename into actual path if needed
    let resolvedBrollPath = s.brollPath;
    if (s.layout === "broll-cutaway" && s.brollPath) {
      const matched = brollMap.get(s.brollPath);
      if (matched) resolvedBrollPath = matched.filePath;
    }

    cleaned.push({
      ...s,
      id: `scene-${cleaned.length + 1}`,
      startSec: Number(startSec.toFixed(3)),
      endSec: Number(rawEnd.toFixed(3)),
      layout:
        s.layout === "broll-cutaway" && !resolvedBrollPath
          ? "talking-head"
          : s.layout,
      brollPath: resolvedBrollPath,
    });
  }

  if (cleaned.length === 0) {
    return [
      {
        id: "scene-1",
        startSec: 0,
        endSec: durationSec,
        layout: "talking-head",
        zoom: { from: 1.0, to: 1.05 },
        sfxOnEnter: "none",
      },
    ];
  }

  cleaned[cleaned.length - 1].endSec = Number(durationSec.toFixed(3));
  return cleaned;
}

/**
 * GOLDEN ANTI-EMPTY-CANVAS & RICH TRANSITION RULE:
 * 1. Rich structured cards (process-flow, comparison-card, animated-metric) ALWAYS get
 *    an editorial-split stage tightly hugging their duration (+/- 0.25s) so the video has
 *    rich, purposeful transitions without ever blocking the speaker's face.
 * 2. Any editorial-split slice with NO active main graphic automatically snaps back to
 *    full-frame talking-head so the viewer never stares at blank canvas space.
 */
function alignSplitScenesToGraphics(
  scenes: SceneSegment[],
  graphics: GraphicOverlay[],
  durationSec: number
): SceneSegment[] {
  const mainGraphics = graphics
    .filter((g) => g.type !== "chapter-pill")
    .sort((a, b) => a.startSec - b.startSec);

  // Determine exact windows that should use editorial-split:
  // - Any process-flow, comparison-card, or animated-metric (always look best in split stage)
  // - Plus any floating-insight that overlaps an AI-chosen editorial-split scene
  const splitGraphicTypes = new Set([
    "process-flow",
    "comparison-card",
    "animated-metric",
  ]);
  const splitWindows: Array<{ start: number; end: number }> = [];
  const pad = 0.25;

  for (const g of mainGraphics) {
    const insideAiSplit = scenes.some(
      (sc) =>
        sc.layout === "editorial-split" &&
        g.startSec < sc.endSec - 0.2 &&
        g.endSec > sc.startSec + 0.2
    );
    const insideBroll = scenes.some(
      (sc) =>
        sc.layout === "broll-cutaway" &&
        g.startSec < sc.endSec - 0.2 &&
        g.endSec > sc.startSec + 0.2
    );
    if (insideBroll) continue;
    if (!splitGraphicTypes.has(g.type) && !insideAiSplit) continue;

    const ws = Math.max(0.4, g.startSec - pad);
    const we = Math.min(durationSec - 0.15, g.endSec + pad);
    const prev = splitWindows[splitWindows.length - 1];
    // Anti-yo-yo rule: if two editorial-split graphics are <= 2.8s apart, stay smoothly
    // in editorial-split across the card handoff instead of flashing full-screen for 1-2 seconds!
    if (prev && ws <= prev.end + 2.8) {
      prev.end = Math.max(prev.end, we);
    } else {
      splitWindows.push({ start: ws, end: we });
    }
  }

  // Rebuild clean alternating scenes covering [0, durationSec] while preserving B-roll cutaways
  const brollScenes = scenes.filter((s) => s.layout === "broll-cutaway");
  const cuts = new Set<number>([0, Number(durationSec.toFixed(3))]);
  for (const w of splitWindows) {
    cuts.add(Number(w.start.toFixed(3)));
    cuts.add(Number(w.end.toFixed(3)));
  }
  for (const b of brollScenes) {
    cuts.add(Number(b.startSec.toFixed(3)));
    cuts.add(Number(b.endSec.toFixed(3)));
  }

  const sortedCuts = Array.from(cuts).sort((a, b) => a - b);
  const built: SceneSegment[] = [];

  for (let i = 0; i < sortedCuts.length - 1; i++) {
    const startSec = sortedCuts[i];
    const endSec = sortedCuts[i + 1];
    if (endSec - startSec < 0.2) continue;
    const mid = (startSec + endSec) / 2;

    const broll = brollScenes.find((b) => mid >= b.startSec && mid <= b.endSec);
    if (broll) {
      built.push({
        id: `scene-${built.length + 1}`,
        startSec,
        endSec,
        layout: "broll-cutaway",
        brollPath: broll.brollPath,
        brollLabel: broll.brollLabel,
        zoom: { from: 1.0, to: 1.05 },
        sfxOnEnter: built.length === 0 ? "none" : "air_whoosh",
      });
      continue;
    }

    const inSplit = splitWindows.some((w) => mid >= w.start && mid <= w.end);
    built.push({
      id: `scene-${built.length + 1}`,
      startSec,
      endSec,
      layout: inSplit ? "editorial-split" : "talking-head",
      zoom: inSplit ? { from: 1.0, to: 1.04 } : { from: 1.0, to: 1.055 },
      sfxOnEnter:
        built.length === 0
          ? "none"
          : inSplit
            ? "air_whoosh"
            : built[built.length - 1]?.layout === "editorial-split"
              ? "air_whoosh"
              : "none",
    });
  }

  if (built.length > 0) {
    built[0].startSec = 0;
    built[built.length - 1].endSec = Number(durationSec.toFixed(3));
  }
  return built;
}

/**
 * Anti-lebay pacing guardrail: trims overlapping graphic tails cleanly instead of
 * needlessly deleting high-impact process-flow / comparison-card / animated-metric graphics!
 */
function enforceGraphicRestraint(
  rawGraphics: GraphicOverlay[],
  durationSec: number,
  intensity: BrandKit["intensity"]
): GraphicOverlay[] {
  const minGapSec =
    intensity === "minimal" ? 0.5 : intensity === "balanced" ? 0.35 : 0.25;
  const maxCustomImages = Math.max(1, Math.floor((durationSec / 60) * 2));

  const sorted = [...rawGraphics]
    .filter((g) => g.startSec < durationSec - 0.5 && g.endSec > g.startSec + 0.8)
    .sort((a, b) => a.startSec - b.startSec);

  const kept: GraphicOverlay[] = [];
  let customImgCount = 0;

  for (const g of sorted) {
    const startSec = Math.max(0.15, g.startSec);
    const endSec = Math.min(durationSec - 0.15, Math.max(startSec + 1.6, g.endSec));

    // Chapter pills live in top-left and don't collide with main cards
    if (g.type !== "chapter-pill") {
      const prevMain = [...kept].reverse().find((k) => k.type !== "chapter-pill");
      if (prevMain && startSec < prevMain.endSec + minGapSec) {
        // Instead of dropping the new graphic, cleanly trim the previous graphic's tail if it still has >= 1.8s
        const trimmedPrevEnd = Number((startSec - minGapSec).toFixed(3));
        if (trimmedPrevEnd - prevMain.startSec >= 1.8) {
          prevMain.endSec = trimmedPrevEnd;
        } else {
          continue;
        }
      }
    }

    if (g.type === "floating-insight" && g.imagePrompt) {
      if (customImgCount >= maxCustomImages) {
        kept.push({ ...g, startSec, endSec, imagePrompt: undefined });
      } else {
        customImgCount++;
        kept.push({ ...g, startSec, endSec });
      }
    } else {
      kept.push({ ...g, startSec, endSec });
    }
  }

  return kept;
}

/**
 * Programmatic guarantee: EVERY video ALWAYS has a clean 3.0-second opening title hook
 * (`keyword-callout` from 0.1s to 3.1s) with zero overlapping graphics during the first 3.4s.
 */
function ensureOpeningTitleHook(
  graphics: GraphicOverlay[],
  durationSec: number,
  clipTitle?: string,
  transcriptText?: string
): GraphicOverlay[] {
  const hookStart = 0.1;
  const hookEnd = Number(Math.min(Math.max(1.2, durationSec - 0.25), 3.1).toFixed(3));
  const minNextStart = Number((hookEnd + 0.35).toFixed(3));

  // Find an existing opening keyword-callout if AI Director already provided one
  const existingIdx = graphics.findIndex(
    (g) => g.type === "keyword-callout" && g.startSec <= 1.6
  );

  let hookGraphic: Extract<GraphicOverlay, { type: "keyword-callout" }>;
  const others = graphics.filter((_, idx) => idx !== existingIdx);

  if (existingIdx !== -1) {
    const existing = graphics[existingIdx] as Extract<
      GraphicOverlay,
      { type: "keyword-callout" }
    >;
    hookGraphic = {
      ...existing,
      id: existing.id || "g-hook-title",
      startSec: hookStart,
      endSec: hookEnd,
      position: "top",
    };
  } else {
    // Synthesize a sharp editorial title hook from clipTitle or opening transcript words
    const rawSource = (clipTitle || transcriptText || "HIGHLIGHT UTAMA")
      .replace(/["'“”]/g, "")
      .trim();
    const tokens = rawSource.split(/\s+/).filter(Boolean).slice(0, 6);
    const accentCount = tokens.length >= 4 ? 2 : tokens.length >= 2 ? 1 : 0;
    const primaryWords =
      accentCount > 0 ? tokens.slice(0, tokens.length - accentCount) : tokens;
    const accentWords =
      accentCount > 0 ? tokens.slice(tokens.length - accentCount) : [];

    hookGraphic = {
      id: "g-hook-title",
      type: "keyword-callout",
      startSec: hookStart,
      endSec: hookEnd,
      position: "top",
      eyebrow: "TOPIK UTAMA",
      primaryText: (primaryWords.join(" ") || "POIN PENTING").toUpperCase(),
      accentWord:
        accentWords.length > 0 ? accentWords.join(" ").toUpperCase() : undefined,
      treatment: "mask-rise",
      sfx: "air_whoosh",
    };
  }

  // Ensure no other main graphic collides with the 3-second opening title hook
  const cleanedOthers: GraphicOverlay[] = [];
  for (const g of others) {
    if (g.type === "chapter-pill") {
      // Push chapter-pill after the 3s hook so top area stays completely clean during hook
      if (g.startSec < minNextStart) {
        if (g.endSec - minNextStart >= 1.4) {
          cleanedOthers.push({ ...g, startSec: minNextStart });
        }
        continue;
      }
      cleanedOthers.push(g);
      continue;
    }

    if (g.startSec < minNextStart) {
      if (g.endSec - minNextStart >= 1.6) {
        cleanedOthers.push({ ...g, startSec: minNextStart });
      }
      // Otherwise skip duplicate opening graphic so the 3s title hook owns [0.1s..3.1s]
      continue;
    }
    cleanedOthers.push(g);
  }

  return [hookGraphic, ...cleanedOthers].sort((a, b) => a.startSec - b.startSec);
}

export function getProcessStepOffsetSec(
  durationSec: number,
  stepCount: number,
  stepIdx: number,
  customOffsetSec?: number
): number {
  if (customOffsetSec != null) return customOffsetSec;
  const spreadSec = Math.max(1.1, durationSec * 0.58);
  const intervalSec = spreadSec / Math.max(1, stepCount);
  return Number((stepIdx * intervalSec).toFixed(3));
}

export function getComparisonRightOffsetSec(durationSec: number): number {
  return Number(Math.max(0.25, durationSec * 0.24).toFixed(3));
}

/**
 * Automatically derive restrained, millisecond-synced micro-SFX events from scenes and graphics.
 * Uses the EXACT same reveal timing formulas as MotionGraphics.tsx so SFX never drifts out of sync!
 */
export function buildSfxEventsFromTimeline(
  scenes: SceneSegment[],
  graphics: GraphicOverlay[]
): SfxEvent[] {
  const events: SfxEvent[] = [];

  for (const s of scenes) {
    if (s.startSec > 0.05 && s.sfxOnEnter && s.sfxOnEnter !== "none") {
      // Pre-roll air_whoosh by 60ms so the swoosh peak lands right on the visual morph acceleration
      const preRoll = s.sfxOnEnter === "air_whoosh" ? 0.06 : 0;
      events.push({
        id: `sfx-scene-${s.id}`,
        timeSec: Number(Math.max(0, s.startSec - preRoll).toFixed(3)),
        type: s.sfxOnEnter,
      });
    }
  }

  for (const g of graphics) {
    const durSec = Math.max(0.5, g.endSec - g.startSec);

    if (g.sfx && g.sfx !== "none") {
      const preRoll = g.sfx === "air_whoosh" ? 0.05 : 0;
      const cueTime = Number(Math.max(0, g.startSec - preRoll).toFixed(3));
      // Avoid double-firing whoosh if a scene whoosh already fired within 0.25s
      const duplicateWhoosh =
        g.sfx === "air_whoosh" &&
        events.some(
          (e) => e.type === "air_whoosh" && Math.abs(e.timeSec - cueTime) < 0.35
        );
      if (!duplicateWhoosh) {
        events.push({
          id: `sfx-g-${g.id}`,
          timeSec: cueTime,
          type: g.sfx,
        });
      }
    }

    // Exact millisecond sync for each secondary ProcessFlow step reveal
    if (g.type === "process-flow") {
      g.steps.slice(1).forEach((step, i) => {
        const stepIdx = i + 1;
        const offsetSec = getProcessStepOffsetSec(
          durSec,
          g.steps.length,
          stepIdx,
          step.revealOffsetSec
        );
        events.push({
          id: `sfx-step-${g.id}-${stepIdx}`,
          timeSec: Number((g.startSec + offsetSec).toFixed(3)),
          type: "mech_tick",
        });
      });
    }

    // Exact millisecond sync for ComparisonCard contrast right-card reveal
    if (g.type === "comparison-card") {
      const rightOffsetSec = getComparisonRightOffsetSec(durSec);
      events.push({
        id: `sfx-cmp-right-${g.id}`,
        timeSec: Number((g.startSec + rightOffsetSec).toFixed(3)),
        type: "soft_pop",
      });
    }

    // Exact millisecond sync for sequential ChatSequence bubbles
    if (g.type === "chat-sequence" && g.messages.length > 1) {
      const interval = Math.min(
        1.05,
        Math.max(0.45, (Math.max(1.2, durSec) * 0.58) / g.messages.length)
      );
      g.messages.slice(1).forEach((_, i) => {
        const msgIdx = i + 1;
        events.push({
          id: `sfx-chat-${g.id}-${msgIdx}`,
          timeSec: Number((g.startSec + msgIdx * interval).toFixed(3)),
          type: "soft_pop",
          gainDb: -16,
        });
      });
    }
  }

  return events.sort((a, b) => a.timeSec - b.timeSec);
}

/**
 * Run AI Director Agent (Gemini) to create a complete, tasteful, restrained TimelineEDL.
 */
export async function directTimeline(opts: {
  projectId: string;
  talkingHeadUrl: string;
  durationSec: number;
  transcript: TranscriptResult;
  framing: FramingAnalysis;
  brand: BrandKit;
  brollClips: BRollClipIndex[];
  bgmPath?: string | null;
  styleMode?: "static" | "generative";
  editingStyle?: EditingStyle;
  variationSeed?: number;
  variantSlot?: number;
  clipTitle?: string;
  skipOpeningHook?: boolean;
  outputWidth?: number;
  outputHeight?: number;
}): Promise<TimelineEDL> {
  const cfg = getAppConfig();
  const styleMode = opts.styleMode ?? "static";
  const editingStyle = opts.editingStyle ?? "brand-default";
  const variationSeed =
    styleMode === "generative"
      ? opts.variationSeed && opts.variationSeed > 0
        ? opts.variationSeed
        : Math.floor(1000 + Math.random() * 899999)
      : 0;

  const hookPatterns = [
    "RECIPE A (Bold Title + Process): Start with the mandatory 3s opening title hook (0.1-3.1s), then expand with a structured process-flow diagram and punchy floating-insight.",
    "RECIPE B (Title + Numbers & Proof): Start with the mandatory 3s opening title hook (0.1-3.1s), then launch into an animated-metric or high-contrast comparison-card right after (3.5s+).",
    "RECIPE C (Title + Chapter Flow): Start with the mandatory 3s opening title hook (0.1-3.1s), follow with a crisp chapter-pill ('01'), then contrast via comparison-card and floating-insight.",
    "RECIPE D (Title + Dialogue/Insight): Start with the mandatory 3s opening title hook (0.1-3.1s), follow with a floating-insight thesis card or chat-sequence scenario, then animated-metric.",
    "RECIPE E (Title + Storytelling Crescendo): Start with the mandatory 3s opening title hook (0.1-3.1s), give 3-4s talking-head breathing room, then build with comparison-card + process-flow + strong closing insight.",
  ];
  const pacingMoods = [
    "Snappy editorial rhythm (switch layouts every 4-6s with crisp visual beats).",
    "Analytical breakdown rhythm (hold diagrams 6-8s so viewers digest each point clearly).",
    "Contrast-driven rhythm (pair bold problem/solution or before/after comparisons with clean metric highlights).",
    "Story-first breathing rhythm (give key talking-head moments 6-9s room, punctuated by high-impact cutaway graphics).",
    "Fast-hook, calm-payoff rhythm (punchy opening cuts in first 12s, then composed, authoritative editorial framing).",
  ];
  const recipeIdx =
    opts.variantSlot !== undefined
      ? opts.variantSlot % hookPatterns.length
      : variationSeed % hookPatterns.length;
  const pacingIdx =
    opts.variantSlot !== undefined
      ? opts.variantSlot % pacingMoods.length
      : Math.floor(variationSeed / 7) % pacingMoods.length;

  const generativeBrief = opts.skipOpeningHook
    ? `\nCONTINUATION EXTENSION SEGMENT RULE:
- This short segment will be seamlessly appended/prepended onto an EXISTING finished video.
- DO NOT create an opening title hook or introductory title card!
- Focus on clean continuation captions, natural talking-head framing, and subtle tasteful supporting graphics ONLY if the spoken content clearly introduces a strong new point.`
    : styleMode === "generative"
      ? `\nGenerative Variation Seed #${variationSeed}${opts.variantSlot !== undefined ? ` • Batch Variant Slot #${opts.variantSlot + 1}` : ""} (Editing Style: ${editingStyle}):
- Creative Opening & Structure Direction: ${hookPatterns[recipeIdx]}
- Rhythmic Pacing Flavor: ${pacingMoods[pacingIdx]}
- CRITICAL ANTI-CLONE RULE: Make this video's visual composition, graphic sequence, and opening hook noticeably distinct from other videos in the same batch while staying 100% tasteful and faithful to the "${editingStyle}" style and brand palette.`
      : "";

  const indexedWords = opts.transcript.words
    .map((w, idx) => `[${idx}@${w.startSec.toFixed(2)}s] ${w.text}`)
    .join(" ");

  const brollContext =
    opts.brollClips.length > 0
      ? opts.brollClips
          .map(
            (b) =>
              `- id: "${b.id}" (${b.durationSec}s${
                b.suggestedStartSec != null && b.suggestedEndSec != null
                  ? `, RECOMMENDED WINDOW: ${b.suggestedStartSec.toFixed(1)}s–${b.suggestedEndSec.toFixed(1)}s`
                  : ""
              }${b.suggestedLabel ? `, suggestedLabel: "${b.suggestedLabel}"` : ""}) | summary: ${b.summary} | tags: ${b.tags.join(", ")}`
          )
          .join("\n")
      : "None provided (use talking-head and editorial-split scenes only).";

  const targetGraphicsHint =
    opts.brand.intensity === "minimal"
      ? "1 graphic every 6-9 seconds"
      : opts.brand.intensity === "balanced"
        ? "1 graphic every 4-6 seconds"
        : "1 graphic every 3-4.5 seconds";

  const systemInstruction = `You are a senior editorial motion-design director editing vertical (9:16) talking-head influencer reels.
Your taste is restrained, high-craft, modern editorial — NEVER cluttered, NEVER cartoonish, NEVER flashy AI-slop.

Brand Kit Context:
- Brand: ${opts.brand.name} (${opts.brand.description})
- Style Mode: ${styleMode} | Editing Style: ${editingStyle} | Brand Layout: ${opts.brand.layoutArchitecture}
- Motion Register: ${opts.brand.register}
- Graphic Density: ${opts.brand.intensity} (${targetGraphicsHint})
- Source Video Aspect: ${opts.framing.sourceAspect}${generativeBrief}
${
  opts.brand.layoutArchitecture === "motion-canvas" ||
  editingStyle === "motion-canvas"
    ? `- SPECIAL MOTION-CANVAS STYLE: When using "editorial-split" scenes, this brand renders FULL-SCREEN 9:16 motion-graphic cutaways (3-column vertical boards for process-flow, ascending 1-2-3 podium + tilted card for animated-metric, full-screen messenger app sheets for chat-sequence) with a small circular speaker avatar! Favor faster 3-6s visual beats, use "process-flow" (3 items), "animated-metric", "chat-sequence" (for Q&A/dialogues), and "cta-prompt" at the ending if there is a call-to-action.`
    : ""
}${
  opts.brand.layoutArchitecture === "dome-infographic" ||
  editingStyle === "dome-infographic"
    ? `- SPECIAL DOME-INFOGRAPHIC STYLE: During "editorial-split" scenes, the speaker is framed inside a wide semicircular double-arch DOME at the bottom while the upper half becomes a crisp grid infographic canvas! Favor "process-flow" (renders a Radial Hub-and-Spoke network diagram with 3-4 satellite nodes), "floating-insight" (renders a floating 3D-bezel smartphone app showcase card), and punchy "keyword-callout" hooks over talking-head.`
    : ""
}${
  opts.brand.layoutArchitecture === "data-cards" ||
  editingStyle === "data-cards"
    ? `- SPECIAL DATA-CARDS & VISUAL MATH STYLE: Open the hook with a punchy "keyword-callout" (renders 3 floating rounded-square trigger icon cards across the upper third). During "editorial-split" scenes, use "process-flow" (renders a Segmented Bar-Meter matrix card comparing levels/tiers), "comparison-card" (renders an interactive UI Selection Toggle with a green checkmark on the winning right option), and "animated-metric" (renders a FULL-SCREEN visual math / multiplier breakdown stack!).`
    : ""
}${
  opts.brand.layoutArchitecture === "lime-kinetic" ||
  editingStyle === "lime-kinetic"
    ? `- SPECIAL EMERALD LIME 2.5D STYLE: Fast, rhythmic 2.5D UI storytelling on a dark forest-emerald canvas with electric lime accents. Favor "keyword-callout" (bold white headline + electric lime pill badge + floating orbs), "process-flow" (renders a sleek dark NLE Timeline UI card with sweeping lime playhead), "comparison-card" (side-by-side tall rounded comparison cards with floating white/lime top tabs), "floating-insight" (audience status card with overlapping avatars & checkmark pill), and "animated-metric" (5-star lime rating & progress bar card).`
    : ""
}${
  opts.brand.layoutArchitecture === "saas-studio" ||
  editingStyle === "saas-studio"
    ? `- SPECIAL WHITE SAAS DASHBOARD STYLE: High-contrast switch between dark studio talking-head and a crisp bright-white SaaS web-app canvas (Notion/Linear/Cal.com aesthetic). Favor "process-flow" (renders a 3-4 column pastel-coded SaaS calendar/board grid with active focus sweep), "comparison-card" (blush alert card vs. mint emerald verified card), "animated-metric" (mini-calendar + lavender KPI stat card), and "cta-prompt" (glassmorphic Follow/Action pill with animated cursor click).`
    : ""
}${
  opts.brand.layoutArchitecture === "apple-keynote" ||
  editingStyle === "apple-keynote"
    ? `- SPECIAL APPLE DARK KEYNOTE STYLE: Calm, minimalist iOS/Keynote dark-mode slides with strict 2-color discipline (pure white + electric system blue on near-black radial navy glow). During "editorial-split" scenes the speaker cuts cleanly to a full-screen 3-zone dark slide with 1 focused UI module: "process-flow" (numbered checklist card with blue circular checkmarks), "comparison-card" (paired Do/Don't × vs ✓ card), "chat-sequence" (authentic dark iMessage prompt/response bubbles), and "animated-metric" (3-column A/B/C preview comparison strip). Keep pacing calm (3.5-5s per card) and zero clutter.`
    : ""
}

Rules for Scenes (must continuously cover 0.0s to ${opts.durationSec.toFixed(2)}s):
1. Rotate layouts thoughtfully every 5 to 11 seconds to maintain retention without feeling chaotic.
2. NEVER put an "editorial-split" scene without an active motion graphic covering its entire duration — empty canvas space looks broken. If no graphic is shown during a segment, use "talking-head" full-frame!
3. Use "editorial-split" tightly paired with process-flow, comparison-card, floating-insight, or animated-metric so the graphic fills the upper canvas cleanly.
4. Use "broll-cutaway" ONLY when a B-roll clip matches the spoken topic (put the clip's "id" into "brollPath" and a short 2-3 word "brollLabel").
5. On scene transitions (after 0s), set "sfxOnEnter" to "air_whoosh" or "none" sparingly.

Rules for Graphics (EXACT field schemas for the 8 allowed types — use these exact keys):
0. MANDATORY OPENING TITLE HOOK (0.1s – 3.1s): ALWAYS place a punchy "keyword-callout" as the VERY FIRST graphic at startSec: 0.1, endSec: 3.1 (exact 3.0 seconds!) summarizing this video's compelling title/hook${opts.clipTitle ? ` (Suggested topic/title: "${opts.clipTitle}")` : ""}. Do NOT place any other graphic before 3.45s so the 3-second title hook breathes cleanly on screen!
1. "keyword-callout":
   { "id": "g-1", "type": "keyword-callout", "startSec": 0.2, "endSec": 3.4, "position": "top", "eyebrow": "OPTIONAL TAG", "primaryText": "MAIN WORDS", "serifWord": "optional italic", "accentWord": "OPTIONAL ACCENT", "treatment": "mask-rise", "sfx": "air_whoosh" }
2. "floating-insight":
   { "id": "g-2", "type": "floating-insight", "startSec": 5.0, "endSec": 8.5, "position": "upper-mid", "icon": "Sparkles", "eyebrow": "OPTIONAL", "title": "Short Punchy Title", "subtitle": "Optional concise line", "imagePrompt": "optional only for 1-2 specific analogies", "sfx": "soft_pop" }
3. "process-flow" (2 to 4 steps):
   { "id": "g-3", "type": "process-flow", "startSec": 10.0, "endSec": 14.5, "position": "top", "title": "OPTIONAL", "steps": [{ "label": "Step 1", "icon": "Search" }, { "label": "Step 2", "icon": "Check" }], "sfx": "mech_tick" }
4. "animated-metric":
   { "id": "g-4", "type": "animated-metric", "startSec": 16.0, "endSec": 20.0, "position": "upper-mid", "eyebrow": "OPTIONAL", "prefix": "", "fromValue": 0, "toValue": 5.3, "suffix": " Juta", "decimals": 1, "label": "Short metric description", "sfx": "counter_click" }
5. "comparison-card" (MUST use exact keys "tag" and "value" inside both "left" and "right"):
   { "id": "g-5", "type": "comparison-card", "startSec": 22.0, "endSec": 26.5, "position": "top", "title": "OPTIONAL", "left": { "tag": "UMUM", "value": "Short phrase", "detail": "optional" }, "right": { "tag": "PILIHAN", "value": "Short contrast", "detail": "optional" }, "sfx": "soft_pop" }
6. "chapter-pill":
   { "id": "g-6", "type": "chapter-pill", "startSec": 28.0, "endSec": 31.0, "number": "01", "label": "Chapter Name", "sfx": "chapter_chime" }
7. "chat-sequence" (great for Q&A, customer objections, or short 2-3 bubble dialogue examples):
   { "id": "g-7", "type": "chat-sequence", "startSec": 32.0, "endSec": 37.5, "position": "top", "header": "CONTOH OBROLAN", "messages": [{ "sender": "in", "text": "Berapa harganya?", "time": "10.01" }, { "sender": "out", "text": "Mulai dari paket hemat!", "time": "10.02" }], "statusBadge": "RESPONS CEPAT", "sfx": "soft_pop" }
8. "cta-prompt" (use ONLY at the very end when the speaker asks viewers to comment a keyword or DM):
   { "id": "g-8", "type": "cta-prompt", "startSec": 55.0, "endSec": 59.0, "position": "top", "keyword": "INFO", "actionLabel": "Komen di bawah • Link via DM", "sfx": "soft_pop" }
- NEVER overlap two non-chapter graphics at the same timestamp. Keep copy crisp, punchy, and strictly in the speaker's language.

Rules for Caption Styling ("captionStyles") & Subtitle Proofreading ("wordCorrections"):
- "captionStyles": Only emit entries for words that should be "serif" (emotive/connective emphasis, ~12% of words) or "accent" (1-2 key power words per sentence, ~12% of words). Omit normal words.
- "wordCorrections": Carefully proofread the ASR transcript for Indonesian, English, Arabic, or regional phonetic typos and proper-noun capitalization! For example: "pekintasidin" -> "pecinta sidin", "sekumpul" -> "Sekumpul", "banjar" -> "Banjar", "guru" -> "Guru", "rajab" -> "Rajab". Only include words that actually need spelling/capitalization fixes, preserving exact wordIndex!

Available Lucide icon names:
${AVAILABLE_ICON_NAMES.join(", ")}

Return ONLY valid JSON matching:
{
  "scenes": [{ "id": "scene-1", "startSec": 0, "endSec": 7.5, "layout": "editorial-split" | "talking-head" | "broll-cutaway", "zoom": { "from": 1.0, "to": 1.05 }, "brollPath": "broll_1", "brollLabel": "...", "sfxOnEnter": "none" | "air_whoosh" }],
  "graphics": [ ...GraphicOverlay objects matching the 6 exact schemas above... ],
  "captionStyles": [{ "wordIndex": 3, "style": "serif" | "accent" }],
  "wordCorrections": [{ "wordIndex": 42, "text": "pecinta sidin," }]
}`;

  const prompt = `Direct this ${opts.durationSec.toFixed(2)}-second talking-head video.

Available B-Roll Clips:
${brollContext}

Indexed Word Transcript:
${indexedWords}

Return the structured JSON director plan now.`;

  const plan = await generateStructuredJson({
    model: cfg.geminiDirectorModel,
    systemInstruction,
    prompt,
    parse: (val) => DirectorPlanSchema.parse(sanitizeDirectorRaw(val)),
  });

  const brollMap = new Map(opts.brollClips.map((b) => [b.id, b]));
  const rawScenes = normalizeScenes(plan.scenes, opts.durationSec, brollMap);
  const rawGraphics = enforceGraphicRestraint(
    plan.graphics,
    opts.durationSec,
    opts.brand.intensity
  );
  // Guarantee EVERY video opens with a crisp 3.0-second title hook (0.1s – 3.1s),
  // EXCEPT continuation extension deltas seamlessly stitched onto an already-finished video!
  const graphics = opts.skipOpeningHook
    ? rawGraphics
    : ensureOpeningTitleHook(
        rawGraphics,
        opts.durationSec,
        opts.clipTitle,
        opts.transcript.fullText
      );
  // Guarantee zero empty editorial-split canvas voids!
  let scenes = alignSplitScenesToGraphics(rawScenes, graphics, opts.durationSec);

  // Guarantee AI Auto B-Roll clips with planned windows are actually placed cleanly on the timeline
  const autoBrollClips = opts.brollClips.filter(
    (b) =>
      b.suggestedStartSec != null &&
      b.suggestedEndSec != null &&
      b.suggestedEndSec > b.suggestedStartSec + 1.5
  );
  if (autoBrollClips.length > 0) {
    const usedPaths = new Set(
      scenes
        .filter((sc) => sc.layout === "broll-cutaway" && sc.brollPath)
        .map((sc) => path.resolve(sc.brollPath!))
    );
    for (const clip of autoBrollClips) {
      if (usedPaths.has(path.resolve(clip.filePath))) continue;
      const bStart = Math.max(3.5, clip.suggestedStartSec!);
      const bEnd = Math.min(opts.durationSec - 1.5, clip.suggestedEndSec!);
      if (bEnd - bStart < 2.0) continue;

      // Splice this B-roll window cleanly into existing scenes
      const nextScenes: SceneSegment[] = [];
      let inserted = false;
      for (const sc of scenes) {
        if (sc.endSec <= bStart + 0.05 || sc.startSec >= bEnd - 0.05) {
          nextScenes.push(sc);
          continue;
        }
        if (sc.startSec < bStart - 0.1) {
          nextScenes.push({ ...sc, endSec: Number(bStart.toFixed(2)) });
        }
        if (!inserted) {
          nextScenes.push({
            id: `scene-broll-${clip.id}`,
            startSec: Number(bStart.toFixed(2)),
            endSec: Number(bEnd.toFixed(2)),
            layout: "broll-cutaway",
            zoom: { from: 1.0, to: 1.04 },
            brollPath: clip.filePath,
            brollLabel: clip.suggestedLabel || clip.summary.slice(0, 24).toUpperCase(),
            sfxOnEnter: "air_whoosh",
          });
          inserted = true;
        }
        if (sc.endSec > bEnd + 0.1) {
          nextScenes.push({
            ...sc,
            id: `${sc.id}-post`,
            startSec: Number(bEnd.toFixed(2)),
          });
        }
      }
      if (inserted) {
        scenes = nextScenes.map((sc, idx) => ({ ...sc, id: `scene-${idx + 1}` }));
        usedPaths.add(path.resolve(clip.filePath));
      }
    }
    // Remove non-chapter graphics that overlap directly inside a broll-cutaway window so B-roll shines cleanly
    const brollWindows = scenes.filter((sc) => sc.layout === "broll-cutaway");
    for (let i = graphics.length - 1; i >= 0; i--) {
      const g = graphics[i];
      if (g.startSec < 3.2 || g.type === "chapter-pill") continue;
      const hitsBroll = brollWindows.some(
        (bw) => g.startSec < bw.endSec - 0.2 && g.endSec > bw.startSec + 0.2
      );
      if (hitsBroll) {
        graphics.splice(i, 1);
      }
    }
  }

  // Apply AI spelling/capitalization proofread corrections while keeping exact word timestamps
  const correctionMap = new Map(
    plan.wordCorrections.map((c) => [c.wordIndex, c.text])
  );
  const proofreadWords = opts.transcript.words.map((w, idx) => ({
    ...w,
    text: correctionMap.get(idx) ?? w.text,
  }));

  const styleMap = new Map<number, "normal" | "serif" | "accent">();
  for (const cs of plan.captionStyles) {
    styleMap.set(cs.wordIndex, cs.style);
  }
  const captions = buildCaptionChunks(proofreadWords, styleMap);
  const sfxEvents = buildSfxEventsFromTimeline(scenes, graphics);

  return {
    version: "1.0",
    projectId: opts.projectId,
    brandId: opts.brand.id,
    styleMode,
    editingStyle,
    variationSeed,
    ...(opts.variantSlot !== undefined ? { variantSlot: opts.variantSlot } : {}),
    fps: 30,
    width: opts.outputWidth ?? 1080,
    height: opts.outputHeight ?? 1920,
    durationSec: Number(opts.durationSec.toFixed(3)),
    source: {
      talkingHeadUrl: opts.talkingHeadUrl,
      sourceAspect: opts.framing.sourceAspect,
      faceCenterX: opts.framing.faceCenterX,
      faceCenterY: opts.framing.faceCenterY,
      bgmPath: opts.bgmPath ?? undefined,
    },
    scenes,
    cameraShots: [],
    captions,
    graphics,
    sfxEvents,
  };
}
