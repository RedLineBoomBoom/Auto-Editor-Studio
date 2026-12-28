import React, { useEffect, useState } from "react";
import {
  Check,
  Compass,
  Play,
  Plus,
  Save,
  Store,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { useI18n } from "../i18n";
import { apiJson, type BrandKit } from "../types";

type PreviewMode = "split-flow" | "full-card" | "metric" | "compare";

const REGISTER_CSS: Record<
  BrandKit["register"],
  { curve: string; durMs: number; label: string }
> = {
  editorial: {
    curve: "cubic-bezier(0.1, 0.75, 0.15, 1)",
    durMs: 560,
    label: "kit.land • 560ms",
  },
  premium: {
    curve: "cubic-bezier(0.16, 1, 0.3, 1)",
    durMs: 740,
    label: "outExpo • 740ms",
  },
  technical: {
    curve: "cubic-bezier(0, 0, 0.38, 0.9)",
    durMs: 390,
    label: "carbon.prod • 390ms",
  },
  calm: {
    curve: "cubic-bezier(0.05, 0.7, 0.1, 1)",
    durMs: 680,
    label: "m3.decel • 680ms",
  },
};

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return `rgba(217, 107, 56, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some(Number.isNaN)) return `rgba(217, 107, 56, ${alpha})`;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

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
        backgroundSize: "24px 24px",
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

export const BrandsView: React.FC<{
  brands: BrandKit[];
  isActive: boolean;
  onRefresh: () => Promise<void>;
}> = ({ brands, isActive, onRefresh }) => {
  const { bi } = useI18n();
  const [draft, setDraft] = useState<BrandKit | null>(brands[0] ?? null);
  const [glossaryText, setGlossaryText] = useState("");
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<PreviewMode>("split-flow");
  const [animKey, setAnimKey] = useState(1);

  useEffect(() => {
    if (!draft && brands.length > 0) {
      selectBrand(brands[0]);
    }
  }, [brands]);

  // Replay animation live only when user is on Brand Kits tab
  useEffect(() => {
    if (!isActive) return;
    setAnimKey((k) => k + 1);
  }, [
    isActive,
    draft?.register,
    draft?.layoutArchitecture,
    draft?.surfaceStyle,
    draft?.typography.displayFont,
    draft?.typography.serifFont,
    draft?.typography.captionTreatment,
    draft?.intensity,
    previewMode,
  ]);

  const selectBrand = (b: BrandKit) => {
    setDraft(structuredClone(b));
    setGlossaryText(b.glossary.join(", "));
    setSavedMsg(null);
    setErrMsg(null);
    setAnimKey((k) => k + 1);
  };

  const updateColor = (
    key: keyof BrandKit["colors"],
    value: string
  ) => {
    if (!draft) return;
    const nextColors = { ...draft.colors, [key]: value };
    // Auto-sync accentSoft whenever primary accent hex changes
    if (key === "accent" && /^#[0-9a-fA-F]{6}$/.test(value)) {
      nextColors.accentSoft = hexToRgba(value, 0.13);
    }
    setDraft({ ...draft, colors: nextColors });
  };

  const handleCreateNew = () => {
    const base = draft ?? brands[0];
    if (!base) return;
    const newId = `klien-${brands.length + 1}`;
    const copy: BrandKit = {
      ...structuredClone(base),
      id: newId,
      name: `Brand Klien ${brands.length + 1}`,
      creatorHandle: "",
      description: "Tema custom orisinal untuk kreator/klien.",
    };
    selectBrand(copy);
  };

  const handleSave = async () => {
    if (!draft) return;
    setSavedMsg(null);
    setErrMsg(null);
    try {
      const payload: BrandKit = {
        ...draft,
        glossary: glossaryText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await apiJson<{ brand: BrandKit }>("/api/brands", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      setDraft(res.brand);
      setSavedMsg(`Brand Kit "${res.brand.name}" berhasil disimpan.`);
      await onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDelete = async () => {
    if (!draft) return;
    if (!window.confirm(`Hapus Brand Kit "${draft.name}"?`)) return;
    try {
      await apiJson(`/api/brands/${encodeURIComponent(draft.id)}`, {
        method: "DELETE",
      });
      setDraft(null);
      await onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const reg = draft ? REGISTER_CSS[draft.register] : REGISTER_CSS.editorial;
  const previewRadius = draft
    ? Math.max(2, Math.round(draft.frameStyle.cornerRadius * 0.55))
    : 8;
  const displayFontCss = draft
    ? `"${draft.typography.displayFont}", system-ui, sans-serif`
    : "var(--font-sans)";
  const serifFontCss = draft
    ? `"${draft.typography.serifFont}", Georgia, serif`
    : "var(--font-serif)";

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">{bi("Brand Kits Multi-Kreator", "Multi-Creator Brand Kits")}</h1>
          <p className="page-subtitle">
            {bi(
              "Ubah warna, font, tekstur canvas, atau karakter gerak — preview di kanan otomatis berubah dan memutar animasi secara real-time.",
              "Customize colors, typography, canvas texture, or motion curves — the right-hand preview updates and animates in real time."
            )}
          </p>
        </div>
        <button className="btn btn-primary" onClick={handleCreateNew}>
          <Plus size={15} /> {bi("Brand Kit Baru", "New Brand Kit")}
        </button>
      </div>

      <div className="brands-layout">
        {/* Left: Brand List */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {brands.map((b) => (
            <button
              key={b.id}
              type="button"
              className={`brand-card ${draft?.id === b.id ? "selected" : ""}`}
              onClick={() => selectBrand(b)}
            >
              <div className="swatch-row">
                <span className="swatch" style={{ background: b.colors.canvasBg }} />
                <span className="swatch" style={{ background: b.colors.accent }} />
                <span className="swatch" style={{ background: b.colors.textPrimary }} />
              </div>
              <div style={{ fontWeight: 700, fontSize: 13.5 }}>{b.name}</div>
              <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                {b.id} • {b.register}
              </div>
            </button>
          ))}
        </div>

        {/* Center: Editor Form */}
        {draft && (
          <div className="card">
            <div className="grid-even">
              <div className="field">
                <label>ID Slug (nama file preset)</label>
                <input
                  className="input"
                  value={draft.id}
                  onChange={(e) => setDraft({ ...draft, id: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Nama Brand / Kreator</label>
                <input
                  className="input"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </div>
            </div>

            <div className="grid-even">
              <div className="field">
                <label>Handle Watermark (opsional)</label>
                <input
                  className="input"
                  placeholder="Kosongkan jika tanpa watermark"
                  value={draft.creatorHandle}
                  onChange={(e) =>
                    setDraft({ ...draft, creatorHandle: e.target.value })
                  }
                />
              </div>
              <div className="field">
                <label>Badge Seri / Episode (opsional, cth: EP. 01)</label>
                <input
                  className="input"
                  placeholder="Kosongkan jika tanpa badge seri"
                  value={draft.seriesBadge ?? ""}
                  onChange={(e) =>
                    setDraft({ ...draft, seriesBadge: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="field">
              <label>Arsitektur Layout Template</label>
              <select
                className="select"
                value={draft.layoutArchitecture ?? "editorial-split"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    layoutArchitecture: e.target
                      .value as BrandKit["layoutArchitecture"],
                  })
                }
              >
                <option value="editorial-split">
                  Editorial Split-Screen (Kartu Grafis Atas + Video 16:9 Tengah)
                </option>
                <option value="motion-canvas">
                  Motion Canvas Full-Screen (Cutaway 9:16 Penuh: Board 3 Kolom, Podium, Chat App UI &amp; Avatar Bulat)
                </option>
                <option value="dark-spotlight">
                  Dark Spotlight Noir (Sorotan Kerucut Atas + Pembicara Bawah + Tipografi 3-Tingkat Raksasa)
                </option>
                <option value="paper-collage">
                  Paper Collage Parallax (Guntingan Kertas Putih 2.5D + Bingkai Polaroid Miring)
                </option>
                <option value="sketch-board">
                  Sketch Board Editorial (Kertas Drafting + Garis Tinta Tegas + Hard Shadow)
                </option>
                <option value="dome-infographic">
                  Dome Arch Infographic (Kubah Setengah Lingkaran Bawah + Hub-and-Spoke Sistem + Phone Showcase)
                </option>
                <option value="data-cards">
                  Data Cards &amp; Visual Math (3 Kartu Ikon Hook + Bar Meter Matrix + Toggle Pilihan ✓ + Visual Math)
                </option>
                <option value="lime-kinetic">
                  Emerald Lime 2.5D (Kanvas Hijau Zamrud Gelap + Pil Lime Neon + UI Timeline NLE &amp; Kartu Rating 5 Bintang)
                </option>
                <option value="saas-studio">
                  White SaaS Dashboard (Kanvas SaaS Putih Bersih + Grid Kalender Pastel + Kartu KPI &amp; Klik Kursor CTA)
                </option>
                <option value="apple-keynote">
                  Apple Dark Keynote (Slide Gelap Minimalis 2 Warna + Checklist Biru iOS + Chat iMessage + Strip Preview A/B/C)
                </option>
                <option value="amber-noir">
                  Amber Noir Light-Leak (Refraksi Cahaya Amber Vertikal + Grid Arsitektur 1px + Teks di Belakang Orang + Flash Cut)
                </option>
                <option value="quiet-luxury">
                  Quiet-Luxury Plum Editorial (Kanvas Alabaster + Didone Serif Plum + Oval Coretan Tangan + Bintang Emas ✦ di Belakang Orang)
                </option>
                <option value="kinetic-lime">
                  Kinetic Lime Collage (Script Putih Depan + Huruf Condensed Hijau Neon &amp; Blob di Belakang Orang + Cutaway Globe 3D)
                </option>
                <option value="royal-cobalt">
                  Royal Cobalt Cream Editorial (Kanvas Krem Plester + Serif Biru Kobalt + Bintang Emas ✦ + Kartu Cutaway Krem Penuh)
                </option>
              </select>
            </div>

            <div className="grid-even">
              <div className="field">
                <label>Tekstur Latar Canvas</label>
                <select
                  className="select"
                  value={draft.surfaceStyle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      surfaceStyle: e.target.value as BrandKit["surfaceStyle"],
                    })
                  }
                >
                  <option value="paper-grain">Paper Grain (Kertas Taktil)</option>
                  <option value="hairline-dark">Hairline Dark (Obsidian)</option>
                  <option value="swiss-grid">Swiss Grid (Arsitektural)</option>
                  <option value="soft-card">Soft Card (Organik Minimal)</option>
                  <option value="blueprint-grid">Blueprint Grid (Kinetic Dark)</option>
                  <option value="atelier-grid">Atelier Grid (Light Studio)</option>
                </select>
              </div>
              <div className="field">
                <label>Gaya Highlight Subtitle</label>
                <select
                  className="select"
                  value={draft.typography.captionTreatment ?? "clean-stroke"}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      typography: {
                        ...draft.typography,
                        captionTreatment: e.target
                          .value as BrandKit["typography"]["captionTreatment"],
                      },
                    })
                  }
                >
                  <option value="clean-stroke">Clean Stroke (Klasik Bersih)</option>
                  <option value="ribbon-box">Ribbon Box (Pita Aksen Miring)</option>
                  <option value="editorial-caret">Editorial Caret (Kursor | Serif)</option>
                </select>
              </div>
            </div>

            <div className="grid-even">
              <div className="field">
                <label>Karakter Gerak (Register)</label>
                <select
                  className="select"
                  value={draft.register}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      register: e.target.value as BrandKit["register"],
                    })
                  }
                >
                  <option value="editorial">Editorial (Jelas &amp; Tegas)</option>
                  <option value="premium">Premium (Berbobot &amp; Tenang)</option>
                  <option value="technical">Technical (Presisi &amp; Cepat)</option>
                  <option value="calm">Calm (Lembut &amp; Mengalir)</option>
                </select>
              </div>
              <div className="field">
                <label>Kepadatan Motion Graphics</label>
                <select
                  className="select"
                  value={draft.intensity}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      intensity: e.target.value as BrandKit["intensity"],
                    })
                  }
                >
                  <option value="minimal">Minimal (paling tenang)</option>
                  <option value="balanced">Balanced (rekomendasi)</option>
                  <option value="dynamic">Dynamic (lebih aktif)</option>
                </select>
              </div>
            </div>

            <div className="grid-even">
              <div className="field">
                <label>Font Display (Sans-Serif)</label>
                <select
                  className="select"
                  value={draft.typography.displayFont}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      typography: {
                        ...draft.typography,
                        displayFont: e.target
                          .value as BrandKit["typography"]["displayFont"],
                      },
                    })
                  }
                >
                  <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                  <option value="Space Grotesk">Space Grotesk</option>
                  <option value="Inter">Inter</option>
                  <option value="DM Sans">DM Sans</option>
                </select>
              </div>
              <div className="field">
                <label>Font Highlight (Italic Serif)</label>
                <select
                  className="select"
                  value={draft.typography.serifFont}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      typography: {
                        ...draft.typography,
                        serifFont: e.target
                          .value as BrandKit["typography"]["serifFont"],
                      },
                    })
                  }
                >
                  <option value="Instrument Serif">Instrument Serif</option>
                  <option value="Playfair Display">Playfair Display</option>
                  <option value="Newsreader">Newsreader</option>
                  <option value="Lora">Lora</option>
                </select>
              </div>
            </div>

            {/* Color Pickers */}
            <div className="color-grid">
              {(
                [
                  ["canvasBg", "Latar Canvas"],
                  ["surface", "Warna Kartu"],
                  ["textPrimary", "Teks Utama"],
                  ["accent", "Aksen Brand"],
                  ["captionText", "Teks Subtitle (Video)"],
                  ["captionHighlight", "Highlight Subtitle"],
                ] as const
              ).map(([key, label]) => (
                <div className="field" key={key} style={{ marginBottom: 0 }}>
                  <label>{label}</label>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      type="color"
                      value={draft.colors[key]}
                      onChange={(e) => updateColor(key, e.target.value)}
                      style={{
                        width: 34,
                        height: 34,
                        border: "none",
                        background: "transparent",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                    />
                    <input
                      className="input"
                      style={{ padding: "6px 8px", fontSize: 12 }}
                      value={draft.colors[key]}
                      onChange={(e) => updateColor(key, e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="grid-even">
              <div className="field">
                <label>Radius Sudut Kartu ({draft.frameStyle.cornerRadius}px)</label>
                <input
                  type="range"
                  min={0}
                  max={32}
                  value={draft.frameStyle.cornerRadius}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      frameStyle: {
                        ...draft.frameStyle,
                        cornerRadius: Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div className="field">
                <label>
                  Skala Ukuran Subtitle ({Math.round(draft.typography.captionScale * 100)}%)
                </label>
                <input
                  type="range"
                  min={80}
                  max={125}
                  value={Math.round(draft.typography.captionScale * 100)}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      typography: {
                        ...draft.typography,
                        captionScale: Number(e.target.value) / 100,
                      },
                    })
                  }
                />
              </div>
            </div>

            <div className="grid-even">
              <div className="field">
                <label>Mood BGM Default</label>
                <select
                  className="select"
                  value={draft.audio.bgmMood}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      audio: {
                        ...draft.audio,
                        bgmMood: e.target.value as BrandKit["audio"]["bgmMood"],
                      },
                    })
                  }
                >
                  <option value="warm">Warm</option>
                  <option value="corporate">Corporate</option>
                  <option value="calm">Calm</option>
                  <option value="minimal">Minimal</option>
                </select>
              </div>
              <div className="field">
                <label>Glosarium Istilah Khusus (koma)</label>
                <input
                  className="input"
                  placeholder="Sekumpul, cashflow, SOP"
                  value={glossaryText}
                  onChange={(e) => setGlossaryText(e.target.value)}
                />
              </div>
            </div>

            {savedMsg && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "var(--success-soft)",
                  color: "var(--success-ink)",
                  fontSize: 12.5,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <Check size={14} /> {savedMsg}
              </div>
            )}
            {errMsg && (
              <div
                style={{
                  marginBottom: 12,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "var(--danger-soft)",
                  color: "var(--danger-ink)",
                  fontSize: 12.5,
                }}
              >
                {errMsg}
              </div>
            )}

            <div style={{ display: "flex", gap: 10 }}>
              <button className="btn btn-primary" onClick={() => void handleSave()}>
                <Save size={15} /> Simpan Brand Kit
              </button>
              <button className="btn btn-danger" onClick={() => void handleDelete()}>
                <Trash2 size={15} /> Hapus
              </button>
            </div>
          </div>
        )}

        {/* Right: LIVE INTERACTIVE ANIMATED 9:16 STUDIO PREVIEW (mounted only while Brand Kits tab is active) */}
        {draft && isActive && (
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 10,
              position: "sticky",
              top: 0,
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
                  fontSize: 11,
                  fontWeight: 700,
                  color: "var(--muted)",
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                Live Preview
              </span>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "4px 8px", fontSize: 11 }}
                onClick={() => setAnimKey((k) => k + 1)}
                title="Putar ulang animasi motion register"
              >
                <Play size={11} /> Replay
              </button>
            </div>

            {/* 9:16 Live Phone Stage */}
            <div
              key={animKey}
              style={{
                width: 262,
                aspectRatio: "9 / 16",
                borderRadius: 22,
                overflow: "hidden",
                position: "relative",
                border: "2px solid var(--border-strong)",
                boxShadow: "var(--phone-shadow)",
                marginBottom: 4,
                ...(draft.layoutArchitecture === "dark-spotlight"
                  ? {
                      background:
                        "radial-gradient(ellipse 68% 58% at 50% -2%, rgba(255,248,236,0.22) 0%, rgba(255,240,220,0.06) 44%, #050608 78%)",
                      backgroundColor: "#050608",
                    }
                  : previewMode === "full-card"
                    ? {
                        background:
                          "radial-gradient(circle at 50% 34%, #3c3a39 0%, #1d1e22 52%, #0e0f12 100%)",
                      }
                    : getBackdropStyle(draft)),
              }}
            >
              {/* Top-Left Series Badge + Watermark */}
              <div
                style={{
                  position: "absolute",
                  top: 14,
                  left: 14,
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                }}
              >
                {draft.seriesBadge && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "2px 7px",
                      borderRadius: 999,
                      backgroundColor: draft.colors.accent,
                      color: draft.colors.accentText,
                      fontFamily: displayFontCss,
                      fontSize: 7.5,
                      fontWeight: 800,
                      letterSpacing: "0.06em",
                    }}
                  >
                    {draft.seriesBadge}
                  </span>
                )}
                {draft.creatorHandle && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      fontFamily: displayFontCss,
                      color:
                        previewMode === "full-card"
                          ? "rgba(255,255,255,0.88)"
                          : draft.colors.textMuted,
                      WebkitTextStroke:
                        previewMode === "full-card"
                          ? "1.5px rgba(10,12,16,0.8)"
                          : "0px transparent",
                      paintOrder: "stroke fill",
                    }}
                  >
                    {draft.creatorHandle}
                  </span>
                )}
              </div>

              {/* =====================================================================
                  DARK SPOTLIGHT NOIR LIVE PREVIEW
                  ===================================================================== */}
              {draft.layoutArchitecture === "dark-spotlight" ? (
                <>
                  {/* Speaker lower 52% emerging from black top fade */}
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
                          "linear-gradient(180deg, #050608 0%, rgba(5,6,8,0.5) 28%, rgba(5,6,8,0) 65%)",
                      }}
                    />
                  </div>
                  {/* Volumetric Spotlight Typography Stack (3-Tier, borderless!) */}
                  <div
                    style={{
                      position: "absolute",
                      top: 44,
                      left: 16,
                      right: 16,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      textAlign: "center",
                      gap: 5,
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        backgroundColor: "rgba(255,255,255,0.09)",
                        border: "1px solid rgba(255,255,255,0.18)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        marginBottom: 4,
                      }}
                    >
                      <Compass size={14} color="#FFFFFF" />
                    </div>
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 9.5,
                        color: "rgba(255,255,255,0.7)",
                      }}
                    >
                      Saya selalu cek
                    </div>
                    <div
                      style={{
                        fontFamily: serifFontCss,
                        fontStyle: "italic",
                        fontSize: 18,
                        color: draft.colors.captionHighlight,
                        lineHeight: 1.05,
                      }}
                    >
                      tiga hal ini
                    </div>
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 25,
                        fontWeight: 900,
                        letterSpacing: "-0.04em",
                        color: "#FFFFFF",
                        lineHeight: 0.98,
                      }}
                    >
                      utama
                      <span style={{ color: draft.colors.accent }}>.</span>
                    </div>
                  </div>
                  {/* Noir Lower Caption */}
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      right: 14,
                      bottom: 24,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontWeight: 800,
                      fontSize: 15,
                      color: "#FFFFFF",
                    }}
                  >
                    Fokus pada{" "}
                    <span
                      style={{
                        fontFamily: serifFontCss,
                        fontStyle: "italic",
                        color: draft.colors.captionHighlight,
                      }}
                    >
                      kualitas.
                    </span>
                  </div>
                </>
              ) : draft.layoutArchitecture === "paper-collage" ? (
                <>
                  {/* Parallax Cutout Background Shapes */}
                  <div
                    style={{
                      position: "absolute",
                      top: -20,
                      right: -24,
                      width: 110,
                      height: 110,
                      borderRadius: 18,
                      backgroundColor: draft.colors.surface,
                      border: "4px solid #FAF9F6",
                      transform: "rotate(14deg)",
                      opacity: 0.85,
                    }}
                  />
                  {/* Paper Cutout Card Top */}
                  <div
                    style={{
                      position: "absolute",
                      top: 48,
                      left: 20,
                      right: 20,
                      padding: "12px 14px",
                      borderRadius: 10,
                      backgroundColor: draft.colors.surface,
                      border: "4px solid #FAF9F6",
                      boxShadow: "0 12px 26px rgba(0,0,0,0.28)",
                      transform: "rotate(-2deg)",
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: serifFontCss,
                        fontStyle: "italic",
                        fontSize: 11,
                        color: draft.colors.accent,
                      }}
                    >
                      dari jalanan ke
                    </div>
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 20,
                        fontWeight: 900,
                        color: draft.colors.textPrimary,
                        lineHeight: 1.05,
                      }}
                    >
                      LANGIT.
                    </div>
                  </div>
                  {/* Tilted Polaroid Video Frame */}
                  <div
                    style={{
                      position: "absolute",
                      left: 26,
                      right: 26,
                      top: 175,
                      height: 146,
                      borderRadius: 8,
                      background:
                        "radial-gradient(circle at 50% 40%, #3a3734 0%, #1c1d22 75%)",
                      border: "5px solid #FAF9F6",
                      boxShadow: "0 14px 30px rgba(0,0,0,0.34)",
                      transform: "rotate(2deg)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "rgba(255,255,255,0.45)",
                      fontSize: 9,
                      fontWeight: 700,
                    }}
                  >
                    POLAROID CUTOUT 2.5D
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      right: 14,
                      bottom: 24,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontWeight: 800,
                      fontSize: 15,
                      color: "#FFFFFF",
                    }}
                  >
                    Satu{" "}
                    <span
                      style={{
                        display: "inline-block",
                        backgroundColor: draft.colors.accent,
                        color: draft.colors.accentText,
                        padding: "1px 6px",
                        borderRadius: 4,
                        transform: "rotate(-1.5deg)",
                      }}
                    >
                      gerakan
                    </span>{" "}
                    kamera.
                  </div>
                </>
              ) : draft.layoutArchitecture === "sketch-board" ? (
                <>
                  {/* Drafting Dashed Frame */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 10,
                      border: `1px dashed ${draft.colors.surfaceBorder}`,
                      borderRadius: 12,
                      opacity: 0.35,
                      pointerEvents: "none",
                    }}
                  />
                  {/* Hard-Shadow Ink Sketch Card */}
                  <div
                    style={{
                      position: "absolute",
                      top: 48,
                      left: 18,
                      right: 18,
                      padding: "12px 12px",
                      borderRadius: 6,
                      backgroundColor: draft.colors.surface,
                      border: `2px solid ${draft.colors.textPrimary}`,
                      boxShadow: `5px 5px 0px ${draft.colors.textPrimary}`,
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 7.5,
                        fontWeight: 800,
                        color: draft.colors.accent,
                        letterSpacing: "0.08em",
                      }}
                    >
                      SKETSA ANALOGI
                    </div>
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 13.5,
                        fontWeight: 800,
                        color: draft.colors.textPrimary,
                        marginTop: 2,
                      }}
                    >
                      Cepat vs Tepat Sasaran
                    </div>
                  </div>
                  {/* Ink-Border Video Frame */}
                  <div
                    style={{
                      position: "absolute",
                      left: 18,
                      right: 18,
                      top: 168,
                      height: 138,
                      borderRadius: 6,
                      background:
                        "radial-gradient(circle at 50% 40%, #3a3734 0%, #1c1d22 75%)",
                      border: `2px solid ${draft.colors.textPrimary}`,
                      boxShadow: `5px 5px 0px ${draft.colors.textPrimary}`,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "rgba(255,255,255,0.42)",
                      fontSize: 9,
                      fontWeight: 700,
                    }}
                  >
                    PODCAST / TALKING HEAD
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      left: 16,
                      right: 16,
                      bottom: 28,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontWeight: 800,
                      fontSize: 15,
                      color: draft.colors.textPrimary,
                    }}
                  >
                    Pilihan{" "}
                    <span
                      style={{
                        fontFamily: serifFontCss,
                        fontStyle: "italic",
                        color: draft.colors.accent,
                      }}
                    >
                      | cerdas.
                    </span>
                  </div>
                </>
              ) : draft.layoutArchitecture === "dome-infographic" ? (
                <>
                  {/* Mode 1: Radial Hub-and-Spoke Network Diagram */}
                  {previewMode === "split-flow" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 44,
                        left: 14,
                        right: 14,
                        height: 196,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                      }}
                    >
                      <div
                        style={{
                          padding: "2px 9px",
                          borderRadius: 99,
                          backgroundColor: draft.colors.accentSoft,
                          border: `1px solid ${draft.colors.accent}`,
                          fontFamily: displayFontCss,
                          fontSize: 7,
                          fontWeight: 800,
                          color: draft.colors.accent,
                          marginBottom: 4,
                        }}
                      >
                        DUPLIKASI SISTEM
                      </div>
                      <div style={{ position: "relative", width: 210, height: 162 }}>
                        {/* SVG Radial Dashed Lines */}
                        <svg
                          viewBox="0 0 210 162"
                          style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}
                        >
                          {[
                            [42, 34],
                            [168, 34],
                            [42, 128],
                            [168, 128],
                          ].map(([x, y], i) => (
                            <line
                              key={i}
                              x1={105}
                              y1={81}
                              x2={x}
                              y2={y}
                              stroke={draft.colors.accent}
                              strokeWidth="1.5"
                              strokeDasharray="3 3"
                              strokeOpacity="0.65"
                            />
                          ))}
                        </svg>
                        {/* Central Hub */}
                        <div
                          style={{
                            position: "absolute",
                            left: "50%",
                            top: "50%",
                            transform: "translate(-50%, -50%)",
                            width: 58,
                            height: 58,
                            borderRadius: 999,
                            backgroundColor: draft.colors.accent,
                            color: draft.colors.accentText,
                            boxShadow: "0 8px 18px rgba(0,0,0,0.22)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontFamily: displayFontCss,
                            fontSize: 8.5,
                            fontWeight: 900,
                            animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                          }}
                        >
                          SISTEM
                        </div>
                        {/* 4 Satellite Nodes */}
                        {[
                          { label: "Cabang 1", left: 12, top: 14 },
                          { label: "Cabang 2", right: 12, top: 14 },
                          { label: "Cabang 3", left: 12, bottom: 14 },
                          { label: "Cabang 4", right: 12, bottom: 14 },
                        ].map((node, i) => (
                          <div
                            key={node.label}
                            style={{
                              position: "absolute",
                              ...(node.left !== undefined ? { left: node.left } : { right: node.right }),
                              ...(node.top !== undefined ? { top: node.top } : { bottom: node.bottom }),
                              padding: "5px 8px",
                              borderRadius: 9,
                              backgroundColor: draft.colors.surface,
                              border: `1.5px solid ${draft.colors.surfaceBorder}`,
                              boxShadow: "0 5px 12px rgba(0,0,0,0.1)",
                              fontFamily: displayFontCss,
                              fontSize: 7.5,
                              fontWeight: 800,
                              color: draft.colors.textPrimary,
                              animation: `previewStepIn ${reg.durMs}ms ${reg.curve} ${i * 75}ms both`,
                            }}
                          >
                            {node.label}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mode 2: Full Talking-Head Hook + White Outer Halo Emphasis */}
                  {previewMode === "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 56,
                        left: 16,
                        right: 16,
                        textAlign: "center",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 10,
                          fontWeight: 800,
                          color: "rgba(255,255,255,0.8)",
                          letterSpacing: "0.08em",
                        }}
                      >
                        MODEL BISNIS
                      </div>
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 22,
                          fontWeight: 900,
                          color: "#FFFFFF",
                          lineHeight: 1.05,
                          marginTop: 4,
                          WebkitTextStroke: "2px rgba(10,12,16,0.85)",
                          paintOrder: "stroke fill",
                        }}
                      >
                        TIDAK PERLU{" "}
                        <span
                          style={{
                            color: draft.colors.accent,
                            WebkitTextStroke: "4px #FFFFFF",
                            paintOrder: "stroke fill",
                          }}
                        >
                          GEDUNG BESAR
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Mode 3: Floating 3D-Bezel Smartphone UI Showcase */}
                  {previewMode === "metric" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 44,
                        left: 0,
                        right: 0,
                        display: "flex",
                        justifyContent: "center",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div
                        style={{
                          width: 118,
                          height: 186,
                          borderRadius: 20,
                          backgroundColor: "#0F172A",
                          padding: 5,
                          boxShadow: "0 16px 32px rgba(0,0,0,0.28)",
                          transform: "rotate(-2deg)",
                        }}
                      >
                        <div
                          style={{
                            width: "100%",
                            height: "100%",
                            borderRadius: 15,
                            backgroundColor: draft.colors.surface,
                            padding: "10px 9px",
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                          }}
                        >
                          <div
                            style={{
                              width: 28,
                              height: 4,
                              borderRadius: 99,
                              backgroundColor: "#0F172A",
                              alignSelf: "center",
                              marginBottom: 2,
                            }}
                          />
                          <div
                            style={{
                              padding: "6px 7px",
                              borderRadius: 8,
                              backgroundColor: draft.colors.accent,
                              color: draft.colors.accentText,
                              fontFamily: displayFontCss,
                              fontSize: 7.5,
                              fontWeight: 800,
                            }}
                          >
                            DASHBOARD SISTEM
                          </div>
                          <div
                            style={{
                              fontFamily: displayFontCss,
                              fontSize: 10,
                              fontWeight: 800,
                              color: draft.colors.textPrimary,
                              lineHeight: 1.2,
                            }}
                          >
                            Pantau cabang otomatis
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: "auto" }}>
                            <div style={{ height: 6, borderRadius: 4, backgroundColor: draft.colors.accentSoft, width: "90%" }} />
                            <div style={{ height: 6, borderRadius: 4, backgroundColor: draft.colors.accentSoft, width: "68%" }} />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mode 4: Comparison Split Card */}
                  {previewMode === "compare" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 66,
                        left: 14,
                        right: 14,
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 7,
                      }}
                    >
                      <div
                        style={{
                          padding: "11px 9px",
                          borderRadius: previewRadius,
                          backgroundColor: draft.colors.surface,
                          border: `1.5px solid ${draft.colors.surfaceBorder}`,
                          animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                        }}
                      >
                        <div style={{ fontSize: 7.5, fontWeight: 800, color: draft.colors.textMuted }}>
                          SKALA BESAR
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 11, fontWeight: 800, color: draft.colors.textPrimary, marginTop: 3 }}>
                          Modal raksasa
                        </div>
                      </div>
                      <div
                        style={{
                          padding: "11px 9px",
                          borderRadius: previewRadius,
                          backgroundColor: draft.colors.accent,
                          color: draft.colors.accentText,
                          animation: `previewCardIn ${reg.durMs}ms ${reg.curve} 120ms both`,
                        }}
                      >
                        <div style={{ fontSize: 7.5, fontWeight: 800, opacity: 0.85 }}>
                          DUPLIKASI
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 11, fontWeight: 800, marginTop: 3 }}>
                          Ringan &amp; cepat
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Caption tucked cleanly right above the Dome Arch */}
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      right: 14,
                      top: previewMode === "full-card" ? 344 : 254,
                      textAlign: "center",
                      zIndex: 6,
                      animation: `previewCaptionIn 300ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 8.5,
                        fontWeight: 700,
                        color: previewMode === "full-card" ? "rgba(255,255,255,0.85)" : draft.colors.textMuted,
                      }}
                    >
                      Kuncinya ada di
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 900, lineHeight: 1.12 }}>
                      <span
                        style={{
                          fontFamily: serifFontCss,
                          fontStyle: "italic",
                          color: previewMode === "full-card" ? "#FFFFFF" : draft.colors.textPrimary,
                        }}
                      >
                        kekuatan{" "}
                      </span>
                      <span
                        style={{
                          fontFamily: displayFontCss,
                          color: draft.colors.accent,
                          ...(previewMode === "full-card"
                            ? {
                                WebkitTextStroke: "3px #FFFFFF",
                                paintOrder: "stroke fill",
                              }
                            : {}),
                        }}
                      >
                        duplikasi.
                      </span>
                    </div>
                  </div>

                  {/* SIGNATURE SEMICIRCULAR DOUBLE-ARCH DOME SPEAKER CUTOUT */}
                  {previewMode !== "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        left: -14,
                        right: -14,
                        bottom: -14,
                        height: 162,
                        borderTopLeftRadius: 150,
                        borderTopRightRadius: 150,
                        border: `2px dashed ${draft.colors.accent}`,
                        padding: 6,
                        zIndex: 4,
                      }}
                    >
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          borderTopLeftRadius: 142,
                          borderTopRightRadius: 142,
                          border: `2.5px solid ${draft.colors.accent}`,
                          background:
                            "radial-gradient(circle at 50% 42%, #47423e 0%, #1d1e24 72%, #111216 100%)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "rgba(255,255,255,0.38)",
                          fontSize: 8.5,
                          fontWeight: 700,
                          letterSpacing: "0.06em",
                        }}
                      >
                        SPEAKER DOME ARCH
                      </div>
                    </div>
                  )}
                </>
              ) : draft.layoutArchitecture === "data-cards" ? (
                <>
                  {/* Mode 1: Segmented Bar Meter Matrix Card */}
                  {previewMode === "split-flow" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 44,
                        left: 14,
                        right: 14,
                        padding: "11px 11px",
                        borderRadius: previewRadius,
                        backgroundColor: draft.colors.surface,
                        border: `1.5px solid ${draft.colors.surfaceBorder}`,
                        boxShadow: "0 10px 24px rgba(0,0,0,0.12)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 7,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 8,
                          fontWeight: 900,
                          color: draft.colors.accent,
                          letterSpacing: "0.08em",
                        }}
                      >
                        PATOKAN DANA DARURAT
                      </div>
                      {[
                        { label: "Lajang", filled: 3, val: "3–6x" },
                        { label: "Menikah", filled: 5, val: "6–9x" },
                        { label: "Berkeluarga", filled: 7, val: "9–12x" },
                      ].map((row, idx) => (
                        <div key={row.label} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8.5, fontWeight: 800, color: draft.colors.textPrimary }}>
                            <span>{row.label}</span>
                            <span style={{ color: draft.colors.accent }}>{row.val}</span>
                          </div>
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(8, 1fr)", gap: 2.5 }}>
                            {Array.from({ length: 8 }).map((_, s) => (
                              <div
                                key={s}
                                style={{
                                  height: 6,
                                  borderRadius: 2,
                                  backgroundColor:
                                    s < row.filled ? draft.colors.accent : draft.colors.accentSoft,
                                  opacity: s < row.filled ? 0.95 - idx * 0.05 : 0.7,
                                }}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Mode 2: 3 Floating Rounded-Square Icon Trigger Cards on Hook */}
                  {previewMode === "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 52,
                        left: 12,
                        right: 12,
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr 1fr",
                        gap: 7,
                      }}
                    >
                      {[
                        { title: "PHK", Icon: Users },
                        { title: "SAKIT", Icon: Compass },
                        { title: "DARURAT", Icon: Wallet },
                      ].map((item, idx) => (
                        <div
                          key={item.title}
                          style={{
                            aspectRatio: "1 / 1.05",
                            borderRadius: Math.max(10, previewRadius),
                            backgroundColor: "#FFFFFF",
                            border: `2px solid ${idx === 1 ? draft.colors.accent : "rgba(15,23,42,0.12)"}`,
                            boxShadow: "0 10px 20px rgba(0,0,0,0.35)",
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 5,
                            transform: `rotate(${idx === 0 ? -4 : idx === 2 ? 4 : 0}deg)`,
                            animation: `previewCardIn ${reg.durMs}ms ${reg.curve} ${idx * 85}ms both`,
                          }}
                        >
                          <div
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 8,
                              backgroundColor: draft.colors.accentSoft,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                            }}
                          >
                            <item.Icon size={12} color={draft.colors.accent} />
                          </div>
                          <span style={{ fontFamily: displayFontCss, fontSize: 7.5, fontWeight: 900, color: "#0F172A" }}>
                            {item.title}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Mode 3: Full-Screen Visual Multiplier Math Breakdown */}
                  {previewMode === "metric" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 56,
                        left: 16,
                        right: 16,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 9,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 8.5,
                          fontWeight: 900,
                          color: draft.colors.accent,
                          letterSpacing: "0.1em",
                        }}
                      >
                        SIMULASI HITUNGAN
                      </div>
                      <div
                        style={{
                          width: "100%",
                          padding: "11px 12px",
                          borderRadius: previewRadius,
                          backgroundColor: draft.colors.surface,
                          border: `1.5px solid ${draft.colors.surfaceBorder}`,
                          textAlign: "center",
                        }}
                      >
                        <div style={{ fontSize: 8, color: draft.colors.textMuted, fontWeight: 700 }}>
                          PENGELUARAN / BLN
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 20, fontWeight: 900, color: draft.colors.textPrimary }}>
                          Rp4 Juta
                        </div>
                      </div>
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: 99,
                          backgroundColor: draft.colors.accentSoft,
                          color: draft.colors.accent,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontWeight: 900,
                          fontSize: 13,
                        }}
                      >
                        × 3
                      </div>
                      <div
                        style={{
                          width: "100%",
                          padding: "14px 12px",
                          borderRadius: previewRadius,
                          backgroundColor: draft.colors.accent,
                          color: draft.colors.accentText,
                          textAlign: "center",
                          boxShadow: "0 14px 28px rgba(0,0,0,0.22)",
                        }}
                      >
                        <div style={{ fontSize: 8, fontWeight: 800, opacity: 0.85 }}>
                          TARGET MINIMAL
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 26, fontWeight: 900, lineHeight: 1.05 }}>
                          Rp12 Juta
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Mode 4: Interactive UI Selection Toggle (Option A vs Option B ✓) */}
                  {previewMode === "compare" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 62,
                        left: 14,
                        right: 14,
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          padding: "14px 9px",
                          borderRadius: previewRadius,
                          backgroundColor: draft.colors.surface,
                          border: `1.5px solid ${draft.colors.surfaceBorder}`,
                          opacity: 0.55,
                          textAlign: "center",
                          animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                        }}
                      >
                        <div style={{ fontSize: 7.5, fontWeight: 800, color: draft.colors.textMuted }}>
                          BUKAN DARI
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 13, fontWeight: 900, color: draft.colors.textPrimary, marginTop: 4 }}>
                          Gaji
                        </div>
                      </div>
                      <div
                        style={{
                          position: "relative",
                          padding: "14px 9px",
                          borderRadius: previewRadius,
                          backgroundColor: draft.colors.surface,
                          border: `2.5px solid ${draft.colors.accent}`,
                          boxShadow: "0 10px 22px rgba(0,0,0,0.14)",
                          textAlign: "center",
                          animation: `previewCardIn ${reg.durMs}ms ${reg.curve} 140ms both`,
                        }}
                      >
                        <span
                          style={{
                            position: "absolute",
                            top: -8,
                            right: -6,
                            width: 19,
                            height: 19,
                            borderRadius: 99,
                            backgroundColor: draft.colors.accent,
                            color: draft.colors.accentText,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontSize: 10,
                            fontWeight: 900,
                          }}
                        >
                          ✓
                        </span>
                        <div style={{ fontSize: 7.5, fontWeight: 800, color: draft.colors.accent }}>
                          HITUNG DARI
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 13, fontWeight: 900, color: draft.colors.textPrimary, marginTop: 4 }}>
                          Pengeluaran
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Caption tucked above dome (or bottom in full-screen math/hook) */}
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      right: 14,
                      top: previewMode === "full-card" || previewMode === "metric" ? 364 : 254,
                      textAlign: "center",
                      zIndex: 6,
                      animation: `previewCaptionIn 300ms ${reg.curve} both`,
                    }}
                  >
                    <div style={{ fontSize: 15.5, fontWeight: 900, lineHeight: 1.15 }}>
                      <span
                        style={{
                          fontFamily: displayFontCss,
                          color: previewMode === "full-card" ? "#FFFFFF" : draft.colors.textPrimary,
                        }}
                      >
                        Hitung dari{" "}
                      </span>
                      <span
                        style={{
                          fontFamily: displayFontCss,
                          color: draft.colors.accent,
                          ...(previewMode === "full-card"
                            ? {
                                WebkitTextStroke: "3px #FFFFFF",
                                paintOrder: "stroke fill",
                              }
                            : {}),
                        }}
                      >
                        pengeluaran.
                      </span>
                    </div>
                  </div>

                  {/* Bottom Dashed Dome Cutout (auto-hidden during Full-Screen Visual Math & Hook!) */}
                  {previewMode !== "full-card" && previewMode !== "metric" && (
                    <div
                      style={{
                        position: "absolute",
                        left: -14,
                        right: -14,
                        bottom: -14,
                        height: 162,
                        borderTopLeftRadius: 150,
                        borderTopRightRadius: 150,
                        border: `2px dashed ${draft.colors.accent}`,
                        padding: 6,
                        zIndex: 4,
                      }}
                    >
                      <div
                        style={{
                          width: "100%",
                          height: "100%",
                          borderTopLeftRadius: 142,
                          borderTopRightRadius: 142,
                          border: `2.5px solid ${draft.colors.accent}`,
                          background:
                            "radial-gradient(circle at 50% 42%, #47423e 0%, #1d1e24 72%, #111216 100%)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "rgba(255,255,255,0.38)",
                          fontSize: 8.5,
                          fontWeight: 700,
                        }}
                      >
                        SPEAKER DOME ARCH
                      </div>
                    </div>
                  )}
                </>
              ) : draft.layoutArchitecture === "lime-kinetic" ? (
                <>
                  {/* Dark Emerald + Electric Lime 2.5D Live Preview */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background:
                        "radial-gradient(ellipse 85% 60% at 50% 15%, #132A1B 0%, #09130D 65%, #050A07 100%)",
                    }}
                  />
                  <svg
                    width="262"
                    height="466"
                    viewBox="0 0 262 466"
                    style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.7 }}
                  >
                    <path
                      d="M -16 140 Q 131 68 278 160"
                      fill="none"
                      stroke={draft.colors.accent}
                      strokeWidth="2.5"
                    />
                  </svg>

                  {previewMode === "split-flow" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 40,
                        left: 14,
                        right: 14,
                        borderRadius: 12,
                        backgroundColor: "rgba(13,25,17,0.92)",
                        border: `1.5px solid ${draft.colors.accent}`,
                        padding: "10px 11px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span style={{ fontSize: 10, fontWeight: 800, color: "#fff" }}>● Timeline</span>
                        <span style={{ fontSize: 8, fontFamily: "monospace", color: draft.colors.accent }}>00:00:03</span>
                      </div>
                      {["T1 Hook", "V2 B-roll", "V1 A-roll"].map((tr, i) => (
                        <div key={tr} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 7.5, color: "#98B3A0", width: 38 }}>{tr}</span>
                          <div
                            style={{
                              flex: 1,
                              height: 16,
                              borderRadius: 4,
                              marginLeft: i * 10,
                              backgroundColor: i === 0 ? draft.colors.accent : "rgba(114,240,62,0.18)",
                              border: `1px solid ${draft.colors.surfaceBorder}`,
                              color: i === 0 ? "#0A110C" : "#fff",
                              fontSize: 7.5,
                              fontWeight: 800,
                              display: "flex",
                              alignItems: "center",
                              paddingLeft: 6,
                            }}
                          >
                            {i === 0 ? "Storyboard" : i === 1 ? "Cutaway" : "Talking Head"}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {previewMode === "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 52,
                        left: 14,
                        right: 14,
                        textAlign: "center",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 6,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ fontFamily: displayFontCss, fontSize: 18, fontWeight: 900, color: "#fff" }}>
                        Editing Bukan
                      </div>
                      <span
                        style={{
                          padding: "4px 12px",
                          borderRadius: 999,
                          backgroundColor: draft.colors.accent,
                          color: draft.colors.accentText,
                          fontSize: 12,
                          fontWeight: 900,
                        }}
                      >
                        banyak efek
                      </span>
                    </div>
                  )}

                  {previewMode === "metric" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 48,
                        left: 18,
                        right: 18,
                        borderRadius: 14,
                        backgroundColor: "rgba(13,25,17,0.92)",
                        border: `1.5px solid ${draft.colors.accent}`,
                        padding: "12px 14px",
                        textAlign: "center",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ fontSize: 8.5, fontWeight: 800, color: "#98B3A0" }}>RATING</div>
                      <div style={{ fontSize: 14, color: draft.colors.accent, margin: "4px 0" }}>★★★★★</div>
                      <div style={{ fontFamily: displayFontCss, fontSize: 26, fontWeight: 900, color: "#fff" }}>
                        10<span style={{ color: draft.colors.accent }}>/10</span>
                      </div>
                    </div>
                  )}

                  {previewMode === "compare" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 46,
                        left: 14,
                        right: 14,
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 8,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ borderRadius: 10, backgroundColor: "rgba(13,25,17,0.9)", border: "1px solid rgba(255,255,255,0.2)", padding: "12px 8px", textAlign: "center" }}>
                        <div style={{ fontSize: 8, fontWeight: 800, color: "#98B3A0" }}>DRAFT</div>
                        <div style={{ fontSize: 10.5, fontWeight: 800, color: "#fff", marginTop: 4 }}>Sketsa Awal</div>
                      </div>
                      <div style={{ borderRadius: 10, backgroundColor: "#F6FFF2", border: `1.5px solid ${draft.colors.accent}`, padding: "12px 8px", textAlign: "center" }}>
                        <div style={{ fontSize: 8, fontWeight: 900, color: "#0A130D" }}>✨ HASIL AI</div>
                        <div style={{ fontSize: 10.5, fontWeight: 900, color: "#0A130D", marginTop: 4 }}>Rapi &amp; Tegas</div>
                      </div>
                    </div>
                  )}

                  {/* Talking Head Frame */}
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      right: 14,
                      bottom: 92,
                      height: 122,
                      borderRadius: 12,
                      border: `1.5px solid ${draft.colors.accent}`,
                      background: "radial-gradient(circle at 50% 42%, #24402e 0%, #0c1710 85%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "rgba(255,255,255,0.45)",
                      fontSize: 8.5,
                      fontWeight: 700,
                    }}
                  >
                    TALKING HEAD 2.5D
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      bottom: 36,
                      left: 14,
                      right: 14,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontSize: 13.5,
                      fontWeight: 800,
                      color: "#fff",
                    }}
                  >
                    video raw <span style={{ color: draft.colors.accent }}>tersusun rapi</span>
                  </div>
                </>
              ) : draft.layoutArchitecture === "saas-studio" ? (
                <>
                  {/* Bright White SaaS Dashboard Live Preview */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      backgroundColor: "#FFFFFF",
                      backgroundImage: "linear-gradient(to right, rgba(17,24,39,0.05) 1px, transparent 1px)",
                      backgroundSize: "65px 100%",
                    }}
                  />
                  {/* Mini SaaS Top Bar */}
                  <div
                    style={{
                      position: "absolute",
                      top: 34,
                      left: 12,
                      right: 12,
                      padding: "6px 8px",
                      borderRadius: 9,
                      backgroundColor: "#FFFFFF",
                      border: "1px solid rgba(17,24,39,0.1)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      boxShadow: "0 4px 12px rgba(15,23,42,0.06)",
                    }}
                  >
                    <span style={{ fontSize: 9, fontWeight: 800, color: "#111827" }}>● Konten Saya</span>
                    <span style={{ fontSize: 7.5, fontWeight: 800, backgroundColor: draft.colors.accent, color: "#fff", padding: "2px 7px", borderRadius: 999 }}>
                      + Baru
                    </span>
                  </div>

                  {previewMode === "split-flow" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 72,
                        left: 12,
                        right: 12,
                        display: "grid",
                        gridTemplateColumns: "repeat(3, 1fr)",
                        gap: 6,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      {[
                        { tag: "HARI 1", bg: "#FDECEC", bd: "#F5B7B1", title: "Draft" },
                        { tag: "HARI 2", bg: "#FDF2E3", bd: "#F3CFA4", title: "Refined" },
                        { tag: "HARI 3", bg: "#E8F8EC", bd: draft.colors.accent, title: "SaaS Pro" },
                      ].map((c) => (
                        <div
                          key={c.tag}
                          style={{
                            borderRadius: 9,
                            backgroundColor: c.bg,
                            border: `1.5px solid ${c.bd}`,
                            padding: "8px 5px",
                            textAlign: "center",
                            minHeight: 112,
                            display: "flex",
                            flexDirection: "column",
                            justifyContent: "space-between",
                          }}
                        >
                          <div style={{ fontSize: 7, fontWeight: 800, color: "#6B7280" }}>{c.tag}</div>
                          <div style={{ backgroundColor: "#fff", borderRadius: 6, padding: "8px 4px", fontSize: 8.5, fontWeight: 800, color: "#111827" }}>
                            {c.title}
                          </div>
                          <div style={{ fontSize: 7, fontWeight: 700, color: "#15803D" }}>● Ready</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {previewMode === "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 86,
                        left: 14,
                        right: 14,
                        textAlign: "center",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ fontFamily: displayFontCss, fontSize: 16, fontWeight: 900, color: "#111827" }}>
                        Semua Video Diedit
                      </div>
                      <span style={{ display: "inline-block", marginTop: 6, padding: "3px 10px", borderRadius: 999, backgroundColor: draft.colors.accent, color: "#fff", fontSize: 11, fontWeight: 800 }}>
                        SaaS Style
                      </span>
                    </div>
                  )}

                  {previewMode === "metric" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 80,
                        left: 14,
                        right: 14,
                        borderRadius: 12,
                        backgroundColor: "#EEF2FF",
                        border: "1px solid #C7D2FE",
                        padding: "12px 14px",
                        textAlign: "center",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ fontFamily: displayFontCss, fontSize: 24, fontWeight: 900, color: "#111827" }}>
                        4 <span style={{ color: draft.colors.accent }}>Video</span>
                      </div>
                      <div style={{ fontSize: 9, fontWeight: 700, color: "#4338CA", marginTop: 2 }}>
                        Dalam 4 Hari Otomatis
                      </div>
                    </div>
                  )}

                  {previewMode === "compare" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 80,
                        left: 12,
                        right: 12,
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: 6,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ borderRadius: 10, backgroundColor: "#FDECEC", border: "1.5px solid #F5B7B1", padding: 9 }}>
                        <div style={{ fontSize: 7.5, fontWeight: 800, color: "#DC2626" }}>⚠ KAKU</div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#111827", marginTop: 4 }}>Teks Biasa</div>
                      </div>
                      <div style={{ borderRadius: 10, backgroundColor: "#E8F8EC", border: `1.5px solid ${draft.colors.accent}`, padding: 9 }}>
                        <div style={{ fontSize: 7.5, fontWeight: 800, color: "#15803D" }}>✓ HALUS</div>
                        <div style={{ fontSize: 10, fontWeight: 800, color: "#111827", marginTop: 4 }}>SaaS UI Pro</div>
                      </div>
                    </div>
                  )}

                  {/* Nested Rounded Video Card */}
                  <div
                    style={{
                      position: "absolute",
                      left: 18,
                      right: 18,
                      bottom: 84,
                      height: 112,
                      borderRadius: 12,
                      border: "1.5px solid rgba(17,24,39,0.12)",
                      boxShadow: "0 8px 20px rgba(15,23,42,0.12)",
                      background: "radial-gradient(circle at 50% 42%, #334155 0%, #0f172a 85%)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "rgba(255,255,255,0.48)",
                      fontSize: 8.5,
                      fontWeight: 700,
                    }}
                  >
                    VIDEO IN SAAS CARD
                  </div>
                  <div
                    style={{
                      position: "absolute",
                      bottom: 34,
                      left: 14,
                      right: 14,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontSize: 13,
                      fontWeight: 800,
                      color: "#111827",
                    }}
                  >
                    Clean <span style={{ color: draft.colors.accent }}>SaaS motion</span>
                  </div>
                </>
              ) : draft.layoutArchitecture === "apple-keynote" ? (
                <>
                  {/* Apple Dark Keynote Live Preview */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background:
                        "radial-gradient(ellipse 82% 48% at 50% 18%, rgba(10,132,255,0.22) 0%, rgba(6,24,43,0.58) 45%, #03060B 82%)",
                    }}
                  />
                  {/* Centered Keynote Step Header */}
                  <div
                    style={{
                      position: "absolute",
                      top: 56,
                      left: 16,
                      right: 16,
                      textAlign: "center",
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                      <span style={{ padding: "2px 7px", borderRadius: 999, backgroundColor: draft.colors.accent, color: "#fff", fontSize: 8.5, fontWeight: 800 }}>
                        01
                      </span>
                      <span style={{ fontSize: 9.5, color: "#D8DCE3", fontWeight: 600 }}>Aturan Jelas</span>
                    </div>
                    <div style={{ fontFamily: displayFontCss, fontSize: 20, fontWeight: 900, color: draft.colors.accent, letterSpacing: "-0.03em" }}>
                      {previewMode === "compare"
                        ? "Larangan"
                        : previewMode === "metric"
                          ? "3 Opsi"
                          : previewMode === "full-card"
                            ? "Ngeditin"
                            : "Aturan"}
                    </div>
                  </div>

                  {/* Center Hairline Slate Card */}
                  <div
                    style={{
                      position: "absolute",
                      top: 142,
                      left: 16,
                      right: 16,
                      borderRadius: 14,
                      backgroundColor: "#12151C",
                      border: "1px solid rgba(255,255,255,0.12)",
                      padding: "14px 14px",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} 80ms both`,
                    }}
                  >
                    {previewMode === "compare" ? (
                      <>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 16, height: 16, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.12)", color: "#8E96A4", fontSize: 10, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>×</span>
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: "#C4CBD6" }}>Efek norak</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ width: 16, height: 16, borderRadius: 999, backgroundColor: draft.colors.accent, color: "#fff", fontSize: 9.5, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>✓</span>
                          <span style={{ fontSize: 10.5, fontWeight: 800, color: "#fff" }}>Minimalis 2 warna</span>
                        </div>
                      </>
                    ) : previewMode === "metric" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
                        {["A", "B", "C"].map((l, i) => (
                          <div
                            key={l}
                            style={{
                              borderRadius: 8,
                              padding: "12px 4px",
                              textAlign: "center",
                              backgroundColor: i === 1 ? "rgba(10,132,255,0.18)" : "rgba(255,255,255,0.03)",
                              border: i === 1 ? `1.5px solid ${draft.colors.accent}` : "1px solid rgba(255,255,255,0.08)",
                              color: i === 1 ? "#fff" : "#8E96A4",
                              fontSize: 10,
                              fontWeight: 800,
                            }}
                          >
                            {l}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontSize: 7.5, fontWeight: 800, letterSpacing: "0.12em", color: "#8E96A4" }}>ATURAN</span>
                          <div style={{ display: "flex", gap: 3 }}>
                            <span style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: draft.colors.accent }} />
                            <span style={{ width: 6, height: 6, borderRadius: 999, backgroundColor: "#fff" }} />
                          </div>
                        </div>
                        {["Maksimal 2 warna", "Font bersih SF Pro"].map((r) => (
                          <div key={r} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ width: 15, height: 15, borderRadius: 999, backgroundColor: draft.colors.accent, color: "#fff", fontSize: 9, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>✓</span>
                            <span style={{ fontSize: 10.5, fontWeight: 700, color: "#fff" }}>{r}</span>
                          </div>
                        ))}
                      </>
                    )}
                  </div>

                  {/* Calm Lower-Third Plain White Caption */}
                  <div
                    style={{
                      position: "absolute",
                      bottom: 92,
                      left: 16,
                      right: 16,
                      textAlign: "center",
                      fontFamily: displayFontCss,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "#FFFFFF",
                    }}
                  >
                    animasi halus &amp; bersih
                  </div>
                </>
              ) : draft.layoutArchitecture === "amber-noir" ? (
                <>
                  {/* AMBER NOIR LIGHT-LEAK & BLUEPRINT GRID (Text Behind Subject) */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background:
                        previewMode === "metric"
                          ? "#050507"
                          : "radial-gradient(circle at 22% 38%, rgba(232,139,46,0.42) 0%, #09090d 65%)",
                    }}
                  />
                  {/* Architectural 1px Blueprint Grid + Crosshairs */}
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      backgroundImage:
                        "linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)",
                      backgroundSize: "62px 90px",
                      opacity: 0.45,
                    }}
                  />
                  {/* Vertical Amber Glass Light-Leak Refraction Band */}
                  {previewMode !== "metric" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 0,
                        bottom: 0,
                        right: previewMode === "full-card" ? 38 : 16,
                        width: 68,
                        background:
                          "linear-gradient(180deg, rgba(232,139,46,0.58) 0%, rgba(217,119,36,0.22) 58%, transparent 100%)",
                        mixBlendMode: "screen",
                      }}
                    />
                  )}
                  {/* LAYER 2 (BEHIND SPEAKER): Stacked Kinetic Opacity-Contrast Type */}
                  <div
                    style={{
                      position: "absolute",
                      top: previewMode === "metric" ? 78 : 56,
                      right: 14,
                      left: 28,
                      textAlign: "right",
                      lineHeight: 0.88,
                      zIndex: 1,
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div style={{ fontFamily: serifFontCss, fontStyle: "italic", fontSize: 12, color: "rgba(255,255,255,0.9)", marginBottom: 3 }}>
                      {previewMode === "full-card"
                        ? "if you've got no"
                        : previewMode === "metric"
                          ? "without"
                          : "where"}
                    </div>
                    {(previewMode === "metric"
                      ? ["ZERO", "ORGANIC", "REACH"]
                      : previewMode === "full-card"
                        ? ["ORGANIC", "GROWTH"]
                        : ["DOES", "YOUR AD", "MONEY"]
                    ).map((w, idx) => (
                      <div
                        key={w}
                        style={{
                          fontFamily: displayFontCss,
                          fontWeight: 900,
                          fontSize: previewMode === "metric" ? 22 : 21,
                          letterSpacing: "-0.04em",
                          color: idx === 0 ? "#FFFFFF" : "rgba(255,255,255,0.34)",
                          textShadow: idx === 0 ? "0 4px 16px rgba(232,139,46,0.4)" : "none",
                        }}
                      >
                        {w}
                      </div>
                    ))}
                  </div>
                  {/* LAYER 3 (FOREGROUND SPEAKER OVERLAPPING TEXT) */}
                  <div
                    style={{
                      position: "absolute",
                      bottom: 0,
                      left: previewMode === "metric" ? -14 : 18,
                      width: previewMode === "metric" ? 84 : 114,
                      height: previewMode === "metric" ? 255 : 210,
                      borderRadius: previewMode === "metric" ? "0 72px 0 0" : "58px 58px 0 0",
                      background: "linear-gradient(180deg, #352820 0%, #121216 64%)",
                      borderTop: "1px solid rgba(232,139,46,0.42)",
                      boxShadow: "0 -6px 24px rgba(0,0,0,0.65)",
                      zIndex: 2,
                      display: "flex",
                      alignItems: "flex-end",
                      justifyContent: "center",
                      paddingBottom: 16,
                    }}
                  >
                    <span style={{ fontSize: 7.5, color: "rgba(255,255,255,0.5)", fontWeight: 700, letterSpacing: "0.08em" }}>
                      SUBJECT LAYER
                    </span>
                  </div>
                  {/* LAYER 4: Exposure Flash Accent */}
                  {previewMode === "compare" && (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        background:
                          "radial-gradient(circle at 50% 35%, rgba(255,253,247,0.72) 0%, rgba(255,253,247,0.12) 60%, transparent 100%)",
                        zIndex: 3,
                        pointerEvents: "none",
                      }}
                    />
                  )}
                </>
              ) : draft.layoutArchitecture === "quiet-luxury" ||
                draft.layoutArchitecture === "royal-cobalt" ? (
                <>
                  {/* QUIET-LUXURY PLUM & ROYAL COBALT CREAM (Editorial Serif + 1px Vector Motifs) */}
                  {(() => {
                    const isCobalt = draft.layoutArchitecture === "royal-cobalt";
                    const bgCol = draft.colors.canvasBg;
                    const inkCol = draft.colors.textPrimary;
                    const goldCol = draft.colors.accent;
                    return (
                      <>
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            backgroundColor: bgCol,
                            backgroundImage: isCobalt
                              ? "radial-gradient(circle at 24% 80%, rgba(212,168,67,0.28) 0%, transparent 45%), radial-gradient(circle at 78% 78%, rgba(212,168,67,0.24) 0%, transparent 45%)"
                              : "linear-gradient(90deg, rgba(0,0,0,0.035) 0px, rgba(0,0,0,0.035) 1.5px, transparent 1.5px, transparent 54px)",
                          }}
                        />
                        {previewMode === "metric" ? (
                          /* Full-Bleed Clean Wall / Textured Cream Cutaway Card (No Speaker) */
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              justifyContent: "center",
                              textAlign: "center",
                              padding: 18,
                              animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                            }}
                          >
                            <div style={{ fontFamily: displayFontCss, fontSize: 10.5, color: inkCol, opacity: 0.78, marginBottom: -4 }}>
                              {isCobalt ? "Will clients" : "Do clients"}
                            </div>
                            <div style={{ fontFamily: serifFontCss, fontStyle: "normal", fontWeight: 700, fontSize: 28, lineHeight: 0.96, color: inkCol, letterSpacing: "-0.03em" }}>
                              {isCobalt ? "crave" : "sense"}
                              <span style={{ color: goldCol, fontSize: 15 }}>✦</span>
                            </div>
                            <div style={{ fontFamily: displayFontCss, fontSize: 9.5, color: inkCol, opacity: 0.72, marginTop: 4 }}>
                              {isCobalt ? "the next one?" : "this?"}
                            </div>
                          </div>
                        ) : (
                          <>
                            {/* LAYER 2 (BEHIND SPEAKER): Minimalist 1px Frame / Sketchy Oval / 3 Diamonds + Didone Serif */}
                            <div
                              style={{
                                position: "absolute",
                                top: 44,
                                left: 16,
                                right: 16,
                                height: 118,
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                textAlign: "center",
                                zIndex: 1,
                                animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                              }}
                            >
                              {previewMode === "split-flow" && (
                                <div
                                  style={{
                                    position: "absolute",
                                    inset: "12px 10px",
                                    border: `1px solid ${inkCol}44`,
                                  }}
                                />
                              )}
                              {previewMode === "full-card" && (
                                <div
                                  style={{
                                    position: "absolute",
                                    inset: "10px 6px",
                                    borderRadius: "50% 48% 52% 48%",
                                    border: `1.5px solid ${inkCol}48`,
                                    transform: "rotate(-2deg)",
                                  }}
                                />
                              )}
                              {previewMode === "compare" && (
                                <div style={{ display: "flex", gap: 10, marginBottom: 6, color: inkCol, fontSize: 9, opacity: 0.7 }}>
                                  <span>◇</span><span>◇</span><span>◇</span>
                                </div>
                              )}
                              <div
                                style={{
                                  fontFamily: isCobalt ? serifFontCss : displayFontCss,
                                  fontStyle: isCobalt ? "italic" : "normal",
                                  fontSize: 10.5,
                                  color: inkCol,
                                  opacity: 0.82,
                                  marginBottom: -5,
                                }}
                              >
                                {previewMode === "full-card"
                                  ? isCobalt
                                    ? "always"
                                    : "pure"
                                  : previewMode === "compare"
                                    ? isCobalt
                                      ? "Let beauty"
                                      : "From reach to"
                                    : isCobalt
                                      ? "zero"
                                      : "nothing"}
                              </div>
                              <div
                                style={{
                                  fontFamily: serifFontCss,
                                  fontStyle: "normal",
                                  fontWeight: 700,
                                  fontSize: 25,
                                  lineHeight: 0.96,
                                  letterSpacing: "-0.03em",
                                  color: inkCol,
                                }}
                              >
                                {previewMode === "full-card"
                                  ? isCobalt
                                    ? "exquisite"
                                    : "luxury"
                                  : previewMode === "compare"
                                    ? isCobalt
                                      ? "earn"
                                      : "revenue"
                                    : isCobalt
                                      ? "excuses"
                                      : "generic"}
                                <span style={{ color: goldCol, fontSize: 13 }}>✦</span>
                              </div>
                            </div>
                            {/* LAYER 3 (FOREGROUND SPEAKER OVERLAPPING LOWER EDGE) */}
                            <div
                              style={{
                                position: "absolute",
                                bottom: 0,
                                left: "50%",
                                transform: "translateX(-50%)",
                                width: 124,
                                height: 215,
                                borderRadius: "62px 62px 0 0",
                                background: isCobalt
                                  ? "linear-gradient(180deg, #d7bfa6 0%, #14328A 44%, #0b1c54 100%)"
                                  : "linear-gradient(180deg, #b89584 0%, #3b1f2b 44%, #1f0e16 100%)",
                                boxShadow: "0 -4px 20px rgba(0,0,0,0.18)",
                                zIndex: 2,
                                display: "flex",
                                alignItems: "flex-end",
                                justifyContent: "center",
                                paddingBottom: 16,
                              }}
                            >
                              <span style={{ fontSize: 7.5, color: "rgba(255,255,255,0.65)", fontWeight: 700, letterSpacing: "0.08em" }}>
                                SUBJECT LAYER
                              </span>
                            </div>
                          </>
                        )}
                      </>
                    );
                  })()}
                </>
              ) : draft.layoutArchitecture === "kinetic-lime" ? (
                <>
                  {/* KINETIC LIME COLLAGE (Script Front + Giant Condensed Lime BEHIND Subject + 3D Globe Cutaway) */}
                  {previewMode === "full-card" ? (
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        backgroundColor: "#F5F5F2",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div style={{ fontSize: 8.5, fontWeight: 700, color: "#111827", letterSpacing: "0.06em", marginBottom: 4 }}>
                        across the
                      </div>
                      <div
                        style={{
                          width: 108,
                          height: 108,
                          borderRadius: 999,
                          background: "radial-gradient(circle at 35% 30%, #60A5FA 0%, #1D4ED8 52%, #0F172A 100%)",
                          boxShadow: "0 14px 28px rgba(15,23,42,0.24)",
                        }}
                      />
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontWeight: 900,
                          fontSize: 30,
                          letterSpacing: "-0.04em",
                          color: "#111827",
                          marginTop: -14,
                        }}
                      >
                        WORLD
                      </div>
                      <div
                        style={{
                          position: "absolute",
                          left: -10,
                          bottom: 58,
                          width: 60,
                          height: 28,
                          borderRadius: 999,
                          backgroundColor: draft.colors.accent,
                          transform: "rotate(-26deg)",
                          boxShadow: "0 8px 18px rgba(132,204,22,0.4)",
                        }}
                      />
                    </div>
                  ) : (
                    <>
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          background:
                            previewMode === "metric"
                              ? "#F2F3F0"
                              : "linear-gradient(180deg, #1b1714 0%, #0e0d0c 100%)",
                        }}
                      />
                      {/* Floating Organic Neon-Lime Blob BEHIND speaker */}
                      <div
                        style={{
                          position: "absolute",
                          right: -12,
                          top: 100,
                          width: 82,
                          height: 82,
                          borderRadius: "46% 54% 58% 42%",
                          backgroundColor: draft.colors.accent,
                          zIndex: 1,
                        }}
                      />
                      {/* LAYER 2 (BEHIND SPEAKER): Giant Tall Condensed Neon-Lime Word */}
                      <div
                        style={{
                          position: "absolute",
                          left: 6,
                          right: 6,
                          top: 126,
                          textAlign: "center",
                          fontFamily: displayFontCss,
                          fontWeight: 900,
                          fontSize: 42,
                          letterSpacing: "-0.05em",
                          color: previewMode === "metric" ? "#FFFFFF" : draft.colors.accent,
                          textShadow: "0 8px 24px rgba(0,0,0,0.45)",
                          zIndex: 1,
                          animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                        }}
                      >
                        {previewMode === "metric" ? "MEN" : "WOMAN"}
                      </div>
                      {/* LAYER 3 (FOREGROUND SPEAKER OVERLAPPING GIANT LIME TEXT) */}
                      <div
                        style={{
                          position: "absolute",
                          bottom: 0,
                          left: previewMode === "metric" ? 12 : "50%",
                          transform: previewMode === "metric" ? undefined : "translateX(-50%)",
                          width: 98,
                          height: 245,
                          borderRadius: "48px 48px 0 0",
                          background:
                            previewMode === "metric"
                              ? "linear-gradient(180deg, #9a6c52 0%, #e5e5e0 44%)"
                              : "linear-gradient(180deg, #9a6c52 0%, #151518 46%)",
                          boxShadow: "0 -4px 20px rgba(0,0,0,0.4)",
                          zIndex: 2,
                          display: "flex",
                          alignItems: "flex-end",
                          justifyContent: "center",
                          paddingBottom: 16,
                        }}
                      >
                        <span style={{ fontSize: 7.5, color: previewMode === "metric" ? "#111827" : "rgba(255,255,255,0.6)", fontWeight: 700 }}>
                          SUBJECT LAYER
                        </span>
                      </div>
                      {/* LAYER 4 (IN FRONT OF SPEAKER): Crisp White Handwritten Script */}
                      <div
                        style={{
                          position: "absolute",
                          left: 10,
                          right: 10,
                          top: 120,
                          textAlign: "center",
                          fontFamily: serifFontCss,
                          fontStyle: "italic",
                          fontWeight: 700,
                          fontSize: 13.5,
                          color: "#FFFFFF",
                          textShadow: "0 2px 10px rgba(0,0,0,0.9)",
                          zIndex: 3,
                        }}
                      >
                        {previewMode === "metric"
                          ? "We're still not treated like"
                          : "Honestly, being a"}
                      </div>
                    </>
                  )}
                </>
              ) : draft.layoutArchitecture === "motion-canvas" ? (
                <>
                  {/* Mode 1: Tall 3-Column Vertical Board (Full-Screen Cutaway) */}
                  {previewMode === "split-flow" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 46,
                        left: 12,
                        right: 12,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <div
                        style={{
                          padding: "3px 9px",
                          borderRadius: 99,
                          backgroundColor: draft.colors.surface,
                          border: `1px solid ${draft.colors.surfaceBorder}`,
                          fontFamily: displayFontCss,
                          fontSize: 7.5,
                          fontWeight: 800,
                          letterSpacing: "0.08em",
                          color: draft.colors.textPrimary,
                        }}
                      >
                        PEMBAGIAN TUGAS
                      </div>
                      <div
                        style={{
                          width: "100%",
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr 1fr",
                          gap: 6,
                        }}
                      >
                        {[
                          { label: "AI BANTU", bg: draft.colors.accent, fg: draft.colors.accentText, delay: 0 },
                          { label: "KAMU PEGANG", bg: "#FFFFFF", fg: "#0F172A", delay: 90 },
                          { label: "ABAIKAN", bg: draft.colors.surface, fg: draft.colors.textMuted, delay: 180 },
                        ].map((col, idx) => (
                          <div
                            key={col.label}
                            style={{
                              height: 174,
                              borderRadius: Math.max(10, previewRadius),
                              backgroundColor: col.bg,
                              color: col.fg,
                              border: `1px solid ${idx === 1 ? "#fff" : draft.colors.surfaceBorder}`,
                              padding: "14px 6px",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: 8,
                              boxShadow: idx === 1 ? "0 10px 22px rgba(0,0,0,0.28)" : "none",
                              animation: `previewCardIn ${reg.durMs}ms ${reg.curve} ${col.delay}ms both`,
                            }}
                          >
                            <div
                              style={{
                                width: 22,
                                height: 22,
                                borderRadius: 7,
                                backgroundColor: idx === 1 ? draft.colors.accentSoft : "rgba(255,255,255,0.16)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Users size={11} color={idx === 1 ? draft.colors.accent : col.fg} />
                            </div>
                            <span
                              style={{
                                fontFamily: displayFontCss,
                                fontSize: 8,
                                fontWeight: 800,
                                textAlign: "center",
                                lineHeight: 1.2,
                              }}
                            >
                              {col.label}
                            </span>
                            <span style={{ marginTop: "auto", fontSize: 18, fontWeight: 800, opacity: 0.16 }}>
                              0{idx + 1}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mode 2: Full Talking-Head + Arched Floating Pill Cloud */}
                  {previewMode === "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 44,
                        left: 12,
                        right: 12,
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "center",
                        gap: 6,
                      }}
                    >
                      {["OWNER", "ADMIN", "CS", "PACKING", "IKLAN"].map((tag, idx) => (
                        <span
                          key={tag}
                          style={{
                            padding: "4px 9px",
                            borderRadius: 99,
                            backgroundColor: idx === 0 ? draft.colors.accent : "rgba(15, 23, 42, 0.86)",
                            color: "#FFFFFF",
                            border: `1px solid ${idx === 0 ? draft.colors.accent : "rgba(255,255,255,0.2)"}`,
                            fontFamily: displayFontCss,
                            fontSize: 8,
                            fontWeight: 800,
                            letterSpacing: "0.05em",
                            boxShadow: "0 4px 12px rgba(0,0,0,0.35)",
                            animation: `previewCardIn ${reg.durMs}ms ${reg.curve} ${idx * 65}ms both`,
                          }}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Mode 3: Ascending 1-2-3 Podium + Tilted Spotlight Document Card */}
                  {previewMode === "metric" && (
                    <>
                      <div
                        style={{
                          position: "absolute",
                          top: 46,
                          left: 12,
                          right: 12,
                          textAlign: "center",
                          fontFamily: displayFontCss,
                          fontSize: 12,
                          fontWeight: 800,
                          color: draft.colors.textPrimary,
                        }}
                      >
                        Hasil{" "}
                        <span
                          style={{
                            display: "inline-block",
                            fontFamily: serifFontCss,
                            fontStyle: "italic",
                            backgroundColor: draft.colors.accent,
                            color: draft.colors.accentText,
                            padding: "1px 8px 2px",
                            borderRadius: 5,
                            transform: "rotate(-2deg)",
                          }}
                        >
                          5,3 Juta
                        </span>
                      </div>
                      <div
                        style={{
                          position: "absolute",
                          top: 86,
                          left: 24,
                          right: 24,
                          padding: "12px 14px",
                          borderRadius: Math.max(10, previewRadius),
                          backgroundColor: "#FFFFFF",
                          color: "#0F172A",
                          boxShadow: "0 14px 32px rgba(0,0,0,0.32)",
                          transform: "rotate(-2.4deg)",
                          zIndex: 3,
                          animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                        }}
                      >
                        <div style={{ fontSize: 7, fontWeight: 800, color: "#64748B", letterSpacing: "0.06em" }}>
                          REKAP BULANAN
                        </div>
                        <div style={{ fontFamily: displayFontCss, fontSize: 22, fontWeight: 800, marginTop: 2 }}>
                          5,3 <span style={{ color: draft.colors.accent }}>Juta</span>
                        </div>
                        <div style={{ borderTop: "1.5px dashed rgba(15,23,42,0.16)", margin: "5px 0" }} />
                        <div style={{ fontSize: 8.5, color: "#475569", fontWeight: 600 }}>
                          Naik bertahap dari nol
                        </div>
                      </div>
                      {/* Ascending 3-Step Podium */}
                      <div
                        style={{
                          position: "absolute",
                          left: 14,
                          right: 14,
                          bottom: 0,
                          height: 220,
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr 1fr",
                          alignItems: "end",
                          gap: 5,
                          zIndex: 1,
                        }}
                      >
                        {[
                          { n: "1", h: 98, hi: false },
                          { n: "2", h: 142, hi: false },
                          { n: "3", h: 190, hi: true },
                        ].map((p) => (
                          <div
                            key={p.n}
                            style={{
                              height: p.h,
                              borderTopLeftRadius: 8,
                              borderTopRightRadius: 8,
                              backgroundColor: p.hi ? draft.colors.accentSoft : draft.colors.surface,
                              borderTop: `2.5px solid ${p.hi ? draft.colors.accent : draft.colors.surfaceBorder}`,
                              textAlign: "center",
                              paddingTop: 8,
                              fontFamily: displayFontCss,
                              fontSize: 18,
                              fontWeight: 800,
                              color: p.hi ? draft.colors.accent : draft.colors.textMuted,
                              opacity: p.hi ? 0.8 : 0.45,
                            }}
                          >
                            {p.n}
                          </div>
                        ))}
                      </div>
                    </>
                  )}

                  {/* Mode 4: Full-Screen 9:16 Chat / Messenger App UI */}
                  {previewMode === "compare" && (
                    <div
                      style={{
                        position: "absolute",
                        top: 44,
                        left: 12,
                        right: 12,
                        borderRadius: Math.max(10, previewRadius),
                        overflow: "hidden",
                        backgroundColor: draft.colors.surface,
                        border: `1px solid ${draft.colors.surfaceBorder}`,
                        boxShadow: "0 12px 28px rgba(0,0,0,0.22)",
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div
                        style={{
                          backgroundColor: draft.colors.accent,
                          color: draft.colors.accentText,
                          padding: "7px 10px",
                          fontSize: 8.5,
                          fontWeight: 800,
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>Pelanggan • online</span>
                        <span>●</span>
                      </div>
                      <div
                        style={{
                          padding: "10px 8px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          backgroundColor: draft.colors.canvasBg,
                        }}
                      >
                        <div
                          style={{
                            alignSelf: "flex-start",
                            padding: "5px 8px",
                            borderRadius: 9,
                            backgroundColor: draft.colors.surface,
                            color: draft.colors.textPrimary,
                            fontSize: 8.5,
                            fontWeight: 700,
                            border: `1px solid ${draft.colors.surfaceBorder}`,
                          }}
                        >
                          Berapa kak? 10.01
                        </div>
                        <div
                          style={{
                            alignSelf: "flex-end",
                            padding: "5px 8px",
                            borderRadius: 9,
                            backgroundColor: draft.colors.accent,
                            color: draft.colors.accentText,
                            fontSize: 8.5,
                            fontWeight: 700,
                          }}
                        >
                          Paket hemat 35rb! 10.02
                        </div>
                        <div
                          style={{
                            alignSelf: "center",
                            marginTop: 4,
                            padding: "2px 8px",
                            borderRadius: 99,
                            border: `1px solid ${draft.colors.accent}`,
                            color: draft.colors.accent,
                            fontSize: 7,
                            fontWeight: 800,
                          }}
                        >
                          BALASAN CEPAT AI
                        </div>
                      </div>
                      <div
                        style={{
                          padding: "6px 8px",
                          backgroundColor: draft.colors.surface,
                          display: "flex",
                          gap: 6,
                          alignItems: "center",
                        }}
                      >
                        <div
                          style={{
                            flex: 1,
                            height: 15,
                            borderRadius: 99,
                            backgroundColor: draft.colors.canvasBg,
                          }}
                        />
                        <div
                          style={{
                            width: 15,
                            height: 15,
                            borderRadius: 99,
                            backgroundColor: draft.colors.accent,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Circular Speaker Avatar PiP (only on full-screen cutaways) */}
                  {previewMode !== "full-card" && (
                    <div
                      style={{
                        position: "absolute",
                        left: 14,
                        bottom: 92,
                        width: 36,
                        height: 36,
                        borderRadius: 999,
                        background:
                          "radial-gradient(circle at 50% 35%, #554e47 0%, #23252c 80%)",
                        border: `2px solid ${draft.colors.accent}`,
                        boxShadow: "0 6px 14px rgba(0,0,0,0.35)",
                        zIndex: 6,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: 7,
                        fontWeight: 800,
                        color: "rgba(255,255,255,0.65)",
                      }}
                    >
                      CAM
                    </div>
                  )}

                  {/* 2-TIER HIERARCHICAL CAPTION (Signature Motion-Canvas Caption) */}
                  <div
                    style={{
                      position: "absolute",
                      left: 14,
                      right: 14,
                      bottom: 24,
                      zIndex: 6,
                      textAlign: "center",
                      animation: `previewCaptionIn 300ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 9.5,
                        fontWeight: 700,
                        color:
                          previewMode === "full-card"
                            ? "rgba(255,255,255,0.8)"
                            : draft.colors.textMuted,
                        marginBottom: 2,
                      }}
                    >
                      Sekarang kamu bisa mulai
                    </div>
                    <div style={{ lineHeight: 1.12 }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          fontFamily: serifFontCss,
                          fontStyle: "italic",
                          fontWeight: 700,
                          fontSize: Math.round(19.5 * draft.typography.captionScale),
                          color:
                            previewMode === "full-card"
                              ? draft.colors.captionText
                              : draft.colors.textPrimary,
                        }}
                      >
                        {draft.typography.captionTreatment === "editorial-caret" && (
                          <span
                            style={{
                              display: "inline-block",
                              width: 2.5,
                              height: 17,
                              borderRadius: 2,
                              marginRight: 4,
                              backgroundColor:
                                previewMode === "full-card"
                                  ? draft.colors.captionHighlight
                                  : draft.colors.accent,
                            }}
                          />
                        )}
                        sistem{" "}
                      </span>
                      <span
                        style={{
                          display: "inline-block",
                          fontFamily: displayFontCss,
                          fontWeight: 900,
                          fontSize: Math.round(18 * draft.typography.captionScale),
                          ...(draft.typography.captionTreatment === "ribbon-box"
                            ? {
                                backgroundColor: draft.colors.accent,
                                color: draft.colors.accentText,
                                padding: "1px 7px 2px",
                                borderRadius: 5,
                                transform: "rotate(-1.5deg)",
                                marginLeft: 3,
                              }
                            : {
                                color:
                                  previewMode === "full-card"
                                    ? draft.colors.captionHighlight
                                    : draft.colors.accent,
                              }),
                        }}
                      >
                        otomatis.
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
              {/* UPPER GRAPHICS STAGE (Classic Editorial Split-Screen) */}
              <div
                style={{
                  position: "absolute",
                  top: 38,
                  left: 14,
                  right: 14,
                  height: 168,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {previewMode === "split-flow" && (
                  <div
                    style={{
                      width: "100%",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        textAlign: "center",
                        fontFamily: displayFontCss,
                        fontSize: 8.5,
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        color: draft.colors.textMuted,
                        marginBottom: 2,
                      }}
                    >
                      ALUR SISTEM
                    </div>
                    {[
                      { label: "Jutaan Tamu", Icon: Users, active: false },
                      { label: "Berdagang", Icon: Store, active: false },
                      { label: "Rezeki Halal", Icon: Wallet, active: true },
                    ].map((st, idx) => (
                      <div
                        key={st.label}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 10px",
                          borderRadius: previewRadius,
                          backgroundColor: st.active
                            ? draft.colors.accent
                            : draft.colors.surface,
                          border: `1px solid ${st.active ? draft.colors.accent : draft.colors.surfaceBorder}`,
                          boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                          animation: `previewStepIn ${reg.durMs}ms ${reg.curve} ${idx * 110}ms both`,
                        }}
                      >
                        <span
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: Math.max(3, previewRadius - 3),
                            backgroundColor: st.active
                              ? "rgba(255,255,255,0.2)"
                              : draft.colors.accentSoft,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <st.Icon
                            size={10}
                            color={
                              st.active
                                ? draft.colors.accentText
                                : draft.colors.accent
                            }
                          />
                        </span>
                        <span
                          style={{
                            fontFamily: displayFontCss,
                            fontSize: 10.5,
                            fontWeight: 800,
                            color: st.active
                              ? draft.colors.accentText
                              : draft.colors.textPrimary,
                          }}
                        >
                          {st.label}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {previewMode === "full-card" && (
                  <div
                    style={{
                      position: "relative",
                      width: "100%",
                      padding: "12px 12px",
                      borderRadius: previewRadius,
                      backgroundColor: draft.colors.surface,
                      border: `1px solid ${draft.colors.surfaceBorder}`,
                      boxShadow: "0 12px 26px rgba(0,0,0,0.28)",
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      overflow: "hidden",
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: Math.max(4, previewRadius - 2),
                        backgroundColor: draft.colors.accentSoft,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Compass size={16} color={draft.colors.accent} />
                    </div>
                    <div>
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 8,
                          fontWeight: 800,
                          letterSpacing: "0.08em",
                          color: draft.colors.accent,
                        }}
                      >
                        PRINSIP CERDAS
                      </div>
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 13,
                          fontWeight: 800,
                          color: draft.colors.textPrimary,
                          lineHeight: 1.15,
                        }}
                      >
                        Lebih dari Dunia
                      </div>
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 9,
                          color: draft.colors.textMuted,
                        }}
                      >
                        Fokus pada nilai yang abadi
                      </div>
                    </div>
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        bottom: 0,
                        height: 2.5,
                        backgroundColor: draft.colors.accent,
                        animation: `previewBarGrow 2400ms linear both`,
                      }}
                    />
                  </div>
                )}

                {previewMode === "metric" && (
                  <div
                    style={{
                      width: "92%",
                      padding: "14px 16px",
                      borderRadius: previewRadius,
                      backgroundColor: draft.colors.surface,
                      border: `1px solid ${draft.colors.surfaceBorder}`,
                      boxShadow: "0 10px 24px rgba(0,0,0,0.12)",
                      textAlign: "center",
                      animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 8,
                        fontWeight: 800,
                        letterSpacing: "0.09em",
                        color: draft.colors.textMuted,
                      }}
                    >
                      MOMEN 5 RAJAB
                    </div>
                    <div
                      style={{
                        fontFamily: displayFontCss,
                        fontSize: 30,
                        fontWeight: 800,
                        letterSpacing: "-0.04em",
                        color: draft.colors.accent,
                        lineHeight: 1.05,
                        marginTop: 2,
                      }}
                    >
                      5,3 Juta
                    </div>
                    <div
                      style={{
                        height: 3,
                        width: "65%",
                        margin: "5px auto",
                        borderRadius: 99,
                        backgroundColor: draft.colors.accentSoft,
                        overflow: "hidden",
                      }}
                    >
                      <div
                        style={{
                          height: "100%",
                          backgroundColor: draft.colors.accent,
                          animation: `previewBarGrow ${reg.durMs + 300}ms ${reg.curve} both`,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        fontFamily: serifFontCss,
                        fontStyle: "italic",
                        fontSize: 13,
                        color: draft.colors.textPrimary,
                      }}
                    >
                      orang hadir bersama
                    </div>
                  </div>
                )}

                {previewMode === "compare" && (
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 7,
                      width: "100%",
                    }}
                  >
                    <div
                      style={{
                        padding: "10px 9px",
                        borderRadius: previewRadius,
                        backgroundColor: draft.colors.surface,
                        border: `1px solid ${draft.colors.surfaceBorder}`,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} both`,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 7.5,
                          fontWeight: 800,
                          color: draft.colors.textMuted,
                        }}
                      >
                        NORMAL
                      </div>
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 11.5,
                          fontWeight: 800,
                          color: draft.colors.textPrimary,
                          marginTop: 3,
                        }}
                      >
                        Peluang biasa
                      </div>
                    </div>
                    <div
                      style={{
                        padding: "10px 9px",
                        borderRadius: previewRadius,
                        backgroundColor: draft.colors.accent,
                        animation: `previewCardIn ${reg.durMs}ms ${reg.curve} 160ms both`,
                      }}
                    >
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 7.5,
                          fontWeight: 800,
                          color: draft.colors.accentText,
                          opacity: 0.85,
                        }}
                      >
                        LUAR BIASA
                      </div>
                      <div
                        style={{
                          fontFamily: displayFontCss,
                          fontSize: 11.5,
                          fontWeight: 800,
                          color: draft.colors.accentText,
                          marginTop: 3,
                        }}
                      >
                        Nilai abadi
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* MIDDLE 16:9 VIDEO CARD (in Split Modes) */}
              {previewMode !== "full-card" && (
                <div
                  style={{
                    position: "absolute",
                    left: 14,
                    right: 14,
                    top: 220,
                    height: 132,
                    borderRadius: previewRadius,
                    background:
                      "radial-gradient(circle at 50% 40%, #3a3734 0%, #1c1d22 70%, #111216 100%)",
                    border: `1px solid ${draft.colors.surfaceBorder}`,
                    boxShadow: draft.frameStyle.talkingHeadShadow
                      ? "0 10px 24px rgba(0,0,0,0.18)"
                      : "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "rgba(255,255,255,0.28)",
                    fontSize: 9.5,
                    fontWeight: 600,
                    letterSpacing: "0.06em",
                  }}
                >
                  TALKING HEAD 16:9
                </div>
              )}

              {/* LIVE MIXED-TYPOGRAPHY SUBTITLE */}
              <div
                style={{
                  position: "absolute",
                  left: 18,
                  right: 18,
                  ...(previewMode === "full-card"
                    ? { bottom: 92 }
                    : { top: 364 }),
                  textAlign: "center",
                  lineHeight: 1.16,
                  animation: `previewCaptionIn 300ms ${reg.curve} both`,
                }}
              >
                <span
                  style={{
                    fontFamily: displayFontCss,
                    fontWeight: 800,
                    fontSize: Math.round(16 * draft.typography.captionScale),
                    color:
                      previewMode === "full-card"
                        ? draft.colors.captionText
                        : draft.colors.textPrimary,
                    WebkitTextStroke:
                      previewMode === "full-card"
                        ? "2.2px rgba(10,12,16,0.92)"
                        : "0px transparent",
                    paintOrder: "stroke fill",
                  }}
                >
                  Hasil{" "}
                </span>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    fontFamily: serifFontCss,
                    fontStyle: "italic",
                    fontWeight: 700,
                    fontSize: Math.round(18.5 * draft.typography.captionScale),
                    color:
                      previewMode === "full-card"
                        ? draft.colors.captionText
                        : draft.colors.textPrimary,
                    WebkitTextStroke:
                      previewMode === "full-card"
                        ? "2.2px rgba(10,12,16,0.92)"
                        : "0px transparent",
                    paintOrder: "stroke fill",
                  }}
                >
                  {draft.typography.captionTreatment === "editorial-caret" && (
                    <span
                      style={{
                        display: "inline-block",
                        width: 2.5,
                        height: 16,
                        borderRadius: 2,
                        marginRight: 4,
                        backgroundColor:
                          previewMode === "full-card"
                            ? draft.colors.captionHighlight
                            : draft.colors.accent,
                      }}
                    />
                  )}
                  editorial{" "}
                </span>
                <span
                  style={{
                    display: "inline-block",
                    fontFamily: displayFontCss,
                    fontWeight: 900,
                    fontSize: Math.round(17 * draft.typography.captionScale),
                    ...(draft.typography.captionTreatment === "ribbon-box"
                      ? {
                          backgroundColor: draft.colors.accent,
                          color: draft.colors.accentText,
                          padding: "1px 6px 2px",
                          borderRadius: 5,
                          transform: "rotate(-1.5deg)",
                          marginLeft: 3,
                        }
                      : {
                          color:
                            previewMode === "full-card"
                              ? draft.colors.captionHighlight
                              : draft.colors.accent,
                          WebkitTextStroke:
                            previewMode === "full-card"
                              ? "2.2px rgba(10,12,16,0.92)"
                              : "0px transparent",
                          paintOrder: "stroke fill",
                        }),
                  }}
                >
                  bersih.
                </span>
              </div>
                </>
              )}
            </div>

            {/* Interactive Preview Mode Switcher */}
            <div className="preview-pill-row">
              {(draft.layoutArchitecture === "motion-canvas"
                ? ([
                    ["split-flow", "3-Col Board"],
                    ["full-card", "Hook Pills"],
                    ["metric", "Podium Card"],
                    ["compare", "Chat App UI"],
                  ] as const)
                : draft.layoutArchitecture === "dome-infographic"
                  ? ([
                      ["split-flow", "Hub Sistem"],
                      ["full-card", "Hook Halo"],
                      ["metric", "Phone UI"],
                      ["compare", "Compare"],
                    ] as const)
                  : draft.layoutArchitecture === "data-cards"
                    ? ([
                        ["split-flow", "Bar Matrix"],
                        ["full-card", "3 Icon Hook"],
                        ["metric", "Visual Math"],
                        ["compare", "Toggle ✓"],
                      ] as const)
                    : draft.layoutArchitecture === "lime-kinetic"
                      ? ([
                          ["split-flow", "NLE Timeline"],
                          ["full-card", "Lime Pill"],
                          ["metric", "5★ Rating"],
                          ["compare", "Draft vs AI"],
                        ] as const)
                      : draft.layoutArchitecture === "saas-studio"
                        ? ([
                            ["split-flow", "SaaS Grid"],
                            ["full-card", "SaaS Hero"],
                            ["metric", "KPI Card"],
                            ["compare", "Alert vs ✓"],
                          ] as const)
                        : draft.layoutArchitecture === "apple-keynote"
                          ? ([
                              ["split-flow", "Checklist"],
                              ["full-card", "Keynote Hook"],
                              ["metric", "3 Opsi A/B/C"],
                              ["compare", "Do / Don't"],
                            ] as const)
                          : draft.layoutArchitecture === "amber-noir"
                            ? ([
                                ["split-flow", "Light-Leak"],
                                ["full-card", "Blueprint"],
                                ["metric", "Side Profile"],
                                ["compare", "White Flash"],
                              ] as const)
                            : draft.layoutArchitecture === "quiet-luxury"
                              ? ([
                                  ["split-flow", "Anchor Box"],
                                  ["full-card", "Sketchy Oval"],
                                  ["metric", "Wall Cutaway"],
                                  ["compare", "3 Diamonds"],
                                ] as const)
                              : draft.layoutArchitecture === "kinetic-lime"
                                ? ([
                                    ["split-flow", "Text Behind"],
                                    ["full-card", "3D Globe"],
                                    ["metric", "Lime Blob"],
                                    ["compare", "Script × Lime"],
                                  ] as const)
                                : draft.layoutArchitecture === "royal-cobalt"
                                  ? ([
                                      ["split-flow", "Royal Box"],
                                      ["full-card", "Sketchy Oval"],
                                      ["metric", "Cream Card"],
                                      ["compare", "3 Diamonds"],
                                    ] as const)
                                  : ([
                                      ["split-flow", "Split Flow"],
                                      ["full-card", "Full + Card"],
                                      ["metric", "Metric"],
                                      ["compare", "Compare"],
                                    ] as const)
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={`preview-pill ${previewMode === id ? "active" : ""}`}
                  onClick={() => setPreviewMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              style={{
                fontSize: 10.5,
                color: "var(--muted)",
                textAlign: "center",
                fontFamily: "var(--font-mono)",
              }}
            >
              {draft.layoutArchitecture ?? "editorial-split"} • {reg.label} •{" "}
              {draft.surfaceStyle}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
