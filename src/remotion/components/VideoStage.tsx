import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type { SceneSegment, TimelineEDL } from "../../schema/timeline.js";
import { CURVES, SAFE_ZONE, getRegisterMotion } from "../theme/motion.js";
import type {
  ResolvedEditingStyle,
  VariationProfile,
} from "../theme/variation.js";
import { CanvasBackdrop } from "./CanvasBackdrop.js";

/**
 * Exact CSS object-position X% math so a normalized face coordinate (focusX in 0..1)
 * on a 16:9 source lands at DEAD CENTER (50%) of a 9:16 vertical container.
 */
function computeDeadCenterObjectPosX(
  focusX: number,
  sourceAspect: "9:16" | "16:9" | "other",
  containerWidth: number,
  containerHeight: number
): number {
  if (sourceAspect !== "16:9") {
    return Math.round(Math.max(0.15, Math.min(0.85, focusX)) * 100);
  }
  const sourceRatio = 16 / 9;
  const renderedWidth = containerHeight * sourceRatio;
  if (renderedWidth <= containerWidth + 1) {
    return 50;
  }
  const p =
    (focusX * renderedWidth - containerWidth / 2) /
    (renderedWidth - containerWidth);
  return Math.round(Math.max(0, Math.min(1, p)) * 1000) / 10;
}

/**
 * Compute continuous morph factor [0..1] between full-frame talking-head (0)
 * and editorial-split card (1) across scene boundaries for silky-smooth transitions.
 */
export function computeSplitMorph(opts: {
  scenes: SceneSegment[];
  activeSceneIndex: number;
  frame: number;
  fps: number;
  ease: (t: number) => number;
}): number {
  const { scenes, activeSceneIndex, frame, fps, ease } = opts;
  const curr = scenes[activeSceneIndex];
  const prev = activeSceneIndex > 0 ? scenes[activeSceneIndex - 1] : null;
  const isCurrSplit = curr.layout === "editorial-split";
  const isPrevSplit = prev?.layout === "editorial-split";

  const morphFrames = Math.round(0.58 * fps); // ~17 frames silky smooth morph
  const sceneStartFrame = Math.round(curr.startSec * fps);
  const localFrame = Math.max(0, frame - sceneStartFrame);

  if (isCurrSplit && !isPrevSplit) {
    if (activeSceneIndex === 0) return 1;
    return interpolate(localFrame, [0, morphFrames], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });
  }

  if (!isCurrSplit && isPrevSplit && curr.layout === "talking-head") {
    return interpolate(localFrame, [0, morphFrames], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });
  }

  return isCurrSplit ? 1 : 0;
}

export const VideoStage: React.FC<{
  timeline: TimelineEDL;
  brand: BrandKit;
  activeSceneIndex: number;
  splitMorph: number;
  displayFamily: string;
  effectiveStyle: ResolvedEditingStyle;
  variation: VariationProfile;
}> = ({
  timeline,
  brand,
  activeSceneIndex,
  splitMorph,
  displayFamily,
  effectiveStyle,
  variation,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const motion = getRegisterMotion(brand.register);

  const activeScene = timeline.scenes[activeSceneIndex];
  const prevScene =
    activeSceneIndex > 0 ? timeline.scenes[activeSceneIndex - 1] : null;

  const sceneStartFrame = Math.round(activeScene.startSec * fps);
  const sceneEndFrame = Math.max(
    sceneStartFrame + 1,
    Math.round(activeScene.endSec * fps)
  );
  const localFrame = Math.max(0, frame - sceneStartFrame);
  const sceneDurFrames = Math.max(1, sceneEndFrame - sceneStartFrame);

  // Subtle living push-in zoom with velocity continuity
  const zoomFrom = activeScene.zoom?.from ?? 1.0;
  const zoomTo = activeScene.zoom?.to ?? 1.055;
  const scale = interpolate(localFrame, [0, sceneDurFrames], [zoomFrom, zoomTo], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: CURVES.kitDrift,
  });

  // Per-shot real camera-cut face centering (highest priority), falling back to scene/source focus
  const nowSec = frame / fps;
  const activeShot = timeline.cameraShots?.find(
    (sh) => nowSec >= sh.startSec && nowSec < sh.endSec
  );

  const targetFocusX =
    activeScene.focusX ?? activeShot?.focusX ?? timeline.source.faceCenterX;
  const targetFocusY =
    activeScene.focusY ?? activeShot?.focusY ?? timeline.source.faceCenterY;
  const prevFocusX = prevScene?.focusX ?? targetFocusX;
  const prevFocusY = prevScene?.focusY ?? targetFocusY;

  const focusGlide = interpolate(localFrame, [0, Math.round(0.35 * fps)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: motion.layoutSwitch,
  });
  const liveFocusX =
    activeScene.focusX != null
      ? activeScene.focusX
      : activeShot
        ? activeShot.focusX // Exact shot-level cut -> snap cleanly on the camera cut frame!
        : Math.abs(targetFocusX - prevFocusX) > 0.22
          ? targetFocusX
          : prevFocusX + (targetFocusX - prevFocusX) * focusGlide;
  const liveFocusY =
    activeScene.focusY != null
      ? activeScene.focusY
      : activeShot
        ? activeShot.focusY
        : Math.abs(targetFocusY - prevFocusY) > 0.22
          ? targetFocusY
          : prevFocusY + (targetFocusY - prevFocusY) * focusGlide;

  const isMotionCanvas = effectiveStyle === "motion-canvas";
  const isDarkSpotlight = effectiveStyle === "dark-spotlight";
  const isPaperCollage = effectiveStyle === "paper-collage";
  const isSketchBoard = effectiveStyle === "sketch-board";
  const isDomeStyle =
    effectiveStyle === "dome-infographic" || effectiveStyle === "data-cards";

  // In "data-cards", hide the bottom dome cleanly during full-screen animated-metric math breakdowns
  const hasFullMathActive =
    effectiveStyle === "data-cards" &&
    splitMorph > 0.5 &&
    timeline.graphics.some(
      (g) =>
        g.type === "animated-metric" &&
        nowSec >= g.startSec &&
        nowSec <= g.endSec
    );

  const splitTopPx = Math.round(SAFE_ZONE.height * brand.frameStyle.splitRatioTop);
  const pipMarginX = 52;
  const pipBottomMargin = 200;
  const pipWidth = SAFE_ZONE.width - pipMarginX * 2;
  const pipHeight =
    timeline.source.sourceAspect === "16:9"
      ? Math.round(pipWidth * (9 / 16))
      : SAFE_ZONE.height - splitTopPx - pipBottomMargin;

  const pipTop =
    timeline.source.sourceAspect === "16:9"
      ? splitTopPx +
        Math.max(
          20,
          Math.round((SAFE_ZONE.height - splitTopPx - pipBottomMargin - pipHeight) * 0.22)
        )
      : splitTopPx;

  // Semicircular Bottom Dome geometry for "dome-infographic" & "data-cards"
  const domeW = 1140;
  const domeH = 680;
  const domeLeft = Math.round((SAFE_ZONE.width - domeW) / 2);
  const domeTop = SAFE_ZONE.height - domeH;

  // In "motion-canvas", cutaway morphs speaker into a sleek circular avatar bubble
  // (corner varies deterministically by variationSeed in generative mode!)
  const avatarSize = 148;
  const avatarLeft =
    variation.avatarCorner === "bottom-right"
      ? SAFE_ZONE.width - SAFE_ZONE.right - avatarSize + 8
      : SAFE_ZONE.left - 8;
  const avatarTop = SAFE_ZONE.height - SAFE_ZONE.bottom - avatarSize - 170;

  // In "paper-collage", cutaway places speaker inside a tilted white-bordered Polaroid frame!
  const polaroidW = timeline.source.sourceAspect === "16:9" ? 840 : 620;
  const polaroidH = timeline.source.sourceAspect === "16:9" ? 490 : 660;
  const polaroidLeft = Math.round((SAFE_ZONE.width - polaroidW) / 2);
  const polaroidTop = SAFE_ZONE.height - SAFE_ZONE.bottom - polaroidH - 135;

  // In "dark-spotlight", speaker sits cinematically in the lower 58% emerging from pure black overhead cone!
  const spotBoxTop = isDarkSpotlight ? Math.round(SAFE_ZONE.height * 0.42) : 0;
  const spotBoxH = isDarkSpotlight
    ? SAFE_ZONE.height - spotBoxTop
    : SAFE_ZONE.height;

  const targetLeft = isMotionCanvas
    ? avatarLeft
    : isDomeStyle
      ? domeLeft
      : isPaperCollage
        ? polaroidLeft
        : isDarkSpotlight
          ? 0
          : pipMarginX;
  const targetTop = isMotionCanvas
    ? avatarTop
    : isDomeStyle
      ? domeTop
      : isPaperCollage
        ? polaroidTop
        : isDarkSpotlight
          ? spotBoxTop
          : pipTop;
  const targetW = isMotionCanvas
    ? avatarSize
    : isDomeStyle
      ? domeW
      : isPaperCollage
        ? polaroidW
        : isDarkSpotlight
          ? SAFE_ZONE.width
          : pipWidth;
  const targetH = isMotionCanvas
    ? avatarSize
    : isDomeStyle
      ? domeH
      : isPaperCollage
        ? polaroidH
        : isDarkSpotlight
          ? spotBoxH
          : pipHeight;
  const targetRadius = isMotionCanvas
    ? avatarSize / 2
    : isDomeStyle
      ? 560
      : isPaperCollage
        ? 14
        : isDarkSpotlight
          ? 0
          : isSketchBoard
            ? 8
            : brand.frameStyle.cornerRadius;

  // Continuously morphed frame geometry
  const boxLeft = interpolate(splitMorph, [0, 1], [0, targetLeft]);
  const boxTop = interpolate(
    splitMorph,
    [0, 1],
    [isDarkSpotlight ? spotBoxTop : 0, targetTop]
  );
  const boxWidth = interpolate(splitMorph, [0, 1], [SAFE_ZONE.width, targetW]);
  const boxHeight = interpolate(
    splitMorph,
    [0, 1],
    [isDarkSpotlight ? spotBoxH : SAFE_ZONE.height, targetH]
  );
  const boxRadius = interpolate(splitMorph, [0, 1], [0, targetRadius]);
  const polaroidRotateDeg = isPaperCollage
    ? splitMorph * variation.cardTiltDeg
    : 0;

  // Compute mathematically dead-centered object-position for current morphed box
  const objPosX = computeDeadCenterObjectPosX(
    liveFocusX,
    timeline.source.sourceAspect,
    boxWidth,
    boxHeight
  );
  const objPosY = Math.round(Math.max(0.18, Math.min(0.62, liveFocusY)) * 100);

  const isBroll =
    activeScene.layout === "broll-cutaway" && Boolean(activeScene.brollPath);
  const brollFade = isBroll
    ? interpolate(localFrame, [0, Math.round(0.25 * fps)], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: CURVES.kitReveal,
      })
    : 0;

  // Subtle living breath on spotlight cone
  const spotCenterX = 50 + variation.spotlightOffsetPct;
  const spotPulse = 0.88 + Math.sin((frame / fps) * 1.4) * 0.08;
  // Paper parallax gentle drift
  const paperParallaxY = isPaperCollage
    ? interpolate(localFrame, [0, sceneDurFrames], [18, -18], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  return (
    <AbsoluteFill
      style={{ backgroundColor: isDarkSpotlight ? "#050608" : "#0A0A0C" }}
    >
      {/* Smoothly fading Editorial / Paper / Sketch Canvas Backdrop */}
      {!isDarkSpotlight && splitMorph > 0.005 && (
        <AbsoluteFill style={{ opacity: splitMorph }}>
          <CanvasBackdrop
            brand={brand}
            effectiveStyle={effectiveStyle}
            parallaxY={paperParallaxY}
            variation={variation}
          />
        </AbsoluteFill>
      )}

      {/* DARK SPOTLIGHT NOIR OVERHEAD VOLUMETRIC CONE BEAM */}
      {isDarkSpotlight && (
        <AbsoluteFill style={{ pointerEvents: "none", zIndex: 2 }}>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse ${variation.spotlightWidthPct}% 62% at ${spotCenterX}% -4%, rgba(255, 248, 238, ${(0.22 * spotPulse).toFixed(3)}) 0%, rgba(255, 240, 224, ${(0.08 * spotPulse).toFixed(3)}) 42%, rgba(5, 6, 8, 0) 76%)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(ellipse 46% 36% at ${spotCenterX}% 6%, ${brand.colors.accentSoft} 0%, transparent 72%)`,
              opacity: 0.55,
            }}
          />
        </AbsoluteFill>
      )}

      {/* Outer Concentric Dashed Arch Ring for Dome Infographic & Data Cards */}
      {!isBroll && isDomeStyle && splitMorph > 0.12 && !hasFullMathActive && (
        <div
          style={{
            position: "absolute",
            left: boxLeft - 20,
            top: boxTop - 20,
            width: boxWidth + 40,
            height: boxHeight + 40,
            borderTopLeftRadius: boxRadius + 20,
            borderTopRightRadius: boxRadius + 20,
            borderTop: `3px dashed ${brand.colors.accent}`,
            borderLeft: `3px dashed ${brand.colors.accent}`,
            borderRight: `3px dashed ${brand.colors.accent}`,
            opacity: splitMorph * 0.65,
            pointerEvents: "none",
            zIndex: 2,
          }}
        />
      )}

      {/* Primary Talking-Head Video Layer (continuously morphed, never hard-jumps!) */}
      {!isBroll && !hasFullMathActive && (
        <div
          style={{
            position: "absolute",
            left: boxLeft,
            top: boxTop,
            width: boxWidth,
            height: boxHeight,
            borderRadius: isDomeStyle ? undefined : boxRadius,
            borderTopLeftRadius: isDomeStyle ? boxRadius : undefined,
            borderTopRightRadius: isDomeStyle ? boxRadius : undefined,
            overflow: "hidden",
            zIndex: isMotionCanvas && splitMorph > 0.4 ? 12 : 1,
            transform:
              Math.abs(polaroidRotateDeg) > 0.05
                ? `rotate(${polaroidRotateDeg.toFixed(2)}deg)`
                : undefined,
            border: isDarkSpotlight
              ? "none"
              : splitMorph > 0.05
                ? isMotionCanvas
                  ? `4px solid ${brand.colors.accent}`
                  : isDomeStyle
                    ? `5px solid ${brand.colors.accent}`
                    : isPaperCollage
                      ? "14px solid #FAF9F6"
                      : isSketchBoard
                        ? `3px solid ${brand.colors.textPrimary}`
                        : `1.5px solid ${brand.colors.surfaceBorder}`
                : "none",
            boxShadow: isDarkSpotlight
              ? "none"
              : splitMorph > 0.05 && brand.frameStyle.talkingHeadShadow
                ? isSketchBoard
                  ? `${variation.sketchShadowSign * 10}px 10px 0px ${brand.colors.textPrimary}`
                  : isPaperCollage
                    ? "0 26px 56px rgba(0, 0, 0, 0.32)"
                    : `0 20px 48px rgba(0, 0, 0, ${(0.28 * splitMorph).toFixed(3)})`
                : "none",
          }}
        >
          <OffthreadVideo
            src={timeline.source.talkingHeadUrl}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              objectPosition: `${objPosX}% ${objPosY}%`,
              transform: `scale(${scale.toFixed(4)})`,
              transformOrigin: `${objPosX}% ${objPosY}%`,
            }}
          />

          {/* Seamless top-feathered noir mask in Dark Spotlight mode so speaker emerges out of darkness */}
          {isDarkSpotlight && (
            <>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  height: 300,
                  background:
                    "linear-gradient(180deg, #050608 0%, rgba(5,6,8,0.82) 32%, rgba(5,6,8,0) 100%)",
                  pointerEvents: "none",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "radial-gradient(ellipse 72% 85% at 50% 55%, rgba(0,0,0,0) 46%, rgba(5,6,8,0.82) 100%)",
                  pointerEvents: "none",
                }}
              />
            </>
          )}

          {/* Smooth bottom contrast scrim fades out cleanly during split morph */}
          {!isDarkSpotlight && splitMorph < 0.98 && (
            <div
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: 720,
                opacity: 1 - splitMorph,
                background:
                  "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.46) 52%, rgba(0,0,0,0.74) 100%)",
                pointerEvents: "none",
              }}
            />
          )}
        </div>
      )}

      {/* B-Roll Cutaway Layer with smooth cross-reveal */}
      {isBroll && activeScene.brollPath && (
        <AbsoluteFill style={{ overflow: "hidden", opacity: brollFade }}>
          <OffthreadVideo
            src={activeScene.brollPath}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${scale.toFixed(4)})`,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.08) 45%, rgba(0,0,0,0.68) 100%)",
            }}
          />
          {activeScene.brollLabel && (
            <div
              style={{
                position: "absolute",
                top: SAFE_ZONE.top,
                left: SAFE_ZONE.left,
                padding: "8px 16px",
                borderRadius: Math.min(10, brand.frameStyle.cornerRadius),
                backgroundColor: "rgba(12, 12, 16, 0.74)",
                border: "1px solid rgba(255,255,255,0.16)",
                color: "#FFFFFF",
                fontFamily: displayFamily,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              {activeScene.brollLabel}
            </div>
          )}
        </AbsoluteFill>
      )}
    </AbsoluteFill>
  );
};
