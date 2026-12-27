import React from "react";
import { RotateCcw } from "lucide-react";
import { useI18n } from "../i18n";
import type { ExportOptions } from "../types";

const FORMAT_TILES: Array<{ id: ExportOptions["format"]; label: string }> = [
  { id: "avi", label: "AVI" },
  { id: "flv", label: "FLV" },
  { id: "mkv", label: "MKV" },
  { id: "mov", label: "MOV" },
  { id: "mp4", label: "MP4" },
  { id: "webm", label: "WEBM" },
  { id: "wmv", label: "WMV" },
];

const CODEC_OPTIONS: Array<{ id: ExportOptions["codec"]; label: string }> = [
  { id: "libx264", label: "H.264 (x264)" },
  { id: "h264_nvenc", label: "H.264 (NVIDIA NVENC GPU)" },
  { id: "libx265", label: "H.265 / HEVC (x265)" },
  { id: "libvpx-vp9", label: "VP9 (WebM)" },
  { id: "prores_ks", label: "Apple ProRes 422 (MOV)" },
  { id: "mpeg4", label: "MPEG-4 (AVI)" },
  { id: "wmv2", label: "WMV2 (Windows Media)" },
];

const CRF_PRESETS: Array<{ label: string; crf: number }> = [
  { label: "Lossless", crf: 0 },
  { label: "High quality", crf: 15 },
  { label: "Normal quality", crf: 23 },
  { label: "Low quality", crf: 31 },
  { label: "Worst quality", crf: 42 },
];

export const ExportSettingsPanel: React.FC<{
  value: ExportOptions;
  onChange: (next: ExportOptions) => void;
  compact?: boolean;
}> = ({ value, onChange, compact }) => {
  const { bi } = useI18n();
  const selectFormat = (format: ExportOptions["format"]) => {
    // Auto-select compatible codec when switching to specialized containers
    let codec = value.codec;
    if (format === "webm") codec = "libvpx-vp9";
    else if (format === "wmv") codec = "wmv2";
    else if (format === "flv" && codec !== "libx264" && codec !== "h264_nvenc") {
      codec = "libx264";
    } else if (
      (format === "mp4" || format === "avi") &&
      (codec === "libvpx-vp9" || codec === "wmv2" || codec === "prores_ks")
    ) {
      codec = "libx264";
    } else if (format === "mov" && (codec === "libvpx-vp9" || codec === "wmv2")) {
      codec = "libx264";
    }
    onChange({ ...value, format, codec });
  };

  const selectCodec = (codec: ExportOptions["codec"]) => {
    let format = value.format;
    if (codec === "libvpx-vp9") format = "webm";
    else if (codec === "wmv2") format = "wmv";
    else if (codec === "prores_ks" && format !== "mov" && format !== "mkv") {
      format = "mov";
    }
    onChange({ ...value, codec, format });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 12 : 16 }}>
      {/* Output Container Format Tile Grid */}
      <div>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: "var(--muted)",
            marginBottom: 8,
          }}
        >
          {bi("Format Output Video", "Video Output Format")}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
            gap: 8,
          }}
        >
          {FORMAT_TILES.map((tile) => {
            const active = value.format === tile.id;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={() => selectFormat(tile.id)}
                style={{
                  padding: compact ? "8px 6px" : "10px 8px",
                  borderRadius: 8,
                  border: `1.5px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                  background: active ? "var(--accent)" : "var(--panel)",
                  color: active ? "#ffffff" : "var(--text)",
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  cursor: "pointer",
                  transition: "background 0.14s ease, border-color 0.14s ease",
                }}
              >
                {tile.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Video Codec + Constant Quality (CRF) */}
      <div className="grid-even">
        <div className="field" style={{ marginBottom: 0 }}>
          <label>Video Codec</label>
          <select
            className="select"
            value={value.codec}
            onChange={(e) =>
              selectCodec(e.target.value as ExportOptions["codec"])
            }
          >
            {CODEC_OPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <div style={{ fontSize: 11.5, color: "var(--muted)", lineHeight: 1.4 }}>
            Codec video untuk encoding. ProRes cocok untuk editing lanjutan;
            H.264/HEVC terbaik untuk upload sosmed.
          </div>
        </div>

        <div className="field" style={{ marginBottom: 0 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <label style={{ margin: 0 }}>Constant Quality (CRF)</label>
            <button
              type="button"
              onClick={() => onChange({ ...value, crf: 18 })}
              style={{
                border: "none",
                background: "transparent",
                color: "var(--muted)",
                fontSize: 11.5,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
              title="Reset CRF ke default (18)"
            >
              <RotateCcw size={11} /> Reset
            </button>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <input
              type="range"
              min={0}
              max={51}
              value={value.crf}
              onChange={(e) =>
                onChange({ ...value, crf: Number(e.target.value) })
              }
              style={{ flex: 1, accentColor: "var(--accent)" }}
            />
            <input
              type="number"
              min={0}
              max={51}
              className="input"
              style={{
                width: 64,
                padding: "6px 8px",
                textAlign: "center",
                fontFamily: "var(--font-mono)",
                fontWeight: 700,
              }}
              value={value.crf}
              onChange={(e) => {
                const n = Math.max(
                  0,
                  Math.min(51, Math.round(Number(e.target.value) || 0))
                );
                onChange({ ...value, crf: n });
              }}
            />
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 4 }}>
            {CRF_PRESETS.map((p) => {
              const active = value.crf === p.crf;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => onChange({ ...value, crf: p.crf })}
                  style={{
                    padding: "4px 8px",
                    borderRadius: 6,
                    border: `1px solid ${active ? "var(--accent)" : "var(--border-strong)"}`,
                    background: active ? "var(--accent-soft)" : "var(--panel)",
                    color: active ? "var(--accent-ink)" : "var(--muted)",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.4, marginTop: 2 }}>
            {bi(
              "Skala CRF 0–51: 0 lossless, 13–18 sangat tajam (rekomendasi), 23 standar, 51 terendah.",
              "CRF scale 0–51: 0 lossless, 13–18 sharp quality (recommended), 23 standard, 51 lowest."
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
