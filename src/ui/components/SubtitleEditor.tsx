import React, { useState } from "react";
import { GripVertical, Play, Plus, Save, Trash2 } from "lucide-react";
import { useI18n } from "../i18n";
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
    bg: "var(--neutral-badge-bg)",
    color: "var(--text)",
    border: "var(--border-strong)",
  },
  serif: {
    label: "Italic",
    bg: "rgba(139, 92, 246, 0.14)",
    color: "#8b5cf6",
    border: "rgba(139, 92, 246, 0.38)",
  },
  accent: {
    label: "Accent",
    bg: "var(--accent-soft)",
    color: "var(--accent-ink)",
    border: "rgba(217, 107, 56, 0.45)",
  },
};

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${s}`;
}

/**
 * Evenly and monotonically redistribute word timings across [startSec, endSec]
 * after reordering or moving words between subtitle rows.
 */
function redistributeWordTimes(
  words: CaptionChunk["words"],
  startSec: number,
  endSec: number
): CaptionChunk["words"] {
  if (words.length === 0) return [];
  const total = Math.max(0.2, endSec - startSec);
  const weights = words.map((w) => Math.max(2, w.text.trim().length));
  const sumW = weights.reduce((a, b) => a + b, 0);
  let cursor = startSec;
  return words.map((w, idx) => {
    const share = (weights[idx] / sumW) * total;
    const s = Number(cursor.toFixed(3));
    const e =
      idx === words.length - 1
        ? Number(endSec.toFixed(3))
        : Number((cursor + share).toFixed(3));
    cursor += share;
    return { ...w, startSec: s, endSec: Math.max(s + 0.04, e) };
  });
}

type DragPayload =
  | { kind: "word"; chunkIdx: number; wordIdx: number }
  | { kind: "row"; chunkIdx: number };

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
  const { bi, t } = useI18n();
  const [dragItem, setDragItem] = useState<DragPayload | null>(null);
  const [dropWordTarget, setDropWordTarget] = useState<{
    chunkIdx: number;
    wordIdx: number;
  } | null>(null);
  const [dropRowTarget, setDropRowTarget] = useState<number | null>(null);

  const clearDrag = () => {
    setDragItem(null);
    setDropWordTarget(null);
    setDropRowTarget(null);
  };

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
    const nextWords = redistributeWordTimes(
      [
        ...target.words,
        {
          text: "kata",
          startSec: target.endSec,
          endSec: target.endSec + 0.25,
          style: "normal" as const,
        },
      ],
      target.startSec,
      target.endSec
    );
    const next = captions.map((c, ci) =>
      ci !== chunkIdx ? c : { ...c, words: nextWords }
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
    const remaining = redistributeWordTimes(
      target.words.filter((_, wi) => wi !== wordIdx),
      target.startSec,
      target.endSec
    );
    const next = captions.map((c, ci) =>
      ci !== chunkIdx ? c : { ...c, words: remaining }
    );
    onChange(next);
  };

  const removeChunk = (chunkIdx: number) => {
    onChange(captions.filter((_, ci) => ci !== chunkIdx));
  };

  const handleDropWord = (targetChunkIdx: number, targetWordIdx: number) => {
    if (!dragItem || dragItem.kind !== "word") return;
    const { chunkIdx: srcChunkIdx, wordIdx: srcWordIdx } = dragItem;
    if (srcChunkIdx === targetChunkIdx && srcWordIdx === targetWordIdx) {
      clearDrag();
      return;
    }

    const cloned = captions.map((c) => ({
      ...c,
      words: c.words.map((w) => ({ ...w })),
    }));
    const srcChunk = cloned[srcChunkIdx];
    const dstChunk = cloned[targetChunkIdx];
    if (!srcChunk || !dstChunk) {
      clearDrag();
      return;
    }

    const [moved] = srcChunk.words.splice(srcWordIdx, 1);
    if (!moved) {
      clearDrag();
      return;
    }

    const insertAt = Math.max(
      0,
      Math.min(
        dstChunk.words.length,
        srcChunkIdx === targetChunkIdx && srcWordIdx < targetWordIdx
          ? targetWordIdx
          : targetWordIdx
      )
    );
    dstChunk.words.splice(insertAt, 0, moved);

    // Redistribute monotonic timings cleanly on both modified rows
    dstChunk.words = redistributeWordTimes(
      dstChunk.words,
      dstChunk.startSec,
      dstChunk.endSec
    );
    if (srcChunkIdx !== targetChunkIdx && srcChunk.words.length > 0) {
      srcChunk.words = redistributeWordTimes(
        srcChunk.words,
        srcChunk.startSec,
        srcChunk.endSec
      );
    }

    const cleaned = cloned.filter((c) => c.words.length > 0);
    onChange(cleaned);
    onSeek(dstChunk.startSec + 0.05);
    clearDrag();
  };

  const handleDropRow = (targetChunkIdx: number) => {
    if (!dragItem) return;

    // If user drags a word onto a row container, append it to the end of that row
    if (dragItem.kind === "word") {
      const dst = captions[targetChunkIdx];
      if (!dst) {
        clearDrag();
        return;
      }
      handleDropWord(targetChunkIdx, dst.words.length);
      return;
    }

    const srcIdx = dragItem.chunkIdx;
    if (srcIdx === targetChunkIdx) {
      clearDrag();
      return;
    }

    // Reorder the rows' text & styles while keeping each row's chronological [startSec, endSec]
    // slot intact so timeline playback remains strictly monotonic!
    const slots = captions.map((c) => ({
      id: c.id,
      startSec: c.startSec,
      endSec: c.endSec,
    }));
    const wordGroups = captions.map((c) => c.words.map((w) => ({ ...w })));
    const [movedGroup] = wordGroups.splice(srcIdx, 1);
    wordGroups.splice(targetChunkIdx, 0, movedGroup);

    const next: CaptionChunk[] = slots.map((slot, i) => ({
      id: slot.id,
      startSec: slot.startSec,
      endSec: slot.endSec,
      words: redistributeWordTimes(wordGroups[i], slot.startSec, slot.endSec),
    }));

    onChange(next);
    onSeek(next[targetChunkIdx].startSec + 0.05);
    clearDrag();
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
          {bi(
            "Drag & drop kata (antar baris / dalam baris) atau baris subtitle untuk mengatur posisi • Tarik langsung teks di Live Preview untuk geser posisi vertikal • Klik Sans / Italic / Accent untuk gaya kata.",
            "Drag & drop words (within or across rows) or subtitle rows to reposition • Drag subtitle text directly on Live Preview to adjust vertical position • Click Sans / Italic / Accent to cycle word styles."
          )}
        </div>
        <button
          className="btn btn-primary btn-sm"
          disabled={!dirty || saving}
          onClick={onSave}
        >
          <Save size={14} />
          {saving
            ? bi("Menyimpan...", "Saving...")
            : dirty
              ? bi("Simpan Perubahan Subtitle", "Save Subtitle Changes")
              : t("saved")}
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
          const isRowDropHot = dropRowTarget === ci;
          const isRowDragging =
            dragItem?.kind === "row" && dragItem.chunkIdx === ci;

          return (
            <div
              key={chunk.id}
              onDragOver={(e) => {
                if (!dragItem) return;
                e.preventDefault();
                if (dropRowTarget !== ci) setDropRowTarget(ci);
              }}
              onDragLeave={() => {
                if (dropRowTarget === ci) setDropRowTarget(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                handleDropRow(ci);
              }}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: isRowDropHot
                  ? "rgba(217, 107, 56, 0.18)"
                  : isActive
                    ? "rgba(217, 107, 56, 0.1)"
                    : "var(--panel)",
                border: `1px solid ${
                  isRowDropHot
                    ? "#e67e45"
                    : isActive
                      ? "rgba(217, 107, 56, 0.55)"
                      : "var(--border)"
                }`,
                opacity: isRowDragging ? 0.45 : 1,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                transition: "border-color 120ms ease, background 120ms ease",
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
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.effectAllowed = "move";
                      setDragItem({ kind: "row", chunkIdx: ci });
                    }}
                    onDragEnd={clearDrag}
                    title="Tarik baris ini untuk menukar urutan baris subtitle"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      color: "var(--muted)",
                      cursor: "grab",
                      padding: "2px 1px",
                    }}
                  >
                    <GripVertical size={14} />
                  </span>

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
                      background: isActive ? "var(--accent)" : "var(--chip-bg)",
                      color: isActive ? "#fff" : "var(--text)",
                      fontFamily: "var(--font-mono)",
                      fontSize: 11,
                      cursor: "pointer",
                    }}
                    title="Lompat ke waktu ini di Live Preview"
                  >
                    <Play size={10} />
                    {fmtTime(chunk.startSec)} – {fmtTime(chunk.endSec)}
                  </button>
                </div>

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
                  const isWordDragging =
                    dragItem?.kind === "word" &&
                    dragItem.chunkIdx === ci &&
                    dragItem.wordIdx === wi;
                  const isWordDropHot =
                    dropWordTarget?.chunkIdx === ci &&
                    dropWordTarget?.wordIdx === wi &&
                    !isWordDragging;

                  return (
                    <div
                      key={`${chunk.id}-w-${wi}`}
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.effectAllowed = "move";
                        setDragItem({ kind: "word", chunkIdx: ci, wordIdx: wi });
                      }}
                      onDragOver={(e) => {
                        if (dragItem?.kind !== "word") return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (
                          dropWordTarget?.chunkIdx !== ci ||
                          dropWordTarget?.wordIdx !== wi
                        ) {
                          setDropWordTarget({ chunkIdx: ci, wordIdx: wi });
                          setDropRowTarget(ci);
                        }
                      }}
                      onDrop={(e) => {
                        if (dragItem?.kind !== "word") return;
                        e.preventDefault();
                        e.stopPropagation();
                        handleDropWord(ci, wi);
                      }}
                      onDragEnd={clearDrag}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "3px 5px",
                        borderRadius: 8,
                        background: isWordDropHot
                          ? "rgba(217, 107, 56, 0.22)"
                          : "var(--input-bg)",
                        border: `1px solid ${
                          isWordDropHot ? "#e67e45" : "var(--border-strong)"
                        }`,
                        boxShadow: isWordDropHot
                          ? "-3px 0 0 #e67e45"
                          : "none",
                        opacity: isWordDragging ? 0.4 : 1,
                        cursor: "grab",
                        transition: "border-color 100ms ease, box-shadow 100ms ease",
                      }}
                    >
                      <GripVertical
                        size={11}
                        color="var(--muted)"
                        style={{ flexShrink: 0, cursor: "grab" }}
                      />
                      <input
                        value={word.text}
                        onMouseDown={(e) => e.stopPropagation()}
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
                          background: "transparent",
                          border: "none",
                          color: "var(--muted)",
                          cursor: "pointer",
                          fontSize: 12,
                          padding: "0 3px",
                          lineHeight: 1,
                        }}
                        title="Hapus kata ini"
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
