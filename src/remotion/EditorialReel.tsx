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
import {
  VideoStage,
  computeGraphicPresence,
  computeSplitMorph,
} from "./components/VideoStage.js";
import { resolveBrandFonts } from "./theme/fonts.js";
import { CURVES, SAFE_ZONE, getRegisterMotion } from "./theme/motion.js";
import {
  isDepthEditorialStyle,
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
  const { fps, durationInFrames, width: compW, height: compH } = useVideoConfig();
  const nowSec = frame / fps;
  const isVertical916 = compW === 1080 && compH === 1920;
  const isLandscape = compW > compH;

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

  const rawSplitMorph = computeSplitMorph({
    scenes: timeline.scenes,
    activeSceneIndex,
    frame,
    fps,
    ease: motion.layoutSwitch,
  });

  const effectiveStyle = resolveSceneEffectiveStyle(
    timeline,
    brand,
    activeSceneIndex
  );
  const isDepthStyle = isDepthEditorialStyle(effectiveStyle);
  const framingMode = timeline.framingMode ?? "auto";
  const isLockedFullLayout =
    framingMode === "gaming-full-pip" ||
    framingMode === "gaming-split" ||
    framingMode === "podcast-2-split" ||
    framingMode === "full-no-crop";
  // Whenever NO motion graphic is active on screen (gaps between graphics or plain monologue),
  // automatically zoom smoothly back into FULL-FRAME MONOLOGUE instead of showing empty top space!
  // For Depth Editorial styles & dedicated Gaming/Podcast/Full-No-Crop layouts, always stay full-frame.
  const graphicPresence = computeGraphicPresence(timeline.graphics, nowSec);
  const splitMorph =
    isDepthStyle || isLockedFullLayout
      ? 0
      : effectiveStyle === "dark-spotlight"
        ? graphicPresence
        : rawSplitMorph * graphicPresence;

  const isSplit = splitMorph > 0.5;
  const variation = resolveVariationProfile(
    timeline.variationSeed,
    timeline.styleMode,
    timeline.variantSlot
  );

  // In Live Preview without a separate audioMasterUrl, play audio directly from the persistent
  // primary talking-head <OffthreadVideo> so audio & video share ONE hardware decoder (zero drift!).
  const usePrimaryVideoAudio = Boolean(
    playAudioInPreview &&
      !timeline.source.audioMasterUrl &&
      timeline.source.talkingHeadUrl
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor:
          effectiveStyle === "dark-spotlight" ? "#050608" : brand.colors.canvasBg,
      }}
    >
      {/* Separate Audio track only when an explicit mastered audio track is provided */}
      {playAudioInPreview && !usePrimaryVideoAudio && timeline.source.audioMasterUrl && (
        <Audio src={timeline.source.audioMasterUrl} />
      )}

      {/* Continuously Morphed Scene Video Stage (isolated stacking context so video NEVER covers captions/graphics!) */}
      <AbsoluteFill style={{ zIndex: 1, isolation: "isolate" }}>
        <VideoStage
          timeline={timeline}
          brand={brand}
          activeSceneIndex={activeSceneIndex}
          splitMorph={splitMorph}
          displayFamily={displayFamily}
          serifFamily={serifFamily}
          effectiveStyle={effectiveStyle}
          variation={variation}
          usePrimaryVideoAudio={usePrimaryVideoAudio}
        />
      </AbsoluteFill>

      {/* Coordinated Overlay Layer (always above video, smoothly exhales out at video ending) */}
      <AbsoluteFill
        style={{ opacity: outroFade, pointerEvents: "none", zIndex: 20 }}
      >
        {/* Alive Curated Motion Graphics Layer — skipped on Depth Editorial styles where BehindSubjectDepthLayer owns graphics! */}
        {!isDepthStyle && (isVertical916 ? (
          <MotionGraphicsLayer
            graphics={timeline.graphics}
            activeScene={activeScene}
            brand={brand}
            displayFamily={displayFamily}
            serifFamily={serifFamily}
            effectiveStyle={effectiveStyle}
            variation={variation}
          />
        ) : (() => {
          // On 16:9 landscape: side-by-side left half during split scenes, or centered during full-frame hook/keynote
          const useSideBySide =
            isLandscape &&
            isSplit &&
            effectiveStyle !== "apple-keynote" &&
            effectiveStyle !== "dark-spotlight";
          const gfxScale = isLandscape
            ? useSideBySide
              ? 0.8
              : 0.72
            : Math.max(0.58, Math.min(0.82, compH / 1920 + 0.06));
          const stageLeft = useSideBySide
            ? Math.round(compW * 0.26 - 540 * gfxScale)
            : Math.round((compW - 1080 * gfxScale) / 2);
          const stageTop = isLandscape
            ? Math.round(useSideBySide ? -36 : -64)
            : Math.round(compH <= 1080 ? -42 : -22);
          return (
            <div
              style={{
                position: "absolute",
                left: stageLeft,
                top: stageTop,
                width: 1080,
                height: 1920,
                transform: `scale(${gfxScale.toFixed(3)})`,
                transformOrigin: "top left",
                pointerEvents: "none",
              }}
            >
              <MotionGraphicsLayer
                graphics={timeline.graphics}
                activeScene={activeScene}
                brand={brand}
                displayFamily={displayFamily}
                serifFamily={serifFamily}
                effectiveStyle={effectiveStyle}
                variation={variation}
              />
            </div>
          );
        })())}

        {/* Bold Safe-Zone Mixed Typography Captions */}
        <MixedTypographyCaptions
          captions={timeline.captions}
          captionOffsetX={timeline.captionOffsetX ?? 0}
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

          const hasFreePos =
            typeof wm?.xPct === "number" && typeof wm?.yPct === "number";

          const posStyle: React.CSSProperties = hasFreePos
            ? {
                left: `${wm!.xPct}%`,
                top: `${wm!.yPct}%`,
                transform: "translate(-50%, -50%)",
              }
            : pos === "top-right"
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
