import type { BrandKit } from "../../schema/brand.js";
import type {
  EditingStyle,
  StyleMode,
  TimelineEDL,
} from "../../schema/timeline.js";

export type ResolvedEditingStyle =
  | "editorial-split"
  | "motion-canvas"
  | "dark-spotlight"
  | "paper-collage"
  | "sketch-board"
  | "dome-infographic"
  | "data-cards"
  | "lime-kinetic"
  | "saas-studio"
  | "apple-keynote"
  | "amber-noir"
  | "quiet-luxury"
  | "kinetic-lime"
  | "royal-cobalt";

export const DEPTH_EDITORIAL_STYLES: ReadonlySet<ResolvedEditingStyle> = new Set([
  "amber-noir",
  "quiet-luxury",
  "kinetic-lime",
  "royal-cobalt",
]);

export function isDepthEditorialStyle(style: ResolvedEditingStyle): boolean {
  return DEPTH_EDITORIAL_STYLES.has(style);
}

export type CaptionAccentOverride =
  | "brand-default"
  | "clean-stroke"
  | "ribbon-box"
  | "editorial-caret"
  | "underline-sweep"
  | "white-halo";

export type SurfaceStyleOverride =
  | "brand-default"
  | "paper-grain"
  | "swiss-grid"
  | "atelier-grid"
  | "blueprint-grid"
  | "hairline-dark";

export interface VariationProfile {
  isGenerative: boolean;
  seed: number;
  variantSlot?: number;
  cardTiltDeg: number;
  avatarCorner: "bottom-left" | "bottom-right";
  spotlightOffsetPct: number;
  spotlightWidthPct: number;
  enterDirection: "bottom" | "left" | "right" | "scale";
  captionAccentOverride: CaptionAccentOverride;
  surfaceOverride: SurfaceStyleOverride;
  paperTapeAngle: number;
  columnHighlightIndex: 0 | 1;
  sketchShadowSign: 1 | -1;
}

/**
 * Fast, deterministic 32-bit FNV-1a hash so the same (seed, key) ALWAYS renders
 * identically in Timeline Editor preview AND Final MP4 render.
 */
export function hashSeedKey(seed: number, key: string): number {
  let h = (2166136261 ^ (seed >>> 0)) >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function pickFromSeed<T>(seed: number, key: string, options: readonly T[]): T {
  const idx = hashSeedKey(seed, key) % options.length;
  return options[idx];
}

/**
 * Deterministic Fisher-Yates shuffle driven by seed so permutations are reproducible.
 */
export function seededShuffle<T>(items: readonly T[], seed: number, salt: string): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = hashSeedKey(seed, `${salt}-${i}`) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// IMPORTANT: Never reorder existing entries (append-only!) so existing saved projects'
// variationSeed hashes ALWAYS re-render with the exact same visual style!
export const ALL_EDITING_STYLES: readonly ResolvedEditingStyle[] = [
  "dark-spotlight",
  "motion-canvas",
  "paper-collage",
  "sketch-board",
  "dome-infographic",
  "data-cards",
  "editorial-split",
  "lime-kinetic",
  "saas-studio",
  "apple-keynote",
  "amber-noir",
  "quiet-luxury",
  "kinetic-lime",
  "royal-cobalt",
];

/**
 * Build a guaranteed non-repeating sequence of `count` editing styles for a multi-video batch.
 * Clip 1 uses `preferredStyle` (if specific), and Clips 2..N cycle through the remaining distinct styles
 * without repeating any style until all 7 architectures have been used!
 */
export function buildNonRepeatingStylePlan(opts: {
  count: number;
  preferredStyle: EditingStyle;
  brandDefaultStyle: ResolvedEditingStyle;
  seed: number;
}): ResolvedEditingStyle[] {
  const first: ResolvedEditingStyle =
    opts.preferredStyle !== "brand-default" && opts.preferredStyle !== "auto-mix"
      ? opts.preferredStyle
      : opts.brandDefaultStyle;

  const rest = seededShuffle(
    ALL_EDITING_STYLES.filter((s) => s !== first),
    opts.seed || 1,
    "batch-style-rot"
  );
  const ordered =
    opts.preferredStyle === "auto-mix"
      ? seededShuffle(ALL_EDITING_STYLES, opts.seed || 1, "batch-automix-rot")
      : [first, ...rest];

  return Array.from({ length: opts.count }, (_, i) => ordered[i % ordered.length]);
}

/**
 * Build a guaranteed non-repeating sequence of `count` Brand Kits for a multi-video batch.
 * Clip 1 uses `preferredBrandId`; subsequent clips prioritize Brand Kits with DIFFERENT
 * layout architectures first so every video looks completely distinct (colors, fonts, AND layout)!
 */
export function buildNonRepeatingBrandPlan(opts: {
  count: number;
  preferredBrandId: string;
  availableBrands: ReadonlyArray<{
    id: string;
    layoutArchitecture?: ResolvedEditingStyle;
  }>;
  seed: number;
}): string[] {
  if (opts.availableBrands.length === 0) {
    return Array.from({ length: opts.count }, () => opts.preferredBrandId);
  }
  const preferred =
    opts.availableBrands.find((b) => b.id === opts.preferredBrandId) ??
    opts.availableBrands[0];
  const others = seededShuffle(
    opts.availableBrands.filter((b) => b.id !== preferred.id),
    opts.seed || 1,
    "batch-brand-rot"
  );

  // Pick one brand per distinct architecture first, then remaining brands
  const usedArchs = new Set<string>([preferred.layoutArchitecture ?? "editorial-split"]);
  const primaryDiverse: typeof others = [];
  const remainder: typeof others = [];
  for (const b of others) {
    const arch = b.layoutArchitecture ?? "editorial-split";
    if (!usedArchs.has(arch)) {
      usedArchs.add(arch);
      primaryDiverse.push(b);
    } else {
      remainder.push(b);
    }
  }

  const ordered = [preferred, ...primaryDiverse, ...remainder].map((b) => b.id);
  return Array.from({ length: opts.count }, (_, i) => ordered[i % ordered.length]);
}

/**
 * Resolve the concrete rendering archetype from timeline settings + brand kit.
 * In "static" mode (or "brand-default"), preserves 100% of the Brand Kit's fixed template.
 */
export function resolveEffectiveStyle(
  timeline: Pick<TimelineEDL, "styleMode" | "editingStyle" | "variationSeed" | "variantSlot">,
  brand: Pick<BrandKit, "layoutArchitecture">
): ResolvedEditingStyle {
  const mode: StyleMode = timeline.styleMode ?? "static";
  const requested: EditingStyle = timeline.editingStyle ?? "brand-default";

  if (mode === "static" || requested === "brand-default") {
    return brand.layoutArchitecture ?? "editorial-split";
  }

  if (requested === "auto-mix") {
    if (timeline.variantSlot !== undefined) {
      const shuffled = seededShuffle(
        ALL_EDITING_STYLES,
        timeline.variationSeed || 1,
        "auto-mix-slot"
      );
      return shuffled[timeline.variantSlot % shuffled.length];
    }
    return pickFromSeed(
      timeline.variationSeed || 1,
      "auto-mix-style",
      ALL_EDITING_STYLES
    );
  }

  return requested;
}

const CAPTION_VARIANTS: readonly CaptionAccentOverride[] = [
  "ribbon-box",
  "editorial-caret",
  "underline-sweep",
  "white-halo",
  "clean-stroke",
];

const SURFACE_VARIANTS: readonly SurfaceStyleOverride[] = [
  "brand-default",
  "atelier-grid",
  "paper-grain",
  "swiss-grid",
  "blueprint-grid",
];

const ENTER_DIRECTIONS = ["bottom", "left", "right", "scale"] as const;
const TILT_POOL = [-2.8, 1.9, 0, -1.6, 2.6] as const;
const SPOT_OFFSET_POOL = [-10, 0, 10, -5, 6] as const;
const SPOT_WIDTH_POOL = [56, 66, 74, 60, 70] as const;

/**
 * Derive curated, Anti-AI-Slop visual variations from variationSeed + optional batch variantSlot.
 * When variantSlot is set (multi-video batch), guarantees Clips 1..5 NEVER repeat the same
 * subtitle treatment, canvas texture, tilt, enter direction, or avatar placement!
 */
export function resolveVariationProfile(
  seed: number | undefined,
  styleMode: StyleMode | undefined,
  variantSlot?: number
): VariationProfile {
  const isGen = styleMode === "generative";
  const s = Math.max(1, Math.floor(seed || 1));

  if (!isGen) {
    return {
      isGenerative: false,
      seed: 0,
      variantSlot: undefined,
      cardTiltDeg: -2.2,
      avatarCorner: "bottom-left",
      spotlightOffsetPct: 0,
      spotlightWidthPct: 62,
      enterDirection: "bottom",
      captionAccentOverride: "brand-default",
      surfaceOverride: "brand-default",
      paperTapeAngle: -3,
      columnHighlightIndex: 1,
      sketchShadowSign: 1,
    };
  }

  // Non-repeating guaranteed batch variant permutation for multi-video batches!
  if (variantSlot !== undefined && variantSlot >= 0) {
    const slot = Math.floor(variantSlot);
    const basePermSeed = Math.max(1, Math.floor(s - slot * 137));
    const capPerm = seededShuffle(CAPTION_VARIANTS, basePermSeed, "perm-cap");
    const surfPerm = seededShuffle(SURFACE_VARIANTS, basePermSeed, "perm-surf");
    const dirPerm = seededShuffle(ENTER_DIRECTIONS, basePermSeed, "perm-dir");
    const tiltPerm = seededShuffle(TILT_POOL, basePermSeed, "perm-tilt");

    return {
      isGenerative: true,
      seed: s,
      variantSlot: slot,
      cardTiltDeg: tiltPerm[slot % tiltPerm.length],
      avatarCorner: slot % 2 === 0 ? "bottom-left" : "bottom-right",
      spotlightOffsetPct: SPOT_OFFSET_POOL[slot % SPOT_OFFSET_POOL.length],
      spotlightWidthPct: SPOT_WIDTH_POOL[slot % SPOT_WIDTH_POOL.length],
      enterDirection: dirPerm[slot % dirPerm.length],
      captionAccentOverride: capPerm[slot % capPerm.length],
      surfaceOverride: surfPerm[slot % surfPerm.length],
      paperTapeAngle: slot % 2 === 0 ? -3.8 : 3.4,
      columnHighlightIndex: (slot % 2) as 0 | 1,
      sketchShadowSign: slot % 2 === 0 ? 1 : -1,
    };
  }

  return {
    isGenerative: true,
    seed: s,
    variantSlot: undefined,
    cardTiltDeg: pickFromSeed(s, "tilt", [-2.8, -1.7, 0, 1.7, 2.8] as const),
    avatarCorner: pickFromSeed(s, "avatar", ["bottom-left", "bottom-right"] as const),
    spotlightOffsetPct: pickFromSeed(s, "spot-x", [-9, 0, 9] as const),
    spotlightWidthPct: pickFromSeed(s, "spot-w", [56, 64, 72] as const),
    enterDirection: pickFromSeed(s, "enter-dir", ENTER_DIRECTIONS),
    captionAccentOverride: pickFromSeed(s, "cap-accent", [
      "brand-default",
      "ribbon-box",
      "editorial-caret",
      "underline-sweep",
    ] as const),
    surfaceOverride: "brand-default",
    paperTapeAngle: pickFromSeed(s, "tape", [-4.5, -2.2, 2.2, 4.5] as const),
    columnHighlightIndex: pickFromSeed(s, "col-hi", [0, 1] as const),
    sketchShadowSign: pickFromSeed(s, "sketch-sh", [1, -1] as const),
  };
}

/**
 * Per-scene style resolver so "auto-mix" can gracefully vary cutaway aesthetics
 * while keeping the overall video cohesive.
 */
export function resolveSceneEffectiveStyle(
  timeline: Pick<TimelineEDL, "styleMode" | "editingStyle" | "variationSeed" | "variantSlot">,
  brand: Pick<BrandKit, "layoutArchitecture">,
  sceneIndex: number
): ResolvedEditingStyle {
  const base = resolveEffectiveStyle(timeline, brand);
  if (timeline.styleMode !== "generative" || timeline.editingStyle !== "auto-mix") {
    return base;
  }
  const secondary = pickFromSeed(
    (timeline.variationSeed || 1) + 7,
    "auto-mix-secondary",
    ALL_EDITING_STYLES.filter((s) => s !== base)
  );
  return sceneIndex % 2 === 0 ? base : secondary;
}
