import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { BrandKit } from "../schema/brand.js";
import type { TimelineEDL } from "../schema/timeline.js";
import { MixedTypographyCaptions } from "./components/MixedTypographyCaptions.js";
import { MotionGraphicsLayer } from "./components/MotionGraphics.js";
import { VideoStage, computeSplitMorph } from "./components/VideoStage.js";
import { resolveBrandFonts } from "./theme/fonts.js";
import { CURVES, SAFE_ZONE, getRegisterMotion } from "./theme/motion.js";
import {
  resolveSceneEffectiveStyle,
  resolveVariationProfile,
} from "./theme/variation.js";

export interface EditorialReelProps {
  timeline: TimelineEDL;
  brand: BrandKit;
  playAudioInPreview?: boolean;
}

export const EditorialReel: React.FC<EditorialReelProps> = ({
  timeline,
  brand,
  playAudioInPreview = true,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const nowSec = frame / fps;

  // Coordinated cinematic outro fade on all overlays during the final 0.50s of the video
  const outroFrames = Math.round(0.5 * fps);
  const outroFade = interpolate(
    frame,
    [Math.max(0, durationInFrames - outroFrames), durationInFrames - 1],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.kitDrift,
    }
  );

  const { displayFamily, serifFamily } = resolveBrandFonts(brand);
  const motion = getRegisterMotion(brand.register);

  const foundIdx = timeline.scenes.findIndex(
    (s) => nowSec >= s.startSec && nowSec < s.endSec
  );
  const activeSceneIndex =
    foundIdx !== -1 ? foundIdx : Math.max(0, timeline.scenes.length - 1);
  const activeScene = timeline.scenes[activeSceneIndex];

  const splitMorph = computeSplitMorph({
    scenes: timeline.scenes,
    activeSceneIndex,
    frame,
    fps,
    ease: motion.layoutSwitch,
  });

  const isSplit = splitMorph > 0.5;
  const effectiveStyle = resolveSceneEffectiveStyle(
    timeline,
    brand,
    activeSceneIndex
  );
  const variation = resolveVariationProfile(
    timeline.variationSeed,
    timeline.styleMode,
    timeline.variantSlot
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor:
          effectiveStyle === "dark-spotlight" ? "#050608" : brand.colors.canvasBg,
      }}
    >
      {/* Audio track for Studio Preview */}
      {playAudioInPreview &&
        (timeline.source.audioMasterUrl || timeline.source.talkingHeadUrl) && (
          <Audio
            src={timeline.source.audioMasterUrl ?? timeline.source.talkingHeadUrl}
          />
        )}

      {/* Continuously Morphed Scene Video Stage (isolated stacking context so video NEVER covers captions/graphics!) */}
      <AbsoluteFill style={{ zIndex: 1, isolation: "isolate" }}>
        <VideoStage
          timeline={timeline}
          brand={brand}
          activeSceneIndex={activeSceneIndex}
          splitMorph={splitMorph}
          displayFamily={displayFamily}
          effectiveStyle={effectiveStyle}
          variation={variation}
        />
      </AbsoluteFill>

      {/* Coordinated Overlay Layer (always above video, smoothly exhales out at video ending) */}
      <AbsoluteFill
        style={{ opacity: outroFade, pointerEvents: "none", zIndex: 20 }}
      >
        {/* Alive Curated Motion Graphics Layer */}
        <MotionGraphicsLayer
          graphics={timeline.graphics}
          activeScene={activeScene}
          brand={brand}
          displayFamily={displayFamily}
          serifFamily={serifFamily}
          effectiveStyle={effectiveStyle}
          variation={variation}
        />

        {/* Bold Safe-Zone Mixed Typography Captions */}
        <MixedTypographyCaptions
          captions={timeline.captions}
          captionOffsetY={timeline.captionOffsetY ?? 0}
          splitMorph={splitMorph}
          sourceAspect={timeline.source.sourceAspect}
          brand={brand}
          displayFamily={displayFamily}
          serifFamily={serifFamily}
          effectiveStyle={effectiveStyle}
          variation={variation}
        />

        {/* Top-Left Series Badge Pill */}
        {brand.seriesBadge && (
          <div
            style={{
              position: "absolute",
              top: 86,
              left: SAFE_ZONE.left,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "8px 18px",
              borderRadius: 999,
              backgroundColor: brand.colors.accent,
              color: brand.colors.accentText,
              fontFamily: displayFamily,
              fontSize: 21,
              fontWeight: 800,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              boxShadow: "0 8px 22px rgba(0,0,0,0.28)",
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                backgroundColor: brand.colors.accentText,
                opacity: 0.9,
              }}
            />
            {brand.seriesBadge}
          </div>
        )}

        {/* Watermark Layer (Timeline Text & Custom Image override, falls back to Brand creatorHandle) */}
        {(() => {
          const wm = timeline.watermark;
          const wmText = (
            wm?.text !== undefined ? wm.text : brand.creatorHandle
          ).trim();
          const wmImg = wm?.imagePath?.trim() || "";
          if (!wmText && !wmImg) return null;

          const pos = wm?.position ?? "top-left";
          const opacity = wm?.opacity ?? 0.88;
          const sizePx = wm?.sizePx ?? 110;
          const shiftBelowSeries = pos === "top-left" && Boolean(brand.seriesBadge);

          const posStyle: React.CSSProperties =
            pos === "top-right"
              ? { top: 86, right: SAFE_ZONE.right }
              : pos === "bottom-left"
                ? { bottom: SAFE_ZONE.bottom - 140, left: SAFE_ZONE.left }
                : pos === "bottom-right"
                  ? { bottom: SAFE_ZONE.bottom - 140, right: SAFE_ZONE.right }
                  : { top: shiftBelowSeries ? 142 : 86, left: SAFE_ZONE.left };

          return (
            <div
              style={{
                position: "absolute",
                ...posStyle,
                display: "flex",
                alignItems: "center",
                gap: 12,
                opacity,
              }}
            >
              {wmImg && (
                <Img
                  src={wmImg}
                  style={{
                    maxWidth: sizePx,
                    maxHeight: sizePx,
                    objectFit: "contain",
                    filter: isSplit
                      ? "none"
                      : "drop-shadow(0 3px 10px rgba(0,0,0,0.55))",
                  }}
                />
              )}
              {wmText && (
                <div
                  style={{
                    fontFamily: displayFamily,
                    fontSize: Math.max(20, Math.round(sizePx * 0.24)),
                    fontWeight: 700,
                    letterSpacing: "0.02em",
                    color: isSplit
                      ? brand.colors.textMuted
                      : "rgba(255,255,255,0.92)",
                    WebkitTextStroke: isSplit
                      ? "0px transparent"
                      : "2.5px rgba(10, 12, 16, 0.85)",
                    paintOrder: "stroke fill",
                    textShadow: isSplit ? "none" : "0 2px 8px rgba(0,0,0,0.65)",
                  }}
                >
                  {wmText}
                </div>
              )}
            </div>
          );
        })()}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
