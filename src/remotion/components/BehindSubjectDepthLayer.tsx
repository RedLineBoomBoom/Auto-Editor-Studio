import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type {
  CaptionChunk,
  GraphicOverlay,
  SceneSegment,
} from "../../schema/timeline.js";
import { resolveExtendedDepthFonts } from "../theme/fonts.js";
import { CURVES } from "../theme/motion.js";
import {
  hashSeedKey,
  type ResolvedEditingStyle,
  type VariationProfile,
} from "../theme/variation.js";

interface ExtractedBeatText {
  id: string;
  lead: string; // Small italic/script/sans connector above or overlapping
  hero: string; // Big display / Didone serif hero word(s)
  tail: string; // Optional short trailing connector
  isCutaway: boolean;
  startSec: number;
  endSec: number;
  ordinal: number;
}

function extractBeatText(
  graphics: GraphicOverlay[],
  captions: CaptionChunk[],
  nowSec: number
): ExtractedBeatText | null {
  const nonChapter = graphics.filter((g) => g.type !== "chapter-pill");
  const idx = nonChapter.findIndex(
    (g) => nowSec >= g.startSec && nowSec <= g.endSec
  );
  if (idx >= 0) {
    const g = nonChapter[idx];
    switch (g.type) {
      case "keyword-callout": {
        const words = g.primaryText.trim().split(/\s+/).filter(Boolean);
        const lead = g.eyebrow?.trim() || g.serifWord?.trim() || (words.length > 2 ? words.slice(0, 2).join(" ") : "");
        const hero = g.accentWord?.trim() || (words.length > 2 ? words.slice(2).join(" ") : g.primaryText.trim());
        return {
          id: g.id,
          lead,
          hero: hero || g.primaryText.trim(),
          tail: "",
          isCutaway: false,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      }
      case "floating-insight":
        return {
          id: g.id,
          lead: g.eyebrow?.trim() || "INSIGHT",
          hero: g.title.trim(),
          tail: g.subtitle?.trim() || "",
          isCutaway: idx % 3 === 2,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      case "animated-metric":
        return {
          id: g.id,
          lead: g.eyebrow?.trim() || g.label.trim(),
          hero: `${g.prefix}${g.toValue}${g.suffix}`.trim(),
          tail: g.label.trim(),
          isCutaway: true,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      case "comparison-card":
        return {
          id: g.id,
          lead: g.title?.trim() || g.left.tag,
          hero: g.right.value || g.left.value,
          tail: g.right.tag,
          isCutaway: true,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      case "process-flow":
        return {
          id: g.id,
          lead: g.title?.trim() || "LANGKAH",
          hero: g.steps[0]?.label ?? "PROSES",
          tail: g.steps[1]?.label ?? "",
          isCutaway: idx % 2 === 1,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      case "cta-prompt":
        return {
          id: g.id,
          lead: g.actionLabel,
          hero: g.keyword,
          tail: "",
          isCutaway: true,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      case "chat-sequence":
        return {
          id: g.id,
          lead: g.header ?? "DIALOG",
          hero: g.messages[0]?.text ?? "",
          tail: g.messages[1]?.text ?? "",
          isCutaway: false,
          startSec: g.startSec,
          endSec: g.endSec,
          ordinal: idx,
        };
      default:
        break;
    }
  }

  // Fallback during monologue beats: lift the strongest accent/longest word from active caption chunk
  const capIdx = captions.findIndex(
    (c) => nowSec >= c.startSec && nowSec <= c.endSec
  );
  if (capIdx >= 0) {
    const cap = captions[capIdx];
    const accentWord =
      cap.words.find((w) => w.style === "accent") ??
      cap.words.reduce(
        (best, w) => (w.text.length > best.text.length ? w : best),
        cap.words[0]
      );
    const otherWords = cap.words
      .filter((w) => w !== accentWord)
      .map((w) => w.text)
      .join(" ");
    if (accentWord && accentWord.text.trim().length >= 3) {
      return {
        id: cap.id,
        lead: otherWords.slice(0, 26),
        hero: accentWord.text.replace(/[.,!?]+$/, ""),
        tail: "",
        isCutaway: false,
        startSec: cap.startSec,
        endSec: cap.endSec,
        ordinal: capIdx,
      };
    }
  }

  return null;
}

/** 4-point golden sparkle SVG period accent (Quiet-Luxury Plum & Royal Cobalt Cream) */
const GoldSparklePeriod: React.FC<{ size?: number; color?: string }> = ({
  size = 24,
  color = "#D4A843",
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    style={{
      display: "inline-block",
      marginLeft: 4,
      verticalAlign: "baseline",
      filter: `drop-shadow(0 0 8px ${color}aa)`,
    }}
  >
    <path
      d="M12 1 C12.8 8.2 15.8 11.2 23 12 C15.8 12.8 12.8 15.8 12 23 C11.2 15.8 8.2 12.8 1 12 C8.2 11.2 11.2 8.2 12 1 Z"
      fill={color}
    />
  </svg>
);

/**
 * LAYER 2 (BEHIND THE PERSON CUTOUT):
 * Renders kinetic typography, amber light-leak refraction bands, blueprint grid,
 * quiet-luxury Didone serif + sketchy oval + anchor frame, and giant neon-lime
 * tall condensed lettering + organic blobs directly BEHIND the foreground speaker!
 */
export const BehindSubjectLayer: React.FC<{
  effectiveStyle: ResolvedEditingStyle;
  graphics: GraphicOverlay[];
  captions: CaptionChunk[];
  brand: BrandKit;
  displayFamily: string;
  serifFamily: string;
  variation: VariationProfile;
  hasSubjectMask: boolean;
}> = ({
  effectiveStyle,
  graphics,
  captions,
  brand,
  displayFamily,
  serifFamily,
  variation,
  hasSubjectMask,
}) => {
  const frame = useCurrentFrame();
  const { fps, width: compW, height: compH } = useVideoConfig();
  const nowSec = frame / fps;
  const beat = extractBeatText(graphics, captions, nowSec);
  const { condensedFamily } = resolveExtendedDepthFonts();

  // =========================================================================
  // 1. AMBER NOIR LIGHT-LEAK & ARCHITECTURAL BLUEPRINT GRID
  // =========================================================================
  if (effectiveStyle === "amber-noir") {
    const driftX = Math.sin((frame / fps) * 0.75) * 44;
    const leakShift = interpolate(
      (frame % (fps * 4)) / (fps * 4),
      [0, 0.5, 1],
      [-60, 80, -60]
    );
    const localF = beat ? Math.max(0, frame - Math.round(beat.startSec * fps)) : 0;
    const totalF = beat
      ? Math.max(8, Math.round((beat.endSec - beat.startSec) * fps))
      : 30;
    const enterP = interpolate(localF, [0, 8], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });
    const exitP = interpolate(localF, [Math.max(1, totalF - 6), totalF], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.kitLeave,
    });
    const beatAlpha = Math.min(enterP, exitP);
    const heroWords = beat
      ? beat.hero.toUpperCase().split(/\s+/).filter(Boolean).slice(0, 4)
      : [];
    const activeWordIdx =
      heroWords.length > 0
        ? Math.min(
            heroWords.length - 1,
            Math.floor((localF / Math.max(1, totalF)) * heroWords.length)
          )
        : 0;

    return (
      <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
        {/* Architectural 1px Blueprint Grid + Crosshairs */}
        <svg
          width={compW}
          height={compH}
          viewBox={`0 0 ${compW} ${compH}`}
          style={{ position: "absolute", inset: 0, opacity: 0.34 }}
        >
          <line x1={compW * 0.333} y1={0} x2={compW * 0.333} y2={compH} stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.28" />
          <line x1={compW * 0.666} y1={0} x2={compW * 0.666} y2={compH} stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.28" />
          <line x1={0} y1={compH * 0.28} x2={compW} y2={compH * 0.28} stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.24" />
          <line x1={0} y1={compH * 0.64} x2={compW} y2={compH * 0.64} stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.2" />
          {/* Micro crosshairs */}
          {[
            [compW * 0.333, compH * 0.28],
            [compW * 0.666, compH * 0.28],
            [compW * 0.666, compH * 0.64],
          ].map(([cx, cy], i) => (
            <g key={i} stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.55">
              <line x1={cx - 8} y1={cy} x2={cx + 8} y2={cy} />
              <line x1={cx} y1={cy - 8} x2={cx} y2={cy + 8} />
            </g>
          ))}
        </svg>

        {/* Vertical Sweeping Amber Glass Light-Leak Bands */}
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${Math.round(52 + driftX * 0.14)}%`,
            width: Math.round(compW * 0.3),
            background:
              "linear-gradient(180deg, rgba(232,139,46,0.46) 0%, rgba(217,119,36,0.28) 42%, rgba(232,139,46,0.06) 80%, transparent 100%)",
            transform: `translateX(${leakShift.toFixed(1)}px)`,
            mixBlendMode: "screen",
            filter: "blur(2px)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: Math.round(compH * 0.12),
            height: Math.round(compH * 0.36),
            left: 0,
            right: 0,
            background:
              "linear-gradient(90deg, rgba(232,139,46,0.22) 0%, rgba(245,158,11,0.34) 48%, rgba(232,139,46,0.12) 100%)",
            mixBlendMode: "screen",
            opacity: 0.65,
          }}
        />

        {/* Stacked Kinetic Depth Typography BEHIND / BESIDE Speaker's Head */}
        {beat && !beat.isCutaway && (
          <div
            style={{
              position: "absolute",
              top: hasSubjectMask ? Math.round(compH * 0.16) : Math.round(compH * 0.11),
              right: Math.round(compW * 0.06),
              left: hasSubjectMask ? Math.round(compW * 0.16) : Math.round(compW * 0.08),
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-end",
              textAlign: "right",
              opacity: beatAlpha,
              transform: `translateY(${((1 - enterP) * 18).toFixed(1)}px)`,
            }}
          >
            {beat.lead && (
              <div
                style={{
                  fontFamily: serifFamily,
                  fontStyle: "italic",
                  fontSize: Math.round(compW * 0.056),
                  fontWeight: 500,
                  color: "rgba(255,255,255,0.88)",
                  letterSpacing: "-0.01em",
                  marginBottom: 4,
                  textShadow: "0 4px 18px rgba(0,0,0,0.55)",
                }}
              >
                {beat.lead.toLowerCase()}
              </div>
            )}
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: 0,
              }}
            >
              {heroWords.map((w, i) => {
                const isActive = i === activeWordIdx;
                const tracking = interpolate(enterP, [0, 1], [0.06, -0.04]);
                return (
                  <div
                    key={`${beat.id}-${i}`}
                    style={{
                      fontFamily: displayFamily,
                      fontWeight: 900,
                      fontSize: Math.round(
                        compW * (heroWords.length <= 2 ? 0.145 : 0.112)
                      ),
                      lineHeight: 0.86,
                      letterSpacing: `${tracking.toFixed(3)}em`,
                      color: isActive ? "#FFFFFF" : "rgba(255,255,255,0.34)",
                      textShadow: isActive
                        ? "0 8px 30px rgba(0,0,0,0.65), 0 0 28px rgba(232,139,46,0.3)"
                        : "none",
                      marginTop: i > 0 ? -4 : 0,
                    }}
                  >
                    {w}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // 2. QUIET-LUXURY PLUM & 4. ROYAL COBALT CREAM (Behind-Subject Editorial Serif)
  // =========================================================================
  if (effectiveStyle === "quiet-luxury" || effectiveStyle === "royal-cobalt") {
    const isCobalt = effectiveStyle === "royal-cobalt";
    const inkColor = isCobalt ? "#14328A" : "#361928";
    const subInk = isCobalt ? "rgba(20, 50, 138, 0.78)" : "rgba(54, 25, 40, 0.76)";
    const veilBg = isCobalt
      ? "linear-gradient(180deg, rgba(230,223,211,0.92) 0%, rgba(230,223,211,0.72) 38%, rgba(230,223,211,0) 66%)"
      : "linear-gradient(180deg, rgba(226,227,223,0.92) 0%, rgba(226,227,223,0.72) 38%, rgba(226,227,223,0) 66%)";
    const strokeCol = isCobalt ? "rgba(20, 50, 138, 0.32)" : "rgba(54, 25, 40, 0.3)";

    if (!beat || beat.isCutaway) {
      return null;
    }

    const localF = Math.max(0, frame - Math.round(beat.startSec * fps));
    const totalF = Math.max(10, Math.round((beat.endSec - beat.startSec) * fps));
    const enterP = interpolate(localF, [0, 10], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });
    const exitP = interpolate(localF, [Math.max(1, totalF - 7), totalF], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.kitLeave,
    });
    const alpha = Math.min(enterP, exitP);
    const blurPx = (1 - alpha) * 6;
    const motifIdx =
      (beat.ordinal + (variation.isGenerative ? hashSeedKey(variation.seed, beat.id) : 0)) %
      3;
    const drawOval = interpolate(localF, [2, 18], [1400, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });

    return (
      <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
        {/* Soft upper wall veil ensures luxury editorial serif pops crisply behind speaker's head */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: Math.round(compH * 0.56),
            background: veilBg,
            opacity: alpha * 0.94,
          }}
        />

        {/* Centered Editorial Didone Serif + Minimalist 1px Vector Motif */}
        <div
          style={{
            position: "absolute",
            top: hasSubjectMask ? Math.round(compH * 0.14) : Math.round(compH * 0.1),
            left: 48,
            right: 48,
            height: Math.round(compH * 0.3),
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            opacity: alpha,
            filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
          }}
        >
          {/* Motif 0: 1px Rectangular Bounding Frame with Anchor Dots */}
          {motifIdx === 0 && (
            <svg
              width={compW - 160}
              height={320}
              viewBox="0 0 920 320"
              style={{ position: "absolute", pointerEvents: "none" }}
            >
              <rect
                x="44"
                y="24"
                width="832"
                height="272"
                fill="none"
                stroke={strokeCol}
                strokeWidth="1.5"
              />
              <circle cx="460" cy="24" r="4" fill={inkColor} opacity="0.65" />
              <circle cx="460" cy="296" r="4" fill={inkColor} opacity="0.65" />
            </svg>
          )}

          {/* Motif 1: Animated Hand-Drawn Sketchy Oval Loop */}
          {motifIdx === 1 && (
            <svg
              width={compW - 120}
              height={330}
              viewBox="0 0 960 330"
              style={{ position: "absolute", pointerEvents: "none" }}
            >
              <path
                d="M 160 170 C 155 58, 360 22, 510 26 C 715 30, 845 92, 835 178 C 825 268, 635 304, 465 298 C 265 292, 130 238, 178 140"
                fill="none"
                stroke={strokeCol}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeDasharray="1400"
                strokeDashoffset={drawOval}
              />
              <circle cx="480" cy="26" r="3.5" fill={inkColor} opacity="0.55" />
            </svg>
          )}

          {/* Motif 2: Three Floating Thin Diamond Outlines (◇ ◇ ◇) */}
          {motifIdx === 2 && (
            <div
              style={{
                display: "flex",
                gap: 24,
                marginBottom: 14,
                opacity: 0.78,
                transform: `translateY(${(Math.sin(frame * 0.08) * 3).toFixed(1)}px)`,
              }}
            >
              {[0, 1, 2].map((d) => (
                <svg key={d} width={18} height={18} viewBox="0 0 20 20">
                  <polygon
                    points="10,1 19,10 10,19 1,10"
                    fill="none"
                    stroke={inkColor}
                    strokeWidth="1.4"
                  />
                </svg>
              ))}
            </div>
          )}

          {/* Overlapping Sub-Line + Big Hero Didone Serif with Golden 4-Point Sparkle ✦ */}
          <div
            style={{
              position: "relative",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              maxWidth: "90%",
            }}
          >
            {beat.lead && (
              <div
                style={{
                  fontFamily: isCobalt ? serifFamily : displayFamily,
                  fontStyle: isCobalt ? "italic" : "normal",
                  fontSize: Math.round(compW * 0.044),
                  fontWeight: 500,
                  color: subInk,
                  letterSpacing: "-0.01em",
                  marginBottom: -22,
                  zIndex: 2,
                }}
              >
                {beat.lead.toLowerCase()}
              </div>
            )}
            <div
              style={{
                fontFamily: serifFamily,
                fontStyle: "normal",
                fontWeight: 700,
                fontSize: Math.round(
                  compW * (beat.hero.length > 12 ? 0.092 : 0.122)
                ),
                lineHeight: 0.96,
                letterSpacing: "-0.035em",
                color: inkColor,
                textShadow: "0 6px 22px rgba(0,0,0,0.08)",
              }}
            >
              {beat.hero.toLowerCase()}
              <GoldSparklePeriod size={Math.round(compW * 0.026)} color="#D4A843" />
            </div>
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  // =========================================================================
  // 3. KINETIC LIME COLLAGE (Giant Condensed Neon-Lime BEHIND Subject + Blob!)
  // =========================================================================
  if (effectiveStyle === "kinetic-lime") {
    if (!beat || beat.isCutaway) {
      return null;
    }

    const localF = Math.max(0, frame - Math.round(beat.startSec * fps));
    const totalF = Math.max(8, Math.round((beat.endSec - beat.startSec) * fps));
    const enterP = interpolate(localF, [0, 7], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });
    const exitP = interpolate(localF, [Math.max(1, totalF - 5), totalF], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.kitLeave,
    });
    const alpha = Math.min(enterP, exitP);

    const rawHero = beat.hero.toUpperCase().replace(/[^A-Z0-9 %+\-]/g, "").trim() || beat.hero.toUpperCase();
    const displayWord = rawHero.split(/\s+/).slice(0, 2).join(" ");
    // Progressive letter-by-letter kinetic pop ("M" -> "ME" -> "MEN")
    const charReveal = Math.max(
      1,
      Math.min(
        displayWord.length,
        Math.ceil(
          interpolate(localF, [0, Math.min(12, Math.max(4, totalF * 0.35))], [1, displayWord.length], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })
        )
      )
    );
    const shownWord = displayWord.slice(0, charReveal);
    const blobFloatY = Math.sin((frame / fps) * 2.1) * 14;
    const blobRot = Math.cos((frame / fps) * 1.4) * 6;
    const heroFontSize =
      displayWord.length <= 5
        ? Math.round(compW * 0.28)
        : displayWord.length <= 9
          ? Math.round(compW * 0.21)
          : Math.round(compW * 0.145);

    return (
      <AbsoluteFill style={{ pointerEvents: "none", overflow: "hidden" }}>
        {/* Floating Organic Neon-Lime Motion Blob Behind Speaker */}
        <svg
          width={Math.round(compW * 0.54)}
          height={Math.round(compW * 0.54)}
          viewBox="0 0 320 320"
          style={{
            position: "absolute",
            right: -Math.round(compW * 0.08),
            top: Math.round(compH * 0.26),
            opacity: alpha * 0.92,
            transform: `translateY(${blobFloatY.toFixed(1)}px) rotate(${blobRot.toFixed(1)}deg) scale(${(0.82 + enterP * 0.18).toFixed(3)})`,
            filter: "drop-shadow(0 18px 40px rgba(132, 204, 22, 0.38))",
          }}
        >
          <path
            d="M 244 68 C 294 114, 304 196, 256 246 C 208 296, 114 304, 66 254 C 18 204, 26 112, 78 66 C 130 20, 194 22, 244 68 Z"
            fill="#A3E635"
          />
        </svg>

        {/* GIANT Tall Condensed Neon-Lime Display Typography DIRECTLY BEHIND SPEAKER */}
        <div
          style={{
            position: "absolute",
            left: 24,
            right: 24,
            top: hasSubjectMask ? Math.round(compH * 0.33) : Math.round(compH * 0.14),
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            textAlign: "center",
            opacity: alpha,
            transform: `scale(${(0.92 + enterP * 0.08).toFixed(3)})`,
          }}
        >
          <div
            style={{
              fontFamily: condensedFamily,
              fontWeight: 700,
              fontSize: heroFontSize,
              lineHeight: 0.88,
              letterSpacing: "-0.02em",
              color: "#B4F030",
              textTransform: "uppercase",
              textShadow: "0 14px 44px rgba(0, 0, 0, 0.42)",
              whiteSpace: "nowrap",
            }}
          >
            {shownWord}
          </div>
        </div>
      </AbsoluteFill>
    );
  }

  return null;
};

/**
 * LAYER 4 (IN FRONT OF THE FOREGROUND PERSON CUTOUT):
 * - Amber Noir: Crisp 5-frame White Exposure Flash on scene cuts
 * - Kinetic Lime: White Handwritten Cursive Script overlapping in front of shoulders +
 *   Clean White-Canvas 3D Globe & Curved-Path Circular Text + Sweeping Lime Ribbon Cutaway
 * - Quiet-Luxury Plum & Royal Cobalt Cream: Full-Bleed Textured Wall / Cream Typography Cutaway Cards
 */
export const DepthForegroundAccentLayer: React.FC<{
  effectiveStyle: ResolvedEditingStyle;
  graphics: GraphicOverlay[];
  captions: CaptionChunk[];
  activeScene: SceneSegment;
  activeSceneIndex: number;
  displayFamily: string;
  serifFamily: string;
}> = ({
  effectiveStyle,
  graphics,
  captions,
  activeScene,
  activeSceneIndex,
  displayFamily,
  serifFamily,
}) => {
  const frame = useCurrentFrame();
  const { fps, width: compW, height: compH } = useVideoConfig();
  const nowSec = frame / fps;
  const beat = extractBeatText(graphics, captions, nowSec);
  const { condensedFamily, scriptFamily } = resolveExtendedDepthFonts();

  // 1. AMBER NOIR: Signature 5-frame White Exposure Flash on Scene Transitions
  if (effectiveStyle === "amber-noir") {
    const sceneStartFrame = Math.round(activeScene.startSec * fps);
    const sceneLocal = frame - sceneStartFrame;
    if (activeSceneIndex > 0 && sceneLocal >= 0 && sceneLocal <= 5) {
      const flashOpacity = interpolate(sceneLocal, [0, 1, 5], [0.45, 0.82, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      return (
        <AbsoluteFill
          style={{
            backgroundColor: "#FFFDF7",
            opacity: flashOpacity,
            pointerEvents: "none",
          }}
        />
      );
    }
    return null;
  }

  if (!beat) return null;

  const localF = Math.max(0, frame - Math.round(beat.startSec * fps));
  const totalF = Math.max(8, Math.round((beat.endSec - beat.startSec) * fps));
  const enterP = interpolate(localF, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: CURVES.outExpo,
  });
  const exitP = interpolate(localF, [Math.max(1, totalF - 6), totalF], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: CURVES.kitLeave,
  });
  const alpha = Math.min(enterP, exitP);

  // 2. KINETIC LIME: Front Handwritten White Script + White-Canvas 3D Globe & Curved Text Cutaway
  if (effectiveStyle === "kinetic-lime") {
    if (beat.isCutaway) {
      const globeSpin = (frame / fps) * 18;
      const swooshX = interpolate(enterP, [0, 1], [-140, 0]);
      const curvedText = (beat.lead || "WHAT IS HAPPENING RIGHT NOW").toLowerCase();
      return (
        <AbsoluteFill
          style={{
            backgroundColor: "#F5F5F2",
            opacity: alpha,
            pointerEvents: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {/* Sweeping 3D Neon-Lime Curved Ribbon entering from bottom-left */}
          <svg
            width={Math.round(compW * 0.55)}
            height={Math.round(compW * 0.45)}
            viewBox="0 0 400 320"
            style={{
              position: "absolute",
              left: -30,
              bottom: Math.round(compH * 0.14),
              transform: `translateX(${swooshX.toFixed(1)}px)`,
              filter: "drop-shadow(0 18px 34px rgba(132, 204, 22, 0.35))",
            }}
          >
            <path
              d="M -30 280 C 60 120, 190 95, 290 150 C 210 175, 130 215, 70 310 Z"
              fill="url(#limeRibbonGrad)"
            />
            <defs>
              <linearGradient id="limeRibbonGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#BEF264" />
                <stop offset="55%" stopColor="#84CC16" />
                <stop offset="100%" stopColor="#4D7C0F" />
              </linearGradient>
            </defs>
          </svg>

          {/* Center Stylized 3D Globe / Sphere + Curved Circular-Path SVG Text */}
          <div
            style={{
              position: "relative",
              width: Math.round(compW * 0.72),
              height: Math.round(compW * 0.72),
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginTop: -120,
            }}
          >
            <svg
              width="100%"
              height="100%"
              viewBox="0 0 600 600"
              style={{ overflow: "visible" }}
            >
              <defs>
                <radialGradient id="earthSphere" cx="38%" cy="32%" r="68%">
                  <stop offset="0%" stopColor="#60A5FA" />
                  <stop offset="45%" stopColor="#1D4ED8" />
                  <stop offset="82%" stopColor="#0F172A" />
                  <stop offset="100%" stopColor="#020617" />
                </radialGradient>
                <path
                  id="topArcPath"
                  d="M 105,300 A 195,195 0 1,1 495,300"
                  fill="none"
                />
              </defs>

              {/* Soft sphere drop shadow */}
              <ellipse cx="300" cy="488" rx="145" ry="26" fill="rgba(15,23,42,0.16)" />

              {/* Curved path text hugging the upper sphere arc */}
              <text
                fill="#111827"
                fontFamily={displayFamily}
                fontSize="24"
                fontWeight="700"
                letterSpacing="1.2"
              >
                <textPath href="#topArcPath" startOffset="50%" textAnchor="middle">
                  {curvedText}
                </textPath>
              </text>

              {/* 3D Stylized Globe */}
              <circle cx="300" cy="300" r="168" fill="url(#earthSphere)" />
              <g
                transform={`rotate(${(globeSpin % 360).toFixed(1)} 300 300)`}
                opacity="0.72"
              >
                <path
                  d="M 215 215 C 245 190, 295 205, 310 245 C 330 275, 295 315, 255 300 C 215 288, 195 240, 215 215 Z"
                  fill="#4ADE80"
                />
                <path
                  d="M 340 280 C 378 265, 420 298, 412 342 C 402 385, 348 395, 326 360 C 310 330, 315 292, 340 280 Z"
                  fill="#22C55E"
                />
                <ellipse
                  cx="300"
                  cy="300"
                  rx="168"
                  ry="68"
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="1.5"
                />
              </g>
            </svg>

            {/* Giant Condensed Keyword Overlapping Bottom Arc of Sphere */}
            <div
              style={{
                position: "absolute",
                bottom: 42,
                fontFamily: condensedFamily,
                fontWeight: 700,
                fontSize: Math.round(compW * 0.165),
                lineHeight: 0.9,
                letterSpacing: "-0.02em",
                color: "#111827",
                textTransform: "uppercase",
                textShadow: "0 10px 28px rgba(255,255,255,0.85)",
                textAlign: "center",
              }}
            >
              {beat.hero}
            </div>
          </div>
        </AbsoluteFill>
      );
    }

    // Non-cutaway: Crisp white handwritten cursive script IN FRONT of speaker's chest/shoulders
    if (beat.lead) {
      return (
        <AbsoluteFill style={{ pointerEvents: "none" }}>
          <div
            style={{
              position: "absolute",
              left: 48,
              right: 48,
              top: Math.round(compH * 0.305),
              textAlign: "center",
              fontFamily: scriptFamily,
              fontSize: Math.round(compW * 0.068),
              fontWeight: 700,
              color: "#FFFFFF",
              opacity: alpha,
              transform: `translateY(${((1 - enterP) * 10).toFixed(1)}px) rotate(-2deg)`,
              textShadow:
                "0 4px 18px rgba(0, 0, 0, 0.72), 0 1px 4px rgba(0, 0, 0, 0.85)",
            }}
          >
            {beat.lead}
          </div>
        </AbsoluteFill>
      );
    }
    return null;
  }

  // 3. QUIET-LUXURY PLUM & ROYAL COBALT CREAM: Full-Bleed Textured Wall / Cream Cutaway Card
  if (
    (effectiveStyle === "quiet-luxury" || effectiveStyle === "royal-cobalt") &&
    beat.isCutaway
  ) {
    const isCobalt = effectiveStyle === "royal-cobalt";
    const bg = isCobalt ? "#E6DFD3" : "#E1E2DE";
    const ink = isCobalt ? "#14328A" : "#361928";
    const subInk = isCobalt ? "rgba(20,50,138,0.75)" : "rgba(54,25,40,0.74)";
    const blurPx = (1 - alpha) * 5;

    return (
      <AbsoluteFill
        style={{
          backgroundColor: bg,
          opacity: alpha,
          pointerEvents: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 86px",
          textAlign: "center",
          backgroundImage: isCobalt
            ? "radial-gradient(circle at 22% 18%, rgba(255,255,255,0.45) 0%, transparent 55%), radial-gradient(circle at 80% 84%, rgba(212,168,67,0.14) 0%, transparent 52%)"
            : "linear-gradient(90deg, rgba(0,0,0,0.03) 0px, rgba(0,0,0,0.03) 2px, transparent 2px, transparent 140px)",
          filter: blurPx > 0.2 ? `blur(${blurPx.toFixed(1)}px)` : undefined,
        }}
      >
        {beat.lead && (
          <div
            style={{
              fontFamily: displayFamily,
              fontSize: Math.round(compW * 0.042),
              fontWeight: 500,
              color: subInk,
              marginBottom: -8,
            }}
          >
            {beat.lead}
          </div>
        )}
        <div
          style={{
            fontFamily: serifFamily,
            fontStyle: "normal",
            fontWeight: 700,
            fontSize: Math.round(compW * 0.125),
            lineHeight: 0.96,
            letterSpacing: "-0.035em",
            color: ink,
          }}
        >
          {beat.hero.toLowerCase()}
          <GoldSparklePeriod size={Math.round(compW * 0.028)} color="#D4A843" />
        </div>
        {beat.tail && (
          <div
            style={{
              fontFamily: displayFamily,
              fontSize: Math.round(compW * 0.036),
              fontWeight: 500,
              color: subInk,
              marginTop: 8,
            }}
          >
            {beat.tail}
          </div>
        )}
      </AbsoluteFill>
    );
  }

  return null;
};
