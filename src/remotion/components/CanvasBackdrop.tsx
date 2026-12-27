import React from "react";
import { AbsoluteFill } from "remotion";
import type { BrandKit } from "../../schema/brand.js";
import type {
  ResolvedEditingStyle,
  VariationProfile,
} from "../theme/variation.js";

/**
 * Renders original editorial surfaces + dedicated backdrops for Paper Collage & Sketch Board
 * while always inheriting the active Brand Kit's color system.
 */
export const CanvasBackdrop: React.FC<{
  brand: BrandKit;
  effectiveStyle?: ResolvedEditingStyle;
  parallaxY?: number;
  variation?: VariationProfile;
}> = ({ brand, effectiveStyle, parallaxY = 0, variation }) => {
  const { colors } = brand;
  const surfaceStyle =
    variation?.isGenerative &&
    variation.surfaceOverride &&
    variation.surfaceOverride !== "brand-default"
      ? variation.surfaceOverride
      : brand.surfaceStyle;

  if (effectiveStyle === "paper-collage") {
    return (
      <AbsoluteFill style={{ backgroundColor: colors.canvasBg, overflow: "hidden" }}>
        {/* Fine tactile paper grain */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `radial-gradient(${colors.canvasPattern} 1.4px, transparent 1.4px)`,
            backgroundSize: "18px 18px",
            opacity: 0.95,
          }}
        />
        {/* Layered paper-cutout corner silhouettes drifting smoothly with 2.5D parallax */}
        <div
          style={{
            position: "absolute",
            top: -80,
            right: -90,
            width: 440,
            height: 440,
            borderRadius: 68,
            backgroundColor: colors.surface,
            border: "12px solid #FAF9F6",
            boxShadow: "0 24px 56px rgba(0,0,0,0.18)",
            transform: `translate3d(0, ${(parallaxY * 1.1).toFixed(1)}px, 0) rotate(14deg)`,
            opacity: 0.85,
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: 180,
            left: -130,
            width: 360,
            height: 360,
            borderRadius: 56,
            backgroundColor: colors.accentSoft,
            border: "10px solid #FAF9F6",
            boxShadow: "0 20px 44px rgba(0,0,0,0.14)",
            transform: `translate3d(0, ${(-parallaxY * 0.85).toFixed(1)}px, 0) rotate(-11deg)`,
            opacity: 0.9,
          }}
        />
      </AbsoluteFill>
    );
  }

  if (effectiveStyle === "sketch-board") {
    return (
      <AbsoluteFill style={{ backgroundColor: colors.canvasBg, overflow: "hidden" }}>
        {/* Drafting board fine dot-grid + studio registration frame */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `radial-gradient(${colors.canvasPattern} 1.3px, transparent 1.3px)`,
            backgroundSize: "28px 28px",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 44,
            left: 44,
            right: 44,
            bottom: 44,
            border: `2px dashed ${colors.surfaceBorder}`,
            borderRadius: 20,
          }}
        />
      </AbsoluteFill>
    );
  }

  if (effectiveStyle === "lime-kinetic") {
    return (
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(ellipse 85% 60% at 50% 12%, #132A1B 0%, #09130D 62%, #050A07 100%)",
          overflow: "hidden",
        }}
      >
        {/* Subtle corner architectural grid + sweeping glowing lime vector arc */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `
              linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px),
              linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)
            `,
            backgroundSize: "72px 72px",
            opacity: 0.55,
          }}
        />
        <svg
          width="1080"
          height="1920"
          viewBox="0 0 1080 1920"
          style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.72 }}
        >
          <path
            d={`M -80 ${540 + parallaxY * 2} Q 540 ${260 - parallaxY} 1160 ${620 + parallaxY}`}
            fill="none"
            stroke={colors.accent}
            strokeWidth="7"
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 18px ${colors.accent})` }}
          />
          <path
            d={`M -60 ${1520 - parallaxY} Q 540 ${1360 + parallaxY} 1140 ${1600 - parallaxY}`}
            fill="none"
            stroke={colors.accent}
            strokeWidth="4"
            strokeOpacity="0.45"
          />
        </svg>
      </AbsoluteFill>
    );
  }

  if (effectiveStyle === "saas-studio") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#FFFFFF", overflow: "hidden" }}>
        {/* Crisp SaaS vertical column guides */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "linear-gradient(to right, rgba(17,24,39,0.045) 1px, transparent 1px)",
            backgroundSize: "270px 100%",
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 65%, #F1F5F9 100%)",
            opacity: 0.65,
          }}
        />
      </AbsoluteFill>
    );
  }

  if (effectiveStyle === "apple-keynote") {
    return (
      <AbsoluteFill style={{ backgroundColor: "#03060B", overflow: "hidden" }}>
        {/* Signature soft dark-navy radial top glow */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse 82% 48% at 50% 18%, rgba(10, 132, 255, 0.2) 0%, rgba(6, 24, 43, 0.55) 45%, #03060B 82%)",
          }}
        />
      </AbsoluteFill>
    );
  }

  if (effectiveStyle === "dome-infographic" || effectiveStyle === "data-cards") {
    const useDotVariant = surfaceStyle === "paper-grain" || surfaceStyle === "atelier-grid";
    const gridPx = surfaceStyle === "swiss-grid" ? "76px 76px" : "48px 48px";
    return (
      <AbsoluteFill style={{ backgroundColor: colors.canvasBg, overflow: "hidden" }}>
        {/* Crisp graph-paper grid or tactile dot-grid variation + soft brand-tinted ambient halo */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: useDotVariant
              ? `radial-gradient(${colors.canvasPattern} 1.6px, transparent 1.6px)`
              : `
              linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px),
              linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)
            `,
            backgroundSize: useDotVariant ? "28px 28px" : gridPx,
          }}
        />
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(ellipse 75% 42% at 50% 24%, ${colors.accentSoft} 0%, transparent 70%)`,
          }}
        />
      </AbsoluteFill>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: colors.canvasBg, overflow: "hidden" }}>
      {surfaceStyle === "paper-grain" && (
        <>
          {/* Fine tactile paper dot texture + warm subtle vignette */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `radial-gradient(${colors.canvasPattern} 1.25px, transparent 1.25px)`,
              backgroundSize: "24px 24px",
              opacity: 0.9,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.03) 100%)",
            }}
          />
        </>
      )}

      {surfaceStyle === "hairline-dark" && (
        <>
          {/* Quiet luxury matte obsidian with refined vertical editorial rules */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `linear-gradient(90deg, ${colors.canvasPattern} 1px, transparent 1px)`,
              backgroundSize: "180px 100%",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 64,
              left: 64,
              right: 64,
              height: 1,
              backgroundColor: colors.surfaceBorder,
            }}
          />
        </>
      )}

      {surfaceStyle === "swiss-grid" && (
        <>
          {/* Crisp architectural Swiss grid with 12-column guide hairlines */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `
                linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px),
                linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)
              `,
              backgroundSize: "90px 90px",
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 0,
              left: 64,
              bottom: 0,
              width: 1,
              backgroundColor: colors.surfaceBorder,
            }}
          />
        </>
      )}

      {surfaceStyle === "soft-card" && (
        <>
          {/* Warm organic stone surface with subtle tonal horizon */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `linear-gradient(180deg, ${colors.canvasBg} 0%, ${colors.surface} 100%)`,
              opacity: 0.85,
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `radial-gradient(${colors.canvasPattern} 1px, transparent 1px)`,
              backgroundSize: "32px 32px",
            }}
          />
        </>
      )}

      {surfaceStyle === "blueprint-grid" && (
        <>
          {/* Deep architectural blueprint square grid + subtle top tonal highlight */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `
                linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px),
                linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)
              `,
              backgroundSize: "64px 64px",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: `radial-gradient(circle at 50% 18%, ${colors.accentSoft} 0%, transparent 56%)`,
            }}
          />
          <div
            style={{
              position: "absolute",
              top: 52,
              left: 52,
              right: 52,
              bottom: 52,
              border: `1px solid ${colors.surfaceBorder}`,
              borderRadius: 24,
              pointerEvents: "none",
            }}
          />
        </>
      )}

      {surfaceStyle === "atelier-grid" && (
        <>
          {/* Bright tactile light-mode UI canvas with fine grid & subtle studio dots */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `
                linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px),
                linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)
              `,
              backgroundSize: "56px 56px",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              backgroundImage: `radial-gradient(${colors.canvasPattern} 1.6px, transparent 1.6px)`,
              backgroundSize: "56px 56px",
              backgroundPosition: "28px 28px",
            }}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0) 40%, rgba(0,0,0,0.03) 100%)",
            }}
          />
        </>
      )}
    </AbsoluteFill>
  );
};
