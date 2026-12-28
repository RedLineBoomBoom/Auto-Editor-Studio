import { z } from "zod";

export const MotionRegisterSchema = z.enum([
  "editorial",
  "premium",
  "technical",
  "calm",
]);

export const MotionIntensitySchema = z.enum([
  "minimal",
  "balanced",
  "dynamic",
]);

export const SurfaceStyleSchema = z.enum([
  "paper-grain",
  "hairline-dark",
  "swiss-grid",
  "soft-card",
  "blueprint-grid",
  "atelier-grid",
]);

export const CaptionTreatmentSchema = z.enum([
  "clean-stroke",
  "ribbon-box",
  "editorial-caret",
]);

export const LayoutArchitectureSchema = z.enum([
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
]);

export const DisplayFontSchema = z.enum([
  "Plus Jakarta Sans",
  "Space Grotesk",
  "Inter",
  "DM Sans",
]);

export const SerifFontSchema = z.enum([
  "Instrument Serif",
  "Playfair Display",
  "Newsreader",
  "Lora",
]);

export const BgmMoodSchema = z.enum([
  "calm",
  "corporate",
  "warm",
  "minimal",
]);

export const BrandKitSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  creatorHandle: z.string().default(""),
  seriesBadge: z.string().default(""),
  description: z.string().default(""),
  register: MotionRegisterSchema.default("editorial"),
  intensity: MotionIntensitySchema.default("balanced"),
  layoutArchitecture: LayoutArchitectureSchema.default("editorial-split"),
  surfaceStyle: SurfaceStyleSchema.default("paper-grain"),
  colors: z.object({
    canvasBg: z.string(),
    canvasPattern: z.string(),
    surface: z.string(),
    surfaceBorder: z.string(),
    textPrimary: z.string(),
    textMuted: z.string(),
    accent: z.string(),
    accentSoft: z.string(),
    accentText: z.string(),
    captionText: z.string(),
    captionHighlight: z.string(),
    captionStroke: z.string(),
  }),
  typography: z.object({
    displayFont: DisplayFontSchema,
    serifFont: SerifFontSchema,
    captionScale: z.number().min(0.8).max(1.3).default(1.0),
    captionTreatment: CaptionTreatmentSchema.default("clean-stroke"),
  }),
  frameStyle: z.object({
    cornerRadius: z.number().min(0).max(40).default(16),
    talkingHeadShadow: z.boolean().default(true),
    splitRatioTop: z.number().min(0.35).max(0.58).default(0.46),
  }),
  audio: z.object({
    bgmMood: BgmMoodSchema.default("warm"),
    bgmDuckDb: z.number().min(-32).max(-12).default(-20),
    sfxGainDb: z.number().min(-24).max(0).default(-9),
    silenceThresholdMs: z.number().min(200).max(1000).default(420),
    silenceDb: z.number().min(-55).max(-20).default(-36),
  }),
  glossary: z.array(z.string()).default([]),
});

export type BrandKit = z.infer<typeof BrandKitSchema>;
export type MotionRegister = z.infer<typeof MotionRegisterSchema>;
export type MotionIntensity = z.infer<typeof MotionIntensitySchema>;
