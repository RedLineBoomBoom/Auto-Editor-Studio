import React from "react";
import { Play, Plus, Save, Trash2 } from "lucide-react";
import type { TimelineEDL } from "../types";

type CaptionChunk = TimelineEDL["captions"][number];
type WordStyle = "normal" | "serif" | "accent";

const NEXT_STYLE: Record<WordStyle, WordStyle> = {
  normal: "serif",
  serif: "accent",
  accent: "normal",
};

const STYLE_BADGE: Record<
  WordStyle,
  { label: string; bg: string; color: string; border: string }
> = {
  normal: {
    label: "Sans",
    bg: "rgba(255,255,255,0.06)",
    color: "#c9cdd6",
    border: "rgba(255,255,255,0.14)",
  },
  serif: {
    label: "Italic",
    bg: "rgba(167, 139, 250, 0.14)",
    color: "#d4c4ff",
    border: "rgba(167, 139, 250, 0.35)",
  },
  accent: {
    label: "Accent",
    bg: "rgba(217, 107, 56, 0.2)",
    color: "#ffb895",
    border: "rgba(217, 107, 56, 0.45)",
  },
};

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${s}`;
}

export const SubtitleEditor: React.FC<{
  captions: CaptionChunk[];
  currentTimeSec: number;
  dirty: boolean;
  saving: boolean;
  onChange: (next: CaptionChunk[]) => void;
  onSeek: (sec: number) => void;
  onSave: () => void;
}> = ({
  captions,
  currentTimeSec,
  dirty,
  saving,
  onChange,
  onSeek,
  onSave,
}) => {
  const updateWordText = (chunkIdx: number, wordIdx: number, text: string) => {
    const next = captions.map((c, ci) =>
      ci !== chunkIdx
        ? c
        : {
            ...c,
            words: c.words.map((w, wi) =>
              wi !== wordIdx ? w : { ...w, text }
            ),
          }
    );
    onChange(next);
  };

  const cycleWordStyle = (chunkIdx: number, wordIdx: number) => {
    const next = captions.map((c, ci) =>
      ci !== chunkIdx
        ? c
        : {
            ...c,
            words: c.words.map((w, wi) =>
              wi !== wordIdx
                ? w
                : { ...w, style: NEXT_STYLE[w.style as WordStyle] ?? "normal" }
            ),
          }
    );
    onChange(next);
  };

  const addWordToChunk = (chunkIdx: number) => {
    const target = captions[chunkIdx];
    if (!target) return;
    const lastW = target.words[target.words.length - 1];
    const startSec = lastW ? lastW.endSec : target.startSec;
    const endSec = Math.max(startSec + 0.25, target.endSec);
    const next = captions.map((c, ci) =>
      ci !== chunkIdx
        ? c
        : {
            ...c,
            endSec,
            words: [
              ...c.words,
              { text: "kata", startSec, endSec, style: "normal" as const },
            ],
          }
    );
    onChange(next);
  };

  const removeWord = (chunkIdx: number, wordIdx: number) => {
    const target = captions[chunkIdx];
    if (!target) return;
    if (target.words.length <= 1) {
      onChange(captions.filter((_, ci) => ci !== chunkIdx));
      return;
    }
    const next = captions.map((c, ci) =>
      ci !== chunkIdx
        ? c
        : { ...c, words: c.words.filter((_, wi) => wi !== wordIdx) }
    );
    onChange(next);
  };

  const removeChunk = (chunkIdx: number) => {
    onChange(captions.filter((_, ci) => ci !== chunkIdx));
  };

  return (
    <div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
          Klik timecode untuk lompat ke detik video • Edit kata langsung untuk
          melihat <strong>Live Preview</strong> • Klik badge{" "}
          <code>Sans / Italic / Accent</code> untuk ganti gaya kata.
        </div>
        <button
          className="btn btn-primary btn-sm"
          disabled={!dirty || saving}
          onClick={onSave}
        >
          <Save size={14} />
          {saving
            ? "Menyimpan..."
            : dirty
              ? "Simpan Perubahan Subtitle"
              : "Tersimpan"}
        </button>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxHeight: 440,
          overflowY: "auto",
          paddingRight: 4,
        }}
      >
        {captions.map((chunk, ci) => {
          const isActive =
            currentTimeSec >= chunk.startSec && currentTimeSec <= chunk.endSec;

          return (
            <div
              key={chunk.id}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: isActive ? "rgba(217, 107, 56, 0.1)" : "#12141a",
                border: `1px solid ${isActive ? "rgba(217, 107, 56, 0.55)" : "var(--border)"}`,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                }}
              >
                <button
                  type="button"
                  onClick={() => onSeek(chunk.startSec + 0.05)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "3px 8px",
                    borderRadius: 6,
                    border: "1px solid var(--border-strong)",
                    background: isActive ? "var(--accent)" : "#1b1e26",
                    color: isActive ? "#fff" : "#d5d8e0",
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    cursor: "pointer",
                  }}
                  title="Lompat ke waktu ini di Live Preview"
                >
                  <Play size={10} />
                  {fmtTime(chunk.startSec)} – {fmtTime(chunk.endSec)}
                </button>

                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ padding: "3px 7px", fontSize: 11 }}
                    onClick={() => addWordToChunk(ci)}
                    title="Tambah kata di akhir baris ini"
                  >
                    <Plus size={11} /> Kata
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ padding: "3px 7px", fontSize: 11 }}
                    onClick={() => removeChunk(ci)}
                    title="Hapus baris subtitle ini"
                  >
                    <Trash2 size={11} />
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 7,
                  alignItems: "center",
                }}
              >
                {chunk.words.map((word, wi) => {
                  const st =
                    STYLE_BADGE[(word.style as WordStyle) ?? "normal"] ??
                    STYLE_BADGE.normal;
                  return (
                    <div
                      key={`${chunk.id}-w-${wi}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "3px 5px",
                        borderRadius: 8,
                        background: "#0d0f13",
                        border: "1px solid var(--border-strong)",
                      }}
                    >
                      <input
                        value={word.text}
                        onFocus={() => onSeek(word.startSec + 0.04)}
                        onChange={(e) => updateWordText(ci, wi, e.target.value)}
                        style={{
                          width: `${Math.max(4, word.text.length + 1.5)}ch`,
                          maxWidth: 180,
                          background: "transparent",
                          border: "none",
                          outline: "none",
                          color: "var(--text)",
                          fontSize: 13,
                          fontWeight: word.style === "accent" ? 800 : 600,
                          fontStyle:
                            word.style === "serif" ? "italic" : "normal",
                          padding: "2px 4px",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          cycleWordStyle(ci, wi);
                          onSeek(word.startSec + 0.04);
                        }}
                        style={{
                          padding: "2px 6px",
                          borderRadius: 5,
                          border: `1px solid ${st.border}`,
                          background: st.bg,
                          color: st.color,
                          fontSize: 10,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                        title="Klik untuk ganti gaya: Sans -> Italic -> Accent"
                      >
                        {st.label}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeWord(ci, wi)}
                        style={{
                          border: "none",
                          background: "transparent",
                          color: "var(--muted)",
                          fontSize: 12,
                          cursor: "pointer",
                          padding: "0 3px",
                          lineHeight: 1,
                        }}
                        title="Hapus kata"
                      >
                        ×
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
