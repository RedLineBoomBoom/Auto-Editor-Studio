import { z } from "zod";

export const SfxTypeSchema = z.enum([
  "none",
  "soft_pop",
  "mech_tick",
  "air_whoosh",
  "counter_click",
  "subtle_riser",
  "chapter_chime",
]);

export type SfxType = z.infer<typeof SfxTypeSchema>;

export const CaptionWordSchema = z.object({
  text: z.string(),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  style: z.enum(["normal", "serif", "accent"]).default("normal"),
});

export const CaptionChunkSchema = z.object({
  id: z.string(),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  words: z.array(CaptionWordSchema).min(1),
});

export const SpeakerFocusSchema = z.object({
  focusX: z.number().min(0.05).max(0.95),
  focusY: z.number().min(0.05).max(0.85),
});

export type SpeakerFocus = z.infer<typeof SpeakerFocusSchema>;

export const CameraShotSchema = z.object({
  id: z.string(),
  startSec: z.number().nonnegative(),
  endSec: z.number().positive(),
  focusX: z.number().min(0.05).max(0.95),
  focusY: z.number().min(0.05).max(0.85),
  /** Index inside speakers[] identifying who is actively speaking during this shot */
  activeSpeakerIndex: z.number().int().min(0).max(2).optional(),
  /** When >= 2 speakers share a 16:9 shot, VideoStage auto-splits into N clean stacked panels! */
  speakers: z.array(SpeakerFocusSchema).optional(),
});

export type CameraShot = z.infer<typeof CameraShotSchema>;

export const SceneSegmentSchema = z.object({
  id: z.string(),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  layout: z.enum(["talking-head", "editorial-split", "broll-cutaway"]),
  focusX: z.number().min(0.08).max(0.92).optional(),
  focusY: z.number().min(0.08).max(0.85).optional(),
  zoom: z
    .object({
      from: z.number().min(1.0).max(1.25),
      to: z.number().min(1.0).max(1.25),
    })
    .optional(),
  brollPath: z.string().optional(),
  brollLabel: z.string().optional(),
  sfxOnEnter: SfxTypeSchema.default("none"),
});

export const FloatingInsightGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("floating-insight"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid", "lower-mid"]).default("upper-mid"),
  icon: z.string().default("Sparkles"),
  imagePrompt: z.string().optional(),
  imagePath: z.string().optional(),
  eyebrow: z.string().optional(),
  title: z.string(),
  subtitle: z.string().optional(),
  sfx: SfxTypeSchema.default("soft_pop"),
});

export const ProcessFlowGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("process-flow"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid"]).default("top"),
  title: z.string().optional(),
  steps: z
    .array(
      z.object({
        label: z.string(),
        icon: z.string().optional(),
        revealOffsetSec: z.number().nonnegative().optional(),
      })
    )
    .min(2)
    .max(4),
  sfx: SfxTypeSchema.default("mech_tick"),
});

export const AnimatedMetricGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("animated-metric"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid"]).default("upper-mid"),
  eyebrow: z.string().optional(),
  prefix: z.string().default(""),
  fromValue: z.number(),
  toValue: z.number(),
  suffix: z.string().default(""),
  decimals: z.number().int().min(0).max(2).default(0),
  label: z.string(),
  sfx: SfxTypeSchema.default("counter_click"),
});

export const ComparisonCardGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("comparison-card"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid"]).default("top"),
  title: z.string().optional(),
  left: z.object({
    tag: z.string(),
    value: z.string(),
    detail: z.string().optional(),
  }),
  right: z.object({
    tag: z.string(),
    value: z.string(),
    detail: z.string().optional(),
  }),
  sfx: SfxTypeSchema.default("soft_pop"),
});

export const KeywordCalloutGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("keyword-callout"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid"]).default("top"),
  eyebrow: z.string().optional(),
  primaryText: z.string(),
  serifWord: z.string().optional(),
  accentWord: z.string().optional(),
  treatment: z.enum(["cut", "mask-rise", "track-in"]).default("mask-rise"),
  sfx: SfxTypeSchema.default("air_whoosh"),
});

export const ChapterPillGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("chapter-pill"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  number: z.string(),
  label: z.string(),
  sfx: SfxTypeSchema.default("chapter_chime"),
});

export const ChatSequenceGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("chat-sequence"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid"]).default("top"),
  header: z.string().optional(),
  messages: z
    .array(
      z.object({
        sender: z.enum(["in", "out"]).default("in"),
        text: z.string(),
        time: z.string().optional(),
      })
    )
    .min(1)
    .max(3),
  statusBadge: z.string().optional(),
  sfx: SfxTypeSchema.default("soft_pop"),
});

export const CtaPromptGraphicSchema = z.object({
  id: z.string(),
  type: z.literal("cta-prompt"),
  startSec: z.number().nonnegative(),
  endSec: z.number().nonnegative(),
  position: z.enum(["top", "upper-mid"]).default("top"),
  keyword: z.string(),
  actionLabel: z.string().default("Komen di bawah"),
  sfx: SfxTypeSchema.default("soft_pop"),
});

export const GraphicOverlaySchema = z.discriminatedUnion("type", [
  FloatingInsightGraphicSchema,
  ProcessFlowGraphicSchema,
  AnimatedMetricGraphicSchema,
  ComparisonCardGraphicSchema,
  KeywordCalloutGraphicSchema,
  ChapterPillGraphicSchema,
  ChatSequenceGraphicSchema,
  CtaPromptGraphicSchema,
]);

export const SfxEventSchema = z.object({
  id: z.string(),
  timeSec: z.number().nonnegative(),
  type: SfxTypeSchema,
  gainDb: z.number().optional(),
});

export const QaIssueSchema = z.object({
  timeSec: z.number(),
  severity: z.enum(["pass", "minor", "critical"]),
  summary: z.string(),
  fixApplied: z.string().optional(),
});

export const OutputAspectRatioSchema = z.enum([
  "9:16",
  "4:5",
  "1:1",
  "16:9",
]);
export type OutputAspectRatio = z.infer<typeof OutputAspectRatioSchema>;

export const ASPECT_RATIO_DIMENSIONS: Record<
  OutputAspectRatio,
  { width: number; height: number }
> = {
  "9:16": { width: 1080, height: 1920 },
  "4:5": { width: 1080, height: 1350 },
  "1:1": { width: 1080, height: 1080 },
  "16:9": { width: 1920, height: 1080 },
};

export const FramingModeSchema = z.enum([
  "auto",
  "auto-active-speaker",
  "auto-stack-2",
  "full-1-person",
  "gaming-full-pip",
  "gaming-split",
  "podcast-2-split",
  "full-no-crop",
]);
export type FramingMode = z.infer<typeof FramingModeSchema>;

export const FacecamBoxSchema = z.object({
  x: z.number().min(0).max(0.95),
  y: z.number().min(0).max(0.95),
  w: z.number().min(0.08).max(0.75),
  h: z.number().min(0.08).max(0.75),
  corner: z
    .enum(["top-left", "top-right", "bottom-left", "bottom-right"])
    .default("top-right"),
});
export type FacecamBox = z.infer<typeof FacecamBoxSchema>;

export const StyleModeSchema = z.enum(["static", "generative"]);
export type StyleMode = z.infer<typeof StyleModeSchema>;

export const BatchDiversityModeSchema = z.enum([
  "composition-variants",
  "rotate-styles",
  "rotate-brands",
]);
export type BatchDiversityMode = z.infer<typeof BatchDiversityModeSchema>;

export const EditingStyleSchema = z.enum([
  "brand-default",
  "editorial-split",
  "motion-canvas",
  "dark-spotlight",
  "paper-collage",
  "sketch-board",
  "dome-infographic",
  "data-cards",
  "lime-kinetic",
  "saas-studio",
  "apple-keynote",
  "amber-noir",
  "quiet-luxury",
  "kinetic-lime",
  "royal-cobalt",
  "auto-mix",
]);
export type EditingStyle = z.infer<typeof EditingStyleSchema>;

export const WatermarkConfigSchema = z.object({
  text: z.string().optional(),
  imagePath: z.string().optional(),
  position: z
    .enum(["top-left", "top-right", "bottom-left", "bottom-right"])
    .default("top-left"),
  xPct: z.number().min(0).max(100).optional(),
  yPct: z.number().min(0).max(100).optional(),
  opacity: z.number().min(0.1).max(1).default(0.88),
  sizePx: z.number().min(32).max(280).default(110),
});

export type WatermarkConfig = z.infer<typeof WatermarkConfigSchema>;

export const TimelineEDLSchema = z.object({
  version: z.literal("1.0").default("1.0"),
  projectId: z.string(),
  title: z.string().optional(),
  outputFileName: z.string().optional(),
  brandId: z.string(),
  styleMode: StyleModeSchema.default("static"),
  editingStyle: EditingStyleSchema.default("brand-default"),
  framingMode: FramingModeSchema.optional(),
  variationSeed: z.number().int().nonnegative().default(0),
  variantSlot: z.number().int().nonnegative().optional(),
  fps: z.number().int().positive().default(30),
  width: z.number().int().positive().default(1080),
  height: z.number().int().positive().default(1920),
  durationSec: z.number().positive(),
  source: z.object({
    talkingHeadUrl: z.string(),
    subjectForegroundUrl: z.string().optional(),
    sourceAspect: z.enum(["9:16", "16:9", "other"]).default("9:16"),
    faceCenterX: z.number().min(0).max(1).default(0.5),
    faceCenterY: z.number().min(0).max(1).default(0.38),
    hasGamingFacecam: z.boolean().optional(),
    facecamBox: FacecamBoxSchema.optional(),
    audioMasterUrl: z.string().optional(),
    bgmPath: z.string().optional(),
  }),
  sourceWindow: z
    .object({
      startSec: z.number().nonnegative(),
      endSec: z.number().positive(),
      masterDurationSec: z.number().positive(),
      masterVideoPath: z.string().optional(),
    })
    .optional(),
  scenes: z.array(SceneSegmentSchema).min(1),
  cameraShots: z.array(CameraShotSchema).default([]),
  captions: z.array(CaptionChunkSchema).default([]),
  captionOffsetX: z.number().min(-420).max(420).optional(),
  captionOffsetY: z.number().min(-900).max(500).optional(),
  graphics: z.array(GraphicOverlaySchema).default([]),
  sfxEvents: z.array(SfxEventSchema).default([]),
  watermark: WatermarkConfigSchema.optional(),
  qaReport: z.array(QaIssueSchema).optional(),
});

export type TimelineEDL = z.infer<typeof TimelineEDLSchema>;
export type SceneSegment = z.infer<typeof SceneSegmentSchema>;
export type GraphicOverlay = z.infer<typeof GraphicOverlaySchema>;
export type CaptionChunk = z.infer<typeof CaptionChunkSchema>;
export type SfxEvent = z.infer<typeof SfxEventSchema>;
