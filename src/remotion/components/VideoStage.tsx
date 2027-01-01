import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  Sequence,
  getRemotionEnvironment,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type {
  FacecamBox,
  FramingMode,
  GraphicOverlay,
  SceneSegment,
  TimelineEDL,
} from "../../schema/timeline.js";
import { CURVES, SAFE_ZONE, getRegisterMotion } from "../theme/motion.js";
import {
  isDepthEditorialStyle,
  type ResolvedEditingStyle,
  type VariationProfile,
} from "../theme/variation.js";
import {
  BehindSubjectLayer,
  DepthForegroundAccentLayer,
} from "./BehindSubjectDepthLayer.js";
import { CanvasBackdrop } from "./CanvasBackdrop.js";

/**
 * Aspect-preserving sub-rectangle cover math for cropping a normalized streamer webcam
 * box { x, y, w, h } from a 16:9 source video cleanly into any PiP or Split panel
 * without stretching the face or exposing black edges.
 */
function computeSubRectCoverStyle(
  box: FacecamBox,
  destW: number,
  destH: number,
  srcRatio = 16 / 9
): React.CSSProperties {
  const safeW = Math.max(0.08, Math.min(1, box.w));
  const safeH = Math.max(0.08, Math.min(1, box.h));
  const vW = Math.max(destW / safeW, (destH * srcRatio) / safeH);
  const vH = vW / srcRatio;
  const cx = (box.x + safeW / 2) * vW;
  const cy = (box.y + safeH / 2) * vH;
  const rawLeft = destW / 2 - cx;
  const rawTop = destH / 2 - cy;
  const left = Math.max(destW - vW, Math.min(0, rawLeft));
  const top = Math.max(destH - vH, Math.min(0, rawTop));
  return {
    position: "absolute",
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(vW),
    height: Math.round(vH),
    maxWidth: "none",
    maxHeight: "none",
    objectFit: "fill",
  };
}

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

/**
 * Compute smooth [0..1] presence of any visible motion graphic at `nowSec`.
 * Bridges short gaps (< 0.55s) so back-to-back graphics stay steady without jitter,
 * and smoothly returns to 0 during real empty gaps so the video automatically zooms
 * back into FULL-FRAME MONOLOGUE instead of leaving empty space on screen!
 */
export function computeGraphicPresence(
  graphics: GraphicOverlay[],
  nowSec: number
): number {
  const intervals = graphics
    .filter((g) => g.type !== "chapter-pill" && g.endSec > g.startSec + 0.05)
    .map((g) => ({ start: g.startSec, end: g.endSec }))
    .sort((a, b) => a.start - b.start);

  if (intervals.length === 0) return 0;

  // Merge consecutive graphics separated by a brief < 0.55s pause
  const merged: Array<{ start: number; end: number }> = [intervals[0]];
  for (let i = 1; i < intervals.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = intervals[i];
    if (curr.start - prev.end < 0.55) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }

  let best = 0;
  for (const iv of merged) {
    if (nowSec < iv.start - 0.16 || nowSec > iv.end + 0.34) continue;
    const enter = interpolate(nowSec, [iv.start - 0.14, iv.start + 0.28], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.outExpo,
    });
    const exit = interpolate(nowSec, [iv.end - 0.12, iv.end + 0.32], [1, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: CURVES.kitDrift,
    });
    best = Math.max(best, Math.min(enter, exit));
  }
  return best;
}

export const VideoStage: React.FC<{
  timeline: TimelineEDL;
  brand: BrandKit;
  activeSceneIndex: number;
  splitMorph: number;
  displayFamily: string;
  serifFamily: string;
  effectiveStyle: ResolvedEditingStyle;
  variation: VariationProfile;
  usePrimaryVideoAudio?: boolean;
}> = ({
  timeline,
  brand,
  activeSceneIndex,
  splitMorph,
  displayFamily,
  serifFamily,
  effectiveStyle,
  variation,
  usePrimaryVideoAudio = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, width: compW, height: compH } = useVideoConfig();
  const isRendering = getRemotionEnvironment().isRendering;
  const isLandscape = compW > compH;
  const isCompactRatio = compH < 1500 && !isLandscape;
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
  const framingMode: FramingMode = timeline.framingMode ?? "auto";
  const activeShot = timeline.cameraShots?.find(
    (sh) => nowSec >= sh.startSec && nowSec < sh.endSec
  );

  // In "auto-active-speaker", explicitly lock to the active speaker's face coordinates in this shot
  const activeSpeakerCoord =
    activeShot?.speakers && activeShot.speakers.length > 0
      ? activeShot.speakers[
          Math.min(
            activeShot.speakers.length - 1,
            Math.max(0, activeShot.activeSpeakerIndex ?? 0)
          )
        ]
      : null;

  const targetFocusX =
    activeScene.focusX ??
    (framingMode === "auto-active-speaker" && activeSpeakerCoord
      ? activeSpeakerCoord.focusX
      : activeShot?.focusX) ??
    timeline.source.faceCenterX;
  const targetFocusY =
    activeScene.focusY ??
    (framingMode === "auto-active-speaker" && activeSpeakerCoord
      ? activeSpeakerCoord.focusY
      : activeShot?.focusY) ??
    timeline.source.faceCenterY;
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
  const isLimeKinetic = effectiveStyle === "lime-kinetic";
  const isSaasStudio = effectiveStyle === "saas-studio";
  const isAppleKeynote = effectiveStyle === "apple-keynote";
  const isDomeStyle =
    effectiveStyle === "dome-infographic" || effectiveStyle === "data-cards";

  // In "apple-keynote", split scenes are pure full-screen 3-zone dark slides (no talking-head box!)
  // In "data-cards", hide the bottom dome cleanly during full-screen animated-metric math breakdowns
  const hasFullMathActive =
    (isAppleKeynote && splitMorph > 0.55) ||
    (effectiveStyle === "data-cards" &&
      splitMorph > 0.5 &&
      timeline.graphics.some(
        (g) =>
          g.type === "animated-metric" &&
          nowSec >= g.startSec &&
          nowSec <= g.endSec
      ));

  const splitTopPx = Math.round(compH * brand.frameStyle.splitRatioTop);
  const pipMarginX = isLandscape ? 60 : 52;
  const pipBottomMargin = isLandscape ? 120 : isCompactRatio ? 140 : 200;
  const pipWidth = isLandscape
    ? Math.round(compW * 0.45)
    : compW - pipMarginX * 2;
  const pipHeight = isLandscape
    ? Math.round(compH * 0.68)
    : timeline.source.sourceAspect === "16:9"
      ? Math.min(
          Math.round(compH - splitTopPx - pipBottomMargin),
          Math.round(pipWidth * (9 / 16))
        )
      : Math.max(240, compH - splitTopPx - pipBottomMargin);

  const pipLeft = isLandscape ? Math.round(compW - pipWidth - 68) : pipMarginX;
  const pipTop = isLandscape
    ? Math.round((compH - pipHeight) * 0.42)
    : timeline.source.sourceAspect === "16:9"
      ? splitTopPx +
        Math.max(
          16,
          Math.round((compH - splitTopPx - pipBottomMargin - pipHeight) * 0.22)
        )
      : splitTopPx;

  // Semicircular Bottom Dome geometry for "dome-infographic" & "data-cards"
  const domeW = isLandscape ? Math.round(compW * 0.48) : Math.round(compW * 1.055);
  const domeH = isLandscape
    ? Math.round(compH * 0.68)
    : Math.round(compH * 0.354);
  const domeLeft = isLandscape
    ? Math.round(compW - domeW - 44)
    : Math.round((compW - domeW) / 2);
  const domeTop = compH - domeH;

  // In "motion-canvas", cutaway morphs speaker into a sleek circular avatar bubble
  const avatarSize = isLandscape ? 136 : isCompactRatio ? 124 : 148;
  const avatarLeft =
    variation.avatarCorner === "bottom-right"
      ? compW - (isLandscape ? 88 : SAFE_ZONE.right) - avatarSize + 8
      : (isLandscape ? 88 : SAFE_ZONE.left) - 8;
  const avatarTop = compH - (isLandscape ? 120 : isCompactRatio ? 150 : SAFE_ZONE.bottom + 170) - avatarSize;

  // In "paper-collage", cutaway places speaker inside a tilted white-bordered Polaroid frame!
  const polaroidW = isLandscape
    ? Math.round(compW * 0.42)
    : timeline.source.sourceAspect === "16:9"
      ? Math.round(compW * 0.78)
      : Math.round(compW * 0.57);
  const polaroidH = isLandscape
    ? Math.round(compH * 0.62)
    : Math.min(Math.round(compH * 0.42), timeline.source.sourceAspect === "16:9" ? 490 : 660);
  const polaroidLeft = isLandscape
    ? Math.round(compW - polaroidW - 72)
    : Math.round((compW - polaroidW) / 2);
  const polaroidTop = isLandscape
    ? Math.round((compH - polaroidH) * 0.42)
    : compH - (isCompactRatio ? 140 : SAFE_ZONE.bottom + 135) - polaroidH;

  // In "dark-spotlight", speaker sits cinematically in the lower portion emerging from pure black overhead cone!
  const spotBoxTop = isDarkSpotlight
    ? Math.round(compH * (isLandscape ? 0.25 : 0.42))
    : 0;
  const spotBoxH = isDarkSpotlight ? compH - spotBoxTop : compH;

  // In "saas-studio", cutaway nests the talking-head neatly into a soft-shadow rounded preview card
  const saasCardW = isLandscape
    ? Math.round(compW * 0.44)
    : timeline.source.sourceAspect === "16:9"
      ? Math.round(compW * 0.8)
      : Math.round(compW * 0.5);
  const saasCardH = isLandscape
    ? Math.round(compH * 0.62)
    : Math.min(Math.round(compH * 0.38), timeline.source.sourceAspect === "16:9" ? 484 : 560);
  const saasCardLeft = isLandscape
    ? Math.round(compW - saasCardW - 68)
    : Math.round((compW - saasCardW) / 2);
  const saasCardTop = isLandscape
    ? Math.round((compH - saasCardH) * 0.44)
    : compH - (isCompactRatio ? 130 : SAFE_ZONE.bottom + 125) - saasCardH;

  const targetLeft = isMotionCanvas
    ? avatarLeft
    : isDomeStyle
      ? domeLeft
      : isPaperCollage
        ? polaroidLeft
        : isSaasStudio
          ? saasCardLeft
          : isDarkSpotlight
            ? 0
            : pipLeft;
  const targetTop = isMotionCanvas
    ? avatarTop
    : isDomeStyle
      ? domeTop
      : isPaperCollage
        ? polaroidTop
        : isSaasStudio
          ? saasCardTop
          : isDarkSpotlight
            ? spotBoxTop
            : pipTop;
  const targetW = isMotionCanvas
    ? avatarSize
    : isDomeStyle
      ? domeW
      : isPaperCollage
        ? polaroidW
        : isSaasStudio
          ? saasCardW
          : isDarkSpotlight
            ? compW
            : pipWidth;
  const targetH = isMotionCanvas
    ? avatarSize
    : isDomeStyle
      ? domeH
      : isPaperCollage
        ? polaroidH
        : isSaasStudio
          ? saasCardH
          : isDarkSpotlight
            ? spotBoxH
            : pipHeight;
  const targetRadius = isMotionCanvas
    ? avatarSize / 2
    : isDomeStyle
      ? Math.round(domeW / 2)
      : isPaperCollage
        ? 14
        : isSaasStudio
          ? 24
          : isDarkSpotlight
            ? 0
            : isSketchBoard
              ? 8
              : brand.frameStyle.cornerRadius;

  // Continuously morphed frame geometry (0 = ALWAYS full-frame monologue zoom, 1 = split/spotlight stage!)
  const boxLeft = interpolate(splitMorph, [0, 1], [0, targetLeft]);
  const boxTop = interpolate(splitMorph, [0, 1], [0, targetTop]);
  const boxWidth = interpolate(splitMorph, [0, 1], [compW, targetW]);
  const boxHeight = interpolate(splitMorph, [0, 1], [compH, targetH]);
  const boxRadius = interpolate(splitMorph, [0, 1], [0, targetRadius]);
  const polaroidRotateDeg = isPaperCollage
    ? splitMorph * variation.cardTiltDeg
    : 0;

  // Compute mathematically dead-centered object-position for current morphed box.
  // CRITICAL GUARD: On 16:9 multi-speaker shots inside a tall/square box (ratio < 1.35),
  // NEVER center on the empty wall between speakers — snap to an actual speaker's face!
  // Inside a wide ~16:9 card (ratio >= 1.35, e.g. saas-studio, sketch-board, dome),
  // center on the speakers' midpoint so BOTH speakers are cleanly visible together!
  let effectiveFocusX = liveFocusX;
  let effectiveFocusY = liveFocusY;
  const boxRatio = boxWidth / Math.max(1, boxHeight);
  if (
    timeline.source.sourceAspect === "16:9" &&
    activeShot?.speakers &&
    activeShot.speakers.length >= 2
  ) {
    if (boxRatio >= 1.35) {
      const avgX =
        activeShot.speakers.reduce((acc, sp) => acc + sp.focusX, 0) /
        activeShot.speakers.length;
      const avgY =
        activeShot.speakers.reduce((acc, sp) => acc + sp.focusY, 0) /
        activeShot.speakers.length;
      effectiveFocusX = avgX;
      effectiveFocusY = avgY;
    } else {
      let nearest = activeShot.speakers[0];
      let bestDist = Math.abs(nearest.focusX - liveFocusX);
      for (const sp of activeShot.speakers) {
        const d = Math.abs(sp.focusX - liveFocusX);
        if (d < bestDist) {
          bestDist = d;
          nearest = sp;
        }
      }
      effectiveFocusX = nearest.focusX;
      effectiveFocusY = nearest.focusY;
    }
  }

  const objPosX = computeDeadCenterObjectPosX(
    effectiveFocusX,
    timeline.source.sourceAspect,
    boxWidth,
    boxHeight
  );
  const objPosY = Math.round(Math.max(0.18, Math.min(0.62, effectiveFocusY)) * 100);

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

      {/* DARK SPOTLIGHT NOIR OVERHEAD VOLUMETRIC CONE BEAM (fades cleanly out during full-frame monologue!) */}
      {isDarkSpotlight && splitMorph > 0.01 && (
        <AbsoluteFill style={{ pointerEvents: "none", zIndex: 2, opacity: splitMorph }}>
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

      {/* Primary Talking-Head Video Layer:
          - Keeps the primary <OffthreadVideo> PERSISTENTLY MOUNTED in Live Preview (NEVER unmounted across
            splitMorph / B-roll / multi-speaker transitions!) so the browser HTML5 decoder stays 100%
            frame-locked with the timeline playhead and audio!
          - In multi-speaker split (2-3 foreground speakers on 16:9 during full-frame monologue), Panel 0
            IS the persistent primary video while secondary panel(s) stay pre-synced underneath. */}
      {(() => {
        const hideTalkingHead = isBroll || hasFullMathActive;

        // Resolve active Smart Framing Mode (8 modes!)
        const isGamingFullPip =
          !hideTalkingHead &&
          !isLandscape &&
          framingMode === "gaming-full-pip";
        const isGamingSplit =
          !hideTalkingHead &&
          !isLandscape &&
          (framingMode === "gaming-split" ||
            (framingMode === "auto" &&
              Boolean(timeline.source.hasGamingFacecam && timeline.source.facecamBox)));
        const isFullNoCrop = !hideTalkingHead && framingMode === "full-no-crop";

        const defaultFacecam: FacecamBox = timeline.source.facecamBox ?? {
          x: 0.02,
          y: 0.62,
          w: 0.24,
          h: 0.34,
          corner: "bottom-left",
        };

        // Multi-speaker stacking rules per framingMode:
        // - "full-1-person" & "auto-active-speaker": NEVER stack (always 100% single active speaker)
        // - "podcast-2-split": ALWAYS stack 2 panels (Top = Left speaker, Bottom = Right speaker)
        // - "auto" & "auto-stack-2": auto-stack when >=2 speakers share a 16:9 shot
        const canStackMulti =
          !hideTalkingHead &&
          !isLandscape &&
          !isGamingFullPip &&
          !isGamingSplit &&
          !isFullNoCrop &&
          framingMode !== "full-1-person" &&
          framingMode !== "auto-active-speaker";

        const rawMultiSpeakers =
          canStackMulti && framingMode === "podcast-2-split"
            ? activeShot?.speakers && activeShot.speakers.length >= 2
              ? activeShot.speakers.slice(0, 2)
              : [
                  activeShot?.speakers?.[0] ?? { focusX: 0.27, focusY: 0.34 },
                  { focusX: 0.73, focusY: 0.34 },
                ]
            : canStackMulti &&
                timeline.source.sourceAspect === "16:9" &&
                splitMorph < 0.25 &&
                activeShot?.speakers &&
                activeShot.speakers.length >= 2
              ? activeShot.speakers.slice(0, framingMode === "auto-stack-2" ? 2 : 3)
              : null;

        const multiSpeakers = rawMultiSpeakers;
        const isMultiActive = Boolean(multiSpeakers && multiSpeakers.length >= 2);
        const panelCount = isMultiActive ? multiSpeakers!.length : 1;
        const panelH = Math.ceil(compH / panelCount);
        const multiOpacity = isMultiActive
          ? framingMode === "podcast-2-split"
            ? 1
            : Math.max(0, Math.min(1, 1 - splitMorph * 4))
          : 0;

        // Determine max speakers in clip so preview can keep secondary decoder pre-synced without remounting
        const maxSpeakersInClip =
          !isLandscape && framingMode === "podcast-2-split"
            ? 2
            : !isLandscape && timeline.source.sourceAspect === "16:9"
              ? Math.min(
                  3,
                  (timeline.cameraShots ?? []).reduce(
                    (mx, sh) => Math.max(mx, sh.speakers?.length ?? 1),
                    1
                  )
                )
              : 1;

        // Primary video (Panel 0 when multi-speaker split is active, gameplay bottom in gaming-split, or morphed box)
        const primaryVisible = !hideTalkingHead;
        const mountPrimary = !isRendering || primaryVisible;

        const gamingTopH = Math.round(compH * 0.34);
        const gamingBottomH = compH - gamingTopH;
        // Shift gameplay crop gently away from the webcam corner so gameplay center shines
        const gameplayPosX =
          defaultFacecam.x < 0.35
            ? 60
            : defaultFacecam.x + defaultFacecam.w > 0.65
              ? 40
              : 50;

        const p0PosX = isMultiActive
          ? computeDeadCenterObjectPosX(multiSpeakers![0].focusX, "16:9", compW, panelH)
          : isGamingSplit || isGamingFullPip
            ? gameplayPosX
            : objPosX;
        const p0PosY = isMultiActive
          ? Math.round(Math.max(0.16, Math.min(0.62, multiSpeakers![0].focusY)) * 100)
          : isGamingSplit || isGamingFullPip
            ? 50
            : objPosY;
        const p0Scale = isMultiActive
          ? Number((scale * 1.16).toFixed(4))
          : isFullNoCrop
            ? 1
            : Number(scale.toFixed(4));

        const primaryStyle: React.CSSProperties = isFullNoCrop
          ? {
              position: "absolute",
              inset: 0,
              overflow: "hidden",
              zIndex: 1,
              border: "none",
              boxShadow: "none",
            }
          : isGamingSplit
            ? {
                position: "absolute",
                left: 0,
                top: gamingTopH,
                width: compW,
                height: gamingBottomH,
                overflow: "hidden",
                zIndex: 1,
                borderTop: `3px solid ${brand.colors.accent}`,
                boxShadow: "0 -6px 20px rgba(0,0,0,0.45)",
              }
            : isGamingFullPip
              ? {
                  position: "absolute",
                  inset: 0,
                  overflow: "hidden",
                  zIndex: 1,
                  border: "none",
                  boxShadow: "none",
                }
              : isMultiActive
                ? {
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: compW,
                    height: panelH,
                    borderRadius: 0,
                    overflow: "hidden",
                    zIndex: 1,
                    opacity: multiOpacity,
                    border: "none",
                    boxShadow: "none",
                  }
                : {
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
              visibility: primaryVisible ? "visible" : "hidden",
              opacity: primaryVisible ? 1 : 0,
              pointerEvents: primaryVisible ? "auto" : "none",
              border: isDarkSpotlight
                ? "none"
                : splitMorph > 0.05
                  ? isMotionCanvas
                    ? `4px solid ${brand.colors.accent}`
                    : isLimeKinetic
                      ? `3px solid ${brand.colors.accent}`
                      : isSaasStudio
                        ? "2px solid rgba(17, 24, 39, 0.1)"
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
                    : isLimeKinetic
                      ? `0 22px 54px rgba(0, 0, 0, 0.5), 0 0 28px ${brand.colors.accentSoft}`
                      : isSaasStudio
                        ? "0 18px 42px rgba(15, 23, 42, 0.14)"
                        : isPaperCollage
                          ? "0 26px 56px rgba(0, 0, 0, 0.32)"
                          : `0 20px 48px rgba(0, 0, 0, ${(0.28 * splitMorph).toFixed(3)})`
                  : "none",
            };

        const secondaryIndices = isRendering
          ? isMultiActive
            ? Array.from({ length: panelCount - 1 }, (_, k) => k + 1)
            : []
          : maxSpeakersInClip >= 2
            ? Array.from({ length: maxSpeakersInClip - 1 }, (_, k) => k + 1)
            : [];

        const isDepthStyle = isDepthEditorialStyle(effectiveStyle);
        const hasSubjectMask = Boolean(
          timeline.source.subjectForegroundUrl &&
            !isMultiActive &&
            !isGamingSplit &&
            !isGamingFullPip &&
            !isFullNoCrop
        );

        const pipW = Math.round(compW * 0.34);
        const pipH = Math.round(compW * 0.31);
        const pipOnLeft =
          defaultFacecam.corner === "top-left" ||
          defaultFacecam.corner === "bottom-left";
        const pipBoxStyle: React.CSSProperties = {
          position: "absolute",
          top: SAFE_ZONE.top + 18,
          left: pipOnLeft ? 34 : undefined,
          right: pipOnLeft ? undefined : 34,
          width: pipW,
          height: pipH,
          borderRadius: 22,
          overflow: "hidden",
          zIndex: 10,
          border: `3.5px solid ${brand.colors.accent}`,
          boxShadow: "0 18px 42px rgba(0,0,0,0.58)",
          backgroundColor: "#0a0c10",
        };

        return (
          <>
            {/* Ambient Blurred Video Fill behind "Full tanpa crop" (100% uncropped letterbox) */}
            {isFullNoCrop && timeline.source.talkingHeadUrl && (
              <AbsoluteFill
                style={{
                  overflow: "hidden",
                  zIndex: 0,
                  pointerEvents: "none",
                }}
              >
                <OffthreadVideo
                  src={timeline.source.talkingHeadUrl}
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    filter: "blur(30px) brightness(0.46) saturate(1.18)",
                    transform: "scale(1.14)",
                  }}
                />
              </AbsoluteFill>
            )}

            {/* Top Streamer Facecam Panel in "Gaming split atas-bawah" */}
            {isGamingSplit && timeline.source.talkingHeadUrl && (
              <div
                key="gaming-facecam-top"
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: compW,
                  height: gamingTopH,
                  overflow: "hidden",
                  zIndex: 2,
                  backgroundColor: "#090b0f",
                }}
              >
                <OffthreadVideo
                  src={timeline.source.talkingHeadUrl}
                  muted
                  style={computeSubRectCoverStyle(
                    defaultFacecam,
                    compW,
                    gamingTopH,
                    timeline.source.sourceAspect === "16:9" ? 16 / 9 : 1
                  )}
                />
              </div>
            )}

            {/* Floating Streamer Facecam PiP in "Gaming full + facecam pojok" */}
            {isGamingFullPip && timeline.source.talkingHeadUrl && (
              <div key="gaming-facecam-pip" style={pipBoxStyle}>
                <OffthreadVideo
                  src={timeline.source.talkingHeadUrl}
                  muted
                  style={computeSubRectCoverStyle(
                    defaultFacecam,
                    pipW,
                    pipH,
                    timeline.source.sourceAspect === "16:9" ? 16 / 9 : 1
                  )}
                />
              </div>
            )}

            {mountPrimary && timeline.source.talkingHeadUrl && (
              <div key="primary-talking-head" style={primaryStyle}>
                {/* LAYER 1: Full Talking-Head / Gameplay / Uncropped Background Video */}
                <OffthreadVideo
                  src={timeline.source.talkingHeadUrl}
                  muted={!usePrimaryVideoAudio}
                  style={
                    isFullNoCrop
                      ? {
                          width: "100%",
                          height: "100%",
                          objectFit: "contain",
                          position: "relative",
                          zIndex: 1,
                          filter: "drop-shadow(0 18px 44px rgba(0,0,0,0.62))",
                        }
                      : {
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                          objectPosition: `${p0PosX}% ${p0PosY}%`,
                          transform: `scale(${p0Scale})`,
                          transformOrigin: `${p0PosX}% ${p0PosY}%`,
                          position: "relative",
                          zIndex: 1,
                        }
                  }
                />

                {/* LAYER 2 (BEHIND SPEAKER): Depth Editorial Typography, Light-Leaks, Oval, & Neon Blobs */}
                {isDepthStyle && !isMultiActive && (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 2,
                      pointerEvents: "none",
                    }}
                  >
                    <BehindSubjectLayer
                      effectiveStyle={effectiveStyle}
                      graphics={timeline.graphics}
                      captions={timeline.captions}
                      brand={brand}
                      displayFamily={displayFamily}
                      serifFamily={serifFamily}
                      variation={variation}
                      hasSubjectMask={hasSubjectMask}
                    />
                  </div>
                )}

                {/* LAYER 3 (FOREGROUND PERSON CUTOUT): Pixel-locked VP9 Alpha Person Matte Over Layer 2! */}
                {hasSubjectMask && timeline.source.subjectForegroundUrl && (
                  <OffthreadVideo
                    src={timeline.source.subjectForegroundUrl}
                    transparent
                    muted
                    style={{
                      position: "absolute",
                      inset: 0,
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: `${p0PosX}% ${p0PosY}%`,
                      transform: `scale(${p0Scale})`,
                      transformOrigin: `${p0PosX}% ${p0PosY}%`,
                      zIndex: 3,
                      pointerEvents: "none",
                    }}
                  />
                )}

                {/* LAYER 4 (IN FRONT OF PERSON): Handwritten Script, White Exposure Flash, & Cutaway Cards */}
                {isDepthStyle && !isMultiActive && (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      zIndex: 4,
                      pointerEvents: "none",
                    }}
                  >
                    <DepthForegroundAccentLayer
                      effectiveStyle={effectiveStyle}
                      graphics={timeline.graphics}
                      captions={timeline.captions}
                      activeScene={activeScene}
                      activeSceneIndex={activeSceneIndex}
                      displayFamily={displayFamily}
                      serifFamily={serifFamily}
                    />
                  </div>
                )}

                {/* Seamless top-feathered noir mask in Dark Spotlight mode (fades out cleanly during full-frame monologue!) */}
                {!isMultiActive && isDarkSpotlight && splitMorph > 0.01 && (
                  <>
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        right: 0,
                        top: 0,
                        height: 300,
                        opacity: splitMorph,
                        zIndex: 5,
                        background:
                          "linear-gradient(180deg, #050608 0%, rgba(5,6,8,0.82) 32%, rgba(5,6,8,0) 100%)",
                        pointerEvents: "none",
                      }}
                    />
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        opacity: splitMorph,
                        zIndex: 5,
                        background:
                          "radial-gradient(ellipse 72% 85% at 50% 55%, rgba(0,0,0,0) 46%, rgba(5,6,8,0.82) 100%)",
                        pointerEvents: "none",
                      }}
                    />
                  </>
                )}

                {/* Smooth bottom contrast scrim keeps captions crisp during single-box full-frame monologue */}
                {!isMultiActive && splitMorph < 0.98 && (
                  <div
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      bottom: 0,
                      height: 720,
                      opacity: 1 - splitMorph,
                      zIndex: 5,
                      background:
                        "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.46) 52%, rgba(0,0,0,0.74) 100%)",
                      pointerEvents: "none",
                    }}
                  />
                )}
              </div>
            )}

            {/* Secondary Multi-Speaker Panel(s) (Panel 1 / Panel 2) — persistently pre-synced in preview! */}
            {secondaryIndices.map((spIdx) => {
              const sp = isMultiActive ? multiSpeakers![spIdx] : null;
              const panelVisible = Boolean(sp);
              const spPosX = sp
                ? computeDeadCenterObjectPosX(sp.focusX, "16:9", compW, panelH)
                : 72;
              const spPosY = sp
                ? Math.round(Math.max(0.16, Math.min(0.62, sp.focusY)) * 100)
                : 34;
              const spScale = Number((scale * 1.16).toFixed(4));
              return (
                <div
                  key={`sp-panel-${spIdx}`}
                  style={{
                    position: "absolute",
                    left: 0,
                    right: 0,
                    top: panelVisible ? spIdx * panelH : 0,
                    height: panelVisible ? panelH : Math.ceil(compH / 2),
                    overflow: "hidden",
                    zIndex: panelVisible ? 2 : 0,
                    visibility: panelVisible ? "visible" : "hidden",
                    opacity: panelVisible ? multiOpacity : 0,
                    pointerEvents: "none",
                    borderTop: panelVisible ? `3px solid ${brand.colors.accent}` : "none",
                    boxShadow: panelVisible ? "0 -6px 18px rgba(0,0,0,0.45)" : "none",
                  }}
                >
                  <OffthreadVideo
                    src={timeline.source.talkingHeadUrl}
                    muted
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      objectPosition: `${spPosX}% ${spPosY}%`,
                      transform: `scale(${spScale})`,
                      transformOrigin: `${spPosX}% ${spPosY}%`,
                    }}
                  />
                </div>
              );
            })}

            {/* Clean bottom contrast scrim across multi-speaker split for razor-sharp subtitles */}
            {isMultiActive && (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: Math.round(compH * 0.34),
                  opacity: multiOpacity,
                  zIndex: 3,
                  background:
                    "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.48) 55%, rgba(0,0,0,0.78) 100%)",
                  pointerEvents: "none",
                }}
              />
            )}
          </>
        );
      })()}

      {/* B-Roll Cutaway Layer with smooth cross-reveal (Sequence starts clip cleanly at 0.0s!) */}
      {isBroll && activeScene.brollPath && (
        <AbsoluteFill style={{ overflow: "hidden", opacity: brollFade, zIndex: 15 }}>
          <Sequence
            from={sceneStartFrame}
            durationInFrames={sceneDurFrames}
            layout="none"
          >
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
          </Sequence>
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
