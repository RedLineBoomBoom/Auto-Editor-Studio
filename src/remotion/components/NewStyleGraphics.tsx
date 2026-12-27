import React from "react";
import { interpolate } from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type { GraphicOverlay } from "../../schema/timeline.js";
import { CURVES, SAFE_ZONE, computeEnvelope, livingDrift } from "../theme/motion.js";
import type {
  ResolvedEditingStyle,
  VariationProfile,
} from "../theme/variation.js";
import { IconGlyph } from "./IconGlyph.js";

export interface NewStyleGraphicProps {
  item: GraphicOverlay;
  index: number;
  localFrame: number;
  durationFrames: number;
  fps: number;
  brand: BrandKit;
  displayFamily: string;
  serifFamily: string;
  effectiveStyle: "lime-kinetic" | "saas-studio" | "apple-keynote";
  variation: VariationProfile;
  isSplit: boolean;
}

const PASTEL_COLS = [
  { bg: "#FDECEC", border: "#F5B7B1", dot: "#EF4444", tag: "01" },
  { bg: "#FDF2E3", border: "#F3CFA4", dot: "#F59E0B", tag: "02" },
  { bg: "#FEF7DC", border: "#F2DF9B", dot: "#EAB308", tag: "03" },
  { bg: "#E8F8EC", border: "#86EFAC", dot: "#22C55E", tag: "04" },
];

/**
 * Dedicated Remotion renderers for the 3 original styles:
 * - "lime-kinetic": Dark Emerald + Electric Lime 2.5D UI & NLE Storytelling
 * - "saas-studio": Bright White SaaS Dashboard & 2.5D Calendar Camera Tour
 * - "apple-keynote": Apple Dark-Mode Keynote / Minimalist Product-Card
 */
export const NewStyleGraphic: React.FC<NewStyleGraphicProps> = ({
  item,
  index,
  localFrame,
  durationFrames,
  fps,
  brand,
  displayFamily,
  effectiveStyle,
  variation,
  isSplit,
}) => {
  const enterFrames = Math.round(0.42 * fps);
  const env = computeEnvelope({
    localFrame,
    durationFrames,
    enterFrames,
    enterEase: CURVES.outExpo,
    exitEase: CURVES.kitDrift,
  });
  const opacity = env.enter * (1 - env.exit);
  const drift = livingDrift(localFrame, fps, 3.0);
  const { colors } = brand;

  const shiftX =
    variation.enterDirection === "left"
      ? (1 - env.enter) * -44
      : variation.enterDirection === "right"
        ? (1 - env.enter) * 44
        : 0;
  const shiftY =
    variation.enterDirection === "bottom" ? (1 - env.enter) * 34 : 0;

  // =========================================================================
  // 1. LIME-KINETIC (Dark Emerald + Electric Lime 2.5D UI Storytelling)
  // =========================================================================
  if (effectiveStyle === "lime-kinetic") {
    const lime = colors.accent;
    const limeInk = colors.accentText || "#0A110C";
    const cardBg = "rgba(13, 25, 17, 0.9)";
    const limeBorder = `1.5px solid ${colors.surfaceBorder}`;
    const limeGlow = `0 18px 44px rgba(0, 0, 0, 0.45), 0 0 28px ${colors.accentSoft}`;

    if (item.type === "keyword-callout") {
      const orbitPulse = Math.sin((localFrame / fps) * 2.4) * 8;
      return (
        <div
          style={{
            position: "absolute",
            top: isSplit ? 165 : 185,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0) scale(${0.94 + 0.06 * env.enter})`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 14,
          }}
        >
          {/* Floating depth-of-field circular icon orbs flanking the header */}
          <div
            style={{
              position: "absolute",
              left: 14,
              top: 16 + orbitPulse,
              width: 58,
              height: 58,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.92)",
              boxShadow: `0 0 28px ${lime}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: 0.85,
              filter: "blur(0.5px)",
            }}
          >
            <IconGlyph name="Sparkles" size={26} color="#0A130D" />
          </div>
          <div
            style={{
              position: "absolute",
              right: 14,
              top: 32 - orbitPulse,
              width: 52,
              height: 52,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.92)",
              boxShadow: `0 0 24px ${lime}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              opacity: 0.78,
              filter: "blur(0.8px)",
            }}
          >
            <IconGlyph name="Film" size={22} color="#0A130D" />
          </div>

          {item.eyebrow && (
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: lime,
              }}
            >
              {item.eyebrow}
            </div>
          )}
          <div
            style={{
              fontFamily: displayFamily,
              fontSize: 64,
              fontWeight: 900,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#FFFFFF",
              textShadow: "0 8px 28px rgba(0,0,0,0.65)",
              maxWidth: 740,
            }}
          >
            {item.primaryText}
          </div>
          {(item.accentWord || item.serifWord) && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
                padding: "10px 28px",
                borderRadius: 999,
                backgroundColor: lime,
                color: limeInk,
                fontFamily: displayFamily,
                fontSize: 38,
                fontWeight: 900,
                letterSpacing: "-0.02em",
                boxShadow: `0 12px 30px rgba(0,0,0,0.4), 0 0 24px ${colors.accentSoft}`,
                transform: `rotate(${variation.isGenerative ? (variation.cardTiltDeg * 0.5).toFixed(1) : "-1.5"}deg)`,
              }}
            >
              {item.accentWord || item.serifWord}
            </div>
          )}
        </div>
      );
    }

    if (item.type === "process-flow") {
      // Custom Dark Glassmorphic NLE Timeline UI Card with sweeping lime playhead!
      const playheadPct = interpolate(localFrame, [0, durationFrames], [8, 92], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
      const trackTags = ["T1 Text", "V2 B-roll", "V1 A-roll", "A1 Voice"];
      return (
        <div
          style={{
            position: "absolute",
            top: 150,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
          }}
        >
          <div
            style={{
              borderRadius: 24,
              backgroundColor: cardBg,
              border: limeBorder,
              boxShadow: limeGlow,
              padding: "24px 26px 26px",
              overflow: "hidden",
              position: "relative",
            }}
          >
            {/* Card Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 18,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 999,
                    backgroundColor: lime,
                    boxShadow: `0 0 12px ${lime}`,
                  }}
                />
                <span
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 28,
                    fontWeight: 800,
                    color: "#FFFFFF",
                  }}
                >
                  {item.title || "Timeline"}
                </span>
              </div>
              <span
                style={{
                  fontFamily: "monospace",
                  fontSize: 18,
                  fontWeight: 700,
                  color: lime,
                  padding: "4px 12px",
                  borderRadius: 999,
                  backgroundColor: colors.accentSoft,
                }}
              >
                00:00:{String(Math.min(59, Math.floor(localFrame / fps) + 1)).padStart(2, "0")}
              </span>
            </div>

            {/* Track Rows */}
            <div
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                gap: 12,
                padding: "12px 0",
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              {/* Animated glowing lime playhead */}
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: `${playheadPct}%`,
                  width: 3,
                  backgroundColor: lime,
                  boxShadow: `0 0 16px ${lime}`,
                  zIndex: 4,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    top: -6,
                    left: -6,
                    width: 15,
                    height: 15,
                    borderRadius: 999,
                    backgroundColor: lime,
                  }}
                />
              </div>

              {item.steps.map((st, idx) => {
                const stEnter = interpolate(
                  localFrame,
                  [idx * 6, idx * 6 + 14],
                  [0, 1],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                );
                const leftPad = 4 + idx * 12;
                const widthPct = Math.max(42, 78 - idx * 8);
                return (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      opacity: stEnter,
                      transform: `translateX(${(1 - stEnter) * 24}px)`,
                    }}
                  >
                    <div
                      style={{
                        width: 112,
                        fontFamily: "monospace",
                        fontSize: 16,
                        fontWeight: 700,
                        color: colors.textMuted,
                        flexShrink: 0,
                      }}
                    >
                      {trackTags[idx % trackTags.length]}
                    </div>
                    <div style={{ flex: 1, position: "relative", height: 52 }}>
                      <div
                        style={{
                          position: "absolute",
                          left: `${leftPad}%`,
                          width: `${Math.min(100 - leftPad, widthPct)}%`,
                          top: 0,
                          bottom: 0,
                          borderRadius: 12,
                          backgroundColor:
                            idx === 0 ? lime : "rgba(114, 240, 62, 0.16)",
                          border: `1.5px solid ${idx === 0 ? lime : colors.surfaceBorder}`,
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "0 16px",
                          color: idx === 0 ? limeInk : "#FFFFFF",
                          fontFamily: displayFamily,
                          fontSize: 22,
                          fontWeight: 800,
                          overflow: "hidden",
                        }}
                      >
                        {st.icon && (
                          <IconGlyph
                            name={st.icon}
                            size={20}
                            color={idx === 0 ? limeInk : lime}
                          />
                        )}
                        <span
                          style={{
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {st.label}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      );
    }

    if (item.type === "comparison-card") {
      // Side-by-side tall rounded cards with floating white top tabs & tilted lime pill!
      return (
        <div
          style={{
            position: "absolute",
            top: 156,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
            display: "flex",
            flexDirection: "column",
            gap: 18,
          }}
        >
          {item.title && (
            <div
              style={{
                textAlign: "center",
                fontFamily: displayFamily,
                fontSize: 34,
                fontWeight: 900,
                color: "#FFFFFF",
              }}
            >
              {item.title}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
            {/* Left Card */}
            <div style={{ position: "relative", paddingTop: 22 }}>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: "50%",
                  transform: "translateX(-50%)",
                  padding: "7px 20px",
                  borderRadius: 999,
                  backgroundColor: "#FFFFFF",
                  color: "#0A130D",
                  fontFamily: displayFamily,
                  fontSize: 20,
                  fontWeight: 800,
                  whiteSpace: "nowrap",
                  zIndex: 3,
                  boxShadow: "0 8px 18px rgba(0,0,0,0.3)",
                }}
              >
                {item.left.tag}
              </div>
              <div
                style={{
                  borderRadius: 22,
                  backgroundColor: cardBg,
                  border: "1.5px solid rgba(255,255,255,0.22)",
                  padding: "46px 24px 28px",
                  minHeight: 270,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 32,
                    fontWeight: 800,
                    color: "#E5ECE7",
                    lineHeight: 1.2,
                  }}
                >
                  {item.left.value}
                </div>
                {item.left.detail && (
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: 20,
                      color: colors.textMuted,
                    }}
                  >
                    {item.left.detail}
                  </div>
                )}
              </div>
            </div>

            {/* Right Card (Highlighted in Electric Lime) */}
            <div style={{ position: "relative", paddingTop: 22 }}>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: "50%",
                  transform: "translateX(-50%)",
                  padding: "7px 20px",
                  borderRadius: 999,
                  backgroundColor: lime,
                  color: limeInk,
                  fontFamily: displayFamily,
                  fontSize: 20,
                  fontWeight: 900,
                  whiteSpace: "nowrap",
                  zIndex: 3,
                  boxShadow: `0 8px 20px ${colors.accentSoft}`,
                }}
              >
                ✨ {item.right.tag}
              </div>
              <div
                style={{
                  borderRadius: 22,
                  backgroundColor: "#F6FFF2",
                  border: `2.5px solid ${lime}`,
                  boxShadow: limeGlow,
                  padding: "46px 24px 28px",
                  minHeight: 270,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 32,
                    fontWeight: 900,
                    color: "#0A130D",
                    lineHeight: 1.2,
                  }}
                >
                  {item.right.value}
                </div>
                {item.right.detail && (
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: 20,
                      fontWeight: 600,
                      color: "#36543E",
                    }}
                  >
                    {item.right.detail}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (item.type === "animated-metric") {
      // Animated 5-Star Rating & Progress Arrow Card!
      const prog = interpolate(localFrame, [4, Math.round(1.1 * fps)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: CURVES.outExpo,
      });
      const currentVal = item.fromValue + (item.toValue - item.fromValue) * prog;
      const formatted =
        item.decimals > 0
          ? currentVal.toFixed(item.decimals)
          : Math.round(currentVal).toLocaleString("id-ID");
      const filledStars = Math.round(prog * 5);

      return (
        <div
          style={{
            position: "absolute",
            top: 175,
            left: SAFE_ZONE.left + 20,
            right: SAFE_ZONE.right + 20,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0) scale(${0.94 + 0.06 * env.enter})`,
          }}
        >
          <div
            style={{
              borderRadius: 26,
              backgroundColor: cardBg,
              border: `2px solid ${lime}`,
              boxShadow: limeGlow,
              padding: "28px 34px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 16,
            }}
          >
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: colors.textMuted,
              }}
            >
              {item.eyebrow || "RATING"}
            </div>
            {/* 5 Sequentially Filling Lime Stars */}
            <div style={{ display: "flex", gap: 12 }}>
              {[0, 1, 2, 3, 4].map((s) => (
                <svg key={s} width="40" height="40" viewBox="0 0 24 24">
                  <path
                    d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
                    fill={s < filledStars ? lime : "transparent"}
                    stroke={lime}
                    strokeWidth="2"
                  />
                </svg>
              ))}
            </div>
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 78,
                fontWeight: 900,
                color: "#FFFFFF",
                letterSpacing: "-0.03em",
                lineHeight: 1,
              }}
            >
              {item.prefix}
              {formatted}
              <span style={{ color: lime }}>{item.suffix}</span>
            </div>
            {/* Advancing lime progress bar */}
            <div
              style={{
                width: "100%",
                height: 10,
                borderRadius: 999,
                backgroundColor: "rgba(255,255,255,0.12)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.round(prog * 100)}%`,
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor: lime,
                  boxShadow: `0 0 16px ${lime}`,
                }}
              />
            </div>
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 24,
                fontWeight: 700,
                color: colors.textMuted,
                textAlign: "center",
              }}
            >
              {item.label}
            </div>
          </div>
        </div>
      );
    }

    if (item.type === "floating-insight") {
      const avatarColors = ["#F97316", "#FACC15", "#38BDF8", "#A855F7", lime];
      return (
        <div
          style={{
            position: "absolute",
            top: 185,
            left: SAFE_ZONE.left + 12,
            right: SAFE_ZONE.right + 12,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
          }}
        >
          <div
            style={{
              borderRadius: 24,
              backgroundColor: cardBg,
              border: limeBorder,
              boxShadow: limeGlow,
              padding: "26px 30px",
              display: "flex",
              flexDirection: "column",
              gap: 14,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <div style={{ display: "flex", alignItems: "center" }}>
                {avatarColors.map((c, idx) => (
                  <span
                    key={idx}
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 999,
                      backgroundColor: c,
                      border: "2.5px solid #0D1911",
                      marginLeft: idx === 0 ? 0 : -10,
                    }}
                  />
                ))}
              </div>
              <span
                style={{
                  padding: "6px 16px",
                  borderRadius: 999,
                  backgroundColor: lime,
                  color: limeInk,
                  fontFamily: displayFamily,
                  fontSize: 18,
                  fontWeight: 900,
                }}
              >
                ✓ {item.eyebrow || "TERSAMPAIKAN"}
              </span>
            </div>
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 40,
                fontWeight: 900,
                color: "#FFFFFF",
                lineHeight: 1.15,
              }}
            >
              {item.title}
            </div>
            {item.subtitle && (
              <div
                style={{
                  fontFamily: displayFamily,
                  fontSize: 24,
                  color: colors.textMuted,
                  lineHeight: 1.35,
                }}
              >
                {item.subtitle}
              </div>
            )}
          </div>
        </div>
      );
    }

    return null;
  }

  // =========================================================================
  // 2. SAAS-STUDIO (Bright White SaaS Dashboard & 2.5D UI Camera Tour)
  // =========================================================================
  if (effectiveStyle === "saas-studio") {
    const emerald = colors.accent;
    const ink = colors.textPrimary;
    const muted = colors.textMuted;

    if (item.type === "keyword-callout") {
      return (
        <div
          style={{
            position: "absolute",
            top: isSplit ? 148 : 195,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
          }}
        >
          {/* Mini SaaS App Top Bar */}
          {isSplit && (
            <div
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "14px 20px",
                borderRadius: 18,
                backgroundColor: "#FFFFFF",
                border: "1px solid rgba(17,24,39,0.09)",
                boxShadow: "0 10px 26px rgba(15,23,42,0.06)",
                marginBottom: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    backgroundColor: emerald,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <IconGlyph name="Sparkles" size={18} color="#FFFFFF" />
                </div>
                <span
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 22,
                    fontWeight: 800,
                    color: ink,
                  }}
                >
                  {item.eyebrow || "Workspace"}
                </span>
              </div>
              <span
                style={{
                  padding: "7px 16px",
                  borderRadius: 999,
                  backgroundColor: emerald,
                  color: "#FFFFFF",
                  fontFamily: displayFamily,
                  fontSize: 18,
                  fontWeight: 800,
                }}
              >
                + Active
              </span>
            </div>
          )}

          <div
            style={{
              textAlign: "center",
              fontFamily: displayFamily,
              fontSize: 58,
              fontWeight: 900,
              lineHeight: 1.1,
              letterSpacing: "-0.03em",
              color: isSplit ? ink : "#FFFFFF",
              textShadow: isSplit ? "none" : "0 6px 24px rgba(0,0,0,0.65)",
            }}
          >
            {item.primaryText}
          </div>

          {(item.accentWord || item.serifWord) && (
            <div
              style={{
                padding: "10px 26px",
                borderRadius: 999,
                backgroundColor: emerald,
                color: "#FFFFFF",
                fontFamily: displayFamily,
                fontSize: 34,
                fontWeight: 800,
                boxShadow: "0 12px 26px rgba(34,197,94,0.28)",
              }}
            >
              {item.accentWord || item.serifWord}
            </div>
          )}
        </div>
      );
    }

    if (item.type === "process-flow") {
      // Bright White Multi-Column SaaS Calendar Board with 2.5D horizontal focus sweep!
      const activeCol = Math.min(
        item.steps.length - 1,
        Math.floor((localFrame / Math.max(1, durationFrames)) * item.steps.length)
      );
      return (
        <div
          style={{
            position: "absolute",
            top: 138,
            left: SAFE_ZONE.left - 12,
            right: SAFE_ZONE.right - 12,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {/* SaaS Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 20px",
              borderRadius: 18,
              backgroundColor: "#FFFFFF",
              border: "1px solid rgba(17,24,39,0.09)",
              boxShadow: "0 8px 24px rgba(15,23,42,0.05)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 9,
                  backgroundColor: emerald,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconGlyph name="Layers" size={16} color="#FFFFFF" />
              </span>
              <span
                style={{
                  fontFamily: displayFamily,
                  fontSize: 24,
                  fontWeight: 800,
                  color: ink,
                }}
              >
                {item.title || "SaaS Board"}
              </span>
            </div>
            <span
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                backgroundColor: colors.accentSoft,
                color: "#15803D",
                fontFamily: displayFamily,
                fontSize: 16,
                fontWeight: 800,
              }}
            >
              {item.steps.length} Stages
            </span>
          </div>

          {/* Pastel-Coded Multi-Column Calendar Grid */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${Math.min(4, item.steps.length)}, 1fr)`,
              gap: 12,
            }}
          >
            {item.steps.map((st, idx) => {
              const pal = PASTEL_COLS[idx % PASTEL_COLS.length];
              const isFocus = idx === activeCol;
              const colEnter = interpolate(
                localFrame,
                [idx * 5, idx * 5 + 14],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
              );
              return (
                <div
                  key={idx}
                  style={{
                    borderRadius: 20,
                    backgroundColor: pal.bg,
                    border: `2px solid ${isFocus ? emerald : pal.border}`,
                    padding: "16px 14px 18px",
                    minHeight: 330,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    opacity: colEnter,
                    transform: `translateY(${(1 - colEnter) * 24}px) scale(${isFocus ? 1.03 : 0.98})`,
                    boxShadow: isFocus
                      ? "0 18px 34px rgba(15,23,42,0.12)"
                      : "0 6px 16px rgba(15,23,42,0.05)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span
                      style={{
                        fontFamily: "monospace",
                        fontSize: 16,
                        fontWeight: 800,
                        color: muted,
                      }}
                    >
                      STEP {pal.tag}
                    </span>
                    <span
                      style={{
                        width: 12,
                        height: 12,
                        borderRadius: 999,
                        backgroundColor: pal.dot,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      backgroundColor: "#FFFFFF",
                      borderRadius: 14,
                      padding: "18px 12px",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 10,
                      textAlign: "center",
                      boxShadow: "0 6px 16px rgba(15,23,42,0.06)",
                    }}
                  >
                    <IconGlyph name={st.icon || "Sparkles"} size={28} color={pal.dot} />
                    <div
                      style={{
                        fontFamily: displayFamily,
                        fontSize: item.steps.length >= 4 ? 20 : 24,
                        fontWeight: 800,
                        color: ink,
                        lineHeight: 1.2,
                      }}
                    >
                      {st.label}
                    </div>
                  </div>
                  <div
                    style={{
                      alignSelf: "center",
                      padding: "4px 12px",
                      borderRadius: 999,
                      backgroundColor: "#FFFFFF",
                      fontSize: 14,
                      fontWeight: 700,
                      color: isFocus ? "#15803D" : muted,
                      boxShadow: "0 4px 10px rgba(15,23,42,0.06)",
                    }}
                  >
                    {isFocus ? "● Active" : "Ready"}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (item.type === "comparison-card") {
      return (
        <div
          style={{
            position: "absolute",
            top: 158,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
            display: "flex",
            flexDirection: "column",
            gap: 16,
          }}
        >
          {item.title && (
            <div
              style={{
                textAlign: "center",
                fontFamily: displayFamily,
                fontSize: 34,
                fontWeight: 900,
                color: ink,
              }}
            >
              {item.title}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {/* Blush Left Card + Floating Critique Pill */}
            <div
              style={{
                position: "relative",
                borderRadius: 22,
                backgroundColor: "#FDECEC",
                border: "2px solid #F5B7B1",
                padding: "26px 22px 34px",
                minHeight: 260,
                display: "flex",
                flexDirection: "column",
                gap: 12,
                boxShadow: "0 12px 26px rgba(15,23,42,0.06)",
              }}
            >
              <span
                style={{
                  alignSelf: "flex-start",
                  padding: "5px 14px",
                  borderRadius: 999,
                  backgroundColor: "#FFFFFF",
                  color: "#DC2626",
                  fontFamily: displayFamily,
                  fontSize: 17,
                  fontWeight: 800,
                }}
              >
                ⚠ {item.left.tag}
              </span>
              <div
                style={{
                  fontFamily: displayFamily,
                  fontSize: 32,
                  fontWeight: 900,
                  color: ink,
                  lineHeight: 1.2,
                }}
              >
                {item.left.value}
              </div>
              {item.left.detail && (
                <div style={{ fontFamily: displayFamily, fontSize: 20, color: muted }}>
                  {item.left.detail}
                </div>
              )}
            </div>

            {/* Mint Emerald Right Card + Verified Pill */}
            <div
              style={{
                position: "relative",
                borderRadius: 22,
                backgroundColor: "#E8F8EC",
                border: `2px solid ${emerald}`,
                padding: "26px 22px 34px",
                minHeight: 260,
                display: "flex",
                flexDirection: "column",
                gap: 12,
                boxShadow: "0 16px 32px rgba(34,197,94,0.14)",
              }}
            >
              <span
                style={{
                  alignSelf: "flex-start",
                  padding: "5px 14px",
                  borderRadius: 999,
                  backgroundColor: emerald,
                  color: "#FFFFFF",
                  fontFamily: displayFamily,
                  fontSize: 17,
                  fontWeight: 800,
                }}
              >
                ✓ {item.right.tag}
              </span>
              <div
                style={{
                  fontFamily: displayFamily,
                  fontSize: 32,
                  fontWeight: 900,
                  color: ink,
                  lineHeight: 1.2,
                }}
              >
                {item.right.value}
              </div>
              {item.right.detail && (
                <div style={{ fontFamily: displayFamily, fontSize: 20, color: "#166534" }}>
                  {item.right.detail}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    if (item.type === "animated-metric") {
      const prog = interpolate(localFrame, [4, Math.round(1.0 * fps)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: CURVES.outExpo,
      });
      const val = item.fromValue + (item.toValue - item.fromValue) * prog;
      const formatted =
        item.decimals > 0
          ? val.toFixed(item.decimals)
          : Math.round(val).toLocaleString("id-ID");

      return (
        <div
          style={{
            position: "absolute",
            top: 165,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
            display: "grid",
            gridTemplateColumns: "0.85fr 1.15fr",
            gap: 16,
          }}
        >
          {/* Mini SaaS Calendar Card */}
          <div
            style={{
              borderRadius: 22,
              backgroundColor: "#FFFFFF",
              border: "1.5px solid rgba(17,24,39,0.09)",
              padding: 20,
              boxShadow: "0 12px 26px rgba(15,23,42,0.06)",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            <div style={{ fontFamily: displayFamily, fontSize: 18, fontWeight: 800, color: ink }}>
              {item.eyebrow || "Schedule"}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
              {Array.from({ length: 15 }).map((_, d) => {
                const activeDay = d === 12;
                return (
                  <div
                    key={d}
                    style={{
                      height: 32,
                      borderRadius: 8,
                      backgroundColor: activeDay ? emerald : "#F1F5F9",
                      color: activeDay ? "#FFFFFF" : muted,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 14,
                      fontWeight: 800,
                    }}
                  >
                    {d + 10}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Stacked Lavender-Tint KPI Stat Card */}
          <div
            style={{
              borderRadius: 22,
              backgroundColor: "#EEF2FF",
              border: "1.5px solid #C7D2FE",
              padding: "24px 26px",
              boxShadow: "0 14px 30px rgba(15,23,42,0.08)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 72,
                fontWeight: 900,
                color: ink,
                letterSpacing: "-0.03em",
                lineHeight: 1,
              }}
            >
              {item.prefix}
              {formatted}
              <span style={{ color: emerald }}>{item.suffix}</span>
            </div>
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 23,
                fontWeight: 700,
                color: "#4338CA",
                lineHeight: 1.25,
              }}
            >
              {item.label}
            </div>
          </div>
        </div>
      );
    }

    if (item.type === "cta-prompt") {
      // Glassmorphic Follow / Action Pill with Animated White Mouse Pointer Click!
      const cursorMove = interpolate(localFrame, [6, 22], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: CURVES.outExpo,
      });
      const clicked = localFrame >= 24;
      const clickScale = localFrame >= 23 && localFrame <= 27 ? 0.93 : 1.0;

      return (
        <div
          style={{
            position: "absolute",
            top: 220,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 18,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 780,
              borderRadius: 999,
              backgroundColor: "rgba(17, 24, 39, 0.9)",
              border: "1.5px solid rgba(255,255,255,0.16)",
              boxShadow: "0 20px 44px rgba(0,0,0,0.38)",
              padding: "18px 22px 18px 30px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              position: "relative",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span
                style={{
                  fontFamily: displayFamily,
                  fontSize: 28,
                  fontWeight: 900,
                  color: "#FFFFFF",
                }}
              >
                {item.keyword}
              </span>
              <span
                style={{
                  fontFamily: displayFamily,
                  fontSize: 20,
                  color: "#CBD5E1",
                }}
              >
                {item.actionLabel}
              </span>
            </div>
            <div
              style={{
                padding: "14px 28px",
                borderRadius: 999,
                backgroundColor: emerald,
                color: "#FFFFFF",
                fontFamily: displayFamily,
                fontSize: 24,
                fontWeight: 900,
                transform: `scale(${clickScale})`,
              }}
            >
              {clicked ? "✓ Done" : "Follow"}
            </div>
            {/* Animated Mouse Cursor Pointer */}
            <svg
              width="42"
              height="42"
              viewBox="0 0 24 24"
              style={{
                position: "absolute",
                right: 70 - (1 - cursorMove) * 140,
                bottom: -14 + (1 - cursorMove) * 60,
                filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.45))",
                transform: `scale(${clickScale})`,
              }}
            >
              <path
                d="M5 3l14 9-6.5 1.5L9.5 20 5 3z"
                fill="#FFFFFF"
                stroke="#111827"
                strokeWidth="1.5"
              />
            </svg>
          </div>
        </div>
      );
    }

    if (item.type === "floating-insight") {
      return (
        <div
          style={{
            position: "absolute",
            top: 175,
            left: SAFE_ZONE.left + 10,
            right: SAFE_ZONE.right + 10,
            opacity,
            transform: `translate3d(${shiftX}px, ${shiftY + drift}px, 0)`,
          }}
        >
          <div
            style={{
              borderRadius: 22,
              backgroundColor: "#FFFFFF",
              border: "1.5px solid rgba(17,24,39,0.09)",
              boxShadow: "0 18px 40px rgba(15,23,42,0.09)",
              padding: "28px 32px",
              display: "flex",
              alignItems: "flex-start",
              gap: 20,
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 16,
                backgroundColor: "#E8F8EC",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <IconGlyph name={item.icon || "Sparkles"} size={32} color={emerald} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {item.eyebrow && (
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 18,
                    fontWeight: 800,
                    color: emerald,
                    textTransform: "uppercase",
                    letterSpacing: "0.06em",
                  }}
                >
                  {item.eyebrow}
                </div>
              )}
              <div
                style={{
                  fontFamily: displayFamily,
                  fontSize: 38,
                  fontWeight: 900,
                  color: ink,
                  lineHeight: 1.15,
                }}
              >
                {item.title}
              </div>
              {item.subtitle && (
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 23,
                    color: muted,
                    lineHeight: 1.35,
                  }}
                >
                  {item.subtitle}
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    return null;
  }

  // =========================================================================
  // 3. APPLE-KEYNOTE (Apple Dark-Mode Keynote / Minimalist 2-Color Product UI)
  // =========================================================================
  if (effectiveStyle === "apple-keynote") {
    const blue = colors.accent;
    const slateCard = colors.surface || "#12151C";
    const hairline = "1px solid rgba(255,255,255,0.11)";
    const muted = colors.textMuted || "#8E96A4";
    const stepNum = String((index % 9) + 1).padStart(2, "0");

    const renderKeynoteHeader = (lead: string, bigBlue: string) => (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          marginBottom: 34,
          textAlign: "center",
        }}
      >
        <div style={{ display: "inline-flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              padding: "5px 14px",
              borderRadius: 999,
              backgroundColor: blue,
              color: "#FFFFFF",
              fontFamily: displayFamily,
              fontSize: 22,
              fontWeight: 800,
            }}
          >
            {stepNum}
          </span>
          {lead && (
            <span
              style={{
                fontFamily: displayFamily,
                fontSize: 28,
                fontWeight: 600,
                color: "#D8DCE3",
              }}
            >
              {lead}
            </span>
          )}
        </div>
        <div
          style={{
            fontFamily: displayFamily,
            fontSize: 64,
            fontWeight: 900,
            letterSpacing: "-0.03em",
            lineHeight: 1.05,
            color: blue,
          }}
        >
          {bigBlue}
        </div>
      </div>
    );

    if (item.type === "keyword-callout") {
      return (
        <div
          style={{
            position: "absolute",
            top: isSplit ? 360 : 210,
            left: SAFE_ZONE.left,
            right: SAFE_ZONE.right,
            opacity,
            transform: `translate3d(0, ${(1 - env.enter) * 24 + drift * 0.5}px, 0)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 12,
          }}
        >
          {item.eyebrow && (
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 28,
                fontWeight: 600,
                color: "#D8DCE3",
              }}
            >
              {item.eyebrow}
            </div>
          )}
          <div
            style={{
              fontFamily: displayFamily,
              fontSize: 82,
              fontWeight: 900,
              letterSpacing: "-0.035em",
              lineHeight: 1.02,
              color: blue,
              textShadow: "0 12px 40px rgba(0,0,0,0.5)",
            }}
          >
            {item.accentWord || item.primaryText}
          </div>
          {item.accentWord && item.primaryText !== item.accentWord && (
            <div
              style={{
                fontFamily: displayFamily,
                fontSize: 34,
                fontWeight: 600,
                color: "#FFFFFF",
                opacity: 0.92,
              }}
            >
              {item.primaryText}
            </div>
          )}
        </div>
      );
    }

    if (item.type === "process-flow") {
      // Apple Keynote Rules Checklist Card with Blue Circular Checkmarks & 2-Dot Swatch
      return (
        <div
          style={{
            position: "absolute",
            top: 340,
            left: SAFE_ZONE.left + 16,
            right: SAFE_ZONE.right + 16,
            opacity,
            transform: `translate3d(0, ${(1 - env.enter) * 24}px, 0)`,
          }}
        >
          {renderKeynoteHeader("Checklist", item.title || "Aturan")}
          <div
            style={{
              borderRadius: 24,
              backgroundColor: slateCard,
              border: hairline,
              boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              padding: "30px 34px",
              display: "flex",
              flexDirection: "column",
              gap: 20,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <span
                style={{
                  fontFamily: displayFamily,
                  fontSize: 18,
                  fontWeight: 800,
                  letterSpacing: "0.14em",
                  textTransform: "uppercase",
                  color: muted,
                }}
              >
                {(item.title || "ATURAN").toUpperCase()}
              </span>
              {/* Subtle 2-Color Discipline Swatch Dots */}
              <div style={{ display: "flex", gap: 6 }}>
                <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: blue }} />
                <span style={{ width: 12, height: 12, borderRadius: 999, backgroundColor: "#FFFFFF" }} />
              </div>
            </div>
            {item.steps.map((st, idx) => {
              const rowEnter = interpolate(
                localFrame,
                [idx * 7, idx * 7 + 14],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
              );
              return (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 18,
                    opacity: rowEnter,
                    transform: `translateY(${(1 - rowEnter) * 14}px)`,
                    paddingTop: idx > 0 ? 16 : 0,
                    borderTop: idx > 0 ? "1px solid rgba(255,255,255,0.06)" : "none",
                  }}
                >
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 999,
                      backgroundColor: blue,
                      color: "#FFFFFF",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 22,
                      fontWeight: 900,
                      flexShrink: 0,
                    }}
                  >
                    ✓
                  </div>
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: 32,
                      fontWeight: 700,
                      color: "#FFFFFF",
                      lineHeight: 1.2,
                    }}
                  >
                    {st.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (item.type === "comparison-card") {
      // Paired Dark Keynote Prohibition (×) vs Approval (✓) Card
      return (
        <div
          style={{
            position: "absolute",
            top: 340,
            left: SAFE_ZONE.left + 16,
            right: SAFE_ZONE.right + 16,
            opacity,
            transform: `translate3d(0, ${(1 - env.enter) * 24}px, 0)`,
          }}
        >
          {renderKeynoteHeader("Perbandingan", item.title || "Pilihan")}
          <div
            style={{
              borderRadius: 24,
              backgroundColor: slateCard,
              border: hairline,
              boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              padding: "30px 34px",
              display: "flex",
              flexDirection: "column",
              gap: 22,
            }}
          >
            {/* Left / Prohibition Row */}
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  color: "#8E96A4",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 24,
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                ×
              </div>
              <div>
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 16,
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: muted,
                  }}
                >
                  {item.left.tag}
                </div>
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 32,
                    fontWeight: 700,
                    color: "#C4CBD6",
                  }}
                >
                  {item.left.value}
                </div>
              </div>
            </div>

            <div style={{ height: 1, backgroundColor: "rgba(255,255,255,0.08)" }} />

            {/* Right / Recommended Row */}
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 999,
                  backgroundColor: blue,
                  color: "#FFFFFF",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 22,
                  fontWeight: 900,
                  flexShrink: 0,
                }}
              >
                ✓
              </div>
              <div>
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 16,
                    fontWeight: 800,
                    letterSpacing: "0.1em",
                    textTransform: "uppercase",
                    color: blue,
                  }}
                >
                  {item.right.tag}
                </div>
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 34,
                    fontWeight: 800,
                    color: "#FFFFFF",
                  }}
                >
                  {item.right.value}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    if (item.type === "animated-metric") {
      // Apple Preview 3-Option Strip (A / B / C) + Blue KPI Counter
      const prog = interpolate(localFrame, [4, Math.round(1.0 * fps)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: CURVES.outExpo,
      });
      const val = item.fromValue + (item.toValue - item.fromValue) * prog;
      const formatted =
        item.decimals > 0
          ? val.toFixed(item.decimals)
          : Math.round(val).toLocaleString("id-ID");

      return (
        <div
          style={{
            position: "absolute",
            top: 340,
            left: SAFE_ZONE.left + 16,
            right: SAFE_ZONE.right + 16,
            opacity,
            transform: `translate3d(0, ${(1 - env.enter) * 24}px, 0)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          {renderKeynoteHeader(item.eyebrow || "Ringkasan", `${item.prefix}${formatted}${item.suffix}`)}
          <div
            style={{
              width: "100%",
              display: "grid",
              gridTemplateColumns: "repeat(3, 1fr)",
              gap: 16,
            }}
          >
            {["A", "B", "C"].map((letter, idx) => {
              const active = idx === 1;
              return (
                <div
                  key={letter}
                  style={{
                    borderRadius: 20,
                    backgroundColor: active ? "rgba(10, 132, 255, 0.16)" : slateCard,
                    border: active ? `2px solid ${blue}` : hairline,
                    padding: "24px 16px",
                    minHeight: 220,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 12,
                    textAlign: "center",
                  }}
                >
                  <span
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 999,
                      backgroundColor: active ? blue : "rgba(255,255,255,0.1)",
                      color: "#FFFFFF",
                      fontFamily: displayFamily,
                      fontSize: 18,
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {letter}
                  </span>
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: active ? 24 : 20,
                      fontWeight: active ? 800 : 600,
                      color: active ? "#FFFFFF" : muted,
                      lineHeight: 1.25,
                    }}
                  >
                    {active ? item.label : `Option ${letter}`}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (item.type === "chat-sequence") {
      // Authentic Dark iMessage Prompt / AI Response Card
      return (
        <div
          style={{
            position: "absolute",
            top: 340,
            left: SAFE_ZONE.left + 16,
            right: SAFE_ZONE.right + 16,
            opacity,
            transform: `translate3d(0, ${(1 - env.enter) * 24}px, 0)`,
          }}
        >
          {renderKeynoteHeader("Interaksi", item.header || "Prompt")}
          <div
            style={{
              borderRadius: 24,
              backgroundColor: slateCard,
              border: hairline,
              boxShadow: "0 24px 60px rgba(0,0,0,0.55)",
              padding: "28px 30px",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {item.messages.map((m, idx) => {
              const mEnter = interpolate(
                localFrame,
                [idx * 10, idx * 10 + 14],
                [0, 1],
                { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
              );
              const isOut = m.sender === "out";
              return (
                <div
                  key={idx}
                  style={{
                    alignSelf: isOut ? "flex-end" : "flex-start",
                    maxWidth: "82%",
                    padding: "16px 22px",
                    borderRadius: 20,
                    backgroundColor: isOut ? blue : "#1E222A",
                    color: "#FFFFFF",
                    fontFamily: displayFamily,
                    fontSize: 26,
                    fontWeight: 600,
                    lineHeight: 1.3,
                    opacity: mEnter,
                    transform: `translateY(${(1 - mEnter) * 14}px)`,
                  }}
                >
                  {m.text}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    if (item.type === "floating-insight") {
      return (
        <div
          style={{
            position: "absolute",
            top: 360,
            left: SAFE_ZONE.left + 16,
            right: SAFE_ZONE.right + 16,
            opacity,
            transform: `translate3d(0, ${(1 - env.enter) * 24}px, 0)`,
          }}
        >
          {renderKeynoteHeader(item.eyebrow || "Prinsip", item.title)}
          {item.subtitle && (
            <div
              style={{
                borderRadius: 24,
                backgroundColor: slateCard,
                border: hairline,
                padding: "28px 32px",
                textAlign: "center",
                fontFamily: displayFamily,
                fontSize: 30,
                fontWeight: 600,
                color: "#E2E8F0",
                lineHeight: 1.35,
              }}
            >
              {item.subtitle}
            </div>
          )}
        </div>
      );
    }
  }

  return null;
};
