import React from "react";
import {
  Img,
  interpolate,
  interpolateColors,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type { GraphicOverlay, SceneSegment } from "../../schema/timeline.js";
import {
  CURVES,
  SAFE_ZONE,
  computeEnvelope,
  distanceDurationFrames,
  getRegisterMotion,
  livingDrift,
  reactOffsetFrames,
} from "../theme/motion.js";
import {
  hashSeedKey,
  type ResolvedEditingStyle,
  type VariationProfile,
} from "../theme/variation.js";
import { IconGlyph } from "./IconGlyph.js";
import { NewStyleGraphic } from "./NewStyleGraphics.js";

function getStageRegion(
  position: "top" | "upper-mid" | "lower-mid" | "center",
  isSplit: boolean,
  splitTopPx: number
): React.CSSProperties {
  if (isSplit) {
    const zoneTop = SAFE_ZONE.top - 12;
    const zoneHeight = Math.max(360, splitTopPx - zoneTop - 28);
    return {
      position: "absolute",
      top: zoneTop,
      left: 64,
      right: 64,
      height: zoneHeight,
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
    };
  }

  const topMap = {
    top: SAFE_ZONE.top + 28,
    "upper-mid": SAFE_ZONE.top + 92,
    "lower-mid": 1100,
    center: 620,
  };
  return {
    position: "absolute",
    top: topMap[position],
    left: 96,
    right: 96,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
  };
}

/** Format metric suffix so words like "Juta" automatically get a clean leading space ("5,3 Juta"). */
function formatMetricSuffix(suffix: string): string {
  if (!suffix) return "";
  if (/^[a-zA-Z]/.test(suffix) && suffix.length > 1) {
    return ` ${suffix}`;
  }
  return suffix;
}

export const MotionGraphicsLayer: React.FC<{
  graphics: GraphicOverlay[];
  activeScene: SceneSegment;
  brand: BrandKit;
  displayFamily: string;
  serifFamily: string;
  effectiveStyle: ResolvedEditingStyle;
  variation: VariationProfile;
}> = ({
  graphics,
  activeScene,
  brand,
  displayFamily,
  serifFamily,
  effectiveStyle,
  variation,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const motion = getRegisterMotion(brand.register);
  const isSplit = activeScene.layout === "editorial-split";
  const isMotionCanvas = effectiveStyle === "motion-canvas";
  const isDarkSpotlight = effectiveStyle === "dark-spotlight";
  const isPaperCollage = effectiveStyle === "paper-collage";
  const isSketchBoard = effectiveStyle === "sketch-board";
  const isDomeInfographic = effectiveStyle === "dome-infographic";
  const isDataCards = effectiveStyle === "data-cards";
  const splitTopPx = Math.round(SAFE_ZONE.height * brand.frameStyle.splitRatioTop);

  return (
    <>
      {graphics.map((item, graphicIdx) => {
        const startFrame = Math.round(item.startSec * fps);
        const endFrame = Math.max(startFrame + 6, Math.round(item.endSec * fps));
        const localFrame = frame - startFrame;
        const durationFrames = endFrame - startFrame;

        if (localFrame < 0 || localFrame > durationFrames) return null;

        // Dispatch dedicated renderers for the 3 original styles (Emerald Lime 2.5D, White SaaS Dashboard, Apple Dark Keynote)
        if (
          (effectiveStyle === "lime-kinetic" ||
            effectiveStyle === "saas-studio" ||
            effectiveStyle === "apple-keynote") &&
          item.type !== "chapter-pill"
        ) {
          const rendered = (
            <NewStyleGraphic
              key={item.id}
              item={item}
              index={graphicIdx}
              localFrame={localFrame}
              durationFrames={durationFrames}
              fps={fps}
              brand={brand}
              displayFamily={displayFamily}
              serifFamily={serifFamily}
              effectiveStyle={effectiveStyle}
              variation={variation}
              isSplit={isSplit}
            />
          );
          // Let standard chat/cta renderers handle types not overridden in lime-kinetic
          if (
            effectiveStyle !== "lime-kinetic" ||
            (item.type !== "chat-sequence" && item.type !== "cta-prompt")
          ) {
            if (effectiveStyle !== "saas-studio" || item.type !== "chat-sequence") {
              if (effectiveStyle !== "apple-keynote" || item.type !== "cta-prompt") {
                return rendered;
              }
            }
          }
        }

        // Per-item deterministic micro-variation (active only in generative mode)
        const itemTilt = variation.isGenerative
          ? (hashSeedKey(variation.seed, item.id) % 2 === 0 ? 1 : -1) *
            Math.abs(variation.cardTiltDeg || 1.8)
          : -2.0;

        // =====================================================================
        // DARK SPOTLIGHT NOIR OVERLAY ARCHITECTURE (Borderless 3-Tier Spotlight)
        // =====================================================================
        if (isDarkSpotlight && item.type !== "chapter-pill" && item.type !== "cta-prompt") {
          const enterFrames = Math.max(14, distanceDurationFrames(48, motion.weight, fps));
          const env = computeEnvelope({
            localFrame,
            durationFrames,
            enterFrames,
            enterEase: CURVES.outExpo,
            exitEase: CURVES.kitDrift,
          });
          const smoothExit = interpolate(
            localFrame,
            [Math.max(enterFrames, durationFrames - Math.round(0.45 * fps)), durationFrames],
            [0, 1],
            { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.kitDrift }
          );
          const drift = livingDrift(localFrame, fps, 2.8);
          const spotShiftX =
            variation.enterDirection === "left"
              ? (1 - env.enter) * -42
              : variation.enterDirection === "right"
                ? (1 - env.enter) * 42
                : 0;
          const spotShiftY =
            variation.enterDirection === "bottom" ? (1 - env.enter) * 38 : 0;

          let iconName = "Sparkles";
          let line1 = "";
          let line2Italic = "";
          let line3Heavy = "";

          if (item.type === "keyword-callout") {
            line1 = item.eyebrow ?? "";
            line2Italic = item.serifWord ?? "";
            line3Heavy = item.accentWord || item.primaryText;
            if (item.accentWord && item.primaryText !== item.accentWord) {
              line1 = item.primaryText;
            }
          } else if (item.type === "floating-insight") {
            iconName = item.icon || "Lightbulb";
            line1 = item.eyebrow ?? "";
            line2Italic = item.subtitle ?? "";
            line3Heavy = item.title;
          } else if (item.type === "animated-metric") {
            iconName = "TrendingUp";
            const cnt = interpolate(localFrame, [0, Math.round(1.1 * fps)], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: CURVES.outExpo,
            });
            const val = (item.fromValue + (item.toValue - item.fromValue) * cnt).toFixed(
              item.decimals
            );
            line1 = item.eyebrow ?? "";
            line2Italic = item.label;
            line3Heavy = `${item.prefix}${val}${formatMetricSuffix(item.suffix)}`;
          } else if (item.type === "comparison-card") {
            iconName = "Scale";
            line1 = item.title ?? `${item.left.tag} vs ${item.right.tag}`;
            line2Italic = item.left.value;
            line3Heavy = item.right.value;
          } else if (item.type === "process-flow") {
            iconName = item.steps[0]?.icon ?? "Layers";
            const durSec = Math.max(0.5, item.endSec - item.startSec);
            const activeStepIdx = Math.min(
              item.steps.length - 1,
              Math.floor((localFrame / (durSec * fps)) * item.steps.length)
            );
            line1 = item.title ?? `LANGKAH 0${activeStepIdx + 1}`;
            line2Italic = item.steps.map((s) => s.label).slice(0, 2).join(" → ");
            line3Heavy = item.steps[activeStepIdx]?.label ?? "";
          } else if (item.type === "chat-sequence") {
            iconName = "MessageCircle";
            line1 = item.header ?? "DIALOG";
            line2Italic = item.messages[0]?.text ?? "";
            line3Heavy =
              item.messages[item.messages.length - 1]?.text ??
              item.statusBadge ??
              "";
          }

          return (
            <div
              key={item.id}
              style={{
                position: "absolute",
                top: SAFE_ZONE.top + 88,
                left: 86,
                right: 86,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                textAlign: "center",
                gap: 16,
                opacity: Math.min(1, env.enter * 1.45) * (1 - smoothExit),
                transform: `translate3d(${spotShiftX.toFixed(1)}px, ${(spotShiftY + drift - smoothExit * 16).toFixed(1)}px, 0) scale(${(0.95 + env.enter * 0.05 - smoothExit * 0.025).toFixed(3)})`,
                zIndex: 8,
              }}
            >
              <div
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: 24,
                  backgroundColor: "rgba(255, 255, 255, 0.09)",
                  border: "1.5px solid rgba(255, 255, 255, 0.16)",
                  boxShadow: "0 18px 42px rgba(0,0,0,0.45)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 8,
                }}
              >
                <IconGlyph name={iconName} size={42} color="#FFFFFF" strokeWidth={2} />
              </div>

              {line1 && (
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 34,
                    fontWeight: 500,
                    letterSpacing: "0.01em",
                    color: "rgba(255, 255, 255, 0.72)",
                  }}
                >
                  {line1}
                </div>
              )}

              {line2Italic && (
                <div
                  style={{
                    fontFamily: serifFamily,
                    fontStyle: "italic",
                    fontSize: 64,
                    fontWeight: 600,
                    lineHeight: 1.06,
                    color: brand.colors.captionHighlight,
                    textShadow: "0 6px 26px rgba(0,0,0,0.7)",
                  }}
                >
                  {line2Italic}
                </div>
              )}

              {line3Heavy && (
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 94,
                    fontWeight: 900,
                    letterSpacing: "-0.04em",
                    lineHeight: 0.98,
                    color: "#FFFFFF",
                    textShadow: "0 10px 34px rgba(0,0,0,0.85)",
                  }}
                >
                  {line3Heavy.replace(/\.$/, "")}
                  <span style={{ color: brand.colors.accent }}>.</span>
                </div>
              )}
            </div>
          );
        }

        const collageFrameStyle: React.CSSProperties = isPaperCollage
          ? {
              border: "10px solid #FAF9F6",
              boxShadow: "0 24px 52px rgba(0,0,0,0.26)",
              transform: `rotate(${itemTilt.toFixed(1)}deg)`,
            }
          : isSketchBoard
            ? {
                border: `3px solid ${brand.colors.textPrimary}`,
                boxShadow: `${variation.sketchShadowSign * 10}px 10px 0px ${brand.colors.textPrimary}`,
              }
            : {};

        switch (item.type) {
          case "floating-insight": {
            const travelPx = 56;
            const enterFrames = Math.max(18, distanceDurationFrames(travelPx, motion.weight * 1.3, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: motion.exit,
            });
            const drift = livingDrift(localFrame, fps, motion.driftPx * 0.9);
            const y = (1 - env.enter) * travelPx - env.exit * 30 + drift;
            const cardScale = 0.94 + env.enter * 0.06 - env.exit * 0.04;
            const opacity = Math.min(1, env.enter * 1.55) * (1 - env.exit);
            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);

            // Staggered internal content reactions + alive icon breath + bottom progress hairline
            const titleIn = interpolate(
              localFrame - reactOffsetFrames(1, fps),
              [0, Math.max(6, enterFrames - 2)],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: motion.enterText }
            );
            const subIn = interpolate(
              localFrame - reactOffsetFrames(2, fps),
              [0, Math.max(6, enterFrames - 2)],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: motion.enterText }
            );
            const iconBreath = 1 + Math.sin((localFrame / fps) * 2.4) * 0.045;
            const holdProgress = Math.min(1, localFrame / Math.max(1, durationFrames));

            // DOME-INFOGRAPHIC ARCHITECTURE: Floating 3D-Bezel Smartphone UI Showcase!
            if (isDomeInfographic && isSplit) {
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: 175,
                    left: 0,
                    right: 0,
                    display: "flex",
                    justifyContent: "center",
                    opacity,
                    transform: `translate3d(0, ${y.toFixed(1)}px, 0) scale(${cardScale.toFixed(4)})`,
                  }}
                >
                  <div
                    style={{
                      width: 440,
                      height: 810,
                      borderRadius: 56,
                      backgroundColor: "#0F172A",
                      padding: 16,
                      boxShadow: `0 30px 70px rgba(0,0,0,0.26), 0 0 0 2px rgba(255,255,255,0.2)`,
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: "100%",
                        borderRadius: 42,
                        backgroundColor: brand.colors.surface,
                        overflow: "hidden",
                        display: "flex",
                        flexDirection: "column",
                        padding: "28px 26px",
                        gap: 20,
                      }}
                    >
                      {/* Phone Dynamic Pill Notch */}
                      <div
                        style={{
                          width: 112,
                          height: 24,
                          borderRadius: 99,
                          backgroundColor: "#0F172A",
                          alignSelf: "center",
                        }}
                      />
                      {/* App Header Banner */}
                      <div
                        style={{
                          padding: "24px 22px",
                          borderRadius: 24,
                          backgroundColor: brand.colors.accent,
                          color: brand.colors.accentText,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <span
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 18,
                              fontWeight: 800,
                              letterSpacing: "0.08em",
                              textTransform: "uppercase",
                              opacity: 0.85,
                            }}
                          >
                            {item.eyebrow ?? "SISTEM APP"}
                          </span>
                          <IconGlyph name={item.icon} size={26} color={brand.colors.accentText} />
                        </div>
                        <div
                          style={{
                            fontFamily: displayFamily,
                            fontSize: 34,
                            fontWeight: 800,
                            lineHeight: 1.12,
                          }}
                        >
                          {item.title}
                        </div>
                      </div>
                      {/* App Progress Module */}
                      <div
                        style={{
                          padding: "22px 20px",
                          borderRadius: 20,
                          backgroundColor: brand.colors.canvasBg,
                          border: `1.5px solid ${brand.colors.surfaceBorder}`,
                          display: "flex",
                          flexDirection: "column",
                          gap: 14,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", fontFamily: displayFamily, fontSize: 20, fontWeight: 700, color: brand.colors.textPrimary }}>
                          <span>Progres Harian</span>
                          <span style={{ color: brand.colors.accent }}>
                            {Math.round(35 + holdProgress * 55)}%
                          </span>
                        </div>
                        <div style={{ height: 14, borderRadius: 99, backgroundColor: brand.colors.accentSoft, overflow: "hidden" }}>
                          <div
                            style={{
                              height: "100%",
                              width: `${Math.round(35 + holdProgress * 55)}%`,
                              backgroundColor: brand.colors.accent,
                              borderRadius: 99,
                            }}
                          />
                        </div>
                        {item.subtitle && (
                          <div
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 22,
                              lineHeight: 1.35,
                              color: brand.colors.textMuted,
                              marginTop: 4,
                            }}
                          >
                            {item.subtitle}
                          </div>
                        )}
                      </div>
                      {/* Bottom App Action Tiles */}
                      <div style={{ marginTop: "auto", display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                        {["Sparkles", "Check", "TrendingUp"].map((ic) => (
                          <div
                            key={ic}
                            style={{
                              height: 78,
                              borderRadius: 18,
                              backgroundColor: brand.colors.accentSoft,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <IconGlyph name={ic} size={28} color={brand.colors.accent} />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  transform: `translate3d(0, ${y.toFixed(1)}px, 0) scale(${cardScale.toFixed(4)})`,
                  opacity,
                }}
              >
                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    gap: 24,
                    width: "100%",
                    maxWidth: 830,
                    padding: "28px 32px",
                    borderRadius: brand.frameStyle.cornerRadius,
                    backgroundColor: brand.colors.surface,
                    border: `1.5px solid ${brand.colors.surfaceBorder}`,
                    boxShadow: "0 20px 52px rgba(0,0,0,0.16)",
                    overflow: "hidden",
                    ...collageFrameStyle,
                  }}
                >
                  <div
                    style={{
                      width: 88,
                      height: 88,
                      flexShrink: 0,
                      borderRadius: Math.max(8, brand.frameStyle.cornerRadius - 4),
                      backgroundColor: brand.colors.accentSoft,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      overflow: "hidden",
                      transform: `scale(${iconBreath.toFixed(3)})`,
                    }}
                  >
                    {item.imagePath ? (
                      <Img
                        src={item.imagePath}
                        style={{ width: "86%", height: "86%", objectFit: "contain" }}
                      />
                    ) : (
                      <IconGlyph
                        name={item.icon}
                        size={40}
                        color={brand.colors.accent}
                        strokeWidth={2.0}
                      />
                    )}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                    {item.eyebrow && (
                      <span
                        style={{
                          fontFamily: displayFamily,
                          fontSize: 20,
                          fontWeight: 800,
                          letterSpacing: "0.09em",
                          textTransform: "uppercase",
                          color: brand.colors.accent,
                        }}
                      >
                        {item.eyebrow}
                      </span>
                    )}
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 38,
                        fontWeight: 800,
                        letterSpacing: "-0.02em",
                        lineHeight: 1.12,
                        color: brand.colors.textPrimary,
                        opacity: titleIn,
                        transform: `translate3d(0, ${((1 - titleIn) * 14).toFixed(1)}px, 0)`,
                      }}
                    >
                      {item.title}
                    </span>
                    {item.subtitle && (
                      <span
                        style={{
                          fontFamily: displayFamily,
                          fontSize: 25,
                          fontWeight: 500,
                          lineHeight: 1.3,
                          color: brand.colors.textMuted,
                          opacity: subIn,
                          transform: `translate3d(0, ${((1 - subIn) * 12).toFixed(1)}px, 0)`,
                        }}
                      >
                        {item.subtitle}
                      </span>
                    )}
                  </div>

                  {/* Sleek living accent progress hairline along bottom edge */}
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      bottom: 0,
                      height: 4,
                      width: `${(holdProgress * 100).toFixed(1)}%`,
                      backgroundColor: brand.colors.accent,
                      opacity: 0.85,
                    }}
                  />
                </div>
              </div>
            );
          }

          case "process-flow": {
            const enterFrames = Math.max(18, distanceDurationFrames(64, motion.weight * 1.3, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: motion.exit,
            });
            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);

            // Spread step activations using exact durationSec math matching director.ts SFX cues
            const stepCount = item.steps.length;
            const durSec = Math.max(0.5, item.endSec - item.startSec);
            const spreadSec = Math.max(1.1, durSec * 0.58);
            const stepIntervalFrames = Math.max(
              1,
              Math.round((spreadSec / Math.max(1, stepCount)) * fps)
            );
            const transitionFrames = Math.max(8, Math.round(0.32 * fps));

            // DOME-INFOGRAPHIC ARCHITECTURE: Radial Hub-and-Spoke SISTEM Network Diagram!
            if (isDomeInfographic && isSplit) {
              const drift = livingDrift(localFrame, fps, 2.5);
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: 190,
                    left: 64,
                    right: 64,
                    height: 820,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 36,
                    opacity: 1 - env.exit,
                    transform: `translate3d(0, ${(drift - env.exit * 24).toFixed(1)}px, 0)`,
                  }}
                >
                  {/* Central Hub Node */}
                  <div
                    style={{
                      padding: "22px 44px",
                      borderRadius: 999,
                      backgroundColor: brand.colors.accent,
                      color: brand.colors.accentText,
                      boxShadow: `0 18px 46px ${brand.colors.accentSoft}`,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 16,
                      transform: `scale(${(0.9 + env.enter * 0.1).toFixed(3)})`,
                    }}
                  >
                    <IconGlyph name="Sparkles" size={32} color={brand.colors.accentText} />
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 34,
                        fontWeight: 800,
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                      }}
                    >
                      {item.title ?? "SISTEM JARINGAN"}
                    </span>
                  </div>

                  {/* Dashed Connector Stem */}
                  <div
                    style={{
                      width: "74%",
                      height: 3,
                      borderTop: `3.5px dashed ${brand.colors.accent}`,
                      opacity: 0.55,
                    }}
                  />

                  {/* Distributed Outer Nodes */}
                  <div
                    style={{
                      width: "100%",
                      display: "grid",
                      gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))`,
                      gap: 20,
                    }}
                  >
                    {item.steps.map((step, idx) => {
                      const stepOffsetSec =
                        step.revealOffsetSec ??
                        (idx * spreadSec) / Math.max(1, stepCount);
                      const delay = Math.round(stepOffsetSec * fps);
                      const sEnter = interpolate(
                        localFrame - delay,
                        [0, enterFrames],
                        [0, 1],
                        { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                      );
                      return (
                        <div
                          key={`${item.id}-node-${idx}`}
                          style={{
                            padding: "28px 20px",
                            borderRadius: 24,
                            backgroundColor: brand.colors.surface,
                            border: `2.5px solid ${brand.colors.accent}`,
                            boxShadow: "0 16px 38px rgba(0,0,0,0.1)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            textAlign: "center",
                            gap: 14,
                            opacity: Math.min(1, sEnter * 1.4),
                            transform: `translate3d(0, ${((1 - sEnter) * 44).toFixed(1)}px, 0) scale(${(0.92 + sEnter * 0.08).toFixed(3)})`,
                          }}
                        >
                          <div
                            style={{
                              width: 68,
                              height: 68,
                              borderRadius: 20,
                              backgroundColor: brand.colors.accentSoft,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <IconGlyph
                              name={step.icon ?? "Store"}
                              size={34}
                              color={brand.colors.accent}
                            />
                          </div>
                          <div
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 26,
                              fontWeight: 800,
                              color: brand.colors.textPrimary,
                              lineHeight: 1.18,
                            }}
                          >
                            {step.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            // DATA-CARDS ARCHITECTURE: Segmented Bar Meter Matrix Cards!
            if (isDataCards && isSplit) {
              const drift = livingDrift(localFrame, fps, 2.2);
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: 195,
                    left: 72,
                    right: 72,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 22,
                    opacity: 1 - env.exit,
                    transform: `translate3d(0, ${(drift - env.exit * 24).toFixed(1)}px, 0)`,
                  }}
                >
                  <div
                    style={{
                      padding: "12px 32px",
                      borderRadius: 999,
                      backgroundColor: brand.colors.accent,
                      color: brand.colors.accentText,
                      fontFamily: displayFamily,
                      fontSize: 24,
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      boxShadow: "0 12px 26px rgba(0,0,0,0.16)",
                    }}
                  >
                    {item.title ?? "PATOKAN UTAMA"}
                  </div>

                  {item.steps.map((step, idx) => {
                    const stepOffsetSec =
                      step.revealOffsetSec ??
                      (idx * spreadSec) / Math.max(1, stepCount);
                    const delay = Math.round(stepOffsetSec * fps);
                    const sEnter = interpolate(
                      localFrame - delay,
                      [0, enterFrames],
                      [0, 1],
                      { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                    );
                    const totalBars = 8;
                    const filledTarget = Math.min(totalBars, 3 + idx * 2);
                    const filledNow = Math.round(filledTarget * sEnter);

                    return (
                      <div
                        key={`${item.id}-meter-${idx}`}
                        style={{
                          width: "100%",
                          padding: "26px 32px",
                          borderRadius: 26,
                          backgroundColor: brand.colors.surface,
                          border: `2px solid ${brand.colors.surfaceBorder}`,
                          boxShadow: "0 18px 42px rgba(0,0,0,0.1)",
                          display: "flex",
                          alignItems: "center",
                          gap: 24,
                          opacity: Math.min(1, sEnter * 1.4),
                          transform: `translate3d(0, ${((1 - sEnter) * 34).toFixed(1)}px, 0)`,
                        }}
                      >
                        <div
                          style={{
                            width: 78,
                            height: 78,
                            borderRadius: 999,
                            backgroundColor: brand.colors.accentSoft,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <IconGlyph name={step.icon ?? "Users"} size={36} color={brand.colors.accent} />
                        </div>

                        <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12 }}>
                          <div
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 30,
                              fontWeight: 800,
                              color: brand.colors.textPrimary,
                            }}
                          >
                            {step.label}
                          </div>
                          {/* Segmented Vertical Pill Meter Bars */}
                          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                            {Array.from({ length: totalBars }).map((_, bIdx) => (
                              <div
                                key={bIdx}
                                style={{
                                  width: 24,
                                  height: 44,
                                  borderRadius: 8,
                                  backgroundColor:
                                    bIdx < filledNow
                                      ? brand.colors.accent
                                      : "transparent",
                                  border: `2.5px solid ${
                                    bIdx < filledNow
                                      ? brand.colors.accent
                                      : brand.colors.surfaceBorder
                                  }`,
                                }}
                              />
                            ))}
                          </div>
                        </div>

                        <div
                          style={{
                            fontFamily: displayFamily,
                            fontSize: 38,
                            fontWeight: 900,
                            color: brand.colors.accent,
                            fontVariantNumeric: "tabular-nums",
                            flexShrink: 0,
                          }}
                        >
                          0{idx + 1}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // MOTION-CANVAS ARCHITECTURE: Full-screen 9:16 Tall Vertical Multi-Column Board!
            if (isMotionCanvas && isSplit) {
              const drift = livingDrift(localFrame, fps, motion.driftPx * 0.7);
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: 235,
                    left: 68,
                    right: 68,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 28,
                    opacity: 1 - env.exit,
                    transform: `translate3d(0, ${(drift - env.exit * 28).toFixed(1)}px, 0)`,
                  }}
                >
                  {item.title && (
                    <div
                      style={{
                        padding: "10px 26px",
                        borderRadius: 999,
                        backgroundColor: brand.colors.surface,
                        border: `1.5px solid ${brand.colors.surfaceBorder}`,
                        fontFamily: displayFamily,
                        fontSize: 24,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: brand.colors.textPrimary,
                      }}
                    >
                      {item.title}
                    </div>
                  )}

                  <div
                    style={{
                      width: "100%",
                      display: "grid",
                      gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))`,
                      gap: 20,
                    }}
                  >
                    {item.steps.map((step, idx) => {
                      const stepOffsetSec =
                        step.revealOffsetSec ??
                        (idx * spreadSec) / Math.max(1, stepCount);
                      const delay = Math.round(stepOffsetSec * fps);
                      const sEnter = interpolate(
                        localFrame - delay,
                        [0, enterFrames],
                        [0, 1],
                        {
                          extrapolateLeft: "clamp",
                          extrapolateRight: "clamp",
                          easing: CURVES.outExpo,
                        }
                      );
                      const isHighlightCol = idx === variation.columnHighlightIndex;
                      const isPrimaryCol = !isHighlightCol && idx === (variation.columnHighlightIndex === 1 ? 0 : 1);
                      const activeNow = localFrame >= delay;
                      const bg = isHighlightCol
                        ? "#FFFFFF"
                        : isPrimaryCol
                          ? brand.colors.accent
                          : brand.colors.surface;
                      const fg = isHighlightCol
                        ? "#0F172A"
                        : isPrimaryCol
                          ? brand.colors.accentText
                          : brand.colors.textMuted;

                      return (
                        <div
                          key={`${item.id}-col-${idx}`}
                          style={{
                            height: 600,
                            borderRadius: Math.max(20, brand.frameStyle.cornerRadius),
                            backgroundColor: bg,
                            border: `2px solid ${
                              isHighlightCol
                                ? "#FFFFFF"
                                : isPrimaryCol
                                  ? brand.colors.accent
                                  : brand.colors.surfaceBorder
                            }`,
                            boxShadow: isHighlightCol
                              ? "0 28px 64px rgba(0,0,0,0.28)"
                              : "0 16px 36px rgba(0,0,0,0.18)",
                            padding: "42px 24px",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "flex-start",
                            gap: 24,
                            opacity: activeNow ? Math.min(1, sEnter * 1.4) : 0.18,
                            transform: `translate3d(0, ${((1 - sEnter) * 64).toFixed(1)}px, 0) scale(${(0.93 + sEnter * 0.07).toFixed(3)})`,
                          }}
                        >
                          <div
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: 20,
                              backgroundColor: isHighlightCol
                                ? brand.colors.accentSoft
                                : isPrimaryCol
                                  ? "rgba(255,255,255,0.2)"
                                  : brand.colors.canvasBg,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <IconGlyph
                              name={step.icon ?? "Sparkles"}
                              size={36}
                              color={isHighlightCol ? brand.colors.accent : fg}
                              strokeWidth={2.2}
                            />
                          </div>
                          <div
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 30,
                              fontWeight: 800,
                              lineHeight: 1.18,
                              textAlign: "center",
                              textTransform: "uppercase",
                              letterSpacing: "-0.01em",
                              color: fg,
                            }}
                          >
                            {step.label}
                          </div>
                          <div
                            style={{
                              marginTop: "auto",
                              fontFamily: displayFamily,
                              fontSize: 64,
                              fontWeight: 800,
                              opacity: 0.14,
                              color: fg,
                            }}
                          >
                            0{idx + 1}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  gap: 18,
                  opacity: 1 - env.exit,
                  transform: `translate3d(0, ${(-env.exit * 24).toFixed(1)}px, 0)`,
                }}
              >
                {item.title && (
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: 24,
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: isSplit ? brand.colors.textMuted : "#FFFFFF",
                      WebkitTextStroke: isSplit
                        ? "0px transparent"
                        : "3.5px rgba(10, 12, 16, 0.9)",
                      paintOrder: "stroke fill",
                      textShadow: isSplit ? "none" : "0 3px 12px rgba(0,0,0,0.7)",
                    }}
                  >
                    {item.title}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 14,
                    width: "100%",
                    maxWidth: 830,
                  }}
                >
                  {item.steps.map((step, idx) => {
                    const revealStart =
                      step.revealOffsetSec != null
                        ? Math.round(step.revealOffsetSec * fps)
                        : idx * stepIntervalFrames;
                    const stepFrame = localFrame - revealStart;
                    const stepEnter = interpolate(
                      stepFrame,
                      [0, enterFrames],
                      [0, 1],
                      {
                        extrapolateLeft: "clamp",
                        extrapolateRight: "clamp",
                        easing: CURVES.outExpo,
                      }
                    );

                    // Continuously interpolated active focus [0..1] — synced identically to SFX cues
                    const activeStart = revealStart;
                    const nextStart =
                      idx + 1 < stepCount
                        ? item.steps[idx + 1].revealOffsetSec != null
                          ? Math.round((item.steps[idx + 1].revealOffsetSec as number) * fps)
                          : (idx + 1) * stepIntervalFrames
                        : durationFrames;
                    const isLastStep = idx === stepCount - 1;
                    const enterActive = interpolate(
                      localFrame,
                      [activeStart, activeStart + transitionFrames],
                      [0, 1],
                      { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                    );
                    const leaveActive = isLastStep
                      ? 0
                      : interpolate(
                          localFrame,
                          [nextStart, nextStart + transitionFrames],
                          [0, 1],
                          { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                        );
                    const activeBlend = Math.max(0, Math.min(1, enterActive * (1 - leaveActive)));

                    const bgColor = interpolateColors(
                      activeBlend,
                      [0, 1],
                      [brand.colors.surface, brand.colors.accent]
                    );
                    const labelColor = interpolateColors(
                      activeBlend,
                      [0, 1],
                      [brand.colors.textPrimary, brand.colors.accentText]
                    );
                    const iconColor = interpolateColors(
                      activeBlend,
                      [0, 1],
                      [brand.colors.accent, brand.colors.accentText]
                    );

                    const stepFloat = livingDrift(localFrame + idx * 11, fps, 2.5);
                    const smoothScale =
                      (0.94 + stepEnter * 0.06) * (1 + activeBlend * 0.022);

                    return (
                      <div
                        key={`${item.id}-step-${idx}`}
                        style={{
                          position: "relative",
                          display: "flex",
                          alignItems: "center",
                          gap: 18,
                          padding: "22px 26px",
                          borderRadius: brand.frameStyle.cornerRadius,
                          backgroundColor: bgColor,
                          border: `2px solid ${
                            activeBlend > 0.4
                              ? brand.colors.accent
                              : brand.colors.surfaceBorder
                          }`,
                          boxShadow: `0 ${Math.round(10 + activeBlend * 10)}px ${Math.round(24 + activeBlend * 18)}px rgba(0,0,0,${(0.08 + activeBlend * 0.11).toFixed(3)})`,
                          transform: `translate3d(${((1 - stepEnter) * 52).toFixed(1)}px, ${stepFloat.toFixed(1)}px, 0) scale(${smoothScale.toFixed(4)})`,
                          opacity: Math.min(1, stepEnter * 1.6),
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: Math.max(6, brand.frameStyle.cornerRadius - 6),
                            backgroundColor:
                              activeBlend > 0.5
                                ? "rgba(255,255,255,0.22)"
                                : brand.colors.accentSoft,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <IconGlyph
                            name={step.icon ?? (isLastStep ? "Check" : "ArrowRight")}
                            size={26}
                            color={iconColor}
                          />
                        </div>
                        <span
                          style={{
                            fontFamily: displayFamily,
                            fontSize: 32,
                            fontWeight: 800,
                            letterSpacing: "-0.015em",
                            color: labelColor,
                            flex: 1,
                          }}
                        >
                          {step.label}
                        </span>
                        <span
                          style={{
                            fontFamily: displayFamily,
                            fontSize: 20,
                            fontWeight: 800,
                            opacity: 0.45 + activeBlend * 0.45,
                            color: labelColor,
                          }}
                        >
                          0{idx + 1}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          }

          case "animated-metric": {
            const enterFrames = Math.max(18, distanceDurationFrames(48, motion.weight * 1.3, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: motion.exit,
            });
            const rollEnd = Math.max(
              enterFrames + 12,
              Math.round(durationFrames * 0.58)
            );
            const rollProgress = interpolate(localFrame, [2, rollEnd], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: CURVES.outExpo,
            });
            const currentVal =
              item.fromValue + (item.toValue - item.fromValue) * rollProgress;
            const formatted =
              item.decimals > 0
                ? currentVal.toFixed(item.decimals).replace(".", ",")
                : Math.round(currentVal).toLocaleString("id-ID");

            const barWidthPct = interpolate(localFrame, [4, rollEnd + 6], [0, 100], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: CURVES.kitReveal,
            });
            const numberScale = interpolate(rollProgress, [0, 0.85, 1], [0.92, 1.03, 1.0]);

            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);
            const drift = livingDrift(localFrame, fps, motion.driftPx * 0.8);

            // DATA-CARDS ARCHITECTURE: Full-Screen Visual Multiplier / Breakdown Stack!
            if (isDataCards && isSplit) {
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 34,
                    padding: "0 72px 160px",
                    opacity: Math.min(1, env.enter * 1.45) * (1 - env.exit),
                    transform: `translate3d(0, ${(drift - env.exit * 24).toFixed(1)}px, 0)`,
                  }}
                >
                  {/* Top White Pill */}
                  <div
                    style={{
                      padding: "18px 44px",
                      borderRadius: 999,
                      backgroundColor: brand.colors.surface,
                      border: `2px solid ${brand.colors.surfaceBorder}`,
                      boxShadow: "0 18px 44px rgba(0,0,0,0.1)",
                      fontFamily: displayFamily,
                      fontSize: 42,
                      fontWeight: 800,
                      color: brand.colors.textPrimary,
                    }}
                  >
                    {item.eyebrow ?? "SIMULASI HITUNG"}
                  </div>

                  {/* 3 Side-by-Side Visual Multiplier Blocks */}
                  <div
                    style={{
                      width: "100%",
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr 1fr",
                      gap: 20,
                    }}
                  >
                    {[1, 2, 3].map((unit, uIdx) => {
                      const uEnter = interpolate(
                        localFrame - uIdx * 6,
                        [0, 16],
                        [0, 1],
                        { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                      );
                      return (
                        <div
                          key={unit}
                          style={{
                            padding: "30px 18px",
                            borderRadius: 24,
                            backgroundColor: brand.colors.accent,
                            color: brand.colors.accentText,
                            boxShadow: "0 18px 36px rgba(0,0,0,0.16)",
                            textAlign: "center",
                            opacity: Math.min(1, uEnter * 1.4),
                            transform: `translate3d(0, ${((1 - uEnter) * 38).toFixed(1)}px, 0) scale(${(0.92 + uEnter * 0.08).toFixed(3)})`,
                          }}
                        >
                          <div style={{ fontFamily: displayFamily, fontSize: 38, fontWeight: 900 }}>
                            {item.prefix}
                            {(item.toValue / 3).toFixed(item.decimals)}
                            {formatMetricSuffix(item.suffix)}
                          </div>
                          <div style={{ fontFamily: displayFamily, fontSize: 21, opacity: 0.82, marginTop: 6, fontWeight: 600 }}>
                            tahap {unit}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Giant Payoff Sum */}
                  <div style={{ textAlign: "center", marginTop: 10 }}>
                    <div
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 36,
                        fontWeight: 700,
                        color: brand.colors.textPrimary,
                        marginBottom: 8,
                      }}
                    >
                      {item.label}
                    </div>
                    <div
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 128,
                        fontWeight: 900,
                        letterSpacing: "-0.04em",
                        lineHeight: 0.98,
                        color: brand.colors.accent,
                        fontVariantNumeric: "tabular-nums",
                        transform: `scale(${numberScale.toFixed(3)})`,
                      }}
                    >
                      {item.prefix}
                      {formatted}
                      {formatMetricSuffix(item.suffix)}
                    </div>
                  </div>
                </div>
              );
            }

            // MOTION-CANVAS ARCHITECTURE: Full-screen Ascending 3-Step Podium + Tilted Spotlight Card!
            if (isMotionCanvas && isSplit) {
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    inset: 0,
                    opacity: Math.min(1, env.enter * 1.45) * (1 - env.exit),
                    pointerEvents: "none",
                  }}
                >
                  {/* Upper Headline + Tilted Accent Ribbon */}
                  {item.eyebrow && (
                    <div
                      style={{
                        position: "absolute",
                        top: 195,
                        left: 72,
                        right: 72,
                        display: "flex",
                        justifyContent: "center",
                        alignItems: "center",
                        gap: 14,
                        flexWrap: "wrap",
                        transform: `translate3d(0, ${((1 - env.enter) * 28).toFixed(1)}px, 0)`,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: displayFamily,
                          fontSize: 48,
                          fontWeight: 800,
                          color: brand.colors.textPrimary,
                          letterSpacing: "-0.02em",
                        }}
                      >
                        {item.eyebrow}
                      </span>
                      <span
                        style={{
                          fontFamily: serifFamily,
                          fontStyle: "italic",
                          fontSize: 54,
                          fontWeight: 700,
                          color: brand.colors.accentText,
                          backgroundColor: brand.colors.accent,
                          padding: "4px 24px 8px",
                          borderRadius: 14,
                          transform: "rotate(-2deg)",
                          boxShadow: "0 14px 32px rgba(0,0,0,0.28)",
                        }}
                      >
                        {item.prefix}
                        {formatted}
                        {formatMetricSuffix(item.suffix)}
                      </span>
                    </div>
                  )}

                  {/* Tilted Spotlight Document Card */}
                  <div
                    style={{
                      position: "absolute",
                      top: 345,
                      left: 130,
                      right: 130,
                      padding: "40px 46px",
                      borderRadius: Math.max(20, brand.frameStyle.cornerRadius),
                      backgroundColor: "#FFFFFF",
                      color: "#0F172A",
                      boxShadow: "0 30px 72px rgba(0,0,0,0.34)",
                      transform: `translate3d(0, ${((1 - env.enter) * 48 + drift).toFixed(1)}px, 0) rotate(${itemTilt.toFixed(1)}deg) scale(${numberScale.toFixed(3)})`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 14,
                      zIndex: 4,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontFamily: displayFamily,
                        fontSize: 21,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: "#64748B",
                      }}
                    >
                      <span>{item.eyebrow ?? "DATA UTAMA"}</span>
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 999,
                          backgroundColor: brand.colors.accent,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 94,
                        fontWeight: 800,
                        letterSpacing: "-0.04em",
                        lineHeight: 1.0,
                        color: "#0F172A",
                        fontVariantNumeric: "tabular-nums",
                      }}
                    >
                      {item.prefix}
                      {formatted}
                      <span style={{ color: brand.colors.accent }}>
                        {formatMetricSuffix(item.suffix)}
                      </span>
                    </div>
                    <div
                      style={{
                        width: "100%",
                        borderTop: "2.5px dashed rgba(15, 23, 42, 0.16)",
                        margin: "6px 0",
                      }}
                    />
                    <div
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 28,
                        fontWeight: 600,
                        color: "#475569",
                      }}
                    >
                      {item.label}
                    </div>
                  </div>

                  {/* Ascending 3-Step Podium Blocks rising from bottom */}
                  <div
                    style={{
                      position: "absolute",
                      left: 56,
                      right: 56,
                      bottom: 0,
                      height: 820,
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr 1fr",
                      alignItems: "end",
                      gap: 14,
                      zIndex: 1,
                    }}
                  >
                    {[
                      { num: "1", h: 360, delay: 4, hi: false },
                      { num: "2", h: 520, delay: 10, hi: false },
                      { num: "3", h: 690, delay: 16, hi: true },
                    ].map((st) => {
                      const rise = interpolate(
                        localFrame - st.delay,
                        [0, 22],
                        [0, 1],
                        {
                          extrapolateLeft: "clamp",
                          extrapolateRight: "clamp",
                          easing: CURVES.outExpo,
                        }
                      );
                      return (
                        <div
                          key={st.num}
                          style={{
                            height: st.h,
                            borderTopLeftRadius: 20,
                            borderTopRightRadius: 20,
                            backgroundColor: st.hi
                              ? brand.colors.accentSoft
                              : brand.colors.surface,
                            borderTop: `5px solid ${
                              st.hi ? brand.colors.accent : brand.colors.surfaceBorder
                            }`,
                            borderLeft: `1.5px solid ${brand.colors.surfaceBorder}`,
                            borderRight: `1.5px solid ${brand.colors.surfaceBorder}`,
                            transform: `translate3d(0, ${((1 - rise) * 240).toFixed(1)}px, 0)`,
                            paddingTop: 28,
                            display: "flex",
                            justifyContent: "center",
                          }}
                        >
                          <span
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 78,
                              fontWeight: 800,
                              color: st.hi
                                ? brand.colors.accent
                                : brand.colors.textMuted,
                              opacity: st.hi ? 0.5 : 0.25,
                            }}
                          >
                            {st.num}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  transform: `translate3d(0, ${((1 - env.enter) * 38 - env.exit * 24 + drift).toFixed(1)}px, 0)`,
                  opacity: Math.min(1, env.enter * 1.5) * (1 - env.exit),
                }}
              >
                <div
                  style={{
                    padding: "34px 48px",
                    minWidth: 560,
                    maxWidth: 810,
                    borderRadius: brand.frameStyle.cornerRadius,
                    backgroundColor: brand.colors.surface,
                    border: `1.5px solid ${brand.colors.surfaceBorder}`,
                    boxShadow: "0 22px 54px rgba(0,0,0,0.16)",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 10,
                    ...collageFrameStyle,
                  }}
                >
                  {item.eyebrow && (
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 21,
                        fontWeight: 800,
                        letterSpacing: "0.09em",
                        textTransform: "uppercase",
                        color: brand.colors.textMuted,
                      }}
                    >
                      {item.eyebrow}
                    </span>
                  )}
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: 96,
                      fontWeight: 800,
                      letterSpacing: "-0.04em",
                      lineHeight: 1.02,
                      color: brand.colors.accent,
                      fontVariantNumeric: "tabular-nums",
                      transform: `scale(${numberScale.toFixed(3)})`,
                    }}
                  >
                    {item.prefix}
                    {formatted}
                    {formatMetricSuffix(item.suffix)}
                  </div>
                  {/* Animated accent bar sweeping under metric */}
                  <div
                    style={{
                      width: "70%",
                      height: 5,
                      borderRadius: 999,
                      backgroundColor: brand.colors.accentSoft,
                      overflow: "hidden",
                      margin: "2px 0 4px",
                    }}
                  >
                    <div
                      style={{
                        height: "100%",
                        width: `${barWidthPct.toFixed(1)}%`,
                        backgroundColor: brand.colors.accent,
                      }}
                    />
                  </div>
                  <span
                    style={{
                      fontFamily: serifFamily,
                      fontStyle: "italic",
                      fontSize: 36,
                      fontWeight: 600,
                      color: brand.colors.textPrimary,
                      textAlign: "center",
                    }}
                  >
                    {item.label}
                  </span>
                </div>
              </div>
            );
          }

          case "comparison-card": {
            const enterFrames = Math.max(18, distanceDurationFrames(58, motion.weight * 1.3, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: motion.exit,
            });
            const durSec = Math.max(0.5, item.endSec - item.startSec);
            const rightStart = Math.round(Math.max(0.25, durSec * 0.24) * fps);
            const rightEnter = interpolate(
              localFrame - rightStart,
              [0, enterFrames],
              [0, 1],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: CURVES.outExpo,
              }
            );
            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);
            const leftFloat = livingDrift(localFrame, fps, 2.5);
            const rightFloat = livingDrift(localFrame + 16, fps, 3.2);

            // DATA-CARDS ARCHITECTURE: Interactive UI Selection Toggle (Muted Left vs Active Checked Right!)
            if (isDataCards && isSplit) {
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: 230,
                    left: 72,
                    right: 72,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 32,
                    opacity: 1 - env.exit,
                    transform: `translate3d(0, ${(-env.exit * 24).toFixed(1)}px, 0)`,
                  }}
                >
                  {item.title && (
                    <div
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 40,
                        fontWeight: 800,
                        color: brand.colors.textPrimary,
                      }}
                    >
                      {item.title}
                    </div>
                  )}

                  <div
                    style={{
                      width: "100%",
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 28,
                    }}
                  >
                    {/* Muted Disabled Option */}
                    <div
                      style={{
                        padding: "46px 28px",
                        borderRadius: 28,
                        backgroundColor: brand.colors.canvasBg,
                        border: `2px solid ${brand.colors.surfaceBorder}`,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        textAlign: "center",
                        gap: 18,
                        opacity: 0.48 * Math.min(1, env.enter * 1.4),
                        transform: `translate3d(0, ${(leftFloat + (1 - env.enter) * 32).toFixed(1)}px, 0)`,
                      }}
                    >
                      <IconGlyph name="FileText" size={62} color={brand.colors.textMuted} />
                      <div style={{ fontFamily: displayFamily, fontSize: 34, fontWeight: 800, color: brand.colors.textMuted }}>
                        {item.left.tag}
                      </div>
                      <div style={{ fontFamily: displayFamily, fontSize: 24, color: brand.colors.textMuted }}>
                        {item.left.value}
                      </div>
                    </div>

                    {/* Selected Active Option with Top-Right Checkmark Badge */}
                    <div
                      style={{
                        position: "relative",
                        padding: "46px 28px",
                        borderRadius: 28,
                        backgroundColor: brand.colors.surface,
                        border: `4px solid ${brand.colors.accent}`,
                        boxShadow: "0 24px 56px rgba(0,0,0,0.16)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        textAlign: "center",
                        gap: 18,
                        opacity: Math.min(1, rightEnter * 1.5),
                        transform: `translate3d(0, ${(rightFloat + (1 - rightEnter) * 40).toFixed(1)}px, 0) scale(${(0.94 + rightEnter * 0.06).toFixed(3)})`,
                      }}
                    >
                      {/* Circular Accent Check Badge */}
                      <div
                        style={{
                          position: "absolute",
                          top: -22,
                          right: -18,
                          width: 60,
                          height: 60,
                          borderRadius: 999,
                          backgroundColor: brand.colors.accent,
                          color: brand.colors.accentText,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 10px 24px rgba(0,0,0,0.22)",
                        }}
                      >
                        <IconGlyph name="Check" size={32} color={brand.colors.accentText} strokeWidth={3} />
                      </div>

                      <IconGlyph name="Target" size={62} color={brand.colors.accent} />
                      <div style={{ fontFamily: displayFamily, fontSize: 34, fontWeight: 900, color: brand.colors.accent }}>
                        {item.right.tag}
                      </div>
                      <div style={{ fontFamily: displayFamily, fontSize: 25, fontWeight: 700, color: brand.colors.textPrimary }}>
                        {item.right.value}
                      </div>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  gap: 16,
                  opacity: 1 - env.exit,
                  transform: `translate3d(0, ${(-env.exit * 24).toFixed(1)}px, 0)`,
                }}
              >
                {item.title && (
                  <div
                    style={{
                      fontFamily: displayFamily,
                      fontSize: 24,
                      fontWeight: 800,
                      letterSpacing: "0.08em",
                      textTransform: "uppercase",
                      color: isSplit ? brand.colors.textMuted : "#FFFFFF",
                      WebkitTextStroke: isSplit
                        ? "0px transparent"
                        : "3.5px rgba(10, 12, 16, 0.9)",
                      paintOrder: "stroke fill",
                      textShadow: isSplit ? "none" : "0 3px 12px rgba(0,0,0,0.7)",
                    }}
                  >
                    {item.title}
                  </div>
                )}

                <div
                  style={{
                    position: "relative",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: 18,
                    width: "100%",
                    maxWidth: 850,
                  }}
                >
                  {/* Left baseline card */}
                  <div
                    style={{
                      padding: "30px 28px",
                      borderRadius: brand.frameStyle.cornerRadius,
                      backgroundColor: brand.colors.surface,
                      border: `1.5px solid ${brand.colors.surfaceBorder}`,
                      transform: `translate3d(${((1 - env.enter) * -28).toFixed(1)}px, ${leftFloat.toFixed(1)}px, 0)`,
                      opacity: Math.min(1, env.enter * 1.45) * (rightEnter > 0.6 ? 0.84 : 1),
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 20,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: brand.colors.textMuted,
                      }}
                    >
                      {item.left.tag}
                    </span>
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 36,
                        fontWeight: 800,
                        lineHeight: 1.15,
                        color: brand.colors.textPrimary,
                      }}
                    >
                      {item.left.value}
                    </span>
                    {item.left.detail && (
                      <span
                        style={{
                          fontFamily: displayFamily,
                          fontSize: 23,
                          color: brand.colors.textMuted,
                          lineHeight: 1.3,
                        }}
                      >
                        {item.left.detail}
                      </span>
                    )}
                  </div>

                  {/* Right accented contrast card */}
                  <div
                    style={{
                      padding: "30px 28px",
                      borderRadius: brand.frameStyle.cornerRadius,
                      backgroundColor: brand.colors.accent,
                      border: `2px solid ${brand.colors.accent}`,
                      transform: `translate3d(${((1 - rightEnter) * 36).toFixed(1)}px, ${rightFloat.toFixed(1)}px, 0) scale(${(0.95 + rightEnter * 0.05).toFixed(3)})`,
                      opacity: Math.min(1, rightEnter * 1.5),
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      boxShadow: "0 20px 44px rgba(0,0,0,0.20)",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 20,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: brand.colors.accentText,
                        opacity: 0.85,
                      }}
                    >
                      {item.right.tag}
                    </span>
                    <span
                      style={{
                        fontFamily: displayFamily,
                        fontSize: 36,
                        fontWeight: 800,
                        lineHeight: 1.15,
                        color: brand.colors.accentText,
                      }}
                    >
                      {item.right.value}
                    </span>
                    {item.right.detail && (
                      <span
                        style={{
                          fontFamily: displayFamily,
                          fontSize: 23,
                          color: brand.colors.accentText,
                          opacity: 0.92,
                          lineHeight: 1.3,
                        }}
                      >
                        {item.right.detail}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          case "keyword-callout": {
            const enterFrames =
              item.treatment === "cut"
                ? 1
                : Math.max(16, distanceDurationFrames(64, motion.weight * 1.25, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: CURVES.kitDrift,
            });
            // Smooth 14-frame outro exhale (gentle fade + slight lift + soft scale settle)
            const smoothExitFrames = Math.round(0.48 * fps);
            const smoothExit = interpolate(
              localFrame,
              [Math.max(enterFrames, durationFrames - smoothExitFrames), durationFrames],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.kitDrift }
            );
            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);
            const trackingEm =
              item.treatment === "track-in"
                ? interpolate(env.enter, [0, 1], [0.16, -0.02])
                : -0.025;
            const maskRiseY =
              item.treatment === "mask-rise" ? (1 - env.enter) * 105 : 0;

            // Animated highlight wipe beneath accent word after title lands
            const wipeWidth = interpolate(
              localFrame - Math.max(4, enterFrames - 4),
              [0, Math.round(0.45 * fps)],
              [0, 100],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.kitReveal }
            );
            const drift = livingDrift(localFrame, fps, 2.5);
            const exitLiftY = -smoothExit * 16;
            const exitScale = 1 - smoothExit * 0.03;

            // DATA-CARDS ARCHITECTURE: Horizontal Row of 3 Floating Rounded-Square Icon Cards on Hook!
            if (isDataCards && !isSplit) {
              const cardLabels = [
                item.eyebrow,
                item.primaryText,
                item.accentWord || item.serifWord,
              ]
                .filter((t): t is string => Boolean(t && t.trim()))
                .slice(0, 3);
              const icons = ["AlertTriangle", "HeartPulse", "Briefcase"];

              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: SAFE_ZONE.height * 0.48,
                    left: 64,
                    right: 64,
                    display: "grid",
                    gridTemplateColumns: `repeat(${Math.max(1, cardLabels.length)}, minmax(0, 1fr))`,
                    gap: 20,
                    opacity: 1 - smoothExit,
                    transform: `translate3d(0, ${(drift + exitLiftY).toFixed(1)}px, 0) scale(${exitScale.toFixed(4)})`,
                  }}
                >
                  {cardLabels.map((lbl, cIdx) => {
                    const cIn = interpolate(
                      localFrame - cIdx * 7,
                      [0, 14],
                      [0, 1],
                      { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: CURVES.outExpo }
                    );
                    return (
                      <div
                        key={`${item.id}-sq-${cIdx}`}
                        style={{
                          padding: "28px 18px",
                          borderRadius: 28,
                          backgroundColor: "#FFFFFF",
                          color: "#111827",
                          boxShadow: "0 20px 44px rgba(0,0,0,0.28)",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          textAlign: "center",
                          gap: 16,
                          opacity: Math.min(1, cIn * 1.45),
                          transform: `translate3d(0, ${((1 - cIn) * 36).toFixed(1)}px, 0) scale(${(0.9 + cIn * 0.1).toFixed(3)})`,
                        }}
                      >
                        <IconGlyph name={icons[cIdx % icons.length]} size={56} color={brand.colors.accent} />
                        <div
                          style={{
                            fontFamily: displayFamily,
                            fontSize: 25,
                            fontWeight: 800,
                            lineHeight: 1.18,
                          }}
                        >
                          {lbl}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // MOTION-CANVAS ARCHITECTURE: Floating Arched Pill Cluster + Tilted Accent Ribbon above speaker!
            if (isMotionCanvas) {
              const pillItems = [
                item.eyebrow,
                ...item.primaryText
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 3),
                item.serifWord,
                item.accentWord,
              ]
                .filter((t): t is string => Boolean(t && t.trim()))
                .slice(0, 5);

              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: SAFE_ZONE.top + 38,
                    left: 64,
                    right: 64,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 18,
                    opacity: 1 - smoothExit,
                    transform: `translate3d(0, ${(drift + exitLiftY).toFixed(1)}px, 0) scale(${exitScale.toFixed(4)})`,
                  }}
                >
                  {/* Arched Floating Pill Cluster */}
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "center",
                      gap: 14,
                      maxWidth: 880,
                    }}
                  >
                    {pillItems.map((label, idx) => {
                      const pDelay = idx * 4;
                      const pIn = interpolate(
                        localFrame - pDelay,
                        [0, 14],
                        [0, 1],
                        {
                          extrapolateLeft: "clamp",
                          extrapolateRight: "clamp",
                          easing: CURVES.outExpo,
                        }
                      );
                      const isHero = idx === 0 || label === item.accentWord;
                      return (
                        <div
                          key={`${item.id}-pill-${idx}`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 10,
                            padding: "13px 26px",
                            borderRadius: 999,
                            backgroundColor: isHero
                              ? brand.colors.accent
                              : "rgba(15, 23, 42, 0.86)",
                            color: isHero ? brand.colors.accentText : "#FFFFFF",
                            border: `1.5px solid ${
                              isHero
                                ? brand.colors.accent
                                : "rgba(255, 255, 255, 0.2)"
                            }`,
                            boxShadow: "0 12px 28px rgba(0,0,0,0.34)",
                            fontFamily: displayFamily,
                            fontSize: 27,
                            fontWeight: 800,
                            letterSpacing: "0.05em",
                            textTransform: "uppercase",
                            opacity: Math.min(1, pIn * 1.4),
                            transform: `translate3d(0, ${((1 - pIn) * 28).toFixed(1)}px, 0) scale(${(0.88 + pIn * 0.12).toFixed(3)})`,
                          }}
                        >
                          <IconGlyph
                            name={idx === 0 ? "Sparkles" : idx % 2 === 0 ? "Check" : "Zap"}
                            size={22}
                            color={isHero ? brand.colors.accentText : brand.colors.captionHighlight}
                          />
                          <span>{label}</span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Tilted Ribbon Accent Banner */}
                  {(item.serifWord || item.accentWord) && (
                    <div
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 14,
                        opacity: Math.min(1, env.enter * 1.4),
                        transform: `translate3d(0, ${((1 - env.enter) * 22).toFixed(1)}px, 0)`,
                      }}
                    >
                      {item.serifWord && (
                        <span
                          style={{
                            fontFamily: serifFamily,
                            fontStyle: "italic",
                            fontSize: 56,
                            fontWeight: 700,
                            color: isSplit ? brand.colors.textPrimary : "#FFFFFF",
                            WebkitTextStroke: isSplit
                              ? "0px transparent"
                              : "4px rgba(10,12,16,0.9)",
                            paintOrder: "stroke fill",
                          }}
                        >
                          {item.serifWord}
                        </span>
                      )}
                      {item.accentWord && (
                        <span
                          style={{
                            fontFamily: serifFamily,
                            fontStyle: "italic",
                            fontSize: 58,
                            fontWeight: 700,
                            backgroundColor: brand.colors.accent,
                            color: brand.colors.accentText,
                            padding: "4px 24px 8px",
                            borderRadius: 14,
                            transform: "rotate(-2deg)",
                            boxShadow: "0 14px 30px rgba(0,0,0,0.34)",
                          }}
                        >
                          {item.accentWord}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  textAlign: "center",
                  gap: 14,
                  opacity: 1 - smoothExit,
                  transform: `translate3d(0, ${(drift + exitLiftY).toFixed(1)}px, 0) scale(${exitScale.toFixed(4)})`,
                }}
              >
                {item.eyebrow && (
                  <div
                    style={{
                      padding: "9px 22px",
                      borderRadius: 999,
                      backgroundColor: isSplit
                        ? brand.colors.textPrimary
                        : "rgba(15, 15, 18, 0.86)",
                      color: isSplit ? brand.colors.canvasBg : "#FFFFFF",
                      fontFamily: displayFamily,
                      fontSize: 22,
                      fontWeight: 800,
                      letterSpacing: "0.06em",
                    }}
                  >
                    {item.eyebrow}
                  </div>
                )}

                <div style={{ overflow: "hidden", paddingBottom: 14, paddingLeft: 10, paddingRight: 10 }}>
                  <div
                    style={{
                      transform: `translate3d(0, ${maskRiseY.toFixed(1)}%, 0)`,
                      fontFamily: displayFamily,
                      fontSize: 68,
                      fontWeight: 800,
                      lineHeight: 1.1,
                      letterSpacing: `${trackingEm.toFixed(3)}em`,
                      color: isSplit ? brand.colors.textPrimary : "#FFFFFF",
                      WebkitTextStroke: isSplit
                        ? "0px transparent"
                        : "6px rgba(10, 12, 16, 0.92)",
                      paintOrder: "stroke fill",
                      textShadow: isSplit
                        ? "none"
                        : "0 6px 26px rgba(0, 0, 0, 0.85), 0 2px 6px rgba(0, 0, 0, 0.95)",
                    }}
                  >
                    {item.primaryText}{" "}
                    {item.serifWord && (
                      <span
                        style={{
                          fontFamily: serifFamily,
                          fontStyle: "italic",
                          fontWeight: 700,
                          fontSize: 78,
                          WebkitTextStroke: isSplit
                            ? "0px transparent"
                            : "6px rgba(10, 12, 16, 0.92)",
                          paintOrder: "stroke fill",
                        }}
                      >
                        {item.serifWord}{" "}
                      </span>
                    )}
                    {item.accentWord && (
                      <span
                        style={{
                          position: "relative",
                          display: "inline-block",
                          color: isSplit
                            ? brand.colors.accent
                            : brand.colors.captionHighlight,
                          WebkitTextStroke: isSplit
                            ? "0px transparent"
                            : "6px rgba(10, 12, 16, 0.92)",
                          paintOrder: "stroke fill",
                        }}
                      >
                        {item.accentWord}
                        <span
                          style={{
                            position: "absolute",
                            left: 0,
                            bottom: -4,
                            height: 6,
                            width: `${wipeWidth.toFixed(1)}%`,
                            borderRadius: 999,
                            backgroundColor: isSplit
                              ? brand.colors.accent
                              : brand.colors.captionHighlight,
                            boxShadow: isSplit
                              ? "none"
                              : "0 2px 8px rgba(0,0,0,0.85)",
                            opacity: 0.95,
                          }}
                        />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          }

          case "chapter-pill": {
            const enterFrames = distanceDurationFrames(28, motion.weight, fps);
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: motion.enterCard,
              exitEase: motion.exit,
            });
            return (
              <div
                key={item.id}
                style={{
                  position: "absolute",
                  top: SAFE_ZONE.top - 10,
                  left: SAFE_ZONE.left,
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 22px 10px 12px",
                  borderRadius: 999,
                  backgroundColor: brand.colors.surface,
                  border: `1.5px solid ${brand.colors.surfaceBorder}`,
                  boxShadow: "0 12px 28px rgba(0,0,0,0.16)",
                  transform: `translate3d(${((1 - env.enter) * -28 - env.exit * 24).toFixed(1)}px, 0, 0)`,
                  opacity: Math.min(1, env.enter * 1.5) * (1 - env.exit),
                }}
              >
                <span
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 999,
                    backgroundColor: brand.colors.accent,
                    color: brand.colors.accentText,
                    fontFamily: displayFamily,
                    fontSize: 19,
                    fontWeight: 800,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {item.number}
                </span>
                <span
                  style={{
                    fontFamily: displayFamily,
                    fontSize: 23,
                    fontWeight: 800,
                    color: brand.colors.textPrimary,
                    letterSpacing: "-0.01em",
                  }}
                >
                  {item.label}
                </span>
              </div>
            );
          }

          case "chat-sequence": {
            const enterFrames = Math.max(16, distanceDurationFrames(42, motion.weight, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: motion.exit,
            });
            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);
            const durSec = Math.max(1.2, item.endSec - item.startSec);
            const msgIntervalSec = Math.min(1.05, Math.max(0.45, (durSec * 0.58) / Math.max(1, item.messages.length)));
            const drift = livingDrift(localFrame, fps, motion.driftPx * 0.7);

            // MOTION-CANVAS ARCHITECTURE: Full-screen 9:16 Messenger / App Sheet!
            if (isMotionCanvas && isSplit) {
              return (
                <div
                  key={item.id}
                  style={{
                    position: "absolute",
                    top: 195,
                    left: 52,
                    right: 52,
                    opacity: 1 - env.exit,
                    transform: `translate3d(0, ${((1 - env.enter) * 56 - env.exit * 26).toFixed(1)}px, 0)`,
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      borderRadius: Math.max(24, brand.frameStyle.cornerRadius),
                      overflow: "hidden",
                      backgroundColor: brand.colors.surface,
                      border: `2px solid ${brand.colors.surfaceBorder}`,
                      boxShadow: "0 28px 68px rgba(0,0,0,0.28)",
                    }}
                  >
                    {/* App Header Bar */}
                    <div
                      style={{
                        backgroundColor: brand.colors.accent,
                        color: brand.colors.accentText,
                        padding: "24px 30px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                        <div
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 999,
                            backgroundColor: "rgba(255,255,255,0.22)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <IconGlyph
                            name="Users"
                            size={24}
                            color={brand.colors.accentText}
                          />
                        </div>
                        <div>
                          <div
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 28,
                              fontWeight: 800,
                            }}
                          >
                            {item.header ?? "Pelanggan"}
                          </div>
                          <div
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 18,
                              opacity: 0.8,
                            }}
                          >
                            online • aktif sekarang
                          </div>
                        </div>
                      </div>
                      <span
                        style={{
                          width: 14,
                          height: 14,
                          borderRadius: 999,
                          backgroundColor: "#4ADE80",
                        }}
                      />
                    </div>

                    {/* Message Thread Area */}
                    <div
                      style={{
                        padding: "36px 32px 32px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 22,
                        minHeight: 540,
                        backgroundColor: brand.colors.canvasBg,
                      }}
                    >
                      {item.messages.map((msg, idx) => {
                        const msgStartFrame = Math.round(idx * msgIntervalSec * fps);
                        const mEnter = interpolate(
                          localFrame - msgStartFrame,
                          [0, 14],
                          [0, 1],
                          {
                            extrapolateLeft: "clamp",
                            extrapolateRight: "clamp",
                            easing: CURVES.outExpo,
                          }
                        );
                        const isOut = msg.sender === "out";
                        return (
                          <div
                            key={`${item.id}-fs-msg-${idx}`}
                            style={{
                              alignSelf: isOut ? "flex-end" : "flex-start",
                              maxWidth: "82%",
                              padding: "20px 26px",
                              borderRadius: 24,
                              borderBottomRightRadius: isOut ? 6 : 24,
                              borderBottomLeftRadius: !isOut ? 6 : 24,
                              backgroundColor: isOut
                                ? brand.colors.accent
                                : brand.colors.surface,
                              color: isOut
                                ? brand.colors.accentText
                                : brand.colors.textPrimary,
                              border: isOut
                                ? "none"
                                : `1.5px solid ${brand.colors.surfaceBorder}`,
                              boxShadow: "0 10px 24px rgba(0,0,0,0.12)",
                              opacity: Math.min(1, mEnter * 1.4),
                              transform: `translate3d(${((1 - mEnter) * (isOut ? 36 : -36)).toFixed(1)}px, ${((1 - mEnter) * 16).toFixed(1)}px, 0)`,
                              display: "flex",
                              alignItems: "baseline",
                              gap: 16,
                            }}
                          >
                            <span
                              style={{
                                fontFamily: displayFamily,
                                fontSize: 36,
                                fontWeight: 700,
                                lineHeight: 1.2,
                              }}
                            >
                              {msg.text}
                            </span>
                            {msg.time && (
                              <span
                                style={{
                                  fontFamily: displayFamily,
                                  fontSize: 20,
                                  opacity: 0.65,
                                  flexShrink: 0,
                                }}
                              >
                                {msg.time}
                              </span>
                            )}
                          </div>
                        );
                      })}

                      {item.statusBadge && (
                        <div
                          style={{
                            alignSelf: "center",
                            marginTop: "auto",
                            padding: "12px 28px",
                            borderRadius: 999,
                            backgroundColor: brand.colors.surface,
                            border: `2px solid ${brand.colors.accent}`,
                            color: brand.colors.accent,
                            fontFamily: displayFamily,
                            fontSize: 23,
                            fontWeight: 800,
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                          }}
                        >
                          {item.statusBadge}
                        </div>
                      )}
                    </div>

                    {/* App Bottom Input Bar */}
                    <div
                      style={{
                        padding: "18px 26px",
                        backgroundColor: brand.colors.surface,
                        borderTop: `1px solid ${brand.colors.surfaceBorder}`,
                        display: "flex",
                        alignItems: "center",
                        gap: 16,
                      }}
                    >
                      <div
                        style={{
                          flex: 1,
                          height: 54,
                          borderRadius: 999,
                          backgroundColor: brand.colors.canvasBg,
                          border: `1.5px solid ${brand.colors.surfaceBorder}`,
                          display: "flex",
                          alignItems: "center",
                          paddingLeft: 24,
                          fontFamily: displayFamily,
                          fontSize: 22,
                          color: brand.colors.textMuted,
                        }}
                      >
                        Ketik balasan...
                      </div>
                      <div
                        style={{
                          width: 54,
                          height: 54,
                          borderRadius: 999,
                          backgroundColor: brand.colors.accent,
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  opacity: 1 - env.exit,
                  transform: `translate3d(0, ${(drift - env.exit * 22).toFixed(1)}px, 0)`,
                }}
              >
                <div
                  style={{
                    width: 820,
                    padding: "26px 28px",
                    borderRadius: brand.frameStyle.cornerRadius,
                    backgroundColor: brand.colors.surface,
                    border: `1.5px solid ${brand.colors.surfaceBorder}`,
                    boxShadow: "0 22px 54px rgba(0,0,0,0.2)",
                    display: "flex",
                    flexDirection: "column",
                    gap: 16,
                  }}
                >
                  {item.header && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        paddingBottom: 12,
                        borderBottom: `1px solid ${brand.colors.surfaceBorder}`,
                      }}
                    >
                      <span
                        style={{
                          fontFamily: displayFamily,
                          fontSize: 22,
                          fontWeight: 800,
                          letterSpacing: "0.06em",
                          textTransform: "uppercase",
                          color: brand.colors.textMuted,
                        }}
                      >
                        {item.header}
                      </span>
                      <span
                        style={{
                          width: 11,
                          height: 11,
                          borderRadius: 999,
                          backgroundColor: brand.colors.accent,
                        }}
                      />
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {item.messages.map((msg, idx) => {
                      const msgStartFrame = Math.round(idx * msgIntervalSec * fps);
                      const mEnter = interpolate(
                        localFrame - msgStartFrame,
                        [0, 14],
                        [0, 1],
                        {
                          extrapolateLeft: "clamp",
                          extrapolateRight: "clamp",
                          easing: CURVES.outExpo,
                        }
                      );
                      const isOut = msg.sender === "out";
                      return (
                        <div
                          key={`${item.id}-msg-${idx}`}
                          style={{
                            alignSelf: isOut ? "flex-end" : "flex-start",
                            maxWidth: "82%",
                            padding: "16px 22px",
                            borderRadius: Math.max(16, brand.frameStyle.cornerRadius),
                            borderBottomRightRadius: isOut ? 6 : undefined,
                            borderBottomLeftRadius: !isOut ? 6 : undefined,
                            backgroundColor: isOut
                              ? brand.colors.accent
                              : brand.colors.canvasBg,
                            color: isOut
                              ? brand.colors.accentText
                              : brand.colors.textPrimary,
                            border: isOut
                              ? "none"
                              : `1.5px solid ${brand.colors.surfaceBorder}`,
                            opacity: Math.min(1, mEnter * 1.4),
                            transform: `translate3d(${((1 - mEnter) * (isOut ? 28 : -28)).toFixed(1)}px, ${((1 - mEnter) * 14).toFixed(1)}px, 0) scale(${(0.94 + mEnter * 0.06).toFixed(3)})`,
                            display: "flex",
                            alignItems: "baseline",
                            gap: 14,
                          }}
                        >
                          <span
                            style={{
                              fontFamily: displayFamily,
                              fontSize: 31,
                              fontWeight: 700,
                              lineHeight: 1.22,
                            }}
                          >
                            {msg.text}
                          </span>
                          {msg.time && (
                            <span
                              style={{
                                fontFamily: displayFamily,
                                fontSize: 18,
                                fontWeight: 600,
                                opacity: 0.65,
                                flexShrink: 0,
                              }}
                            >
                              {msg.time}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {item.statusBadge && (
                    <div
                      style={{
                        alignSelf: "center",
                        marginTop: 4,
                        padding: "8px 20px",
                        borderRadius: 999,
                        backgroundColor: brand.colors.accentSoft,
                        color: brand.colors.accent,
                        fontFamily: displayFamily,
                        fontSize: 20,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                      }}
                    >
                      {item.statusBadge}
                    </div>
                  )}
                </div>
              </div>
            );
          }

          case "cta-prompt": {
            const enterFrames = Math.max(16, distanceDurationFrames(42, motion.weight, fps));
            const env = computeEnvelope({
              localFrame,
              durationFrames,
              enterFrames,
              enterEase: CURVES.outExpo,
              exitEase: motion.exit,
            });
            const regionStyle = getStageRegion(item.position, isSplit, splitTopPx);
            const drift = livingDrift(localFrame, fps, motion.driftPx * 0.7);
            const blink = 0.25 + 0.75 * Math.abs(Math.sin(localFrame * 0.22));

            return (
              <div
                key={item.id}
                style={{
                  ...regionStyle,
                  gap: 14,
                  opacity: Math.min(1, env.enter * 1.45) * (1 - env.exit),
                  transform: `translate3d(0, ${((1 - env.enter) * 34 - env.exit * 22 + drift).toFixed(1)}px, 0) scale(${(0.95 + env.enter * 0.05).toFixed(3)})`,
                }}
              >
                {/* Clean Interactive Keyword Input Bar */}
                <div
                  style={{
                    minWidth: 560,
                    maxWidth: 800,
                    padding: "16px 18px 16px 34px",
                    borderRadius: 999,
                    backgroundColor: "#FFFFFF",
                    border: `2px solid ${brand.colors.surfaceBorder}`,
                    boxShadow: "0 20px 48px rgba(0,0,0,0.32)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 24,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      fontFamily: displayFamily,
                      fontSize: 40,
                      fontWeight: 800,
                      letterSpacing: "-0.02em",
                      color: "#111827",
                    }}
                  >
                    <span>{item.keyword}</span>
                    <span
                      style={{
                        display: "inline-block",
                        width: 4,
                        height: 40,
                        borderRadius: 2,
                        backgroundColor: brand.colors.accent,
                        opacity: blink,
                      }}
                    />
                  </div>
                  <div
                    style={{
                      width: 64,
                      height: 64,
                      borderRadius: 999,
                      backgroundColor: brand.colors.accent,
                      color: brand.colors.accentText,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <svg
                      width="30"
                      height="30"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m22 2-7 20-4-9-9-4Z" />
                      <path d="M22 2 11 13" />
                    </svg>
                  </div>
                </div>

                {/* Action Label Pill */}
                <div
                  style={{
                    padding: "10px 26px",
                    borderRadius: 999,
                    backgroundColor: brand.colors.accent,
                    color: brand.colors.accentText,
                    fontFamily: displayFamily,
                    fontSize: 24,
                    fontWeight: 800,
                    letterSpacing: "0.02em",
                    boxShadow: "0 10px 24px rgba(0,0,0,0.28)",
                  }}
                >
                  {item.actionLabel}
                </div>
              </div>
            );
          }
        }
      })}
    </>
  );
};
