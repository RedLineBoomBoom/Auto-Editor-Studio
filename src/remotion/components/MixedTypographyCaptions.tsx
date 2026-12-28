import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type { CaptionChunk } from "../../schema/timeline.js";
import { CURVES, SAFE_ZONE } from "../theme/motion.js";
import type {
  ResolvedEditingStyle,
  VariationProfile,
} from "../theme/variation.js";

/**
 * Bold, punchy editorial mixed-typography captions:
 * - Strictly inside IG Reels / TikTok safe zone
 * - Bigger, heavier typography (64px Bold Display + 74px Italic Serif + 68px Extra-Bold Accent)
 * - Smoothly adapts position & ink contrast during editorial-split morphs
 * - Crisp word activation pop (no blur-in / cheap bounce)
 */
export const MixedTypographyCaptions: React.FC<{
  captions: CaptionChunk[];
  captionOffsetX?: number;
  captionOffsetY?: number;
  splitMorph: number;
  sourceAspect?: "9:16" | "16:9" | "other";
  brand: BrandKit;
  displayFamily: string;
  serifFamily: string;
  effectiveStyle: ResolvedEditingStyle;
  variation: VariationProfile;
}> = ({
  captions,
  captionOffsetX = 0,
  captionOffsetY = 0,
  splitMorph,
  sourceAspect,
  brand,
  displayFamily,
  serifFamily,
  effectiveStyle,
  variation,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames, width: compW, height: compH } = useVideoConfig();
  const isLandscape = compW > compH;
  const isCompactRatio = compH < 1500 && !isLandscape;
  const nowSec = frame / fps;

  const activeIndex = captions.findIndex(
    (c) => nowSec >= c.startSec && nowSec <= c.endSec
  );
  if (activeIndex === -1) return null;
  const activeChunk = captions[activeIndex];
  const nextChunk = captions[activeIndex + 1];
  const isLastChunk = activeIndex === captions.length - 1;
  const hasTrailingGap =
    isLastChunk || (nextChunk && nextChunk.startSec - activeChunk.endSec > 0.35);

  const isMotionCanvas = effectiveStyle === "motion-canvas";
  const isDarkSpotlight = effectiveStyle === "dark-spotlight";
  const isPaperCollage = effectiveStyle === "paper-collage";
  const isSketchBoard = effectiveStyle === "sketch-board";
  const isDomeStyle =
    effectiveStyle === "dome-infographic" || effectiveStyle === "data-cards";
  const isNewKeynoteOrSaas =
    effectiveStyle === "saas-studio" ||
    effectiveStyle === "apple-keynote" ||
    effectiveStyle === "lime-kinetic";
  const onCanvasBackdrop =
    !isDarkSpotlight &&
    splitMorph > 0.55 &&
    (isMotionCanvas ||
      isPaperCollage ||
      isSketchBoard ||
      isDomeStyle ||
      isNewKeynoteOrSaas ||
      sourceAspect === "16:9");
  const scale = brand.typography.captionScale;
  const ratioFontFactor = isLandscape ? 0.8 : isCompactRatio ? 0.82 : 1.0;
  const baseFontSize = Math.round(64 * scale * ratioFontFactor);

  // Compute exact bottom edge of the 16:9 split video box so 1-line AND 2-line captions
  // anchor cleanly without colliding upward into the video!
  const splitTopPx = Math.round(compH * brand.frameStyle.splitRatioTop);
  const pipWidth = compW - 52 * 2;
  const pipHeight = Math.round(pipWidth * (9 / 16));
  const pipTop =
    splitTopPx +
    Math.max(
      20,
      Math.round((compH - splitTopPx - 200 - pipHeight) * 0.22)
    );
  const pipBottomPx = pipTop + pipHeight;

  const targetSplitBottom = isLandscape
    ? 64
    : isCompactRatio
      ? 56
      : isMotionCanvas || isPaperCollage || isSketchBoard || isNewKeynoteOrSaas
        ? SAFE_ZONE.bottom - 18
        : SAFE_ZONE.bottom - 135;
  const defaultFullBottom = isLandscape ? 72 : isCompactRatio ? 66 : SAFE_ZONE.bottom + 8;
  const bottomPx = isDarkSpotlight
    ? isLandscape
      ? 72
      : isCompactRatio
        ? 68
        : SAFE_ZONE.bottom + 14
    : interpolate(splitMorph, [0, 1], [defaultFullBottom, targetSplitBottom]);

  const sideMargin = isLandscape
    ? 180
    : interpolate(splitMorph, [0, 1], [110, 76]);

  // Subtle chunk arrival lift (crisp 5-frame editorial settle)
  const chunkStartFrame = Math.round(activeChunk.startSec * fps);
  const chunkEndFrame = Math.min(
    durationInFrames - 2,
    Math.round(activeChunk.endSec * fps)
  );
  const chunkAge = Math.max(0, frame - chunkStartFrame);
  const chunkLift = interpolate(chunkAge, [0, 5], [8, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: CURVES.kitReveal,
  });

  // Silky smooth exit exhale on the final caption (or before a silent pause) so text NEVER snaps off abruptly!
  const exitFrames = isLastChunk ? Math.round(0.48 * fps) : Math.round(0.28 * fps);
  const exitProgress = hasTrailingGap
    ? interpolate(
        frame,
        [Math.max(chunkStartFrame + 4, chunkEndFrame - exitFrames), chunkEndFrame],
        [0, 1],
        {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: CURVES.kitDrift,
        }
      )
    : 0;
  const exitOpacity = 1 - exitProgress;
  const exitDropY = exitProgress * 10;
  const exitScale = 1 - exitProgress * 0.025;

  const verticalStyle: React.CSSProperties =
    isLandscape || isCompactRatio
      ? { bottom: bottomPx }
      : isDomeStyle && onCanvasBackdrop
        ? { top: 1055 }
        : effectiveStyle === "apple-keynote" && onCanvasBackdrop
          ? { top: 1380 }
          : !isMotionCanvas &&
              !isDarkSpotlight &&
              !isPaperCollage &&
              !isNewKeynoteOrSaas &&
              onCanvasBackdrop
            ? { top: pipBottomPx + 46 }
            : { bottom: bottomPx };

  // Use 2-tier hierarchy in motion-canvas, dark-spotlight, paper-collage, and dome/data styles!
  const useTwoTier =
    (isMotionCanvas || isDarkSpotlight || isPaperCollage || isDomeStyle) &&
    activeChunk.words.length >= 3;
  const splitIdx = useTwoTier
    ? Math.max(1, Math.min(activeChunk.words.length - 1, Math.floor(activeChunk.words.length / 2)))
    : 0;
  const topWords = useTwoTier ? activeChunk.words.slice(0, splitIdx) : [];
  const mainWords = useTwoTier ? activeChunk.words.slice(splitIdx) : activeChunk.words;

  const effectiveTreatment =
    variation.isGenerative && variation.captionAccentOverride !== "brand-default"
      ? variation.captionAccentOverride
      : (brand.typography.captionTreatment ?? "clean-stroke");

  const renderWord = (
    word: CaptionChunk["words"][number],
    idx: number,
    isLeadRow: boolean
  ) => {
    const isSpoken = nowSec >= word.startSec - 0.03;
    const isCurrent =
      nowSec >= word.startSec - 0.03 && nowSec <= word.endSec + 0.08;

    const wordStartFrame = Math.round(word.startSec * fps);
    const wordAge = Math.max(0, frame - wordStartFrame);
    const wordPop = isSpoken
      ? interpolate(wordAge, [0, 4], [0.95, 1.0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: CURVES.kitReveal,
        })
      : 0.98;

    const isSerif = word.style === "serif";
    const isAccent = word.style === "accent";
    const useRibbonBox =
      !isLeadRow &&
      !isDarkSpotlight &&
      effectiveTreatment === "ribbon-box" &&
      isAccent &&
      isSpoken;
    const useEditorialCaret =
      !isLeadRow && effectiveTreatment === "editorial-caret" && isSerif;
    const useUnderlineSweep =
      !isLeadRow && effectiveTreatment === "underline-sweep" && isAccent && isSpoken;

    const rowBaseSize = isLeadRow
      ? Math.round(38 * scale)
      : isMotionCanvas || isDarkSpotlight
        ? Math.round(76 * scale)
        : baseFontSize;

    const useWhiteHaloAccent =
      (isDomeStyle || effectiveTreatment === "white-halo") &&
      !onCanvasBackdrop &&
      isAccent &&
      !isLeadRow;

    const color = useRibbonBox
      ? brand.colors.accentText
      : useWhiteHaloAccent
        ? brand.colors.accent
        : isDarkSpotlight
          ? isAccent
            ? brand.colors.captionHighlight
            : isLeadRow
              ? "rgba(255, 255, 255, 0.78)"
              : "#FFFFFF"
          : onCanvasBackdrop
            ? isAccent
              ? brand.colors.accent
              : isLeadRow
                ? brand.colors.textMuted
                : brand.colors.textPrimary
            : isAccent
              ? brand.colors.captionHighlight
              : isLeadRow
                ? "rgba(255, 255, 255, 0.84)"
                : brand.colors.captionText;

    const caretBlink =
      useEditorialCaret && isCurrent
        ? 0.45 + 0.55 * Math.abs(Math.sin(frame * 0.28))
        : 0.92;

    return (
      <span
        key={`${activeChunk.id}-${isLeadRow ? "lead" : "main"}-${idx}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          fontFamily: isSerif && !isLeadRow ? serifFamily : displayFamily,
          fontStyle: isSerif && !isLeadRow ? "italic" : "normal",
          fontWeight: isLeadRow ? 700 : isSerif ? 700 : isAccent ? 900 : 800,
          fontSize: isLeadRow
            ? rowBaseSize
            : isSerif
              ? Math.round(rowBaseSize * 1.16)
              : isAccent
                ? Math.round(rowBaseSize * 1.05)
                : rowBaseSize,
          letterSpacing: isSerif && !isLeadRow ? "0.005em" : "-0.024em",
          color,
          opacity: isSpoken ? 1 : onCanvasBackdrop ? 0.68 : 0.78,
          ...(useRibbonBox
            ? {
                backgroundColor: brand.colors.accent,
                padding: "4px 20px 7px",
                borderRadius: 14,
                boxShadow: "0 10px 26px rgba(0, 0, 0, 0.36)",
                WebkitTextStroke: "0px transparent",
                textShadow: "none",
                transform: `rotate(${(variation.cardTiltDeg === 0 ? -1.5 : variation.cardTiltDeg * 0.7).toFixed(1)}deg) scale(${(isCurrent ? 1.05 : wordPop).toFixed(3)})`,
              }
            : {
                WebkitTextStroke: onCanvasBackdrop
                  ? "0px transparent"
                  : useWhiteHaloAccent
                    ? "8px rgba(255, 255, 255, 0.96)"
                    : isLeadRow
                      ? "3px rgba(10, 12, 16, 0.88)"
                      : "5px rgba(10, 12, 16, 0.92)",
                paintOrder: "stroke fill",
                textShadow: onCanvasBackdrop
                  ? "none"
                  : `0 4px 16px rgba(0, 0, 0, 0.72), 0 1px 4px rgba(0, 0, 0, 0.88)`,
                borderBottom: useUnderlineSweep
                  ? `5px solid ${onCanvasBackdrop ? brand.colors.accent : brand.colors.captionHighlight}`
                  : "none",
                transform: `scale(${(isCurrent && isAccent && !isLeadRow ? 1.05 : wordPop).toFixed(3)})`,
              }),
        }}
      >
        {useEditorialCaret && isSpoken && (
          <span
            style={{
              display: "inline-block",
              width: 6,
              height: Math.round(rowBaseSize * 0.98),
              borderRadius: 4,
              marginRight: 10,
              backgroundColor: onCanvasBackdrop
                ? brand.colors.accent
                : brand.colors.captionHighlight,
              opacity: caretBlink,
              boxShadow: onCanvasBackdrop
                ? "none"
                : "0 2px 8px rgba(0,0,0,0.7)",
            }}
          />
        )}
        {word.text}
      </span>
    );
  };

  return (
    <div
      style={{
        position: "absolute",
        left: sideMargin,
        right: sideMargin,
        ...verticalStyle,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: useTwoTier ? 6 : 0,
        pointerEvents: "none",
        zIndex: 30,
        opacity: exitOpacity,
        transform: `translate3d(${captionOffsetX.toFixed(1)}px, ${(chunkLift + exitDropY + captionOffsetY).toFixed(1)}px, 0) scale(${exitScale.toFixed(4)})`,
      }}
    >
      {useTwoTier && (
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            alignItems: "baseline",
            columnGap: 10,
            maxWidth: 840,
            textAlign: "center",
            lineHeight: 1.15,
          }}
        >
          {topWords.map((w, i) => renderWord(w, i, true))}
        </div>
      )}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          alignItems: "baseline",
          columnGap: 16,
          rowGap: 8,
          maxWidth: 880,
          textAlign: "center",
          lineHeight: 1.12,
        }}
      >
        {mainWords.map((w, i) => renderWord(w, i, false))}
      </div>
    </div>
  );
};
