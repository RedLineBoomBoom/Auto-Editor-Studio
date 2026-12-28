import React, { useMemo, useState } from "react";
import { Compass, Play, Shuffle, Store, Users, Wallet } from "lucide-react";
import {
  resolveSceneEffectiveStyle,
  resolveVariationProfile,
} from "../../remotion/theme/variation";
import type {
  BrandKit,
  EditingStyle,
  OutputAspectRatio,
  StyleMode,
} from "../types";

const STYLE_LABELS: Record<string, string> = {
  "editorial-split": "Editorial Split-Screen",
  "motion-canvas": "Motion Canvas Full-Screen",
  "dark-spotlight": "Dark Spotlight Noir",
  "paper-collage": "Paper Collage Parallax",
  "sketch-board": "Sketch Board Editorial",
  "dome-infographic": "Dome Arch Infographic",
  "data-cards": "Data Cards & Visual Math",
  "lime-kinetic": "Emerald Lime 2.5D",
  "saas-studio": "White SaaS Dashboard",
  "apple-keynote": "Apple Dark Keynote",
  "amber-noir": "Amber Noir Light-Leak (Text Behind)",
  "quiet-luxury": "Quiet-Luxury Plum (Text Behind)",
  "kinetic-lime": "Kinetic Lime Collage (Text Behind)",
  "royal-cobalt": "Royal Cobalt Cream (Text Behind)",
};

function getBackdropStyle(brand: BrandKit): React.CSSProperties {
  const { surfaceStyle, colors } = brand;
  switch (surfaceStyle) {
    case "paper-grain":
      return {
        backgroundColor: colors.canvasBg,
        backgroundImage: `radial-gradient(${colors.canvasPattern} 1.1px, transparent 1.1px)`,
        backgroundSize: "12px 12px",
      };
    case "hairline-dark":
      return {
        backgroundColor: colors.canvasBg,
        backgroundImage: `linear-gradient(90deg, ${colors.canvasPattern} 1px, transparent 1px)`,
        backgroundSize: "44px 100%",
      };
    case "swiss-grid":
      return {
        backgroundColor: colors.canvasBg,
        backgroundImage: `linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px), linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)`,
        backgroundSize: "22px 22px",
      };
    case "blueprint-grid":
      return {
        backgroundColor: colors.canvasBg,
        backgroundImage: `radial-gradient(circle at 50% 18%, ${colors.accentSoft} 0%, transparent 56%), linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px), linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)`,
        backgroundSize: "100% 100%, 20px 20px, 20px 20px",
      };
    case "atelier-grid":
      return {
        backgroundColor: colors.canvasBg,
        backgroundImage: `radial-gradient(${colors.canvasPattern} 1.2px, transparent 1.2px), linear-gradient(to right, ${colors.canvasPattern} 1px, transparent 1px), linear-gradient(to bottom, ${colors.canvasPattern} 1px, transparent 1px)`,
        backgroundSize: "18px 18px, 18px 18px, 18px 18px",
      };
    case "soft-card":
    default:
      return {
        backgroundColor: colors.canvasBg,
        backgroundImage: `linear-gradient(180deg, ${colors.canvasBg} 0%, ${colors.surface} 100%)`,
      };
  }
}

export interface StyleLivePreviewProps {
  brand: BrandKit;
  styleMode: StyleMode;
  editingStyle: EditingStyle;
  variationSeed: number;
  aspectRatio?: OutputAspectRatio;
  isActive: boolean;
  onShuffleSeed?: () => void;
}

export const StyleLivePreview: React.FC<StyleLivePreviewProps> = ({
  brand,
  styleMode,
  editingStyle,
  variationSeed,
  aspectRatio = "9:16",
  isActive,
  onShuffleSeed,
}) => {
  const [sceneSlot, setSceneSlot] = useState<0 | 1>(0);
  const [replayNonce, setReplayNonce] = useState(1);

  const mockTimeline = useMemo(
    () => ({
      styleMode,
      editingStyle: styleMode === "static" ? ("brand-default" as const) : editingStyle,
      variationSeed: styleMode === "generative" ? variationSeed : 0,
    }),
    [styleMode, editingStyle, variationSeed]
  );

  const effectiveStyle = resolveSceneEffectiveStyle(mockTimeline, brand, sceneSlot);
  const secondaryStyle = resolveSceneEffectiveStyle(mockTimeline, brand, 1);
  const primaryStyle = resolveSceneEffectiveStyle(mockTimeline, brand, 0);
  const variation = resolveVariationProfile(
    mockTimeline.variationSeed,
    mockTimeline.styleMode
  );

  if (!isActive) return null;

  const displayFontCss = `"${brand.typography.displayFont}", system-ui, sans-serif`;
  const serifFontCss = `"${brand.typography.serifFont}", Georgia, serif`;
  const radius = Math.max(4, Math.round(brand.frameStyle.cornerRadius * 0.55));

  const effectiveTreatment =
    variation.isGenerative && variation.captionAccentOverride !== "brand-default"
      ? variation.captionAccentOverride
      : (brand.typography.captionTreatment ?? "clean-stroke");

  const animKey = `${brand.id}-${effectiveStyle}-${variationSeed}-${sceneSlot}-${replayNonce}`;
  const isHookView = sceneSlot === 1 && editingStyle !== "auto-mix";

  const renderAccentWord = (word: string, onCanvas: boolean) => {
    if (effectiveTreatment === "ribbon-box" && effectiveStyle !== "dark-spotlight") {
      return (
        <span
          style={{
            display: "inline-block",
            fontFamily: displayFontCss,
            fontWeight: 900,
            backgroundColor: brand.colors.accent,
            color: brand.colors.accentText,
            padding: "1px 7px 2px",
            borderRadius: 5,
            transform: `rotate(${(variation.cardTiltDeg === 0 ? -1.5 : variation.cardTiltDeg * 0.65).toFixed(1)}deg)`,
            marginLeft: 3,
          }}
        >
          {word}
        </span>
      );
    }
    return (
      <span
        style={{
          display: "inline-block",
          fontFamily: displayFontCss,
          fontWeight: 900,
          color: onCanvas ? brand.colors.accent : brand.colors.captionHighlight,
          borderBottom:
            effectiveTreatment === "underline-sweep"
              ? `2.5px solid ${onCanvas ? brand.colors.accent : brand.colors.captionHighlight}`
              : "none",
          marginLeft: 3,
        }}
      >
        {word}
      </span>
    );
  };

  return (
    <div className="card" style={{ padding: 16 }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 12,
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 13.5, fontWeight: 800 }}>
            Live Preview Gambaran Render
          </span>
          <span className="badge neutral" style={{ fontSize: 10.5 }}>
            {aspectRatio}
          </span>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {styleMode === "generative" && onShuffleSeed && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "4px 9px", fontSize: 11 }}
              onClick={onShuffleSeed}
              title="Acak seed variasi secara real-time"
            >
              <Shuffle size={11} /> Acak Variasi
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "4px 8px", fontSize: 11 }}
            onClick={() => setReplayNonce((n) => n + 1)}
            title="Putar ulang animasi preview"
          >
            <Play size={11} /> Replay
          </button>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "212px minmax(0, 1fr)",
          gap: 16,
          alignItems: "start",
        }}
      >
        {/* 9:16 Live Animated Phone Preview */}
        <div
          key={animKey}
          style={{
            width: 212,
            aspectRatio: "9 / 16",
            borderRadius: 18,
            overflow: "hidden",
            position: "relative",
            border: "2px solid var(--border-strong)",
            boxShadow: "var(--phone-shadow)",
            marginBottom: 4,
            ...(effectiveStyle === "dark-spotlight"
              ? {
                  background: `radial-gradient(ellipse ${variation.spotlightWidthPct}% 58% at ${50 + variation.spotlightOffsetPct}% -2%, rgba(255,248,236,0.24) 0%, rgba(255,240,220,0.06) 44%, #050608 78%)`,
                  backgroundColor: "#050608",
                }
              : isHookView
                ? {
                    background:
                      "radial-gradient(circle at 50% 34%, #3c3a39 0%, #1d1e22 54%, #0e0f12 100%)",
                  }
                : getBackdropStyle(brand)),
          }}
        >
          {/* Optional Series Badge */}
          {brand.seriesBadge && (
            <span
              style={{
                position: "absolute",
                top: 11,
                left: 11,
                padding: "2px 6px",
                borderRadius: 99,
                backgroundColor: brand.colors.accent,
                color: brand.colors.accentText,
                fontFamily: displayFontCss,
                fontSize: 6.5,
                fontWeight: 800,
                letterSpacing: "0.06em",
                zIndex: 8,
              }}
            >
              {brand.seriesBadge}
            </span>
          )}

          {/* 1. DARK SPOTLIGHT NOIR */}
          {effectiveStyle === "dark-spotlight" && (
            <>
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 0,
                  height: "52%",
                  background:
                    "radial-gradient(circle at 50% 42%, #473f39 0%, #1d1b1b 55%, #050608 92%)",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "linear-gradient(180deg, #050608 0%, rgba(5,6,8,0.5) 28%, rgba(5,6,8,0) 68%)",
                  }}
                />
              </div>
              <div
                style={{
                  position: "absolute",
                  top: 38,
                  left: 12,
                  right: 12,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  textAlign: "center",
                  gap: 4,
                  animation: "previewCardIn 520ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 7,
                    backgroundColor: "rgba(255,255,255,0.1)",
                    border: "1px solid rgba(255,255,255,0.18)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    marginBottom: 3,
                  }}
                >
                  <Compass size={12} color="#fff" />
                </div>
                <div style={{ fontFamily: displayFontCss, fontSize: 8.5, color: "rgba(255,255,255,0.7)" }}>
                  Saya selalu cek
                </div>
                <div
                  style={{
                    fontFamily: serifFontCss,
                    fontStyle: "italic",
                    fontSize: 15,
                    color: brand.colors.captionHighlight,
                    lineHeight: 1.05,
                  }}
                >
                  tiga hal ini
                </div>
                <div
                  style={{
                    fontFamily: displayFontCss,
                    fontSize: 21,
                    fontWeight: 900,
                    letterSpacing: "-0.04em",
                    color: "#fff",
                    lineHeight: 0.96,
                  }}
                >
                  utama<span style={{ color: brand.colors.accent }}>.</span>
                </div>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  bottom: 20,
                  textAlign: "center",
                  fontFamily: displayFontCss,
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: "#fff",
                }}
              >
                Fokus pada{renderAccentWord("hasil.", false)}
              </div>
            </>
          )}

          {/* 2. MOTION CANVAS FULL-SCREEN */}
          {effectiveStyle === "motion-canvas" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 36,
                  left: 10,
                  right: 10,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <div
                  style={{
                    padding: "2px 8px",
                    borderRadius: 99,
                    backgroundColor: brand.colors.surface,
                    border: `1px solid ${brand.colors.surfaceBorder}`,
                    fontFamily: displayFontCss,
                    fontSize: 6.5,
                    fontWeight: 800,
                    color: brand.colors.textPrimary,
                  }}
                >
                  PEMBAGIAN TUGAS
                </div>
                <div
                  style={{
                    width: "100%",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr 1fr",
                    gap: 5,
                  }}
                >
                  {["AI BANTU", "KAMU", "ABAIKAN"].map((lbl, idx) => {
                    const isHi = idx === variation.columnHighlightIndex;
                    const isPrim = !isHi && idx === (variation.columnHighlightIndex === 1 ? 0 : 1);
                    const bg = isHi ? "#FFFFFF" : isPrim ? brand.colors.accent : brand.colors.surface;
                    const fg = isHi ? "#0F172A" : isPrim ? brand.colors.accentText : brand.colors.textMuted;
                    return (
                      <div
                        key={lbl}
                        style={{
                          height: 144,
                          borderRadius: Math.max(8, radius),
                          backgroundColor: bg,
                          color: fg,
                          border: `1px solid ${isHi ? "#fff" : brand.colors.surfaceBorder}`,
                          padding: "11px 4px",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          gap: 6,
                          animation: `previewCardIn 480ms cubic-bezier(0.16,1,0.3,1) ${idx * 80}ms both`,
                        }}
                      >
                        <Users size={11} color={isHi ? brand.colors.accent : fg} />
                        <span style={{ fontFamily: displayFontCss, fontSize: 6.8, fontWeight: 800, textAlign: "center" }}>
                          {lbl}
                        </span>
                        <span style={{ marginTop: "auto", fontSize: 15, fontWeight: 800, opacity: 0.16 }}>
                          0{idx + 1}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
              {/* Circular Speaker Avatar (left or right per seed!) */}
              <div
                style={{
                  position: "absolute",
                  ...(variation.avatarCorner === "bottom-right"
                    ? { right: 12 }
                    : { left: 12 }),
                  bottom: 72,
                  width: 30,
                  height: 30,
                  borderRadius: 99,
                  background: "radial-gradient(circle at 50% 35%, #554e47 0%, #23252c 80%)",
                  border: `2px solid ${brand.colors.accent}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 6,
                  fontWeight: 800,
                  color: "rgba(255,255,255,0.7)",
                }}
              >
                CAM
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  bottom: 18,
                  textAlign: "center",
                }}
              >
                <div style={{ fontFamily: displayFontCss, fontSize: 8, fontWeight: 700, color: brand.colors.textMuted }}>
                  Sekarang bisa mulai
                </div>
                <div style={{ fontSize: 13.5, lineHeight: 1.15 }}>
                  <span style={{ fontFamily: serifFontCss, fontStyle: "italic", fontWeight: 700, color: brand.colors.textPrimary }}>
                    {effectiveTreatment === "editorial-caret" ? "| " : ""}sistem
                  </span>
                  {renderAccentWord("otomatis.", true)}
                </div>
              </div>
            </>
          )}

          {/* 2B. HOOK VIEW (Floating Pills or Full Talking Head) */}
          {effectiveStyle !== "dark-spotlight" && isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 38,
                  left: 10,
                  right: 10,
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  gap: 5,
                }}
              >
                {["HOOK UTAMA", "SISTEM", "PROSES", "HASIL"].map((t, i) => (
                  <span
                    key={t}
                    style={{
                      padding: "3px 8px",
                      borderRadius: 99,
                      backgroundColor: i === 0 ? brand.colors.accent : "rgba(15,23,42,0.85)",
                      color: i === 0 ? brand.colors.accentText : "#fff",
                      border: "1px solid rgba(255,255,255,0.2)",
                      fontFamily: displayFontCss,
                      fontSize: 7,
                      fontWeight: 800,
                      animation: `previewCardIn 460ms cubic-bezier(0.16,1,0.3,1) ${i * 60}ms both`,
                    }}
                  >
                    {t}
                  </span>
                ))}
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  bottom: 24,
                  textAlign: "center",
                  fontSize: 13.5,
                  color: "#fff",
                  fontFamily: displayFontCss,
                  fontWeight: 800,
                }}
              >
                Bangun{" "}
                <span style={{ fontFamily: serifFontCss, fontStyle: "italic" }}>
                  konten
                </span>
                {renderAccentWord("bersih.", false)}
              </div>
            </>
          )}

          {/* 3. PAPER COLLAGE PARALLAX */}
          {effectiveStyle === "paper-collage" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: -18,
                  right: -20,
                  width: 88,
                  height: 88,
                  borderRadius: 15,
                  backgroundColor: brand.colors.surface,
                  border: "3px solid #FAF9F6",
                  transform: "rotate(14deg)",
                  opacity: 0.85,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 38,
                  left: 16,
                  right: 16,
                  padding: "9px 11px",
                  borderRadius: 8,
                  backgroundColor: brand.colors.surface,
                  border: "3.5px solid #FAF9F6",
                  boxShadow: "0 10px 22px rgba(0,0,0,0.26)",
                  transform: `rotate(${(variation.cardTiltDeg || -2).toFixed(1)}deg)`,
                  animation: "previewCardIn 500ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                <div style={{ fontFamily: serifFontCss, fontStyle: "italic", fontSize: 9.5, color: brand.colors.accent }}>
                  dari jalanan ke
                </div>
                <div style={{ fontFamily: displayFontCss, fontSize: 16, fontWeight: 900, color: brand.colors.textPrimary, lineHeight: 1.05 }}>
                  LANGIT.
                </div>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 20,
                  right: 20,
                  top: 142,
                  height: 118,
                  borderRadius: 7,
                  background: "radial-gradient(circle at 50% 40%, #3a3734 0%, #1c1d22 75%)",
                  border: "4px solid #FAF9F6",
                  boxShadow: "0 12px 24px rgba(0,0,0,0.34)",
                  transform: `rotate(${(-(variation.cardTiltDeg || -2)).toFixed(1)}deg)`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(255,255,255,0.45)",
                  fontSize: 7.5,
                  fontWeight: 700,
                }}
              >
                POLAROID CUTOUT
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  bottom: 18,
                  textAlign: "center",
                  fontSize: 12.5,
                  fontFamily: displayFontCss,
                  fontWeight: 800,
                  color: "#fff",
                }}
              >
                Satu{renderAccentWord("gerakan", false)} kamera.
              </div>
            </>
          )}

          {/* 4. SKETCH BOARD EDITORIAL */}
          {effectiveStyle === "sketch-board" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: 8,
                  border: `1px dashed ${brand.colors.surfaceBorder}`,
                  borderRadius: 10,
                  opacity: 0.35,
                  pointerEvents: "none",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 38,
                  left: 14,
                  right: 14,
                  padding: "9px 10px",
                  borderRadius: 5,
                  backgroundColor: brand.colors.surface,
                  border: `2px solid ${brand.colors.textPrimary}`,
                  boxShadow: `${variation.sketchShadowSign * 4}px 4px 0px ${brand.colors.textPrimary}`,
                  animation: "previewCardIn 460ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                <div style={{ fontFamily: displayFontCss, fontSize: 6.5, fontWeight: 800, color: brand.colors.accent }}>
                  SKETSA POIN
                </div>
                <div style={{ fontFamily: displayFontCss, fontSize: 11, fontWeight: 800, color: brand.colors.textPrimary }}>
                  Cepat vs Tepat
                </div>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 14,
                  right: 14,
                  top: 136,
                  height: 112,
                  borderRadius: 5,
                  background: "radial-gradient(circle at 50% 40%, #3a3734 0%, #1c1d22 75%)",
                  border: `2px solid ${brand.colors.textPrimary}`,
                  boxShadow: `${variation.sketchShadowSign * 4}px 4px 0px ${brand.colors.textPrimary}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(255,255,255,0.45)",
                  fontSize: 7.5,
                  fontWeight: 700,
                }}
              >
                TALKING HEAD
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  bottom: 20,
                  textAlign: "center",
                  fontSize: 12.5,
                  fontFamily: displayFontCss,
                  fontWeight: 800,
                  color: brand.colors.textPrimary,
                }}
              >
                Pilihan{renderAccentWord("cerdas.", true)}
              </div>
            </>
          )}

          {/* 5. DOME ARCH INFOGRAPHIC */}
          {effectiveStyle === "dome-infographic" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 34,
                  left: 10,
                  right: 10,
                  height: 146,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    padding: "2px 7px",
                    borderRadius: 99,
                    backgroundColor: brand.colors.accentSoft,
                    border: `1px solid ${brand.colors.accent}`,
                    fontFamily: displayFontCss,
                    fontSize: 6.5,
                    fontWeight: 800,
                    color: brand.colors.accent,
                    marginBottom: 4,
                  }}
                >
                  DUPLIKASI SISTEM
                </div>
                <div style={{ position: "relative", width: 176, height: 120 }}>
                  <svg viewBox="0 0 176 120" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
                    {[
                      [32, 24],
                      [144, 24],
                      [32, 96],
                      [144, 96],
                    ].map(([x, y], i) => (
                      <line
                        key={i}
                        x1={88}
                        y1={60}
                        x2={x}
                        y2={y}
                        stroke={brand.colors.accent}
                        strokeWidth="1.4"
                        strokeDasharray="3 3"
                        strokeOpacity="0.65"
                      />
                    ))}
                  </svg>
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: "50%",
                      transform: "translate(-50%, -50%)",
                      width: 46,
                      height: 46,
                      borderRadius: 99,
                      backgroundColor: brand.colors.accent,
                      color: brand.colors.accentText,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontFamily: displayFontCss,
                      fontSize: 7,
                      fontWeight: 900,
                      animation: "previewCardIn 480ms cubic-bezier(0.16,1,0.3,1) both",
                    }}
                  >
                    SISTEM
                  </div>
                  {[
                    { t: "Unit 1", left: 6, top: 8 },
                    { t: "Unit 2", right: 6, top: 8 },
                    { t: "Unit 3", left: 6, bottom: 8 },
                    { t: "Unit 4", right: 6, bottom: 8 },
                  ].map((n, i) => (
                    <div
                      key={n.t}
                      style={{
                        position: "absolute",
                        ...(n.left !== undefined ? { left: n.left } : { right: n.right }),
                        ...(n.top !== undefined ? { top: n.top } : { bottom: n.bottom }),
                        padding: "3px 6px",
                        borderRadius: 7,
                        backgroundColor: brand.colors.surface,
                        border: `1px solid ${brand.colors.surfaceBorder}`,
                        fontFamily: displayFontCss,
                        fontSize: 6.5,
                        fontWeight: 800,
                        color: brand.colors.textPrimary,
                        animation: `previewStepIn 440ms cubic-bezier(0.16,1,0.3,1) ${i * 65}ms both`,
                      }}
                    >
                      {n.t}
                    </div>
                  ))}
                </div>
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  top: 204,
                  textAlign: "center",
                  fontSize: 12,
                  fontFamily: displayFontCss,
                  fontWeight: 800,
                  color: brand.colors.textPrimary,
                  zIndex: 6,
                }}
              >
                Kekuatan{renderAccentWord("duplikasi.", true)}
              </div>
              {/* Bottom Double-Arch Dome */}
              <div
                style={{
                  position: "absolute",
                  left: -12,
                  right: -12,
                  bottom: -12,
                  height: 132,
                  borderTopLeftRadius: 120,
                  borderTopRightRadius: 120,
                  border: `1.8px dashed ${brand.colors.accent}`,
                  padding: 5,
                }}
              >
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    borderTopLeftRadius: 112,
                    borderTopRightRadius: 112,
                    border: `2px solid ${brand.colors.accent}`,
                    background: "radial-gradient(circle at 50% 42%, #47423e 0%, #1d1e24 72%, #111216 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "rgba(255,255,255,0.4)",
                    fontSize: 7,
                    fontWeight: 700,
                  }}
                >
                  DOME CUTOUT
                </div>
              </div>
            </>
          )}

          {/* 6. DATA CARDS & VISUAL MATH */}
          {effectiveStyle === "data-cards" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 34,
                  left: 11,
                  right: 11,
                  padding: "9px 9px",
                  borderRadius: radius,
                  backgroundColor: brand.colors.surface,
                  border: `1.5px solid ${brand.colors.surfaceBorder}`,
                  boxShadow: "0 8px 18px rgba(0,0,0,0.1)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  animation: "previewCardIn 480ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: displayFontCss, fontSize: 6.5, fontWeight: 900, color: brand.colors.accent }}>
                    BAR MATRIX
                  </span>
                  <span
                    style={{
                      padding: "1px 6px",
                      borderRadius: 99,
                      backgroundColor: brand.colors.accent,
                      color: brand.colors.accentText,
                      fontSize: 6,
                      fontWeight: 900,
                    }}
                  >
                    ✓ PILIHAN
                  </span>
                </div>
                {[
                  { l: "Lajang", f: 3 },
                  { l: "Menikah", f: 5 },
                  { l: "Keluarga", f: 7 },
                ].map((r) => (
                  <div key={r.l} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ fontSize: 7, fontWeight: 800, color: brand.colors.textPrimary }}>
                      {r.l}
                    </span>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 2 }}>
                      {Array.from({ length: 8 }).map((_, s) => (
                        <div
                          key={s}
                          style={{
                            height: 5,
                            borderRadius: 2,
                            backgroundColor: s < r.f ? brand.colors.accent : brand.colors.accentSoft,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  top: 204,
                  textAlign: "center",
                  fontSize: 12,
                  fontFamily: displayFontCss,
                  fontWeight: 800,
                  color: brand.colors.textPrimary,
                  zIndex: 6,
                }}
              >
                Hitung dari{renderAccentWord("pengeluaran.", true)}
              </div>
              {/* Bottom Double-Arch Dome */}
              <div
                style={{
                  position: "absolute",
                  left: -12,
                  right: -12,
                  bottom: -12,
                  height: 132,
                  borderTopLeftRadius: 120,
                  borderTopRightRadius: 120,
                  border: `1.8px dashed ${brand.colors.accent}`,
                  padding: 5,
                }}
              >
                <div
                  style={{
                    width: "100%",
                    height: "100%",
                    borderTopLeftRadius: 112,
                    borderTopRightRadius: 112,
                    border: `2px solid ${brand.colors.accent}`,
                    background: "radial-gradient(circle at 50% 42%, #47423e 0%, #1d1e24 72%, #111216 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "rgba(255,255,255,0.4)",
                    fontSize: 7,
                    fontWeight: 700,
                  }}
                >
                  DOME CUTOUT
                </div>
              </div>
            </>
          )}

          {/* 7. CLASSIC EDITORIAL SPLIT */}
          {effectiveStyle === "lime-kinetic" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "radial-gradient(ellipse 85% 60% at 50% 15%, #132A1B 0%, #09130D 68%)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 32,
                  left: 11,
                  right: 11,
                  borderRadius: 10,
                  backgroundColor: "rgba(13,25,17,0.92)",
                  border: `1.5px solid ${brand.colors.accent}`,
                  padding: "8px 9px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  animation: "previewCardIn 460ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, fontWeight: 800, color: "#fff" }}>
                  <span>● Timeline</span>
                  <span style={{ color: brand.colors.accent }}>00:03</span>
                </div>
                {["Hook", "B-roll", "A-roll"].map((lbl, i) => (
                  <div
                    key={lbl}
                    style={{
                      height: 14,
                      marginLeft: i * 10,
                      borderRadius: 4,
                      backgroundColor: i === 0 ? brand.colors.accent : "rgba(114,240,62,0.18)",
                      color: i === 0 ? "#0A110C" : "#fff",
                      fontSize: 7.5,
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      paddingLeft: 6,
                    }}
                  >
                    {lbl}
                  </div>
                ))}
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 12,
                  right: 12,
                  top: 156,
                  height: 112,
                  borderRadius: 10,
                  border: `1.5px solid ${brand.colors.accent}`,
                  background: "radial-gradient(circle at 50% 42%, #24402e 0%, #0c1710 85%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(255,255,255,0.45)",
                  fontSize: 7.5,
                  fontWeight: 700,
                }}
              >
                TALKING HEAD 2.5D
              </div>
            </>
          )}

          {effectiveStyle === "saas-studio" && !isHookView && (
            <>
              <div style={{ position: "absolute", inset: 0, backgroundColor: "#FFFFFF" }} />
              <div
                style={{
                  position: "absolute",
                  top: 30,
                  left: 10,
                  right: 10,
                  display: "grid",
                  gridTemplateColumns: "repeat(3, 1fr)",
                  gap: 5,
                  animation: "previewCardIn 460ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                {[
                  { bg: "#FDECEC", bd: "#F5B7B1", t: "01" },
                  { bg: "#FDF2E3", bd: "#F3CFA4", t: "02" },
                  { bg: "#E8F8EC", bd: brand.colors.accent, t: "03" },
                ].map((col) => (
                  <div
                    key={col.t}
                    style={{
                      borderRadius: 8,
                      backgroundColor: col.bg,
                      border: `1.5px solid ${col.bd}`,
                      padding: "8px 4px",
                      minHeight: 96,
                      textAlign: "center",
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: 7, fontWeight: 800, color: "#6B7280" }}>STEP {col.t}</span>
                    <span style={{ backgroundColor: "#fff", borderRadius: 5, padding: "6px 2px", fontSize: 7.5, fontWeight: 800, color: "#111827" }}>
                      SaaS Card
                    </span>
                  </div>
                ))}
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 14,
                  right: 14,
                  top: 146,
                  height: 112,
                  borderRadius: 10,
                  border: "1px solid rgba(17,24,39,0.12)",
                  background: "radial-gradient(circle at 50% 42%, #334155 0%, #0f172a 85%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(255,255,255,0.48)",
                  fontSize: 7.5,
                  fontWeight: 700,
                }}
              >
                VIDEO IN SAAS CARD
              </div>
            </>
          )}

          {effectiveStyle === "apple-keynote" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "radial-gradient(ellipse 82% 48% at 50% 18%, rgba(10,132,255,0.22) 0%, rgba(6,24,43,0.58) 45%, #03060B 82%)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 46,
                  left: 12,
                  right: 12,
                  textAlign: "center",
                  animation: "previewCardIn 460ms cubic-bezier(0.16,1,0.3,1) both",
                }}
              >
                <span style={{ padding: "2px 6px", borderRadius: 999, backgroundColor: brand.colors.accent, color: "#fff", fontSize: 7.5, fontWeight: 800 }}>
                  01
                </span>
                <div style={{ fontFamily: displayFontCss, fontSize: 17, fontWeight: 900, color: brand.colors.accent, marginTop: 4 }}>
                  Aturan
                </div>
              </div>
              <div
                style={{
                  position: "absolute",
                  top: 116,
                  left: 12,
                  right: 12,
                  borderRadius: 12,
                  backgroundColor: "#12151C",
                  border: "1px solid rgba(255,255,255,0.12)",
                  padding: "11px 10px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                {["Maksimal 2 warna", "Animasi halus"].map((r) => (
                  <div key={r} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ width: 13, height: 13, borderRadius: 999, backgroundColor: brand.colors.accent, color: "#fff", fontSize: 8, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>✓</span>
                    <span style={{ fontSize: 9, fontWeight: 700, color: "#fff" }}>{r}</span>
                  </div>
                ))}
              </div>
            </>
          )}

          {effectiveStyle === "amber-noir" && (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: "radial-gradient(circle at 26% 36%, rgba(232,139,46,0.42) 0%, #09090c 66%)",
                }}
              />
              {/* Blueprint 1px lines + vertical amber light-leak strip */}
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundImage:
                    "linear-gradient(to right, rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.1) 1px, transparent 1px)",
                  backgroundSize: "54px 72px",
                  opacity: 0.45,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  right: 18,
                  width: 56,
                  background:
                    "linear-gradient(180deg, rgba(232,139,46,0.52) 0%, rgba(232,139,46,0.14) 65%, transparent 100%)",
                }}
              />
              {/* Stacked kinetic text BEHIND speaker */}
              <div
                style={{
                  position: "absolute",
                  top: 52,
                  right: 12,
                  textAlign: "right",
                  lineHeight: 0.88,
                  zIndex: 1,
                }}
              >
                <div style={{ fontFamily: serifFontCss, fontStyle: "italic", fontSize: 10, color: "#fff" }}>
                  where
                </div>
                <div style={{ fontFamily: displayFontCss, fontWeight: 900, fontSize: 19, color: "#fff" }}>
                  DOES
                </div>
                <div style={{ fontFamily: displayFontCss, fontWeight: 900, fontSize: 19, color: "rgba(255,255,255,0.38)" }}>
                  YOUR AD
                </div>
                <div style={{ fontFamily: displayFontCss, fontWeight: 900, fontSize: 19, color: "rgba(255,255,255,0.38)" }}>
                  MONEY
                </div>
              </div>
              {/* Foreground person silhouette overlapping text */}
              <div
                style={{
                  position: "absolute",
                  bottom: 0,
                  left: 16,
                  width: 96,
                  height: 175,
                  borderRadius: "48px 48px 0 0",
                  background: "linear-gradient(180deg, #2d231d 0%, #111217 70%)",
                  borderTop: "1px solid rgba(232,139,46,0.35)",
                  zIndex: 2,
                }}
              />
            </>
          )}

          {(effectiveStyle === "quiet-luxury" || effectiveStyle === "royal-cobalt") && (
            <>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  backgroundColor:
                    effectiveStyle === "royal-cobalt" ? "#E6DFD3" : "#E2E3DF",
                }}
              />
              {isHookView ? (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    padding: 14,
                  }}
                >
                  <div
                    style={{
                      fontSize: 9,
                      color:
                        effectiveStyle === "royal-cobalt"
                          ? "rgba(20,50,138,0.75)"
                          : "rgba(54,25,40,0.75)",
                    }}
                  >
                    {effectiveStyle === "royal-cobalt" ? "Will clients" : "Do clients"}
                  </div>
                  <div
                    style={{
                      fontFamily: serifFontCss,
                      fontWeight: 700,
                      fontSize: 22,
                      lineHeight: 0.96,
                      color: effectiveStyle === "royal-cobalt" ? "#14328A" : "#361928",
                    }}
                  >
                    {effectiveStyle === "royal-cobalt" ? "crave" : "sense"}
                    <span style={{ color: "#D4A843", fontSize: 13 }}> ✦</span>
                  </div>
                </div>
              ) : (
                <>
                  {/* Hand-drawn oval + Didone serif BEHIND speaker */}
                  <div
                    style={{
                      position: "absolute",
                      top: 42,
                      left: 14,
                      right: 14,
                      height: 78,
                      borderRadius: "50%",
                      border: `1.2px solid ${effectiveStyle === "royal-cobalt" ? "rgba(20,50,138,0.3)" : "rgba(54,25,40,0.28)"}`,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      zIndex: 1,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 8.5,
                        fontStyle: effectiveStyle === "royal-cobalt" ? "italic" : "normal",
                        marginBottom: -4,
                        color: effectiveStyle === "royal-cobalt" ? "#14328A" : "#361928",
                        opacity: 0.8,
                      }}
                    >
                      {effectiveStyle === "royal-cobalt" ? "always" : "pure"}
                    </div>
                    <div
                      style={{
                        fontFamily: serifFontCss,
                        fontWeight: 700,
                        fontSize: 20,
                        color: effectiveStyle === "royal-cobalt" ? "#14328A" : "#361928",
                      }}
                    >
                      {effectiveStyle === "royal-cobalt" ? "exquisite" : "luxury"}
                      <span style={{ color: "#D4A843", fontSize: 11 }}>✦</span>
                    </div>
                  </div>
                  {/* Foreground speaker overlapping lower edge */}
                  <div
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: "50%",
                      transform: "translateX(-50%)",
                      width: 108,
                      height: 175,
                      borderRadius: "54px 54px 0 0",
                      background:
                        effectiveStyle === "royal-cobalt"
                          ? "linear-gradient(180deg, #d7bfa6 0%, #14328A 46%, #0c1f5e 100%)"
                          : "linear-gradient(180deg, #b89584 0%, #3b1f2b 46%, #201018 100%)",
                      zIndex: 2,
                    }}
                  />
                </>
              )}
            </>
          )}

          {effectiveStyle === "kinetic-lime" && (
            <>
              {isHookView ? (
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    backgroundColor: "#F5F5F2",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <div
                    style={{
                      width: 84,
                      height: 84,
                      borderRadius: 999,
                      background:
                        "radial-gradient(circle at 35% 30%, #60A5FA 0%, #1D4ED8 55%, #0F172A 100%)",
                      boxShadow: "0 12px 24px rgba(15,23,42,0.22)",
                    }}
                  />
                  <div
                    style={{
                      fontFamily: displayFontCss,
                      fontWeight: 900,
                      fontSize: 24,
                      color: "#111827",
                      marginTop: -12,
                      letterSpacing: "-0.03em",
                    }}
                  >
                    WORLD
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      left: -8,
                      bottom: 46,
                      width: 44,
                      height: 22,
                      borderRadius: 999,
                      backgroundColor: "#84CC16",
                      transform: "rotate(-28deg)",
                    }}
                  />
                </div>
              ) : (
                <>
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "linear-gradient(180deg, #1b1714 0%, #0e0d0c 100%)",
                    }}
                  />
                  {/* Floating neon-lime blob + giant condensed text BEHIND speaker */}
                  <div
                    style={{
                      position: "absolute",
                      right: -12,
                      top: 86,
                      width: 68,
                      height: 68,
                      borderRadius: "46% 54% 58% 42%",
                      backgroundColor: "#A3E635",
                      zIndex: 1,
                    }}
                  />
                  <div
                    style={{
                      position: "absolute",
                      left: 6,
                      right: 6,
                      top: 112,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontWeight: 900,
                      fontSize: 34,
                      letterSpacing: "-0.04em",
                      color: "#B4F030",
                      zIndex: 1,
                    }}
                  >
                    WOMAN
                  </div>
                  {/* Foreground speaker overlapping giant lime text */}
                  <div
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: "50%",
                      transform: "translateX(-50%)",
                      width: 82,
                      height: 205,
                      borderRadius: "42px 42px 0 0",
                      background: "linear-gradient(180deg, #9a6c52 0%, #151518 45%)",
                      zIndex: 2,
                    }}
                  />
                  {/* White cursive script IN FRONT of speaker */}
                  <div
                    style={{
                      position: "absolute",
                      left: 8,
                      right: 8,
                      top: 108,
                      textAlign: "center",
                      fontFamily: serifFontCss,
                      fontStyle: "italic",
                      fontWeight: 700,
                      fontSize: 11,
                      color: "#FFFFFF",
                      textShadow: "0 2px 8px rgba(0,0,0,0.85)",
                      zIndex: 3,
                    }}
                  >
                    Honestly, being a
                  </div>
                </>
              )}
            </>
          )}

          {effectiveStyle === "editorial-split" && !isHookView && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: 34,
                  left: 12,
                  right: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                }}
              >
                {[
                  { label: "Langkah 01", Icon: Store, active: false },
                  { label: "Langkah 02", Icon: Wallet, active: true },
                ].map((st, idx) => (
                  <div
                    key={st.label}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "6px 8px",
                      borderRadius: radius,
                      backgroundColor: st.active ? brand.colors.accent : brand.colors.surface,
                      color: st.active ? brand.colors.accentText : brand.colors.textPrimary,
                      border: `1px solid ${st.active ? brand.colors.accent : brand.colors.surfaceBorder}`,
                      fontFamily: displayFontCss,
                      fontSize: 9,
                      fontWeight: 700,
                      animation: `previewStepIn 440ms cubic-bezier(0.16,1,0.3,1) ${idx * 90}ms both`,
                    }}
                  >
                    <st.Icon size={10} />
                    <span>{st.label}</span>
                  </div>
                ))}
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 12,
                  right: 12,
                  top: 162,
                  height: 108,
                  borderRadius: radius,
                  background: "radial-gradient(circle at 50% 40%, #3a3734 0%, #1c1d22 75%)",
                  border: `1px solid ${brand.colors.surfaceBorder}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "rgba(255,255,255,0.38)",
                  fontSize: 7.5,
                  fontWeight: 700,
                }}
              >
                TALKING HEAD 16:9
              </div>
              <div
                style={{
                  position: "absolute",
                  left: 10,
                  right: 10,
                  top: 282,
                  textAlign: "center",
                  fontSize: 12.5,
                  fontFamily: displayFontCss,
                  fontWeight: 800,
                  color: brand.colors.textPrimary,
                }}
              >
                Hasil{" "}
                <span style={{ fontFamily: serifFontCss, fontStyle: "italic" }}>
                  editorial
                </span>
                {renderAccentWord("bersih.", true)}
              </div>
            </>
          )}
        </div>

        {/* Right Info Summary & Scene Switcher */}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--muted)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em" }}>
              Ringkasan Gaya Terpilih
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, marginTop: 3 }}>
              {brand.name}
            </div>
            <div style={{ fontSize: 12, color: "var(--accent-ink)", fontWeight: 600, marginTop: 2 }}>
              {styleMode === "static"
                ? `Statis • ${STYLE_LABELS[effectiveStyle] ?? effectiveStyle}`
                : editingStyle === "auto-mix"
                  ? `Generative Smart Mix • ${STYLE_LABELS[primaryStyle]} + ${STYLE_LABELS[secondaryStyle]}`
                  : `Generative • ${STYLE_LABELS[effectiveStyle] ?? effectiveStyle}`}
            </div>
          </div>

          {/* Toggle Preview Scene A / Scene B */}
          <div className="preview-pill-row">
            <button
              type="button"
              className={`preview-pill ${sceneSlot === 0 ? "active" : ""}`}
              onClick={() => setSceneSlot(0)}
            >
              {editingStyle === "auto-mix" && styleMode === "generative"
                ? "Gaya Scene 1"
                : "Tampilan Cutaway"}
            </button>
            <button
              type="button"
              className={`preview-pill ${sceneSlot === 1 ? "active" : ""}`}
              onClick={() => setSceneSlot(1)}
            >
              {editingStyle === "auto-mix" && styleMode === "generative"
                ? "Gaya Scene 2"
                : "Tampilan Hook"}
            </button>
          </div>

          <div
            style={{
              padding: "9px 11px",
              borderRadius: 9,
              background: "rgba(255,255,255,0.03)",
              border: "1px solid var(--border)",
              fontSize: 11.5,
              color: "var(--muted)",
              lineHeight: 1.65,
            }}
          >
            <div>
              • <strong>Font:</strong> {brand.typography.displayFont} +{" "}
              <em>{brand.typography.serifFont}</em>
            </div>
            <div>
              • <strong>Aksen Subtitle:</strong>{" "}
              {effectiveTreatment === "ribbon-box"
                ? "Pita Aksen Miring"
                : effectiveTreatment === "editorial-caret"
                  ? "Kursor Vertikal (|)"
                  : effectiveTreatment === "underline-sweep"
                    ? "Garis Bawah Aksen"
                    : "Clean Stroke"}
            </div>
            {styleMode === "generative" ? (
              <>
                <div>
                  • <strong>Seed Variasi:</strong> <code>#{variationSeed}</code>
                </div>
                <div>
                  • <strong>Variasi Aktif:</strong> Kemiringan{" "}
                  {variation.cardTiltDeg}°, Avatar{" "}
                  {variation.avatarCorner === "bottom-right" ? "Kanan" : "Kiri"},
                  Masuk dari {variation.enterDirection}
                </div>
              </>
            ) : (
              <div>
                • <strong>Konsistensi:</strong> Pakem statis tetap (identik setiap render)
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
